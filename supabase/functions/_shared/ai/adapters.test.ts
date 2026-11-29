import { test } from "node:test";
import assert from "node:assert/strict";
import { createChatModel, createTranscriber } from "./factory.ts";
import { GeminiChatModel, GeminiTranscriber } from "./gemini.ts";
import { OpenAIChatModel, OpenAITranscriber } from "./openai.ts";
import { MissingKeyError, ProviderError } from "./ports.ts";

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
