/* Taverna: lettura ad alta voce del racconto. Nella pagina di claude.ai usa la voce di Claude (capacità "tts"),
   altrimenti la voce del telefono o del computer (speechSynthesis). Gratis in entrambi i casi. */

let ttsPagina;
function voceDellaPagina() {
  ttsPagina ??= typeof window.claude?.use === "function" ? window.claude.use("tts").catch(() => null) : Promise.resolve(null);
  return ttsPagina;
}

export function disponibile() {
  return typeof window.claude?.use === "function" || "speechSynthesis" in window;
}

export function ferma() {
  try { speechSynthesis?.cancel(); } catch { /* niente voce di sistema */ }
  voceDellaPagina().then((t) => t?.stop()).catch(() => {});
}

/** Legge un testo; lingua "it" o "en". Non lancia mai: se la voce non c'è, resta in silenzio. */
export async function leggi(testo, lingua = "it", ancora = () => true) {
  ferma();
  const pulito = String(testo ?? "").replace(/\s+/g, " ").trim();
  if (!pulito) return;
  try {
    const t = await voceDellaPagina();
    if (!ancora()) return; // spenta nel frattempo
    // Un paragrafo per riga, al massimo 2000 caratteri ciascuno.
    if (t) { await t.speak(pulito.match(/[\s\S]{1,1900}(?=\s|$)/g).map((text) => ({ text, language: lingua }))); return; }
  } catch (e) {
    console.warn("Taverna: voce di Claude non disponibile", e);
  }
  if (!("speechSynthesis" in window) || !ancora()) return;
  const u = new SpeechSynthesisUtterance(pulito);
  u.lang = lingua === "en" ? "en-US" : "it-IT";
  u.rate = 1.02;
  const voci = speechSynthesis.getVoices().filter((v) => v.lang?.startsWith(lingua));
  if (voci.length) u.voice = voci.find((v) => /premium|enhanced|neural/i.test(v.name)) ?? voci[0];
  speechSynthesis.speak(u);
}
