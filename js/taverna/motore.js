/* Taverna: un passo di gioco. I giocatori agiscono → il master AI chiede i tiri → l'app tira → il master racconta l'esito.
   Come in AI Dungeon: ogni turno si può annullare, l'ultima risposta del master si può rifare (stessi dadi) e sfogliare,
   e con "Continua" il master va avanti senza un'azione del giocatore. Usa lo stesso servizio AI delle note. */
import { chat } from "../locale/note-ai.js";
import { chiediMaster, spazioContesto } from "./master.js";
import { promptGioco, promptRiassunto, storiaRecente } from "./prompt.js";
import { applicaRisposta, applicaEffettiTiri, avanzaScadenze, trovaPG } from "./stato.js";
import { tira } from "./dadi.js";
import { aggiungiRicordo } from "./ricordi.js";
import { fotografa, ripristina, inizioTurno, registraMaster, aggiungiVersione } from "./turni.js";

const DA_RIASSUMERE = 30; // voci di storia non riassunte oltre le quali si comprime
const DA_TENERE = 12;
export const MODI = ["fai", "di", "racconta"];
export { chiediMaster, spazioContesto };
const voce = (tipo, dati) => ({ tipo, round: dati.round, ...dati });

/** Applica una risposta del master alla fase giusta. È ripetibile: serve anche a Riprova e alle versioni. */
function applicaMaster(p, regole, fase, r, dati) {
  if (fase === "azioni") {
    const visti = new Set();
    const richieste = r.tiri.filter((t) => {
      const pg = trovaPG(p, t.giocatore);
      if (!pg || visti.has(pg.nome)) return false;
      visti.add(pg.nome);
      t.giocatore = pg.nome;
      return true;
    });
    if (richieste.length) {
      // Solo la preparazione: l'esito arriva dopo che il giocatore ha lanciato i dadi.
      applicaRisposta(p, regole, { ...r, cambi: [], suggerimenti: [] });
      if (r.narrazione) p.storia.push(voce("master", { round: p.round, testo: r.narrazione, cambi: [], scena: r.scena }));
      p.tiriInAttesa = richieste.map((t) => ({ giocatore: t.giocatore, attributo: String(t.attributo ?? ""), difficolta: t.difficolta,
        vantaggio: Math.sign(Number(t.vantaggio) || 0), motivo: String(t.motivo ?? "").slice(0, 200), abilita: String(t.abilita ?? "").slice(0, 40) }));
      p.azioniInAttesa = dati.azioni;
      if (dati.modi) p.modiInAttesa = dati.modi;
      return;
    }
  }
  if (fase === "risoluzione") delete p.inSospeso;
  const fatti = applicaRisposta(p, regole, fase === "inizio" ? { ...r, cambi: [] } : { ...r, tiri: [] });
  p.storia.push(voce("master", { round: fase === "inizio" ? 0 : p.round, testo: r.narrazione || "…", cambi: fatti, scena: r.scena }));
  if (fase === "inizio") p.iniziata = true;
  aggiungiRicordo(p, r.ricordo);
}

/** Chiede al master una fase, la applica e la ricorda per Riprova. */
async function turnoMaster(p, regole, fase, dati, chiama) {
  const spazio = await spazioContesto();
  const r = await chiediMaster(promptGioco(p, regole, p.sistemaNome, fase, { ...dati, spazio, conta: true }), chiama);
  registraMaster(p, fotografa(p), fase, dati, r);
  applicaMaster(p, regole, fase, r, dati);
}

/** Scena d'apertura: crea il mondo (se serve), il gancio e la prima missione. */
export async function inizia(p, regole, chiama = chat) {
  inizioTurno(p);
  await turnoMaster(p, regole, "inizio", {}, chiama);
}

/** Un round. azioni: { "nome PG": "cosa fa" }; modi: { "nome PG": "fai" | "di" | "racconta" }.
    Se prima del round il giocatore ha già tirato per un'azione proposta (p.tiriPronti), si va dritti al racconto dell'esito.
    Altrimenti il master legge le azioni: se chiede tiri, il round si ferma in p.tiriInAttesa finché il giocatore non lancia i dadi. */
