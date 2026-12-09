/* Taverna: un passo di gioco. I giocatori agiscono → il master AI chiede i tiri → l'app tira → il master racconta l'esito.
   Usa lo stesso servizio AI delle note (Impostazioni › Note AI, o il Cervello sul PC). */
import { chat } from "../locale/note-ai.js";
import { promptGioco, promptRiassunto, storiaRecente } from "./prompt.js";
import { leggiRisposta, applicaRisposta, applicaEffettiTiri, avanzaScadenze, trovaPG } from "./stato.js";
import { tira } from "./dadi.js";

const DA_RIASSUMERE = 30; // voci di storia non riassunte oltre le quali si comprime
const DA_TENERE = 12;

/** Chiede al master; se il JSON è rotto riprova una volta, poi tiene almeno il testo come racconto. */
export async function chiediMaster(prompt, chiama = chat) {
  const prima = await chiama(prompt);
  try {
    return leggiRisposta(prima);
  } catch (e) {
    console.warn("Taverna: risposta non valida, riprovo", e.message);
  }
  const seconda = await chiama(`${prompt}\n\nIMPORTANTE: la risposta precedente non era JSON valido. Rispondi SOLO con l'oggetto JSON.`);
  try {
    return leggiRisposta(seconda);
  } catch {
    let narrazione = String(seconda ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    // JSON troncato: si recupera almeno il racconto, mai il JSON grezzo.
    if (/^\s*(```|\{)|"narrazione"/.test(narrazione)) {
      const m = narrazione.match(/"narrazione"\s*:\s*"((?:[^"\\]|\\.)*)/);
      try {
        narrazione = m ? JSON.parse(`"${m[1].replace(/\\$/, "")}"`) : "";
      } catch {
        narrazione = "";
      }
    }
    narrazione = narrazione.slice(0, 6000);
    if (!narrazione) throw new Error("il master non ha risposto");
    return { narrazione, tiri: [], cambi: [], nemici: null, memoria: [], combattimento: null, suggerimenti: [], mondo: null, scena: null, entita: [] };
  }
}

const voce = (tipo, dati) => ({ tipo, round: dati.round, ...dati });

/** Scena d'apertura: crea il mondo (se serve), il gancio e la prima missione. */
export async function inizia(p, regole, chiama = chat) {
  const r = await chiediMaster(promptGioco(p, regole, p.sistemaNome, "inizio"), chiama);
  const fatti = applicaRisposta(p, regole, { ...r, cambi: [] });
  p.storia.push(voce("master", { round: 0, testo: r.narrazione || "…", cambi: fatti, scena: r.scena }));
  p.iniziata = true;
}

/** Un round. azioni: { "nome PG": "cosa fa" }.
    Se prima del round il giocatore ha già tirato per un'azione proposta (p.tiriPronti), si va dritti al racconto dell'esito.
    Altrimenti il master legge le azioni: se chiede tiri, il round si ferma in p.tiriInAttesa finché il giocatore non lancia i dadi. */
export async function round(p, regole, azioni, chiama = chat) {
  if (p.tiriInAttesa?.length) throw new Error("Prima lancia i dadi che il master ha chiesto");
  const pulite = {};
  for (const g of p.giocatori) {
    const a = azioni && Object.hasOwn(azioni, g.nome) && typeof azioni[g.nome] === "string" ? azioni[g.nome].trim().slice(0, 1500) : "";
    if (a) pulite[g.nome] = a;
  }
  if (!Object.keys(pulite).length) throw new Error("Scrivi almeno un'azione");
  p.round += 1;
  avanzaScadenze(p);
  p.storia.push(voce("azioni", { round: p.round, azioni: pulite }));

  // Un tiro preparato vale solo per l'azione per cui è stato lanciato (stesso testo): uno rimasto da prima si scarta.
  const pronti = (p.tiriPronti ?? []).filter((t) => pulite[t.giocatore] && t.motivo === pulite[t.giocatore].slice(0, 200));
  delete p.tiriPronti;
  if (pronti.length) {
    registraTiri(p, regole, pronti);
    await risolvi(p, regole, pronti, chiama, pulite);
    return compatta(p, chiama);
  }

  const r = await chiediMaster(promptGioco(p, regole, p.sistemaNome, "azioni", { azioni: pulite }), chiama);
  const visti = new Set();
  const richieste = r.tiri.filter((t) => {
    const pg = trovaPG(p, t.giocatore);
    if (!pg || visti.has(pg.nome)) return false;
    visti.add(pg.nome);
    t.giocatore = pg.nome;
    return true;
  });
  if (!richieste.length) {
    const fatti = applicaRisposta(p, regole, r);
    p.storia.push(voce("master", { round: p.round, testo: r.narrazione || "…", cambi: fatti, scena: r.scena }));
    return compatta(p, chiama);
  }
  // Solo la preparazione: l'esito arriva dopo che il giocatore ha lanciato i dadi.
  applicaRisposta(p, regole, { ...r, cambi: [], suggerimenti: [] });
  if (r.narrazione) p.storia.push(voce("master", { round: p.round, testo: r.narrazione, cambi: [], scena: r.scena }));
  p.tiriInAttesa = richieste.map((t) => ({ giocatore: t.giocatore, attributo: String(t.attributo ?? ""), difficolta: t.difficolta,
    vantaggio: Math.sign(Number(t.vantaggio) || 0), motivo: String(t.motivo ?? "").slice(0, 200), abilita: String(t.abilita ?? "").slice(0, 40) }));
  p.azioniInAttesa = pulite;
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
  const azioni = p.azioniInAttesa;
  delete p.tiriInAttesa;
  delete p.azioniInAttesa;
  registraTiri(p, regole, tiri);
  await risolvi(p, regole, tiri, chiama, azioni);
  await compatta(p, chiama);
}

function registraTiri(p, regole, tiri) {
  const effetti = applicaEffettiTiri(p, regole, tiri);
  p.storia.push(voce("tiri", { round: p.round, tiri, cambi: effetti }));
}

/** Racconto dell'esito dei tiri. Se l'AI non risponde, i tiri restano salvati (inSospeso):
    riprovando non si ritira, si chiede solo di nuovo il racconto. */
async function risolvi(p, regole, tiri, chiama, azioni) {
  let esito;
  try {
    esito = await chiediMaster(promptGioco(p, regole, p.sistemaNome, "risoluzione", { tiri, azioni }), chiama);
  } catch (e) {
    p.inSospeso = true;
    e.salvaComunque = true;
    throw e;
  }
  delete p.inSospeso;
  const fatti = applicaRisposta(p, regole, { ...esito, tiri: [] });
  p.storia.push(voce("master", { round: p.round, testo: esito.narrazione || "…", cambi: fatti, scena: esito.scena }));
}

/** Riprende un round rimasto a metà dopo i tiri. */
export async function riprendi(p, regole, chiama = chat) {
  const ultimi = [...p.storia].reverse().find((v) => v.tipo === "tiri");
  if (!p.inSospeso || !ultimi) throw new Error("Niente da riprendere");
  await risolvi(p, regole, ultimi.tiri, chiama);
  await compatta(p, chiama);
}

/** Riassunto progressivo: se fallisce si riprova al round dopo, il gioco non si ferma. */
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
