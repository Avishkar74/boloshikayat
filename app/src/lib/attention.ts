// Which single message sits above the fold (DESIGN.md "Banner"): danger, then needs-you, then test mode, then info.
export type AttentionKind = "offline" | "needsYou" | "testMode";

export function pickAttention(s: { offline: boolean; needsYou: number; testMode: boolean }): AttentionKind | null {
  if (s.offline) return "offline";
  if (s.needsYou > 0) return "needsYou";
  if (s.testMode) return "testMode";
  return null;
}

/** Complaint ids that wait for the user, one entry each, oldest request first. */
export function waitingComplaintIds(requests: { complaint_id: string }[]): string[] {
  return [...new Set(requests.map((r) => r.complaint_id))];
}
