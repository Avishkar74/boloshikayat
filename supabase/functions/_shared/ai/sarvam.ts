import { type Language, sarvamCode } from "../../../../shared/src/index.ts";
import { type Audio, audioUpload, type Fetch, ProviderError, type Synthesizer, type Transcriber } from "./ports.ts";

// Sarvam AI speech-to-text (TRD 6: production STT, built for Indian languages). Docs:
// https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe
// POST /speech-to-text, multipart: file, model (saaras:v4), mode (transcribe), language_code (BCP-47).
// The synchronous API accepts up to 30 seconds of audio per request; M4A/AAC, WebM and WAV are supported.

export type SarvamConfig = { apiKey: string; model: string; baseUrl?: string; fetch?: Fetch; timeoutMs?: number };

const DEFAULT_BASE = "https://api.sarvam.ai";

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
    form.append("language_code", sarvamCode(language));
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

// Sarvam AI text-to-speech (Bulbul). Docs: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
// POST /text-to-speech, JSON {text, language_code, model, output_audio_codec}; the reply is {audios: [base64]}.
// It speaks 11 of the app's languages; for the others there is no call and the app uses the device voice.
const SPOKEN: readonly Language[] = ["bn", "en", "gu", "hi", "kn", "ml", "mr", "od", "pa", "ta", "te"];
const MAX_SPOKEN_CHARS = 2500;

export class SarvamSynthesizer implements Synthesizer {
  private readonly config: SarvamConfig;
  constructor(config: SarvamConfig) {
    this.config = config;
  }

  async synthesize(text: string, language: Language): Promise<Audio | null> {
    if (!SPOKEN.includes(language) || !text.trim()) return null;
    const res = await (this.config.fetch ?? fetch)(`${this.config.baseUrl ?? DEFAULT_BASE}/text-to-speech`, {
      method: "POST",
      headers: { "api-subscription-key": this.config.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, MAX_SPOKEN_CHARS), language_code: sarvamCode(language), model: this.config.model,
        output_audio_codec: "mp3",
      }),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000), // the text reply is waiting for this
    });
    if (!res.ok) throw new ProviderError("sarvam", res.status, await res.text());
    const base64 = ((await res.json()) as { audios?: string[] }).audios?.[0];
    return base64 ? { base64, mimeType: "audio/mpeg" } : null;
  }
}
