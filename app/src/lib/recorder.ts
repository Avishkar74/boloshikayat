import { RecordingPresets, type RecordingOptions } from "expo-audio";

// Mono 16 kHz AAC in an M4A container: accepted by both Gemini and OpenAI transcription,
// so the STT provider can change without touching the app.
export const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
};
export const RECORDING_MIME = "audio/mp4";
