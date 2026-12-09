/* Versione web della sola Taverna: risponde solo alle chiamate che servono alla Taverna.
   Al posto del "server" completo dell'app (musica, registrazioni, libri...). */
import * as db from "./locale/db.js";
import { ROTTE as ROTTE_TAVERNA } from "./locale/taverna.js";
import { ROTTE as ROTTE_LIBRERIA } from "./locale/taverna-libreria.js";

async function impostazioni() {
  const out = {};
  const store = (await db.apri()).transaction("impostazioni").objectStore("impostazioni");
  await new Promise((ok, ko) => {
    const req = store.openCursor();
    req.onsuccess = () => { const c = req.result; if (!c) return ok(); out[c.key] = c.value; c.continue(); };
    req.onerror = () => ko(req.error);
  });
  return out;
}

const ROTTE = [
  ["GET", /^\/api\/settings$/, () => impostazioni()],
  ["PUT", /^\/api\/settings\/([^/]+)$/, async ([k], b) => { await db.scrivi("impostazioni", b.value, decodeURIComponent(k)); return { [k]: b.value }; }],
  ["GET", /^\/api\/campagne\/attiva$/, () => ({ sistema: "generico" })],
  ...ROTTE_TAVERNA,
  ...ROTTE_LIBRERIA,
];

async function chiama(metodo, url, corpo) {
  const percorso = url.split("?")[0];
  for (const [m, re, gestore] of ROTTE) {
    const trovato = m === metodo && percorso.match(re);
    if (trovato) return gestore(trovato.slice(1), corpo);
  }
  throw new Error(`Chiamata sconosciuta: ${metodo} ${percorso}`);
}

export const api = {
  get: (url) => chiama("GET", url),
  post: (url, body) => chiama("POST", url, body),
  put: (url, body) => chiama("PUT", url, body),
  del: (url) => chiama("DELETE", url),
};

export const setting = (key, value) => api.put(`/api/settings/${key}`, { value });
