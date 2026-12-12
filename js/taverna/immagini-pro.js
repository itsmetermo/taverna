/* Taverna: immagini con il servizio a pagamento del giocatore (una sola chiave, il servizio si riconosce da solo).
   Google (Gemini "Nano Banana": tiene lo stesso volto usando il ritratto come riferimento), OpenAI (GPT Image), Pollinations con credito.
   La chiave resta solo su questo dispositivo. C'è un tetto di immagini al mese e un conto stimato della spesa. */
import * as db from "../locale/db.js";

export const SERVIZI = ["gemini", "openai", "pollinations"];
const GOOGLE = "https://generativelanguage.googleapis.com/v1beta";
const OPENAI = "https://api.openai.com/v1";
const POLLINATIONS = "https://gen.pollinations.ai";
const PREFERITI = {
  gemini: ["gemini-3.1-flash-image", "gemini-nano-banana-2.1", "gemini-2.5-flash-image", "gemini-3.1-flash-lite-image", "gemini-3-pro-image"],
  openai: ["gpt-image-1", "gpt-image-1-mini"],
  pollinations: ["flux"],
};
export const COSTO_STIMATO = { gemini: 0.06, openai: 0.05, pollinations: 0.02 }; // dollari per immagine, solo una stima
const TETTO_PREDEFINITO = 40;
const ATTESA_MS = 90000;

const imp = async (k, d) => (await db.leggi("impostazioni", k).catch(() => null)) ?? d;
const salva = (k, v) => db.scriviGrezzo("impostazioni", v, k);

/** Riconosce il servizio dalla forma della chiave. */
export function riconosci(chiave) {
  const k = String(chiave ?? "").trim();
  if (/^AIza[\w-]{20,}$/.test(k)) return "gemini";
  if (/^sk-[\w-]{20,}$/.test(k)) return "openai";
  if (/^(sk_|pk_|plln_)[\w-]{10,}$/.test(k)) return "pollinations";
  return "";
}

/** Impostazioni del servizio pro (senza la chiave in chiaro). */
export async function stato() {
  const chiave = await imp("tv_pro_chiave", "");
  const mese = new Date().toISOString().slice(0, 7);
  const conto = await imp("tv_pro_conto", { mese, immagini: 0 });
  return { attivo: Boolean(chiave), servizio: await imp("tv_pro_servizio", ""), modello: await imp("tv_pro_modello", ""),
    finale: chiave ? chiave.slice(-4) : "", tetto: await imp("tv_pro_tetto", TETTO_PREDEFINITO),
    base: await imp("tv_pro_base", true), errore: await imp("tv_pro_errore", null),
    immagini: conto.mese === mese ? conto.immagini : 0 };
}

export async function imposta({ chiave, servizio, modello, tetto, base } = {}) {
  if (chiave !== undefined) {
    const k = String(chiave).trim();
    await salva("tv_pro_chiave", k);
    await salva("tv_pro_servizio", k ? servizio || riconosci(k) : "");
    await salva("tv_pro_modello", "");
    await salva("tv_pro_errore", null);
  }
  if (servizio && SERVIZI.includes(servizio)) await salva("tv_pro_servizio", servizio);
  if (typeof modello === "string") await salva("tv_pro_modello", modello.slice(0, 80));
  if (Number.isInteger(tetto) && tetto >= 0 && tetto <= 1000) await salva("tv_pro_tetto", tetto);
  if (typeof base === "boolean") await salva("tv_pro_base", base);
}

/** La chiave si usa anche per copertine dei mondi e ritratti? (chiave presente e interruttore acceso) */
export async function ancheBase() {
  return Boolean(await imp("tv_pro_chiave", "")) && (await imp("tv_pro_base", true)) === true;
}

/** Errore leggibile dal giocatore, con il motivo più probabile secondo il codice HTTP. */
async function errore(servizio, r) {
  let dettaglio = "";
  try { const j = await r.json(); dettaglio = j?.error?.message ?? j?.message ?? j?.error ?? ""; } catch { /* corpo non JSON */ }
  const nome = { gemini: "Google", openai: "OpenAI", pollinations: "Pollinations" }[servizio];
  const pianoGratuito = servizio === "gemini" && /free_tier|limit: ?0\b/i.test(String(dettaglio));
  const motivo = r.status === 401 || r.status === 403 ? "chiave non valida o senza permesso"
    : pianoGratuito ? "la chiave è del piano gratuito: Google crea immagini solo con la fatturazione attiva sul progetto"
    : r.status === 429 ? (servizio === "gemini" ? "quota finita o fatturazione non attiva (le immagini di Google sono a pagamento)" : "troppe richieste o credito finito")
      : r.status === 402 ? "credito finito" : r.status === 400 ? "richiesta rifiutata (spesso per i filtri del servizio)" : `errore ${r.status}`;
  const e = new Error(`${nome}: ${motivo}${dettaglio ? ` — ${String(dettaglio).slice(0, 200)}` : ""}`);
  e.stato = r.status;
  return e;
}

