import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LANGUAGES } from "@bolo/shared";

// Every UI string must exist in every language (TRD 4.3: no hardcoded strings, no missing keys), with the
// same {{placeholders}} as the English, or i18next would show a raw "{{portal}}".
const flat = (o: object, pre = ""): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, `${pre}${k}.`) : [[`${pre}${k}`, v as string]]));
const load = (lang: string) => new Map(flat(JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), "utf8"))));
const placeholders = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort().join();
const en = load("en");

for (const lang of LANGUAGES.filter((l) => l !== "en")) {
  test(`${lang} has every English key with the same placeholders`, () => {
    const other = load(lang);
    assert.deepEqual([...other.keys()].sort(), [...en.keys()].sort());
    for (const [key, text] of en) assert.equal(placeholders(other.get(key)!), placeholders(text), `${lang}: ${key}`);
  });
}

// Every literal t("...") key used in the source exists in English (dynamic keys like `category.${x}` are skipped).
import { readdirSync, statSync } from "node:fs";
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));

test("every literal t() key in the source exists in en.json", () => {
  const root = fileURLToPath(new URL("../src", import.meta.url)); // pathname breaks on Windows drive letters
  const missing: string[] = [];
  for (const file of walk(root).filter((f) => /\.tsx?$/.test(f))) {
    for (const m of readFileSync(file, "utf8").matchAll(/\bt\(\s*(["'])([\w.]+)\1/g)) if (!en.has(m[2]!)) missing.push(`${file}: ${m[2]}`);
  }
  assert.deepEqual(missing, []);
});

test("the English and Hindi texts no longer call a ready-to-file complaint a practice run", () => {
  for (const lang of ["en", "hi"]) for (const [key, text] of load(lang)) assert.ok(!/practice run|अभ्यास/i.test(text), `${lang}: ${key}`);
});
