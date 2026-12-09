/* Taverna: illustrazioni disegnate da Claude in SVG, per la pagina pubblicata su claude.ai
   (lì le immagini di siti esterni sono bloccate). Una chiamata per immagine, poi restano salvate sul dispositivo. */
import * as db from "../locale/db.js";

const memoria = new Map(); // chiave → indirizzo data: già pronto
const inArrivo = new Map(); // chiave → promessa, così la stessa immagine non si chiede due volte
const MAX_CARATTERI = 120000;
const VIETATI = ["script", "foreignObject", "iframe", "image", "use", "a", "audio", "video", "animate", "set"];
let campione;

export const disponibile = () => typeof window.claude?.use === "function";
const claude = () => (campione ??= window.claude.use("sample").catch(() => null));

/** Tiene solo forme e sfumature: niente script, collegamenti esterni o immagini incorporate. */
export function pulisci(testo) {
  const m = String(testo ?? "").match(/<svg[\s\S]*<\/svg>/i);
  if (!m || m[0].length > MAX_CARATTERI) return null;
  const doc = new DOMParser().parseFromString(m[0], "image/svg+xml");
  const radice = doc.documentElement;
  if (radice.nodeName !== "svg" || doc.querySelector("parsererror")) return null;
  for (const nome of VIETATI) doc.querySelectorAll(nome).forEach((n) => n.remove());
  for (const n of [radice, ...radice.querySelectorAll("*")]) {
    for (const a of [...n.attributes]) {
      const v = a.value.trim().toLowerCase();
      if (a.name.startsWith("on") || ((a.name === "href" || a.name === "xlink:href") && !v.startsWith("#")) || /url\((?!\s*#)/.test(v) || v.includes("javascript:")) {
        n.removeAttribute(a.name);
      }
    }
  }
  radice.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  radice.setAttribute("preserveAspectRatio", "xMidYMid slice");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(radice))}`;
}

function richiesta(descrizione, larghezza, altezza) {
  const ritratto = /portrait/i.test(descrizione);
  return `You are an illustrator for a dark fantasy role-playing app. Draw ONE SVG illustration.
Subject: ${descrizione}
Canvas: viewBox="0 0 ${larghezza} ${altezza}".
Style: painterly and atmospheric. Full-bleed background with layered linear and radial gradients, 3 to 6 overlapping silhouette layers for depth, one strong light source with a soft glow (feGaussianBlur), rich but harmonious colours.
${ritratto ? "It is a portrait: a head-and-shoulders bust, centred, face built from simple shapes with visible eyes, hair, clothing and props that match the description, dramatic rim light." : "It is a landscape or scene: a clear focal subject, foreground, middle ground and sky."}
Rules: only svg, g, defs, path, rect, circle, ellipse, polygon, polyline, linearGradient, radialGradient, stop, filter and fe* primitives. No text, no image tags, no scripts, no external links. Under 12000 characters. Reply with the SVG code only.`;
}

/** Indirizzo dell'illustrazione: dalla memoria, dal dispositivo o (se genera) chiesto a Claude. null se non c'è. */
export async function illustrazione(chiave, descrizione, { larghezza = 400, altezza = 400, genera = true } = {}) {
  if (memoria.has(chiave)) return memoria.get(chiave);
  const salvata = await db.leggi("file", `tv-svg-${chiave}`).catch(() => null);
  if (typeof salvata === "string") { memoria.set(chiave, salvata); return salvata; }
  if (!genera || !disponibile()) return null;
  if (!inArrivo.has(chiave)) {
    inArrivo.set(chiave, (async () => {
      const s = await claude();
      if (!s) return null;
      const r = await s(richiesta(descrizione, larghezza, altezza), { cache: false });
      const uri = pulisci(r?.text);
      if (!uri) throw new Error("disegno non valido");
      memoria.set(chiave, uri);
      await db.scrivi("file", uri, `tv-svg-${chiave}`).catch(() => {});
      return uri;
    })().catch((e) => {
      console.warn("Taverna: illustrazione non disegnata", e?.code ?? e?.message ?? e);
      return null;
    }).finally(() => inArrivo.delete(chiave)));
  }
  return inArrivo.get(chiave);
}
