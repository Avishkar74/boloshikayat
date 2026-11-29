import { RecordingPresets, type RecordingOptions } from "expo-audio";
import { Platform } from "react-native";

// Mono 16 kHz AAC in an M4A container: accepted by both Gemini and OpenAI transcription,
// so the STT provider can change without touching the app. Browsers record WebM/Opus instead.
export const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
};
export const RECORDING_MIME = Platform.OS === "web" ? "audio/webm" : "audio/mp4";
