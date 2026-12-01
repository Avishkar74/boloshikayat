import { filingPlan, type GeoLocation, type Language, type Route, type StructuredComplaint } from "@bolo/shared";
import { useRef, useState, type ElementRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Text, View } from "react-native";
import { portalName } from "../lib/portalName";
import { readBackText } from "../lib/readAloud";
import { canSpeak, say, stopSpeaking } from "../lib/voice";
import { spacing, tokens } from "../theme";
import { Button, Callout, Card, LinkButton, StickyActions, useReducedMotion } from "../ui";
import { useFooter, type FooterHost } from "./footerHost";
import { FilingPlanNotice } from "./FilingPlanNotice";
import { MapPicker } from "./MapPicker";
import { PhotoPicker } from "./PhotoPicker";
import { Heading, useTextStyle } from "./typo";

// The complaint read back before anything is saved (TRD 4.2). Who files it comes first (a title and one line), with the
// test-mode line under it; then "Is this right?": where (the map, because the place decides who can file), what, photos,
// and a pinned action that names what will happen. Pass `onFooter` to draw the action bar as the screen's footer; without it the bar sticks to the bottom of the page.
export function ReadBack({ complaint: c, location, route, unsupported, busy, onConfirm, photos, onPhotos, onMovePin, onFooter }: {
  complaint: StructuredComplaint; location: GeoLocation | null;
  route: Route | null; unsupported: boolean; busy: boolean; onConfirm: () => void;
  photos: string[]; onPhotos: (uris: string[]) => void; onMovePin: (lat: number, lng: number) => void;
  onFooter?: FooterHost;
}) {
  const { t, i18n } = useTranslation();
  const text = useTextStyle();
  const reduced = useReducedMotion();
  const mapBox = useRef<ElementRef<typeof View>>(null);
  const [nudge, setNudge] = useState(false);
  // A hosted bar is only re-sent when its label changes, so it calls the latest onConfirm (photos or the pin may have changed since).
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  const portal = route ? portalName(t, route.channel.id) : null;
  const plan = filingPlan({ channelId: route?.channel.id ?? null, lat: location?.lat, lng: location?.lng, category: c.category });
  const assisted = plan.who === "agent";
  // The button names the action: the agent files it, the user files it on the portal, or it is only kept as a draft.
  const label = busy ? t("readback.saving") : assisted ? t("readback.fileForMe") : plan.who === "you" ? t("readback.saveGoto", { portal }) : t("readback.saveDraft");

  function adjustPin() {
    setNudge(true);
    const el = mapBox.current as unknown as { scrollIntoView?: (o: object) => void } | null;
    if (Platform.OS === "web") el?.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
  }

  const bar = (
    <StickyActions>
      <Button label={label} fullWidth loading={busy} disabled={unsupported} disabledReason={t("loc.confirmBlocked")} onPress={() => confirm.current()} icon={assisted ? "send" : undefined} />
    </StickyActions>
  );
  const hosted = useFooter(onFooter, bar, [label, busy, unsupported]);
  // Without a screen footer the bar sticks to the bottom of the scrolling page (web); on Android it ends the card.
  const sticky = Platform.OS === "web" ? ({ position: "sticky", bottom: 0, marginHorizontal: -spacing[4] } as object) : undefined;

  return (
    <View style={{ gap: spacing[4], marginTop: spacing[4] }}>
      <FilingPlanNotice plan={plan} portal={portal} category={c.category} onAdjustPin={location ? adjustPin : undefined} />
      {unsupported ? <Callout tone="danger">{t("loc.confirmBlocked")}</Callout> : null}

      <Heading level={2}>{t("readback.title")}</Heading>
      {canSpeak(i18n.language as Language) ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing[4] }}>
          <LinkButton label={t("readback.listen")} onPress={() => { void say(readBackText(t, c, location, route), i18n.language as Language); }} />
          <LinkButton label={t("readback.stop")} tone="muted" onPress={stopSpeaking} />
        </View>
      ) : null}
      <View ref={mapBox} style={{ gap: spacing[2] }}>
        <Card>
          <Text style={text("body")}>{location?.address || c.locationText || t("readback.noLocation")}</Text>
          {location ? <MapPicker lat={location.lat} lng={location.lng} onMove={onMovePin} /> : null}
          {location ? <Text style={text("caption", nudge ? tokens.ink : tokens.muted)} role={nudge ? "status" : undefined}>{t(nudge ? "readback.movePinNudge" : "readback.movePin")}</Text> : null}
        </Card>
      </View>
      <Card>
        {/* the summary was just said in the reply, so only the kind and urgency, then what goes to the portal */}
        <Text style={text("label", tokens.muted)}>{t(`category.${c.category}`)} · {t(`severity.${c.severity}`)}</Text>
        <Row label={t("readback.description")} value={c.description} />
        {c.anonymousRequested && assisted ? <Text style={text("caption", tokens.muted)}>{t("readback.anonymous")}</Text> : null}
        <PhotoPicker uris={photos} onChange={onPhotos} />
      </Card>
      {hosted ? null : <View style={sticky}>{bar}</View>}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const text = useTextStyle();
  return (
    <View style={{ gap: 2 }}>
      <Text style={text("caption", tokens.muted)}>{label}</Text>
      <Text style={text("body")}>{value}</Text>
    </View>
  );
}
