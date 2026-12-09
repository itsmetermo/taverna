/* Taverna, creazione: la scelta della classe. Elenco con i nomi colorati, scheda con descrizione, PF,
   punti di forza e punti deboli; "Creane una tua" la fa inventare al master, "Rigenera" ne chiede un'altra. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { linguaCorrente, t } from "../i18n.js";
import { testo } from "../sistemi.js";

const COLORI = ["#c9c9c9", "#c7a6f5", "#7fd3ef", "#8fe0a6", "#f2a7c3", "#f2dc7a", "#f2b37a"];

function forzeDeboli(classe, regole) {
  const valori = regole.attributi.map((a) => ({ nome: testo(a.nome), v: classe.attributi[a.id] ?? a.iniziale, base: a.iniziale }))
    .sort((a, b) => (b.v - b.base) - (a.v - a.base));
  const segno = (x) => (["d20", "dualita", "fate"].includes(regole.meccanica) && x > 0 ? `+${x}` : String(x).replace("-", "−"));
  const riga = (x, classe) => el("p", {}, el("span", {}, x.nome), el("span", { class: classe }, segno(x.v)));
  return el("div", { class: "tv-forze" },
    el("div", {}, el("h4", {}, t("taverna.crea.forze")), valori.slice(0, 3).map((x) => riga(x, "su"))),
    el("div", {}, el("h4", {}, t("taverna.crea.deboli")), valori.slice(-3).reverse().map((x) => riga(x, "giu"))));
}

/** Passo "classe". stato.classe è la scelta; aggiorna() ridisegna il piede (Continua abilitato o no). */
export function passoClasse(stato, aggiorna) {
  const { regole } = stato;
  const pf = regole.risorse.find((r) => r.id === "pf" || r.id === "salute") ?? regole.risorse[0];
  const box = el("div");
  let aperto = !stato.classe;
  let inCorso = false;
  let errore = "";

  async function inventa() {
    if (inCorso) return;
    inCorso = true;
    errore = "";
    disegna();
    try {
      stato.classe = await api.post("/api/taverna-classe", { sistema: regole.id, descrizione: stato.idea ?? "",
        mondo: stato.nuovoMondo ? stato.tema ?? "" : `${testo(stato.mondo.nome)}: ${testo(stato.mondo.descrizione)}`, lingua: linguaCorrente() });
    } catch (e) {
      errore = e.message;
    } finally {
      inCorso = false;
      disegna();
      aggiorna();
    }
  }

  function scegli(c) {
    stato.classe = c;
    aperto = false;
    disegna();
    aggiorna();
  }

  function disegna() {
    const c = stato.classe;
    const colore = (i) => COLORI[i % COLORI.length];
    const indice = c ? regole.classi.findIndex((x) => x.id === c.id) : -1;
    const tendina = el("button", { class: "tv-tendina", type: "button", "aria-expanded": String(aperto), id: "tv-tendina",
      style: `color:${c?.propria ? "#f2b37a" : colore(indice)}`, onclick: () => { aperto = !aperto; disegna(); } },
      el("span", {}, c ? (c.propria ? c.nome : testo(c.nome)) : t("taverna.crea.scegli_classe")), el("span", { "aria-hidden": "true" }, aperto ? "⌃" : "⌄"));
    const elenco = aperto ? el("div", { class: "tv-elenco-classi", role: "listbox" },
      regole.classi.map((x, i) => el("button", { type: "button", role: "option", "aria-selected": String(c?.id === x.id),
        "data-classe": x.id, style: `color:${colore(i)}`, onclick: () => scegli(x) }, testo(x.nome))),
      el("button", { type: "button", class: "tv-tua", id: "tv-classe-tua", style: "color:#f2b37a",
        onclick: () => { stato.classe = null; stato.creaPropria = true; aperto = false; disegna(); aggiorna(); } }, t("taverna.crea.creane_una"))) : null;
    const idea = stato.creaPropria && !c ? el("div", {},
      el("div", { class: "tv-etichetta" }, el("span", { class: "tv-maiusc" }, t("taverna.crea.idea_classe"))),
      el("textarea", { class: "tv-campo", id: "tv-idea-classe", maxlength: 250, placeholder: t("taverna.crea.idea_esempio"),
        oninput: (e) => { stato.idea = e.target.value; } }, stato.idea ?? ""),
      el("p", {}, el("button", { class: "tv-btn tv-scelto", type: "button", id: "tv-inventa", disabled: inCorso, onclick: inventa },
        inCorso ? t("taverna.pensa") : `✦ ${t("taverna.crea.inventa")}`))) : null;
    const dettaglio = c ? el("div", { class: "tv-dettaglio", id: "tv-dettaglio-classe" },
      el("div", { class: "tv-desc" },
        el("div", {}, el("p", {}, c.propria ? c.concetto : testo(c.concetto)),
          pf ? el("span", { class: "tv-pill pf" }, `${testo(pf.nome)} ${pf.max}`) : null,
          el("span", { class: "tv-pill" }, c.propria ? t("taverna.crea.tua_classe") : stato.nuovoMondo ? t("taverna.crea.tuo_mondo") : testo(stato.mondo.nome))),
        c.propria ? el("button", { class: "tv-rigenera", type: "button", id: "tv-rigenera", disabled: inCorso, onclick: inventa },
          inCorso ? "…" : t("taverna.crea.rigenera")) : null),
      forzeDeboli(c, regole)) : null;
    box.replaceChildren(...[tendina, elenco, idea, errore ? el("p", { class: "tv-errore", role: "alert" }, errore) : null, dettaglio].filter(Boolean));
  }
  disegna();
  return el("div", {},
    el("h1", {}, t("taverna.crea.classe_titolo")),
    el("p", { class: "tv-sotto" }, t("taverna.crea.classe_sotto", { nome: stato.nome })),
    box);
}
