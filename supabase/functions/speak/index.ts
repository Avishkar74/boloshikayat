import { createSynthesizer } from "../_shared/ai/factory.ts";
import { createSpeakHandler } from "../_shared/handlers/speak.ts";
import { limitsFromEnv } from "../_shared/usage/guard.ts";

// POST /functions/v1/speak: see _shared/handlers/speak.ts. This file is the only place that reads the environment.

const env = (name: string) => Deno.env.get(name);

Deno.serve(createSpeakHandler({
  url: env("SUPABASE_URL") ?? "",
  serviceKey: env("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  limits: limitsFromEnv(env),
  // a whole complaint takes longer to speak than a one-line reply
  speak: async (text, language) => await createSynthesizer(env, 25_000)?.synthesize(text, language) ?? null,
}));
