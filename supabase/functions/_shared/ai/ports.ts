import type { ChatMessage, Language } from "../../../../shared/src/index.ts";

// Provider-neutral ports (TRD 6). The agent depends only on these; each provider is an adapter.

export type JsonSchema = Record<string, unknown>;

export interface JsonChatModel {
  /** Returns the model's JSON reply, parsed but not validated. */
  completeJson(request: { system: string; messages: ChatMessage[]; schema: JsonSchema }): Promise<unknown>;
}

export type Audio = { base64: string; mimeType: string };

export interface Transcriber {
  /** Verbatim transcript of the audio; the language is a hint. */
  transcribe(audio: Audio, language: Language): Promise<string>;
}

export type Fetch = typeof fetch;

export class ProviderError extends Error {
  readonly provider: string;
  readonly status: number;
  constructor(provider: string, status: number, detail: string) {
    super(`${provider} ${status}: ${detail.slice(0, 300)}`);
    this.provider = provider;
    this.status = status;
  }
}
