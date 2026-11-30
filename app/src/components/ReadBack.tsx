import { filingPlan, type GeoLocation, type Route, type StructuredComplaint } from "@bolo/shared";
import { useRef, useState, type ElementRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Text, View } from "react-native";
import { BUILD_FILING_MODE } from "../lib/filingMode";
import { portalName } from "../lib/portalName";
import { spacing, tokens } from "../theme";
import { Button, Callout, Card, StickyActions, useReducedMotion } from "../ui";
import { useFooter, type FooterHost } from "./footerHost";
import { FilingPlanNotice } from "./FilingPlanNotice";
import { MapPicker } from "./MapPicker";
import { PhotoPicker } from "./PhotoPicker";
import { Heading, useTextStyle } from "./typo";

// The complaint read back before anything is saved (TRD 4.2). Who files it comes first, with the reason when the agent
// cannot; then where (with the map, because the place decides who can file), what, and a pinned action that names what
// will happen. Pass `onFooter` to draw the action bar as the screen's footer; without it the bar sticks to the bottom of the page.
export function ReadBack({ complaint: c, location, ward, accuracyM, route, unsupported, busy, onConfirm, photos, onPhotos, onMovePin, onFooter }: {
  complaint: StructuredComplaint; location: GeoLocation | null; ward: string | null; accuracyM: number | null;
  route: Route | null; unsupported: boolean; busy: boolean; onConfirm: () => void;
  photos: string[]; onPhotos: (uris: string[]) => void; onMovePin: (lat: number, lng: number) => void;
  onFooter?: FooterHost;
}) {
  const { t } = useTranslation();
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
      {assisted && BUILD_FILING_MODE === "rehearsal" ? <Callout tone="testMode" title={t("approval.testModeTitle")}>{t("readback.testModeNote")}</Callout> : null}
      {unsupported ? <Callout tone="danger">{t("loc.confirmBlocked")}</Callout> : null}

      <Heading level={2}>{t("readback.title")}</Heading>
      <View ref={mapBox} style={{ gap: spacing[2] }}>
        <Card>
          <Row label={t("readback.location")} value={location?.address || c.locationText || t("readback.noLocation")} />
          {location ? <MapPicker lat={location.lat} lng={location.lng} onMove={onMovePin} /> : null}
          {location && ward && plan.reason !== "gap" ? <Text style={text("caption", tokens.muted)}>{t("loc.ward", { ward })}</Text> : null}
          {location && accuracyM !== null ? <Text style={text("caption", tokens.muted)}>{t("loc.accuracy", { m: Math.max(1, Math.round(accuracyM)) })}</Text> : null}
          {location ? <Text style={text("caption", nudge ? tokens.ink : tokens.muted)} role={nudge ? "status" : undefined}>{t(nudge ? "readback.movePinNudge" : "readback.movePin")}</Text> : null}
        </Card>
      </View>
      <Card>
        <Row label={t("readback.category")} value={`${t(`category.${c.category}`)} · ${c.summary}`} />
        <Row label={t("readback.severity")} value={t(`severity.${c.severity}`)} />
        <Row label={t("readback.description")} value={c.description} />
        {route && !assisted ? <Row label={t("readback.portalYou")} value={portal!} /> : null}
        {c.anonymousRequested && assisted ? <Text style={text("caption", tokens.muted)}>{t("readback.anonymous")}</Text> : null}
      </Card>
      <Card>
        <Heading level={3}>{t("photo.title")}</Heading>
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
