/* Taverna: immagini della campagna ("Vedi", come in AI Dungeon) e scheda "Prompt".
   Con una chiave pro le scene si fanno col servizio a pagamento del giocatore (col ritratto del PG come riferimento
   per tenere lo stesso volto); senza chiave, o se il servizio pro non riesce, col servizio gratuito.
   Con l'interruttore in ⚙ la chiave vale anche per copertine e ritratti (immagini.js). */
import * as db from "./db.js";
import { gioca, leggiPartita, ErroreTaverna } from "./taverna.js";
import { scriviPromptScena, personaggiInScena, componi, stileDi, FORMATI, INQUADRATURE } from "../taverna/prompt-immagine.js";
import { scriviRitratto } from "../taverna/ritratto.js";
import { seme, descrizioneRitratto, salvataPer } from "../taverna/immagini.js";
import { immaginiSicure } from "../taverna/livelli.js";
import * as pro from "../taverna/immagini-pro.js";

const MAX_VERSIONI = 6;
const testo = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Ritratto del primo PG in scena, come riferimento per il servizio pro: quello già sul dispositivo (il tavolo lo mostra
    sempre). Non si scarica di nuovo dal servizio gratuito: troverebbe il limite e il riferimento è facoltativo. */
async function riferimento(p, v) {
  const pg = personaggiInScena(p, `${v.descrizione}\n${v.prompt}`).map((x) => p.giocatori.find((g) => g.nome === x.nome)).find(Boolean);
  if (!pg) return null;
  try {
    return await salvataPer(pg.ritratto || descrizioneRitratto(pg, p.mondo.stile), { sicuro: immaginiSicure(p) });
  } catch (e) {
    console.warn("Taverna: ritratto di riferimento non letto", e);
    return null;
  }
}

/** Genera l'immagine di una voce: col pro salva il file sul dispositivo, altrimenti basta l'indirizzo gratuito. */
async function genera(p, v) {
  delete v.avviso;
  delete v.file;
  if (v.servizio !== "pro") return;
  const [larghezza, altezza] = FORMATI[v.formato] ?? FORMATI.orizzontale;
  try {
    const rif = await riferimento(p, v);
    const prompt = `${rif ? "Use the attached image only as the reference for the main character's face and look. " : ""}${componi(v)}`;
    const { blob, modello } = await pro.genera({ prompt, larghezza, altezza, seme: v.seme, sicuro: immaginiSicure(p), riferimento: rif });
    v.file = `tv-img-${crypto.randomUUID()}`;
    await db.scriviGrezzo("file", blob, v.file);
    v.modello = modello;
  } catch (e) {
    v.servizio = "base";
    v.avviso = `${e.message}. Uso il servizio gratuito.`;
  }
}

const voceImmagine = (p, n) => {
  const v = p.storia[n];
  if (v?.tipo !== "immagine") throw new ErroreTaverna("Immagine non trovata");
  return v;
};

/** "Vedi": il master scrive il prompt della scena (o di quello che il giocatore descrive) e nasce l'immagine. */
async function vedi(id, d) {
  const descrizione = testo(d?.testo, 600);
  const s = await pro.stato();
  return gioca(id, async (p) => {
    if (!p.iniziata) throw new ErroreTaverna("Prima fai cominciare la partita");
    const prompt = await scriviPromptScena(p, descrizione);
    const v = { tipo: "immagine", round: p.round, descrizione, prompt, inquadratura: "campo_lungo", formato: "orizzontale",
      ...stileDi(p), sicuro: immaginiSicure(p), seme: seme(prompt), servizio: s.attivo ? "pro" : "base", versioni: [] };
    await genera(p, v);
    p.storia.push(v);
  });
}

/** Rifà un'immagine con i campi cambiati nella scheda "Prompt"; quella di prima resta tra le versioni. */
async function rifai(id, n, d) {
  return gioca(id, async (p) => {
    const v = voceImmagine(p, n);
    const { versioni = [], ...prima } = v;
    v.versioni = [...versioni, prima].slice(-MAX_VERSIONI);
    if (typeof d?.descrizione === "string") v.descrizione = testo(d.descrizione, 600);
    if (typeof d?.prompt === "string" && testo(d.prompt, 1200)) v.prompt = testo(d.prompt, 1200);
    if (typeof d?.stile === "string") v.stile = testo(d.stile, 200);
    if (d?.inquadratura in INQUADRATURE) v.inquadratura = d.inquadratura;
    if (d?.formato in FORMATI) v.formato = d.formato;
    v.seme = Number.isInteger(d?.seme) && d.seme >= 0 ? d.seme % 1000000000 : Math.floor(Math.random() * 1000000);
    if (d?.servizio === "pro" || d?.servizio === "base") v.servizio = d.servizio;
    // Livello di adesso (potrebbe essere cambiato dalla prima immagine).
    v.livello = stileDi(p).livello;
    v.sicuro = immaginiSicure(p);
    await genera(p, v);
  });
}

/** Torna a una versione precedente dell'immagine (la corrente va tra le versioni). */
async function versione(id, n, d) {
  return gioca(id, async (p) => {
    const v = voceImmagine(p, n);
    const k = Number(d?.indice);
    if (!Number.isInteger(k) || !v.versioni?.[k]) throw new ErroreTaverna("Versione non trovata");
    const { versioni, ...corrente } = v;
    const scelta = versioni[k];
    const resto = versioni.filter((_, i) => i !== k);
    for (const c of Object.keys(corrente)) delete v[c];
    Object.assign(v, scelta, { versioni: [...resto, corrente].slice(-MAX_VERSIONI) });
  });
}

/** Il master scrive in inglese il prompt da una descrizione: per una scena o per il ritratto di un PG. */
async function scriviPrompt(id, d) {
  const p = await leggiPartita(id);
  const descrizione = testo(d?.descrizione, 600);
  if (d?.tipo === "ritratto") {
    const pg = p.giocatori[Number(d.giocatore)] ?? p.giocatori[0];
    return { prompt: await scriviRitratto({ ...pg, aspetto: descrizione || pg.aspetto }, p.mondo.stile) };
  }
  return { prompt: await scriviPromptScena(p, descrizione) };
}

export const ROTTE = [
  ["POST", /^\/api\/taverna\/(\d+)\/vedi$/, ([id], b) => vedi(+id, b)],
  ["PUT", /^\/api\/taverna\/(\d+)\/storia\/(\d+)\/immagine$/, ([id, n], b) => rifai(+id, +n, b)],
  ["POST", /^\/api\/taverna\/(\d+)\/storia\/(\d+)\/immagine\/versione$/, ([id, n], b) => versione(+id, +n, b)],
  ["POST", /^\/api\/taverna\/(\d+)\/immagine\/prompt$/, ([id], b) => scriviPrompt(+id, b)],
  ["GET", /^\/api\/taverna-pro$/, () => pro.stato()],
  ["PUT", /^\/api\/taverna-pro$/, async (_, b) => {
    const servizio = b?.chiave ? b.servizio || pro.riconosci(b.chiave) : b?.servizio;
    if (b?.chiave && !servizio) throw new ErroreTaverna("Non riconosco il servizio di questa chiave: scegli Google, OpenAI o Pollinations");
    await pro.imposta({ ...b, servizio });
    return pro.stato();
  }],
  ["GET", /^\/api\/taverna-pro\/modelli$/, () => pro.modelli()],
  ["POST", /^\/api\/taverna-pro\/prova$/, () => pro.prova()],
];
