import { test } from "node:test";
import assert from "node:assert/strict";
import type { JsonChatModel, Transcriber } from "../ai/ports.ts";
import { ComplaintAgent, isNoiseTranscript } from "./complaintAgent.ts";

const complaint = {
  category: "pothole", summary: "Pothole near Kothrud bus stop", description: "Large pothole on Karve Road",
  severity: "high", locationText: "Karve Road", anonymousRequested: false, userWords: "bada khadda",
};

function chatReturning(...replies: unknown[]): JsonChatModel & { calls: number; lastMessages?: unknown } {
  const fake = {
    calls: 0,
    lastMessages: undefined as unknown,
    async completeJson(req: { messages: unknown }) {
      fake.lastMessages = req.messages;
      const r = replies[Math.min(fake.calls++, replies.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return fake;
}
const stt = (text: string | Error): Transcriber => ({
  async transcribe() { if (text instanceof Error) throw text; return text; },
});
const quiet = () => {};

test("text turn passes the typed text through and returns the LLM reply", async () => {
  const chat = chatReturning({ reply: "Kahan hai?", ready: false, complaint: null });
  const agent = new ComplaintAgent(chat, stt("unused"), { log: quiet });
  const turn = await agent.turn({ language: "hi", mode: "text", history: [], text: " khadda " });
  assert.deepEqual(turn, { reply: "Kahan hai?", ready: false, complaint: null, transcript: "khadda" });
  assert.deepEqual(chat.lastMessages, [{ role: "user", text: "khadda" }]);
});

test("voice turn transcribes first, then sends the transcript to the LLM", async () => {
  const chat = chatReturning({ reply: "Confirm?", ready: true, complaint });
  const agent = new ComplaintAgent(chat, stt("pothole on Karve Road"), { log: quiet });
  const turn = await agent.turn({ language: "en", mode: "voice", history: [], audioBase64: "AAA", audioMimeType: "audio/mp4" });
  assert.equal(turn.transcript, "pothole on Karve Road");
  assert.equal(turn.ready, true);
  assert.equal(turn.complaint?.category, "pothole");
});

test("invalid output is retried once, then the agent asks again", async () => {
  const chat = chatReturning({ reply: "x", ready: true, complaint: { ...complaint, category: "aliens" } });
  const turn = await new ComplaintAgent(chat, stt(""), { log: quiet }).turn({ language: "en", mode: "text", history: [], text: "hi" });
  assert.equal(chat.calls, 2);
  assert.equal(turn.ready, false);
  assert.match(turn.reply, /didn't quite get that/);
});

test("a provider error on the first try recovers on the retry", async () => {
  const chat = chatReturning(new Error("503"), { reply: "ok", ready: false, complaint: null });
  const turn = await new ComplaintAgent(chat, stt(""), { log: quiet }).turn({ language: "en", mode: "text", history: [], text: "hi" });
  assert.equal(turn.reply, "ok");
});

test("ready without a complaint is rejected", async () => {
  const chat = chatReturning({ reply: "done", ready: true, complaint: null });
  const turn = await new ComplaintAgent(chat, stt(""), { log: quiet }).turn({ language: "hi", mode: "text", history: [], text: "hi" });
  assert.equal(turn.ready, false);
});

test("failed or empty transcription never calls the LLM", async () => {
  const chat = chatReturning({ reply: "x", ready: false, complaint: null });
  const agent = new ComplaintAgent(chat, stt(new Error("stt down")), { log: quiet });
  const turn = await agent.turn({ language: "hi", mode: "voice", history: [], audioBase64: "AAA", audioMimeType: "audio/mp4" });
  assert.equal(chat.calls, 0);
  assert.equal(turn.transcript, "");
  assert.match(turn.reply, /माफ़ कीजिए/);
});

test("the finalizer shapes every finished complaint", async () => {
  const chat = chatReturning({ reply: "Confirm?", ready: true, complaint });
  const agent = new ComplaintAgent(chat, stt(""), { log: quiet, finalize: (c) => ({ ...c, description: c.description.toUpperCase() }) });
  const turn = await agent.turn({ language: "en", mode: "text", history: [], text: "pothole" });
  assert.equal(turn.complaint?.description, "LARGE POTHOLE ON KARVE ROAD");
});

test("noise-only transcripts are treated as not understood", async () => {
  for (const noise of ["<noise>", "[inaudible]", "00:01", " (silence) ", "...", ""]) assert.ok(isNoiseTranscript(noise), noise);
  for (const speech of ["Pothole near Domlur", "सड़क पर गड्ढा है", "Road no 5"]) assert.ok(!isNoiseTranscript(speech), speech);
  const chat = chatReturning({ reply: "x", ready: false, complaint: null });
  const turn = await new ComplaintAgent(chat, stt("<noise>"), { log: quiet })
    .turn({ language: "en", mode: "voice", history: [], audioBase64: "AAA", audioMimeType: "audio/mp4" });
  assert.equal(chat.calls, 0);
  assert.equal(turn.transcript, "");
});
