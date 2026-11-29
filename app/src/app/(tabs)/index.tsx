import { PORTALS, portalForLocation, type GeoLocation, type InputMode, type StructuredComplaint } from "@bolo/shared";
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import * as Speech from "expo-speech";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { currentLanguage, setLanguage } from "../../i18n";
import { converse, saveAndConfirm, type SaveResult, type Turn } from "../../lib/api";
import { readBase64 } from "../../lib/bytes";
import { describeError } from "../../lib/errors";
import { MapPicker } from "../../components/MapPicker";
import { PhotoPicker } from "../../components/PhotoPicker";
import { currentLocation, describeLocation } from "../../lib/location";
import { MAX_RECORDING_MS, RECORDING_MIME, RECORDING_OPTIONS } from "../../lib/recorder";
import { supabase } from "../../lib/supabase";
import { colors, radius, space, type } from "../../theme";

export default function Home() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [pending, setPending] = useState<StructuredComplaint | null>(null);
  const [location, setLocation] = useState<GeoLocation | null>(null);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const { isRecording } = useAudioRecorderState(recorder);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => { currentLocation().then(setLocation).catch(() => setLocation(null)); }, []);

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
      if (mode === "voice") Speech.speak(res.reply, { language: lang === "hi" ? "hi-IN" : "en-IN" }); // reply in the user's mode
      setPending(res.ready ? res.complaint : null);
    } catch (e) {
      setError(describeError(e, t));
    } finally {
      setBusy(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  async function onMic() {
    if (isRecording) {
      await recorder.stop();
      if (!recorder.uri) return;
      const audioBase64 = await readBase64(recorder.uri);
      if (__DEV__) console.log(`[voice] recorded ${recorder.uri} (${Math.round(audioBase64.length * 0.75)} bytes, ${RECORDING_MIME}, lang=${lang})`);
      return send("voice", { audioBase64 });
    }
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) return setMicDenied(true);
    Speech.stop();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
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
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await saveAndConfirm({ complaint: pending, location, language: lang, turns, photoUris: photos }));
    } catch (e) {
      setError(describeError(e, t));
    } finally {
      setBusy(false);
    }
  }

  async function onLanguage(next: "en" | "hi") {
    await setLanguage(next);
    const { data } = await supabase.auth.getUser();
    if (data.user) await supabase.from("profiles").update({ language: next }).eq("id", data.user.id);
  }

  function reset() {
    setTurns([]); setPending(null); setResult(null); setError(null); setPhotos([]);
  }

  if (result) return <Done result={result} onNew={reset} />;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t("app.name")}</Text>
        <View style={styles.langRow}>
          {(["en", "hi"] as const).map((l) => (
            <Pressable key={l} onPress={() => onLanguage(l)} style={[styles.langPill, lang === l && styles.langPillActive]}
              accessibilityRole="button" accessibilityState={{ selected: lang === l }}>
              <Text style={[styles.langText, lang === l && styles.langTextActive]}>{t(`language.${l}`)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scroll} contentContainerStyle={styles.chat}>
          {turns.length === 0 && <Text style={styles.prompt}>{t("home.prompt")}</Text>}
          {turns.map((m, i) => (
            <View key={i} style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.agentBubble]}>
              <Text style={m.role === "user" ? styles.userText : styles.agentText}>{m.text}</Text>
            </View>
          ))}
          {busy && <ActivityIndicator style={{ marginTop: space.md }} color={colors.primary} />}
          {pending && (
            <ReadBack complaint={pending} location={location} busy={busy} onConfirm={onConfirm} photos={photos} onPhotos={setPhotos}
              onMovePin={(lat, lng) => describeLocation(lat, lng).then(setLocation)} />
          )}
          {error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>

        {micDenied && <Text style={styles.warning}>{t("home.micDenied")}</Text>}
        <View style={styles.inputBar}>
          {!micDenied && <MicButton recording={isRecording} disabled={busy} onPress={onMic} label={isRecording ? t("home.listening") : t("home.prompt")} />}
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

function ReadBack({ complaint: c, location, busy, onConfirm, photos, onPhotos, onMovePin }: {
  complaint: StructuredComplaint; location: GeoLocation | null; busy: boolean; onConfirm: () => void;
  photos: string[]; onPhotos: (uris: string[]) => void; onMovePin: (lat: number, lng: number) => void;
}) {
  const { t } = useTranslation();
  const portal = location ? portalForLocation(location) : null;
  const anonymousBlocked = c.anonymousRequested && portal !== null && !PORTALS[portal].anonymousAllowed;
  const anonymousOk = c.anonymousRequested && portal !== null && PORTALS[portal].anonymousAllowed;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{t("readback.title")}</Text>
      <Row label={t("readback.category")} value={`${t(`category.${c.category}`)} · ${c.summary}`} />
      <Row label={t("readback.location")} value={location?.address || c.locationText || t("readback.noLocation")} />
      {location && <MapPicker lat={location.lat} lng={location.lng} onMove={onMovePin} />}
      {location && <Text style={styles.hint}>{t("readback.movePin")}</Text>}
      <Row label={t("readback.severity")} value={t(`severity.${c.severity}`)} />
      <Row label={t("readback.portal")} value={portal ? t(`portal.${portal}`) : t("done.unsupportedTitle")} />
      <Row label={t("readback.description")} value={c.description} />
      <Text style={[styles.rowLabel, { marginTop: space.md }]}>{t("photo.title")}</Text>
      <PhotoPicker uris={photos} onChange={onPhotos} />
      {anonymousBlocked && <Text style={styles.warning}>{t("readback.anonymousNotAllowed")}</Text>}
      {anonymousOk && <Text style={styles.hint}>{t("readback.anonymous")}</Text>}
      <Pressable onPress={onConfirm} disabled={busy} style={[styles.confirm, busy && { opacity: 0.5 }]} accessibilityRole="button">
        <Text style={styles.confirmText}>{busy ? t("readback.saving") : t("readback.confirm")}</Text>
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

function Done({ result, onNew }: { result: SaveResult; onNew: () => void }) {
  const { t } = useTranslation();
  const ok = result.portal !== null;
  return (
    <SafeAreaView style={[styles.screen, { justifyContent: "center", padding: space.xl }]} edges={["top"]}>
      <View style={[styles.doneBadge, { backgroundColor: ok ? colors.successBg : colors.surface, borderColor: ok ? colors.successBg : colors.secondary }]}>
        <Text style={[styles.doneIcon, { color: ok ? colors.onSuccess : colors.secondary }]}>{ok ? "✓" : "!"}</Text>
      </View>
      <Text style={styles.doneTitle}>{ok ? t("done.title") : t("done.unsupportedTitle")}</Text>
      <Text style={styles.doneBody}>
        {ok ? t("done.body", { portal: t(`portal.${result.portal}`) }) : t("done.unsupportedBody")}
      </Text>
      {ok && (
        <Pressable onPress={() => router.push(`/complaint/${result.complaintId}`)} style={[styles.confirm, { marginTop: space.xxl }]}
          accessibilityRole="button">
          <Text style={styles.confirmText}>{t("done.viewProgress")}</Text>
        </Pressable>
      )}
      <Pressable onPress={onNew} style={[styles.secondaryButton, { marginTop: ok ? space.md : space.xxl }]} accessibilityRole="button">
        <Text style={styles.secondaryButtonText}>{t("home.newComplaint")}</Text>
      </Pressable>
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
  langRow: { flexDirection: "row", gap: space.xs },
  langPill: { paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  langPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  langText: { color: colors.text, fontSize: type.small },
  langTextActive: { color: colors.onPrimary },
  chat: { padding: space.lg, paddingBottom: space.xxl },
  prompt: { fontSize: type.hero, fontWeight: "600", color: colors.text, textAlign: "center", marginTop: space.xxl * 2 },
  bubble: { maxWidth: "85%", padding: space.md, borderRadius: radius.md, marginTop: space.sm },
  userBubble: { alignSelf: "flex-end", backgroundColor: colors.userBubble },
  agentBubble: { alignSelf: "flex-start", backgroundColor: colors.agentBubble, borderWidth: 1, borderColor: colors.border },
  userText: { color: colors.onPrimary, fontSize: type.body },
  agentText: { color: colors.text, fontSize: type.body },
  error: { color: colors.danger, marginTop: space.md, textAlign: "center" },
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
  doneBadge: { alignSelf: "center", width: 112, height: 112, borderRadius: 56, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  doneIcon: { fontSize: 56, fontWeight: "700" },
  doneTitle: { fontSize: type.hero, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.lg },
  doneBody: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.md },
});
