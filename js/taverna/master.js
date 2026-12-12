/* Taverna: la chiamata al master AI. Legge la risposta JSON (riprovando una volta se è rotta)
   e decide quanto contesto mandare secondo il motore in uso. */
import { chat, motoreAttivo } from "../locale/note-ai.js";
import { leggiRisposta } from "./stato.js";
import { SPAZIO } from "./contesto.js";

const VUOTA = { narrazione: "", tiri: [], cambi: [], nemici: null, memoria: [], combattimento: null, suggerimenti: [], mondo: null, scena: null, entita: [], ricordo: "" };

/** Chiede al master; se il JSON è rotto riprova una volta, poi tiene almeno il testo come racconto. */
export async function chiediMaster(prompt, chiama = chat) {
  const prima = await chiama(prompt);
  try {
    return leggiRisposta(prima);
  } catch (e) {
    console.warn("Taverna: risposta non valida, riprovo", e.message);
  }
  const seconda = await chiama(`${prompt}\n\nIMPORTANTE: la risposta precedente non era JSON valido. Rispondi SOLO con l'oggetto JSON.`);
  try {
    return leggiRisposta(seconda);
  } catch {
    let narrazione = String(seconda ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    // JSON troncato: si recupera almeno il racconto, mai il JSON grezzo.
    if (/^\s*(```|\{)|"narrazione"/.test(narrazione)) {
      const m = narrazione.match(/"narrazione"\s*:\s*"((?:[^"\\]|\\.)*)/);
      try {
        narrazione = m ? JSON.parse(`"${m[1].replace(/\\$/, "")}"`) : "";
      } catch {
        narrazione = "";
      }
    }
    narrazione = narrazione.slice(0, 6000);
    if (!narrazione) throw new Error("il master non ha risposto");
    return { ...VUOTA, narrazione };
  }
}

/** Quanto contesto mandare: tanto a Gemini, poco al Cervello sul PC, una via di mezzo agli altri. */
export async function spazioContesto() {
  try {
    const m = await motoreAttivo();
    return m === "gemini" ? SPAZIO.ampio : m === "cervello" ? SPAZIO.corto : SPAZIO.medio;
  } catch (e) {
    console.warn("Taverna: motore non riconosciuto, uso un contesto medio", e);
    return SPAZIO.medio;
  }
}

