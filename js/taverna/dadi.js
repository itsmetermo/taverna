/* Taverna: i dadi li tira l'app, mai l'AI. Ogni meccanica restituisce un esito comune:
   "critico", "successo", "parziale", "fallimento" o "disastro". */
import { tiro, tiroVantaggio, tiroDualita, tiroCriticoD10, tiroPercentuale } from "../scontro.js";
import { LIVELLI } from "./regole.js";

export const ESITI = ["critico", "successo", "parziale", "fallimento", "disastro"];
const d = (facce, rnd = Math.random) => Math.floor(rnd() * facce) + 1;

function d20(valore, soglia, vantaggio, rnd) {
  const r = vantaggio ? tiroVantaggio(vantaggio > 0, valore, rnd) : tiro(20, valore, rnd);
  const naturale = vantaggio ? r.totale - valore : r.dadi[0];
  const esito = naturale === 20 ? "critico" : naturale === 1 ? "disastro" : r.totale >= soglia ? "successo" : "fallimento";
  return { dadi: r.dadi, totale: r.totale, soglia, esito };
}

function d20Sotto(valore, spostamento, vantaggio, rnd) {
  const dadi = vantaggio ? [d(20, rnd), d(20, rnd)] : [d(20, rnd)];
  const tenuto = vantaggio > 0 ? Math.min(...dadi) : vantaggio < 0 ? Math.max(...dadi) : dadi[0];
  const soglia = valore + spostamento;
  const esito = tenuto === 1 ? "critico" : tenuto === 20 ? "disastro" : tenuto <= soglia ? "successo" : "fallimento";
  return { dadi, totale: tenuto, soglia, esito };
}

function dualita(valore, soglia, vantaggio, rnd) {
  const r = tiroDualita(valore, rnd);
  const extra = vantaggio ? d(6, rnd) * Math.sign(vantaggio) : 0;
  const totale = r.totale + extra;
  const dadi = extra ? [...r.dadi, extra] : r.dadi;
  if (r.esito === "critico") return { dadi, totale, soglia, esito: "critico", effetti: { speranza: 1, stress: -1 } };
  const riesce = totale >= soglia;
  // Con la Speranza il personaggio guadagna Speranza; con la Paura la guadagna il master.
  const effetti = r.esito === "speranza" ? { speranza: 1 } : { master: { paura: 1 } };
  const esito = riesce ? (r.esito === "speranza" ? "successo" : "parziale") : "fallimento";
  return { dadi, totale, soglia, esito, conDado: r.esito, effetti };
}

function d10(valore, soglia, vantaggio, rnd) {
  const r = tiroCriticoD10(valore + 2 * Math.sign(vantaggio), rnd);
  const esito = r.esito === "critico" && r.totale > soglia ? "critico"
    : r.esito === "fallimento_critico" && r.totale <= soglia ? "disastro" : r.totale > soglia ? "successo" : "fallimento";
  return { dadi: r.dadi, totale: r.totale, soglia, esito };
}

function percentuale(valore, livello, vantaggio, rnd) {
  const r = tiroPercentuale(Math.sign(vantaggio), rnd);
  const soglia = Math.floor(valore / ({ normale: 1, difficile: 2, estremo: 5 }[livello] ?? 1));
  const disfatta = r.totale === 100 || (valore < 50 && r.totale >= 96);
  const esito = r.totale === 1 ? "critico" : disfatta ? "disastro" : r.totale <= soglia ? "successo" : "fallimento";
  return { dadi: r.dadi, totale: r.totale, soglia, esito };
}

function fate(valore, soglia, vantaggio, rnd) {
  const dadi = Array.from({ length: 4 }, () => d(3, rnd) - 2);
  const totale = dadi.reduce((s, x) => s + x, 0) + valore + 2 * Math.sign(vantaggio);
  const scarto = totale - soglia;
  const esito = scarto >= 3 ? "critico" : scarto >= 1 ? "successo" : scarto === 0 ? "parziale" : "fallimento";
  return { dadi, totale, soglia, esito };
}

function poolD6(valore, posizione, vantaggio, rnd) {
  const n = Math.min(10, Math.max(0, valore + Math.sign(vantaggio)));
  const dadi = Array.from({ length: n || 2 }, () => d(6, rnd));
  const tenuto = n ? Math.max(...dadi) : Math.min(...dadi);
  const sei = dadi.filter((x) => x === 6).length;
  const esito = n && sei >= 2 ? "critico" : tenuto === 6 ? "successo" : tenuto >= 4 ? "parziale" : "fallimento";
  return { dadi, totale: tenuto, soglia: posizione, esito };
}

const MOTORI = {
  d20,
  d20_sotto: d20Sotto,
  dualita,
  d10_critico: d10,
  percentuale,
  fate,
  pool_d6: poolD6,
};

/** Cosa mostrare prima del lancio: valore dell'attributo e soglia da battere, senza tirare. */
export function anteprima(regole, scheda, richiesta) {
  const attributo = regole.attributi.find((a) => a.id === richiesta.attributo) ?? regole.attributi[0];
  const valore = Number.isInteger(scheda?.attributi?.[attributo.id]) ? scheda.attributi[attributo.id] : attributo.iniziale;
  const livello = LIVELLI.includes(richiesta.difficolta) ? richiesta.difficolta : "normale";
  const d = regole.difficolta[livello];
  const soglia = regole.meccanica === "d20_sotto" ? valore + d
    : regole.meccanica === "percentuale" ? Math.floor(valore / ({ normale: 1, difficile: 2, estremo: 5 }[d] ?? 1)) : d;
  return { attributo, valore, livello, soglia, meccanica: regole.meccanica };
}

/** Tira per una richiesta del master: { giocatore, attributo, difficolta, vantaggio, motivo }.
    Attributo o difficoltà sconosciuti non fermano il gioco: si usa il primo attributo e la difficoltà normale. */
export function tira(regole, scheda, richiesta, rnd = Math.random) {
  const attributo = regole.attributi.find((a) => a.id === richiesta.attributo) ?? regole.attributi[0];
  if (attributo.id !== richiesta.attributo) console.warn(`Taverna: attributo "${richiesta.attributo}" sconosciuto, uso ${attributo.id}`);
  const valore = Number.isInteger(scheda?.attributi?.[attributo.id]) ? scheda.attributi[attributo.id] : attributo.iniziale;
  const livello = LIVELLI.includes(richiesta.difficolta) ? richiesta.difficolta : "normale";
  const vantaggio = Math.sign(Number(richiesta.vantaggio) || 0);
  const r = MOTORI[regole.meccanica](valore, regole.difficolta[livello], vantaggio, rnd);
  return {
    giocatore: String(richiesta.giocatore ?? ""), motivo: String(richiesta.motivo ?? "").slice(0, 200),
    attributo: attributo.id, valore, difficolta: livello, vantaggio, meccanica: regole.meccanica, ...r,
  };
}
