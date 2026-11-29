import { z } from "zod";
import { AgentTurn, CATEGORIES, type ConverseRequest } from "../../../shared/src/index.ts";

// Provider adapter (TRD 6). Gemini in development; OpenAI is added behind the same function
// for production by switching LLM_PROVIDER.

const LANGUAGE_NAMES = { en: "English", hi: "Hindi" } as const;

function systemPrompt(language: keyof typeof LANGUAGE_NAMES): string {
  return [
    "You help an Indian citizen report a civic problem (pothole, garbage, streetlight, drainage, sewage, water supply, illegal dumping).",
    `Reply in ${LANGUAGE_NAMES[language]}, short and friendly, in plain words. The user may mix Hindi and English; understand both.`,
    "Collect: what the problem is, where exactly it is (a landmark or street), and whether the user wants to stay anonymous (only ask if they bring it up; default false).",
    "Ask at most one follow-up question per turn, and only for missing essentials. Do not ask for name, phone or email.",
    "When you know what and where, set ready=true, fill complaint, and make reply a one-sentence read-back asking the user to confirm.",
    "Until then set ready=false and complaint=null.",
    `category must be one of: ${CATEGORIES.join(", ")}. severity: low (inconvenience), medium (affects daily use), high (safety risk or many people affected).`,
    "summary: under 120 characters, in English (it is filed on an English portal). description: a clear English description for the department. userWords: the user's own words, verbatim, joined across turns.",
    "transcript: exactly what the user said in this latest turn (transcribe audio verbatim).",
  ].join("\n");
}

const responseSchema = (() => {
  const { $schema: _drop, ...schema } = z.toJSONSchema(AgentTurn) as Record<string, unknown>;
  return schema;
})();

async function geminiTurn(req: ConverseRequest): Promise<unknown> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-flash-latest";

  const contents = req.history.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }],
  }));
  contents.push({
    role: "user",
    parts: req.mode === "voice"
      ? [{ inline_data: { mime_type: req.audioMimeType!, data: req.audioBase64! } } as never]
      : [{ text: req.text! }],
  });

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt(req.language) }] },
      contents,
      generationConfig: { responseMimeType: "application/json", responseJsonSchema: responseSchema, temperature: 0.2 },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") throw new Error("gemini returned no text");
  return JSON.parse(text);
}

const FALLBACK_REPLY = {
  en: "Sorry, I didn't quite get that. Could you tell me again what the problem is and where?",
  hi: "माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। क्या आप फिर से बता सकते हैं कि समस्या क्या है और कहाँ है?",
} as const;

// One retry on a schema failure, then a clarifying question (TRD 6).
export async function agentTurn(req: ConverseRequest): Promise<AgentTurn> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const parsed = AgentTurn.safeParse(await geminiTurn(req).catch((e) => {
      console.error("llm call failed", String(e));
      return null;
    }));
    if (parsed.success && (!parsed.data.ready || parsed.data.complaint)) return parsed.data;
  }
  return { transcript: req.text ?? "", reply: FALLBACK_REPLY[req.language], ready: false, complaint: null };
}
