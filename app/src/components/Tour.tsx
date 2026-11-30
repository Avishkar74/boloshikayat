import type { StructuredComplaint } from "@bolo/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { routeFor } from "../lib/api";
import { currentLocation, describeLocation, type Place } from "../lib/location";
import { spacing, tokens } from "../theme";
import { Button, Callout, Card, Heading, LinkButton, Screen, StickyActions, useFont } from "../ui";
import { ChatBubble, Composer } from "./Chat";
import { ComplaintCard } from "./ComplaintCard";
import { LocationCard } from "./LocationCard";
import { ReadBack } from "./ReadBack";
import { SavedView } from "./SavedView";

// The first-time demo (TRD decision 32): the app's own screens with a sample complaint. Nothing is sent to the
// agent or saved; only "Show my location" reads the device's position, to put it on the map.

const STEPS = ["speak", "place", "check", "saved", "track"] as const;
const SAMPLE_ID = "5a4b3c2d-0000-4000-8000-000000000000";

export function Tour({ onDone, doneLabel }: { onDone: () => void; doneLabel: string }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [mine, setMine] = useState<{ place: Place; accuracyM: number | null } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationFailed, setLocationFailed] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const body = useFont("body");
  const label = useFont("label");
  const step = STEPS[index]!;
  const last = index === STEPS.length - 1;

  const go = (i: number) => { setIndex(i); scroll.current?.scrollTo({ y: 0, animated: false }); };
  const next = () => (last ? onDone() : go(index + 1));

  const sample: Place = {
    location: { lat: 12.9609, lng: 77.6387, address: t("tour.address"), city: "Bengaluru", ward: "Domluru", state: "Karnataka", country: "IN" },
    ward: "Domluru", geocoded: true,
  };
  const place = mine?.place ?? sample;
  const complaint: StructuredComplaint = {
    category: "pothole", summary: t("tour.summary"), description: t("tour.description"), severity: "high",
    locationText: t("tour.address"), anonymousRequested: false, userWords: t("tour.userSays"),
  };
  const route = routeFor(place.location, complaint);

  async function showMine() {
    setLocating(true);
    setLocationFailed(false);
    const r = await currentLocation().catch(() => ({ reason: "unavailable" as const }));
    setLocating(false);
    if (r.reason === "ok") setMine({ place: r.place, accuracyM: r.accuracyM });
    else setLocationFailed(true);
  }

  return (
    <Screen scroll={false} contentStyle={styles.page}
      footer={(
        <StickyActions>
          {index > 0 ? <Button label={t("detail.back")} variant="secondary" onPress={() => go(index - 1)} fullWidth /> : null}
          <Button label={last ? doneLabel : t("tour.next")} onPress={next} fullWidth />
        </StickyActions>
      )}>
      <View style={styles.top}>
        <Text style={[label, { color: tokens.muted }]}>{t("tour.badge")} · {t("tour.progress", { step: index + 1, total: STEPS.length })}</Text>
        <LinkButton label={t("tour.skip")} onPress={onDone} />
      </View>
      {/* the coach card sits above the real screen so it never covers a button being explained */}
      <Card accent="info">
        <View role="status" aria-live="polite" style={styles.coach}>
          <Heading level={1}>{t(`tour.${step}Title`)}</Heading>
          <Text style={[body, { color: tokens.ink }]}>{t(`tour.${step}Body`)}</Text>
        </View>
      </Card>

      <View style={styles.stage}>
        {step === "saved" ? (
          <SavedView result={{ complaintId: SAMPLE_ID, portal: route?.channel.id ?? null, assisted: route?.assisted ?? false }}
            description={complaint.description} place={place.location.address} onView={next} onNew={next} />
        ) : (
          <ScrollView ref={scroll} contentContainerStyle={styles.content}>
            {step === "speak" && (
              <>
                <ChatBubble role="user" text={t("tour.userSays")} />
                <ChatBubble role="agent" text={t("tour.agentSays")} />
                <Composer busy={false} text="" onText={() => {}} onMic={next} onSend={next} />
              </>
            )}
            {step === "place" && (
              <>
                <Button label={t("tour.showLocation")} icon="map-pin" variant="secondary" loading={locating} onPress={() => { void showMine(); }} />
                {locationFailed && <Callout tone="needsYou">{t("tour.locationFailed")}</Callout>}
                <LocationCard inline place={place} accuracyM={mine?.accuracyM ?? null}
                  onMove={(lat, lng) => { void describeLocation(lat, lng).then((p) => setMine({ place: p, accuracyM: null })); }} />
              </>
            )}
            {step === "check" && (
              <ReadBack complaint={complaint} location={place.location} ward={place.ward} accuracyM={mine?.accuracyM ?? null} route={route}
                unsupported={false} busy={false} onConfirm={next} photos={[]} onPhotos={() => {}} onMovePin={() => {}} />
            )}
            {step === "track" && (
              <>
                <ComplaintCard onPress={next} item={{ category: "pothole", state: "needs_you", summary: complaint.summary,
                  portal_id: "karnataka_ipgrs", ticket_number: null, created_at: new Date().toISOString() }} />
                <Callout tone="needsYou" title={t("push.needsInfoTitle")}>{t("needsYou.field.father_spouse_name")}</Callout>
              </>
            )}
          </ScrollView>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[3] },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  coach: { gap: spacing[1] },
  stage: { flex: 1 },
  content: { gap: spacing[3], paddingBottom: spacing[4] },
});
