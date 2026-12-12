/* Taverna: schede del mondo, come le Story Cards di AI Dungeon.
   Una scheda entra nel contesto del master solo quando una sua parola chiave (innesco) compare nelle ultime voci della storia.
   Le schede fissate entrano sempre. Le voci di memoria del master (PNG, luoghi, fatti) valgono come schede automatiche
   con il nome come innesco; missioni e reputazione aperte entrano sempre. */

export const TIPI_SCHEDA = ["personaggio", "luogo", "fazione", "oggetto", "creatura", "altro"];
export const MAX_SCHEDE = 300;
const MAX_VOCE = 2000;
const MAX_INNESCHI = 100; // caratteri in tutto, come AI Dungeon
const CARATTERI_PER_VOCE_DI_STORIA = 400; // una voce di storia in più nella finestra ogni ~100 token di spazio

const testo = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Minuscole, senza accenti, apostrofi come spazi: "dell'Élfo" → "dell elfo". */
export const normalizza = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’`]/g, " ");

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Inneschi da una stringa separata da virgole (massimo 100 caratteri in tutto). */
export function leggiInneschi(v) {
  const grezzi = Array.isArray(v) ? v.join(",") : String(v ?? "");
  return [...new Set(grezzi.slice(0, MAX_INNESCHI).split(",").map((x) => normalizza(x).trim()).filter((x) => x.length >= 2))].slice(0, 12);
}

/** Una scheda del giocatore ripulita; restituisce null se manca la voce. */
export function schedaValida(d, id) {
  const nome = testo(d?.nome, 100);
  const voce = testo(d?.voce, MAX_VOCE);
  if (!voce && !nome) return null;
  const inneschi = leggiInneschi(d?.inneschi ?? nome);
  return { id, tipo: TIPI_SCHEDA.includes(d?.tipo) ? d.tipo : "altro", nome: nome || voce.slice(0, 40), voce,
    inneschi: inneschi.length ? inneschi : leggiInneschi(nome), note: testo(d?.note, 4000), fissata: d?.fissata === true };
}

/** L'innesco compare all'inizio di una parola: "lup" trova "lupo" e "lupi", non "salupo".
    In italiano i plurali cambiano l'ultima vocale: per inneschi lunghi (5+ lettere) la vocale finale si toglie,
    così "torre" trova anche "torri" e "spada" anche "spade". */
function trova(testoNorm, innesco) {
  const radice = innesco.length >= 5 && /[aeiou]$/.test(innesco) ? innesco.slice(0, -1) : innesco;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(radice)}`, "u").test(testoNorm);
}

/** Inneschi automatici di una voce di memoria: il nome intero e la prima parola se è un nome proprio. */
function inneschiMemoria(m) {
  const primo = m.nome.split(/\s+/)[0] ?? "";
  return leggiInneschi([m.nome, /^\p{Lu}/u.test(primo) && primo.length >= 4 ? primo : ""].filter(Boolean));
}

export const rigaMemoria = (m) => `- [${m.tipo}] ${m.nome}: ${m.testo}${m.scadenza > 0 ? ` (mancano ${m.scadenza} round)` : m.scaduta ? " (TEMPO SCADUTO: mostra le conseguenze)" : ""}`;
const rigaScheda = (s) => `- ${s.nome}: ${s.voce}`;

/** Quante voci di storia guardare per gli inneschi: almeno 4, di più quando c'è spazio. */
export const finestraInneschi = (spazio) => Math.max(4, Math.floor(spazio / CARATTERI_PER_VOCE_DI_STORIA));

/**
 * Righe di schede da mettere nel contesto entro "spazio" caratteri.
 * finestra: testi delle ultime voci di storia, dal più vecchio al più recente (l'azione in corso per ultima).
 * Priorità: fissate, missioni e reputazione aperte, poi schede col innesco più recente e con più inneschi trovati,
 * infine le ultime voci di memoria del master se resta spazio.
 */
export function schedeAttive(p, finestra, spazio) {
  const testi = finestra.map(normalizza);
  const candidate = [];
  for (const s of p.schede ?? []) if (s.voce) candidate.push({ riga: rigaScheda(s), inneschi: s.inneschi, fissata: s.fissata, chiave: `s${s.id}` });
  for (const m of p.memoria ?? []) {
    const sempre = !m.chiusa && (m.tipo === "missione" || m.tipo === "reputazione");
    candidate.push({ riga: rigaMemoria(m), inneschi: inneschiMemoria(m), sempre, chiave: `m${m.nome}`, creata: m.creata ?? 0 });
  }
  for (const c of candidate) {
    c.recente = Infinity;
    c.trovati = 0;
    for (const inn of c.inneschi ?? []) {
      for (let i = testi.length - 1; i >= 0; i--) {
        if (!trova(testi[i], inn)) continue;
        c.trovati += 1;
        c.recente = Math.min(c.recente, testi.length - 1 - i);
        break;
      }
    }
  }
  const ordine = (c) => (c.fissata ? 0 : c.sempre ? 1 : c.trovati ? 2 : 3);
  candidate.sort((a, b) => ordine(a) - ordine(b) || a.recente - b.recente || b.trovati - a.trovati || (b.creata ?? 0) - (a.creata ?? 0));
  const scelte = [];
  let usato = 0;
  let extra = 0;
  for (const c of candidate) {
    if (ordine(c) === 3 && (!c.chiave.startsWith("m") || extra >= 10)) continue; // non attivate: solo le ultime note del master
    if (usato + c.riga.length + 1 > spazio && scelte.length) continue;
    if (ordine(c) === 3) extra += 1;
    scelte.push(c);
    usato += c.riga.length + 1;
  }
  return scelte.map((c) => ({ riga: c.riga, perche: c.fissata ? "fissata" : c.sempre ? "sempre" : c.trovati ? "innesco" : "recente" }));
}
