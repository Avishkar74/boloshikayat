// The model the AI browser agent asks for its next action: Gemini with a JSON schema, the same call as the
// conversation function's adapter (supabase/functions/_shared/ai/gemini.ts), which lives in another module system.
export type JsonModel = { completeJson(req: { system: string; messages: { role: "user" | "agent"; text: string }[]; schema: object }): Promise<unknown> };

const BACKOFF_S = [5, 15, 30];
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function geminiModel(apiKey: string, model = "gemini-3.5-flash-lite", fetchFn: typeof fetch = fetch, sleep = pause): JsonModel {
  return {
    async completeJson({ system, messages, schema }) {
      const call = () => fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.1, thinkingConfig: { thinkingLevel: "low" } },
        }),
        signal: AbortSignal.timeout(30_000),
      });
      let res = await call();
      // a key allows only so many calls a minute: waiting beats throwing the half-filled form away
      for (let i = 0; i < BACKOFF_S.length && (res.status === 429 || res.status === 503); i++) {
        const asked = Number(/"retryDelay":\s*"(\d+)/.exec(await res.text().catch(() => ""))?.[1] ?? 0);
        await sleep(Math.min(Math.max(asked, BACKOFF_S[i]!), 60) * 1000);
        res = await call();
      }
      if (!res.ok) throw new Error(`gemini ${res.status}`); // the body can echo the prompt, which holds personal details
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
      if (!text) throw new Error("gemini: empty response");
      return JSON.parse(text);
    },
  };
}
