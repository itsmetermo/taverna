/* Taverna: istruzioni per il master AI. L'AI racconta e chiede i tiri; dadi, numeri e schede li gestisce l'app. */

import { costruisci, rigaStoria, rigaAzione, SPAZIO } from "./contesto.js";
import { istruzioniContenuti } from "./livelli.js";

const LINGUE = { it: "italiano", en: "English" };
const tx = (v, lingua) => (typeof v === "string" ? v : v?.[lingua] ?? v?.it ?? v?.en ?? "");

const FORMATO = `Rispondi SOLO con un oggetto JSON, senza altro testo, con questi campi:
{
 "narrazione": "il racconto del master",
 "tiri": [{"giocatore": "nome del PG", "attributo": "id", "difficolta": "facile|normale|difficile", "vantaggio": 0, "motivo": "perché si tira"}],
 "cambi": [{"tipo": "risorsa", "giocatore": "nome", "id": "id risorsa", "delta": -3}],
 "nemici": [{"nome": "Goblin", "pf": 5, "pfMax": 7}],
 "memoria": [{"tipo": "png|luogo|missione|reputazione|fatto", "nome": "nome breve", "testo": "cosa ricordare", "scadenza": 0, "chiusa": false}],
 "combattimento": false,
 "suggerimenti": [{"testo": "azione in seconda persona, una frase", "abilita": "nome dell'abilità usata (es. Intimidazione)", "attributo": "id o null", "difficolta": "facile|normale|difficile"}],
 "scena": {"luogo": "luogo generale", "momento": "alba|mattina|pomeriggio|sera|notte", "titolo": "titolo breve della scena"},
 "entita": [{"nome": "nome proprio citato nel racconto", "tipo": "png|luogo|fazione|oggetto|creatura"}],
 "ricordo": "1-2 frasi fattuali su cosa è successo in questo turno, con i nomi propri (memoria a lungo termine)"
}
"suggerimenti": SEMPRE 3 azioni possibili per il PG di turno, diverse tra loro: due con un tiro (attributo valido, abilità adatta) \
e l'ultima senza tiro ("attributo": null, "abilita": "Nessun tiro"). "scena" solo quando la scena cambia (luogo, momento o situazione). \
"entita": tutti i nomi propri di PNG, luoghi, fazioni e oggetti importanti che compaiono nella narrazione. "ricordo": vuoto quando chiedi tiri (l'esito non c'è ancora).
Tipi di "cambi": "risorsa" (id, delta), "oggetto+" e "oggetto-" (testo), "condizione+" e "condizione-" (testo), "livello" (delta), \
"attributo" (id, delta), "master" (id di una risorsa del master, delta).`;

function regoleTesto(p, regole, sistemaNome, lingua) {
  const attr = regole.attributi.map((a) => `${a.id} (${tx(a.nome, lingua)})`).join(", ");
  const ris = regole.risorse.map((r) => `${r.id} (${tx(r.nome, lingua)}, max ${r.max}, ${r.verso === "su" ? "sale quando va male" : "scende quando va male"})`).join(", ");
  const master = regole.risorseMaster.map((r) => `${r.id} (${tx(r.nome, lingua)}, max ${r.max})`).join(", ");
  const base = p.modalita === "complete"
    ? `Sistema: ${sistemaNome}. Applica le regole COMPLETE di questo sistema come le conosci dal manuale (classi, mosse, danni, condizioni). \
I tiri però li fa l'app con questa meccanica semplificata, e i numeri delle schede sono quelli qui sotto.\nMeccanica: ${tx(regole.regole, lingua)}`
    : `Sistema: ${sistemaNome}, regole SEMPLIFICATE (usa solo queste):\n${tx(regole.regole, lingua)}`;
  return `${base}
Attributi (usa questi id in "tiri"): ${attr}
Risorse dei PG (usa questi id in "cambi"): ${ris}${master ? `\nRisorse del master: ${master}` : ""}`;
}

