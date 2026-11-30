import type { ChatMessage } from "../../../../shared/src/index.ts";
import { type Audio, type Fetch, type JsonChatModel, ProviderError, type Transcriber } from "../ai/ports.ts";
import type { Language } from "../../../../shared/src/index.ts";

// Cost guard for `converse`: a per-user daily cap on LLM/STT calls, a history cap, and detection of
// provider quota errors so they are not reported to the user as "not understood".

export const DEFAULT_DAILY_LIMIT = 60; // text + voice turns per user per UTC day
export const DEFAULT_DAILY_AUDIO_LIMIT = 25; // voice turns (speech-to-text) per user per UTC day
export const MAX_HISTORY_MESSAGES = 12;

export type Limits = { daily: number; audio: number };

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : fallback;
};

export function limitsFromEnv(env: (name: string) => string | undefined): Limits {
  return {
    daily: positiveInt(env("CONVERSE_DAILY_LIMIT"), DEFAULT_DAILY_LIMIT),
    audio: positiveInt(env("CONVERSE_DAILY_AUDIO_LIMIT"), DEFAULT_DAILY_AUDIO_LIMIT),
  };
}

/** Only the most recent messages go to the LLM, whatever the client sent. */
export const capHistory = (history: ChatMessage[], max = MAX_HISTORY_MESSAGES): ChatMessage[] => history.slice(-max);

/** Counters reset at UTC midnight (the SQL day), so that is when a blocked user may retry. */
export function secondsUntilUtcMidnight(now: Date = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export type UsageResult = { allowed: boolean; converseCalls: number; audioCalls: number };

/** Atomically counts one turn for the user via public.consume_usage (service role only). */
export async function consumeUsage(
  config: { url: string; serviceKey: string; fetch?: Fetch },
  userId: string,
  audio: boolean,
  limits: Limits,
): Promise<UsageResult> {
  const res = await (config.fetch ?? fetch)(`${config.url}/rest/v1/rpc/consume_usage`, {
    method: "POST",
    headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`, "content-type": "application/json" },
    body: JSON.stringify({ p_user: userId, p_audio: audio, p_limit: limits.daily, p_audio_limit: limits.audio }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`consume_usage ${res.status}`);
  const [row] = await res.json() as { allowed: boolean; converse_calls: number; audio_calls: number }[];
  if (!row) throw new Error("consume_usage returned no row");
  return { allowed: row.allowed, converseCalls: row.converse_calls, audioCalls: row.audio_calls };
}

/** A provider refusing to serve us: key, credits, quota, rate limit or overload (not a bad request). */
export function isProviderBusy(e: unknown): boolean {
  if (!(e instanceof ProviderError)) return false;
  // 401/402/403: a wrong key or spent credits must not look to the user like speech we did not understand
  return [401, 402, 403, 429, 503, 529].includes(e.status) || /quota|resource_exhausted|rate.?limit/i.test(e.message);
}

/**
 * Wraps the provider ports for one request. The agent swallows provider errors into "not understood",
 * so this records whether the last provider call failed with a quota/overload error.
 */
export class BusyTracker {
  busy = false;

  chat(inner: JsonChatModel): JsonChatModel {
    return { completeJson: (request) => this.track(() => inner.completeJson(request)) };
  }

  transcriber(inner: Transcriber): Transcriber {
    return { transcribe: (audio: Audio, language: Language) => this.track(() => inner.transcribe(audio, language)) };
  }

  private async track<T>(call: () => Promise<T>): Promise<T> {
    try {
      const result = await call();
      this.busy = false;
      return result;
    } catch (e) {
      this.busy = isProviderBusy(e);
      throw e;
    }
  }
}
