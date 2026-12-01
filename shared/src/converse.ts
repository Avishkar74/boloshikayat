import { z } from "zod";
import { Language, StructuredComplaint } from "./complaint.ts";

// Contract of the `converse` Edge Function (TRD 5.3).

export const InputMode = z.enum(["voice", "text"]);
export type InputMode = z.infer<typeof InputMode>;

/** The longest text one request to `speak` may carry (Bulbul's own limit). */
export const MAX_SPEAK_CHARS = 2500;
/** Contract of the `speak` Edge Function (TRD decision 37). */
export const SpeakRequest = z.object({ language: Language, text: z.string().trim().min(1).max(MAX_SPEAK_CHARS) });

export const ChatMessage = z.object({
  role: z.enum(["user", "agent"]),
  text: z.string().min(1).max(4000),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

export const ConverseRequest = z.object({
  language: Language,
  mode: InputMode,
  history: z.array(ChatMessage).max(40),
  // The new user turn: text, or base64 audio when mode is "voice".
  text: z.string().max(4000).optional(),
  audioBase64: z.string().max(8_000_000).optional(),
  audioMimeType: z.string().max(50).optional(),
}).refine((r) => (r.mode === "text" ? !!r.text : !!r.audioBase64 && !!r.audioMimeType), {
  message: "text mode needs text; voice mode needs audioBase64 and audioMimeType",
});
export type ConverseRequest = z.infer<typeof ConverseRequest>;

// What the LLM must return on every turn, whichever provider is behind it.
export const LlmTurn = z.object({
  reply: z.string().min(1).max(1000), // in the user's language
  ready: z.boolean(), // true when the complaint is complete enough for the read-back
  complaint: StructuredComplaint.nullable(),
});
export type LlmTurn = z.infer<typeof LlmTurn>;

// What the agent returns: the LLM turn plus what the user said (STT output, or the typed text).
export const AgentTurn = LlmTurn.extend({ transcript: z.string() });
export type AgentTurn = z.infer<typeof AgentTurn>;

/** `replyAudio`: the reply spoken by the server, for a voice turn in a language it can speak. */
export type ConverseResponse = AgentTurn & { mode: InputMode; replyAudio?: { base64: string; mimeType: string } };
