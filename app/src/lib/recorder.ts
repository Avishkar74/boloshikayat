import { RecordingPresets, type RecordingOptions } from "expo-audio";

// Raw AAC (ADTS) on Android so the upload is a plain audio/aac file the STT provider accepts.
export const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: ".aac",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  android: { outputFormat: "aac_adts", audioEncoder: "aac" },
};
export const RECORDING_MIME = "audio/aac";
