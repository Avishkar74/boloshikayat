import Constants from "expo-constants";
import { Platform } from "react-native";
import { savePushToken } from "./requests";

// Push on Android and iOS (TRD 8.1): Expo push tokens over FCM/APNs. Remote push needs an EAS project id
// (`eas init`) and FCM credentials on that project; without them the permission is still asked and the
// in-app Needs you banner still works. The web version is push.web.ts.

type Notifications = typeof import("expo-notifications");
// Loaded lazily so a development build made before expo-notifications was added still starts.
const load = (): Promise<Notifications | null> => import("expo-notifications").catch(() => null);

export async function pushPermission(): Promise<boolean> {
  const N = await load();
  return !!N && (await N.getPermissionsAsync().catch(() => ({ granted: false }))).granted;
}

/** Asks for permission when `ask` is true, then registers this device. Returns whether notifications are allowed. */
export async function enablePush(ask: boolean): Promise<boolean> {
  const N = await load();
  if (!N) return false;
  try {
    const perm = ask ? await N.requestPermissionsAsync() : await N.getPermissionsAsync();
    if (!perm.granted) return false;
    if (Platform.OS === "android") {
      await N.setNotificationChannelAsync("default", { name: "Bolo Shikayat", importance: N.AndroidImportance.HIGH });
    }
    const projectId = Constants.easConfig?.projectId ?? (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
    if (!projectId) {
      console.log("push: no EAS project id, so remote push is off (in-app notices still work)");
      return true;
    }
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    await savePushToken(data, Platform.OS);
    return true;
  } catch (e) {
    console.log("push: not registered:", (e as Error).message);
    return false;
  }
}

/** Opens the screen a tapped notification points to. Returns a cleanup function. */
export function onNotificationOpen(go: (url: string) => void): () => void {
  let sub: { remove(): void } | undefined;
  let stopped = false;
  void load().then((N) => {
    if (!N || stopped) return;
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    sub = N.addNotificationResponseReceivedListener((r) => {
      const url = (r.notification.request.content.data as { url?: string } | null)?.url;
      if (typeof url === "string" && url.startsWith("/")) go(url);
    });
  });
  return () => { stopped = true; sub?.remove(); };
}
