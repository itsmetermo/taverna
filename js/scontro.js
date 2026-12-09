/* Schermo del master: tiri di dado, turni (iniziativa/riflettori), punti ferita e risorse del sistema scelto.
   Lo stato resta salvato nelle impostazioni, uno per campagna, così sopravvive alla chiusura dell'app. */
import { api, setting } from "./api.js";

const VUOTO = { voci: [], turno: 0, round: 1, iniziato: false, risorse: {}, ultimoTiro: null };
let stato = null;
let chiave = null;
const ascoltatori = new Set();

export function ascolta(f) { ascoltatori.add(f); return () => ascoltatori.delete(f); }

// Cambiando campagna si ricarica lo scontro di quella campagna.
document.addEventListener("campagna-cambiata", () => {
  stato = null;
  chiave = null;
  leggi().then((s) => ascoltatori.forEach((f) => f(s))).catch((e) => console.error("Scontro non leggibile", e));
});

async function salva() {
  await setting(chiave, stato);
  ascoltatori.forEach((f) => f(stato));
}

export async function leggi() {
  if (!stato) {
    const campagna = await api.get("/api/campagne/attiva");
    chiave = `scontro_${campagna.id}`;
    const s = (await api.get("/api/settings"))[chiave];
    stato = s && Array.isArray(s.voci) ? { ...VUOTO, ...s } : structuredClone(VUOTO);
  }
  return stato;
}

const d = (facce, rnd = Math.random) => Math.floor(rnd() * facce) + 1;

/** Tiro normale: 1dN + modificatore. */
export function tiro(facce, mod = 0, rnd) {
  if (!Number.isInteger(facce) || facce < 2) throw new Error("Dado non valido");
  const r = d(facce, rnd);
  return { tipo: "normale", facce, dadi: [r], mod, totale: r + mod };
}

/** D&D: 2d20, tieni il più alto (vantaggio) o il più basso (svantaggio). */
export function tiroVantaggio(vantaggio, mod = 0, rnd) {
  const dadi = [d(20, rnd), d(20, rnd)];
  const tenuto = vantaggio ? Math.max(...dadi) : Math.min(...dadi);
  return { tipo: vantaggio ? "vantaggio" : "svantaggio", facce: 20, dadi, mod, totale: tenuto + mod };
}

/** Daggerheart: Speranza e Paura (2d12). Esito "speranza", "paura" o "critico" (dadi uguali). */
export function tiroDualita(mod = 0, rnd) {
  const speranza = d(12, rnd);
  const paura = d(12, rnd);
  const esito = speranza === paura ? "critico" : speranza > paura ? "speranza" : "paura";
  return { tipo: "dualita", facce: 12, dadi: [speranza, paura], mod, totale: speranza + paura + mod, esito };
}

/** Cyberpunk RED: 1d10; con 10 si tira un altro d10 e si somma, con 1 si tira un altro d10 e si sottrae. */
export function tiroCriticoD10(mod = 0, rnd) {
  const primo = d(10, rnd);
  const extra = primo === 10 || primo === 1 ? d(10, rnd) : null;
  const esito = primo === 10 ? "critico" : primo === 1 ? "fallimento_critico" : null;
  const totale = primo + (extra === null ? 0 : primo === 10 ? extra : -extra) + mod;
  return { tipo: "critico_d10", facce: 10, dadi: extra === null ? [primo] : [primo, extra], mod, totale, esito };
}

/** Call of Cthulhu: d100 (decine + unità); con dado bonus/penalità si tira una decina in più e si tiene la migliore/peggiore.
    "dadiExtra" > 0 bonus, < 0 penalità. Il valore da superare (abilità) si confronta a parte: qui c'è solo il tiro. */
export function tiroPercentuale(dadiExtra = 0, rnd) {
  if (!Number.isInteger(dadiExtra) || Math.abs(dadiExtra) > 2) throw new Error("Al massimo 2 dadi bonus o penalità");
  const unita = d(10, rnd) - 1;
  const decine = Array.from({ length: 1 + Math.abs(dadiExtra) }, () => (d(10, rnd) - 1) * 10);
  const valori = decine.map((x) => (x + unita === 0 ? 100 : x + unita));
  const totale = dadiExtra > 0 ? Math.min(...valori) : dadiExtra < 0 ? Math.max(...valori) : valori[0];
  return { tipo: "percentuale", facce: 100, dadi: valori, mod: 0, totale, extra: dadiExtra };
}

/** Registra un tiro; con la dualità vinta dalla Paura aumenta la risorsa indicata dal sistema. */
export async function registraTiro(risultato, sistema) {
  await leggi();
  stato.ultimoTiro = risultato;
  const risorsa = sistema?.tiroSpeciale?.risorsa;
  if (risultato.tipo === "dualita" && risultato.esito === "paura" && risorsa) {
    const def = sistema.risorse.find((r) => r.id === risorsa);
    if (def) stato.risorse[risorsa] = Math.min(def.max, valoreRisorsa(def) + 1);
  }
  await salva();
  return risultato;
}

export function valoreRisorsa(def) {
  return stato?.risorse?.[def.id] ?? def.iniziale;
}

export async function cambiaRisorsa(def, delta) {
  await leggi();
  stato.risorse[def.id] = Math.max(def.min, Math.min(def.max, valoreRisorsa(def) + delta));
  await salva();
}

/** Aggiunge un partecipante. pf vuoto = senza punti ferita (es. un PG gestito dal giocatore). */
export async function aggiungi({ nome, valore, pf }) {
  const n = String(nome ?? "").trim();
  if (!n) throw new Error("Serve un nome");
  const v = Number(valore);
  const p = pf === "" || pf === undefined || pf === null ? null : Number(pf);
  if (p !== null && (!Number.isInteger(p) || p < 0)) throw new Error("I PF devono essere un numero intero positivo");
  await leggi();
  const attuale = stato.voci[stato.turno];
  stato.voci.push({ id: Date.now() + Math.random(), nome: n, valore: Number.isFinite(v) ? v : 0, pf: p, pfMax: p });
  stato.voci.sort((a, b) => b.valore - a.valore);
  // A scontro iniziato il turno resta a chi lo aveva; prima dell'inizio parte dal primo in elenco.
  stato.turno = stato.iniziato && attuale ? stato.voci.indexOf(attuale) : 0;
  await salva();
}

export async function rimuovi(id) {
  await leggi();
  const i = stato.voci.findIndex((v) => v.id === id);
  if (i < 0) return;
  stato.voci.splice(i, 1);
  if (i < stato.turno) stato.turno -= 1;
  if (stato.turno >= stato.voci.length) stato.turno = 0;
  await salva();
}

export async function cambiaPf(id, delta) {
  await leggi();
  const v = stato.voci.find((x) => x.id === id);
  if (!v || v.pf === null) return;
  v.pf = Math.max(0, Math.min(v.pfMax ?? Infinity, v.pf + delta));
  await salva();
}

export async function prossimoTurno() {
  await leggi();
  if (!stato.voci.length) return;
  stato.iniziato = true;
  stato.turno += 1;
  if (stato.turno >= stato.voci.length) { stato.turno = 0; stato.round += 1; }
  await salva();
}

export async function azzera() {
  await leggi();
  stato = { ...structuredClone(VUOTO), risorse: stato.risorse };
  await salva();
}
