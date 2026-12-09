/* Taverna: classe inventata dal giocatore ("Creane una tua"). Il master AI propone nome, descrizione e valori;
   l'app li tiene dentro i limiti delle classi pronte di quel sistema. */
import { chat } from "../locale/note-ai.js";

const tx = (v, l) => (typeof v === "string" ? v : v?.[l] ?? v?.it ?? "");

/** Valori minimi e massimi ammessi per ogni attributo, presi dalle classi pronte (o dai valori iniziali ±3). */
export function limiti(regole) {
  return Object.fromEntries(regole.attributi.map((a) => {
    const v = regole.classi.map((c) => c.attributi[a.id]).concat(a.iniziale);
    return [a.id, [Math.min(...v), Math.max(...v)]];
  }));
}

export async function generaClasse(regole, { descrizione = "", mondo = "", lingua = "it" } = {}, chiama = chat) {
  const lim = limiti(regole);
  const esempio = regole.classi[0];
  const prompt = `Crea una classe per un personaggio di un gioco di ruolo. Scrivi in ${lingua === "en" ? "English" : "italiano"}.
Mondo: ${mondo || "fantasy"}.
Idea del giocatore: ${descrizione || "sorprendimi con una classe originale"}.
Attributi del sistema (id: minimo-massimo): ${regole.attributi.map((a) => `${a.id} (${tx(a.nome, lingua)}): ${lim[a.id][0]}…${lim[a.id][1]}`).join(", ")}.
Una classe forte in qualcosa deve essere debole in altro: ${esempio ? `come esempio, "${tx(esempio.nome, lingua)}" ha ${JSON.stringify(esempio.attributi)}.` : ""}
Rispondi SOLO con JSON: {"nome": "2-3 parole evocative", "descrizione": "una frase su come combatte e risolve i problemi", "attributi": {"id": valore, ...}}`;
  const r = await chiama(prompt);
  const grezza = String(r ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const m = grezza.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("il master non ha proposto una classe");
  const d = JSON.parse(m[0]);
  const attributi = Object.fromEntries(regole.attributi.map((a) => {
    const v = Math.round(Number(d.attributi?.[a.id]));
    return [a.id, Number.isFinite(v) ? Math.max(lim[a.id][0], Math.min(lim[a.id][1], v)) : a.iniziale];
  }));
  const nome = String(d.nome ?? "").trim().slice(0, 60);
  if (!nome) throw new Error("il master non ha dato un nome alla classe");
  return { id: "propria", nome, concetto: String(d.descrizione ?? "").trim().slice(0, 400), attributi, propria: true };
}
