import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { LANGUAGES, type Language } from "@bolo/shared";
import en from "./en.json";
import hi from "./hi.json";

const KEY = "language";

export function isLanguage(x: unknown): x is Language {
  return (LANGUAGES as readonly unknown[]).includes(x);
}

const deviceLanguage = getLocales()[0]?.languageCode;

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng: isLanguage(deviceLanguage) ? deviceLanguage : "en",
  fallbackLng: "en", // "Other" and the regional languages fall back to English in the MVP
  interpolation: { escapeValue: false },
});

AsyncStorage.getItem(KEY).then((saved) => {
  if (isLanguage(saved)) i18n.changeLanguage(saved);
}).catch(() => {});

export async function setLanguage(lang: Language): Promise<void> {
  await i18n.changeLanguage(lang);
  await AsyncStorage.setItem(KEY, lang);
}

export const currentLanguage = (): Language => (isLanguage(i18n.language) ? i18n.language : "en");

export default i18n;
