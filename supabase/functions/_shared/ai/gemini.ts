import type { ChatMessage, Language } from "../../../../shared/src/index.ts";
import { type Audio, type Fetch, type JsonChatModel, type JsonSchema, ProviderError, type Transcriber } from "./ports.ts";

// Google Gemini adapters (development, free tier). Docs: generativelanguage.googleapis.com v1beta.

// thinkingLevel (Gemini 3.x): "minimal" | "low" | "medium" | "high". Lower is much faster; the
// structured complaint does not need deep reasoning.
export type GeminiConfig = { apiKey: string; model: string; thinkingLevel?: string; fetch?: Fetch; timeoutMs?: number };

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

function generationConfig(config: GeminiConfig, extra: Record<string, unknown>) {
  return { ...extra, ...(config.thinkingLevel ? { thinkingConfig: { thinkingLevel: config.thinkingLevel } } : {}) };
}

async function generate(config: GeminiConfig, body: unknown): Promise<string> {
  const res = await (config.fetch ?? fetch)(`${BASE}/${config.model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": config.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.timeoutMs ?? 20_000),
  });
  if (!res.ok) throw new ProviderError("gemini", res.status, await res.text());
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
  if (typeof text !== "string" || !text) throw new ProviderError("gemini", res.status, "empty response");
  return text;
}

export class GeminiChatModel implements JsonChatModel {
  private readonly config: GeminiConfig;
  constructor(config: GeminiConfig) {
    this.config = config;
  }

  async completeJson({ system, messages, schema }: { system: string; messages: ChatMessage[]; schema: JsonSchema }) {
    const text = await generate(this.config, {
      system_instruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
      generationConfig: generationConfig(this.config, { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.2 }),
    });
    return JSON.parse(text);
  }
}

export class GeminiTranscriber implements Transcriber {
  private readonly config: GeminiConfig;
  constructor(config: GeminiConfig) {
    this.config = config;
  }

  async transcribe(audio: Audio, language: Language): Promise<string> {
    const hint = language === "hi" ? "Hindi, possibly mixed with English" : "English, possibly mixed with Hindi";
    const text = await generate(this.config, {
      contents: [{
        role: "user",
        parts: [
          { inline_data: { mime_type: audio.mimeType, data: audio.base64 } },
          { text: `Transcribe this audio verbatim. The speaker uses ${hint}. Output only the transcript. If there is no clear speech, output nothing.` },
        ],
      }],
      generationConfig: generationConfig(this.config, { temperature: 0 }),
    });
    return text.trim();
  }
}
