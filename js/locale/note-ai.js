/* Note AI: riassunto della sessione e fatti proposti, da approvare a mano. */
import * as db from "./db.js";
import { nomi } from "./vocabolario.js";
import * as cervello from "./cervello.js";
import * as gemini from "./gemini.js";

export const URL_PREDEFINITO = "https://api.anthropic.com/v1";
export const MODELLO_PREDEFINITO = "claude-sonnet-5-5";
const TIPI = ["png", "luogo", "oggetto", "fazione", "evento", "indizio"];
const LINGUE = { it: "italiano", en: "English" };

// Il riassunto deve restare sui fatti: è il difetto più criticato degli strumenti simili (eventi inventati).
const PROMPT = ({ lingua, noti, testo, vocabolario, precedenti }) => `Sei l'assistente di un master di giochi di ruolo. Qui sotto c'è la trascrizione \
automatica di una sessione (può contenere errori di riconoscimento e chiacchiere fuori gioco: ignorale).

Rispondi SOLO con un oggetto JSON, senza altro testo:
{"riassunto": "...", "breve": "...", "narrativo": "...", "fatti": [{"tipo": "...", "testo": "..."}]}

- "riassunto": cosa è successo nella storia, in ordine, 5-15 frasi, in ${lingua}.
- "breve": lo stesso in 3-5 punti elenco (una riga ciascuno, che iniziano con "- "), in ${lingua}.
- "narrativo": lo stesso come racconto da leggere ai giocatori a inizio della prossima sessione, 1-3 paragrafi, in ${lingua}.
- "fatti": cose nuove da ricordare per la campagna, una per voce, frase breve in ${lingua}. "tipo" è uno di: ${TIPI.join(", ")}.
- Scrivi SOLO ciò che è nella trascrizione. Non inventare eventi, nomi, motivazioni o esiti; se qualcosa non è chiaro, \
dillo ("non è chiaro se...") invece di indovinare. Nel narrativo puoi scegliere le parole, non aggiungere fatti.
- Nomi propri della campagna (scritti giusti; nella trascrizione possono comparire storpiati, correggili):
${vocabolario}
- Riassunti delle sessioni precedenti, solo per capire il contesto (non riassumerli di nuovo):
${precedenti}
- Non ripetere fatti già registrati:
${noti}

TRASCRIZIONE:
${testo}`;

