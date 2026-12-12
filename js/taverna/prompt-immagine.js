/* Taverna: il prompt delle immagini, scritto per essere fedele.
   Il master traduce in inglese quello che si vuole vedere, copia parola per parola l'aspetto dei personaggi in scena
   (così restano riconoscibili da un'immagine all'altra) e aggiunge inquadratura e stile del mondo. Come il "See" di AI Dungeon:
   con il campo vuoto descrive la scena in corso. Tutto si può correggere a mano nella scheda "Prompt". */
import { chat } from "../locale/note-ai.js";
import { normalizza } from "./schede-mondo.js";
import { stileImmaginiPerLivello } from "./livelli.js";

export const FORMATI = { quadrato: [1024, 1024], verticale: [832, 1216], orizzontale: [1216, 832] };
export const INQUADRATURE = {
  primo_piano: "close-up portrait, head and shoulders",
  mezza_figura: "medium shot, waist up",
  figura_intera: "full body shot",
  campo_lungo: "wide establishing shot, characters small in the environment",
};
const MAX_PROMPT = 900;
const ATTESA_MS = 20000;
const pulisci = (r) => String(r ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^["'`\s]+|["'`\s]+$/g, "").replace(/\s+/g, " ").slice(0, MAX_PROMPT);

/** Personaggi (e compagno) nominati nel testo, con l'aspetto da copiare parola per parola. */
export function personaggiInScena(p, testo) {
  const t = normalizza(testo);
  const tutti = [...p.giocatori.map((g) => ({ nome: g.nome, aspetto: g.aspetto, genere: g.genere, classe: g.classe?.nome ?? g.concetto })),
    ...(p.compagno?.nome ? [{ nome: p.compagno.nome, aspetto: p.compagno.descrizione, classe: p.compagno.tipo }] : [])];
  const nominati = tutti.filter((x) => x.nome && t.includes(normalizza(x.nome)));
  return nominati.length ? nominati : tutti.slice(0, 1);
}

/** Prompt finale: inquadratura, soggetto, stile del mondo, regole del livello, niente scritte. */
export function componi({ prompt, inquadratura = "", stile = "", livello = "" }) {
  return [INQUADRATURE[inquadratura] ?? "", prompt, stile, livello, "no text, no watermark"].map((x) => String(x ?? "").trim()).filter(Boolean).join(", ").slice(0, 1400);
}

function richiesta(p, { descrizione, scena, personaggi }) {
  return `Write ONE prompt for an AI image generator: an illustration of a moment in a role-playing story.
What the player wants to see (may be in Italian, translate it faithfully; if empty, show the current scene): ${descrizione || "(empty)"}
Current scene: ${scena || "-"}
Place and time: ${p.scena ? `${p.scena.luogo || ""} ${p.scena.momento || ""}`.trim() : "-"}
World: ${p.mondo.nome || "-"} — ${(p.mondo.descrizione || p.mondo.tema || "").slice(0, 300)}
Characters that may appear (copy their look EXACTLY, word for word, translated to English): ${personaggi.map((x) => `${x.nome}: ${x.genere || ""} ${x.aspetto || "no description"} (${x.classe || ""})`).join("; ")}
Rules: English only, 50-110 words. Describe concretely who is there and what they do, the place, light and mood. \
Keep physical descriptions of the characters exactly as given (build, size, hair, beard, skin, clothes, implants). \
No names (describe people instead), no text in the image, no style words (they are added later). Reply with the prompt only.`;
}

/** Il master scrive il prompt; se non risponde in tempo si usa una composizione semplice. */
export async function scriviPromptScena(p, descrizione = "", chiama = chat) {
  const ultimo = [...p.storia].reverse().find((v) => v.tipo === "master")?.testo ?? "";
  const personaggi = personaggiInScena(p, `${descrizione}\n${ultimo}`);
  const riserva = pulisci(`${descrizione || ultimo.slice(0, 300)}, ${personaggi.map((x) => x.aspetto).filter(Boolean).join(", ")}`);
  let timer;
  try {
    const r = await Promise.race([chiama(richiesta(p, { descrizione, scena: ultimo.slice(-1500), personaggi })),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error("tempo scaduto")), ATTESA_MS); })]);
    const testo = pulisci(r);
    return testo.length > 30 ? testo : riserva;
  } catch (e) {
    console.warn("Taverna: prompt dell'immagine scritto senza il master", e?.message ?? e);
    return riserva;
  } finally {
    clearTimeout(timer);
  }
}

/** Stile e regole del livello per le immagini di una partita. */
export const stileDi = (p) => ({ stile: p.mondo?.stile || "detailed digital painting, dramatic lighting", livello: stileImmaginiPerLivello(p) });
