import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { currentLanguage } from "../i18n";
import { otpToAnnounce } from "./readAloud";
import { openRequests, watchRequests } from "./requests";
import { sayNow } from "./voice";

/** Calls out, on whatever screen the user is on, that the portal wants the OTP: the agent waits only a few minutes. */
export function useOtpCallout(active: boolean) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!active) return;
    const said = new Set<number>();
    let alive = true;
    const check = () => openRequests().then((requests) => {
      const otp = alive ? otpToAnnounce(requests, said) : undefined;
      if (!otp) return;
      const kind = otp.field === "otp_practice" ? "otpPractice" : "otp";
      const lang = currentLanguage();
      void sayNow([{ text: t(`push.${kind}Title`), lang }, { text: t(`push.${kind}Body`), lang }]);
    }).catch(() => {});
    void check();
    const stop = watchRequests(() => { void check(); });
    return () => { alive = false; stop(); };
  }, [active, t]);
}
