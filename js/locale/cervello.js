/* Cervello: l'AI che gira sul PC (app Windows). Qui si decide se trascrizione e note usano il Cervello o il cloud.
   Impostazioni "motore_stt" e "motore_llm": "auto" (Cervello se pronto, altrimenti cloud), "cervello" o "cloud". */
import * as db from "./db.js";

export const URL_LLM = "/_cervello/llm/v1";
export const URL_STT = "/_cervello/stt";
export const MOTORI = ["auto", "cervello", "cloud"];
// Contesto del modello locale: 16k token. Il testo oltre questa misura si riassume a pezzi.
export const CARATTERI_PER_PEZZO = 24000;

const nativo = () => globalThis.gdrNativo?.cervello ?? null;

/** Il Cervello esiste solo nell'app Windows. */
export const presente = () => Boolean(nativo());

export async function stato() {
  const n = nativo();
  if (!n) return null;
  return n.stato();
}

/** true se per questo tipo ("stt" trascrizione, "llm" note) si usa il Cervello. */
export async function usa(tipo) {
  if (!presente()) return false;
  const motore = (await db.leggi("impostazioni", `motore_${tipo}`)) || "auto";
  if (motore === "cloud") return false;
  if (motore === "cervello") return true;
  try {
    return Boolean((await stato())?.pronti?.[tipo]);
  } catch {
    return false;
  }
}

/** Errore leggibile da una risposta del Cervello (i server locali rispondono in formati diversi). */
export async function errore(r) {
  const testo = await r.text();
  try {
    const j = JSON.parse(testo);
    return j.error?.message ?? j.error ?? j.errore ?? testo.slice(0, 300);
  } catch {
    return testo.slice(0, 300);
  }
}

/** Toglie il ragionamento che alcuni modelli scrivono prima della risposta (<think>...</think>). */
export const senzaRagionamento = (testo) => String(testo ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();

/** Divide un testo lungo in pezzi a confine di riga, ognuno sotto la misura indicata. */
export function pezziDiTesto(testo, misura = CARATTERI_PER_PEZZO) {
  const righe = String(testo ?? "").split("\n")
    .flatMap((r) => (r.length > misura ? r.match(new RegExp(`[\\s\\S]{1,${misura}}`, "g")) : [r]));
  const pezzi = [];
  let corrente = [];
  let lunghezza = 0;
  for (const r of righe) {
    if (lunghezza && lunghezza + r.length + 1 > misura) {
      pezzi.push(corrente.join("\n"));
      corrente = [];
      lunghezza = 0;
    }
    corrente.push(r);
    lunghezza += r.length + 1;
  }
  if (corrente.join("").trim()) pezzi.push(corrente.join("\n"));
  return pezzi;
}
