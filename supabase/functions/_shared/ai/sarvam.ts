import type { Language } from "../../../../shared/src/index.ts";
import { type Audio, audioUpload, type Fetch, ProviderError, type Transcriber } from "./ports.ts";

// Sarvam AI speech-to-text (TRD 6: production STT, built for Indian languages). Docs:
// https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
// POST /speech-to-text, multipart: file, model (saaras:v4), mode (transcribe), language_code (BCP-47).
// The synchronous API accepts up to 30 seconds of audio per request; M4A/AAC, WebM and WAV are supported.

export type SarvamConfig = { apiKey: string; model: string; baseUrl?: string; fetch?: Fetch; timeoutMs?: number };

const DEFAULT_BASE = "https://api.sarvam.ai";
const LANGUAGE_CODES: Record<Language, string> = { en: "en-IN", hi: "hi-IN" };

export class SarvamTranscriber implements Transcriber {
  private readonly config: SarvamConfig;
  constructor(config: SarvamConfig) {
    this.config = config;
  }

  async transcribe(audio: Audio, language: Language): Promise<string> {
    const { blob, filename } = audioUpload(audio);
    const form = new FormData();
    form.append("file", blob, filename);
    form.append("model", this.config.model);
    form.append("mode", "transcribe");
    form.append("language_code", LANGUAGE_CODES[language]);
    const res = await (this.config.fetch ?? fetch)(`${this.config.baseUrl ?? DEFAULT_BASE}/speech-to-text`, {
      method: "POST",
      headers: { "api-subscription-key": this.config.apiKey },
      body: form,
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
    });
    if (!res.ok) throw new ProviderError("sarvam", res.status, await res.text());
    const json = await res.json() as { transcript?: string };
    return (json.transcript ?? "").trim();
  }
}
