import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CATEGORIES, LANGUAGES, NEEDS_YOU_REASONS, SEVERITIES, STATES, STEP_CODES } from "../src/index.ts";

// The database repeats the contract's lists; this fails when the two drift apart.
const dir = new URL("../../supabase/migrations/", import.meta.url);
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");

function listAfter(marker: string): string[] {
  const start = sql.lastIndexOf(marker); // a later migration may redefine the list
  assert.ok(start >= 0, `missing ${marker} in migrations`);
  const body = sql.slice(start, sql.indexOf(")", sql.indexOf("(", start + marker.length)));
  return [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
}

const cases: [string, readonly string[]][] = [
  ["complaint_state as enum", STATES],
  ["needs_you_reason as enum", NEEDS_YOU_REASONS],
  ["complaints_category_check check (category in", CATEGORIES],
  ["complaints_severity_check check (severity in", SEVERITIES],
  ["complaint_steps_code_check check (code in", STEP_CODES],
  ["profiles_language_check check (language in", LANGUAGES],
  ["complaints_language_check check (language in", LANGUAGES],
  ["conversation_messages_language_check check (language in", LANGUAGES],
];

// Values added later with "alter type public.<name> add value '<value>'".
const added = (marker: string) =>
  marker.endsWith(" as enum")
    ? [...sql.matchAll(new RegExp(`alter type public\\.${marker.split(" ")[0]} add value (?:if not exists )?'([a-z_]+)'`, "g"))].map((m) => m[1]!)
    : [];

for (const [marker, expected] of cases) {
  test(`migration matches contract: ${marker}`, () => {
    assert.deepEqual([...listAfter(marker), ...added(marker)].sort(), [...expected].sort());
  });
}
