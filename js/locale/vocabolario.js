/* Vocabolario della campagna: nomi propri che trascrizione e riassunto devono scrivere giusti.
   Viene da due fonti: il campo "Vocabolario" della campagna e i nomi delle voci (PNG, luoghi, oggetti...). */
import * as db from "./db.js";
import { idAttiva } from "./campagne.js";

const MASSIMO_NOMI = 150;
// Whisper legge solo la coda del suggerimento (circa 224 token): teniamo i nomi più utili entro questo limite.
const MASSIMO_SUGGERIMENTO = 800;

/** Spezza il testo libero del campo in nomi: uno per riga o separati da virgola. */
export function dividi(testo) {
  if (typeof testo !== "string") return [];
  return testo.split(/[\n,;]+/).map((n) => n.trim()).filter((n) => n.length >= 2 && n.length <= 60);
}

/** Nomi della campagna (attiva se non indicata), senza doppioni, prima quelli scritti a mano. */
export async function nomi(campagnaId) {
  const id = campagnaId ?? (await idAttiva());
  if (id == null) return [];
  const campagna = await db.leggi("elementi", id);
  const manuali = dividi(campagna?.vocabolario);
  const voci = (await db.perIndice("elementi", "raccolta", "voci"))
    .filter((e) => e.campagna === id && typeof e.nome === "string")
    .map((e) => e.nome.trim()).filter((n) => n.length >= 2 && n.length <= 60);
  const visti = new Set();
  const tutti = [];
  for (const n of [...manuali, ...voci]) {
    const k = n.toLocaleLowerCase();
    if (!visti.has(k)) { visti.add(k); tutti.push(n); }
  }
  return tutti.slice(0, MASSIMO_NOMI);
}

/** Testo per il campo "prompt" della trascrizione: aiuta Whisper a scrivere bene i nomi. */
export function suggerimentoTrascrizione(elenco) {
  let testo = "";
  for (const n of elenco) {
    const prossimo = testo ? `${testo}, ${n}` : n;
    if (prossimo.length > MASSIMO_SUGGERIMENTO) break;
    testo = prossimo;
  }
  return testo ? `${testo}.` : "";
}