const impostazione = async (k, d) => (await db.leggi("impostazioni", k)) || d;
const ts = (s) => [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");

// Con il Cervello il contesto è corto: una sessione lunga si riassume prima a pezzi, poi si uniscono i riassunti.
const PROMPT_PEZZO = ({ lingua, numero, totale, testo }) => `Questa è la parte ${numero} di ${totale} della trascrizione \
automatica di una sessione di gioco di ruolo (può contenere errori e chiacchiere fuori gioco: ignorale).
Scrivi in ${lingua}, in 5-12 frasi, cosa succede nella storia in questa parte, in ordine, con tutti i nomi propri,
luoghi, oggetti e decisioni. Solo ciò che è nella trascrizione, niente di inventato. Niente introduzioni.

TRASCRIZIONE (parte ${numero}/${totale}):
${testo}`;

/** Pagina pubblicata come artifact di claude.ai: si può chiedere a Claude senza chiave (capacità "sample"). */
let claudePagina;
function claudeDellaPagina() {
  claudePagina ??= typeof window !== "undefined" && typeof window.claude?.use === "function"
    ? window.claude.use("sample").catch(() => null) : Promise.resolve(null);
  return claudePagina;
}

async function chatClaudePagina(sample, prompt) {
  try {
    return (await sample(prompt, { cache: false })).text;
  } catch (e) {
    throw new Error(`Claude: ${e?.message ?? e?.code ?? e}`);
  }
}

/** Chi risponde alle chiamate AI: "cervello", "gemini", "api" (altro servizio con chiave), "pagina" (Claude su claude.ai) o "nessuno".
    Serve alla Taverna per decidere quanto contesto mandare. */
export async function motoreAttivo() {
  if (await cervello.usa("llm")) return "cervello";
  if (!(await impostazione("ai_chiave", ""))) return (await claudeDellaPagina()) ? "pagina" : "nessuno";
  return gemini.eGemini(await impostazione("ai_url", URL_PREDEFINITO)) ? "gemini" : "api";
}

/** true se le note AI si possono fare: chiave del cloud, Cervello pronto o Claude della pagina. */
export async function pronta() {
  return Boolean((await impostazione("ai_chiave", "")) || (await cervello.usa("llm")) || (await claudeDellaPagina()));
}

async function chatCervello(prompt) {
  const r = await fetch(`${cervello.URL_LLM}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: prompt }], max_tokens: 4000, temperature: 0.3,
      chat_template_kwargs: { enable_thinking: false } }),
  });
  if (!r.ok) throw new Error(`Cervello ${r.status}: ${await cervello.errore(r)}`);
  return cervello.senzaRagionamento((await r.json()).choices?.[0]?.message?.content);
}

export async function chat(prompt) {
  if (await cervello.usa("llm")) return chatCervello(prompt);
  const chiave = await impostazione("ai_chiave", "");
  if (!chiave) {
    const sample = await claudeDellaPagina();
    if (sample) return chatClaudePagina(sample, prompt);
    throw new Error("chiave API mancante: impostala in Impostazioni › Note AI");
  }
  const url = (await impostazione("ai_url", URL_PREDEFINITO)).replace(/\/$/, "");
  if (gemini.eGemini(url)) return gemini.chat(prompt, chiave, await impostazione("ai_modello", ""));
  const r = await fetch(`${url}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${chiave}`,
      "Content-Type": "application/json",
      // Senza server intermedio Anthropic accetta la chiamata diretta dall'app solo con questa intestazione.
      ...(url.includes("anthropic.com") ? { "anthropic-dangerous-direct-browser-access": "true" } : {}),
    },
    body: JSON.stringify({
      model: await impostazione("ai_modello", MODELLO_PREDEFINITO),
      max_tokens: 8000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!r.ok) throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (await r.json()).choices[0].message.content;
}

function estraiJson(testo) {
  const m = cervello.senzaRagionamento(testo).match(/\{[\s\S]*\}/);
  if (!m) throw new Error("la risposta dell'AI non contiene JSON");
  return JSON.parse(m[0]);
}

async function fatti(id) {
  return (await db.perIndice("fatti", "registrazione", id)).sort((a, b) => a.id - b.id);
}

/** Riassunti delle ultime sessioni della stessa campagna, prima di questa registrazione. */
async function precedenti(r, quante = 2) {
  const altre = (await db.tutti("registrazioni"))
    .filter((x) => x.id !== r.id && x.campagna === r.campagna && String(x.creato_il) < String(r.creato_il))
    .sort((a, b) => String(b.creato_il).localeCompare(String(a.creato_il)));
  const testi = [];
  for (const x of altre) {
    const n = await db.leggi("note", x.id);
    if (n?.riassunto) testi.push(`  [${String(x.creato_il).slice(0, 10)}] ${n.riassunto.replace(/\s+/g, " ").slice(0, 1500)}`);
    if (testi.length >= quante) break;
  }
  return testi.reverse().join("\n") || "  (nessuno)";
}

async function genera(id) {
  const segmenti = (await db.leggi("trascrizioni", id)) ?? [];
  const reg = (await db.leggi("registrazioni", id)) ?? { id };
  const esistenti = await fatti(id);
  const noti = new Set(esistenti.filter((f) => f.stato !== "proposto").map((f) => f.testo));
  let testo = segmenti.map((s) => `[${ts(s.inizio_s)}] ${s.testo}`).join("\n");
  const nota = await db.leggi("note", id);
  const lingua = LINGUE[await impostazione("lingua_note", "it")] ?? "italiano";
  try {
    if ((await cervello.usa("llm")) && testo.length > cervello.CARATTERI_PER_PEZZO) testo = await riassuntoAPezzi(id, testo, lingua);
    const dati = estraiJson(await chat(PROMPT({
      lingua,
      noti: [...noti].sort().map((n) => `  - ${n}`).join("\n") || "  (nessuno)",
      testo,
      vocabolario: (await nomi(reg.campagna)).map((n) => `  - ${n}`).join("\n") || "  (nessuno)",
      precedenti: await precedenti(reg),
    })));
    // Si tolgono solo le proposte ancora tali: un fatto approvato nel frattempo resta.
    for (const f of esistenti) if ((await db.leggi("fatti", f.id))?.stato === "proposto") await db.cancella("fatti", f.id);
    // Fatti approvati o scartati mentre l'AI lavorava: non si ripropongono.
    for (const f of await fatti(id)) if (f.stato !== "proposto") noti.add(f.testo);
    for (const f of dati.fatti ?? []) {
      const t = String(f.testo ?? "").trim();
      if (t && !noti.has(t))
        await db.scrivi("fatti", { recording_id: id, tipo: TIPI.includes(f.tipo) ? f.tipo : "evento", testo: t, stato: "proposto" });
    }
    const pulito = (v) => (typeof v === "string" ? v.trim() : "");
    await db.scrivi("note", { ...nota, stato: "pronte", riassunto: pulito(dati.riassunto), breve: pulito(dati.breve),
      narrativo: pulito(dati.narrativo), errore: null, avanzamento: null }, id);
  } catch (err) {
    await db.scrivi("note", { ...nota, stato: "errore", errore: err.message }, id);
  }
}

/** Riassunti parziali in ordine, usati al posto della trascrizione intera. */
async function riassuntoAPezzi(id, testo, lingua) {
  const pezzi = cervello.pezziDiTesto(testo);
  const parziali = [];
  for (const [i, pezzo] of pezzi.entries()) {
    const nota = await db.leggi("note", id);
    await db.scrivi("note", { ...nota, avanzamento: `${i + 1}/${pezzi.length}` }, id);
    parziali.push(`[Parte ${i + 1}] ${await chat(PROMPT_PEZZO({ lingua, numero: i + 1, totale: pezzi.length, testo: pezzo }))}`);
  }
  return `(Trascrizione troppo lunga: qui ci sono i riassunti delle sue ${pezzi.length} parti, in ordine.)\n${parziali.join("\n\n")}`;
}

const inCorso = new Set();

export async function avvia(id) {
  // Una generazione alla volta per registrazione (quella automatica e il tasto non si sovrappongono).
  if (inCorso.has(id)) return { stato: "in_corso" };
  const nota = (await db.leggi("note", id)) ?? { riassunto: "" };
  await db.scrivi("note", { ...nota, stato: "in_corso", errore: null }, id);
  inCorso.add(id);
  genera(id).finally(() => inCorso.delete(id)); // continua in background: la pagina interroga lo stato
  return { stato: "in_corso" };
}

export async function leggi(id) {
  const nota = await db.leggi("note", id);
  if (!nota) return { stato: "assenti", riassunto: "", breve: "", narrativo: "", errore: null, fatti: [] };
  return { stato: nota.stato, avanzamento: nota.avanzamento ?? null, riassunto: nota.riassunto, breve: nota.breve ?? "", narrativo: nota.narrativo ?? "",
    errore: nota.errore, fatti: await fatti(id) };
}