async function chiamata(url, opzioni, servizio) {
  const controllo = new AbortController();
  const timer = setTimeout(() => controllo.abort(), ATTESA_MS);
  try {
    const r = await fetch(url, { ...opzioni, signal: controllo.signal });
    if (!r.ok) throw await errore(servizio, r);
    return r;
  } catch (e) {
    if (e.name === "AbortError") throw new Error("Il servizio di immagini non ha risposto in tempo");
    if (e instanceof TypeError) throw new Error("Il servizio di immagini non si raggiunge da qui (rete o blocco del browser)");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Cerca i dati base64 di un'immagine in qualsiasi forma di risposta (Interactions o generateContent di Google). */
function cercaImmagine(x, profondita = 0) {
  if (!x || typeof x !== "object" || profondita > 8) return null;
  const tipo = x.mime_type ?? x.mimeType ?? (x.type === "image" ? "image/png" : "");
  if (typeof x.data === "string" && x.data.length > 100 && /^image\//.test(tipo)) return { dati: x.data, tipo };
  for (const v of Array.isArray(x) ? x : Object.values(x)) {
    const trovata = cercaImmagine(v, profondita + 1);
    if (trovata) return trovata;
  }
  return null;
}

const base64aBlob = (dati, tipo) => new Blob([Uint8Array.from(atob(dati), (c) => c.charCodeAt(0))], { type: tipo });
const blobABase64 = async (b) => {
  const byte = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode(...byte.subarray(i, i + 0x8000));
  return btoa(s);
};
const proporzione = (l, a) => (l === a ? "1:1" : l > a ? "3:2" : "2:3");

async function gemini(chiave, modello, { prompt, larghezza, altezza, riferimento }) {
  const testa = { "x-goog-api-key": chiave, "Content-Type": "application/json" };
  const rif = riferimento ? { tipo: riferimento.type || "image/png", dati: await blobABase64(riferimento) } : null;
  const aspetto = proporzione(larghezza, altezza);
  let r;
  try {
    r = await chiamata(`${GOOGLE}/interactions`, { method: "POST", headers: testa, body: JSON.stringify({ model: modello,
      input: [{ type: "text", text: prompt }, ...(rif ? [{ type: "image", mime_type: rif.tipo, data: rif.dati }] : [])],
      response_format: { type: "image", mime_type: "image/png", aspect_ratio: aspetto } }) }, "gemini");
  } catch (e) {
    if (![400, 404].includes(e.stato)) throw e;
    // Interfaccia classica, per i modelli che non passano da Interactions.
    r = await chiamata(`${GOOGLE}/models/${encodeURIComponent(modello)}:generateContent`, { method: "POST", headers: testa, body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, ...(rif ? [{ inlineData: { mimeType: rif.tipo, data: rif.dati } }] : [])] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: aspetto } } }) }, "gemini");
  }
  const img = cercaImmagine(await r.json());
  if (!img) throw new Error("Google non ha restituito un'immagine (forse bloccata dai filtri): cambia un po' il prompt");
  return base64aBlob(img.dati, img.tipo);
}

