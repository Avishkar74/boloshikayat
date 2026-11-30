import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, radius, space, type } from "../theme";

// The Report screen's conversation bubbles and composer, shared with the first-time demo.

export function ChatBubble({ role, text }: { role: "user" | "agent"; text: string }) {
  const user = role === "user";
  return (
    <View style={[styles.bubble, user ? styles.userBubble : styles.agentBubble]}>
      <Text style={user ? styles.userText : styles.agentText}>{text}</Text>
    </View>
  );
}

export function Composer({ recording, busy, text, onText, onMic, onSend }: {
  recording: boolean; busy: boolean; text: string; onText: (v: string) => void; onMic: () => void; onSend: () => void;
}) {
  const { t } = useTranslation();
  const blocked = busy || !text.trim();
  return (
    <View style={styles.bar}>
      <MicButton recording={recording} disabled={busy} onPress={onMic} label={recording ? t("home.listening") : t("home.prompt")} />
      <TextInput
        style={styles.input} value={text} onChangeText={onText} placeholder={t("home.placeholder")}
        placeholderTextColor={colors.muted} onSubmitEditing={onSend} returnKeyType="send" editable={!recording}
      />
      <Pressable onPress={onSend} disabled={blocked} style={[styles.send, blocked && { opacity: 0.4 }]}
        accessibilityRole="button" accessibilityLabel={t("home.send")}>
        <Text style={styles.sendText}>{t("home.send")}</Text>
      </Pressable>
    </View>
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

const styles = StyleSheet.create({
  bubble: { maxWidth: "85%", padding: space.md, borderRadius: radius.md, marginTop: space.sm },
  userBubble: { alignSelf: "flex-end", backgroundColor: colors.userBubble },
  agentBubble: { alignSelf: "flex-start", backgroundColor: colors.agentBubble, borderWidth: 1, borderColor: colors.border },
  userText: { color: colors.onPrimary, fontSize: type.body },
  agentText: { color: colors.text, fontSize: type.body },
  bar: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  mic: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  micIcon: { fontSize: 24, color: colors.onPrimary },
  input: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text },
  send: { minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.secondary, justifyContent: "center" },
  sendText: { color: colors.onSecondary, fontWeight: "700" },
});
