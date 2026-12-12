/* Taverna: cosa vede il master, costruito come il contesto di AI Dungeon.
   Fisse (sempre intere): istruzioni del giocatore, essenziali, nota dell'autore, azione in corso.
   Dinamiche, nello spazio che resta: storia recente (dalla più nuova indietro), schede del mondo attivate,
   ricordi pertinenti e riassunto (questi due solo quando la storia intera non ci sta).
   Ordine nel prompt: istruzioni → essenziali → schede → ricordi → riassunto → storia → [nota dell'autore] → compito. */
import { schedeAttive, finestraInneschi } from "./schede-mondo.js";
import { ricordiPertinenti } from "./ricordi.js";

/** Caratteri per le parti dinamiche secondo il motore: Gemini ha un contesto enorme, il Cervello sul PC piccolo. */
export const SPAZIO = { ampio: 120000, medio: 48000, corto: 16000 };
const QUOTA = { storia: 0.5, schede: 0.25, ricordi: 0.15, riassunto: 0.15 };

export const MAX_TRAMA = { istruzioni: 2000, essenziali: 2000, nota: 300, riassunto: 8000 };

/** Campi della Trama ripuliti (una partita vecchia non li ha). */
export function trama(p) {
  const t = p.trama ?? {};
  const pulito = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return { istruzioni: pulito(t.istruzioni, MAX_TRAMA.istruzioni), essenziali: pulito(t.essenziali, MAX_TRAMA.essenziali),
    nota: pulito(t.nota, MAX_TRAMA.nota) };
}

const MODI = {
  di: (n, a) => `> ${n} dice: "${a.replace(/^["«“]|["»”]$/g, "")}"`,
  racconta: (n, a) => `> (il giocatore racconta) ${a}`,
  fai: (n, a) => `> ${n}: ${a}`,
};

/** Riga di un'azione di un giocatore secondo il modo scelto (Fai, Di', Racconta). */
export const rigaAzione = (nome, testo, modo) => (MODI[modo] ?? MODI.fai)(nome, testo);

/** Testo di una voce di storia come la legge il master; null per quelle che il master non vede (immagini, errori). */
export function rigaStoria(v) {
  if (v.tipo === "azioni") return Object.entries(v.azioni).map(([n, a]) => rigaAzione(n, a, v.modi?.[n])).join("\n");
  if (v.tipo === "tiri") return `TIRI: ${v.tiri.map((t) => `${t.giocatore} ${t.attributo} → ${t.esito}`).join("; ")}`;
  if (v.tipo === "master") return v.testo;
  return null;
}

/**
 * Parti dinamiche del contesto entro "spazio" caratteri.
 * domanda: testo dell'azione in corso (serve a scegliere schede e ricordi). conta=true segna l'uso dei ricordi.
 */
export function costruisci(p, { spazio = SPAZIO.medio, domanda = "", conta = false } = {}) {
  const voci = p.storia.map((v) => ({ v, riga: rigaStoria(v) })).filter((x) => x.riga);
  const totale = voci.reduce((s, x) => s + x.riga.length + 1, 0);
  const tutta = totale <= spazio * (QUOTA.storia + QUOTA.ricordi + QUOTA.riassunto);

  // Storia: dalla voce più recente indietro, finché c'è spazio (l'ultima entra sempre).
  const tettoStoria = tutta ? totale : spazio * QUOTA.storia;
  const storia = [];
  let usato = 0;
  for (let i = voci.length - 1; i >= 0; i--) {
    const lung = voci[i].riga.length + 1;
    if (storia.length && usato + lung > tettoStoria) break;
    storia.unshift(voci[i]);
    usato += lung;
  }
  const primoRound = storia[0]?.v.round ?? 0;

  let riassunto = "";
  let ricordi = [];
  if (!tutta) {
    const r = (p.riassunto ?? "").trim();
    const tetto = Math.floor(spazio * QUOTA.riassunto);
    riassunto = r.length > tetto ? `…${r.slice(r.length - tetto)}` : r;
    const recenti = storia.slice(-2).map((x) => x.riga).join("\n");
    ricordi = ricordiPertinenti(p, `${domanda}\n${recenti}`, { primaDelRound: primoRound, spazio: spazio * QUOTA.ricordi, conta });
  }

  const avanzo = Math.max(0, spazio - usato - riassunto.length - ricordi.reduce((s, r) => s + r.testo.length + 3, 0));
  const spazioSchede = Math.max(spazio * QUOTA.schede, avanzo);
  const finestra = [...voci.slice(-finestraInneschi(spazioSchede)).map((x) => x.riga), domanda];
  const schede = schedeAttive(p, finestra, spazioSchede);

  return {
    trama: trama(p),
    schede,
    ricordi,
    riassunto,
    storia: storia.map((x) => x.riga),
    statistiche: { voci: voci.length, voci_mostrate: storia.length, storia_intera: tutta, caratteri_storia: usato,
      schede: schede.length, ricordi: ricordi.length, ricordi_salvati: (p.ricordi ?? []).length },
  };
}
