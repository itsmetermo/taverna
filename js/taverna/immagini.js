/* Taverna: generatore di immagini gratuito per mondi e ritratti.
   Nell'app: Pollinations (senza chiave). Nella pagina pubblicata su claude.ai (immagini esterne bloccate):
   illustrazioni disegnate da Claude in SVG (disegno.js). Finché l'immagine non arriva si vede un paesaggio di ripiego. */
import * as disegno from "./disegno.js";
import * as db from "../locale/db.js";
import * as pro from "./immagini-pro.js";

const BASE = "https://image.pollinations.ai/prompt/";
const PAUSA_MS = 46000; // il servizio gratuito senza account dà 1 immagine ogni 45 secondi: una alla volta, con pausa
const RIPROVA_MS = 16000;
const ATTESA_MAX_MS = 25000;
const coda = [];
const pronte = new Set(); // indirizzi già arrivati: si mostrano subito, senza rifare la coda
let occupato = false;
let falliti = 0;
let bloccato = false; // la rete non arriva al servizio (tre errori di fila): da qui in poi solo illustrazioni SVG
let sicuroDiBase = true; // filtro del servizio acceso, tranne nelle pagine di una partita per adulti

/** La pagina di una partita dice se le immagini passano dal filtro (Bambini e Ragazzi sì, Adulti no). */
export const impostaSicuro = (si) => { sicuroDiBase = Boolean(si); };

