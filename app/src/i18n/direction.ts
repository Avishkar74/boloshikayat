// Right-to-left languages among the 23 supported: Urdu, Kashmiri and Sindhi (Perso-Arabic script).
export const RTL_LANGUAGES: readonly string[] = ["ur", "ks", "sd"];

export const isRtl = (lang: string): boolean => RTL_LANGUAGES.includes(lang);
