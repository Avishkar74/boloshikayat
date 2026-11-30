import { LANGUAGE_INFO, LANGUAGES, type Language } from "@bolo/shared";

// Filters the 23 languages by what the person types, in either name: "hin", "हिन्", "tamil", "ta".
const fold = (s: string): string => s.normalize("NFKD").toLowerCase().trim();

export function searchLanguages(query: string): Language[] {
  const q = fold(query);
  if (!q) return [...LANGUAGES];
  return LANGUAGES.filter((l) => fold(LANGUAGE_INFO[l].english).includes(q) || fold(LANGUAGE_INFO[l].native).includes(q) || l === q);
}
