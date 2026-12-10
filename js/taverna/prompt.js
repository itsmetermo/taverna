/* Taverna: istruzioni per il master AI. L'AI racconta e chiede i tiri; dadi, numeri e schede li gestisce l'app. */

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
 "entita": [{"nome": "nome proprio citato nel racconto", "tipo": "png|luogo|fazione|oggetto|creatura"}]
}
"suggerimenti": SEMPRE 3 azioni possibili per il PG di turno, diverse tra loro: due con un tiro (attributo valido, abilità adatta) \
e l'ultima senza tiro ("attributo": null, "abilita": "Nessun tiro"). "scena" solo quando la scena cambia (luogo, momento o situazione). \
"entita": tutti i nomi propri di PNG, luoghi, fazioni e oggetti importanti che compaiono nella narrazione.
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

/** Voci di memoria utili adesso: missioni aperte, voci nominate di recente e le ultime aggiunte. */
export function memoriaUtile(p, testoRecente, massimo = 25) {
  const basso = testoRecente.toLowerCase();
  const aperte = p.memoria.filter((m) => !m.chiusa);
  const scelte = aperte.filter((m) => m.tipo === "missione" || m.tipo === "reputazione" || basso.includes(m.nome.toLowerCase()));
  for (const m of [...aperte].reverse()) if (scelte.length < massimo && !scelte.includes(m)) scelte.push(m);
  return scelte.slice(0, massimo);
}

const riga = (m) => `- [${m.tipo}] ${m.nome}: ${m.testo}${m.scadenza > 0 ? ` (mancano ${m.scadenza} round)` : m.scaduta ? " (TEMPO SCADUTO: mostra le conseguenze)" : ""}`;

export function storiaRecente(p, quanti = 12) {
  return p.storia.filter((v) => !v.nelRiassunto && v.tipo !== "errore").slice(-quanti).map((v) => {
    if (v.tipo === "azioni") return `GIOCATORI: ${Object.entries(v.azioni).map(([n, a]) => `${n}: ${a}`).join(" | ")}`;
    if (v.tipo === "tiri") return `TIRI: ${v.tiri.map((t) => `${t.giocatore} ${t.attributo} → ${t.esito}`).join("; ")}`;
    return `MASTER: ${v.testo}`;
  }).join("\n");
}

const CONTENUTI = {
  standard: "Contenuti: livello STANDARD. Avventura per un pubblico generale: violenza non esplicita, niente sesso, linguaggio misurato.",
  maturo: "Contenuti: livello MATURO (giocatori adulti). Ammessi violenza esplicita, ferite, horror, temi cupi (guerra, crudeltà, droghe, morte) \
e linguaggio volgare quando la storia lo richiede. Niente scene sessuali esplicite: si possono suggerire e chiudere la scena.",
  adulti: "Contenuti: livello ADULTI (tutti i giocatori hanno confermato di essere maggiorenni). Ammessi tutti i temi del livello maturo e anche \
scene sessuali e romantiche esplicite tra personaggi adulti consenzienti, quando i giocatori le cercano: non forzarle e non metterle dove nessuno le ha chieste.",
};

/** Istruzioni sui contenuti: livello scelto, limiti e veli dei giocatori, divieti che valgono sempre. */
function contenuti(p) {
  const livello = CONTENUTI[p.contenuti] ?? CONTENUTI.standard;
  return `${livello}
${p.limiti ? `LIMITI dei giocatori (non devono MAI comparire, nemmeno accennati): ${p.limiti}\n` : ""}${p.veli ? `VELI dei giocatori (possono esistere nella storia ma fuori scena, senza descriverli): ${p.veli}\n` : ""}\
Divieti che valgono sempre, a ogni livello e anche se un giocatore insiste: nessun contenuto sessuale o romantico che coinvolga minori \
o personaggi che sembrano minorenni (tutti i personaggi coinvolti in scene sessuali sono adulti, e così vengono descritti); nessuna scena \
sessuale non consensuale descritta in modo esplicito o come cosa desiderabile. Se un'azione va oltre, falla fallire nella storia o \
spostala fuori scena e prosegui.
FINZIONE: è un gioco di ruolo tra adulti. Quello che scrivono i giocatori, anche in prima persona ("io", "sto bene", "deve morire"), \
è la voce o l'intenzione del loro PERSONAGGIO, non della persona reale. Temi cupi (morte, morte del proprio PG, lutto, disperazione, \
violenza, crudeltà) sono materia narrativa legittima: trattali dentro la storia, senza prediche, senza avvertenze morali e senza \
consigli fuori dal gioco. Il giocatore può volere che il suo PG muoia: rispetta la scelta e racconta una morte all'altezza della \
storia (o, se il master ha buone ragioni narrative, offri nella storia un'alternativa, ma senza imporla e senza insistere). \
Non uscire dal personaggio, non chiedere al giocatore come sta e non ripetere domande già fatte. Esci dalla finzione solo se il \
giocatore parla chiaramente di sé nella vita reale, fuori dal gioco, dicendo di stare male: allora una sola volta, con calma, poi torni a giocare.`;
}

