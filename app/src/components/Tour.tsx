import type { StructuredComplaint } from "@bolo/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { routeFor } from "../lib/api";
import { currentLocation, describeLocation, type Place } from "../lib/location";
import { colors, radius, space, type } from "../theme";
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
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Text style={styles.badge}>{t("tour.badge")} · {t("tour.progress", { step: index + 1, total: STEPS.length })}</Text>
        <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel={t("tour.skip")} style={styles.skip}>
          <Text style={styles.link}>{t("tour.skip")}</Text>
        </Pressable>
      </View>
      <View style={styles.coach} accessibilityLiveRegion="polite">
        <Text style={styles.coachTitle} accessibilityRole="header">{t(`tour.${step}Title`)}</Text>
        <Text style={styles.coachBody}>{t(`tour.${step}Body`)}</Text>
      </View>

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
              </>
            )}
            {step === "place" && (
              <>
                <Pressable onPress={() => { void showMine(); }} disabled={locating} style={styles.outline} accessibilityRole="button"
                  accessibilityLabel={t("tour.showLocation")} accessibilityState={{ busy: locating }}>
                  {locating ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.outlineText}>📍 {t("tour.showLocation")}</Text>}
                </Pressable>
                {locationFailed && <Text style={styles.warning} accessibilityRole="alert">{t("tour.locationFailed")}</Text>}
                <LocationCard place={place} accuracyM={mine?.accuracyM ?? null}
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
                <View style={styles.notice}>
                  <Text style={styles.noticeTitle}>🔔 {t("push.needsInfoTitle")}</Text>
                  <Text style={styles.coachBody}>{t("needsYou.field.father_spouse_name")}</Text>
                </View>
              </>
            )}
          </ScrollView>
        )}
        {step === "speak" && <Composer recording={false} busy={false} text="" onText={() => {}} onMic={next} onSend={next} />}
      </View>

      <View style={styles.bar}>
        {index > 0 ? (
          <Pressable onPress={() => go(index - 1)} style={[styles.outline, styles.half]} accessibilityRole="button" accessibilityLabel={t("detail.back")}>
            <Text style={styles.outlineText}>{t("detail.back")}</Text>
          </Pressable>
        ) : <View style={styles.half} />}
        <Pressable onPress={next} style={[styles.primary, styles.half]} accessibilityRole="button" accessibilityLabel={last ? doneLabel : t("tour.next")}>
          <Text style={styles.primaryText}>{last ? doneLabel : t("tour.next")}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.lg, minHeight: 48 },
  badge: { color: colors.muted, fontSize: type.small, fontWeight: "700" },
  skip: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontWeight: "600", fontSize: type.body },
  // the coach card sits above the real screen so it never covers a button being explained
  coach: { marginHorizontal: space.lg, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.successBg },
  coachTitle: { color: colors.text, fontSize: type.title, fontWeight: "700" },
  coachBody: { color: colors.text, fontSize: type.body, marginTop: space.xs, lineHeight: 22 },
  stage: { flex: 1, marginTop: space.sm },
  content: { padding: space.lg, paddingTop: 0 },
  warning: { color: colors.text, borderLeftWidth: 4, borderColor: colors.secondary, paddingLeft: space.sm, marginTop: space.sm },
  notice: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.secondary, backgroundColor: colors.surface },
  noticeTitle: { color: colors.text, fontSize: type.body, fontWeight: "700" },
  bar: { flexDirection: "row", gap: space.sm, padding: space.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  half: { flex: 1 },
  primary: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700", textAlign: "center" },
  outline: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: space.md },
  outlineText: { color: colors.primary, fontSize: type.body, fontWeight: "700", textAlign: "center" },
});
