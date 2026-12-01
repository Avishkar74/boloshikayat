// The model the AI browser agent asks for its next action: Gemini with a JSON schema, the same call as the
// conversation function's adapter (supabase/functions/_shared/ai/gemini.ts), which lives in another module system.
export type JsonModel = { completeJson(req: { system: string; messages: { role: "user" | "agent"; text: string }[]; schema: object }): Promise<unknown> };

export function geminiModel(apiKey: string, model = "gemini-3.5-flash-lite", fetchFn: typeof fetch = fetch): JsonModel {
  return {
    async completeJson({ system, messages, schema }) {
      const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.1, thinkingConfig: { thinkingLevel: "low" } },
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`gemini ${res.status}`); // the body can echo the prompt, which holds personal details
      const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
      if (!text) throw new Error("gemini: empty response");
      return JSON.parse(text);
    },
  };
}
