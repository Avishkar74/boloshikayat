import { formatIpgrsDescription } from "../../../shared/src/index.ts";
import { createChatModel, createSynthesizer, createTranscriber } from "../_shared/ai/factory.ts";
import { ComplaintAgent } from "../_shared/agent/complaintAgent.ts";
import { createConverseHandler } from "../_shared/handlers/converse.ts";
import { limitsFromEnv } from "../_shared/usage/guard.ts";

// POST /functions/v1/converse: one conversation turn (TRD 5.3). The platform checks the JWT (verify_jwt) and the
// handler re-verifies the caller. Returns text, plus the spoken reply for a voice turn when a server voice exists.
// This file is the composition root: it is the only place that reads the environment.

const env = (name: string) => Deno.env.get(name);

// iPGRS is the only enabled portal, so every description is shaped to its rules before the read-back,
// and the user confirms exactly the text that will be filed.
// Built per request (cheap) so a missing key becomes a clear 503 "key_not_set" answer instead of a boot crash.
Deno.serve(createConverseHandler({
  url: env("SUPABASE_URL") ?? "",
  serviceKey: env("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  limits: limitsFromEnv(env),
  buildAgent: (tracker) =>
    new ComplaintAgent(tracker.chat(createChatModel(env)), tracker.transcriber(createTranscriber(env)), {
      finalize: (c) => ({ ...c, description: formatIpgrsDescription(c) }),
    }),
  speak: async (text, language) => await createSynthesizer(env)?.synthesize(text, language) ?? null,
}));
