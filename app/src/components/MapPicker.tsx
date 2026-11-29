import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { colors, radius } from "../theme";
import { mapHtml, type Props } from "./mapHtml";

// Map with a draggable pin (TRD 4.4). Leaflet + OpenStreetMap tiles in a WebView, so no Maps API key ships
// in the app. shortcut: OSM's public tile server allows light use with attribution only; move to a tile
// provider or Google Maps (with the restricted key) before public launch.

export function MapPicker({ lat, lng, onMove, height = 180 }: Props) {
  // The page is built once from the starting point; later pin moves stay inside the WebView, so the
  // parent can store the moved position without reloading the map.
  const [start] = useState({ lat, lng });
  const draggable = !!onMove;
  const source = useMemo(() => ({ html: mapHtml(start.lat, start.lng, draggable, colors.primary) }), [start, draggable]);
  return (
    <View style={[styles.wrap, { height }]}>
      <WebView
        source={source}
        originWhitelist={["*"]}
        scrollEnabled={false}
        onMessage={(e) => {
          try {
            const p = JSON.parse(e.nativeEvent.data) as { lat: number; lng: number };
            onMove?.(p.lat, p.lng);
          } catch { /* ignore malformed messages */ }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border, marginTop: 8 },
});
