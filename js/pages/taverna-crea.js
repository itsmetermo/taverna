/* Taverna, creazione a schermate: mondo → personaggio → nome → aspetto → origine → compagno → classe → benvenuto.
   Una domanda per schermata, barra di avanzamento in alto, "Continua" in basso. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { linguaCorrente, t } from "../i18n.js";
import { elenco as elencoSistemi, testo } from "../sistemi.js";
import { risorsa } from "../risorse.js";
import { carica as caricaRegole } from "../taverna/regole.js";
import { scriviRitratto } from "../taverna/ritratto.js";
import { immagine, descrizioneRitratto, impostaSicuro } from "../taverna/immagini.js";
import { passoClasse } from "./taverna-classe.js";

const PASSI = ["mondo", "personaggio", "nome", "descrivi", "origine", "compagno", "classe"];
const caso = (v) => v[Math.floor(Math.random() * v.length)];

async function mondiPronti() {
  const r = await fetch(risorsa("/sistemi/taverna/mondi.json"));
  if (!r.ok) throw new Error("Mondi non trovati");
  return r.json();
}

/** Mondo creato dal giocatore in forma uguale a quelli pronti. */
const mondoProprio = (m) => ({ id: `mio-${m.id}`, sistema: m.sistema, nome: m.nome, descrizione: m.descrizione, partenza: m.partenza,
  stile: m.stile || "fantasy painting", immagine: m.immagine || `${m.tema || m.descrizione}, landscape, fantasy painting`, proprio: true });

function campoTesto(stato, chiave, { max = 250, righe = false, placeholder = "", id }) {
  const conta = el("span", { class: "tv-maiusc" }, `${(stato[chiave] ?? "").length}/${max}`);
  const c = el(righe ? "textarea" : "input", { class: "tv-campo", id, maxlength: max, placeholder,
    oninput: (e) => { stato[chiave] = e.target.value; conta.textContent = `${e.target.value.length}/${max}`; stato.aggiorna(); } });
  c.value = stato[chiave] ?? "";
  return { campo: c, conta };
}

function scelte(opzioni, valore, cambia) {
  return el("div", { class: "tv-riga", role: "group" }, opzioni.map(([v, testoBtn]) => el("button", { class: "tv-btn", type: "button",
    "aria-pressed": String(valore === v), "data-valore": v, onclick: (e) => {
      e.currentTarget.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      cambia(v);
    } }, testoBtn)));
}

