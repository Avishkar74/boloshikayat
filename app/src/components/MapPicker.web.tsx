import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { radii, spacing, tokens } from "../theme";
import { mapHtml, parseMove, type Props } from "./mapHtml";

// Web version of MapPicker: the same Leaflet page in an iframe (react-native-webview has no web support).
export function MapPicker({ lat, lng, onMove, height = 180 }: Props) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [start] = useState({ lat, lng });
  const draggable = !!onMove;
  const offline = t("loc.mapOffline");
  const srcDoc = useMemo(() => mapHtml(start.lat, start.lng, draggable, tokens.primary, offline), [start, draggable, offline]);

  // srcdoc pages share this page's origin, so the target origin can be exact instead of "*".
  const push = useCallback(() => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ type: "move", lat, lng }), window.location.origin);
  }, [lat, lng]);
  useEffect(push, [push]);

  useEffect(() => {
    if (!onMove) return;
    const listener = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== window.location.origin) return;
      const p = parseMove(e.data);
      if (p) onMove(p.lat, p.lng);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [onMove]);

  return (
    <View style={[styles.wrap, { height }]}>
      {createElement("iframe", {
        ref: frame, srcDoc, title: t("loc.mapLabel"), onLoad: push, tabIndex: -1, style: { border: 0, width: "100%", height: "100%" },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radii.card, overflow: "hidden", borderWidth: 1, borderColor: tokens.edge, marginTop: spacing[2] },
});
