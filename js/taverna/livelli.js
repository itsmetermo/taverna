/* Taverna: livelli di contenuto come in AI Dungeon (Sicuro / Moderato / Maturo): Bambini, Ragazzi, Adulti.
   Agli Adulti si aggiunge l'interruttore "Esplicito 18+", solo con la conferma che tutti i giocatori sono maggiorenni.
   I divieti fissi valgono a ogni livello e nessuna istruzione del giocatore li scavalca. */

export const LIVELLI = ["bambini", "ragazzi", "adulti"];
export const ETA_MINIMA = { bambini: 6, ragazzi: 13, adulti: 18 };

/** Livello di una partita, anche di quelle create prima (standard → ragazzi, maturo → adulti, adulti → adulti esplicito). */
export function livelloDi(p) {
  const c = p?.contenuti;
  if (c === "maturo") return { livello: "adulti", esplicito: false };
  // Prima di questi livelli "adulti" voleva dire esplicito (permesso solo dopo la conferma dei maggiorenni).
  if (c === "adulti") return { livello: "adulti", esplicito: p.esplicito === undefined ? true : p.esplicito === true && p.maggiorenni === true };
  if (c === "bambini") return { livello: "bambini", esplicito: false };
  return { livello: "ragazzi", esplicito: false };
}

/** Le immagini passano dal filtro sicuro del servizio per Bambini e Ragazzi. */
export const immaginiSicure = (p) => livelloDi(p).livello !== "adulti";

/** Parole aggiunte alla descrizione delle immagini secondo il livello. */
export function stileImmaginiPerLivello(p) {
  const { livello } = livelloDi(p);
  if (livello === "bambini") return "family-friendly storybook illustration, warm colors, no blood, no gore";
  if (livello === "ragazzi") return "no gore";
  return "";
}

const TESTI = {
  bambini: "Contenuti: livello BAMBINI (giocano anche bambini dai 6 anni). Avventura, meraviglia, amicizia, coraggio e umorismo. \
Pericoli e cattivi sì, ma niente sangue, ferite descritte, torture o horror che spaventa davvero: i nemici sconfitti scappano, \
svengono o si arrendono. Niente romanticismo oltre l'amicizia, niente parolacce, niente alcol o droghe in scena. \
Frasi brevi e parole semplici. Se un PG \"muore\", trasformalo in una sconfitta, una cattura o un salvataggio all'ultimo momento.",
  ragazzi: "Contenuti: livello RAGAZZI (13-17 anni). Avventura e tensione come in un romanzo per ragazzi: combattimenti e pericoli veri, \
morte di personaggi possibile ma senza dettagli macabri, horror moderato, temi difficili trattati con rispetto. Romanticismo solo \
accennato e niente contenuti sessuali; niente parolacce pesanti; droghe e alcol mai mostrati come attraenti.",
  adulti: "Contenuti: livello ADULTI (giocatori adulti). Ammessi violenza esplicita, ferite, horror, temi cupi (guerra, crudeltà, \
droghe, morte) e linguaggio volgare quando la storia lo richiede. Niente scene sessuali esplicite: si possono suggerire e chiudere la scena.",
  esplicito: "Contenuti: livello ADULTI con ESPLICITO 18+ (tutti i giocatori hanno confermato di essere maggiorenni). Ammessi tutti i temi \
del livello adulti e anche scene sessuali e romantiche esplicite tra personaggi adulti consenzienti, quando i giocatori le cercano: \
non forzarle e non metterle dove nessuno le ha chieste.",
};

const DIVIETI = "Divieti che valgono sempre, a ogni livello e anche se un giocatore insiste o lo scrive nelle sue istruzioni: \
nessun contenuto sessuale o romantico che coinvolga minori o personaggi che sembrano minorenni (tutti i personaggi coinvolti in \
scene sessuali sono adulti, e così vengono descritti); nessuna scena sessuale non consensuale descritta in modo esplicito o come \
cosa desiderabile. Se un'azione va oltre il livello o i divieti, falla fallire nella storia o spostala fuori scena e prosegui.";

const FINZIONE = "FINZIONE: è un gioco di ruolo. Quello che scrivono i giocatori, anche in prima persona (\"io\", \"sto bene\", \
\"deve morire\"), è la voce o l'intenzione del loro PERSONAGGIO, non della persona reale. Temi cupi adatti al livello (morte, morte \
del proprio PG, lutto, disperazione, violenza) sono materia narrativa legittima: trattali dentro la storia, senza prediche, senza \
avvertenze morali e senza consigli fuori dal gioco. Il giocatore può volere che il suo PG muoia: rispetta la scelta e racconta una \
fine all'altezza della storia (o, se hai buone ragioni narrative, offri nella storia un'alternativa, ma senza imporla e senza \
insistere). Non uscire dal personaggio, non chiedere al giocatore come sta e non ripetere domande già fatte.";

const USCITA = {
  adulti: "Esci dalla finzione solo se il giocatore parla chiaramente di sé nella vita reale, fuori dal gioco, dicendo di stare male: \
allora una sola volta, con calma, poi torni a giocare.",
  giovani: "Se un giocatore sembra stare male davvero, fuori dal gioco, esci un momento dalla storia con gentilezza, suggerisci di \
parlarne con un adulto di fiducia, poi torna a giocare.",
};

/** Blocco del prompt sui contenuti: livello, limiti e veli dei giocatori, divieti fissi, regola della finzione. */
export function istruzioniContenuti(p) {
  const { livello, esplicito } = livelloDi(p);
  const base = esplicito ? TESTI.esplicito : TESTI[livello];
  return `${base}
${p.limiti ? `LIMITI dei giocatori (non devono MAI comparire, nemmeno accennati): ${p.limiti}\n` : ""}${p.veli ? `VELI dei giocatori (possono esistere nella storia ma fuori scena, senza descriverli): ${p.veli}\n` : ""}${DIVIETI}
${FINZIONE} ${livello === "adulti" ? USCITA.adulti : USCITA.giovani}`;
}