const PASSO = {
  mondo(stato) {
    const eroe = el("div", { class: "tv-eroe" });
    const griglia = el("div", { class: "tv-griglia" });
    const scheda = (nome, attiva) => el("button", { class: "tv-btn", type: "button", "aria-pressed": String(attiva),
      onclick: () => { stato.scheda = nome; stato.ridisegna(); } }, t(`taverna.crea.${nome}`));
    // I mondi pronti adatti alla fascia scelta (Bambini, Ragazzi, Adulti); i propri sempre.
    const voci = stato.scheda === "tuoi" ? stato.mondiTuoi : stato.mondi.filter((m) => !m.fasce || m.fasce.includes(stato.contenuti));
    const disegnaEroe = () => {
      const m = stato.mondo;
      if (stato.nuovoMondo) {
        eroe.replaceChildren(el("div", { style: "padding:22px" }, el("h2", {}, t("taverna.crea.tuo_mondo")),
          el("textarea", { class: "tv-campo", id: "tv-tema", maxlength: 600, placeholder: t("taverna.tema_esempio"),
            oninput: (e) => { stato.tema = e.target.value; stato.aggiorna(); } }, stato.tema ?? ""),
          el("label", { class: "tv-maiusc", for: "tv-sistema", style: "display:block;margin:14px 0 6px" }, t("taverna.sistema")),
          el("select", { class: "tv-campo", id: "tv-sistema", onchange: (e) => { stato.sistemaProprio = e.target.value; } },
            stato.sistemi.map((s) => el("option", { value: s.id, selected: s.id === (stato.sistemaProprio ?? "generico") }, testo(s.nome))))));
        eroe.style.aspectRatio = "auto";
        return;
      }
      eroe.style.aspectRatio = "";
      // Stessa misura di eroe e miniatura: una sola immagine per mondo. I mondi pronti hanno la copertina nell'app.
      eroe.replaceChildren(immagine(m.immagine, { alt: "", larghezza: 768, altezza: 840, statica: m.copertina }),
        el("div", { class: "tv-velo" }, el("h2", {}, testo(m.nome)), el("p", {}, testo(m.descrizione))));
    };
    griglia.replaceChildren(...voci.map((m, i) => el("button", { class: "tv-carta", type: "button", "aria-pressed": String(!stato.nuovoMondo && stato.mondo?.id === m.id),
      "data-mondo": m.id, onclick: () => { stato.mondo = m; stato.nuovoMondo = false; stato.ridisegna(); } },
      immagine(m.immagine, { alt: "", larghezza: 768, altezza: 840, genera: false, statica: m.copertina }), el("span", { class: "tv-num" }, String(i + 1)),
      !stato.nuovoMondo && stato.mondo?.id === m.id ? el("span", { class: "tv-badge" }, t("taverna.crea.scelto")) : null,
      el("span", { class: "tv-nome" }, testo(m.nome)))),
      el("button", { class: "tv-carta", type: "button", id: "tv-crea-mondo", "aria-pressed": String(Boolean(stato.nuovoMondo)),
        onclick: () => { stato.nuovoMondo = true; stato.ridisegna(); } },
        el("span", { class: "tv-num" }, String(voci.length + 1)), el("span", { class: "tv-nome" }, t("taverna.crea.crea_mondo"))));
    disegnaEroe();
    const esplicito = el("label", { class: "riga spunta", hidden: stato.contenuti !== "adulti" },
      el("input", { type: "checkbox", id: "tv-esplicito", checked: Boolean(stato.esplicito), onchange: (e) => { stato.esplicito = e.target.checked; } }),
      el("span", {}, t("taverna.livello_contenuti.esplicito")));
    const livelli = el("div", { class: "tv-livelli", role: "radiogroup", "aria-label": t("taverna.livello_contenuti.titolo") },
      ...["bambini", "ragazzi", "adulti"].map((c) => el("button", { type: "button", class: "tv-livello", "data-livello": c, role: "radio",
        "aria-checked": String(stato.contenuti === c), onclick: () => {
          stato.contenuti = c;
          impostaSicuro(c !== "adulti");
          if (c !== "adulti") stato.esplicito = false;
          if (!stato.mondi.find((m) => m.id === stato.mondo?.id)?.fasce?.includes(c) && !stato.mondo?.proprio) stato.mondo = stato.mondi.find((m) => m.fasce?.includes(c)) ?? stato.mondo;
          stato.ridisegna();
        } }, el("strong", {}, t(`taverna.livello_contenuti.${c}`)), el("span", {}, t(`taverna.livello_contenuti.${c}_aiuto`)))));
    return el("div", {}, eroe,
      el("p", { class: "tv-maiusc" }, t("taverna.livello_contenuti.titolo")), livelli, esplicito,
      el("div", { class: "tv-schede" }, scheda("principali", stato.scheda !== "tuoi"), scheda("tuoi", stato.scheda === "tuoi")),
      griglia,
      el("details", { class: "tv-opzioni" }, el("summary", {}, t("taverna.crea.opzioni")),
        el("label", { for: "tv-modalita" }, t("taverna.regole")),
        el("select", { class: "tv-campo", id: "tv-modalita", onchange: (e) => { stato.modalita = e.target.value; } },
          ["semplificate", "complete"].map((m) => el("option", { value: m, selected: stato.modalita === m }, t(`taverna.modalita.${m}`)))),
        el("label", { for: "tv-limiti" }, t("taverna.limiti")),
        el("input", { class: "tv-campo", id: "tv-limiti", value: stato.limiti ?? "", placeholder: t("taverna.limiti_esempio"), oninput: (e) => { stato.limiti = e.target.value; } }),
        el("label", { for: "tv-veli" }, t("taverna.veli")),
        el("input", { class: "tv-campo", id: "tv-veli", value: stato.veli ?? "", placeholder: t("taverna.veli_esempio"), oninput: (e) => { stato.veli = e.target.value; } })));
  },
  personaggio(stato) {
    return el("div", {},
      el("h1", {}, t("taverna.crea.personaggio_titolo")),
      el("button", { class: "tv-nuovo", type: "button", id: "tv-nuovo-pg", onclick: () => { Object.assign(stato, { pgSalvato: null }); stato.vai(2); } },
        el("span", { class: "tv-piu" }, "+"), el("span", {}, t("taverna.crea.nuovo_pg")), el("span", { class: "tv-consigliato" }, t("taverna.crea.consigliato"))),
      stato.salvati.length ? [el("div", { class: "tv-divisore" }, el("span", { class: "tv-maiusc" }, t("taverna.crea.tuoi_pg"))),
        el("div", { class: "tv-ritratti" }, stato.salvati.map((g) => el("button", { class: "tv-ritratto", type: "button", "data-pg": g.nome,
          onclick: () => {
            Object.assign(stato, { pgSalvato: g, nome: g.nome, genere: g.genere, aspetto: g.aspetto, storia: g.storia, ritratto: g.ritratto,
              compagno: g.compagno ?? { tipo: "nessuno" } });
            stato.vai(PASSI.indexOf("classe"));
          } }, immagine(g.ritratto || descrizioneRitratto(g), { alt: "", iniziali: g.nome.slice(0, 2), genera: false }),
          el("span", {}, g.nome, el("small", {}, g.classe?.nome ?? "")))))] : null);
  },
  nome(stato) {
    const { campo } = campoTesto(stato, "nome", { max: 40, placeholder: t("taverna.crea.scrivi_nome"), id: "tv-nome" });
    return el("div", {}, el("h1", {}, t("taverna.crea.nome_titolo")), el("p", { class: "tv-sotto" }, t("taverna.crea.nome_sotto")),
      el("div", { class: "tv-riga", style: "flex-wrap:nowrap" }, campo,
        el("button", { class: "tv-btn", type: "button", id: "tv-nome-caso", "aria-label": t("taverna.casuale"),
          onclick: () => { stato.nome = caso(stato.regole.nomi.length ? stato.regole.nomi : ["Ash"]); campo.value = stato.nome; stato.aggiorna(); } }, "🎲")));
  },
  descrivi(stato) {
    const { campo, conta } = campoTesto(stato, "aspetto", { righe: true, placeholder: t("taverna.crea.aspetto_esempio"), id: "tv-aspetto" });
    return el("div", {}, el("h1", {}, t("taverna.crea.descrivi_titolo", { nome: stato.nome })), el("p", { class: "tv-sotto" }, t("taverna.crea.descrivi_sotto")),
      el("div", { class: "tv-etichetta" }, el("span", { class: "tv-maiusc" }, t("taverna.crea.genere"))),
      scelte([["uomo", t("taverna.crea.uomo")], ["donna", t("taverna.crea.donna")]], stato.genere, (v) => { stato.genere = v; stato.aggiorna(); }),
      el("div", { class: "tv-etichetta" }, el("span", { class: "tv-maiusc" }, t("taverna.aspetto")), conta), campo);
  },
  origine(stato) {
    const { campo } = campoTesto(stato, "storia", { max: 1000, righe: true, placeholder: t("taverna.crea.origine_esempio"), id: "tv-storia-pg" });
    return el("div", {}, el("h1", {}, t("taverna.crea.origine_titolo", { nome: stato.nome })), el("p", { class: "tv-sotto" }, t("taverna.crea.origine_sotto")), campo);
  },
  compagno(stato) {
    stato.compagno ??= { tipo: "persona" };
    const dettagli = el("div", { hidden: stato.compagno.tipo === "nessuno" });
    const nome = el("input", { class: "tv-campo", id: "tv-compagno-nome", maxlength: 40, placeholder: t("taverna.crea.scrivi_nome"), value: stato.compagno.nome ?? "",
      oninput: (e) => { stato.compagno.nome = e.target.value; stato.aggiorna(); } });
    const chi = el("textarea", { class: "tv-campo", id: "tv-compagno-chi", maxlength: 250, placeholder: t("taverna.crea.compagno_esempio"),
      oninput: (e) => { stato.compagno.descrizione = e.target.value; } }, stato.compagno.descrizione ?? "");
    dettagli.append(el("div", { class: "tv-etichetta" }, el("span", { class: "tv-maiusc" }, t("taverna.nome_pg"))), nome,
      el("div", { class: "tv-etichetta" }, el("span", { class: "tv-maiusc" }, t("taverna.crea.chi_e"))), chi);
    return el("div", {}, el("h1", {}, t("taverna.crea.compagno_titolo")),
      scelte([["persona", t("taverna.crea.persona")], ["animale", t("taverna.crea.animale")], ["nessuno", t("taverna.crea.lupo")]], stato.compagno.tipo,
        (v) => { stato.compagno.tipo = v; dettagli.hidden = v === "nessuno"; stato.aggiorna(); }),
      dettagli);
  },
  classe: (stato) => passoClasse(stato, () => stato.aggiorna()),
};

