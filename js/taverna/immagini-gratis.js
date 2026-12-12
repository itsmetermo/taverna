/* Taverna: servizio di immagini gratuito (Pollinations, senza chiave).
   Senza account dà circa un'immagine ogni 45 secondi. Se si chiede prima risponde 402 (a volte 429 o 503) con "retry-after"
   e, a chi chiede un'immagine, manda il cartello "Free limit reached" al posto del disegno, che un <img> mostrerebbe come
   un'immagine buona. Per questo qui le immagini si scaricano con fetch, una alla volta: si mostrano solo le risposte buone,
   che restano salvate sul dispositivo (tabella "file"), e le altre si richiedono dopo i secondi indicati dal servizio.
   Prima le immagini grandi (scena, ritratto, mondo scelto), poi le miniature. */
import * as db from "../locale/db.js";

const ATTESA_RISPOSTA_MS = 90000; // una generazione può durare a lungo
const LIMITE_S = 45; // se il servizio non dice quanto aspettare
const MAX_ATTESE = 15; // attese (limite del servizio o rete assente) prima di lasciar perdere un'immagine
const MAX_ERRORI = 2; // altri errori della stessa immagine (prompt rifiutato, risposta interrotta)
const MEMORIA = 80; // immagini tenute anche in memoria: ridisegnare la pagina non le fa sfarfallare
const GRAZIA_MS = 3000; // un <img> appena creato ha qualche istante per entrare nella pagina

const coda = []; // { chiave, src, imgs: Map<img, ora>, priorita, attese, errori, nonPrima }
const perChiave = new Map();
const memoria = new Map(); // chiave → Blob, dalle meno recenti alle più recenti
let occupato = false;
let prontoDopo = 0; // ora (ms) prima della quale il servizio rifiuterebbe la richiesta (o la rete è assente)
let timer = null;
let reteGiu = 0; // errori di rete di fila

// Quando torna la rete si riprova subito.
globalThis.addEventListener?.("online", () => {
  reteGiu = 0;
  prontoDopo = 0;
  prossima();
});

/** Impronta di 53 bit di un testo (cyrb53): chiave dei file salvati, senza collisioni pratiche. */
export function impronta(testo) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const s = String(testo);
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Mostra un'immagine scaricata (Blob) in un <img>. */
export function mostra(img, blob) {
  img.classList.remove("tv-img-attesa");
  const url = URL.createObjectURL(blob);
  img.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
  img.addEventListener("error", () => URL.revokeObjectURL(url), { once: true });
  img.src = url;
  img.classList.add("tv-img-pronta");
}

/** Tiene in memoria un'immagine appena arrivata o letta dal dispositivo. */
export function ricorda(chiave, blob) {
  memoria.delete(chiave);
  memoria.set(chiave, blob);
  if (memoria.size > MEMORIA) memoria.delete(memoria.keys().next().value);
}

export const inMemoria = (chiave) => memoria.get(chiave) ?? null;

/** Immagine già salvata (in memoria o sul dispositivo), oppure null. */
export async function salvata(chiave) {
  const subito = inMemoria(chiave);
  if (subito) return subito;
  let b = null;
  try {
    b = await db.leggi("file", chiave);
  } catch (e) {
    console.warn("Taverna: immagine salvata non leggibile", e);
  }
  if (!(b instanceof Blob)) return null;
  ricorda(chiave, b);
  return b;
}

/** Stato della coda, per capire cosa succede (test e console). */
export const statoCoda = () => ({
  coda: coda.map((v) => ({ src: v.src.slice(0, 80), imgs: [...v.imgs.keys()].map((i) => i.isConnected), priorita: v.priorita, attese: v.attese, errori: v.errori })),
  occupato, attesaS: Math.max(0, Math.round((prontoDopo - Date.now()) / 1000)), reteGiu, memoria: memoria.size,
});

/** Chiede un'immagine al servizio gratuito. Più <img> che aspettano la stessa immagine fanno una sola richiesta. */
export function chiedi(img, src, chiave, priorita = 1) {
  // Arrivata proprio mentre il chiamante la cercava sul dispositivo: niente seconda richiesta.
  const pronta = inMemoria(chiave);
  if (pronta) {
    mostra(img, pronta);
    return;
  }
  img.classList.add("tv-img-attesa"); // il paesaggio di ripiego "respira" finché l'immagine non arriva
  const gia = perChiave.get(chiave);
  if (gia) {
    gia.imgs.set(img, Date.now());
    gia.priorita = Math.max(gia.priorita, priorita);
    return;
  }
  const voce = { chiave, src, imgs: new Map([[img, Date.now()]]), priorita, attese: 0, errori: 0, nonPrima: 0 };
  perChiave.set(chiave, voce);
  coda.push(voce);
  setTimeout(prossima, 0);
}

