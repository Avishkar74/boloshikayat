import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/** True while the on-screen keyboard is up. Native: keyboard events. Web: the visual viewport shrinks well below the window. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") {
      const vv = globalThis.visualViewport;
      if (!vv) return;
      const check = () => setOpen(globalThis.innerHeight - vv.height > 150);
      vv.addEventListener("resize", check);
      return () => vv.removeEventListener("resize", check);
    }
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
}
