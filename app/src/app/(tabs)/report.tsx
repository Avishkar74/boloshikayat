import type { InputMode, StructuredComplaint } from "@bolo/shared";
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { currentLanguage } from "../../i18n";
import { converse, routeFor, saveAndConfirm, type SaveAttempt, type Turn } from "../../lib/api";
import { readBase64 } from "../../lib/bytes";
import { currentLocation, describeLocation, type Place } from "../../lib/location";
import { useOnline } from "../../lib/online";
import { MAX_RECORDING_MS, meterLevel, RECORDING_MIME, RECORDING_OPTIONS } from "../../lib/recorder";
import { canRetry, classifySendFailure, failureKey, type SendFailure } from "../../lib/reportErrors";
import { readBackLines } from "../../lib/readAloud";
import { sayLines, speakReply, stopSpeaking } from "../../lib/voice";
import { Announcer } from "../../components/Announcer";
import { ChatBubble, Composer } from "../../components/Chat";
import { LanguagePicker } from "../../components/LanguagePicker";
import { LocationChip, type LocStatus } from "../../components/LocationChip";
import { ReadBack } from "../../components/ReadBack";
import { RecordingBar } from "../../components/RecordingBar";
import { VoiceHero } from "../../components/VoiceHero";
import { spacing, tokens } from "../../theme";
import { Button, Callout, Column, Heading, Screen, useFont, useReducedMotion } from "../../ui";

type Payload = { text?: string; audioBase64?: string };
/** A send that did not go through: kept until it succeeds, so Retry never re-records and never adds the message twice. */
type FailedSend = { mode: InputMode; payload: Payload; failure: SendFailure };