/** Numero stabile da un testo: stessa descrizione → stessa immagine (e stessi colori di ripiego). */
export function seme(testo) {
  let h = 2166136261;
  for (const c of String(testo)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return Math.abs(h) % 1000000;
}

/** Sempre in alta definizione e sempre della stessa misura per lo stesso soggetto:
    così miniature, schede e ritratti grandi usano la stessa immagine (scaricata una volta sola).
    Fedeltà: i prompt lunghi (scritti dal master o a mano) non si fanno riscrivere dal servizio (enhance spento);
    quelli corti sì. sicuro=true attiva il filtro del servizio (livelli Bambini e Ragazzi). */
export function indirizzo(descrizione, { variante = 0, seme: semeFisso, larghezza, altezza, sicuro = sicuroDiBase, migliora } = {}) {
  const testo = String(descrizione).slice(0, 1400);
  const [l, a] = larghezza && altezza ? [larghezza, altezza] : /portrait/i.test(testo) ? [1024, 1024] : [1024, 1152];
  const s = Number.isInteger(semeFisso) ? semeFisso : seme(testo) + variante;
  const enhance = migliora ?? testo.length < 120;
  return `${BASE}${encodeURIComponent(testo)}?width=${l}&height=${a}&seed=${s}&nologo=true&enhance=${enhance}&model=flux${sicuro ? "&safe=true" : ""}&v=2`; // v=2: indirizzi nuovi, così non torna il cartello "Free limit" rimasto in cache
}

/** Illustrazione di ripiego: cielo sfumato, montagne e iniziali, colori presi dal testo. */
export function ripiego(testo, { iniziali = "" } = {}) {
  const s = seme(testo);
  const tinta = s % 360;
  const cielo1 = `hsl(${tinta} 45% 22%)`;
  const cielo2 = `hsl(${(tinta + 40) % 360} 55% 48%)`;
  const monte = `hsl(${(tinta + 200) % 360} 25% 12%)`;
  const lettere = iniziali ? `<text x="50" y="58" text-anchor="middle" font-family="Georgia,serif" font-size="28" fill="hsl(${tinta} 60% 85%)" opacity=".9">${iniziali.replace(/[<&>"]/g, "")}</text>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cielo1}"/><stop offset="1" stop-color="${cielo2}"/></linearGradient></defs>
<rect width="100" height="100" fill="url(#c)"/><circle cx="${30 + (s % 40)}" cy="34" r="9" fill="hsl(${tinta} 80% 85%)" opacity=".5"/>
<path d="M0 78 L${18 + (s % 10)} ${52 + (s % 8)} L40 70 L${60 + (s % 9)} ${44 + (s % 12)} L82 66 L100 56 V100 H0Z" fill="${monte}" opacity=".85"/>
<path d="M0 90 L30 76 L55 88 L80 74 L100 84 V100 H0Z" fill="#05070b"/>${lettere}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function prossima() {
  if (occupato) return;
  // Le immagini tolte dalla pagina nel frattempo (pagina ridisegnata) non si chiedono più.
  while (coda.length && !coda[0].img.isConnected) coda.shift();
  if (!coda.length) return;
  occupato = true;
  const voce = coda.shift();
  const { img, src, tentativi } = voce;
  if (pronte.has(src)) { img.src = src; occupato = false; prossima(); return; }
  let finito = false;
  // Pausa solo dopo una richiesta vera al servizio (le immagini già in cache del browser arrivano subito).
  const inizio = Date.now();
  const fine = () => { if (finito) return; finito = true; clearTimeout(limite); occupato = false; setTimeout(prossima, Date.now() - inizio < 300 ? 0 : PAUSA_MS); };
  const vera = new Image();
  const limite = setTimeout(() => { vera.src = ""; vera.onerror?.(); }, ATTESA_MAX_MS);
  vera.onload = () => { pronte.add(src); falliti = 0; img.src = src; img.classList.add("tv-img-pronta"); fine(); };
  vera.onerror = () => {
    if (finito) return;
    falliti += 1;
    if (falliti >= 3) bloccato = true;
    // Forse troppe richieste: si riprova una volta più tardi.
    if (tentativi < 1 && !bloccato) setTimeout(() => { coda.push({ ...voce, tentativi: tentativi + 1 }); prossima(); }, RIPROVA_MS);
    fine();
  };
  vera.src = src;
}

/** <img> che mostra subito l'illustrazione di ripiego e poi, se arriva, l'immagine generata. */
export function immagine(descrizione, { classe = "", alt = "", iniziali = "", genera = true, ...opzioni } = {}) {
  const img = document.createElement("img");
  img.className = `tv-img ${classe}`.trim();
  img.alt = alt;
  img.decoding = "async";
  img.src = ripiego(descrizione, { iniziali });
  if (opzioni.file) {
    // Immagine del servizio pro, salvata sul dispositivo. Se non c'è più (backup ripristinato), si rifà col servizio gratuito.
    db.leggi("file", opzioni.file).catch(() => null).then((b) => {
      if (b instanceof Blob) {
        const url = URL.createObjectURL(b);
        img.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
        img.src = url;
        img.classList.add("tv-img-pronta");
      } else if (descrizione && !bloccato) {
        const { file, ...resto } = opzioni;
        coda.push({ img, src: indirizzo(descrizione, resto), tentativi: 0 });
        prossima();
      }
    });
  } else if (descrizione && disegno.disponibile()) {
    // Pagina su claude.ai: disegno di Claude (genera: false = solo se già disegnato prima, per non spendere chiamate).
    disegno.illustrazione(seme(descrizione), descrizione, { larghezza: opzioni.larghezza ?? 400, altezza: opzioni.altezza ?? 400, genera })
      .then((uri) => { if (uri) { img.src = uri; img.classList.add("tv-img-pronta"); } });
  } else if (descrizione) {
    conChiave(img, descrizione, opzioni).then((fatto) => { if (!fatto) gratuita(img, descrizione, opzioni); });
  }
  return img;
}

function gratuita(img, descrizione, opzioni) {
  if (bloccato) return;
  const src = indirizzo(descrizione, opzioni);
  if (pronte.has(src)) img.src = src;
  else { coda.push({ img, src, tentativi: 0 }); setTimeout(prossima, 0); }
}

function mostra(img, blob) {
  const url = URL.createObjectURL(blob);
  img.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
  img.src = url;
  img.classList.add("tv-img-pronta");
}

// Copertine e ritratti con la chiave del giocatore: una sola immagine per soggetto (miniatura e scheda grande
// usano la stessa), salvata sul dispositivo così si paga una volta. Una richiesta alla volta.
const inCorso = new Map();
let codaPro = Promise.resolve();
let chiaveGuasta = false; // la chiave ha già fallito (es. fatturazione non attiva): per questa sessione solo gratuito

async function conChiave(img, descrizione, { sicuro = sicuroDiBase, larghezza, altezza } = {}) {
  let attiva = false;
  try { attiva = await pro.ancheBase(); } catch (e) { console.warn("Impostazioni delle immagini pro non leggibili", e); }
  if (!attiva || chiaveGuasta) return false;
  const chiave = `base-${seme(`${descrizione}|${sicuro ? 1 : 0}`)}`;
  const salvata = await db.leggi("file", chiave).catch(() => null);
  if (salvata instanceof Blob) { mostra(img, salvata); return true; }
  if (!inCorso.has(chiave)) {
    const lavoro = codaPro.then(async () => {
      const { blob } = await pro.genera({ prompt: `${descrizione}, no text, no watermark`, larghezza: larghezza ?? 1024, altezza: altezza ?? 1152, sicuro });
      await db.scriviGrezzo("file", blob, chiave);
      return blob;
    });
    codaPro = lavoro.catch(() => {});
    inCorso.set(chiave, lavoro);
    // L'errore lo gestisce chi aspetta il lavoro (qui sotto): questa catena serve solo a togliere la voce.
    lavoro.then(() => inCorso.delete(chiave), () => inCorso.delete(chiave));
  }
  try {
    mostra(img, await inCorso.get(chiave));
    return true;
  } catch (e) {
    chiaveGuasta = true;
    console.warn("Immagine con la chiave non riuscita, uso il servizio gratuito:", e.message);
    return false;
  }
}

/** Descrizione per il ritratto di un personaggio, nello stile del mondo. */
export function descrizioneRitratto(pg, stile = "") {
  const genere = pg.genere === "donna" ? "woman" : pg.genere === "uomo" ? "man" : "person";
  return `portrait of a ${genere}, ${pg.aspetto ?? ""}, ${pg.classe?.nome ?? pg.concetto ?? ""}, ${stile}, dramatic light, detailed digital painting`;
}
