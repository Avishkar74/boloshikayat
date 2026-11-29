import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { colors, radius } from "../theme";

// Map with a draggable pin (TRD 4.4). Leaflet + OpenStreetMap tiles in a WebView, so no Maps API key ships
// in the app. shortcut: OSM's public tile server allows light use with attribution only; move to a tile
// provider or Google Maps (with the restricted key) before public launch.

export type Props = { lat: number; lng: number; onMove?: (lat: number, lng: number) => void; height?: number };

export function mapHtml(lat: number, lng: number, draggable: boolean, pin: string) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([${lat},${lng}],17);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
var icon=L.divIcon({className:'',html:'<div style="width:22px;height:22px;border-radius:11px;background:${pin};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',iconSize:[22,22],iconAnchor:[11,11]});
var m=L.marker([${lat},${lng}],{draggable:${draggable},icon:icon}).addTo(map);
function send(p){var s=JSON.stringify(p);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s);}else if(window.parent!==window){window.parent.postMessage(s,'*');}}
m.on('dragend',function(){var p=m.getLatLng();send({lat:p.lat,lng:p.lng});});
${draggable ? "map.on('click',function(e){m.setLatLng(e.latlng);send({lat:e.latlng.lat,lng:e.latlng.lng});});" : ""}
</script></body></html>`;
}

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
