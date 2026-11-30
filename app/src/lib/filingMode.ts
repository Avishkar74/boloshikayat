// Whether the public site tells people filing is a test. The worker runs in rehearsal mode until the owner switches
// it to live, so the safe default is "test": set EXPO_PUBLIC_FILING_MODE=live in the same release that sets SUBMIT_MODE=live.
export const isTestMode = (mode: string | undefined = process.env.EXPO_PUBLIC_FILING_MODE): boolean => mode !== "live";
