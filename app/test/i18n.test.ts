import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
