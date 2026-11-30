import { Alert, Platform } from "react-native";

// react-native-web's Alert.alert does nothing, so on the web these fall back to the browser's own dialogs.
// Without this, validation messages, the "delete my data" confirmation and the phone-switch warning never appear.

/** Shows a short message. */
export function notify(message: string): void {
  if (Platform.OS === "web") globalThis.alert?.(message);
  else Alert.alert(message);
}

/** Asks the person to confirm. Resolves true on confirm, false on cancel. */
export function confirmAction(opts: { title: string; body: string; confirm: string; cancel: string; destructive?: boolean }): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(globalThis.confirm?.(`${opts.title}\n\n${opts.body}`) ?? false);
  return new Promise((resolve) => {
    Alert.alert(opts.title, opts.body, [
      { text: opts.cancel, style: "cancel", onPress: () => resolve(false) },
      { text: opts.confirm, style: opts.destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
