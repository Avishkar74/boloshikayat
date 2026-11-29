import AsyncStorage from "@react-native-async-storage/async-storage";

// Onboarding (TRD 4.1). On by default; EXPO_PUBLIC_ONBOARDING=off skips it (the MVP development setup).
// Completion is remembered on the device; consent is also saved on the profile (consent_at).

const KEY = "onboarding.v1.done";

export const onboardingEnabled = (process.env.EXPO_PUBLIC_ONBOARDING ?? "on").toLowerCase() !== "off";

let done = false;

/** Reads the device flag once at start-up (storage errors count as "not done"). */
export async function loadOnboarding(): Promise<void> {
  done = (await AsyncStorage.getItem(KEY).catch(() => null)) === "1";
}

export const needsOnboarding = (): boolean => onboardingEnabled && !done;

export async function finishOnboarding(): Promise<void> {
  done = true;
  await AsyncStorage.setItem(KEY, "1").catch(() => {});
}

/** Settings → "Show the introduction again". */
export async function resetOnboarding(): Promise<void> {
  done = false;
  await AsyncStorage.removeItem(KEY).catch(() => {});
}
