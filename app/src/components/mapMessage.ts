// Pure helpers for the map page (no React Native imports, so node --test can run them).

/** A message from the map page is accepted only with finite, in-range coordinates. */
export function parseMove(data: unknown): { lat: number; lng: number } | null {
  try {
    const p = (typeof data === "string" ? JSON.parse(data) : data) as { lat?: unknown; lng?: unknown } | null;
    if (typeof p?.lat !== "number" || typeof p.lng !== "number") return null;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return null;
    return { lat: p.lat, lng: p.lng };
  } catch {
    return null;
  }
}

/** JSON for a <script> block: "<" is escaped so a translated string can never close the script. */
export const safeJson = (v: unknown): string => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
