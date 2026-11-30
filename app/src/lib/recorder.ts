import { RecordingPresets, type RecordingOptions } from "expo-audio";
import { Platform } from "react-native";

// Mono 16 kHz AAC in an M4A container: accepted by both Gemini and OpenAI transcription,
// so the STT provider can change without touching the app. Browsers record WebM/Opus instead.
export const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true, // exposes a level (dB) on the recorder state for the on-screen meter
};
export const RECORDING_MIME = Platform.OS === "web" ? "audio/webm" : "audio/mp4";

// Sarvam's synchronous speech-to-text accepts at most 30 s per request, so recordings stop just before.
export const MAX_RECORDING_MS = 28_000;

/** Maps the recorder's metering value (dB, about -60 quiet to 0 loud) to 0..1; null when the device gives none (web). */
export function meterLevel(db: number | undefined | null): number | null {
  if (typeof db !== "number" || !Number.isFinite(db)) return null;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

/** 12000 -> "0:12". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
