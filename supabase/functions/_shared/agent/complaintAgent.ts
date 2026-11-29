import { z } from "zod";
import { type AgentTurn, type ConverseRequest, type Language, LlmTurn, type StructuredComplaint } from "../../../../shared/src/index.ts";
import type { JsonChatModel, Transcriber } from "../ai/ports.ts";
import { complaintSystemPrompt } from "./prompt.ts";

// One conversation turn: speech to text if needed, then the LLM, validated against the shared
// schema. Depends only on the provider ports, so Gemini and OpenAI are interchangeable.

const { $schema: _unused, ...LLM_TURN_SCHEMA } = z.toJSONSchema(LlmTurn) as Record<string, unknown>;

const NOT_UNDERSTOOD: Record<Language, string> = {
  en: "Sorry, I didn't quite get that. Could you tell me again what the problem is and where?",
  hi: "माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। क्या आप फिर से बता सकते हैं कि समस्या क्या है और कहाँ है?",
};

export type Logger = (message: string) => void;

// Speech-to-text on silence or background noise returns things like "<noise>", "[inaudible]" or "00:01".
// Those are not something the user said, so they are treated as "not understood".
const NOISE_ONLY = /^(?:\s|[<[(][^>\])]*[>\])]|\d{1,2}:\d{2}(?::\d{2})?|[.,!?…-])*$/u;
export const isNoiseTranscript = (text: string): boolean => NOISE_ONLY.test(text);

/** Portal-specific clean-up applied to every finished complaint, e.g. the iPGRS description rules. */
export type ComplaintFinalizer = (complaint: StructuredComplaint) => StructuredComplaint;

export class ComplaintAgent {
  private readonly chat: JsonChatModel;
  private readonly transcriber: Transcriber;
  private readonly log: Logger;
  private readonly finalize: ComplaintFinalizer;

  constructor(chat: JsonChatModel, transcriber: Transcriber, options: { log?: Logger; finalize?: ComplaintFinalizer } = {}) {
    this.chat = chat;
    this.transcriber = transcriber;
    this.log = options.log ?? console.error;
    this.finalize = options.finalize ?? ((c) => c);
  }

  async turn(req: ConverseRequest): Promise<AgentTurn> {
    const transcript = await this.userText(req);
    if (!transcript) return this.notUnderstood(req.language, "");

    const request = {
      system: complaintSystemPrompt(req.language),
      messages: [...req.history, { role: "user" as const, text: transcript }],
      schema: LLM_TURN_SCHEMA,
    };
    // One retry on a provider or schema failure, then a clarifying question (TRD 6).
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const parsed = LlmTurn.safeParse(await this.chat.completeJson(request));
        if (parsed.success && (!parsed.data.ready || parsed.data.complaint)) {
          const complaint = parsed.data.complaint && this.finalize(parsed.data.complaint);
          return { ...parsed.data, complaint, transcript };
        }
        this.log(`llm attempt ${attempt}: invalid turn`);
      } catch (e) {
        this.log(`llm attempt ${attempt}: ${String(e)}`);
      }
    }
    return this.notUnderstood(req.language, transcript);
  }

  private async userText(req: ConverseRequest): Promise<string> {
    if (req.mode === "text") return req.text!.trim();
    try {
      const text = await this.transcriber.transcribe({ base64: req.audioBase64!, mimeType: req.audioMimeType! }, req.language);
      return isNoiseTranscript(text) ? "" : text;
    } catch (e) {
      this.log(`stt failed: ${String(e)}`);
      return "";
    }
  }

  private notUnderstood(language: Language, transcript: string): AgentTurn {
    return { reply: NOT_UNDERSTOOD[language], ready: false, complaint: null, transcript };
  }
}
