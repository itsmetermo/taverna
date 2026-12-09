/* Gemini (Google AI Studio): chiave gratuita, testo gratis con limiti giornalieri.
   Si usa l'API nativa, che accetta chiamate dirette dal browser. Se un modello ha finito i limiti si prova il successivo. */

export const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta";
/** Modelli con livello gratuito per il testo (dal più capace al più leggero). */
export const MODELLI_GRATUITI = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

export const eGemini = (url) => String(url ?? "").includes("generativelanguage.googleapis.com");

async function una(modello, prompt, chiave) {
  const r = await fetch(`${URL_GEMINI}/models/${encodeURIComponent(modello)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chiave },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.9, maxOutputTokens: 8192 },
    }),
  });
  if (!r.ok) {
    const e = new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 300)}`);
    e.stato = r.status;
    throw e;
  }
  const d = await r.json();
  const testo = (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  if (!testo) throw new Error(`Gemini non ha risposto (${d.candidates?.[0]?.finishReason ?? d.promptFeedback?.blockReason ?? "risposta vuota"})`);
  return testo;
}

/** Chiede a Gemini; con limiti finiti (429) o modello inesistente (404) passa al modello gratuito successivo. */
export async function chat(prompt, chiave, modello = "") {
  const elenco = [...new Set([modello, ...MODELLI_GRATUITI].filter(Boolean))];
  let ultimo;
  for (const m of elenco) {
    try {
      return await una(m, prompt, chiave);
    } catch (e) {
      ultimo = e;
      if (![404, 429, 503].includes(e.stato)) throw e;
    }
  }
  throw ultimo;
}
