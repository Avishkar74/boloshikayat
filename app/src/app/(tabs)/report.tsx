import { localeTag, type GeoLocation, type InputMode, type Language, type Route, type StructuredComplaint } from "@bolo/shared";
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { currentLanguage } from "../../i18n";
import { converse, routeFor, saveAndConfirm, type AddressSuggestion, type SaveAttempt, type SaveResult, type Turn } from "../../lib/api";
import { readBase64 } from "../../lib/bytes";
import { describeError } from "../../lib/errors";
import { AddressSearch } from "../../components/AddressSearch";
import { LanguagePicker } from "../../components/LanguagePicker";
import { MapPicker } from "../../components/MapPicker";
import { PhotoPicker } from "../../components/PhotoPicker";
import { PortalHandoff } from "../../components/PortalHandoff";
import { RecordingBar } from "../../components/RecordingBar";
import { TicketBlock } from "../../components/TicketBlock";
import { currentLocation, describeLocation, type Place } from "../../lib/location";
import { portalName } from "../../lib/portalName";
import { MAX_RECORDING_MS, meterLevel, RECORDING_MIME, RECORDING_OPTIONS } from "../../lib/recorder";
import { supabase } from "../../lib/supabase";
import { colors, radius, space, type } from "../../theme";

// Speaks only when the device has a voice for the language; otherwise the reply is read on screen.
// shortcut: on-device voices are missing for many Indian languages; Sarvam text-to-speech would cover them.
async function speak(text: string, lang: Language) {
  const tag = localeTag(lang);
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  if (lang === "en" || voices.some((v) => v.language.replace("_", "-").toLowerCase().startsWith(tag.slice(0, tag.indexOf("-")).toLowerCase())))
    Speech.speak(text, { language: tag });
}

