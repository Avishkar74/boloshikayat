import { createElement, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors, radius } from "../theme";
import { mapHtml, type Props } from "./MapPicker";

// Web version of MapPicker: the same Leaflet page in an iframe (react-native-webview has no web support).
export function MapPicker({ lat, lng, onMove, height = 180 }: Props) {
  const [start] = useState({ lat, lng });
  const draggable = !!onMove;
  const srcDoc = useMemo(() => mapHtml(start.lat, start.lng, draggable, colors.primary), [start, draggable]);

  useEffect(() => {
    if (!onMove) return;
    const listener = (e: MessageEvent) => {
      try {
        const p = JSON.parse(String(e.data)) as { lat?: number; lng?: number };
        if (typeof p.lat === "number" && typeof p.lng === "number") onMove(p.lat, p.lng);
      } catch { /* not ours */ }
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [onMove]);

  return (
    <View style={[styles.wrap, { height }]}>
      {createElement("iframe", { srcDoc, title: "map", style: { border: 0, width: "100%", height: "100%" } })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.md, overflow: "hidden", borderWidth: 1, borderColor: colors.border, marginTop: 8 },
});
