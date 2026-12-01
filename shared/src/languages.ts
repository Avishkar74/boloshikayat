import type { Language } from "./complaint.ts";

// Every language Sarvam's speech-to-text (saaras:v4) and translation (sarvam-translate:v1) support:
// English and the 22 scheduled languages of India. The app's codes are Sarvam's without "-IN".
export const LANGUAGE_INFO: Record<Language, { english: string; native: string; rtl?: true }> = {
  en: { english: "English", native: "English" },
  hi: { english: "Hindi", native: "हिन्दी" },
  bn: { english: "Bengali", native: "বাংলা" },
  gu: { english: "Gujarati", native: "ગુજરાતી" },
  kn: { english: "Kannada", native: "ಕನ್ನಡ" },
  ml: { english: "Malayalam", native: "മലയാളം" },
  mr: { english: "Marathi", native: "मराठी" },
  od: { english: "Odia", native: "ଓଡ଼ିଆ" },
  pa: { english: "Punjabi", native: "ਪੰਜਾਬੀ" },
  ta: { english: "Tamil", native: "தமிழ்" },
  te: { english: "Telugu", native: "తెలుగు" },
  as: { english: "Assamese", native: "অসমীয়া" },
  brx: { english: "Bodo", native: "बड़ो" },
  doi: { english: "Dogri", native: "डोगरी" },
  kok: { english: "Konkani", native: "कोंकणी" },
  ks: { english: "Kashmiri", native: "کٲشُر", rtl: true },
  mai: { english: "Maithili", native: "मैथिली" },
  mni: { english: "Manipuri", native: "মৈতৈলোন্" },
  ne: { english: "Nepali", native: "नेपाली" },
  sa: { english: "Sanskrit", native: "संस्कृतम्" },
  sat: { english: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ" },
  sd: { english: "Sindhi", native: "سنڌي", rtl: true },
  ur: { english: "Urdu", native: "اردو", rtl: true },
};

/** Sarvam's language_code, e.g. "hi-IN". */
export const sarvamCode = (l: Language): string => `${l}-IN`;

/** A BCP-47 tag for dates and text-to-speech. Odia is "or" there, not Sarvam's "od". */
export const localeTag = (l: Language): string => (l === "od" ? "or-IN" : `${l}-IN`);

/** The languages Sarvam's text-to-speech (Bulbul) speaks; for the others the app stays quiet. */
export const SARVAM_SPOKEN: readonly Language[] = ["bn", "en", "gu", "hi", "kn", "ml", "mr", "od", "pa", "ta", "te"];
