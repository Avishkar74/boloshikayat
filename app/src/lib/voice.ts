import { MAX_SPEAK_CHARS, SARVAM_SPOKEN, type ConverseResponse, type Language } from "@bolo/shared";
import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import { supabase } from "./supabase";

// Everything the app says is in Sarvam's voice (TRD decisions 34 and 37): the reply to a voice turn arrives with
// `converse`; the read-back and the OTP call come from `speak`. A language Sarvam does not speak, no credits or no
// network: the app stays quiet and the words are on screen.
type Audio = NonNullable<ConverseResponse["replyAudio"]>;

let player: AudioPlayer | null = null;
let turn = 0; // bumped by every stop, so speech still on its way is dropped
const made = new Map<string, Promise<Audio | null>>(); // the same words are paid for once

export const canSpeak = (language: Language) => SARVAM_SPOKEN.includes(language);

export function stopSpeaking() {
  turn++;
  player?.remove();
  player = null;
}

function play(audio: Audio) {
  try {
    player = createAudioPlayer({ uri: `data:${audio.mimeType};base64,${audio.base64}` });
    player.play();
  } catch { /* a clip that cannot be played stays on screen as text */ }
}

function fetchSpeech(text: string, language: Language): Promise<Audio | null> {
  const key = `${language} ${text}`;
  let audio = made.get(key);
  if (!audio) {
    audio = supabase.functions.invoke<{ audio: Audio | null }>("speak", { body: { text, language } })
      .then(({ data }) => data?.audio ?? null, () => null);
    made.set(key, audio);
    void audio.then((a) => { if (!a) made.delete(key); }); // a failed try may work next time
  }
  return audio;
}

/** Says the words, instead of whatever is being said. */
export async function say(text: string, language: Language) {
  stopSpeaking();
  if (!canSpeak(language) || !text.trim()) return;
  const mine = turn;
  const audio = await fetchSpeech(text.slice(0, MAX_SPEAK_CHARS), language);
  if (audio && mine === turn) play(audio);
}

/** The reply to a voice turn, which arrives already spoken. */
export function speakReply(audio: Audio | undefined) {
  stopSpeaking();
  if (audio) play(audio);
}