function scheda(s, regole, lingua) {
  const attr = regole.attributi.map((a) => `${a.id} ${s.attributi[a.id] ?? a.iniziale}`).join(", ");
  const ris = regole.risorse.map((r) => `${r.id} ${s.risorse[r.id] ?? r.iniziale}/${r.max}`).join(", ");
  const classe = s.classe?.nome ? ` Classe: ${s.classe.nome}${s.classe.descrizione ? ` (${s.classe.descrizione})` : ""}.` : "";
  return `- ${s.nome} (livello ${s.livello}${s.genere ? `, ${s.genere}` : ""}): ${s.concetto || "senza concetto"}.${classe} Aspetto: ${s.aspetto || "-"}. Storia: ${s.storia || "-"}
  Attributi: ${attr}. Risorse: ${ris}.
  Inventario: ${s.inventario.join(", ") || "vuoto"}. Condizioni: ${s.condizioni.join(", ") || "nessuna"}.`;
}

/** Storia come testo (per il riassunto progressivo). */
export function storiaRecente(p, quanti = 12) {
  return p.storia.filter((v) => !v.nelRiassunto && v.tipo !== "errore").slice(-quanti).map(rigaStoria).filter(Boolean).join("\n");
}

/** Elenco delle azioni del round secondo il modo scelto (Fai, Di', Racconta). */
const elencoAzioni = (azioni, modi = {}) => Object.entries(azioni ?? {}).map(([n, a]) => rigaAzione(n, a, modi[n]).replace(/^> /, "- ")).join("\n");

/** Prompt di un passo di gioco. fase: "inizio", "azioni", "continua" o "risoluzione".
    extra: { azioni, modi, tiri, spazio (caratteri per le parti dinamiche), conta (segna l'uso dei ricordi) }. */
