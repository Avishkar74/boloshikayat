import { useCallback, useRef, useState, type ReactNode } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { COLUMN_MAX_WIDTH, fonts, radii, spacing, tokens } from "../theme";
import { Button } from "./Button";
import { useReducedMotion } from "./useReducedMotion";

/** Same shape as confirmAction() in lib/dialog.ts, so a call site changes one line. */
export type ConfirmOptions = { title: string; body: string; confirm: string; cancel: string; destructive?: boolean };

/** Cross-platform confirmation (window.confirm does not exist on native; Alert does nothing on web). Cancel comes first. */
export function ConfirmDialog({ visible, title, body, confirm, cancel, destructive, onConfirm, onCancel }: ConfirmOptions & { visible: boolean; onConfirm: () => void; onCancel: () => void }) {
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduced ? "none" : "fade"} onRequestClose={onCancel} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View role="alertdialog" aria-modal accessibilityViewIsModal accessibilityLabel={title} style={styles.box}>
          <Text role="heading" aria-level={2} style={[fonts.h2, { color: tokens.ink }]}>{title}</Text>
          <Text style={[fonts.body, { color: tokens.ink }]}>{body}</Text>
          <View style={styles.actions}>
            <Button label={cancel} variant="secondary" onPress={onCancel} fullWidth />
            <Button label={confirm} variant={destructive ? "danger" : "primary"} onPress={onConfirm} fullWidth />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * const { confirm, dialog } = useConfirm();  ...  if (await confirm({ title, body, confirm, cancel })) { ... }  ...  render {dialog} once.
 * Resolves true on confirm, false on cancel, Escape or Back.
 */
export function useConfirm(): { confirm: (o: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => { resolver.current?.(false); resolver.current = resolve; setOpts(o); }), []);
  const settle = (v: boolean) => { resolver.current?.(v); resolver.current = null; setOpts(null); };
  const last = useRef<ConfirmOptions | null>(null);
  if (opts) last.current = opts; // keep the text while the dialog fades out
  const shown = opts ?? last.current;
  const dialog = shown ? <ConfirmDialog {...shown} visible={!!opts} onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null;
  return { confirm, dialog };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing[4], backgroundColor: "rgba(27,35,33,0.5)" },
  box: { width: "100%", maxWidth: Math.min(COLUMN_MAX_WIDTH, 420), backgroundColor: tokens.surface, borderRadius: radii.sheet, padding: spacing[6], gap: spacing[3] },
  actions: { gap: spacing[2], marginTop: spacing[2] },
});
