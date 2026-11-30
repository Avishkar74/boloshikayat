// Messages and confirmations without the browser's own dialogs (window.alert and window.confirm cannot be styled,
// translated or announced reliably, and do not exist on Android). Call sites keep these two functions; the
// <DialogHost /> in the root layout draws them with the UI kit. Screens that own their layout can use useConfirm()
// from the kit directly.
import type { ConfirmOptions } from "../ui/ConfirmDialog";

export type NoticeTone = "danger" | "info";
export type Notice = { id: number; message: string; tone: NoticeTone };
export type PendingConfirm = { id: number; options: ConfirmOptions; resolve: (yes: boolean) => void };

type Listener = () => void;
let seq = 0;
let notice: Notice | null = null;
let pending: PendingConfirm | null = null;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());

export const subscribeDialogs = (l: Listener): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const currentNotice = (): Notice | null => notice;
export const currentConfirm = (): PendingConfirm | null => pending;

/** Shows a short message at the top of the screen until it is dismissed (an error stays; a confirmation fades after a few seconds). */
export function notify(message: string, tone: NoticeTone = "danger"): void {
  notice = { id: ++seq, message, tone };
  emit();
}
export function dismissNotice(): void { notice = null; emit(); }

/** Asks the person to confirm. Resolves true on confirm, false on cancel, Escape or Back. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    pending?.resolve(false);
    pending = { id: ++seq, options, resolve };
    emit();
  });
}
export function settleConfirm(yes: boolean): void {
  const p = pending;
  pending = null;
  p?.resolve(yes);
  emit();
}
