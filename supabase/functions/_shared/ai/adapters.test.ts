import { test } from "node:test";
import assert from "node:assert/strict";
import { createChatModel, createSynthesizer, createTranscriber } from "./factory.ts";
import { GeminiChatModel, GeminiTranscriber } from "./gemini.ts";
import { OpenAIChatModel, OpenAITranscriber } from "./openai.ts";
import { MissingKeyError, ProviderError } from "./ports.ts";
import { SarvamSynthesizer, SarvamTranscriber } from "./sarvam.ts";

type Captured = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown, captured: Captured[]): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init! });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

const messages = [{ role: "user" as const, text: "khadda" }, { role: "agent" as const, text: "kahan?" }];
const schema = { type: "object" };

test("gemini chat: maps roles, sends the schema, parses the JSON text", async () => {
  const calls: Captured[] = [];
  const model = new GeminiChatModel({ apiKey: "k", model: "m1", fetch: fakeFetch(200, { candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }, calls) });
  assert.deepEqual(await model.completeJson({ system: "sys", messages, schema }), { a: 1 });
  assert.match(calls[0]!.url, /models\/m1:generateContent$/);
  assert.equal((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"], "k");
  const body = JSON.parse(calls[0]!.init.body as string);
  assert.deepEqual(body.contents.map((c: { role: string }) => c.role), ["user", "model"]);
  assert.deepEqual(body.generationConfig.responseJsonSchema, schema);
  assert.equal(body.system_instruction.parts[0].text, "sys");
});

test("gemini: thinking level is sent only when configured", async () => {
  const calls: Captured[] = [];
  const ok = { candidates: [{ content: { parts: [{ text: "{}" }] } }] };
  await new GeminiChatModel({ apiKey: "k", model: "m", thinkingLevel: "low", fetch: fakeFetch(200, ok, calls) })
    .completeJson({ system: "s", messages, schema });
  await new GeminiChatModel({ apiKey: "k", model: "m", fetch: fakeFetch(200, ok, calls) })
    .completeJson({ system: "s", messages, schema });
  const [withLevel, without] = calls.map((c) => JSON.parse(c.init.body as string).generationConfig);
  assert.deepEqual(withLevel.thinkingConfig, { thinkingLevel: "low" });
  assert.equal(without.thinkingConfig, undefined);
  assert.equal(withLevel.responseMimeType, "application/json");
});

test("gemini transcriber: sends inline audio and trims the transcript", async () => {
  const calls: Captured[] = [];
  const stt = new GeminiTranscriber({ apiKey: "k", model: "m1", fetch: fakeFetch(200, { candidates: [{ content: { parts: [{ text: " hello \n" }] } }] }, calls) });
  assert.equal(await stt.transcribe({ base64: "QUFB", mimeType: "audio/mp4" }, "hi"), "hello");
  const part = JSON.parse(calls[0]!.init.body as string).contents[0].parts[0];
  assert.deepEqual(part, { inline_data: { mime_type: "audio/mp4", data: "QUFB" } });
});

test("openai chat: system first, assistant role, json_schema response format", async () => {
  const calls: Captured[] = [];
  const model = new OpenAIChatModel({ apiKey: "sk", model: "gpt-x", fetch: fakeFetch(200, { choices: [{ message: { content: '{"b":2}' } }] }, calls) });
  assert.deepEqual(await model.completeJson({ system: "sys", messages, schema }), { b: 2 });
  assert.match(calls[0]!.url, /\/chat\/completions$/);
  assert.equal((calls[0]!.init.headers as Record<string, string>).authorization, "Bearer sk");
  const body = JSON.parse(calls[0]!.init.body as string);
  assert.deepEqual(body.messages.map((m: { role: string }) => m.role), ["system", "user", "assistant"]);
  assert.equal(body.response_format.type, "json_schema");
  assert.deepEqual(body.response_format.json_schema.schema, schema);
});

test("openai transcriber: uploads an m4a file with model and language", async () => {
  const calls: Captured[] = [];
  const stt = new OpenAITranscriber({ apiKey: "sk", model: "stt-1", fetch: fakeFetch(200, { text: " namaste " }, calls) });
  assert.equal(await stt.transcribe({ base64: "QUFB", mimeType: "audio/mp4" }, "hi"), "namaste");
  const form = calls[0]!.init.body as FormData;
  assert.equal(form.get("model"), "stt-1");
  assert.equal(form.get("language"), "hi");
  assert.equal((form.get("file") as File).name, "audio.m4a");
});

test("http errors become ProviderError with the status", async () => {
  const model = new OpenAIChatModel({ apiKey: "sk", model: "x", fetch: fakeFetch(429, "rate limited", []) });
  await assert.rejects(model.completeJson({ system: "s", messages, schema }), (e: unknown) =>
    e instanceof ProviderError && e.status === 429 && e.provider === "openai");
});

test("factory: picks providers by env and requires their keys", () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  assert.ok(createChatModel(env({ GEMINI_API_KEY: "k" })) instanceof GeminiChatModel);
  assert.ok(createChatModel(env({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "k" })) instanceof OpenAIChatModel);
  assert.ok(createTranscriber(env({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "k" })) instanceof OpenAITranscriber);
  assert.ok(createTranscriber(env({ LLM_PROVIDER: "openai", STT_PROVIDER: "gemini", GEMINI_API_KEY: "k" })) instanceof GeminiTranscriber);
  assert.throws(() => createChatModel(env({ LLM_PROVIDER: "openai" })), (e: unknown) => e instanceof MissingKeyError && e.key === "OPENAI_API_KEY");
  assert.throws(() => createChatModel(env({})), (e: unknown) => e instanceof MissingKeyError && e.key === "GEMINI_API_KEY");
  assert.throws(() => createChatModel(env({ LLM_PROVIDER: "llama" })), /unknown LLM_PROVIDER/);
});

test("sarvam transcriber: saaras model, transcribe mode, language code, m4a upload", async () => {
  const calls: Captured[] = [];
  const stt = new SarvamTranscriber({ apiKey: "sk-s", model: "saaras:v4", fetch: fakeFetch(200, { transcript: " बड़ा गड्ढा है ", language_code: "hi-IN" }, calls) });
  assert.equal(await stt.transcribe({ base64: "QUFB", mimeType: "audio/mp4" }, "hi"), "बड़ा गड्ढा है");
  assert.equal(calls[0]!.url, "https://api.sarvam.ai/speech-to-text");
  assert.equal((calls[0]!.init.headers as Record<string, string>)["api-subscription-key"], "sk-s");
  const form = calls[0]!.init.body as FormData;
  assert.equal(form.get("model"), "saaras:v4");
  assert.equal(form.get("mode"), "transcribe");
  assert.equal(form.get("language_code"), "hi-IN");
  assert.equal((form.get("file") as File).name, "audio.m4a");
  await stt.transcribe({ base64: "QUFB", mimeType: "audio/webm" }, "en");
  assert.equal((calls[1]!.init.body as FormData).get("language_code"), "en-IN");
  assert.equal(((calls[1]!.init.body as FormData).get("file") as File).name, "audio.webm");
});

test("sarvam speech: bulbul request and mp3 reply; no call for a language it cannot speak", async () => {
  const calls: Captured[] = [];
  const tts = new SarvamSynthesizer({ apiKey: "sk-s", model: "bulbul:v3", fetch: fakeFetch(200, { audios: ["SUQz"] }, calls) });
  assert.deepEqual(await tts.synthesize("गड्ढा दर्ज करूँ?", "hi"), { base64: "SUQz", mimeType: "audio/mpeg" });
  assert.equal(calls[0]!.url, "https://api.sarvam.ai/text-to-speech");
  assert.equal((calls[0]!.init.headers as Record<string, string>)["api-subscription-key"], "sk-s");
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)),
    { text: "गड्ढा दर्ज करूँ?", language_code: "hi-IN", model: "bulbul:v3", output_audio_codec: "mp3" });
  await tts.synthesize("x".repeat(3000), "od");
  assert.deepEqual([JSON.parse(String(calls[1]!.init.body)).language_code, JSON.parse(String(calls[1]!.init.body)).text.length], ["od-IN", 2500]);
  for (const language of ["ur", "as", "sat"] as const) assert.equal(await tts.synthesize("hello", language), null);
  assert.equal(await tts.synthesize("  ", "en"), null);
  assert.equal(calls.length, 2);
  const refused = new SarvamSynthesizer({ apiKey: "k", model: "m", fetch: fakeFetch(402, "No credits available.", []) });
  await assert.rejects(refused.synthesize("hello", "en"), (e: unknown) => e instanceof ProviderError && e.status === 402);
});

