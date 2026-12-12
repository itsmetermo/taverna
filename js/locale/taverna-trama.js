/* Taverna: la "Trama" di una partita, come i Plot Components di AI Dungeon.
   Istruzioni per il master, essenziali, nota dell'autore, riassunto, schede del mondo, ricordi e la vista del contesto. */
import { gioca, leggiPartita, ErroreTaverna } from "./taverna.js";
import { chat } from "./note-ai.js";
import { carica as caricaRegole } from "../taverna/regole.js";
import { costruisci, MAX_TRAMA, SPAZIO, trama } from "../taverna/contesto.js";
import { schedaValida, leggiInneschi, MAX_SCHEDE, TIPI_SCHEDA } from "../taverna/schede-mondo.js";
import { livelloDi } from "../taverna/livelli.js";
import { promptGioco } from "../taverna/prompt.js";
import { spazioContesto } from "../taverna/master.js";

const testo = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Modifica senza chiamare l'AI: ogni errore è del giocatore. */
const modifica = (id, passo) => gioca(id, async (p, regole) => {
  try {
    await passo(p, regole);
  } catch (e) {
    throw e instanceof ErroreTaverna ? e : new ErroreTaverna(e.message);
  }
});

function scriviTrama(p, d) {
  p.trama = { ...trama(p) };
  for (const k of ["istruzioni", "essenziali", "nota"]) if (typeof d?.[k] === "string") p.trama[k] = testo(d[k], MAX_TRAMA[k]);
  if (typeof d?.riassunto === "string") p.riassunto = testo(d.riassunto, MAX_TRAMA.riassunto);
}

function nuovaScheda(p, d) {
  p.schede ??= [];
  if (p.schede.length >= MAX_SCHEDE) throw new Error(`Al massimo ${MAX_SCHEDE} schede`);
  p.idScheda = (p.idScheda ?? 0) + 1;
  const s = schedaValida(d, p.idScheda);
  if (!s?.voce) throw new Error("Scrivi la voce della scheda");
  p.schede.push(s);
}

function cambiaScheda(p, sid, d) {
  const i = (p.schede ?? []).findIndex((s) => s.id === sid);
  if (i < 0) throw new Error("Scheda non trovata");
  const s = schedaValida({ ...p.schede[i], ...d }, sid);
  if (!s?.voce) throw new Error("Scrivi la voce della scheda");
  p.schede[i] = s;
}

function cambiaRicordo(p, rid, d) {
  const r = (p.ricordi ?? []).find((x) => x.id === rid);
  if (!r) throw new Error("Ricordo non trovato");
  if (typeof d?.fissato === "boolean") r.fissato = d.fissato;
  if (typeof d?.testo === "string" && testo(d.testo, 300)) r.testo = testo(d.testo, 300);
}

/** Il master scrive la voce di una scheda a partire dal nome; il giocatore la rivede prima di salvarla. */
async function generaScheda(id, d) {
  const p = await leggiPartita(id);
  const nome = testo(d?.nome, 100);
  if (!nome) throw new ErroreTaverna("Scrivi il nome della scheda");
  const tipo = TIPI_SCHEDA.includes(d?.tipo) ? d.tipo : "altro";
  const c = costruisci(p, { spazio: SPAZIO.corto, domanda: nome });
  const lingua = p.lingua === "en" ? "English" : "italiano";
  const prompt = `Scrivi la voce di una "scheda del mondo" per un gioco di ruolo: appunti per il master su ${tipo} "${nome}".
Livello dei contenuti della partita: ${livelloDi(p).livello}.
Mondo: ${p.mondo.nome || "-"} — ${p.mondo.descrizione || p.mondo.tema || "-"}
${c.riassunto ? `Riassunto: ${c.riassunto}\n` : ""}Storia recente:
${c.storia.slice(-12).join("\n") || "(la storia non è ancora cominciata)"}
Regole: in ${lingua}, 2-5 frasi brevi e concrete, coerenti con la storia (non contraddirla); il nome "${nome}" deve comparire nel testo; \
solo fatti utili al master (chi o cos'è, tratti essenziali, cosa vuole, legami, segreti). Niente prosa decorativa.
Rispondi SOLO con JSON: {"voce": "...", "inneschi": ["1-4 parole chiave minuscole che nel racconto indicano questo elemento"]}`;
  let dati;
  try {
    const grezza = String(await chat(prompt)).replace(/<think>[\s\S]*?<\/think>/g, "");
    dati = JSON.parse(grezza.match(/\{[\s\S]*\}/)?.[0] ?? "null");
  } catch (e) {
    throw new ErroreTaverna(`Il master non ha scritto la scheda: ${e.message}`);
  }
  const voce = testo(dati?.voce, 2000);
  if (!voce) throw new ErroreTaverna("Il master non ha scritto la scheda: riprova");
  return { nome, tipo, voce, inneschi: leggiInneschi([nome, ...(Array.isArray(dati.inneschi) ? dati.inneschi : [])]).join(", ") };
}

/** Cosa vede il master adesso: le parti del contesto con le loro dimensioni e il testo completo. */
async function contesto(id) {
  const p = await leggiPartita(id);
  const regole = await caricaRegole(p.sistema);
  const spazio = await spazioContesto();
  const parti = costruisci(p, { spazio });
  return { spazio, parti, prompt: promptGioco(p, regole, p.sistemaNome, "continua", { spazio }) };
}

export const ROTTE = [
  ["GET", /^\/api\/taverna\/(\d+)\/trama$/, async ([id]) => {
    const p = await leggiPartita(+id);
    return { trama: trama(p), riassunto: p.riassunto ?? "", schede: p.schede ?? [], ricordi: p.ricordi ?? [] };
  }],
  ["PUT", /^\/api\/taverna\/(\d+)\/trama$/, ([id], b) => modifica(+id, (p) => scriviTrama(p, b))],
  ["POST", /^\/api\/taverna\/(\d+)\/schede$/, ([id], b) => modifica(+id, (p) => nuovaScheda(p, b))],
  ["POST", /^\/api\/taverna\/(\d+)\/schede\/genera$/, ([id], b) => generaScheda(+id, b)],
  ["PUT", /^\/api\/taverna\/(\d+)\/schede\/(\d+)$/, ([id, sid], b) => modifica(+id, (p) => cambiaScheda(p, +sid, b))],
  ["DELETE", /^\/api\/taverna\/(\d+)\/schede\/(\d+)$/, ([id, sid]) => modifica(+id, (p) => {
    const prima = (p.schede ?? []).length;
    p.schede = (p.schede ?? []).filter((s) => s.id !== +sid);
    if (p.schede.length === prima) throw new Error("Scheda non trovata");
  })],
  ["PUT", /^\/api\/taverna\/(\d+)\/ricordi\/(\d+)$/, ([id, rid], b) => modifica(+id, (p) => cambiaRicordo(p, +rid, b))],
  ["DELETE", /^\/api\/taverna\/(\d+)\/ricordi\/(\d+)$/, ([id, rid]) => modifica(+id, (p) => {
    const prima = (p.ricordi ?? []).length;
    p.ricordi = (p.ricordi ?? []).filter((r) => r.id !== +rid);
    if (p.ricordi.length === prima) throw new Error("Ricordo non trovato");
  })],
  ["GET", /^\/api\/taverna\/(\d+)\/contesto$/, ([id]) => contesto(+id)],
];