const pronto = (stato) => ({
  mondo: stato.nuovoMondo ? Boolean(stato.tema?.trim()) : Boolean(stato.mondo),
  personaggio: false,
  nome: Boolean(stato.nome?.trim()),
  descrivi: Boolean(stato.genere),
  origine: true,
  compagno: stato.compagno?.tipo === "nessuno" || Boolean(stato.compagno?.nome?.trim()),
  classe: Boolean(stato.classe),
}[PASSI[stato.passo]]);

export default async function crea(main) {
  const [mondi, tuoi, salvati, sistemi] = await Promise.all([mondiPronti(), api.get("/api/taverna-mondi"), api.get("/api/taverna-personaggi"), elencoSistemi()]);
  const stato = { passo: 0, mondi, mondiTuoi: tuoi.map(mondoProprio), salvati, sistemi, mondo: mondi[0], contenuti: "ragazzi", esplicito: false, modalita: "semplificate" };
  impostaSicuro(true); // si parte da Ragazzi: immagini col filtro
  const root = el("div", { class: "tv tv-crea" });
  const continua = el("button", { class: "tv-continua", type: "button", id: "tv-continua", onclick: () => avanti() });
  stato.aggiorna = () => {
    continua.disabled = !pronto(stato);
    continua.textContent = PASSI[stato.passo] === "classe" ? `${t("taverna.crea.inizia")} →` : `${t("taverna.crea.continua")} →`;
  };
  stato.vai = (n) => { stato.passo = n; stato.ridisegna(); window.scrollTo(0, 0); };
  stato.ridisegna = async () => {
    const regole = await caricaRegole(sistemaScelto());
    if (stato.regole && stato.regole !== regole) stato.classe = null; // le classi cambiano con il sistema del mondo
    stato.regole = regole;
    const barra = el("div", { class: "tv-avanzamento" },
      el("button", { type: "button", "aria-label": t("taverna.crea.indietro"), onclick: () => (stato.passo ? stato.vai(stato.passo === 2 && !stato.salvati.length ? 0 : stato.passo - 1) : (location.hash = "#/taverna")) }, "←"),
      el("div", { class: "tv-barra" }, el("span", { style: `width:${Math.round(((stato.passo + 1) / PASSI.length) * 100)}%` })));
    root.replaceChildren(el("div", { class: "tv-colonna" }, barra, PASSO[PASSI[stato.passo]](stato)),
      ...(PASSI[stato.passo] === "personaggio" ? [] : [el("div", { class: "tv-piede" }, continua)]));
    stato.aggiorna();
    root.querySelector("input.tv-campo, textarea.tv-campo")?.focus({ preventScroll: true });
  };
  const sistemaScelto = () => (stato.nuovoMondo ? stato.sistemaProprio ?? "generico" : stato.mondo.sistema);

  async function avanti() {
    if (!pronto(stato)) return;
    if (stato.passo < PASSI.length - 1) return stato.vai(stato.passo === 0 && !stato.salvati.length ? 2 : stato.passo + 1);
    await benvenuto();
  }

  async function benvenuto() {
    const mondo = stato.nuovoMondo ? mondoProprio({ id: "nuovo", sistema: sistemaScelto(), nome: "", descrizione: stato.tema.trim(), tema: stato.tema.trim() }) : stato.mondo;
    const classe = { nome: stato.classe.propria ? stato.classe.nome : testo(stato.classe.nome), descrizione: stato.classe.propria ? stato.classe.concetto : testo(stato.classe.concetto) };
    const pg = { nome: stato.nome.trim(), genere: stato.genere, aspetto: stato.aspetto ?? "", storia: stato.storia ?? "", classe,
      concetto: classe.descrizione, attributi: stato.classe.attributi };
    root.replaceChildren(el("div", { class: "tv-benvenuto" }, el("p", { class: "tv-sotto" }, t("taverna.ritratto.scrivo"))));
    pg.ritratto = stato.pgSalvato?.ritratto || await scriviRitratto(pg, mondo.stile);
    const compagno = stato.compagno?.tipo === "nessuno" ? null : stato.compagno;
    const nomeMondo = testo(mondo.nome) || t("taverna.crea.tuo_mondo");
    root.replaceChildren(el("div", { class: "tv-benvenuto" }, immagine(pg.ritratto, { alt: "", iniziali: pg.nome.slice(0, 2) }),
      el("h1", {}, t("taverna.crea.benvenuto", { mondo: nomeMondo, nome: pg.nome }))));
    try {
      const sistema = stato.sistemi.find((s) => s.id === mondo.sistema);
      const [p] = await Promise.all([api.post("/api/taverna", {
        nome: `${nomeMondo} · ${pg.nome}`, sistema: mondo.sistema, sistemaNome: testo(sistema?.nome), modalita: stato.modalita, lingua: linguaCorrente(),
        contenuti: stato.contenuti, esplicito: Boolean(stato.esplicito), maggiorenni: Boolean(stato.esplicito), limiti: stato.limiti, veli: stato.veli,
        tema: mondo.proprio ? stato.tema ?? testo(mondo.descrizione) : "", mondoNome: testo(mondo.nome), mondo: testo(mondo.descrizione), mondoId: mondo.id,
        partenza: testo(mondo.partenza), stile: mondo.stile, immagine: mondo.immagine, compagno, giocatori: [pg],
      }), new Promise((ok) => setTimeout(ok, 1800))]);
      await api.post("/api/taverna-personaggi", { ...pg, compagno }).catch((e) => console.warn("Personaggio non salvato", e));
      if (stato.nuovoMondo) await api.post("/api/taverna-mondi", { nome: stato.tema.trim().slice(0, 40), descrizione: stato.tema.trim(), tema: stato.tema.trim(), sistema: mondo.sistema })
        .catch((e) => console.warn("Mondo non salvato", e));
      location.hash = `#/taverna?id=${p.id}&avvia=1`;
    } catch (e) {
      root.append(el("div", { class: "tv-colonna" }, el("p", { class: "tv-errore", role: "alert" }, e.message),
        el("button", { class: "tv-btn", type: "button", onclick: () => stato.vai(PASSI.length - 1) }, t("taverna.crea.indietro"))));
    }
  }

  main.append(root);
  await stato.ridisegna();
}
