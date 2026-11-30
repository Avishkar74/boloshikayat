import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { GeocodeError, searchAddress, type AddressSuggestion } from "../lib/api";
import { hit, radii, spacing, tokens } from "../theme";
import { Field, Icon, useFocusRing, useFont } from "../ui";

const DEBOUNCE_MS = 400;
const MIN_CHARS = 3;

// Address search: debounced, up to 5 suggestions from Photon. Picking one hands the point to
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
  const caption = useFont("caption");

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
      <Field label={t("loc.searchLabel")} hint={t("loc.searchHint")} value={q} onChangeText={setQ} placeholder={t("loc.searchPlaceholder")} autoCorrect={false} returnKeyType="search" />
      {busy && <ActivityIndicator color={tokens.primary} style={styles.spinner} accessibilityLabel={t("loc.searching")} />}
      <View role="status" aria-live="polite">
        {message ? (
          <View style={styles.message}>
            <Icon name="info" size={16} color={tokens.ink} />
            <Text style={[caption, { color: tokens.ink, flex: 1 }]}>{message}</Text>
          </View>
        ) : null}
      </View>
      {results.length > 0 && (
        <View role="list" style={styles.list}>
          {results.map((s, i) => <Suggestion key={`${i}-${s.lat}-${s.lng}`} s={s} onPick={() => pick(s)} />)}
        </View>
      )}
    </View>
  );
}

function Suggestion({ s, onPick }: { s: AddressSuggestion; onPick: () => void }) {
  const { t } = useTranslation();
  const { handlers, ring } = useFocusRing();
  const body = useFont("body");
  return (
    <Pressable {...handlers} role="listitem" onPress={onPick} accessibilityRole="button" accessibilityLabel={t("loc.pickSuggestion", { label: s.label })}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: tokens.sunk }, ring]}>
      <Icon name="map-pin" size={18} color={tokens.muted} />
      <Text style={[body, { color: tokens.ink, flex: 1 }]}>{s.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing[2] },
  spinner: { alignSelf: "flex-start" },
  message: { flexDirection: "row", gap: spacing[2], alignItems: "flex-start", padding: spacing[3], borderRadius: radii.card, backgroundColor: tokens.amberSoft, borderWidth: 1, borderColor: tokens.amberEdge },
  list: { borderRadius: radii.card, borderWidth: 1, borderColor: tokens.edge, overflow: "hidden", backgroundColor: tokens.surface },
  item: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: hit.visual, paddingVertical: spacing[2], paddingHorizontal: spacing[3], borderBottomWidth: 1, borderColor: tokens.rule },
});
