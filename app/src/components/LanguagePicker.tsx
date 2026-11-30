import { LANGUAGE_INFO, type Language } from "@bolo/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { currentLanguage, setLanguage } from "../i18n";
import { moveIndex } from "../lib/roving";
import { web as webOnly } from "../lib/webProps";
import { searchLanguages } from "../lib/languageSearch";
import { saveProfile } from "../lib/profile";
import { hit, radii, spacing, tokens } from "../theme";
import { Field, Icon, Sheet, useFocusRing, useFont } from "../ui";

// Every Sarvam language (TRD decision 23), each in its own script with the English name beside it. A searchable list
// with one Tab stop: arrow keys move through it, Enter or Space chooses. "compact" is the header chip and "row" the
// Settings row; both open the same list in a sheet. Without either, the list is drawn in place (onboarding).

async function choose(l: Language) {
  await setLanguage(l).catch(() => {});
  await saveProfile({ language: l }).catch(() => {}); // signed out or offline: the device keeps the choice
}

export function LanguagePicker({ compact, row }: { compact?: boolean; row?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const lang = currentLanguage();
  const trigger = useFocusRing();
  const label = useFont("label");
  const body = useFont("body");
  const caption = useFont("caption");

  const list = <LanguageList onChoose={(l) => { void choose(l); setOpen(false); }} />;
  if (!compact && !row) return list;

  return (
    <>
      {row ? (
        <Pressable {...trigger.handlers} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${t("language.label")}: ${LANGUAGE_INFO[lang].native}, ${LANGUAGE_INFO[lang].english}`}
          style={[styles.rowButton, trigger.ring]}>
          <Icon name="globe" size={20} color={tokens.primary} />
          <View style={styles.flex}>
            <Text style={[caption, { color: tokens.muted }]}>{t("language.label")}</Text>
            <Text style={[body, { color: tokens.ink }]} {...webOnly({ lang, dir: "auto" })}>{LANGUAGE_INFO[lang].native}{lang !== "en" ? ` · ${LANGUAGE_INFO[lang].english}` : ""}</Text>
          </View>
          <Text style={[label, { color: tokens.primary }]}>{t("language.change")}</Text>
        </Pressable>
      ) : (
        <Pressable {...trigger.handlers} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${t("language.label")}: ${LANGUAGE_INFO[lang].native}`}
          style={[styles.chip, trigger.ring]}>
          <Icon name="globe" size={18} color={tokens.primary} />
          <Text style={[label, { color: tokens.primary }]} {...webOnly({ lang, dir: "auto" })}>{LANGUAGE_INFO[lang].native}</Text>
        </Pressable>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} title={t("language.label")} closeLabel={t("shell.close")}>{list}</Sheet>
    </>
  );
}

function LanguageList({ onChoose }: { onChoose: (l: Language) => void }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [query, setQuery] = useState("");
  const shown = searchLanguages(query);
  const selected = shown.indexOf(lang);
  const [active, setActive] = useState(-1);
  const refs = useRef<(unknown | null)[]>([]);
  const tabStop = active >= 0 && active < shown.length ? active : selected >= 0 ? selected : 0;

  const move = (key: string) => {
    const next = moveIndex(tabStop, key, shown.length);
    if (next < 0) return;
    setActive(next);
    (refs.current[next] as { focus?: () => void } | null)?.focus?.();
  };
  const onKeyDown = (e: { key: string; preventDefault: () => void }) => {
    if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "PageDown", "PageUp"].includes(e.key)) { e.preventDefault(); move(e.key); }
  };
  const web = Platform.OS === "web";
  const listProps = web ? { onKeyDown } as object : {};
  return (
    <View style={styles.list}>
      <Field label={t("language.search")} value={query} onChangeText={(v) => { setQuery(v); setActive(-1); }} placeholder={t("language.searchPlaceholder")} autoCorrect={false} autoCapitalize="none" />
      <View accessibilityRole={web ? undefined : "radiogroup"} aria-label={t("language.label")} style={styles.box} {...webOnly({ role: "listbox" })} {...listProps}>
        {shown.map((l, i) => (
          <Option key={l} l={l} on={l === lang} tabStop={i === tabStop} setRef={(r) => { refs.current[i] = r; }} onChoose={() => onChoose(l)} onFocus={() => setActive(i)} />
        ))}
        {shown.length === 0 && <Text role="status" style={[styles.none, { color: tokens.muted }]}>{t("language.none")}</Text>}
      </View>
    </View>
  );
}

function Option({ l, on, tabStop, setRef, onChoose, onFocus }: { l: Language; on: boolean; tabStop: boolean; setRef: (r: unknown) => void; onChoose: () => void; onFocus: () => void }) {
  const { handlers, ring } = useFocusRing();
  const body = useFont("body");
  const caption = useFont("caption");
  const info = LANGUAGE_INFO[l];
  const web = Platform.OS === "web";
  return (
    <Pressable ref={setRef as never} {...handlers} onFocus={(e) => { handlers.onFocus(e); onFocus(); }} onPress={onChoose}
      role="option" aria-selected={on} accessibilityRole={web ? undefined : "radio"} accessibilityState={{ selected: on }}
      accessibilityLabel={info.native === info.english ? info.english : `${info.native}, ${info.english}`}
      {...(web ? { tabIndex: tabStop ? 0 : -1 } : {})}
      style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { backgroundColor: tokens.sunk }, ring]}>
      <Text style={[body, styles.native, { color: tokens.ink }]} {...webOnly({ lang: l, dir: "auto" })}>{info.native}</Text>
      {info.native !== info.english && <Text style={[caption, { color: tokens.muted }]}>{info.english}</Text>}
      <View style={styles.tick}>{on && <Icon name="check" size={20} color={tokens.primary} />}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  chip: { flexDirection: "row", alignItems: "center", gap: spacing[1], minHeight: hit.floor, paddingHorizontal: spacing[3], borderRadius: radii.pill, borderWidth: 1.5, borderColor: tokens.primary, backgroundColor: tokens.surface },
  rowButton: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: hit.visual + spacing[2], paddingHorizontal: spacing[3], borderRadius: radii.card, borderWidth: 1.5, borderColor: tokens.edge, backgroundColor: tokens.surface },
  list: { gap: spacing[3] },
  box: { borderRadius: radii.card, borderWidth: 1.5, borderColor: tokens.edge, backgroundColor: tokens.surface, overflow: "hidden" },
  option: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: hit.visual, paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderBottomWidth: 1, borderBottomColor: tokens.rule },
  optionOn: { backgroundColor: tokens.primarySoft },
  native: { fontWeight: "600" },
  tick: { marginStart: "auto", width: 20 },
  none: { padding: spacing[4], textAlign: "center" },
});
