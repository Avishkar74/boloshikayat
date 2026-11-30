import { localeTag, type ConverseResponse, type Language } from "@bolo/shared";
import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";

// Speaks the agent's reply to a voice turn (TRD decision 34): the server's audio when it sent some, else the
// device's own voice when it has one for the language. Otherwise the reply is read on screen.
let player: AudioPlayer | null = null;

export function stopSpeaking() {
  Speech.stop();
  player?.remove();
  player = null;
}

export async function speakReply(text: string, lang: Language, audio?: ConverseResponse["replyAudio"]) {
  stopSpeaking();
  if (audio) {
    try {
      player = createAudioPlayer({ uri: `data:${audio.mimeType};base64,${audio.base64}` });
      player.play();
      return;
    } catch { /* a clip that cannot be played: fall back to the device voice */ }
  }
  const tag = localeTag(lang);
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  if (lang === "en" || voices.some((v) => v.language.replace("_", "-").toLowerCase().startsWith(tag.slice(0, tag.indexOf("-")).toLowerCase())))
    Speech.speak(text, { language: tag });
}