export default function Home() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const online = useOnline();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<SendFailure | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [sendingVoice, setSendingVoice] = useState(false);
  const [failed, setFailed] = useState<FailedSend | null>(null);
  const [pending, setPending] = useState<StructuredComplaint | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [locStatus, setLocStatus] = useState<LocStatus>("locating");
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const location = place?.location ?? null;
  const route = pending ? routeFor(location, pending) : null;
  const unsupported = !!location?.country && location.country !== "IN";
  const [photos, setPhotos] = useState<string[]>([]);
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const { isRecording, metering, durationMillis } = useAudioRecorderState(recorder);
  const scroll = useRef<ScrollViewInstance>(null);
  const attempt = useRef<SaveAttempt>({}); // a failed Confirm continues where it stopped, so Retry never saves a second draft
  const [announce, setAnnounce] = useState("");
  const caption = useFont("caption");
  const reduced = useReducedMotion();
  const [bar, setBar] = useState<ReactNode | null>(null); // the read-back's confirm bar, pinned above the composer on Android
  const follow = useRef(true); // the user is near the end of the conversation, so a new reply may move the view
  const anchor = useRef(false); // bring the newest agent bubble into view once it has a position

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; stopSpeaking(); }; }, []);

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

  const endTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toEnd = () => { clearTimeout(endTimer.current); endTimer.current = setTimeout(() => scroll.current?.scrollToEnd({ animated: !reduced }), 50); };
  const onScroll = ({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) => {
    follow.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 96;
  };

  async function send(mode: InputMode, payload: Payload, retrying = false) {
    setBusy(true);
    setSendingVoice(mode === "voice");
    setFailed(null);
    stopSpeaking(); // an earlier read-back must not talk over the next turn
    // On a retry of a typed message its bubble is already on screen and must not be sent as history as well.
    const history = (retrying && mode === "text" ? turns.slice(0, -1) : turns).map(({ role, text }) => ({ role, text }));
    // A typed message shows at once; a voice message shows when its transcript comes back.
    if (mode === "text" && !retrying) setTurns((prev) => [...prev, { role: "user", text: payload.text!, mode }]);
    follow.current = true;
    toEnd();
    try {
      const res = await converse({
        language: lang, mode, history,
        ...payload, ...(mode === "voice" ? { audioMimeType: RECORDING_MIME } : {}),
      });
      const agentTurn: Turn = { role: "agent", text: res.reply, mode };
      if (__DEV__ && mode === "voice") console.log(`[voice] transcript="${res.transcript}" ready=${res.ready} reply="${res.reply}"`);
      // A reply shows its own first line, never the end of the read-back below it; a user who scrolled up is left where they are.
      anchor.current = follow.current;
      // Voice with no recognisable speech gets only the agent's "say that again", no empty user bubble.
      setTurns((prev) => mode === "text" || !res.transcript
        ? [...prev, agentTurn]
        : [...prev, { role: "user", text: res.transcript, mode }, agentTurn]);
      // a finished complaint is read back in full, with its portal, however it was told
      const complaint = res.ready ? res.complaint : null;
      const readBack = complaint ? readBackLines(t, lang, complaint, location, routeFor(location, complaint)) : [];
      if (alive.current) {
        if (mode === "voice") void speakReply(res.reply, lang, res.replyAudio, readBack); // reply in the user's mode
        else void sayLines(readBack);
      }
      setPending(res.ready ? res.complaint : null);
      if (res.ready) { setAnnounce(t("report.readbackReady")); Keyboard.dismiss(); }
      attempt.current = {}; // the draft changed, so an earlier half-saved one no longer applies
    } catch (e) {
      setFailed({ mode, payload, failure: classifySendFailure(e, online) });
      if (follow.current) toEnd();
    } finally {
      setBusy(false);
      setSendingVoice(false);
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
      setFailed({ mode: "voice", payload: {}, failure: classifySendFailure(e, online) });
    }
  }

  async function onMic() {
    if (isRecording) return stopRecording(false);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) return setMicDenied(true);
      setMicDenied(false);
      setFailed(null);
      stopSpeaking();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e) {
      setFailed({ mode: "voice", payload: {}, failure: classifySendFailure(e, online) });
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
    void send("text", { text: value });
  }

  async function onConfirm() {
    if (!pending || unsupported) return;
    setBusy(true);
    setSaveError(null);
    try {
      const saved = await saveAndConfirm({
        complaint: pending, location: location && { ...location, accuracyM }, language: lang, turns, photoUris: photos, attempt: attempt.current,
      });
      if (!alive.current) return;
      // The complaint's own screen shows every outcome (Bolo files it, you file it, a draft), so the Report tab is clean for the next one.
      reset();
      router.push(`/complaint/${saved.complaintId}`);
    } catch (e) {
      setSaveError(classifySendFailure(e, online));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    stopSpeaking();
    setTurns([]); setPending(null); setSaveError(null); setPhotos([]); setFailed(null); attempt.current = {}; setText("");
  }

  const micState = isRecording ? "recording" : busy ? "busy" : "idle";
  const empty = turns.length === 0 && !pending && !failed;
  const retryable = failed && canRetry(failed.failure) && (failed.mode === "text" || !!failed.payload.audioBase64);
  const lastAgent = turns.map((m) => m.role).lastIndexOf("agent");
  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <Screen scroll={false} safeTop={false} safeBottom={false}
        footer={(
          <>
            {pending ? bar : null}
            <View style={styles.footer}>
              <Column style={styles.footerColumn}>
                {isRecording && <RecordingBar elapsedMs={durationMillis ?? 0} level={meterLevel(metering)} onCancel={() => { void stopRecording(true); }} />}
                <Composer recording={isRecording} busy={busy} text={text} onText={setText} onMic={() => { void onMic(); }} onSend={onSendText} showMic={!empty}
                  placeholder={pending ? t("readback.edit") : undefined} />
              </Column>
            </View>
          </>
        )}>
        <View style={styles.header}>
          <Heading level={1}>{t("report.title")}</Heading>
          <LanguagePicker compact />
        </View>
        <LocationChip status={locStatus} place={place} accuracyM={accuracyM} unsupported={unsupported} onRetry={() => { void locate(); }}
          onPick={(s) => { void movePin(s.lat, s.lng, s.label); }} onMove={(lat, lng) => { void movePin(lat, lng); }} />
        <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={styles.chat} keyboardShouldPersistTaps="handled" onScroll={onScroll} scrollEventThrottle={100}>
          {empty ? <VoiceHero state={micState} denied={micDenied} onMic={() => { void onMic(); }} /> : (
            <View role="log" aria-live="polite" aria-relevant="additions" aria-label={t("a11y.conversation")} style={styles.log}>
              {turns.map((m, i) => i === lastAgent ? (
                // the log is the first child of the scroll content, so the bubble's y inside it is its scroll offset
                <View key={i} onLayout={(e) => {
                  if (!anchor.current) return;
                  anchor.current = false;
                  clearTimeout(endTimer.current); // a fast reply must not be overtaken by the scroll-to-end of the send
                  scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - spacing[3]), animated: !reduced });
                }}><ChatBubble role={m.role} text={m.text} /></View>
              ) : <ChatBubble key={i} role={m.role} text={m.text} />)}
            </View>
          )}
          {busy && (
            <View style={styles.busyRow} role="status" aria-live="polite">
              <ActivityIndicator color={tokens.primary} />
              <Text style={[caption, { color: tokens.muted }]}>{sendingVoice ? t("home.transcribing") : t("home.thinking")}</Text>
            </View>
          )}
          {pending && (
            <ReadBack complaint={pending} location={location} route={route}
              unsupported={unsupported} busy={busy} onConfirm={onConfirm} photos={photos} onPhotos={(u) => { attempt.current = {}; setPhotos(u); }}
              onMovePin={(lat, lng) => { void movePin(lat, lng); }} onFooter={Platform.OS === "web" ? undefined : setBar} />
          )}
          {saveError && <Callout tone="danger" title={t("report.saveFailed")}>{t(failureKey(saveError))}</Callout>}
          {failed && (
            <Callout tone="danger" title={t("report.notSent")}
              action={retryable ? <Button label={t("report.retry")} icon="refresh" variant="secondary" onPress={() => { void send(failed.mode, failed.payload, true); }} /> : undefined}>
              {t(failureKey(failed.failure))}
            </Callout>
          )}
          {micDenied && !empty && <Callout tone="needsYou" title={t("report.micOffTitle")}>{t("home.micDenied")}</Callout>}
        </ScrollView>
      </Screen>
      <Announcer message={announce} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.paper },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2] },
  chat: { gap: spacing[3], paddingBottom: spacing[6], flexGrow: 1 },
  log: { gap: spacing[3] },
  busyRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  footer: { backgroundColor: tokens.surface, borderTopWidth: 1, borderColor: tokens.rule, paddingVertical: spacing[2] },
  footerColumn: { gap: spacing[1] },
});
