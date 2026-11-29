import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Every UI string must exist in both languages (TRD 4.3: no hardcoded strings, no missing keys).
const keys = (o: object, pre = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${pre}${k}.`) : [`${pre}${k}`]));
const load = (lang: string) => JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), "utf8"));

test("English and Hindi have the same keys", () => {
  assert.deepEqual(keys(load("hi")).sort(), keys(load("en")).sort());
});
