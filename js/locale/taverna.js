/* Taverna: partite con il master AI, salvate nella tabella "elementi" (raccolta "taverna").
   Una partita è indipendente dalle campagne: ha il suo sistema, i suoi PG e la sua memoria. */
import * as db from "./db.js";
import { carica as caricaRegole, schedaVuota } from "../taverna/regole.js";
import { inizia, round, riprendi, lancia, continua } from "../taverna/motore.js";
import { livelloDi } from "../taverna/livelli.js";
import { fileDi } from "../taverna/turni.js";

export class ErroreTaverna extends Error {}

const RACCOLTA = "taverna";
const MODALITA = ["semplificate", "complete"];
const CONTENUTI = ["bambini", "ragazzi", "adulti", "standard", "maturo"]; // standard e maturo: partite create prima dei livelli
const MAX_GIOCATORI = 6;
const testo = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Livello (Bambini, Ragazzi, Adulti, più "Esplicito 18+" solo con tutti i giocatori maggiorenni), limiti (da non toccare mai) e veli (da sfumare). */
function pulisciContenuti(d, vecchi = {}) {
  const contenuti = d?.contenuti ?? vecchi.contenuti ?? "ragazzi";
  if (!CONTENUTI.includes(contenuti)) throw new ErroreTaverna("Livello dei contenuti non valido");
  const prima = livelloDi(vecchi);
  const esplicito = contenuti === "adulti" && (d?.esplicito ?? (vecchi.contenuti === contenuti && prima.esplicito)) === true;
  // La conferma vale solo per gli Adulti: passando a Bambini o Ragazzi si perde e va ridata.
  const maggiorenni = contenuti === "adulti" && (d?.maggiorenni === true || (d?.maggiorenni === undefined && (vecchi.maggiorenni === true || prima.esplicito)));
  if (esplicito && !maggiorenni) throw new ErroreTaverna("Per i contenuti espliciti conferma che tutti i giocatori sono maggiorenni");
  return { contenuti, esplicito, maggiorenni, limiti: testo(d?.limiti ?? vecchi.limiti ?? "", 500), veli: testo(d?.veli ?? vecchi.veli ?? "", 500) };
}

export async function leggiPartita(id) {
  const p = await db.leggi("elementi", id);
  if (!p || p.raccolta !== RACCOLTA) throw new ErroreTaverna("Partita non trovata");
  return p;
}

function pulisciGiocatori(elenco, regole) {
  if (!Array.isArray(elenco) || !elenco.length) throw new ErroreTaverna("Serve almeno un personaggio");
  if (elenco.length > MAX_GIOCATORI) throw new ErroreTaverna(`Al massimo ${MAX_GIOCATORI} personaggi`);
  const nomi = new Set();
  return elenco.map((g) => {
    const scheda = schedaVuota(regole, {
      nome: testo(g?.nome, 40), concetto: testo(g?.concetto, 200), aspetto: testo(g?.aspetto, 400), storia: testo(g?.storia, 1500),
      genere: ["uomo", "donna", "altro"].includes(g?.genere) ? g.genere : "", ritratto: testo(g?.ritratto, 1400),
      classe: g?.classe && typeof g.classe === "object" ? { nome: testo(g.classe.nome, 60), descrizione: testo(g.classe.descrizione, 400) } : null,
    });
    if (!scheda.nome) throw new ErroreTaverna("Ogni personaggio ha bisogno di un nome");
    if (nomi.has(scheda.nome.toLowerCase())) throw new ErroreTaverna(`Due personaggi si chiamano ${scheda.nome}`);
    nomi.add(scheda.nome.toLowerCase());
    for (const a of regole.attributi) {
      const v = Number(g?.attributi?.[a.id]);
      if (g?.attributi?.[a.id] === undefined || g.attributi[a.id] === "") continue;
      if (!Number.isInteger(v) || v < -5 || v > 100) throw new ErroreTaverna(`Valore non valido per ${a.id}`);
      scheda.attributi[a.id] = v;
    }
    return scheda;
  });
}

export async function crea(d) {
  const nome = testo(d?.nome, 80);
  if (!nome) throw new ErroreTaverna("Dai un nome alla partita");
  const sistema = testo(d?.sistema, 40) || "generico";
  if (!/^[a-z0-9_-]{2,40}$/.test(sistema)) throw new ErroreTaverna("Sistema di gioco non valido");
  const modalita = MODALITA.includes(d?.modalita) ? d.modalita : "semplificate";
  const regole = await caricaRegole(sistema);
  const partita = {
    raccolta: RACCOLTA, nome, sistema, sistemaNome: testo(d?.sistemaNome, 80) || sistema, modalita, ...pulisciContenuti(d),
    lingua: d?.lingua === "en" ? "en" : "it",
    mondo: { tema: testo(d?.tema, 300), nome: testo(d?.mondoNome, 80), descrizione: testo(d?.mondo, 1500), id: testo(d?.mondoId, 40),
      partenza: testo(d?.partenza, 600), stile: testo(d?.stile, 120), immagine: testo(d?.immagine, 300) },
    compagno: ["persona", "animale"].includes(d?.compagno?.tipo) && testo(d.compagno.nome, 40)
      ? { tipo: d.compagno.tipo, nome: testo(d.compagno.nome, 40), descrizione: testo(d.compagno.descrizione, 300) } : null,
    giocatori: pulisciGiocatori(d?.giocatori, regole),
    risorseMaster: Object.fromEntries(regole.risorseMaster.map((r) => [r.id, r.iniziale])),
    storia: [], memoria: [], riassunto: "", round: 0, combattimento: false, nemici: [], suggerimenti: [],
    iniziata: false, creata_il: db.adesso(), aggiornata_il: db.adesso(),
  };
  return leggiPartita(await db.scrivi("elementi", partita));
}

