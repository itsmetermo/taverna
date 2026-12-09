/* Indirizzi delle risorse dell'app tenendo conto degli aggiornamenti scaricati dal tasto "Cerca aggiornamenti".
   Lo stato sta in localStorage (lettura immediata, senza attese): { codice: {hash, base}, libri: { id: {hash, base} } }. */

const CHIAVE = "gdr_aggiornamento";

export function stato() {
  try {
    const s = JSON.parse(localStorage.getItem(CHIAVE) ?? "{}");
    return s && typeof s === "object" ? { codice: s.codice ?? null, libri: s.libri ?? {} } : { codice: null, libri: {} };
  } catch {
    return { codice: null, libri: {} };
  }
}

export function salvaStato(s) {
  localStorage.setItem(CHIAVE, JSON.stringify(s));
}

/** Base del codice in uso: "" se è quello installato con l'app, altrimenti l'indirizzo della versione scaricata. */
export function baseCodice() {
  const c = stato().codice;
  return c?.base && window.__gdrCodiceAggiornato === c.hash ? c.base : "";
}

/** Indirizzo di un file del codice, es. risorsa("/i18n/it.json"). */
export const risorsa = (percorso) => (baseCodice() ? `${baseCodice()}${percorso}` : percorso.replace(/^\//, ""));

/** Cartella di un libro: quella scaricata se il libro è stato aggiornato, altrimenti quella installata. */
export function baseLibro(id) {
  const l = stato().libri[id];
  return l?.base ?? `${location.origin}/libri/${id}`;
}
