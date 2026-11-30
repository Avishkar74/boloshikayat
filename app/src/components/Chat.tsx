import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { hit, radii, spacing, tokens } from "../theme";
import { FOCUS_RING, Icon, useFocusRing, useFont, useReducedMotion } from "../ui";

// The Report screen's conversation bubbles, mic button and composer, shared with the first-time demo.

const WRAP = (Platform.OS === "web" ? { overflowWrap: "anywhere" } : {}) as never;

/** One message. The sender is named in words above it, so who said what never depends on colour or side. */
export function ChatBubble({ role, text }: { role: "user" | "agent"; text: string }) {
  const { t } = useTranslation();
  const body = useFont("body");
  const label = useFont("caption");
  const user = role === "user";
  return (
    <View style={[styles.item, user ? styles.itemUser : styles.itemAgent]}>
      <Text style={[label, styles.sender]}>{t(user ? "report.you" : "report.agent")}</Text>
      <View style={[styles.bubble, user ? styles.userBubble : styles.agentBubble]}>
        <Text selectable style={[body, WRAP, { color: user ? tokens.onPrimary : tokens.ink }]}>{text}</Text>
      </View>
    </View>
  );
}

export type MicState = "idle" | "recording" | "busy";

/** Round mic button. Recording is shown by shape (a stop square), a ring and words, never by colour alone; the pulse stops under reduced motion. */
export function MicButton({ state, onPress, label, hero }: { state: MicState; onPress: () => void; label: string; hero?: boolean }) {
  const reduced = useReducedMotion();
  const { handlers, ring } = useFocusRing();
  const pulse = useRef(new Animated.Value(1)).current;
  const recording = state === "recording";
  useEffect(() => {
    if (!recording || reduced) return pulse.setValue(1);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.08, duration: 600, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [recording, reduced, pulse]);
  const size = hero ? HERO_MIC : hit.visual;
  const busy = state === "busy";
  return (
    <Animated.View style={{ transform: [{ scale: pulse }] }}>
      <Pressable {...handlers} onPress={busy ? undefined : onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy }}
        style={[styles.mic, { width: size, height: size, borderRadius: size / 2 },
          busy ? { backgroundColor: tokens.sunkDisabled } : { backgroundColor: recording ? tokens.danger : tokens.primary },
          recording && styles.micRecording, ring]}>
        {recording ? <View style={[styles.stop, hero && styles.stopHero]} /> : <Icon name="mic" size={hero ? 40 : 24} color={busy ? tokens.disabledText : tokens.onPrimary} />}
      </Pressable>
    </Animated.View>
  );
}
const HERO_MIC = 96;

export function Composer({ busy, text, onText, onMic, onSend, showMic = true, recording = false, placeholder }: {
  busy: boolean; text: string; onText: (v: string) => void; onMic: () => void; onSend: () => void; showMic?: boolean; recording?: boolean; placeholder?: string;
}) {
  const { t } = useTranslation();
  const hintText = placeholder ?? t("home.placeholder");
  const { width } = useWindowDimensions();
  const body = useFont("body");
  const label = useFont("label");
  const input = useFocusRing();
  const send = useFocusRing();
  const [hint, setHint] = useState(false);
  const empty = !text.trim();
  const inactive = empty || busy;
  const compact = width < 360; // the word next to the arrow would squeeze the field on a 320px phone
  useEffect(() => { if (!empty) setHint(false); }, [empty]);
  return (
    <View>
      <View style={styles.bar}>
        {showMic && <MicButton state={recording ? "recording" : busy ? "busy" : "idle"} onPress={onMic} label={t(recording ? "home.listening" : "home.prompt")} />}
        <TextInput {...input.handlers} style={[body, styles.input, input.focused && FOCUS_RING]} value={text} onChangeText={onText} placeholder={hintText}
          placeholderTextColor={tokens.muted} onSubmitEditing={() => { if (empty) setHint(true); else onSend(); }} returnKeyType="send" editable={!recording}
          accessibilityLabel={hintText} />
        <Pressable {...send.handlers} onPress={() => { if (empty) setHint(true); else if (!busy) onSend(); }} accessibilityRole="button" accessibilityLabel={t("home.send")}
          accessibilityState={{ disabled: inactive, busy }}
          style={[styles.send, compact && styles.sendCompact, { backgroundColor: inactive ? tokens.sunkDisabled : tokens.primary }, send.ring]}>
          <Icon name="send" size={20} color={inactive ? tokens.disabledText : tokens.onPrimary} />
          {!compact && <Text style={[label, { color: inactive ? tokens.disabledText : tokens.onPrimary }]}>{t("home.send")}</Text>}
        </Pressable>
      </View>
      {hint && <Text role="status" style={[label, styles.hint]}>{t("report.typeFirst")}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { maxWidth: "88%", gap: spacing[1] },
  itemUser: { alignSelf: "flex-end", alignItems: "flex-end" },
  itemAgent: { alignSelf: "flex-start", alignItems: "flex-start" },
  sender: { color: tokens.muted },
  bubble: { paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderRadius: radii.card },
  userBubble: { backgroundColor: tokens.primary },
  agentBubble: { backgroundColor: tokens.surface, borderWidth: 1, borderColor: tokens.edge },
  mic: { alignItems: "center", justifyContent: "center" },
  micRecording: { borderWidth: 4, borderColor: tokens.dangerSoft },
  stop: { width: spacing[4], height: spacing[4], borderRadius: spacing[1] / 2, backgroundColor: tokens.onPrimary },
  stopHero: { width: spacing[8], height: spacing[8], borderRadius: spacing[1] },
  bar: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  input: { flex: 1, minWidth: 0, minHeight: hit.visual, borderWidth: 1.5, borderColor: tokens.edge, borderRadius: radii.field, paddingHorizontal: spacing[3], color: tokens.ink, backgroundColor: tokens.surface },
  send: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing[1], minHeight: hit.visual, minWidth: hit.visual, paddingHorizontal: spacing[3], borderRadius: radii.button, flexShrink: 0 },
  sendCompact: { paddingHorizontal: 0, width: hit.visual },
  hint: { color: tokens.ink, marginTop: spacing[1] },
});
