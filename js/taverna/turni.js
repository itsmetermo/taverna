/* Taverna: Annulla, Torna qui e versioni del master, come in AI Dungeon.
   All'inizio di ogni turno si fotografa lo stato della partita (della storia basta la lunghezza): Annulla ci torna.
   Prima di applicare una risposta del master se ne fotografa un'altra: Riprova parte da lì con gli stessi dati
   (quindi con gli stessi dadi) e le risposte restano come versioni da sfogliare. */

export const MAX_FOTO = 10;
export const MAX_VERSIONI = 6;
// Il riassunto non si fotografa: lo corregge anche il giocatore, e quello che copre (storia vecchia) resta dopo Annulla.
const CAMPI = ["nemici", "combattimento", "memoria", "risorseMaster", "scena", "entita", "suggerimenti", "tiriInAttesa",
  "azioniInAttesa", "modiInAttesa", "tiriPronti", "inSospeso", "round", "iniziata", "mondo"];
// Dei personaggi tornano indietro solo i numeri del gioco: ritratto, aspetto e storia scritti a mano restano.
const DEL_GIOCO = ["risorse", "attributi", "inventario", "condizioni", "livello"];

const copia = (v) => (v === undefined ? undefined : structuredClone(v));

/** Fotografia dello stato che il gioco cambia (non schede e trama: quelle sono del giocatore). */
export function fotografa(p) {
  const foto = { storia: p.storia.length, ricordo: p.idRicordo ?? 0,
    giocatori: p.giocatori.map((g) => Object.fromEntries(DEL_GIOCO.map((k) => [k, copia(g[k])]))) };
  for (const k of CAMPI) foto[k] = copia(p[k]);
  return foto;
}

/** Riporta la partita alla fotografia: stato del gioco, lunghezza della storia e ricordi di allora. */
export function ripristina(p, foto) {
  for (const k of CAMPI) {
    if (foto[k] === undefined) delete p[k];
    else p[k] = copia(foto[k]);
  }
  (foto.giocatori ?? []).forEach((numeri, i) => { if (p.giocatori[i]) Object.assign(p.giocatori[i], copia(numeri)); });
  p.storia.length = Math.min(p.storia.length, foto.storia);
  p.ricordi = (p.ricordi ?? []).filter((r) => r.id <= foto.ricordo);
}

/** Da chiamare prima di cambiare qualsiasi cosa in un turno del giocatore. */
export function inizioTurno(p) {
  p.annulla = [...(p.annulla ?? []), fotografa(p)].slice(-MAX_FOTO);
}

/** Annulla l'ultimo turno (fino a MAX_FOTO turni indietro). */
export function annulla(p) {
  const foto = p.annulla?.pop();
  if (!foto) throw new Error("Niente da annullare");
  ripristina(p, foto);
  delete p.ultimoMaster;
}

/** Blocchi del master da cui si può tornare: indice del blocco → indice di fine turno (dopo eventuali immagini). */
export function puntiDiRitorno(p) {
  const punti = new Map();
  for (const f of p.annulla ?? []) {
    let i = f.storia - 1;
    while (i >= 0 && p.storia[i]?.tipo === "immagine") i -= 1;
    if (i >= 0 && p.storia[i]?.tipo === "master") punti.set(i, f.storia - 1);
  }
  return punti;
}

/** Chiavi dei file delle immagini pro usate nella storia (anche nelle versioni vecchie). */
export function fileDi(p) {
  return new Set(p.storia.filter((v) => v.tipo === "immagine").flatMap((v) => [v.file, ...(v.versioni ?? []).map((x) => x.file)]).filter(Boolean));
}

/** Torna a subito dopo la voce "indice" cancellando quello che viene dopo. */
export function tornaA(p, indice) {
  const k = (p.annulla ?? []).findIndex((f) => f.storia === indice + 1);
  if (k < 0) throw new Error("Da qui non si può tornare indietro: è troppo lontano");
  ripristina(p, p.annulla[k]);
  p.annulla = p.annulla.slice(0, k);
  delete p.ultimoMaster;
}

/** Ricorda la risposta del master appena applicata, per Riprova e per le versioni. */
export function registraMaster(p, foto, fase, dati, risposta) {
  p.ultimoMaster = { foto, fase, dati, versioni: [risposta], scelta: 0 };
}

/** Aggiunge una nuova versione (le più vecchie oltre MAX_VERSIONI si scartano). */
export function aggiungiVersione(u, risposta) {
  u.versioni = [...u.versioni, risposta].slice(-MAX_VERSIONI);
  u.scelta = u.versioni.length - 1;
}
