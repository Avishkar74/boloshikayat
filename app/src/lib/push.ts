import Constants from "expo-constants";
import { Platform } from "react-native";
import { forgetPushToken, savePushToken } from "./requests";

// Push on Android and iOS (TRD 8.1): Expo push tokens over FCM/APNs. Remote push needs an EAS project id
// (app.json extra.eas.projectId) and FCM credentials on that project. Without a project id, enablePush
// returns false so the UI never says "on" for a device that cannot receive push. The web version is push.web.ts.

type Notifications = typeof import("expo-notifications");
// Loaded lazily so a development build made before expo-notifications was added still starts.
const load = (): Promise<Notifications | null> => import("expo-notifications").catch(() => null);

// Registered at module level, before any screen mounts, so a notification that arrives while the app is open is shown.
void load().then((N) => N?.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
}));

/** Two Android channels: the OTP must interrupt (max importance); status updates are normal. */
async function ensureChannels(N: Notifications): Promise<void> {
  if (Platform.OS !== "android") return;
  await N.setNotificationChannelAsync("otp", { name: "OTP", importance: N.AndroidImportance.MAX });
  await N.setNotificationChannelAsync("status", { name: "Complaint updates", importance: N.AndroidImportance.DEFAULT });
}

const projectIdOf = (): string | undefined =>
  Constants.easConfig?.projectId ?? (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;

export async function pushPermission(): Promise<boolean> {
  const N = await load();
  return !!N && (await N.getPermissionsAsync().catch(() => ({ granted: false }))).granted;
}

/** Asks for permission when `ask` is true, then registers this device. True only when push can really reach this device. */
export async function enablePush(ask: boolean): Promise<boolean> {
  const N = await load();
  if (!N) return false;
  try {
    const perm = ask ? await N.requestPermissionsAsync() : await N.getPermissionsAsync();
    if (!perm.granted) return false;
    await ensureChannels(N);
    const projectId = projectIdOf();
    if (!projectId) {
      console.log("push: no EAS project id, so remote push is off (in-app notices still work)");
      return false;
    }
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    await savePushToken(data, Platform.OS);
    return true;
  } catch (e) {
    console.log("push: not registered:", (e as Error).message);
    return false;
  }
}

/** Removes this device's push address from the server (call before signing out). Best effort. */
export async function forgetPush(): Promise<void> {
  try {
    const N = await load();
    const projectId = projectIdOf();
    if (!N || !projectId) return;
    await forgetPushToken((await N.getExpoPushTokenAsync({ projectId })).data);
  } catch (e) {
    console.log("push: could not forget this device:", (e as Error).message);
  }
}

/** Only in-app paths: starts with one "/" (never "//host" or a full URL). */
const safeUrl = (u: unknown): string | null => (typeof u === "string" && /^\/(?!\/)/.test(u) ? u : null);

let lastHandled: string | undefined;

/** Opens the screen a tapped notification points to, also when the tap launched the app. Returns a cleanup function. */
export function onNotificationOpen(go: (url: string) => void): () => void {
  let sub: { remove(): void } | undefined;
  let stopped = false;
  const handle = (r: { notification: { request: { identifier: string; content: { data?: unknown } } } } | null) => {
    if (!r || stopped) return;
    const id = r.notification.request.identifier;
    if (id === lastHandled) return; // the same tap is reported by both the cold-start query and the listener
    const url = safeUrl((r.notification.request.content.data as { url?: unknown } | null)?.url);
    if (!url) return;
    lastHandled = id;
    go(url);
  };
  void load().then(async (N) => {
    if (!N || stopped) return;
    sub = N.addNotificationResponseReceivedListener(handle);
    handle(await N.getLastNotificationResponseAsync().catch(() => null));
  });
  return () => { stopped = true; sub?.remove(); };
}
