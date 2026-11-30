import type { ChatMessage, Language } from "../../../../shared/src/index.ts";

// Provider-neutral ports (TRD 6). The agent depends only on these; each provider is an adapter.

export type JsonSchema = Record<string, unknown>;

export interface JsonChatModel {
  /** Returns the model's JSON reply, parsed but not validated. */
  completeJson(request: { system: string; messages: ChatMessage[]; schema: JsonSchema }): Promise<unknown>;
}

export type Audio = { base64: string; mimeType: string };

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mp4": "m4a", "audio/m4a": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3",
  "audio/wav": "wav", "audio/webm": "webm", "audio/ogg": "ogg",
};

/** The recording as a multipart upload: a Blob plus a filename whose extension matches its format. */
export function audioUpload(audio: Audio): { blob: Blob; filename: string } {
  const bytes = Uint8Array.from(atob(audio.base64), (c) => c.charCodeAt(0));
  return { blob: new Blob([bytes], { type: audio.mimeType }), filename: `audio.${AUDIO_EXTENSIONS[audio.mimeType] ?? "m4a"}` };
}

export interface Transcriber {
  /** Verbatim transcript of the audio; the language is a hint. */
  transcribe(audio: Audio, language: Language): Promise<string>;
}

export interface Synthesizer {
  /** The text spoken in that language, or null when the provider has no voice for it. */
  synthesize(text: string, language: Language): Promise<Audio | null>;
}

export type Fetch = typeof fetch;

/** A provider key or setting is not configured. Callers turn this into "key not set", never a crash. */
export class MissingKeyError extends Error {
  readonly key: string;
  constructor(key: string) {
    super(`${key} is not set`);
    this.name = "MissingKeyError";
    this.key = key;
  }
}

export class ProviderError extends Error {
  readonly provider: string;
  readonly status: number;
  constructor(provider: string, status: number, detail: string) {
    super(`${provider} ${status}: ${detail.slice(0, 300)}`);
    this.provider = provider;
    this.status = status;
  }
}