test("factory: speech follows Sarvam speech-to-text unless TTS_PROVIDER says otherwise", () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  assert.ok(createSynthesizer(env({ STT_PROVIDER: "sarvam", SARVAM_API_KEY: "k" })) instanceof SarvamSynthesizer);
  assert.ok(createSynthesizer(env({ TTS_PROVIDER: "sarvam", SARVAM_API_KEY: "k" })) instanceof SarvamSynthesizer);
  // the example settings file leaves it empty
  assert.ok(createSynthesizer(env({ STT_PROVIDER: "sarvam", TTS_PROVIDER: "", SARVAM_API_KEY: "k" })) instanceof SarvamSynthesizer);
  assert.equal(createSynthesizer(env({ STT_PROVIDER: "gemini" })), null);
  assert.equal(createSynthesizer(env({ STT_PROVIDER: "sarvam", TTS_PROVIDER: "device", SARVAM_API_KEY: "k" })), null);
  assert.throws(() => createSynthesizer(env({ TTS_PROVIDER: "sarvam" })), (e: unknown) => e instanceof MissingKeyError);
  assert.throws(() => createSynthesizer(env({ TTS_PROVIDER: "x" })), /unknown TTS_PROVIDER/);
});

test("sarvam: http errors become ProviderError; factory needs SARVAM_API_KEY", async () => {
  const stt = new SarvamTranscriber({ apiKey: "k", model: "m", fetch: fakeFetch(400, '{"error":{"message":"too long"}}', []) });
  await assert.rejects(stt.transcribe({ base64: "QUFB", mimeType: "audio/mp4" }, "en"),
    (e: unknown) => e instanceof ProviderError && e.provider === "sarvam" && e.status === 400);
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  assert.ok(createTranscriber(env({ STT_PROVIDER: "sarvam", SARVAM_API_KEY: "k" })) instanceof SarvamTranscriber);
  assert.throws(() => createTranscriber(env({ STT_PROVIDER: "sarvam" })), (e: unknown) => e instanceof MissingKeyError && e.key === "SARVAM_API_KEY");
});
