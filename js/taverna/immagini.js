/* Taverna: immagini di mondi, ritratti e scene.
   Copertine dei mondi pronti: comprese nell'app (sistemi/taverna/copertine), subito e senza rete.
   Il resto: con la chiave del giocatore (interruttore in ⚙) copertine e ritratti col servizio pro, una volta sola;
   altrimenti il servizio gratuito (immagini-gratis.js: una alla volta, solo risposte buone, salvate sul dispositivo).
   Nella pagina pubblicata su claude.ai (immagini esterne bloccate): illustrazioni disegnate da Claude in SVG (disegno.js).
   Finché l'immagine non arriva si vede un paesaggio di ripiego. */
import * as disegno from "./disegno.js";
import * as db from "../locale/db.js";
import * as pro from "./immagini-pro.js";
import { risorsa } from "../risorse.js";
import { chiedi, impronta, inMemoria, mostra, ricorda, salvata } from "./immagini-gratis.js";

const BASE = "https://image.pollinations.ai/prompt/";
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
  // v=2: gli stessi indirizzi usati finora, così le immagini già nella cache del browser arrivano subito.
  return `${BASE}${encodeURIComponent(testo)}?width=${l}&height=${a}&seed=${s}&nologo=true&enhance=${enhance}&model=flux${sicuro ? "&safe=true" : ""}&v=2`;
}

const chiaveGratis = (descrizione, opzioni) => `gratis-${impronta(indirizzo(descrizione, opzioni))}`;
const chiavePro = (descrizione, sicuro = sicuroDiBase) => `base-${impronta(`${descrizione}|${sicuro ? 1 : 0}`)}`;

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

/** <img> che mostra subito l'illustrazione di ripiego e poi, appena arriva, l'immagine vera.
    statica: copertina compresa nell'app. genera: false = miniatura (dopo le immagini grandi; su claude.ai solo se già disegnata). */
export function immagine(descrizione, { classe = "", alt = "", iniziali = "", genera = true, statica = "", ...opzioni } = {}) {
  const img = document.createElement("img");
  img.className = `tv-img ${classe}`.trim();
  img.alt = alt;
  img.decoding = "async";
  img.src = ripiego(descrizione, { iniziali });
  if (statica) {
    // Se il file mancasse si torna alla generazione.
    img.addEventListener("error", () => {
      img.classList.remove("tv-img-pronta");
      img.src = ripiego(descrizione, { iniziali });
      carica(img, descrizione, opzioni, genera);
    }, { once: true });
    img.src = risorsa(statica);
    img.classList.add("tv-img-pronta");
    return img;
  }
  carica(img, descrizione, opzioni, genera);
  return img;
}

function carica(img, descrizione, opzioni, genera) {
  if (!descrizione) return;
  if (opzioni.file) {
    // Immagine del servizio pro, salvata sul dispositivo. Se non c'è più (backup ripristinato), si rifà col servizio gratuito.
    const { file, ...resto } = opzioni;
    salvata(file).then((b) => (b ? mostra(img, b) : gratuita(img, descrizione, resto, genera === false ? 0 : 1)))
      .catch((e) => console.warn("Taverna: immagine non caricata", e));
    return;
  }
  if (disegno.disponibile()) {
    // Pagina su claude.ai: disegno di Claude (genera: false = solo se già disegnato prima, per non spendere chiamate).
    disegno.illustrazione(seme(descrizione), descrizione, { larghezza: opzioni.larghezza ?? 400, altezza: opzioni.altezza ?? 400, genera })
      .then((uri) => { if (uri) { img.src = uri; img.classList.add("tv-img-pronta"); } });
    return;
  }
  // Pagina ridisegnata: se l'immagine è già in memoria si vede subito, senza sfarfallio.
  const giaPro = inMemoria(chiavePro(descrizione, opzioni.sicuro));
  if (giaPro) {
    mostra(img, giaPro);
    return;
  }
  const giaGratis = inMemoria(chiaveGratis(descrizione, opzioni));
  if (giaGratis) mostra(img, giaGratis);
  conChiave(img, descrizione, opzioni, genera)
    .then((fatto) => (fatto ? null : gratuita(img, descrizione, opzioni, genera === false ? 0 : 1)))
    .catch((e) => console.warn("Taverna: immagine non caricata", e));
}

