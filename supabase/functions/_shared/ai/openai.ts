import type { ChatMessage, Language } from "../../../../shared/src/index.ts";
import { type Audio, type Fetch, type JsonChatModel, type JsonSchema, ProviderError, type Transcriber } from "./ports.ts";

// OpenAI adapters (planned for production). Chat Completions with JSON-schema output, and the
// audio transcription endpoint. Transcription accepts m4a/mp4, which is what the app records.

export type OpenAIConfig = { apiKey: string; model: string; baseUrl?: string; fetch?: Fetch; timeoutMs?: number };

const DEFAULT_BASE = "https://api.openai.com/v1";

async function call(config: OpenAIConfig, path: string, init: { body: BodyInit; json?: boolean }): Promise<unknown> {
  const res = await (config.fetch ?? fetch)(`${config.baseUrl ?? DEFAULT_BASE}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}`, ...(init.json ? { "content-type": "application/json" } : {}) },
    body: init.body,
    signal: AbortSignal.timeout(config.timeoutMs ?? 30_000),
  });
  if (!res.ok) throw new ProviderError("openai", res.status, await res.text());
  return res.json();
}

export class OpenAIChatModel implements JsonChatModel {
  private readonly config: OpenAIConfig;
  constructor(config: OpenAIConfig) {
    this.config = config;
  }

  async completeJson({ system, messages, schema }: { system: string; messages: ChatMessage[]; schema: JsonSchema }) {
    const json = await call(this.config, "/chat/completions", {
      json: true,
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          { role: "system", content: system },
          ...messages.map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text })),
        ],
        // strict: false because strict mode rejects some of the schema's length limits; zod validates instead.
        response_format: { type: "json_schema", json_schema: { name: "agent_turn", schema, strict: false } },
      }),
    }) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new ProviderError("openai", 200, "empty response");
    return JSON.parse(content);
  }
}

const EXTENSIONS: Record<string, string> = { "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/webm": "webm" };

export class OpenAITranscriber implements Transcriber {
  private readonly config: OpenAIConfig;
  constructor(config: OpenAIConfig) {
    this.config = config;
  }

  async transcribe(audio: Audio, language: Language): Promise<string> {
    const bytes = Uint8Array.from(atob(audio.base64), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.append("model", this.config.model);
    form.append("language", language);
    form.append("file", new Blob([bytes], { type: audio.mimeType }), `audio.${EXTENSIONS[audio.mimeType] ?? "m4a"}`);
    const json = await call(this.config, "/audio/transcriptions", { body: form }) as { text?: string };
    return (json.text ?? "").trim();
  }
}
