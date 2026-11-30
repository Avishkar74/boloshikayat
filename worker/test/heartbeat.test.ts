import { test } from "node:test";
import assert from "node:assert/strict";
import { startHeartbeat } from "../src/heartbeat.ts";
import { SupabaseJobQueue } from "../src/queue.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("beats at once, then on every interval, and stops on shutdown", async () => {
  const stop = new AbortController();
  let beats = 0;
  startHeartbeat({ beat: async () => { beats++; }, intervalMs: 20, signal: stop.signal });
  await wait(90);
  assert.ok(beats >= 3, `beats so far: ${beats}`);
  stop.abort();
  const after = beats;
  await wait(60);
  assert.equal(beats, after);
});

test("a failing beat is logged once, keeps trying, and logs again after a recovery", async () => {
  const stop = new AbortController();
  const logs: string[] = [];
  let n = 0;
  startHeartbeat({
    beat: async () => { n++; if (n <= 3 || n === 5) throw new Error("down"); },
    intervalMs: 15, signal: stop.signal, log: (m) => logs.push(m),
  });
  await wait(150);
  stop.abort();
  assert.ok(n >= 6, `tried ${n} times`);
  assert.equal(logs.length, 2); // the first outage, then the one after the recovery
  assert.match(logs[0]!, /heartbeat failed: down/);
});

test("the queue's beat calls worker_beat with its worker id and reports an error", async () => {
  const queue = new SupabaseJobQueue("http://127.0.0.1:54321", "k", "a.b.c", "worker-7");
  const calls: [string, unknown][] = [];
  (queue as unknown as { db: unknown }).db = {
    rpc: async (name: string, args: unknown) => { calls.push([name, args]); return { data: null, error: calls.length > 1 ? { message: "no" } : null }; },
  };
  await queue.beat();
  assert.deepEqual(calls[0], ["worker_beat", { p_worker_id: "worker-7" }]);
  await assert.rejects(queue.beat(), /worker_beat: no/);
});
