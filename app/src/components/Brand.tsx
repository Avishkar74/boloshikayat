import { StyleSheet, Text, View } from "react-native";
import { fonts, hit, radii, spacing, tokens } from "../theme";

/** The Bolo Shikayat mark (the syllable बो on teal) and wordmark. The name is plain text, the tile is decorative. */
export function Brand({ onDark }: { onDark?: boolean }) {
  return (
    <View style={styles.row}>
      <View style={[styles.tile, onDark && { backgroundColor: tokens.onPrimary }]} aria-hidden>
        <Text style={[fonts.h2, { color: onDark ? tokens.primary : tokens.onPrimary }]}>बो</Text>
      </View>
      <Text style={[fonts.h2, { color: onDark ? tokens.onPrimary : tokens.ink }]}>Bolo Shikayat</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  tile: { width: hit.visual, height: hit.visual, borderRadius: radii.card, backgroundColor: tokens.primary, alignItems: "center", justifyContent: "center" },
});
