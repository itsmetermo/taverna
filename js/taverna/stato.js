/* Taverna: la risposta dell'AI si controlla e si applica alla partita entro i limiti delle regole.
   Quello che non torna (PG sconosciuto, risorsa inesistente, numeri assurdi) si scarta senza fermare il gioco. */

const TIPI_MEMORIA = ["png", "luogo", "missione", "reputazione", "fatto"];
const TIPI_ENTITA = ["png", "luogo", "fazione", "oggetto", "creatura"];
const MOMENTI = ["alba", "mattina", "pomeriggio", "sera", "notte"];
const LIVELLI = ["facile", "normale", "difficile"];

/** Azione proposta: testo, abilità mostrata e attributo per il tiro (null = nessun tiro). */
function azioneProposta(s) {
  if (typeof s === "string") return testo(s, 200) ? { testo: testo(s, 200), attributo: null, abilita: "", difficolta: "normale" } : null;
  if (!s || typeof s !== "object" || !testo(s.testo, 200)) return null;
  return { testo: testo(s.testo, 200), attributo: typeof s.attributo === "string" && s.attributo ? s.attributo.slice(0, 40) : null,
    abilita: testo(s.abilita, 40), difficolta: LIVELLI.includes(s.difficolta) ? s.difficolta : "normale" };
}
const MAX_DELTA = 50;
export const ATTR_MIN = -5;
export const ATTR_MAX = 100;
const testo = (v, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const intero = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const limita = (v, min, max) => Math.max(min, Math.min(max, v));

/** Estrae il JSON dalla risposta dell'AI (che a volte aggiunge testo o blocchi ```json). */
export function leggiRisposta(grezza) {
  const pulita = String(grezza ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const m = pulita.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("la risposta del master non contiene JSON");
  const d = JSON.parse(m[0]);
  if (!d || typeof d !== "object") throw new Error("la risposta del master non è un oggetto");
  return {
    narrazione: testo(d.narrazione, 6000),
    tiri: Array.isArray(d.tiri) ? d.tiri.filter((t) => t && typeof t === "object").slice(0, 8) : [],
    cambi: Array.isArray(d.cambi) ? d.cambi.filter((c) => c && typeof c === "object").slice(0, 40) : [],
    nemici: Array.isArray(d.nemici) ? d.nemici : null,
    memoria: Array.isArray(d.memoria) ? d.memoria.slice(0, 20) : [],
    combattimento: typeof d.combattimento === "boolean" ? d.combattimento : null,
    suggerimenti: Array.isArray(d.suggerimenti) ? d.suggerimenti.map(azioneProposta).filter(Boolean).slice(0, 4) : [],
    scena: d.scena && typeof d.scena === "object" && testo(d.scena.titolo, 80) ? { titolo: testo(d.scena.titolo, 80),
      luogo: testo(d.scena.luogo, 80), momento: MOMENTI.includes(d.scena.momento) ? d.scena.momento : "" } : null,
    entita: Array.isArray(d.entita) ? d.entita.filter((e) => testo(e?.nome, 60)).slice(0, 30)
      .map((e) => ({ nome: testo(e.nome, 60), tipo: TIPI_ENTITA.includes(e.tipo) ? e.tipo : "png" })) : [],
    mondo: d.mondo && typeof d.mondo === "object" ? { nome: testo(d.mondo.nome, 80), descrizione: testo(d.mondo.descrizione, 1500) } : null,
    ricordo: testo(d.ricordo, 300),
  };
}

/** PG per nome (senza badare a maiuscole); con un solo giocatore qualsiasi nome indica lui. */
export function trovaPG(p, nome) {
  const n = testo(nome).toLowerCase();
  // In gruppo serve il nome esatto: un nome parziale potrebbe indicare il PG sbagliato.
  return p.giocatori.find((g) => g.nome.toLowerCase() === n) ?? (p.giocatori.length === 1 ? p.giocatori[0] : null);
}

function cambiaRisorsa(contenitore, def, delta) {
  const prima = contenitore[def.id] ?? def.iniziale;
  contenitore[def.id] = limita(prima + limita(delta, -MAX_DELTA, MAX_DELTA), 0, def.max);
  return contenitore[def.id] - prima;
}

function applicaCambio(p, regole, c, fatti) {
  const tipo = testo(c.tipo, 20);
  if (tipo === "master") {
    const def = regole.risorseMaster.find((r) => r.id === c.id);
    if (!def) return;
    const d = cambiaRisorsa(p.risorseMaster, def, intero(c.delta));
    if (d) fatti.push({ chi: "master", cosa: def.id, delta: d });
    return;
  }
  const pg = trovaPG(p, c.giocatore);
  if (!pg) return;
  if (tipo === "risorsa") {
    const def = regole.risorse.find((r) => r.id === c.id);
    if (!def) return;
    const d = cambiaRisorsa(pg.risorse, def, intero(c.delta));
    if (d) fatti.push({ chi: pg.nome, cosa: def.id, delta: d });
  } else if (tipo === "attributo") {
    const def = regole.attributi.find((a) => a.id === c.id);
    const delta = limita(intero(c.delta), -2, 2);
    if (!def || !delta) return;
    const prima = pg.attributi[def.id] ?? def.iniziale;
    pg.attributi[def.id] = limita(prima + delta, ATTR_MIN, ATTR_MAX);
    if (pg.attributi[def.id] !== prima) fatti.push({ chi: pg.nome, cosa: def.id, delta: pg.attributi[def.id] - prima });
  } else if (tipo === "livello") {
    const delta = limita(intero(c.delta), -1, 1);
    if (!delta) return;
    pg.livello = limita(pg.livello + delta, 1, 20);
    fatti.push({ chi: pg.nome, cosa: "livello", delta });
  } else if (["oggetto+", "oggetto-", "condizione+", "condizione-"].includes(tipo)) {
    const voce = testo(c.testo ?? c.id, 80);
    const elenco = tipo.startsWith("oggetto") ? pg.inventario : pg.condizioni;
    if (!voce) return;
    if (tipo.endsWith("+")) {
      if (elenco.length >= 60) return;
      elenco.push(voce);
    } else {
      const i = elenco.findIndex((x) => x.toLowerCase() === voce.toLowerCase());
      if (i < 0) return;
      elenco.splice(i, 1);
    }
    fatti.push({ chi: pg.nome, cosa: tipo, testo: voce });
  }
}

function aggiornaMemoria(p, voci) {
  for (const v of voci) {
    const nome = testo(v?.nome, 80);
    if (!nome) continue;
    const valido = TIPI_MEMORIA.includes(v.tipo);
    const tipo = valido ? v.tipo : "fatto";
    const esistente = p.memoria.find((m) => m.nome.toLowerCase() === nome.toLowerCase());
    const voce = esistente ?? { nome, tipo, testo: "", creata: p.round };
    if (testo(v.testo, 400)) voce.testo = testo(v.testo, 400);
    if (Number.isInteger(v.scadenza) && v.scadenza > 0) { voce.scadenza = limita(v.scadenza, 1, 200); voce.scaduta = false; }
    if (v.chiusa === true) voce.chiusa = true;
    if (valido) voce.tipo = tipo;
    if (!esistente && voce.testo && p.memoria.length < 500) p.memoria.push(voce);
  }
}

/** Effetti automatici dei tiri (Daggerheart: Speranza al PG o Paura al master; critico toglie Stress). */
export function applicaEffettiTiri(p, regole, tiri) {
  const fatti = [];
  for (const t of tiri) {
    for (const [id, delta] of Object.entries(t.effetti ?? {})) {
      if (id === "master") {
        for (const [mid, md] of Object.entries(delta)) applicaCambio(p, regole, { tipo: "master", id: mid, delta: md }, fatti);
      } else applicaCambio(p, regole, { tipo: "risorsa", giocatore: t.giocatore, id, delta }, fatti);
    }
  }
  return fatti;
}

/** Applica una risposta già letta. Restituisce i cambi davvero fatti, da mostrare sotto il racconto. */
export function applicaRisposta(p, regole, r) {
  const fatti = [];
  for (const c of r.cambi) applicaCambio(p, regole, c, fatti);
  aggiornaMemoria(p, r.memoria);
  if (r.combattimento !== null) p.combattimento = r.combattimento;
  if (r.nemici) {
    p.nemici = r.nemici.slice(0, 20).map((n) => {
      const pfMax = limita(intero(n?.pfMax ?? n?.pf), 1, 999);
      return { nome: testo(n?.nome, 60) || "?", pf: limita(intero(n?.pf), 0, pfMax), pfMax };
    }).filter((n) => n.pf > 0);
  }
  if (!p.combattimento) p.nemici = [];
  if (r.suggerimenti.length) {
    // Un'abilità che il sistema non conosce diventa "nessun tiro" invece di un tiro sull'attributo sbagliato.
    p.suggerimenti = r.suggerimenti.map((s) => (s.attributo && !regole.attributi.some((a) => a.id === s.attributo) ? { ...s, attributo: null } : s));
  }
  if (r.scena) p.scena = r.scena;
  p.entita ??= [];
  for (const e of r.entita) {
    const i = p.entita.findIndex((x) => x.nome.toLowerCase() === e.nome.toLowerCase());
    if (i >= 0) p.entita[i] = e; else if (p.entita.length < 300) p.entita.push(e);
  }
  if (r.mondo?.nome && !p.mondo.nome) p.mondo.nome = r.mondo.nome;
  if (r.mondo?.descrizione && !p.mondo.descrizione) p.mondo.descrizione = r.mondo.descrizione;
  return fatti;
}

/** A ogni round le missioni a tempo si avvicinano alla scadenza. */
export function avanzaScadenze(p) {
  for (const m of p.memoria) {
    if (m.chiusa || !(m.scadenza > 0)) continue;
    m.scadenza -= 1;
    if (m.scadenza === 0) m.scaduta = true;
  }
}
