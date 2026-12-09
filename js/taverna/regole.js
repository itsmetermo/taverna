/* Taverna: regole semplificate di ogni sistema (static/sistemi/taverna/<id>.json), usate dal master AI e dai dadi dell'app.
   Un sistema importato senza regole semplificate usa quelle generiche. */
import { risorsa } from "../risorse.js";

export const MECCANICHE = ["d20", "d20_sotto", "dualita", "d10_critico", "percentuale", "fate", "pool_d6"];
export const LIVELLI = ["facile", "normale", "difficile"];
const RISERVA = "generico";
const cache = new Map();

const testoValido = (v) => typeof v === "string" ? v.trim() !== "" : Boolean(v && (v.it || v.en));

function risorse(elenco, dove) {
  return (Array.isArray(elenco) ? elenco : []).map((r) => {
    if (!/^\w+$/.test(r?.id ?? "") || !testoValido(r.nome)) throw new Error(`${dove}: ogni risorsa ha bisogno di "id" e "nome"`);
    const max = Number.isInteger(r.max) && r.max > 0 ? r.max : 10;
    const iniziale = Number.isInteger(r.iniziale) ? Math.max(0, Math.min(max, r.iniziale)) : max;
    return { id: r.id, nome: r.nome, max, iniziale, verso: r.verso === "su" ? "su" : "giu" };
  });
}

/** Controlla un file di regole: restituisce l'oggetto pulito o lancia un errore leggibile. */
export function valida(d) {
  if (!d || typeof d !== "object") throw new Error("Regole mancanti");
  if (!/^[a-z0-9_-]{2,40}$/.test(d.id ?? "")) throw new Error("Regole: \"id\" non valido");
  if (!MECCANICHE.includes(d.meccanica)) throw new Error(`Regole ${d.id}: meccanica sconosciuta ${d.meccanica}`);
  const attributi = (Array.isArray(d.attributi) ? d.attributi : []).map((a) => {
    if (!/^\w+$/.test(a?.id ?? "") || !testoValido(a.nome) || !Number.isInteger(a.iniziale))
      throw new Error(`Regole ${d.id}: ogni attributo ha bisogno di "id", "nome" e "iniziale" (intero)`);
    return { id: a.id, nome: a.nome, iniziale: a.iniziale };
  });
  if (!attributi.length) throw new Error(`Regole ${d.id}: nessun attributo`);
  if (!LIVELLI.every((l) => d.difficolta?.[l] !== undefined)) throw new Error(`Regole ${d.id}: difficoltà incomplete`);
  if (!testoValido(d.regole)) throw new Error(`Regole ${d.id}: testo delle regole mancante`);
  // Classi pronte per creare un personaggio in un tocco: si tengono solo quelle con valori per attributi esistenti.
  const classi = (Array.isArray(d.classi) ? d.classi : []).filter((c) => /^\w+$/.test(c?.id ?? "") && testoValido(c.nome)
    && attributi.every((a) => Number.isInteger(c.attributi?.[a.id])))
    .map((c) => ({ id: c.id, nome: c.nome, concetto: c.concetto ?? c.nome, attributi: { ...c.attributi } }));
  const nomi = (Array.isArray(d.nomi) ? d.nomi : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, 40));
  return { id: d.id, meccanica: d.meccanica, attributi, risorse: risorse(d.risorse, d.id),
    risorseMaster: risorse(d.risorseMaster, d.id), difficolta: { ...d.difficolta }, regole: d.regole, classi, nomi };
}

async function scarica(id) {
  const r = await fetch(risorsa(`/sistemi/taverna/${id}.json`));
  if (!r.ok) throw new Error(`Regole semplificate di ${id} non trovate`);
  return valida(await r.json());
}

/** Regole semplificate di un sistema; "proprie" è false quando si usano quelle generiche al loro posto. */
export async function carica(id) {
  if (cache.has(id)) return cache.get(id);
  let esito;
  try {
    esito = { ...(await scarica(id)), proprie: true };
  } catch (e) {
    if (id === RISERVA) throw e;
    console.warn(`Taverna: ${e.message}, uso le regole generiche`);
    esito = { ...(await scarica(RISERVA)), proprie: false };
  }
  cache.set(id, esito);
  return esito;
}

/** Scheda nuova con i valori iniziali delle regole. */
export function schedaVuota(regole, dati = {}) {
  return {
    nome: String(dati.nome ?? "").trim(),
    concetto: String(dati.concetto ?? "").trim(),
    aspetto: String(dati.aspetto ?? "").trim(),
    storia: String(dati.storia ?? "").trim(),
    genere: dati.genere ?? "",
    classe: dati.classe ?? null,
    ritratto: dati.ritratto ?? "",
    livello: 1,
    attributi: Object.fromEntries(regole.attributi.map((a) => [a.id, a.iniziale])),
    risorse: Object.fromEntries(regole.risorse.map((r) => [r.id, r.iniziale])),
    inventario: [],
    condizioni: [],
  };
}
