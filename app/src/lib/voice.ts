import { localeTag, type ConverseResponse, type Language } from "@bolo/shared";
import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import type { Line } from "./readAloud";

// Speaks the agent's reply to a voice turn (TRD decision 34): the server's audio when it sent some, else the
// device's own voice when it has one for the language. Read-backs and the OTP call use the device voice only,
// which costs nothing (decision 37). Without a voice for a language, it is read on screen.
let player: AudioPlayer | null = null;
let turn = 0; // bumped by every stop, so words still being prepared are dropped

export function stopSpeaking() {
  turn++;
  Speech.stop();
  player?.remove();
  player = null;
}

/** Says the lines with the device's voice, one sentence at a time (it queues them; Chrome cuts off long ones). */
export async function sayLines(lines: Line[]) {
  const mine = turn;
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  if (mine !== turn) return;
  for (const { text, lang } of lines) {
    const tag = localeTag(lang);
    const prefix = tag.slice(0, tag.indexOf("-")).toLowerCase();
    if (lang !== "en" && !voices.some((v) => v.language.replace("_", "-").toLowerCase().startsWith(prefix))) continue;
    for (const part of text.split(/(?<=[.!?।])\s+/)) if (part.trim()) Speech.speak(part, { language: tag });
  }
}

/** Reads these lines now, instead of whatever is being said. */
export function sayNow(lines: Line[]) {
  stopSpeaking();
  return sayLines(lines);
}

/** The agent's reply, then `after` (the complaint read back) once it has finished. */
export async function speakReply(text: string, lang: Language, audio?: ConverseResponse["replyAudio"], after: Line[] = []) {
  stopSpeaking();
  if (audio) {
    try {
      player = createAudioPlayer({ uri: `data:${audio.mimeType};base64,${audio.base64}` });
      if (after.length) {
        const done = player.addListener("playbackStatusUpdate", (status) => {
          if (!status.didJustFinish) return;
          done.remove();
          void sayLines(after);
        });
      }
      player.play();
      return;
    } catch { /* a clip that cannot be played: fall back to the device voice */ }
  }
  await sayLines([{ text, lang }, ...after]);
}
