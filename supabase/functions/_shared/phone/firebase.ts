// Verifies a Firebase Auth ID token (RS256) without the Firebase Admin SDK, using WebCrypto only.
// Keys come from Google's securetoken JWKS. Works in Deno (Edge Functions) and Node (tests).

export const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const CLOCK_SKEW_S = 60;
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_MIN_REFRESH_MS = 60 * 1000;

export type Jwk = { kid: string; kty: string; n: string; e: string; alg?: string };
/** `force` asks for a fresh key set (a token signed with a key the cache has not seen yet). */
export type FetchJwks = (force?: boolean) => Promise<Jwk[]>;

export type PhoneClaims = { uid: string; phoneNumber: string };

export class TokenError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
    this.name = "TokenError";
  }
}

const b64urlBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const raw = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const parseJson = (s: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlBytes(s)));
    if (v && typeof v === "object") return v as Record<string, unknown>;
  } catch { /* falls through */ }
  throw new TokenError("malformed");
};

/** JWKS fetcher with an in-memory cache (Google rotates keys about daily). */
export function cachedJwks(fetchFn: typeof fetch = fetch, now: () => number = Date.now): FetchJwks {
  let cache: { keys: Jwk[]; at: number } | null = null;
  return async (force = false) => {
    // A forced refresh is rate limited so a stream of forged key ids cannot make us hammer Google.
    if (cache && now() - cache.at < (force ? JWKS_MIN_REFRESH_MS : JWKS_TTL_MS)) return cache.keys;
    const res = await fetchFn(JWKS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`jwks ${res.status}`);
    const body = await res.json() as { keys?: Jwk[] };
    if (!Array.isArray(body.keys)) throw new Error("jwks malformed");
    cache = { keys: body.keys, at: now() };
    return cache.keys;
  };
}

/** Throws TokenError unless the token is a valid, unexpired Firebase phone sign-in for this project. */
export async function verifyFirebasePhoneToken(
  token: string,
  opts: { projectId: string; fetchJwks: FetchJwks; now?: () => number },
): Promise<PhoneClaims> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => !p)) throw new TokenError("malformed");
  const [h, p, s] = parts as [string, string, string];
  const header = parseJson(h);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new TokenError("bad_header");

  const findKey = (keys: Jwk[]) => keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  const jwk = findKey(await opts.fetchJwks()) ?? findKey(await opts.fetchJwks(true));
  if (!jwk) throw new TokenError("unknown_key");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new TokenError("bad_signature");

  const c = parseJson(p);
  const nowS = Math.floor((opts.now ?? Date.now)() / 1000);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const exp = num(c.exp), iat = num(c.iat), authTime = num(c.auth_time);
  if (c.iss !== `https://securetoken.google.com/${opts.projectId}`) throw new TokenError("bad_issuer");
  if (c.aud !== opts.projectId) throw new TokenError("bad_audience");
  if (exp === null || exp + CLOCK_SKEW_S < nowS) throw new TokenError("expired");
  if (iat === null || iat - CLOCK_SKEW_S > nowS) throw new TokenError("issued_in_future");
  if (authTime !== null && authTime - CLOCK_SKEW_S > nowS) throw new TokenError("issued_in_future");
  if (typeof c.sub !== "string" || !c.sub) throw new TokenError("no_subject");
  const provider = (c.firebase as { sign_in_provider?: unknown } | undefined)?.sign_in_provider;
  if (provider !== "phone") throw new TokenError("not_phone_sign_in");
  if (typeof c.phone_number !== "string" || !c.phone_number) throw new TokenError("no_phone");
  return { uid: c.sub, phoneNumber: c.phone_number };
}