async function openai(chiave, modello, { prompt, larghezza, altezza, riferimento }) {
  const size = larghezza === altezza ? "1024x1024" : larghezza > altezza ? "1536x1024" : "1024x1536";
  let r;
  if (riferimento) {
    const f = new FormData();
    f.append("model", modello);
    f.append("prompt", prompt);
    f.append("size", size);
    f.append("quality", "medium");
    f.append("image[]", riferimento, "riferimento.png");
    r = await chiamata(`${OPENAI}/images/edits`, { method: "POST", headers: { Authorization: `Bearer ${chiave}` }, body: f }, "openai");
  } else {
    r = await chiamata(`${OPENAI}/images/generations`, { method: "POST", headers: { Authorization: `Bearer ${chiave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: modello, prompt, size, quality: "medium", n: 1 }) }, "openai");
  }
  const dati = (await r.json())?.data?.[0]?.b64_json;
  if (!dati) throw new Error("OpenAI non ha restituito un'immagine");
  return base64aBlob(dati, "image/png");
}

async function pollinations(chiave, modello, { prompt, larghezza, altezza, seme, sicuro }) {
  const q = new URLSearchParams({ model: modello, width: larghezza, height: altezza, seed: seme ?? 0, nologo: "true", enhance: "false", safe: String(Boolean(sicuro)) });
  const r = await chiamata(`${POLLINATIONS}/image/${encodeURIComponent(prompt)}?${q}`, { headers: { Authorization: `Bearer ${chiave}` } }, "pollinations");
  const b = await r.blob();
  if (!b.type.startsWith("image/")) throw new Error("Pollinations non ha restituito un'immagine");
  return b;
}

/** Modelli di immagini che la chiave può usare (per la scelta nelle impostazioni). */
export async function modelli() {
  const chiave = await imp("tv_pro_chiave", "");
  const servizio = await imp("tv_pro_servizio", "");
  if (!chiave) return [];
  try {
    if (servizio === "gemini") {
      const r = await chiamata(`${GOOGLE}/models?pageSize=200`, { headers: { "x-goog-api-key": chiave } }, "gemini");
      return ((await r.json()).models ?? []).map((m) => m.name.replace(/^models\//, "")).filter((n) => /image/.test(n) && !/imagen/.test(n));
    }
    if (servizio === "openai") {
      const r = await chiamata(`${OPENAI}/models`, { headers: { Authorization: `Bearer ${chiave}` } }, "openai");
      return ((await r.json()).data ?? []).map((m) => m.id).filter((n) => /^gpt-image/.test(n)).sort().reverse();
    }
    const r = await chiamata(`${POLLINATIONS}/image/models`, { headers: { Authorization: `Bearer ${chiave}` } }, "pollinations");
    return ((await r.json()) ?? []).map((m) => (typeof m === "string" ? m : m?.name)).filter(Boolean);
  } catch (e) {
    console.warn("Taverna: elenco modelli non disponibile", e);
    return PREFERITI[servizio] ?? [];
  }
}

/** Genera un'immagine col servizio pro. opzioni: { prompt, larghezza, altezza, seme, sicuro, riferimento (Blob) }.
    L'ultimo errore resta nelle impostazioni, così il riquadro ⚙ dice perché la chiave non funziona. */
export async function genera(opzioni) {
  try {
    const esito = await generaDavvero(opzioni);
    await salva("tv_pro_errore", null);
    return esito;
  } catch (e) {
    await salva("tv_pro_errore", { quando: new Date().toISOString(), messaggio: String(e?.message ?? e).slice(0, 400) })
      .catch((x) => console.warn("Taverna: errore delle immagini pro non salvato", x));
    throw e;
  }
}

/** Prova della chiave dal riquadro ⚙: una piccola immagine vera (si conta come le altre). */
export async function prova() {
  const { servizio, modello } = await genera({ prompt: "a small red apple on a wooden table, simple illustration", larghezza: 512, altezza: 512, sicuro: true });
  return { servizio, modello };
}

async function generaDavvero(opzioni) {
  const chiave = await imp("tv_pro_chiave", "");
  const servizio = await imp("tv_pro_servizio", "");
  if (!chiave || !SERVIZI.includes(servizio)) throw new Error("Nessuna chiave per le immagini pro: aggiungila nelle impostazioni ⚙");
  const s = await stato();
  if (s.immagini >= s.tetto) throw new Error(`Hai raggiunto il tetto di ${s.tetto} immagini pro di questo mese (lo cambi nelle impostazioni ⚙)`);
  let modello = await imp("tv_pro_modello", "");
  if (!modello) {
    const disponibili = await modelli();
    modello = PREFERITI[servizio].find((m) => disponibili.includes(m)) ?? disponibili[0] ?? PREFERITI[servizio][0];
    await salva("tv_pro_modello", modello);
  }
  const fn = { gemini, openai, pollinations }[servizio];
  const blob = await fn(chiave, modello, opzioni);
  await salva("tv_pro_conto", { mese: new Date().toISOString().slice(0, 7), immagini: s.immagini + 1 });
  return { blob, servizio, modello };
}