export async function round(p, regole, azioni, chiama = chat, modi = {}) {
  if (p.tiriInAttesa?.length) throw new Error("Prima lancia i dadi che il master ha chiesto");
  const pulite = {};
  const modiPuliti = {};
  for (const g of p.giocatori) {
    const a = azioni && Object.hasOwn(azioni, g.nome) && typeof azioni[g.nome] === "string" ? azioni[g.nome].trim().slice(0, 1500) : "";
    if (!a) continue;
    pulite[g.nome] = a;
    const m = modi && Object.hasOwn(modi, g.nome) ? modi[g.nome] : "fai";
    if (MODI.includes(m) && m !== "fai") modiPuliti[g.nome] = m;
  }
  if (!Object.keys(pulite).length) throw new Error("Scrivi almeno un'azione");
  inizioTurno(p);
  p.round += 1;
  avanzaScadenze(p);
  const dati = { azioni: pulite, ...(Object.keys(modiPuliti).length ? { modi: modiPuliti } : {}) };
  p.storia.push(voce("azioni", { round: p.round, ...dati }));

  // Un tiro preparato vale solo per l'azione per cui è stato lanciato (stesso testo): uno rimasto da prima si scarta.
  const pronti = (p.tiriPronti ?? []).filter((t) => pulite[t.giocatore] && t.motivo === pulite[t.giocatore].slice(0, 200));
  delete p.tiriPronti;
  if (pronti.length) {
    registraTiri(p, regole, pronti);
    await risolvi(p, regole, pronti, chiama, dati);
    return compatta(p, chiama);
  }
  await turnoMaster(p, regole, "azioni", dati, chiama);
  if (!p.tiriInAttesa?.length) await compatta(p, chiama);
}

/** "Continua": il master porta avanti la scena senza un'azione del giocatore. */
export async function prosegui(p, regole, chiama = chat) {
  if (p.tiriInAttesa?.length) throw new Error("Prima lancia i dadi che il master ha chiesto");
  if (!p.iniziata) throw new Error("La partita non è ancora cominciata");
  inizioTurno(p);
  p.round += 1;
  avanzaScadenze(p);
  await turnoMaster(p, regole, "continua", {}, chiama);
  await compatta(p, chiama);
}

/** Lancio dei dadi chiesto dal giocatore. Con "indice" lancia un tiro chiesto dal master,
    altrimenti prepara il tiro di un'azione proposta (resta in p.tiriPronti fino all'invio del round). */
export function lancia(p, regole, richiesta, rnd = Math.random) {
  if (Number.isInteger(richiesta?.indice)) {
    const t = p.tiriInAttesa?.[richiesta.indice];
    if (!t) throw new Error("Tiro non trovato");
    if (t.risultato) return t.risultato;
    t.risultato = { ...tira(regole, trovaPG(p, t.giocatore), t, rnd), abilita: t.abilita };
    return t.risultato;
  }
  const pg = trovaPG(p, richiesta?.giocatore);
  if (!pg) throw new Error("Personaggio non trovato");
  const risultato = { ...tira(regole, pg, { ...richiesta, giocatore: pg.nome }, rnd), abilita: String(richiesta.abilita ?? "").slice(0, 40) };
  p.tiriPronti = [...(p.tiriPronti ?? []).filter((t) => t.giocatore !== pg.nome), risultato];
  return risultato;
}

/** Tutti i dadi chiesti dal master sono stati lanciati: il master racconta l'esito. */
export async function continua(p, regole, chiama = chat) {
  if (!p.tiriInAttesa?.length) throw new Error("Nessun tiro in attesa");
  if (p.tiriInAttesa.some((t) => !t.risultato)) throw new Error("Lancia prima tutti i dadi");
  const tiri = p.tiriInAttesa.map((t) => t.risultato);
  const dati = { azioni: p.azioniInAttesa, ...(p.modiInAttesa ? { modi: p.modiInAttesa } : {}) };
  delete p.tiriInAttesa;
  delete p.azioniInAttesa;
  delete p.modiInAttesa;
  registraTiri(p, regole, tiri);
  await risolvi(p, regole, tiri, chiama, dati);
  await compatta(p, chiama);
}

function registraTiri(p, regole, tiri) {
  const effetti = applicaEffettiTiri(p, regole, tiri);
  p.storia.push(voce("tiri", { round: p.round, tiri, cambi: effetti }));
}

