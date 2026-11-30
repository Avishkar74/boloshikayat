import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { radii, spacing, tokens } from "../theme";
import { mapHtml, parseMove, type Props } from "./mapHtml";

// Map with a draggable pin (TRD 4.4). Leaflet (bundled) + OpenStreetMap tiles in a WebView, so no Maps API key
// ships in the app.

export function MapPicker({ lat, lng, onMove, height = 180 }: Props) {
  const { t } = useTranslation();
  const ref = useRef<InstanceType<typeof WebView>>(null);
  // The page is built once from the starting point; later coordinates (a slow GPS fix, a searched address)
  // are pushed into the live page with __move, and pin drags stay inside it.
  const [start] = useState({ lat, lng });
  const draggable = !!onMove;
  const offline = t("loc.mapOffline");
  // baseUrl gives tile requests a Referer; OpenStreetMap refuses requests from an inline page without one.
  const source = useMemo(() => ({
    html: mapHtml(start.lat, start.lng, draggable, tokens.primary, offline), baseUrl: "https://bolo-shikayat.vercel.app/",
  }), [start, draggable, offline]);
  const push = () => ref.current?.injectJavaScript(`window.__move&&window.__move(${Number(lat)},${Number(lng)});true;`);
  useEffect(push, [lat, lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[styles.wrap, { height }]} accessible accessibilityLabel={t("loc.mapLabel")}>
      <WebView
        ref={ref}
        source={source}
        originWhitelist={["*"]}
        scrollEnabled={false}
        onLoadEnd={push}
        onMessage={(e) => {
          const p = parseMove(e.nativeEvent.data);
          if (p) onMove?.(p.lat, p.lng);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radii.card, overflow: "hidden", borderWidth: 1, borderColor: tokens.edge, marginTop: spacing[2] },
});