async function gratuita(img, descrizione, opzioni, priorita) {
  const src = indirizzo(descrizione, opzioni);
  const chiave = `gratis-${impronta(src)}`;
  const b = await salvata(chiave);
  if (b) mostra(img, b);
  else chiedi(img, src, chiave, priorita);
}

/** Immagine già salvata sul dispositivo per questa descrizione (pro o gratuita), per esempio il ritratto di riferimento. */
export async function salvataPer(descrizione, opzioni = {}) {
  return (await salvata(chiavePro(descrizione, opzioni.sicuro))) ?? salvata(chiaveGratis(descrizione, opzioni));
}

// Copertine e ritratti con la chiave del giocatore: una sola immagine per soggetto (miniatura e scheda grande
// usano la stessa), salvata sul dispositivo così si paga una volta. Una richiesta alla volta.
const inCorso = new Map();
let codaPro = Promise.resolve();
let chiaveGuasta = false; // la chiave ha già fallito (es. fatturazione non attiva): per questa sessione solo gratuito

/** Chiave nuova, o prova riuscita nel riquadro ⚙: si torna a usarla subito, senza ricaricare la pagina. */
export function ripristinaChiave() {
  chiaveGuasta = false;
}

// Errori che dicono che la chiave non funziona del tutto (non un prompt rifiutato o un servizio momentaneamente giù).
const guasto = (e) => !e?.stato || [401, 402, 403, 429].includes(e.stato);

async function conChiave(img, descrizione, { sicuro = sicuroDiBase, larghezza, altezza } = {}, genera = true) {
  let attiva = false;
  try { attiva = await pro.ancheBase(); } catch (e) { console.warn("Impostazioni delle immagini pro non leggibili", e); }
  if (!attiva || chiaveGuasta) return false;
  const chiave = chiavePro(descrizione, sicuro);
  const gia = await salvata(chiave);
  if (gia) { mostra(img, gia); return true; }
  // Le miniature (genera: false) non fanno mai spendere: usano un'immagine pro solo se c'è già.
  if (genera === false) return false;
  if (!inCorso.has(chiave)) {
    const imgs = new Set();
    const lavoro = codaPro.then(async () => {
      // Se nel frattempo la chiave ha già fallito, niente altre richieste a vuoto.
      if (chiaveGuasta) throw new Error("la chiave per le immagini non funziona in questa sessione");
      // Pagina già cambiata: nessuno vedrebbe l'immagine, non si paga.
      if (![...imgs].some((i) => i.isConnected)) throw Object.assign(new Error("immagine non più nella pagina"), { saltata: true });
      const { blob } = await pro.genera({ prompt: `${descrizione}, no text, no watermark`, larghezza: larghezza ?? 1024, altezza: altezza ?? 1152, sicuro });
      ricorda(chiave, blob);
      await db.scriviGrezzo("file", blob, chiave);
      return blob;
    });
    codaPro = lavoro.catch(() => {});
    inCorso.set(chiave, { lavoro, imgs });
    // L'errore lo gestisce chi aspetta il lavoro (qui sotto): questa catena serve solo a togliere la voce.
    lavoro.then(() => inCorso.delete(chiave), () => inCorso.delete(chiave));
  }
  const attesa = inCorso.get(chiave);
  attesa.imgs.add(img);
  try {
    mostra(img, await attesa.lavoro);
    return true;
  } catch (e) {
    if (e?.saltata) return false;
    if (guasto(e)) chiaveGuasta = true;
    console.warn("Immagine con la chiave non riuscita, uso il servizio gratuito:", e.message);
    return false;
  }
}

/** Descrizione per il ritratto di un personaggio, nello stile del mondo. */
export function descrizioneRitratto(pg, stile = "") {
  const genere = pg.genere === "donna" ? "woman" : pg.genere === "uomo" ? "man" : "person";
  return `portrait of a ${genere}, ${pg.aspetto ?? ""}, ${pg.classe?.nome ?? pg.concetto ?? ""}, ${stile}, dramatic light, detailed digital painting`;
}
