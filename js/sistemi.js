/* Sistemi di gioco modulari: ogni sistema è un JSON (dadi, risorse del master, statistiche dei mostri, prontuario).
   Quelli inclusi stanno in /sistemi/; altri si importano dalle Impostazioni e restano nel database. */
import { api, setting } from "./api.js";
import { risorsa } from "./risorse.js";
import { linguaCorrente } from "./i18n.js";

export const INCLUSI = ["generico", "dnd5e", "dnd5e_2024", "daggerheart", "fate", "blades", "cyberpunk_red", "pirate_borg", "call_of_cthulhu", "altered_carbon"];
const PREDEFINITO = "generico";
const cache = new Map();

/** Testo nella lingua corrente da un oggetto { it, en } (o da una stringa). */
export function testo(v) {
  if (typeof v === "string") return v;
  return v?.[linguaCorrente()] ?? v?.it ?? v?.en ?? "";
}

const testoValido = (v) => typeof v === "string" ? v.trim() !== "" : Boolean(v && (v.it || v.en));

/** Controlla un sistema importato: restituisce l'oggetto pulito o lancia un errore leggibile. */
export function valida(s) {
  if (!s || typeof s !== "object") throw new Error("Il file non contiene un sistema di gioco");
  if (!/^[a-z0-9_-]{2,40}$/.test(s.id ?? "")) throw new Error("\"id\" mancante o non valido (minuscole, numeri, - e _)");
  if (!testoValido(s.nome)) throw new Error("\"nome\" mancante");
  const dadi = Array.isArray(s.dadi) ? s.dadi.filter((d) => Number.isInteger(d) && d >= 2 && d <= 1000) : [];
  if (!dadi.length) throw new Error("\"dadi\" deve essere un elenco di numeri, per esempio [6, 20]");
  const risorse = (Array.isArray(s.risorse) ? s.risorse : []).map((r) => {
    if (!/^\w+$/.test(r?.id ?? "") || !testoValido(r.nome)) throw new Error("Ogni risorsa ha bisogno di \"id\" e \"nome\"");
    const min = Number.isInteger(r.min) ? r.min : 0;
    const max = Number.isInteger(r.max) && r.max > min ? r.max : 99;
    return { id: r.id, nome: r.nome, min, max, iniziale: Number.isInteger(r.iniziale) ? r.iniziale : min };
  });
  const tipo = s.tiroSpeciale?.tipo;
  if (tipo && !["vantaggio", "dualita", "critico_d10", "percentuale"].includes(tipo)) throw new Error(`Tiro speciale sconosciuto: ${tipo}`);
  return {
    id: s.id, nome: s.nome, dadi, risorse,
    tiroSpeciale: tipo ? { tipo, risorsa: s.tiroSpeciale.risorsa ?? null } : null,
    iniziativa: testoValido(s.iniziativa) ? s.iniziativa : { it: "Iniziativa", en: "Initiative" },
    statisticheMostro: (Array.isArray(s.statisticheMostro) ? s.statisticheMostro : [])
      .filter((x) => /^\w+$/.test(x?.id ?? "") && testoValido(x.nome)),
    prontuario: (Array.isArray(s.prontuario) ? s.prontuario : []).filter((p) => testoValido(p?.titolo) && testoValido(p?.testo)),
  };
}

async function personalizzati() {
  const s = await api.get("/api/settings");
  return Array.isArray(s.sistemi_personalizzati) ? s.sistemi_personalizzati : [];
}

/** Elenco { id, nome } di tutti i sistemi disponibili. */
export async function elenco() {
  const inclusi = await Promise.all(INCLUSI.map(carica));
  return [...inclusi, ...(await personalizzati())].map((s) => ({ id: s.id, nome: s.nome, incluso: INCLUSI.includes(s.id) }));
}

export async function carica(id) {
  if (cache.has(id)) return cache.get(id);
  let sistema;
  if (INCLUSI.includes(id)) {
    const r = await fetch(risorsa(`/sistemi/${id}.json`));
    if (!r.ok) throw new Error(`Sistema ${id} non trovato`);
    sistema = valida(await r.json());
  } else {
    sistema = (await personalizzati()).find((s) => s.id === id);
    if (!sistema) throw new Error(`Sistema ${id} non trovato`);
  }
  cache.set(id, sistema);
  return sistema;
}

/** Il sistema della campagna attiva (o quello generico, se non è più disponibile). */
export async function attivo() {
  const id = (await api.get("/api/campagne/attiva")).sistema ?? PREDEFINITO;
  try {
    return await carica(id);
  } catch (e) {
    console.warn(`Sistema "${id}" non disponibile, uso quello generico`, e);
    return carica(PREDEFINITO);
  }
}

/** Cambia il sistema della campagna attiva. */
export async function scegli(id) {
  await carica(id);
  const campagna = await api.get("/api/campagne/attiva");
  await api.put(`/api/campagne/${campagna.id}`, { sistema: id });
  document.dispatchEvent(new CustomEvent("sistema-cambiato", { detail: id }));
}

/** Aggiunge (o sostituisce) un sistema importato da JSON. Restituisce il sistema pulito. */
export async function importa(json) {
  const sistema = valida(json);
  if (INCLUSI.includes(sistema.id)) throw new Error(`"${sistema.id}" è un sistema incluso: usa un altro id`);
  const altri = (await personalizzati()).filter((s) => s.id !== sistema.id);
  await setting("sistemi_personalizzati", [...altri, sistema]);
  cache.delete(sistema.id);
  return sistema;
}

export async function rimuovi(id) {
  await setting("sistemi_personalizzati", (await personalizzati()).filter((s) => s.id !== id));
  cache.delete(id);
  for (const c of await api.get("/api/campagne")) {
    if (c.sistema === id) await api.put(`/api/campagne/${c.id}`, { sistema: PREDEFINITO });
  }
  document.dispatchEvent(new CustomEvent("sistema-cambiato", { detail: PREDEFINITO }));
}
