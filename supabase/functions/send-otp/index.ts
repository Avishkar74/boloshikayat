import { createSendOtpHandler } from "../_shared/handlers/sendOtp.ts";

// POST /functions/v1/send-otp {requestId, otp}: see _shared/handlers/sendOtp.ts. The OTP is never stored or logged.

const env = (name: string) => Deno.env.get(name) ?? "";

Deno.serve(createSendOtpHandler({
  url: env("SUPABASE_URL"),
  serviceKey: env("SUPABASE_SERVICE_ROLE_KEY"),
  ackWaitMs: Number(env("OTP_ACK_WAIT_MS")) || undefined,
}));
