import type { PhoneAdmin } from "./link.ts";

// PhoneAdmin over Supabase REST and GoTrue admin endpoints, as the service role.

export function supabasePhoneAdmin(cfg: { url: string; serviceKey: string; dailyLimit: number; fetch?: typeof fetch }): PhoneAdmin {
  const f = cfg.fetch ?? fetch;
  const headers = { apikey: cfg.serviceKey, authorization: `Bearer ${cfg.serviceKey}`, "content-type": "application/json" };
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await f(`${cfg.url}${path}`, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`${path.split("?")[0]} ${res.status}`);
    return res;
  };
  const rpc = async (name: string, args: unknown) => {
    const res = await call(`/rest/v1/rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
    return res.status === 204 ? null : res.json(); // a void function replies with no body
  };

  return {
    consumeAttempt: async (userId) => (await rpc("consume_phone_link_attempt", { p_user: userId, p_limit: cfg.dailyLimit })) === true,
    findByAlias: async (alias) => {
      const id = await rpc("find_user_by_alias", { p_email: alias });
      return typeof id === "string" ? { id } : null;
    },
    hasComplaints: async (userId) =>
      ((await (await call(`/rest/v1/complaints?user_id=eq.${encodeURIComponent(userId)}&select=id&limit=1`)).json()) as unknown[]).length > 0,
    upgrade: async (userId, alias, e164) => {
      await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "PUT",
        // app_metadata.phone_alias is what lets this account hold the alias (migration 20261130200000).
        body: JSON.stringify({ email: alias, email_confirm: true, phone: e164, phone_confirm: true, app_metadata: { phone_alias: alias }, user_metadata: { phone_verified: true } }),
      });
      await rpc("finalize_phone_link", { p_user: userId, p_mobile: e164.slice(-10) });
    },
    magicLinkHash: async (alias) => {
      const body = await (await call("/auth/v1/admin/generate_link", { method: "POST", body: JSON.stringify({ type: "magiclink", email: alias }) })).json() as { hashed_token?: string };
      if (!body.hashed_token) throw new Error("generate_link returned no token");
      return body.hashed_token;
    },
  };
}