/** Racconto dell'esito dei tiri. Se l'AI non risponde, i tiri restano salvati (inSospeso):
    riprovando non si ritira, si chiede solo di nuovo il racconto. */
async function risolvi(p, regole, tiri, chiama, dati = {}) {
  try {
    await turnoMaster(p, regole, "risoluzione", { ...dati, tiri }, chiama);
  } catch (e) {
    p.inSospeso = true;
    e.salvaComunque = true;
    throw e;
  }
}

/** Riprende un round rimasto a metà dopo i tiri. */
export async function riprendi(p, regole, chiama = chat) {
  const ultimi = [...p.storia].reverse().find((v) => v.tipo === "tiri");
  if (!p.inSospeso || !ultimi) throw new Error("Niente da riprendere");
  const azioni = [...p.storia].reverse().find((v) => v.tipo === "azioni" && v.round === ultimi.round);
  await risolvi(p, regole, ultimi.tiri, chiama, azioni ? { azioni: azioni.azioni, ...(azioni.modi ? { modi: azioni.modi } : {}) } : {});
  await compatta(p, chiama);
}

/** Le immagini create con "Vedi" dopo la risposta del master restano anche cambiandone la versione. */
const immaginiDopo = (p, foto) => p.storia.slice(foto.storia).filter((v) => v.tipo === "immagine");

/** "Riprova": rifà l'ultima risposta del master con gli stessi dati e gli stessi dadi; la vecchia resta come versione. */
export async function riprova(p, regole, chiama = chat) {
  if (p.inSospeso) return riprendi(p, regole, chiama);
  const u = p.ultimoMaster;
  if (!u?.foto) throw new Error("Non c'è una risposta del master da rifare");
  if (p.tiriInAttesa?.some((t) => t.risultato)) throw new Error("Hai già lanciato i dadi: annulla il turno per rifarlo");
  const corrente = u.versioni[u.scelta];
  const immagini = immaginiDopo(p, u.foto);
  ripristina(p, u.foto);
  let r;
  try {
    const spazio = await spazioContesto();
    r = await chiediMaster(promptGioco(p, regole, p.sistemaNome, u.fase, { ...u.dati, spazio, variante: u.versioni.length }), chiama);
  } catch (e) {
    applicaMaster(p, regole, u.fase, corrente, u.dati); // se l'AI non risponde resta la versione di prima
    p.storia.push(...immagini);
    throw e;
  }
  aggiungiVersione(u, r);
  applicaMaster(p, regole, u.fase, r, u.dati);
  p.storia.push(...immagini);
  if (!p.tiriInAttesa?.length) await compatta(p, chiama);
}

/** Sceglie una delle versioni dell'ultima risposta del master (◀ ▶). */
export function scegliVersione(p, regole, indice) {
  const u = p.ultimoMaster;
  if (!u?.versioni?.[indice]) throw new Error("Versione non trovata");
  if (p.tiriInAttesa?.some((t) => t.risultato)) throw new Error("Hai già lanciato i dadi: annulla il turno per cambiare versione");
  const immagini = immaginiDopo(p, u.foto);
  ripristina(p, u.foto);
  applicaMaster(p, regole, u.fase, u.versioni[indice], u.dati);
  p.storia.push(...immagini);
  u.scelta = indice;
}

/** Riassunto progressivo: se fallisce si riprova al round dopo, il gioco non si ferma.
    Il riassunto precedente (anche corretto a mano dal giocatore) entra nel nuovo. */
export async function compatta(p, chiama = chat) {
  const aperte = p.storia.filter((v) => !v.nelRiassunto && v.tipo !== "errore");
  if (aperte.length <= DA_RIASSUMERE) return;
  const vecchie = aperte.slice(0, aperte.length - DA_TENERE);
  try {
    const testo = storiaRecente({ storia: vecchie }, vecchie.length);
    const nuovo = String(await chiama(promptRiassunto(p, testo))).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (!nuovo) return;
    p.riassunto = nuovo.slice(0, 8000);
    for (const v of vecchie) v.nelRiassunto = true;
  } catch (e) {
    console.warn("Taverna: riassunto non riuscito, riprovo al prossimo round", e);
  }
}
