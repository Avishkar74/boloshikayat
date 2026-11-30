import { LANGUAGE_INFO, LANGUAGES, type Language } from "@bolo/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { currentLanguage, setLanguage } from "../i18n";
import { saveProfile } from "../lib/profile";
import { colors, radius, space, type } from "../theme";

// Every Sarvam language (TRD decision 23), each in its own script with the English name under it.
// "compact" is a header button that opens the same list in a sheet.

async function choose(l: Language) {
  await setLanguage(l).catch(() => {});
  await saveProfile({ language: l }).catch(() => {}); // signed out or offline: the device keeps the choice
}

export function LanguagePicker({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const lang = currentLanguage();

  const list = (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {LANGUAGES.map((l) => (
        <Pressable key={l} onPress={() => { void choose(l); setOpen(false); }} accessibilityRole="radio"
          accessibilityState={{ selected: lang === l }} accessibilityLabel={LANGUAGE_INFO[l].english}
          style={[styles.option, lang === l && styles.optionOn]}>
          <Text style={[styles.native, lang === l && styles.on]}>{LANGUAGE_INFO[l].native}</Text>
          {l !== "en" && <Text style={[styles.english, lang === l && styles.on]}>{LANGUAGE_INFO[l].english}</Text>}
        </Pressable>
      ))}
    </View>
  );
  if (!compact) return list;

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={styles.button} accessibilityRole="button" accessibilityLabel={t("language.label")}>
        <Text style={styles.buttonText}>{LANGUAGE_INFO[lang].native} ▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t("detail.back")}>
          <Pressable style={styles.sheet} onPress={() => {}} accessible={false}>
            <Text style={styles.title}>{t("language.label")}</Text>
            <ScrollView>{list}</ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  option: { minWidth: 104, flexGrow: 1, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  native: { color: colors.text, fontSize: type.body, fontWeight: "700" },
  english: { color: colors.muted, fontSize: type.small },
  on: { color: colors.onPrimary },
  button: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary },
  buttonText: { color: colors.primary, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(37,43,42,0.45)", justifyContent: "center", padding: space.lg },
  sheet: { maxHeight: "85%", width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg },
  title: { color: colors.text, fontSize: type.title, fontWeight: "700", marginBottom: space.md },
});