function pulisci() {
  // Le immagini tolte dalla pagina (pagina cambiata o ridisegnata) non si chiedono più.
  const ora = Date.now();
  for (let i = coda.length - 1; i >= 0; i -= 1) {
    const v = coda[i];
    for (const [img, nato] of v.imgs) if (!img.isConnected && ora - nato > GRAZIA_MS) v.imgs.delete(img);
    if (!v.imgs.size) {
      coda.splice(i, 1);
      perChiave.delete(v.chiave);
    }
  }
}

function aspetta(ms) {
  clearTimeout(timer);
  timer = setTimeout(prossima, Math.max(ms, 50));
}

function prossima() {
  if (occupato) return;
  pulisci();
  if (!coda.length) return;
  const ora = Date.now();
  if (prontoDopo > ora) {
    aspetta(prontoDopo - ora);
    return;
  }
  // La più importante tra quelle che si possono già chiedere (un'immagine che ha dato errore aspetta da sola).
  let scelta = -1;
  for (let k = 0; k < coda.length; k += 1) {
    if (coda[k].nonPrima > ora) continue;
    if (scelta < 0 || coda[k].priorita > coda[scelta].priorita) scelta = k;
  }
  if (scelta < 0) {
    aspetta(Math.min(...coda.map((v) => v.nonPrima)) - ora);
    return;
  }
  const [voce] = coda.splice(scelta, 1);
  occupato = true;
  scarica(voce)
    .catch((e) => console.warn("Taverna: immagine gratuita non riuscita", e))
    .finally(() => {
      occupato = false;
      prossima();
    });
}

/** Rimette in coda una voce. "attese" = limite del servizio o rete: aspettano tutte; "errori" = solo questa immagine. */
function rimetti(voce, secondi, conto) {
  voce[conto] += 1;
  if (voce[conto] > (conto === "attese" ? MAX_ATTESE : MAX_ERRORI)) {
    perChiave.delete(voce.chiave);
    for (const img of voce.imgs.keys()) img.classList.remove("tv-img-attesa");
    console.warn(`Taverna: immagine lasciata perdere dopo ${voce[conto]} tentativi`, voce.src.slice(0, 120));
    return;
  }
  if (conto === "attese") {
    prontoDopo = Math.max(prontoDopo, Date.now() + secondi * 1000);
    coda.unshift(voce);
  } else {
    voce.nonPrima = Date.now() + secondi * 1000;
    coda.push(voce);
  }
}

async function scarica(voce) {
  const ctrl = new AbortController();
  const limite = setTimeout(() => ctrl.abort(), ATTESA_RISPOSTA_MS);
  try {
    let r;
    try {
      r = await fetch(voce.src, { signal: ctrl.signal });
    } catch (e) {
      if (e?.name === "AbortError") return rimetti(voce, 5, "errori");
      // Rete assente o servizio irraggiungibile: si aspetta sempre di più (fino a 5 minuti), senza smettere.
      reteGiu += 1;
      return rimetti(voce, reteGiu < 3 ? 15 : Math.min(60 * (reteGiu - 2), 300), "attese");
    }
    reteGiu = 0;
    if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/")) {
      const blob = await r.blob();
      perChiave.delete(voce.chiave);
      ricorda(voce.chiave, blob);
      // Anche agli <img> non ancora entrati nella pagina (quelli tolti li ha già scartati la pulizia).
      for (const img of voce.imgs.keys()) mostra(img, blob);
      try {
        await db.scriviGrezzo("file", blob, voce.chiave);
      } catch (e) {
        console.warn("Taverna: immagine non salvata sul dispositivo", e);
      }
      return undefined;
    }
    // Il corpo di una risposta non buona (spesso il cartello "Free limit reached") non si usa mai.
    r.body?.cancel().catch(() => {});
    if (r.status === 402 || r.status === 429 || r.status === 503) {
      const s = Number.parseInt(r.headers.get("retry-after") ?? "", 10);
      return rimetti(voce, Number.isFinite(s) && s >= 0 ? s + 1 : LIMITE_S, "attese");
    }
    return rimetti(voce, 10, "errori");
  } catch (e) {
    // Risposta interrotta a metà (tempo scaduto) o non leggibile.
    console.warn("Taverna: immagine interrotta", e?.message ?? e);
    return rimetti(voce, 10, "errori");
  } finally {
    clearTimeout(limite);
  }
}
