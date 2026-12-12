/* Taverna: il racconto come un libro. Intestazioni di scena, paragrafi con i nomi colorati, mosse dei giocatori,
   immagini create con "Vedi". Ogni blocco ha un menu: Modifica il testo e, alla fine di un turno, Torna qui.
   Sull'ultima risposta del master, se è stata rifatta, le versioni da sfogliare (◀ ▶). */
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { testo as tx } from "../sistemi.js";
import { puntiDiRitorno } from "../taverna/turni.js";
import { nomiDaColorare, paragrafi, intestazioneScena, mossa, cambi } from "./taverna-testo.js";

/** Sostituisce il contenuto del blocco con una casella di testo; salva(testo) restituisce una promessa. */
function modificaInLinea(blocco, iniziale, salva) {
  const casella = el("textarea", { class: "tv-campo tv-modifica", rows: 6 });
  casella.value = iniziale;
  const prima = [...blocco.childNodes];
  const chiudi = () => blocco.replaceChildren(...prima);
  const ok = el("button", { type: "button", class: "tv-btn", onclick: async () => {
    ok.disabled = true;
    try {
      await salva(casella.value);
    } catch (e) {
      ok.disabled = false;
      blocco.querySelector(".tv-errore")?.remove();
      blocco.append(el("p", { class: "tv-errore", role: "alert" }, e.message));
    }
  } }, t("taverna.racconto.salva"));
  blocco.replaceChildren(casella, el("div", { class: "tv-azioni-modifica" }, ok,
    el("button", { type: "button", class: "tv-btn tv-secondario", onclick: chiudi }, t("taverna.racconto.annulla"))));
  casella.focus();
}

function menu(voci) {
  const elenco = el("div", { class: "tv-menu-blocco", hidden: true }, ...voci.map(([testo, fn]) =>
    el("button", { type: "button", onclick: () => { elenco.hidden = true; fn(); } }, testo)));
  const tasto = el("button", { type: "button", class: "tv-tre-punti", "aria-label": t("taverna.racconto.menu"),
    onclick: () => { elenco.hidden = !elenco.hidden; } }, "⋯");
  return el("div", { class: "tv-menu" }, tasto, elenco);
}

function versioni(p, azioni) {
  const u = p.ultimoMaster;
  const n = u?.versioni?.length ?? 0;
  if (n < 2) return null;
  const k = u.scelta;
  return el("div", { class: "tv-versioni", role: "group", "aria-label": t("taverna.racconto.versioni") },
    el("button", { type: "button", disabled: k <= 0, "aria-label": t("taverna.racconto.precedente"), onclick: () => azioni.versione(k - 1) }, "◀"),
    el("span", {}, `${k + 1}/${n}`),
    el("button", { type: "button", disabled: k >= n - 1, "aria-label": t("taverna.racconto.successiva"), onclick: () => azioni.versione(k + 1) }, "▶"));
}

/**
 * Nodi del racconto. azioni: { modifica(i, testo, giocatore), torna(i), versione(k), figura(v, i), occupato }.
 */
export function racconto(p, regole, azioni) {
  const nomi = nomiDaColorare(p);
  const ritorni = puntiDiRitorno(p);
  const ultimoMaster = p.storia.reduce((u, v, i) => (v.tipo === "master" ? i : u), -1);
  const pezzi = [];
  let scena = "";
  p.storia.forEach((v, i) => {
    if (v.tipo === "master") {
      const chiave = v.scena ? `${v.scena.titolo}|${v.scena.luogo}|${v.scena.momento}` : "";
      if (v.scena && chiave !== scena) { pezzi.push(intestazioneScena(v.scena, p.mondo.nome)); scena = chiave; }
      const blocco = el("div", { class: "tv-blocco", "data-i": String(i) });
      const voci = [[`✎ ${t("taverna.racconto.modifica")}`, () => modificaInLinea(testoBlocco, v.testo, (x) => azioni.modifica(i, x))]];
      if (ritorni.has(i) && ritorni.get(i) < p.storia.length - 1) voci.push([`⤺ ${t("taverna.racconto.torna")}`, () => azioni.torna(ritorni.get(i))]);
      const testoBlocco = el("div", { class: "tv-testo-blocco" }, ...paragrafi(v.testo, nomi));
      blocco.append(...[azioni.occupato ? null : menu(voci), testoBlocco, cambi(v.cambi, regole), i === ultimoMaster ? versioni(p, azioni) : null].filter(Boolean));
      pezzi.push(blocco);
    } else if (v.tipo === "azioni") {
      const tiri = p.storia.slice(i + 1).find((x) => x.tipo === "tiri" && x.round === v.round)?.tiri ?? [];
      for (const [nome, azione] of Object.entries(v.azioni)) {
        const modo = v.modi?.[nome];
        const testoMossa = modo === "di" ? `«${azione}»` : azione;
        const nodo = mossa(nome, testoMossa, p, tiri.find((x) => x.giocatore === nome), regole);
        if (modo) nodo.classList.add(`tv-mossa-${modo}`);
        const blocco = el("div", { class: "tv-blocco tv-blocco-mossa", "data-i": String(i) }, nodo);
        if (!azioni.occupato) blocco.prepend(menu([[`✎ ${t("taverna.racconto.modifica")}`, () => modificaInLinea(blocco, azione, (x) => azioni.modifica(i, x, nome))]]));
        pezzi.push(blocco);
      }
    } else if (v.tipo === "tiri") {
      pezzi.push(cambi(v.cambi, regole));
    } else if (v.tipo === "immagine") {
      pezzi.push(azioni.figura(v, i));
    }
  });
  return pezzi.filter(Boolean);
}

/** Bottoni delle azioni proposte (la prima con un tiro mostra l'abilità). */
export function proposte(p, regole, pg, scegli, nomiInTesto) {
  return el("ol", { class: "tv-proposte" }, p.suggerimenti.map((s, n) => el("li", {},
    el("button", { class: `tv-proposta${s.attributo ? "" : " senza-tiro"}`, type: "button", onclick: () => scegli(s, pg) },
      el("span", { class: "tv-n" }, String(n + 1)),
      el("span", {}, el("b", {}, s.abilita || (s.attributo ? tx(regole.attributi.find((a) => a.id === s.attributo)?.nome) : t("taverna.nessun_tiro"))),
        nomiInTesto(s.testo))))));
}
