/* Taverna: comandi sul turno, come in AI Dungeon. Continua, Riprova e le versioni chiedono al master;
   Annulla, Torna qui e Modifica no (nessuna chiamata all'AI). */
import { gioca, ErroreTaverna } from "./taverna.js";
import { prosegui, riprova, scegliVersione } from "../taverna/motore.js";
import * as db from "./db.js";
import { annulla, tornaA, fileDi } from "../taverna/turni.js";

// Errori che dipendono da cosa ha fatto il giocatore: si mostrano così come sono.
const DEL_GIOCATORE = /^(Prima lancia|Lancia prima|Hai già lanciato|Non c'è una risposta|La partita non|Niente da|Da qui non|Versione non|Voce non|Scrivi)/;

const comando = (id, passo) => gioca(id, async (p, regole) => {
  try {
    await passo(p, regole);
  } catch (e) {
    throw DEL_GIOCATORE.test(e.message ?? "") ? new ErroreTaverna(e.message) : e;
  }
});

/** Toglie dal dispositivo le immagini pro che la storia non usa più (Annulla e Torna qui non si possono rifare). */
async function senzaFileOrfani(p, passo) {
  const prima = fileDi(p);
  passo();
  const dopo = fileDi(p);
  for (const k of prima) if (!dopo.has(k)) await db.cancellaGrezzo("file", k).catch((e) => console.warn("Taverna: file non tolto", k, e));
}

/** Modifica a mano del testo di una voce: racconto del master o azione di un giocatore. */
function modifica(p, indice, d) {
  const v = p.storia[indice];
  const nuovo = typeof d?.testo === "string" ? d.testo.trim().slice(0, v?.tipo === "master" ? 6000 : 1500) : "";
  if (!v || !["master", "azioni"].includes(v.tipo)) throw new Error("Voce non modificabile");
  if (!nuovo) throw new Error("Scrivi il testo");
  const u = p.ultimoMaster;
  if (v.tipo === "master") {
    v.testo = nuovo;
    // Se è la risposta che Riprova conosce, la versione scelta diventa quella corretta a mano.
    const ultimo = p.storia.reduce((k, x, i) => (x.tipo === "master" ? i : k), -1);
    if (indice === ultimo && u?.versioni?.[u.scelta]) u.versioni[u.scelta] = { ...u.versioni[u.scelta], narrazione: nuovo };
  } else {
    const nome = typeof d.giocatore === "string" && Object.hasOwn(v.azioni, d.giocatore) ? d.giocatore : Object.keys(v.azioni)[0];
    v.azioni[nome] = nuovo;
    // Azione del turno in corso: Riprova e i dadi in attesa devono usare il testo nuovo.
    if (v.round === p.round) {
      if (u?.dati?.azioni && Object.hasOwn(u.dati.azioni, nome)) u.dati.azioni[nome] = nuovo;
      if (p.azioniInAttesa && Object.hasOwn(p.azioniInAttesa, nome)) p.azioniInAttesa[nome] = nuovo;
    }
  }
  v.modificata = true;
}

export const ROTTE = [
  ["POST", /^\/api\/taverna\/(\d+)\/continua$/, ([id]) => comando(+id, (p, regole) => prosegui(p, regole))],
  ["POST", /^\/api\/taverna\/(\d+)\/riprova$/, ([id]) => comando(+id, (p, regole) => riprova(p, regole))],
  ["POST", /^\/api\/taverna\/(\d+)\/versione$/, ([id], b) => comando(+id, (p, regole) => scegliVersione(p, regole, Number(b?.indice)))],
  ["POST", /^\/api\/taverna\/(\d+)\/annulla$/, ([id]) => comando(+id, (p) => senzaFileOrfani(p, () => annulla(p)))],
  ["POST", /^\/api\/taverna\/(\d+)\/torna$/, ([id], b) => comando(+id, (p) => senzaFileOrfani(p, () => tornaA(p, Number(b?.indice))))],
  ["PUT", /^\/api\/taverna\/(\d+)\/storia\/(\d+)$/, ([id, n], b) => comando(+id, (p) => modifica(p, +n, b))],
];
