// Fills every app language file from en.json by machine translation. Only keys missing from a file are
// translated, so hand-written strings (all of hi.json before this script) are kept and a re-run after
// adding English keys costs only the new ones.
//   node --env-file=../supabase/functions/.env scripts/translate-i18n.ts [lang ...]
// TRANSLATE_PROVIDER=sarvam (default, sarvam-translate:v1, needs SARVAM_API_KEY) or gemini (GEMINI_API_KEY).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { LANGUAGE_INFO, LANGUAGES, sarvamCode, type Language } from "@bolo/shared";

type Tree = { [k: string]: string | Tree };
/** Translates English strings into one language; returns one string per input, in order. */
type Translator = (texts: string[], lang: Language) => Promise<string[]>;

const dir = new URL("../src/i18n/", import.meta.url);
const KEEP = [/^app\.name$/, /^portal\./]; // proper names stay as they are
const PLACEHOLDER = /{{\s*\w+\s*}}/g;
const env = (name: string) => process.env[name] ?? "";

const flat = (t: Tree, prefix = ""): [string, string][] =>
  Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[prefix + k, v]] : flat(v, `${prefix}${k}.`)));

function build(order: [string, string][], values: Map<string, string>): Tree {
  const out: Tree = {};
  for (const [path] of order) {
    const parts = path.split(".");
    let node = out;
    for (const p of parts.slice(0, -1)) node = (node[p] ??= {}) as Tree;
    node[parts.at(-1)!] = values.get(path)!;
  }
  return out;
}

async function withRetry(call: () => Promise<Response>, what: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await call();
    if (res.ok) return res;
    if (attempt >= 8 || (res.status < 500 && res.status !== 429)) throw new Error(`${what}: HTTP ${res.status} ${await res.text()}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** Math.min(attempt, 5))); // rate limit: back off up to 32 s
  }
}

// Sarvam: many strings per request, one per line (2000 characters at most); one at a time when lines do not line up.
function sarvam(): Translator {
  const key = env("SARVAM_API_KEY");
  if (!key) throw new Error("SARVAM_API_KEY is not set");
  const one = async (text: string, lang: Language) => ((await (await withRetry(() => fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({ input: text, source_language_code: "en-IN", target_language_code: sarvamCode(lang), model: "sarvam-translate:v1" }),
  }), lang)).json()) as { translated_text: string }).translated_text;
  return async (texts, lang) => {
    const batches: string[][] = [[]];
    for (const t of texts) {
      const b = batches.at(-1)!;
      if (b.length && [...b, t].join("\n").length > 1800) batches.push([t]); else b.push(t);
    }
    const out: string[] = [];
    for (const b of batches.filter((x) => x.length)) {
      const lines = (await one(b.join("\n"), lang)).split("\n").map((l) => l.trim()).filter(Boolean);
      for (const [i, t] of b.entries()) out.push(lines.length === b.length ? lines[i]! : await one(t, lang));
    }
    return out;
  };
}

// Gemini: a JSON array in, a JSON array of the same length out (structured output).
function gemini(): Translator {
  const key = env("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = env("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  return async (texts, lang) => {
    const out: string[] = [];
    for (let i = 0; i < texts.length; i += 60) {
      const chunk = texts.slice(i, i + 60);
      const prompt = [
        `Translate each English string of this JSON array into ${LANGUAGE_INFO[lang].english} (${LANGUAGE_INFO[lang].native}), written in its usual script.`,
        "These are the interface texts of a civic complaint app for Indian citizens: use simple, polite, everyday words.",
        "Keep {{placeholders}}, the app name Bolo Shikayat, OTP, iPGRS and emoji exactly as they are.",
        `Return a JSON array of exactly ${chunk.length} strings in the same order.`,
        JSON.stringify(chunk),
      ].join("\n");
      const res = await withRetry(() => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseSchema: { type: "ARRAY", items: { type: "STRING" } } },
        }),
      }), lang);
      const json = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const got = JSON.parse(json.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]") as string[];
      out.push(...chunk.map((t, k) => (typeof got[k] === "string" && got.length === chunk.length ? got[k]! : t)));
    }
    return out;
  };
}

const samePlaceholders = (a: string, b: string) =>
  JSON.stringify((a.match(PLACEHOLDER) ?? []).sort()) === JSON.stringify((b.match(PLACEHOLDER) ?? []).map((p) => p.replace(/\s/g, "")).sort());

const translator = env("TRANSLATE_PROVIDER") === "gemini" ? gemini() : sarvam();
const english = JSON.parse(readFileSync(new URL("en.json", dir), "utf8")) as Tree;
const order = flat(english);
const wanted = (process.argv.slice(2) as Language[]).filter((l) => LANGUAGES.includes(l));
const targets = (wanted.length ? wanted : LANGUAGES.filter((l) => l !== "en")) as Language[];

// One language at a time: the APIs rate-limit parallel requests. Each file is written when its language is done.
for (const lang of targets) {
  const file = new URL(`${lang}.json`, dir);
  const existing = new Map(existsSync(file) ? flat(JSON.parse(readFileSync(file, "utf8")) as Tree) : []);
  const values = new Map(order.map(([path, en]) => [path, KEEP.some((r) => r.test(path)) ? en : existing.get(path)!]));
  const missing = order.filter(([path]) => values.get(path) === undefined);
  const texts = await translator(missing.map(([, en]) => en), lang);
  let kept = 0;
  for (const [i, [path, en]] of missing.entries()) {
    const ok = samePlaceholders(en, texts[i]!);
    if (!ok || texts[i] === en) kept++;
    values.set(path, ok ? texts[i]!.replace(/{{\s*(\w+)\s*}}/g, "{{$1}}") : en); // never ship a broken placeholder
  }
  writeFileSync(file, JSON.stringify(build(order, values), null, 2) + "\n");
  console.log(`${lang}: ${missing.length} translated${kept ? `, ${kept} left in English` : ""}`);
}
