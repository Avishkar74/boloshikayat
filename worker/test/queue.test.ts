import { test } from "node:test";
import assert from "node:assert/strict";
import { SupabaseJobQueue } from "../src/queue.ts";

type Handler = (m: { payload: unknown }) => Promise<void>;

/** A queue whose Supabase client is replaced by a fake Realtime channel and RPC. */
function fakeQueue(opts: { status?: string; rpc?: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> } = {}) {
  const queue = new SupabaseJobQueue("http://127.0.0.1:54321", "k", "a.b.c", "w");
  const rpcCalls: string[] = [];
  let handler: Handler | undefined;
  let removed = 0;
  const channel = {
    on: (_t: string, _f: unknown, h: Handler) => { handler = h; return channel; },
    subscribe: (cb: (s: string) => void) => { setTimeout(() => cb(opts.status ?? "SUBSCRIBED"), 0); return channel; },
  };
  (queue as unknown as { db: unknown }).db = {
    channel: () => channel,
    removeChannel: async () => { removed++; },
    rpc: async (name: string, args: Record<string, unknown>) => { rpcCalls.push(name); return (opts.rpc ?? (async () => ({ data: true, error: null })))(name, args); },
  };
  return { queue, rpcCalls, send: (payload: unknown) => handler!({ payload }), removed: () => removed };
}

test("an OTP is handed on only after the database acks it; junk never uses up the ack", async () => {
  const f = fakeQueue();
  const ch = await f.queue.openOtpChannel();
  for (const junk of [{}, { otp: "abc", requestId: 1 }, { otp: "", requestId: 1 }, { otp: "123456" }, { otp: "123456", requestId: "x" }, null, "str"]) await f.send(junk);
  assert.deepEqual(f.rpcCalls, []);
  const next = ch.next();
  await f.send({ otp: "123456", requestId: 5 });
  assert.equal(await next, "123456");
  assert.deepEqual(f.rpcCalls, ["worker_ack_otp"]);
  await ch.close();
  assert.equal(f.removed(), 1);
});

test("an OTP the database does not confirm, or an rpc that throws, is dropped without an unhandled rejection", async () => {
  const refused = fakeQueue({ rpc: async () => ({ data: false, error: null }) });
  const ch = await refused.queue.openOtpChannel();
  await refused.send({ otp: "123456", requestId: 5 });
  let got = false;
  void ch.next().then(() => { got = true; });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(got, false);

  const throwing = fakeQueue({ rpc: async () => { throw new Error("network"); } });
  await throwing.queue.openOtpChannel();
  await throwing.send({ otp: "123456", requestId: 5 }); // resolves, does not reject
});

test("the OTP is never written to the console", async () => {
  const seen: string[] = [];
  const orig = [console.log, console.error, console.warn];
  console.log = console.error = console.warn = (...a: unknown[]) => { seen.push(a.join(" ")); };
  try {
    const f = fakeQueue({ rpc: async () => { throw new Error("boom"); } });
    await f.queue.openOtpChannel();
    await f.send({ otp: "987654", requestId: 5 });
  } finally { [console.log, console.error, console.warn] = orig; }
  assert.ok(!seen.join("\n").includes("987654"));
});

test("a channel that fails to subscribe is removed and the error surfaces", async () => {
  for (const status of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]) {
    const f = fakeQueue({ status });
    await assert.rejects(f.queue.openOtpChannel(), new RegExp(status));
    assert.equal(f.removed(), 1, status);
  }
});
