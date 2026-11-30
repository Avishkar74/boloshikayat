import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { GeocodeError, searchAddress, type AddressSuggestion } from "../lib/api";
import { colors, radius, space, type } from "../theme";

const DEBOUNCE_MS = 400;
const MIN_CHARS = 3;

// Address search: debounced, up to 5 suggestions from the geocode proxy. Picking one hands the point to
// the parent, which moves the pin and reverse-geocodes it.
export function AddressSearch({ near, onPick }: {
  near?: { lat: number; lng: number }; onPick: (s: AddressSuggestion) => void;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AddressSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    const id = ++seq.current; // a slower, older response must not overwrite a newer one
    if (query.length < MIN_CHARS) { setResults([]); setMessage(null); setBusy(false); return; }
    setBusy(true);
    const timer = setTimeout(() => {
      searchAddress(query, near)
        .then((r) => {
          if (id !== seq.current) return;
          setResults(r);
          setMessage(r.length === 0 ? t("loc.noResults") : null);
        })
        .catch((e) => {
          if (id !== seq.current) return;
          setResults([]);
          const status = e instanceof GeocodeError ? e.status : 0;
          setMessage(status === 429 ? t("loc.searchRateLimited") : status === 503 ? t("loc.searchBusy") : t("loc.searchFailed"));
        })
        .finally(() => { if (id === seq.current) setBusy(false); });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function pick(s: AddressSuggestion) {
    seq.current++; // drop any in-flight search
    setQ(s.label);
    setResults([]);
    setMessage(null);
    setBusy(false);
    onPick(s);
  }

  return (
    <View style={styles.wrap}>
      <TextInput
        style={styles.input} value={q} onChangeText={setQ} placeholder={t("loc.searchPlaceholder")}
        placeholderTextColor={colors.muted} accessibilityLabel={t("loc.searchLabel")} accessibilityHint={t("loc.searchHint")}
        autoCorrect={false} returnKeyType="search"
      />
      {busy && <ActivityIndicator color={colors.primary} style={{ marginTop: space.sm }} />}
      <View accessibilityLiveRegion="polite">
        {message && <Text style={styles.message}>{message}</Text>}
      </View>
      {results.map((s, i) => (
        <Pressable key={`${i}-${s.lat}-${s.lng}`} onPress={() => pick(s)} style={styles.item}
          accessibilityRole="button" accessibilityLabel={t("loc.pickSuggestion", { label: s.label })}>
          <Text style={styles.itemText}>{s.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.sm },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  message: { color: colors.text, fontSize: type.small, marginTop: space.sm, borderLeftWidth: 4, borderColor: colors.secondary, paddingLeft: space.sm },
  item: { minHeight: 48, justifyContent: "center", paddingVertical: space.sm, paddingHorizontal: space.md, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  itemText: { fontSize: type.body, color: colors.text },
});
