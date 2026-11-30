import { LEAFLET_CSS, LEAFLET_JS } from "./leafletAsset";

// Shared by MapPicker.tsx (WebView) and MapPicker.web.tsx (iframe). Its own file because on web
// "./MapPicker" resolves to MapPicker.web.tsx itself.

export type Props = { lat: number; lng: number; onMove?: (lat: number, lng: number) => void; height?: number };

/** A message from the map page is accepted only with finite, in-range coordinates. */
export function parseMove(data: unknown): { lat: number; lng: number } | null {
  try {
    const p = (typeof data === "string" ? JSON.parse(data) : data) as { lat?: unknown; lng?: unknown } | null;
    if (typeof p?.lat !== "number" || typeof p.lng !== "number") return null;
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) return null;
    return { lat: p.lat, lng: p.lng };
  } catch {
    return null;
  }
}

// Tiles: CARTO Voyager raster (OpenStreetMap data), attribution required by both.
// shortcut: CARTO's free basemaps are for light, non-commercial use; move to a paid tile plan at scale.
// Leaflet itself is bundled (leafletAsset.ts). `window.__move(lat, lng)` recentres the page when the parent
// gets coordinates later; the page posts {lat, lng} to the parent on drag or tap.
export function mapHtml(lat: number, lng: number, draggable: boolean, pin: string, offlineMessage: string) {
  const safeJs = LEAFLET_JS.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>${LEAFLET_CSS}</style>
<style>html,body,#m{margin:0;height:100%}#off{display:none;position:absolute;left:8px;right:8px;top:8px;z-index:1000;background:#fff;color:#222;font:14px sans-serif;padding:8px;border-left:4px solid #E8890C;border-radius:4px}</style></head><body><div id="m"></div><div id="off" role="alert"></div><script>${safeJs}</script><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([${lat},${lng}],17);
var tiles=L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',{subdomains:'abcd',maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'}).addTo(map);
var off=document.getElementById('off');off.textContent=${JSON.stringify(offlineMessage)};
var bad=0;tiles.on('tileerror',function(){bad++;if(bad>=2)off.style.display='block';});tiles.on('tileload',function(){bad=0;off.style.display='none';});
var icon=L.divIcon({className:'',html:'<div style="width:22px;height:22px;border-radius:11px;background:${pin};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>',iconSize:[22,22],iconAnchor:[11,11]});
var m=L.marker([${lat},${lng}],{draggable:${draggable},icon:icon,keyboard:false}).addTo(map);
var origin=(window.origin&&window.origin!=='null')?window.origin:'*';
function send(p){var s=JSON.stringify(p);if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(s);}else if(window.parent!==window){window.parent.postMessage(s,origin);}}
window.__move=function(la,ln){if(typeof la!=='number'||typeof ln!=='number'||!isFinite(la)||!isFinite(ln))return;var c=m.getLatLng();if(Math.abs(c.lat-la)<1e-6&&Math.abs(c.lng-ln)<1e-6)return;m.setLatLng([la,ln]);map.setView([la,ln],map.getZoom());};
window.addEventListener('message',function(e){if(window.parent!==window&&e.source!==window.parent)return;try{var p=JSON.parse(e.data);if(p&&p.type==='move')window.__move(p.lat,p.lng);}catch(x){}});
m.on('dragend',function(){var p=m.getLatLng();send({lat:p.lat,lng:p.lng});});
${draggable ? "map.on('click',function(e){m.setLatLng(e.latlng);send({lat:e.latlng.lat,lng:e.latlng.lng});});" : ""}
</script></body></html>`;
}