export default function Home() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [sendingVoice, setSendingVoice] = useState(false);
  const [failedAudio, setFailedAudio] = useState<string | null>(null); // kept until a voice send succeeds, so Retry never re-records
  const [pending, setPending] = useState<StructuredComplaint | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [locStatus, setLocStatus] = useState<LocStatus>("locating");
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const location = place?.location ?? null;
  const route = pending ? routeFor(location, pending) : null;
  const unsupported = !!location?.country && location.country !== "IN";
  const [result, setResult] = useState<SaveResult | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const { isRecording, metering, durationMillis } = useAudioRecorderState(recorder);
  const scroll = useRef<ScrollViewInstance>(null);
  const attempt = useRef<SaveAttempt>({}); // a failed Confirm continues where it stopped, so Retry never saves a second draft

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; Speech.stop(); }; }, []);

  async function locate() {
    setLocStatus("locating");
    const r = await currentLocation().catch(() => ({ reason: "unavailable" as const }));
    if (!alive.current) return;
    if (r.reason === "ok") { setPlace(r.place); setAccuracyM(r.accuracyM); setLocStatus("found"); }
    else setLocStatus(r.reason === "denied" ? "denied" : "unavailable"); // a timeout reads as "unavailable"
  }
  useEffect(() => { void locate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Pin moved or address picked: the accuracy hint no longer applies to the new point.
  async function movePin(lat: number, lng: number, label?: string) {
    const p = await describeLocation(lat, lng);
    if (!alive.current) return;
    if (label && !p.location.address) p.location.address = label;
    attempt.current = {};
    setPlace(p); setAccuracyM(null); setLocStatus("found");
  }

  // Test hook, development builds only: feeds an audio file through exactly the same path as a recording
  // (read, POST as voice, STT, agent, spoken reply). Emulators whose microphone cannot hear real speech use
  // it: push a clip into the app cache and open boloshikayat:///?injectAudio=<file>. See docs/DEVELOPMENT.md.
  const { injectAudio } = useLocalSearchParams<{ injectAudio?: string }>();
  useEffect(() => {
    if (!__DEV__ || !injectAudio || Platform.OS === "web") return;
    const uri = new File(Paths.cache, "inject", injectAudio.replace(/[^\w.-]/g, "")).uri;
    readBase64(uri)
      .then((audioBase64) => {
        console.log(`[voice] injected ${uri} (${Math.round(audioBase64.length * 0.75)} bytes, ${RECORDING_MIME}, lang=${lang})`);
        return send("voice", { audioBase64 });
      })
      .catch((e) => console.log(`[voice] injection failed: ${String(e)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injectAudio]);

  async function send(mode: InputMode, payload: { text?: string; audioBase64?: string }) {
    setBusy(true);
    setSendingVoice(mode === "voice");
    setError(null);
    const history = turns.map(({ role, text }) => ({ role, text }));
    // A typed message shows at once; a voice message shows when its transcript comes back.
    if (mode === "text") setTurns((prev) => [...prev, { role: "user", text: payload.text!, mode }]);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    try {
      const res = await converse({
        language: lang, mode, history,
        ...payload, ...(mode === "voice" ? { audioMimeType: RECORDING_MIME } : {}),
      });
      const agentTurn: Turn = { role: "agent", text: res.reply, mode };
      if (__DEV__ && mode === "voice") console.log(`[voice] transcript="${res.transcript}" ready=${res.ready} reply="${res.reply}"`);
      // Voice with no recognisable speech gets only the agent's "say that again", no empty user bubble.
      setTurns((prev) => mode === "text" || !res.transcript
        ? [...prev, agentTurn]
        : [...prev, { role: "user", text: res.transcript, mode }, agentTurn]);
      if (mode === "voice") void speak(res.reply, lang); // reply in the user's mode
      setPending(res.ready ? res.complaint : null);
      attempt.current = {}; // the draft changed, so an earlier half-saved one no longer applies
      setFailedAudio(null);
    } catch (e) {
      if (mode === "voice" && payload.audioBase64) setFailedAudio(payload.audioBase64);
      setError(describeError(e, t));
    } finally {
      setBusy(false);
      setSendingVoice(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  // Stops the recorder; with discard the audio is dropped (Cancel), otherwise it is sent.
  async function stopRecording(discard: boolean) {
    try {
      await recorder.stop();
      if (discard || !recorder.uri) return;
      const audioBase64 = await readBase64(recorder.uri);
      if (__DEV__) console.log(`[voice] recorded ${recorder.uri} (${Math.round(audioBase64.length * 0.75)} bytes, ${RECORDING_MIME}, lang=${lang})`);
      return await send("voice", { audioBase64 });
    } catch (e) {
      setError(describeError(e, t));
    }
  }

  async function onMic() {
    if (isRecording) return stopRecording(false);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) return setMicDenied(true);
      setMicDenied(false);
      setFailedAudio(null);
      setError(null);
      Speech.stop();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      setError(describeError(e, t));
    }
  }

  // Stop and send automatically at the speech-to-text limit, so a long message is never rejected.
  useEffect(() => {
    if (!isRecording) return;
    const timer = setTimeout(() => { void onMic(); }, MAX_RECORDING_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  function onSendText() {
    const value = text.trim();
    if (!value || busy) return;
    setText("");
    send("text", { text: value });
  }

  async function onConfirm() {
    if (!pending || unsupported) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await saveAndConfirm({
        complaint: pending, location: location && { ...location, accuracyM }, language: lang, turns, photoUris: photos, attempt: attempt.current,
      }));
    } catch (e) {
      setError(describeError(e, t));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setTurns([]); setPending(null); setResult(null); setError(null); setPhotos([]); setFailedAudio(null); attempt.current = {}; setText("");
  }

  if (result) return <Done result={result} description={pending?.description ?? ""} place={location?.address || pending?.locationText} onNew={reset} />;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t("app.name")}</Text>
        <LanguagePicker compact />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <LocationBanner status={locStatus} unsupported={unsupported} near={location ?? undefined}
          onRetry={() => { void locate(); }} onPick={(s) => { void movePin(s.lat, s.lng, s.label); }} />
        <ScrollView ref={scroll} contentContainerStyle={styles.chat}>
          {turns.length === 0 && <Text style={styles.prompt}>{t("home.prompt")}</Text>}
          {turns.map((m, i) => (
            <View key={i} style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.agentBubble]}>
              <Text style={m.role === "user" ? styles.userText : styles.agentText}>{m.text}</Text>
            </View>
          ))}
          {busy && (
            <View style={styles.busyRow} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.primary} />
              {sendingVoice && <Text style={styles.hint}>{t("home.transcribing")}</Text>}
            </View>
          )}
          {pending && (
            <ReadBack complaint={pending} location={location} ward={place?.ward ?? null} accuracyM={accuracyM} route={route}
              unsupported={unsupported} busy={busy} onConfirm={onConfirm} photos={photos} onPhotos={(u) => { attempt.current = {}; setPhotos(u); }}
              onMovePin={(lat, lng) => { void movePin(lat, lng); }} />
          )}
          {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          {failedAudio && !busy && (
            <Pressable onPress={() => send("voice", { audioBase64: failedAudio })} style={styles.retry}
              accessibilityRole="button" accessibilityLabel={t("home.retryVoice")}>
              <Text style={styles.retryText}>{t("home.retryVoice")}</Text>
            </Pressable>
          )}
        </ScrollView>

        {micDenied && (
          <View style={styles.deniedRow}>
            <Text style={[styles.warning, { flex: 1, marginHorizontal: 0 }]}>{t("home.micDenied")}</Text>
            {Platform.OS !== "web" && (
              <Pressable onPress={() => { Linking.openSettings().catch(() => {}); }} style={styles.retry}
                accessibilityRole="button" accessibilityLabel={t("home.openSettings")}>
                <Text style={styles.retryText}>{t("home.openSettings")}</Text>
              </Pressable>
            )}
          </View>
        )}
        {isRecording && <RecordingBar elapsedMs={durationMillis ?? 0} level={meterLevel(metering)} onCancel={() => { void stopRecording(true); }} />}
        <View style={styles.inputBar}>
          <MicButton recording={isRecording} disabled={busy} onPress={onMic} label={isRecording ? t("home.listening") : t("home.prompt")} />
          <TextInput
            style={styles.input} value={text} onChangeText={setText} placeholder={t("home.placeholder")}
            placeholderTextColor={colors.muted} onSubmitEditing={onSendText} returnKeyType="send" editable={!isRecording}
          />
          <Pressable onPress={onSendText} disabled={busy || !text.trim()} style={[styles.send, (busy || !text.trim()) && { opacity: 0.4 }]}
            accessibilityRole="button" accessibilityLabel={t("home.send")}>
            <Text style={styles.sendText}>{t("home.send")}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MicButton({ recording, disabled, onPress, label }: { recording: boolean; disabled: boolean; onPress: () => void; label: string }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!recording) return pulse.setValue(1);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.15, duration: 500, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [recording, pulse]);
  return (
    <Animated.View style={{ transform: [{ scale: pulse }] }}>
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
        style={[styles.mic, recording && { backgroundColor: colors.danger }, disabled && { opacity: 0.5 }]}>
        <Text style={styles.micIcon}>{recording ? "■" : "🎤"}</Text>
      </Pressable>
    </Animated.View>
  );
}

type LocStatus = "locating" | "denied" | "unavailable" | "found";

// Location state above the chat, shown before the user records: locating, denied, unavailable, or an area
// we do not serve. Denied/unavailable/unsupported offer address search; denied also offers settings.
function LocationBanner({ status, unsupported, near, onRetry, onPick }: {
  status: LocStatus; unsupported: boolean; near?: { lat: number; lng: number };
  onRetry: () => void; onPick: (s: AddressSuggestion) => void;
}) {
  const { t } = useTranslation();
  const [searching, setSearching] = useState(false);
  if (status === "found" && !unsupported) return null;
  if (status === "locating") {
    return (
      <View style={styles.deniedRow} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.hint}>{t("loc.locating")}</Text>
      </View>
    );
  }
  const failed = status !== "found";
  return (
    <View style={{ marginHorizontal: space.lg }} accessibilityLiveRegion="polite">
      {unsupported && (
        <View style={[styles.warning, { marginHorizontal: 0 }]} accessibilityRole="alert">
          <Text style={{ fontWeight: "700", color: colors.text }}>{t("loc.outsideTitle")}</Text>
          <Text style={{ color: colors.text }}>{t("loc.outsideBody")}</Text>
        </View>
      )}
      {failed && <Text style={[styles.warning, { marginHorizontal: 0 }]}>{status === "denied" ? t("loc.denied") : t("loc.unavailable")}</Text>}
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        {status === "denied" && Platform.OS !== "web" && (
          <Pressable onPress={() => { Linking.openSettings().catch(() => {}); }} style={styles.retry}
            accessibilityRole="button" accessibilityLabel={t("loc.openSettings")}>
            <Text style={styles.retryText}>{t("loc.openSettings")}</Text>
          </Pressable>
        )}
        {failed && (
          <Pressable onPress={onRetry} style={styles.retry} accessibilityRole="button" accessibilityLabel={t("loc.retry")}>
            <Text style={styles.retryText}>{t("loc.retry")}</Text>
          </Pressable>
        )}
        {!unsupported && (
          <Pressable onPress={() => setSearching((v) => !v)} style={styles.retry} accessibilityRole="button"
            accessibilityLabel={t("loc.searchAddress")} accessibilityState={{ expanded: searching }}>
            <Text style={styles.retryText}>{t("loc.searchAddress")}</Text>
          </Pressable>
        )}
      </View>
      {(searching || unsupported) && <AddressSearch near={near} onPick={onPick} />}
    </View>
  );
}

function ReadBack({ complaint: c, location, ward, accuracyM, route, unsupported, busy, onConfirm, photos, onPhotos, onMovePin }: {
  complaint: StructuredComplaint; location: GeoLocation | null; ward: string | null; accuracyM: number | null;
  route: Route | null; unsupported: boolean; busy: boolean; onConfirm: () => void;
  photos: string[]; onPhotos: (uris: string[]) => void; onMovePin: (lat: number, lng: number) => void;
}) {
  const { t } = useTranslation();
  const blocked = busy || unsupported;
  const assisted = route?.assisted ?? false;
  const action = busy ? t("readback.saving") : t(assisted ? "readback.confirm" : "readback.save");
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{t("readback.title")}</Text>
      <Row label={t("readback.category")} value={`${t(`category.${c.category}`)} · ${c.summary}`} />
      <Row label={t("readback.location")} value={location?.address || c.locationText || t("readback.noLocation")} />
      {location && <MapPicker lat={location.lat} lng={location.lng} onMove={onMovePin} />}
      {location && ward && <Text style={styles.hint}>{t("loc.ward", { ward })}</Text>}
      {location && accuracyM !== null && <Text style={styles.hint}>{t("loc.accuracy", { m: Math.max(1, Math.round(accuracyM)) })}</Text>}
      {location && <Text style={styles.hint}>{t("readback.movePin")}</Text>}
      <Row label={t("readback.severity")} value={t(`severity.${c.severity}`)} />
      <Row label={t("readback.portal")} value={route ? portalName(t, route.channel.id) : t("readback.noPortal")} />
      {route && !assisted && <Text style={styles.hint}>{t("readback.handoff")}</Text>}
      <Row label={t("readback.description")} value={c.description} />
      <Text style={[styles.rowLabel, { marginTop: space.md }]}>{t("photo.title")}</Text>
      <PhotoPicker uris={photos} onChange={onPhotos} />
      {c.anonymousRequested && assisted && <Text style={styles.hint}>{t("readback.anonymous")}</Text>}
      {unsupported && <Text style={styles.warning} accessibilityRole="alert">{t("loc.confirmBlocked")}</Text>}
      <Pressable onPress={onConfirm} disabled={blocked} style={[styles.confirm, blocked && { opacity: 0.5 }]} accessibilityRole="button"
        accessibilityLabel={action} accessibilityState={{ disabled: blocked, busy }}>
        <Text style={styles.confirmText}>{action}</Text>
      </Pressable>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ marginTop: space.sm }}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function Done({ result, description, place, onNew }: { result: SaveResult; description: string; place?: string | null; onNew: () => void }) {
  const { t } = useTranslation();
  const ok = result.assisted;
  const title = ok ? t("done.title") : result.portal ? t("handoff.saved") : t("done.noRouteTitle");
  const body = ok ? t("done.body", { portal: portalName(t, result.portal!) }) : result.portal ? null : t("done.noRouteBody");
  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.done}>
        <View style={[styles.doneBadge, { backgroundColor: ok ? colors.successBg : colors.surface, borderColor: ok ? colors.successBg : colors.secondary }]}>
          <Text style={[styles.doneIcon, { color: ok ? colors.onSuccess : colors.secondary }]}>{ok || result.portal ? "✓" : "!"}</Text>
        </View>
        <Text style={styles.doneTitle}>{title}</Text>
        {body && <Text style={styles.doneBody}>{body}</Text>}
        {result.portal && <TicketBlock complaintId={result.complaintId} />}
        {!ok && result.portal && <PortalHandoff channelId={result.portal} description={description} place={place} />}
        {result.portal && (
          <Pressable onPress={() => router.push(`/complaint/${result.complaintId}`)} style={[styles.confirm, { marginTop: space.xxl }]}
            accessibilityRole="button" accessibilityLabel={t(ok ? "done.viewProgress" : "handoff.view")}>
            <Text style={styles.confirmText}>{t(ok ? "done.viewProgress" : "handoff.view")}</Text>
          </Pressable>
        )}
        <Pressable onPress={onNew} style={[styles.secondaryButton, { marginTop: result.portal ? space.md : space.xxl }]} accessibilityRole="button"
          accessibilityLabel={t("home.newComplaint")}>
          <Text style={styles.secondaryButtonText}>{t("home.newComplaint")}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  secondaryButton: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { color: colors.primary, fontSize: type.body, fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: space.md },
  title: { fontSize: type.title, fontWeight: "700", color: colors.primary },
  chat: { padding: space.lg, paddingBottom: space.xxl },
  prompt: { fontSize: type.hero, fontWeight: "600", color: colors.text, textAlign: "center", marginTop: space.xxl * 2 },
  bubble: { maxWidth: "85%", padding: space.md, borderRadius: radius.md, marginTop: space.sm },
  userBubble: { alignSelf: "flex-end", backgroundColor: colors.userBubble },
  agentBubble: { alignSelf: "flex-start", backgroundColor: colors.agentBubble, borderWidth: 1, borderColor: colors.border },
  userText: { color: colors.onPrimary, fontSize: type.body },
  agentText: { color: colors.text, fontSize: type.body },
  error: { color: colors.danger, marginTop: space.md, textAlign: "center" },
  busyRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, marginTop: space.md },
  retry: { alignSelf: "center", minHeight: 44, minWidth: 44, paddingHorizontal: space.lg, marginTop: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  retryText: { color: colors.primary, fontWeight: "700", fontSize: type.body },
  deniedRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.lg },
  // saffron text on ivory is too low-contrast, so warnings are charcoal on white with a saffron edge
  warning: { color: colors.text, backgroundColor: colors.surface, borderLeftWidth: 4, borderColor: colors.secondary, marginTop: space.sm, marginHorizontal: space.lg, padding: space.sm, fontWeight: "600" },
  inputBar: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  mic: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  micIcon: { fontSize: 24, color: colors.onPrimary },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text },
  send: { minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.secondary, justifyContent: "center" },
  sendText: { color: colors.onSecondary, fontWeight: "700" },
  card: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardTitle: { fontSize: type.title, fontWeight: "700", color: colors.text },
  rowLabel: { fontSize: type.small, color: colors.muted },
  rowValue: { fontSize: type.body, color: colors.text },
  confirm: { marginTop: space.lg, minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  confirmText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700" },
  done: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  doneBadge: { alignSelf: "center", width: 112, height: 112, borderRadius: 56, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  doneIcon: { fontSize: 56, fontWeight: "700" },
  doneTitle: { fontSize: type.hero, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.lg },
  doneBody: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.md },
});
