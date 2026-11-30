import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSecret, secretProblem } from "../scripts/secret-input.ts";

const secret = "q7Zk1+" + "a".repeat(60) + "==";

test("a pasted secret is cleaned of what the paste added", () => {
  for (const raw of [secret, `  ${secret}\r\n`, `"${secret}"`, `\x1b[200~${secret}\x1b[201~`, `\x16${secret}`]) assert.equal(cleanSecret(raw), secret);
});

test("the usual wrong values are named, without echoing them", () => {
  assert.equal(secretProblem(secret), null);
  for (const [value, says] of [
    ["", /Only 0 characters/], ["abc", /Only 3 characters/],
    ["sb_secret_" + "x".repeat(30), /starts with sb_/],
    ["eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2ln", /starts with eyJ/],
    ["a43cbaa1-2738-4304-8aea-2eecbe249704", /Key ID/],
  ] as const) {
    const problem = secretProblem(value)!;
    assert.match(problem, says);
    if (value.length > 3) assert.ok(!problem.includes(value));
  }
});
