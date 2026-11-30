import { useEffect, useState } from "react";
import { Platform } from "react-native";

/** False while the browser reports no network. Native has no connectivity module installed, so it reports true and relies on request errors. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.onLine : true));
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}
