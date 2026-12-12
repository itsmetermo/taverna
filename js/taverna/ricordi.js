/* Taverna: ricordi a lungo termine, come la Memory Bank di AI Dungeon.
   Il master scrive in ogni risposta una frase su cosa è successo nel turno (campo "ricordo"): nessuna chiamata in più.
   Quando la storia non sta più tutta nel contesto, si ripescano i ricordi più pertinenti all'azione in corso
   (parole in comune, pesate per rarità) tra quelli più vecchi della storia mostrata. Pieni: si dimenticano i meno usati. */
import { normalizza } from "./schede-mondo.js";

export const MAX_RICORDI = 200;
const MAX_TESTO = 300;

const VUOTE = new Set(("alla allo agli alle anche ancora avere aveva avevano come con contro cosa così dalla dalle dagli degli della delle dello dentro dopo dove essere fino fuori gli hanno loro lungo mentre molto nella nelle negli nello nostro nulla ogni oltre perché però poco poi prima proprio quale quando quanto quella quelle quello questa queste questo sempre senza sono sotto sopra stata stato suoi sulla sulle sullo tanto tutta tutte tutti tutto verso viene essere fare fatto dice detto about after again also been before being could does from have into just more only other over said some such than that their them then there these they this those through very were what when where which while with would your").split(" "));

/** Parole significative (almeno 4 lettere, senza accenti, niente parole vuote). */
export function parole(testo) {
  const tutte = normalizza(testo).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !VUOTE.has(w));
  return [...new Set(tutte)].slice(0, 60);
}

/** Aggiunge il ricordo di un turno; oltre il limite si dimentica il meno usato (mai quelli fissati). */
export function aggiungiRicordo(p, testo) {
  const t = typeof testo === "string" ? testo.replace(/\s+/g, " ").trim().slice(0, MAX_TESTO) : "";
  if (t.length < 8) return null;
  p.ricordi ??= [];
  p.idRicordo = (p.idRicordo ?? 0) + 1;
  const r = { id: p.idRicordo, round: p.round ?? 0, testo: t, parole: parole(t), usi: 0 };
  p.ricordi.push(r);
  while (p.ricordi.length > MAX_RICORDI) {
    let peggiore = -1;
    p.ricordi.forEach((x, i) => {
      if (x.fissato) return;
      const w = p.ricordi[peggiore];
      if (peggiore < 0 || x.usi < w.usi || (x.usi === w.usi && x.id < w.id)) peggiore = i;
    });
    if (peggiore < 0) break;
    p.ricordi.splice(peggiore, 1);
  }
  return r;
}

/**
 * Ricordi da mettere nel contesto entro "spazio" caratteri, solo tra quelli dei round prima di "primaDelRound"
 * (i più recenti sono già nella storia mostrata). Restituiti in ordine di tempo. Con conta=true ne segna l'uso.
 */
export function ricordiPertinenti(p, domanda, { primaDelRound = Infinity, spazio = 4000, conta = false } = {}) {
  const tutti = (p.ricordi ?? []).filter((r) => r.round < primaDelRound);
  if (!tutti.length || spazio <= 0) return [];
  const df = new Map();
  for (const r of tutti) for (const w of r.parole) df.set(w, (df.get(w) ?? 0) + 1);
  const chiesto = new Set(parole(domanda));
  const punteggio = (r) => r.parole.reduce((s, w) => s + (chiesto.has(w) ? Math.log(1 + tutti.length / df.get(w)) : 0), 0);
  const ordinati = tutti.map((r) => ({ r, s: r.fissato ? Infinity : punteggio(r) }))
    .sort((a, b) => b.s - a.s || b.r.id - a.r.id);
  const scelti = [];
  let usato = 0;
  for (const { r } of ordinati) {
    if (usato + r.testo.length + 3 > spazio) continue;
    scelti.push(r);
    usato += r.testo.length + 3;
  }
  if (conta) for (const r of scelti) r.usi += 1;
  return scelti.sort((a, b) => a.id - b.id);
}
