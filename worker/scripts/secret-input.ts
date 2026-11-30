// What can go wrong with a pasted JWT secret, in words that say what to do. Never returns the value itself.

/** Drops what a paste can add: bracketed-paste markers, the paste key itself, quotes and spaces. */
export const cleanSecret = (raw: string): string =>
  raw.replace(/\x1b\[20[01]~|[\x00-\x1f]/g, "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();

export function secretProblem(value: string): string | null {
  if (/^sb_(publishable|secret)_/.test(value)) return "That is an API key (it starts with sb_), not the JWT secret.";
  if (/^eyJ[\w-]*\.[\w-]+\.[\w-]+$/.test(value)) return "That is an API key such as anon or service_role (it starts with eyJ), not the JWT secret.";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return "That is a Key ID, not the JWT secret.";
  if (value.length < 20) return `Only ${value.length} characters arrived, too few to be the JWT secret.`;
  return null;
}
