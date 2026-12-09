/* Database del dispositivo (IndexedDB): tutti i dati restano dentro l'app. */
const NOME = "gdr-organizer";
const VERSIONE = 3;
export const TABELLE = ["impostazioni", "brani", "playlist", "registrazioni", "trascrizioni", "note", "fatti", "file", "elementi", "cancellati"];
/** Tabelle sincronizzate tra PC e satelliti: ogni riga ha un "uid" uguale su tutti i dispositivi e "mod" (ultima modifica, ms). */
export const SINCRONIZZATE = ["elementi", "registrazioni", "fatti", "note"];

let aperto = null;

export function apri() {
  aperto ??= new Promise((ok, ko) => {
    const req = indexedDB.open(NOME, VERSIONE);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const t of TABELLE) {
        if (db.objectStoreNames.contains(t)) continue;
        // "impostazioni", "trascrizioni", "note" e "file" usano una chiave scelta da noi.
        const auto = ["brani", "playlist", "registrazioni", "fatti", "elementi"].includes(t);
        // "cancellati": righe eliminate, per dirlo agli altri dispositivi ({ uid, tabella, mod }).
        const opzioni = auto ? { keyPath: "id", autoIncrement: true } : t === "cancellati" ? { keyPath: "uid" } : undefined;
        const store = db.createObjectStore(t, opzioni);
        if (t === "fatti") store.createIndex("registrazione", "recording_id");
        // "elementi": voci di campagna, cronologia, scene e regole della casa (campo "raccolta").
        if (t === "elementi") store.createIndex("raccolta", "raccolta");
      }
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => ko(req.error);
  });
  return aperto;
}

const esito = (req) => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });

async function store(tabella, modo = "readonly") {
  return (await apri()).transaction(tabella, modo).objectStore(tabella);
}

export const leggi = async (t, chiave) => esito((await store(t)).get(chiave));
export const tutti = async (t) => esito((await store(t)).getAll());
export const perIndice = async (t, indice, valore) => esito((await store(t)).index(indice).getAll(valore));
const timbrabile = (t, v) => SINCRONIZZATE.includes(t) && v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Blob);

/** Inserisce o aggiorna. Con chiave esplicita per le tabelle senza id automatico. Restituisce la chiave.
    Nelle tabelle sincronizzate aggiunge uid (se manca) e l'ora della modifica. */
export async function scrivi(t, valore, chiave) {
  if (!timbrabile(t, valore)) return scriviGrezzo(t, valore, chiave);
  let uid = valore.uid;
  // Chi aggiorna una riga spesso la riscrive da zero (senza uid): si tiene quello che aveva.
  const k = chiave ?? valore.id;
  if (!uid && k != null) uid = (await leggi(t, k))?.uid;
  return scriviGrezzo(t, { ...valore, uid: uid ?? crypto.randomUUID(), mod: Date.now() }, chiave);
}

/** Scrive senza toccare uid e mod (dati arrivati da un altro dispositivo). */
export const scriviGrezzo = async (t, valore, chiave) => esito((await store(t, "readwrite")).put(valore, chiave));

export async function cancella(t, chiave) {
  if (SINCRONIZZATE.includes(t) && t !== "note") {
    const vecchio = await leggi(t, chiave);
    if (vecchio?.uid) await scriviGrezzo("cancellati", { uid: vecchio.uid, tabella: t, mod: Date.now() });
  }
  return esito((await store(t, "readwrite")).delete(chiave));
}

/** Elimina senza lasciare traccia per gli altri dispositivi. */
export const cancellaGrezzo = async (t, chiave) => esito((await store(t, "readwrite")).delete(chiave));

/** Data e ora locali come "2026-11-13 21:07:00". */
export function adesso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Svuota tutto (usato dai test). */
export async function azzera() {
  const db = await apri();
  const tx = db.transaction(TABELLE, "readwrite");
  TABELLE.forEach((t) => tx.objectStore(t).clear());
  return new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = () => ko(tx.error); });
}