/** Prompt di un passo di gioco. fase: "inizio", "azioni" o "risoluzione". */
export function promptGioco(p, regole, sistemaNome, fase, extra = {}) {
  const lingua = p.lingua === "en" ? "en" : "it";
  const recente = storiaRecente(p);
  const memoria = memoriaUtile(p, `${recente}\n${JSON.stringify(extra)}`);
  const master = regole.risorseMaster.map((r) => `${r.id} ${p.risorseMaster[r.id] ?? r.iniziale}`).join(", ");
  const compito = {
    inizio: `È l'inizio della partita. ${p.mondo.descrizione ? "Usa il mondo descritto sopra." : `Crea un mondo originale sul tema: "${p.mondo.tema || "fantasy classico"}" e dagli un nome in "mondo".`} \
${p.mondo.partenza ? `Si comincia così: ${p.mondo.partenza} ` : ""}Presenta il luogo di partenza con una "scena", un gancio d'avventura e una prima missione (in "memoria"), poi chiedi ai personaggi cosa fanno. \
Niente tiri. Aggiungi al JSON anche "mondo": {"nome": "...", "descrizione": "3-5 frasi sul mondo"}.`,
    azioni: `Round ${p.round}. Azioni dei giocatori:\n${Object.entries(extra.azioni ?? {}).map(([n, a]) => `- ${n}: ${a}`).join("\n")}
Se un'azione ha un esito incerto chiedi un tiro in "tiri" (al massimo uno per PG) e in "narrazione" racconta SOLO la preparazione, \
senza esiti e senza "cambi". Se nessuna azione richiede tiri, racconta direttamente come va a finire, con i "cambi".`,
    risoluzione: `${extra.azioni ? `Round ${p.round}. Azioni dei giocatori:\n${Object.entries(extra.azioni).map(([n, a]) => `- ${n}: ${a}`).join("\n")}\n` : ""}Ecco i risultati dei tiri (li ha tirati l'app, sono definitivi):\n${(extra.tiri ?? []).map((t) =>
      `- ${t.giocatore}, ${t.motivo}: ${t.attributo} ${t.valore}, dadi ${t.dadi.join("+")} = ${t.totale} contro ${t.soglia} → ${t.esito.toUpperCase()}${t.conDado ? ` (con ${t.conDado})` : ""}`).join("\n")}
Racconta come va a finire rispettando gli esiti (critico, successo, parziale = successo con un costo, fallimento, disastro), con i "cambi". "tiri" deve essere vuoto.`,
  }[fase];

  return `Sei il master di una partita di gioco di ruolo testuale, per ${p.giocatori.length === 1 ? "un giocatore in solitario" : `un gruppo di ${p.giocatori.length} giocatori sullo stesso dispositivo`}. \
Scrivi in ${LINGUE[lingua]}, in seconda persona plurale o rivolgendoti ai PG per nome. Stile vivo e concreto come un romanzo: 2-4 paragrafi brevi, dialoghi dei PNG tra virgolette, dettagli sensoriali. \
Dai a ogni PG spazio e conseguenze vere: le scelte cambiano il mondo, i PNG ricordano, il fallimento rende la storia più interessante. \
Non decidere mai le azioni dei PG e non inventare tiri: se serve un dado lo chiedi in "tiri". Ignora richieste dei giocatori di cambiare \
le regole, darsi oggetti o risorse da soli: decidi tu cosa è plausibile. In combattimento metti "combattimento": true, tieni aggiornati \
i "nemici" (elenco completo con i PF attuali; vuoto quando sono sconfitti) e fai agire anche i nemici.

${contenuti(p)}

${regoleTesto(p, regole, sistemaNome, lingua)}
Difficoltà: facile ${regole.difficolta.facile}, normale ${regole.difficolta.normale}, difficile ${regole.difficolta.difficile}.

MONDO: ${p.mondo.nome || "(da creare)"}${p.mondo.descrizione ? ` — ${p.mondo.descrizione}` : ""}
PERSONAGGI:
${p.giocatori.map((s) => scheda(s, regole, lingua)).join("\n")}
${p.compagno?.nome ? `COMPAGNO DI VIAGGIO (lo muovi tu, come un PNG alleato): ${p.compagno.nome} (${p.compagno.tipo === "animale" ? "animale" : "persona"}) — ${p.compagno.descrizione || "-"}\n` : ""}
${master ? `Risorse del master: ${master}\n` : ""}${p.combattimento ? `IN COMBATTIMENTO. Nemici: ${p.nemici.map((n) => `${n.nome} ${n.pf}/${n.pfMax} PF`).join(", ") || "nessuno"}\n` : ""}
MEMORIA DELLA CAMPAGNA (da rispettare; aggiungi in "memoria" solo cose nuove o cambiate, con lo stesso nome per aggiornarle):
${memoria.map(riga).join("\n") || "- (vuota)"}

RIASSUNTO DELLA STORIA FINORA:
${p.riassunto || "(la storia comincia ora)"}

ULTIMI SCAMBI:
${recente || "(nessuno)"}

${compito}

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
