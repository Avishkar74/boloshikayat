import { GeminiChatModel, GeminiTranscriber } from "./gemini.ts";
import { OpenAIChatModel, OpenAITranscriber } from "./openai.ts";
import { SarvamSynthesizer, SarvamTranscriber } from "./sarvam.ts";
import { type JsonChatModel, MissingKeyError, type Synthesizer, type Transcriber } from "./ports.ts";

// Picks providers from configuration (TRD 6: "swap by configuration, not code changes").
// Adding a provider means adding an adapter and one entry here; nothing else changes.

export type Env = (name: string) => string | undefined;

// gemini-3.5-flash-lite with low thinking answers in ~1s on the free tier; gemini-3.5-flash timed out there.
const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

function required(env: Env, name: string): string {
  const value = env(name);
  if (!value) throw new MissingKeyError(name);
  return value;
}

export function createChatModel(env: Env): JsonChatModel {
  const provider = env("LLM_PROVIDER") ?? "gemini";
  switch (provider) {
    case "gemini":
      return new GeminiChatModel({
        apiKey: required(env, "GEMINI_API_KEY"),
        model: env("GEMINI_MODEL") ?? GEMINI_DEFAULT_MODEL,
        thinkingLevel: env("GEMINI_THINKING_LEVEL") ?? "low",
      });
    case "openai":
      return new OpenAIChatModel({ apiKey: required(env, "OPENAI_API_KEY"), model: env("OPENAI_MODEL") ?? "gpt-5-mini" });
    default:
      throw new Error(`unknown LLM_PROVIDER: ${provider}`);
  }
}

/** Spoken replies (TRD decision 34). Null: the app speaks with the device's own voice. */
export function createSynthesizer(env: Env, timeoutMs?: number): Synthesizer | null {
  const provider = env("TTS_PROVIDER") || (env("STT_PROVIDER") === "sarvam" ? "sarvam" : "device");
  switch (provider) {
    case "device":
      return null;
    case "sarvam":
      return new SarvamSynthesizer({ apiKey: required(env, "SARVAM_API_KEY"), model: env("SARVAM_TTS_MODEL") || "bulbul:v3", timeoutMs });
    default:
      throw new Error(`unknown TTS_PROVIDER: ${provider}`);
  }
}

export function createTranscriber(env: Env): Transcriber {
  const provider = env("STT_PROVIDER") ?? env("LLM_PROVIDER") ?? "gemini";
  switch (provider) {
    case "gemini":
      return new GeminiTranscriber({
        apiKey: required(env, "GEMINI_API_KEY"),
        model: env("GEMINI_STT_MODEL") ?? env("GEMINI_MODEL") ?? GEMINI_DEFAULT_MODEL,
        thinkingLevel: env("GEMINI_THINKING_LEVEL") ?? "low",
      });
    case "openai":
      return new OpenAITranscriber({ apiKey: required(env, "OPENAI_API_KEY"), model: env("OPENAI_STT_MODEL") ?? "gpt-4o-mini-transcribe" });
    case "sarvam":
      // Speech-to-text only; the conversation itself stays on LLM_PROVIDER.
      return new SarvamTranscriber({ apiKey: required(env, "SARVAM_API_KEY"), model: env("SARVAM_STT_MODEL") ?? "saaras:v4" });
    default:
      throw new Error(`unknown STT_PROVIDER: ${provider}`);
  }
}
