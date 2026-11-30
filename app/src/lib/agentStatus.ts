import { agentPresence, type AgentPresence } from "@bolo/shared";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

// Whether a filing worker is running (TRD decision 35): the worker beats every ~15 seconds and the database
// answers with the age of the freshest beat, nothing else. Any failure is "unknown" so the app never claims the
// agent is offline when it merely could not ask (for example before the migration is applied).

const REFRESH_MS = 20_000;

export async function fetchAgentAge(): Promise<number | null> {
  const { data, error } = await supabase.rpc("filing_agent_age_seconds");
  if (error) throw error;
  return typeof data === "number" ? data : null;
}

/** Polls only while `enabled` (a job is waiting to be picked up). */
export function useAgentPresence(enabled: boolean): AgentPresence {
  const [presence, setPresence] = useState<AgentPresence>("unknown");
  useEffect(() => {
    if (!enabled) return;
    let stale = false;
    const check = () => fetchAgentAge().then((age) => agentPresence(age), () => "unknown" as const)
      .then((p) => { if (!stale) setPresence(p); });
    void check();
    const timer = setInterval(check, REFRESH_MS);
    return () => { stale = true; clearInterval(timer); };
  }, [enabled]);
  return enabled ? presence : "unknown";
}