export async function elenco() {
  return (await db.perIndice("elementi", "raccolta", RACCOLTA))
    .map(({ id, nome, sistema, sistemaNome, modalita, contenuti, giocatori, round: r, aggiornata_il, mondo }) =>
      ({ id, nome, sistema, sistemaNome, modalita, contenuti: contenuti ?? "standard", giocatori: giocatori.map((g) => g.nome), round: r, aggiornata_il,
        mondo: mondo.nome, immagine: mondo.immagine ?? "", ritratto: giocatori[0]?.ritratto ?? "" }))
    .sort((a, b) => String(b.aggiornata_il).localeCompare(String(a.aggiornata_il)));
}

/** Modifiche a mano: nome della partita e campi descrittivi o numerici delle schede. */
export async function aggiorna(id, d) {
  const p = await leggiPartita(id);
  const regole = await caricaRegole(p.sistema);
  if (d?.nome !== undefined) p.nome = testo(d.nome, 80) || p.nome;
  if (d?.modalita !== undefined && MODALITA.includes(d.modalita)) p.modalita = d.modalita;
  if (["contenuti", "esplicito", "maggiorenni", "limiti", "veli"].some((k) => d?.[k] !== undefined)) Object.assign(p, pulisciContenuti(d, p));
  if (d?.giocatore !== undefined) {
    const g = p.giocatori[Number(d.giocatore)];
    if (!g) throw new ErroreTaverna("Personaggio non trovato");
    for (const k of ["concetto", "aspetto", "storia"]) if (typeof d[k] === "string") g[k] = testo(d[k], k === "storia" ? 1500 : 400);
    if (typeof d.ritratto === "string") g.ritratto = testo(d.ritratto, 1400) || g.ritratto;
    if (typeof d.ritrattoGrezzo === "string") g.ritrattoGrezzo = testo(d.ritrattoGrezzo, 1200);
    if (typeof d.ritrattoInquadratura === "string") g.ritrattoInquadratura = testo(d.ritrattoInquadratura, 20);
    for (const r of regole.risorse) {
      if (d.risorse?.[r.id] === undefined) continue;
      const v = Number(d.risorse[r.id]);
      if (!Number.isInteger(v) || v < 0 || v > r.max) throw new ErroreTaverna(`Valore non valido per ${r.id} (0-${r.max})`);
      g.risorse[r.id] = v;
    }
  }
  p.aggiornata_il = db.adesso();
  await db.scrivi("elementi", p);
  return leggiPartita(id);
}

const inCorso = new Set();

/** Un passo di gioco su una copia: la partita si salva solo se il passo riesce tutto. */
export async function gioca(id, passo) {
  if (inCorso.has(id)) throw new ErroreTaverna("Il master sta già rispondendo");
  inCorso.add(id);
  let p = null;
  try {
    p = structuredClone(await leggiPartita(id));
    await passo(p, await caricaRegole(p.sistema));
    p.aggiornata_il = db.adesso();
    await db.scrivi("elementi", p);
    return leggiPartita(id);
  } catch (e) {
    // Tiri già fatti ma racconto mancato: si salvano, così riprovando non si ritira.
    if (e.salvaComunque && p) await db.scrivi("elementi", { ...p, aggiornata_il: db.adesso() });
    throw e instanceof ErroreTaverna ? e : new ErroreTaverna(`Il master non ha risposto: ${e.message}`);
  } finally {
    inCorso.delete(id);
  }
}

export const ROTTE = [
  ["GET", /^\/api\/taverna$/, () => elenco()],
  ["POST", /^\/api\/taverna$/, (_, b) => crea(b)],
  ["GET", /^\/api\/taverna\/(\d+)$/, ([id]) => leggiPartita(+id)],
  ["PUT", /^\/api\/taverna\/(\d+)$/, ([id], b) => aggiorna(+id, b)],
  ["DELETE", /^\/api\/taverna\/(\d+)$/, async ([id]) => {
    const p = await leggiPartita(+id);
    await db.cancella("elementi", +id);
    for (const k of fileDi(p)) await db.cancellaGrezzo("file", k).catch((e) => console.warn("Taverna: file non tolto", k, e));
    return null;
  }],
  ["POST", /^\/api\/taverna\/(\d+)\/inizio$/, ([id]) => gioca(+id, async (p, regole) => {
    if (p.iniziata) throw new ErroreTaverna("La partita è già cominciata");
    await inizia(p, regole);
  })],
  ["POST", /^\/api\/taverna\/(\d+)\/round$/, ([id], b) => gioca(+id, async (p, regole) => {
    if (!p.iniziata) throw new ErroreTaverna("Prima fai cominciare la partita");
    try {
      if (p.inSospeso) await riprendi(p, regole);
      else if (p.tiriInAttesa?.length) await continua(p, regole);
      else await round(p, regole, b?.azioni, undefined, b?.modi);
    } catch (e) {
      if (/^(Scrivi almeno|Prima lancia|Lancia prima)/.test(e.message)) throw new ErroreTaverna(e.message);
      throw e;
    }
  })],
  // Il giocatore lancia i dadi (trascinando il dado): nessuna chiamata all'AI, il risultato si salva subito.
  ["POST", /^\/api\/taverna\/(\d+)\/tira$/, ([id], b) => gioca(+id, async (p, regole) => {
    try {
      lancia(p, regole, b ?? {});
    } catch (e) {
      throw new ErroreTaverna(e.message);
    }
  })],
];