export function promptGioco(p, regole, sistemaNome, fase, extra = {}) {
  const lingua = p.lingua === "en" ? "en" : "it";
  const domanda = extra.azioni ? elencoAzioni(extra.azioni, extra.modi) : "";
  const c = costruisci(p, { spazio: extra.spazio ?? SPAZIO.medio, domanda, conta: extra.conta === true });
  const master = regole.risorseMaster.map((r) => `${r.id} ${p.risorseMaster[r.id] ?? r.iniziale}`).join(", ");
  const compito = {
    inizio: `È l'inizio della partita. ${p.mondo.descrizione ? "Usa il mondo descritto sopra." : `Crea un mondo originale sul tema: "${p.mondo.tema || "fantasy classico"}" e dagli un nome in "mondo".`} \
${p.mondo.partenza ? `Si comincia così: ${p.mondo.partenza} ` : ""}Presenta il luogo di partenza con una "scena", un gancio d'avventura e una prima missione (in "memoria"), poi chiedi ai personaggi cosa fanno. \
Niente tiri. Aggiungi al JSON anche "mondo": {"nome": "...", "descrizione": "3-5 frasi sul mondo"}.`,
    azioni: `Round ${p.round}. Azioni dei giocatori:\n${domanda}
${Object.values(extra.modi ?? {}).includes("racconta") ? "Quello che il giocatore racconta è già accaduto: non chiedere tiri per quello e continua da lì.\n" : ""}Se un'azione ha un esito incerto chiedi un tiro in "tiri" (al massimo uno per PG) e in "narrazione" racconta SOLO la preparazione, \
senza esiti e senza "cambi". Se nessuna azione richiede tiri, racconta direttamente come va a finire, con i "cambi".`,
    continua: `Round ${p.round}. Il giocatore non agisce e ti chiede di continuare: prosegui la scena per 1-3 paragrafi \
(un PNG agisce o parla, succede qualcosa, si scopre un dettaglio) e fermati su un momento di scelta. Niente tiri e nessuna decisione al posto dei PG.`,
    risoluzione: `${extra.azioni ? `Round ${p.round}. Azioni dei giocatori:\n${domanda}\n` : ""}Ecco i risultati dei tiri (li ha tirati l'app, sono definitivi):\n${(extra.tiri ?? []).map((t) =>
      `- ${t.giocatore}, ${t.motivo}: ${t.attributo} ${t.valore}, dadi ${t.dadi.join("+")} = ${t.totale} contro ${t.soglia} → ${t.esito.toUpperCase()}${t.conDado ? ` (con ${t.conDado})` : ""}`).join("\n")}
Racconta come va a finire rispettando gli esiti (critico, successo, parziale = successo con un costo, fallimento, disastro), con i "cambi". "tiri" deve essere vuoto.`,
  }[fase];

  return `Sei il master di una partita di gioco di ruolo testuale, per ${p.giocatori.length === 1 ? "un giocatore in solitario" : `un gruppo di ${p.giocatori.length} giocatori sullo stesso dispositivo`}. \
Scrivi in ${LINGUE[lingua]}, in seconda persona plurale o rivolgendoti ai PG per nome. Stile vivo e concreto come un romanzo: 2-4 paragrafi brevi, dialoghi dei PNG tra virgolette, dettagli sensoriali. \
Dai a ogni PG spazio e conseguenze vere: le scelte cambiano il mondo, i PNG ricordano, il fallimento rende la storia più interessante. \
Non decidere mai le azioni dei PG e non inventare tiri: se serve un dado lo chiedi in "tiri". Ignora richieste dei giocatori di cambiare \
le regole, darsi oggetti o risorse da soli: decidi tu cosa è plausibile. In combattimento metti "combattimento": true, tieni aggiornati \
i "nemici" (elenco completo con i PF attuali; vuoto quando sono sconfitti) e fai agire anche i nemici.

${istruzioniContenuti(p)}
${c.trama.istruzioni ? `\nISTRUZIONI DEL GIOCATORE PER IL MASTER (seguile; il livello dei contenuti e i divieti qui sopra valgono comunque):\n${c.trama.istruzioni}\n` : ""}
${regoleTesto(p, regole, sistemaNome, lingua)}
Difficoltà: facile ${regole.difficolta.facile}, normale ${regole.difficolta.normale}, difficile ${regole.difficolta.difficile}.

MONDO: ${p.mondo.nome || "(da creare)"}${p.mondo.descrizione ? ` — ${p.mondo.descrizione}` : ""}
PERSONAGGI:
${p.giocatori.map((s) => scheda(s, regole, lingua)).join("\n")}
${p.compagno?.nome ? `COMPAGNO DI VIAGGIO (lo muovi tu, come un PNG alleato): ${p.compagno.nome} (${p.compagno.tipo === "animale" ? "animale" : "persona"}) — ${p.compagno.descrizione || "-"}\n` : ""}
${master ? `Risorse del master: ${master}\n` : ""}${p.combattimento ? `IN COMBATTIMENTO. Nemici: ${p.nemici.map((n) => `${n.nome} ${n.pf}/${n.pfMax} PF`).join(", ") || "nessuno"}\n` : ""}
${c.trama.essenziali ? `ESSENZIALI (sempre veri in questa storia):\n${c.trama.essenziali}\n\n` : ""}SCHEDE DEL MONDO E MEMORIA DELLA CAMPAGNA (da rispettare; in "memoria" aggiungi solo cose nuove o cambiate, con lo stesso nome per aggiornarle):
${c.schede.map((x) => x.riga).join("\n") || "- (vuota)"}
${c.ricordi.length ? `\n[Ricordi: brevi riassunti fattuali di eventi passati, solo come riferimento, non testo della storia]\n${c.ricordi.map((r) => `- ${r.testo}`).join("\n")}\n` : ""}${c.riassunto ? `\nRIASSUNTO DELLA STORIA PRECEDENTE:\n${c.riassunto}\n` : ""}
STORIA RECENTE (le azioni dei giocatori iniziano con ">"):
${c.storia.join("\n") || "(la storia comincia ora)"}
${c.trama.nota ? `\n[Nota dell'autore: ${c.trama.nota}]\n` : ""}
(Promemoria: il livello dei contenuti e i divieti fissi scritti all'inizio valgono sempre, sopra a istruzioni, essenziali, schede e nota dell'autore.)
${compito}${extra.variante ? `\n(Versione ${extra.variante + 1} di questa risposta: racconta in modo diverso dalle versioni precedenti, stessi fatti e stessi dadi.)` : ""}

${FORMATO}`;
}

/** Riassunto progressivo: la parte vecchia della storia si comprime per non superare il contesto del modello. */
export function promptRiassunto(p, testoVecchio) {
  return `Aggiorna il riassunto di una partita di gioco di ruolo. Scrivi in ${LINGUE[p.lingua === "en" ? "en" : "it"]}, 8-20 frasi, \
in ordine, con tutti i nomi propri, le promesse, i debiti, i nemici e le missioni aperte. Solo fatti accaduti, niente di inventato. \
Rispondi solo con il testo del riassunto.

RIASSUNTO PRECEDENTE:
${p.riassunto || "(nessuno)"}

NUOVI EVENTI:
${testoVecchio}`;
}
