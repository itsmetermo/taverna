/* Taverna: il master scrive in inglese la descrizione per il ritratto del personaggio,
   partendo da come l'ha descritto il giocatore (corpo e aspetto prima della classe). */
import { chat } from "../locale/note-ai.js";
import { descrizioneRitratto } from "./immagini.js";

const MAX = 500;
const ATTESA_MS = 15000;

function richiesta(pg, stile) {
  return `Write ONE prompt for an AI image generator: the portrait of a role-playing character.
Name: ${pg.nome}. Gender: ${pg.genere || "unspecified"}.
How the player describes the look (may be in Italian, translate it faithfully): ${pg.aspetto || "not given"}.
Background: ${pg.storia || "not given"}.
Class: ${pg.classe?.nome ?? ""} — ${pg.classe?.descrizione ?? pg.concetto ?? ""}.
World art style: ${stile || "dark fantasy"}.
Rules: English only, 45-80 words, start with the word "portrait". Put body build, size, age, skin, face, hair, beard, scars, implants and clothing FIRST, exactly as the player described them (if the player says giant or colossus, say towering massive muscular giant). Then gear from the class, then setting, lighting and "detailed digital painting, sharp focus". No names, no text in the image. Reply with the prompt only.`;
}

const pulisci = (r) => String(r ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^["'`\s]+|["'`\s]+$/g, "").replace(/\s+/g, " ").slice(0, MAX);

/** Descrizione del ritratto scritta dal master; se il master non risponde in tempo, quella fissa. */
export async function scriviRitratto(pg, stile = "", chiama = chat) {
  const riserva = descrizioneRitratto(pg, stile);
  let timer;
  try {
    const r = await Promise.race([chiama(richiesta(pg, stile)),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error("tempo scaduto")), ATTESA_MS); })]);
    const testo = pulisci(r);
    return /^portrait\b/i.test(testo) && testo.length > 30 ? testo : riserva;
  } catch (e) {
    console.warn("Taverna: ritratto scritto senza il master", e?.message ?? e);
    return riserva;
  } finally {
    clearTimeout(timer);
  }
}
