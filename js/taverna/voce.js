/* Taverna: lettura ad alta voce del racconto. Nella pagina di claude.ai usa la voce di Claude (capacità "tts"),
   altrimenti la voce del telefono o del computer (speechSynthesis). Gratis in entrambi i casi.
   iPhone: la voce di sistema parla solo dopo un primo tocco (sblocca) e regge meglio frasi corte in coda. */

const PEZZO = 220; // caratteri per frase letta: i testi lunghi su iOS si interrompono o tacciono
let ttsPagina;
let sbloccata = false;

const inPagina = () => typeof window.claude?.use === "function";
const sistema = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);

function voceDellaPagina() {
  ttsPagina ??= inPagina() ? window.claude.use("tts").catch(() => null) : Promise.resolve(null);
  return ttsPagina;
}

export function disponibile() {
  return inPagina() || Boolean(sistema());
}

/** Va chiamata dentro un tocco: su iPhone la voce di sistema resta muta finché non parla una volta in un gesto. */
export function sblocca() {
  const s = sistema();
  if (sbloccata || !s || inPagina()) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    s.speak(u);
    sbloccata = true;
  } catch (e) {
    console.warn("Taverna: voce di sistema non sbloccata", e);
  }
}
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", sblocca, { capture: true, once: true });
  document.addEventListener("keydown", sblocca, { capture: true, once: true });
}

export function ferma() {
  try { sistema()?.cancel(); } catch (e) { console.warn("Taverna: voce di sistema non fermata", e); }
  if (inPagina()) voceDellaPagina().then((t) => t?.stop()).catch(() => {});
}

/** Divide in frasi di al massimo PEZZO caratteri. */
export function frasi(testo, max = PEZZO) {
  const parti = String(testo).match(/[^.!?…]+[.!?…]*["»”]?\s*/g) ?? [String(testo)];
  const fuori = [];
  for (const f of parti.map((x) => x.trim()).filter(Boolean)) {
    if (f.length <= max) { fuori.push(f); continue; }
    fuori.push(...(f.match(new RegExp(`.{1,${max}}(?=\\s|$)`, "g")) ?? [f]).map((x) => x.trim()));
  }
  return fuori;
}

function voceItaliana(s, lingua) {
  const voci = s.getVoices().filter((v) => v.lang?.toLowerCase().startsWith(lingua));
  return voci.find((v) => /premium|enhanced|neural|siri/i.test(`${v.name} ${v.voiceURI}`)) ?? voci.find((v) => v.localService) ?? voci[0] ?? null;
}

/** Legge un testo; lingua "it" o "en". Non lancia mai: se la voce non c'è, resta in silenzio. */
export async function leggi(testo, lingua = "it", ancora = () => true) {
  ferma();
  const pulito = String(testo ?? "").replace(/\s+/g, " ").trim();
  if (!pulito) return;
  if (inPagina()) {
    try {
      const t = await voceDellaPagina();
      if (!ancora()) return; // spenta nel frattempo
      if (t) { await t.speak(pulito.match(/[\s\S]{1,1900}(?=\s|$)/g).map((text) => ({ text, language: lingua }))); return; }
    } catch (e) {
      console.warn("Taverna: voce di Claude non disponibile", e);
    }
  }
  const s = sistema();
  if (!s || !ancora()) return;
  const voce = voceItaliana(s, lingua);
  for (const f of frasi(pulito)) {
    const u = new SpeechSynthesisUtterance(f);
    u.lang = lingua === "en" ? "en-US" : "it-IT";
    if (voce) u.voice = voce;
    u.rate = 1.02;
    u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") console.warn("Taverna: voce", e.error); };
    s.speak(u);
  }
  s.resume?.(); // Safari a volte resta in pausa dopo cancel()
}
