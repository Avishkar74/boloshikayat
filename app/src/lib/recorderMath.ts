// Pure recorder helpers (no native imports, so node --test can run them).

/** Maps the recorder's metering value (dB, about -60 quiet to 0 loud) to 0..1; null when the device gives none (web). */
export function meterLevel(db: number | undefined | null): number | null {
  if (typeof db !== "number" || !Number.isFinite(db)) return null;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

/** 12000 -> "0:12". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
