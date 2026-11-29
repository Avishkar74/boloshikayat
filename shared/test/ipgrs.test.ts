import { test } from "node:test";
import assert from "node:assert/strict";
import { formatIpgrsDescription, IPGRS_DESCRIPTION, isValidIpgrsDescription } from "../src/index.ts";

const base = {
  summary: "Pothole near Domluru flyover",
  category: "pothole" as const,
  locationText: "100 Feet Road, near Domluru flyover",
  severity: "high" as const,
};
const wordCount = (s: string) => s.split(" ").filter(Boolean).length;

test("strips characters the portal rejects, keeps commas and periods", () => {
  const out = formatIpgrsDescription({ ...base, description:
    "Huge pothole (2-3 ft) on 100 Feet Road! Two-wheelers slip; 3 accidents @ night... Fix it ASAP?! \"Urgent\" #roads" });
  assert.ok(isValidIpgrsDescription(out), out);
  assert.match(out, /^Huge pothole 2 3 ft on 100 Feet Road\. Two wheelers slip\. 3 accidents night\./);
  assert.doesNotMatch(out, /[!?;:()"#@\-]/);
});

test("expands a short description to at least 25 words from the complaint's own fields", () => {
  const out = formatIpgrsDescription({ ...base, description: "Big pothole." });
  assert.ok(wordCount(out) >= IPGRS_DESCRIPTION.minWords, `${wordCount(out)} words: ${out}`);
  assert.ok(isValidIpgrsDescription(out), out);
  assert.match(out, /^Big pothole\. The problem is at 100 Feet Road, near Domluru flyover\./);
});

test("keeps Kannada text", () => {
  const kannada = "ಇಂದಿರಾನಗರ ಮೆಟ್ರೋ ನಿಲ್ದಾಣದ ಸಮೀಪ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ";
  const out = formatIpgrsDescription({ ...base, description: kannada });
  assert.ok(out.startsWith(kannada), out);
  assert.ok(isValidIpgrsDescription(out), out);
});

test("cuts long text to the word and character limits", () => {
  const out = formatIpgrsDescription({ ...base, description: "The road is broken near the junction. ".repeat(80) });
  assert.ok(wordCount(out) <= IPGRS_DESCRIPTION.maxWords && out.length <= IPGRS_DESCRIPTION.maxChars, `${wordCount(out)} words`);
  assert.ok(isValidIpgrsDescription(out));
  const longWords = formatIpgrsDescription({ ...base, description: "Extraordinarily ".repeat(200) });
  assert.ok(longWords.length <= IPGRS_DESCRIPTION.maxChars);
});

test("is idempotent and falls back to the summary when the description is all symbols", () => {
  const once = formatIpgrsDescription({ ...base, description: "Pothole!!! on the road, bikes slip" });
  assert.equal(formatIpgrsDescription({ ...base, description: once }), once);
  const fromSummary = formatIpgrsDescription({ ...base, description: "!!! ??? ###" });
  assert.match(fromSummary, /^Pothole near Domluru flyover\./);
  assert.ok(isValidIpgrsDescription(fromSummary));
});
