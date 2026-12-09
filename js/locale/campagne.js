/* Campagne: ognuna ha il suo sistema di gioco, i suoi libri e i suoi dati (voci, cronologia, scene, regole, scontro).
   Le campagne stanno nella tabella "elementi" con raccolta "campagne"; la campagna attiva è un'impostazione. */
import * as db from "./db.js";

export class ErroreCampagna extends Error {}

const RACCOLTA = "campagne";
/** Raccolte i cui elementi appartengono a una campagna (campo "campagna"). */
export const RACCOLTE_DI_CAMPAGNA = ["voci", "cronologia", "scene", "regole"];
const CHIAVE_ATTIVA = "campagna_attiva";
const SISTEMA_PREDEFINITO = "generico";
const ID_SISTEMA = /^[a-z0-9_-]{2,40}$/;
const ID_LIBRO = /^[a-z0-9_-]{2,80}$/;

const testo = (v) => (typeof v === "string" ? v.trim() : "");

function pulisci(d) {
  const nome = testo(d.nome);
  if (!nome) throw new ErroreCampagna("Il nome della campagna è obbligatorio");
  const sistema = testo(d.sistema) || SISTEMA_PREDEFINITO;
  if (!ID_SISTEMA.test(sistema)) throw new ErroreCampagna("Sistema di gioco non valido");
  const libri = Array.isArray(d.libri) ? [...new Set(d.libri.filter((l) => typeof l === "string" && ID_LIBRO.test(l)))] : [];
  const vocabolario = testo(d.vocabolario);
  if (vocabolario.length > 5000) throw new ErroreCampagna("Vocabolario troppo lungo (massimo 5000 caratteri)");
  return { nome, sistema, libri, descrizione: testo(d.descrizione), vocabolario };
}

const chiaveScontro = (id) => `scontro_${id}`;

export async function elenco() {
  await assicura();
  return (await db.perIndice("elementi", "raccolta", RACCOLTA)).sort((a, b) => a.nome.localeCompare(b.nome));
}

async function leggiCampagna(id) {
  const c = await db.leggi("elementi", id);
  if (!c || c.raccolta !== RACCOLTA) throw new ErroreCampagna("Campagna non trovata");
  return c;
}

export async function crea(dati) {
  const id = await db.scrivi("elementi", { ...pulisci(dati ?? {}), raccolta: RACCOLTA });
  return leggiCampagna(id);
}

export async function aggiorna(id, dati) {
  const vecchia = await leggiCampagna(id);
  await db.scrivi("elementi", { ...pulisci({ ...vecchia, ...dati }), raccolta: RACCOLTA, id });
  return leggiCampagna(id);
}

/** Elimina la campagna con tutti i suoi dati. L'ultima campagna non si può eliminare. */
export async function elimina(id) {
  await leggiCampagna(id);
  const tutte = await db.perIndice("elementi", "raccolta", RACCOLTA);
  if (tutte.length <= 1) throw new ErroreCampagna("Serve almeno una campagna: creane un'altra prima di eliminare questa");
  // Prima si cambia la campagna attiva, così chi legge nel frattempo non trova una campagna già cancellata.
  if ((await db.leggi("impostazioni", CHIAVE_ATTIVA)) === id) {
    await db.scrivi("impostazioni", tutte.find((c) => c.id !== id).id, CHIAVE_ATTIVA);
  }
  for (const nome of RACCOLTE_DI_CAMPAGNA) {
    for (const e of await db.perIndice("elementi", "raccolta", nome)) if (e.campagna === id) await db.cancella("elementi", e.id);
  }
  await db.cancella("impostazioni", chiaveScontro(id));
  await db.cancella("elementi", id);
  return null;
}

/** Garantisce che esista almeno una campagna e che quella attiva sia valida.
    Al primo avvio dopo l'aggiornamento sposta nella prima campagna i dati che esistevano già. */
let inCorso = null;
function assicura() {
  inCorso ??= (async () => {
    let tutte = await db.perIndice("elementi", "raccolta", RACCOLTA);
    if (!tutte.length) {
      const sistema = (await db.leggi("impostazioni", "sistema")) ?? SISTEMA_PREDEFINITO;
      const prima = await crea({ nome: "La mia campagna", sistema });
      for (const nome of RACCOLTE_DI_CAMPAGNA) {
        for (const e of await db.perIndice("elementi", "raccolta", nome)) {
          if (e.campagna == null) await db.scrivi("elementi", { ...e, campagna: prima.id });
        }
      }
      const scontro = await db.leggi("impostazioni", "scontro");
      if (scontro) await db.scrivi("impostazioni", scontro, chiaveScontro(prima.id));
      tutte = [prima];
    }
    const attiva = await db.leggi("impostazioni", CHIAVE_ATTIVA);
    if (!tutte.some((c) => c.id === attiva)) await db.scrivi("impostazioni", tutte[0].id, CHIAVE_ATTIVA);
  })().finally(() => { inCorso = null; });
  return inCorso;
}

export async function idAttiva() {
  await assicura();
  return db.leggi("impostazioni", CHIAVE_ATTIVA);
}

export async function attiva() {
  try {
    return await leggiCampagna(await idAttiva());
  } catch (e) {
    // La campagna attiva può essere stata eliminata mentre la si leggeva: si rilegge quella nuova.
    if (!(e instanceof ErroreCampagna)) throw e;
    return leggiCampagna(await idAttiva());
  }
}

export async function scegli(id) {
  await leggiCampagna(id);
  await db.scrivi("impostazioni", id, CHIAVE_ATTIVA);
  return leggiCampagna(id);
}

/** Rotte per il "server" interno. */
export const ROTTE = [
  ["GET", /^\/api\/campagne$/, () => elenco()],
  ["POST", /^\/api\/campagne$/, (_, b) => crea(b)],
  ["GET", /^\/api\/campagne\/attiva$/, () => attiva()],
  ["PUT", /^\/api\/campagne\/attiva$/, (_, b) => scegli(Number(b?.id))],
  ["PUT", /^\/api\/campagne\/(\d+)$/, ([id], b) => aggiorna(+id, b)],
  ["DELETE", /^\/api\/campagne\/(\d+)$/, ([id]) => elimina(+id)],
];
