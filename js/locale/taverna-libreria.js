/* Taverna: personaggi salvati (si riusano in altri mondi) e mondi creati dal giocatore.
   Stanno nella tabella "elementi" (raccolte "taverna_pg" e "taverna_mondo"), quindi entrano nel backup. */
import * as db from "./db.js";
import { carica as caricaRegole } from "../taverna/regole.js";
import { generaClasse } from "../taverna/classi.js";

const RACCOLTE = { personaggi: "taverna_pg", mondi: "taverna_mondo" };
const testo = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const PULISCI = {
  personaggi: (d) => ({
    nome: testo(d.nome, 40), genere: ["uomo", "donna", "altro"].includes(d.genere) ? d.genere : "",
    aspetto: testo(d.aspetto, 400), storia: testo(d.storia, 1500), ritratto: testo(d.ritratto, 1400),
    classe: d.classe && typeof d.classe === "object" ? { nome: testo(d.classe.nome, 60), descrizione: testo(d.classe.descrizione, 400) } : null,
    compagno: ["persona", "animale"].includes(d.compagno?.tipo) && testo(d.compagno.nome, 40)
      ? { tipo: d.compagno.tipo, nome: testo(d.compagno.nome, 40), descrizione: testo(d.compagno.descrizione, 300) } : null,
  }),
  mondi: (d) => ({
    nome: testo(d.nome, 80), descrizione: testo(d.descrizione, 1500), sistema: /^[a-z0-9_-]{2,40}$/.test(d.sistema ?? "") ? d.sistema : "generico",
    tema: testo(d.tema, 300), stile: testo(d.stile, 120), immagine: testo(d.immagine, 300), partenza: testo(d.partenza, 600),
  }),
};

function tipo(nome) {
  if (!RACCOLTE[nome]) throw new Error(`Raccolta sconosciuta: ${nome}`);
  return RACCOLTE[nome];
}

export async function elenco(nome) {
  return (await db.perIndice("elementi", "raccolta", tipo(nome))).sort((a, b) => b.mod - a.mod);
}

/** Salva o aggiorna (stesso nome = stesso elemento). */
export async function salva(nome, dati) {
  const pulito = PULISCI[nome](dati ?? {});
  if (!pulito.nome) throw new Error("Serve un nome");
  const esistente = (await elenco(nome)).find((e) => e.nome.toLowerCase() === pulito.nome.toLowerCase());
  const id = await db.scrivi("elementi", { ...(esistente ?? {}), ...pulito, raccolta: tipo(nome) });
  return db.leggi("elementi", id);
}

export async function elimina(nome, id) {
  const e = await db.leggi("elementi", id);
  if (!e || e.raccolta !== tipo(nome)) throw new Error("Elemento non trovato");
  await db.cancella("elementi", id);
  return null;
}

export const ROTTE = [
  ["GET", /^\/api\/taverna-(personaggi|mondi)$/, ([n]) => elenco(n)],
  ["POST", /^\/api\/taverna-(personaggi|mondi)$/, ([n], b) => salva(n, b)],
  ["DELETE", /^\/api\/taverna-(personaggi|mondi)\/(\d+)$/, ([n, id]) => elimina(n, +id)],
  ["POST", /^\/api\/taverna-classe$/, async (_, b) => {
    try {
      return await generaClasse(await caricaRegole(String(b?.sistema ?? "generico")), b ?? {});
    } catch (e) {
      throw new Error(`Il master non ha creato la classe: ${e.message}`);
    }
  }],
];
