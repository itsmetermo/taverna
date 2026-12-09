/* Taverna: il tavolo di gioco. Un racconto che scorre come un libro, tre azioni proposte con l'abilità,
   il dado da trascinare quando serve un tiro e una casella per scrivere l'azione a mano. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { linguaCorrente, t } from "../i18n.js";
import { testo as tx } from "../sistemi.js";
import { carica as caricaRegole } from "../taverna/regole.js";
import { anteprima } from "../taverna/dadi.js";
import { immagine, descrizioneRitratto } from "../taverna/immagini.js";
import * as voce from "../taverna/voce.js";
import { nomiDaColorare, paragrafi, intestazioneScena, mossa, cambi } from "./taverna-testo.js";
import { lancioDado } from "./taverna-dado.js";
import { apriScheda } from "./taverna-scheda.js";

const CHIAVE_VOCE = "tv_voce";

export default async function partita(main, id, avviaSubito = false) {
  let p = await api.get(`/api/taverna/${id}`);
  const regole = await caricaRegole(p.sistema);
  let occupato = false;
  let errore = "";
  let lettoFinoA = p.storia.length;
  let voceAccesa = (() => { try { return localStorage.getItem(CHIAVE_VOCE) === "1"; } catch { return false; } })();

  const pgDiTurno = () => p.giocatori[p.round % p.giocatori.length];
  const storia = el("div", { class: "tv-storia", id: "tv-storia" });
  const area = el("textarea", { rows: 1, id: "tv-azione", placeholder: t("taverna.scrivi_azione"),
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); invia(); } } });
  const tastoInvia = el("button", { type: "button", id: "tv-invia", "aria-label": t("taverna.invia"), onclick: () => invia() }, "↑");
  const piede = el("div", { class: "tv-piede" },
    el("div", {}, el("div", { class: "tv-scrivi" }, area, tastoInvia), el("p", { class: "tv-avviso-ia" }, t("taverna.avviso_ia"))));
  const ritratto = el("button", { class: "tv-icona", type: "button", id: "tv-scheda", "aria-label": t("taverna.scheda"),
    onclick: () => apriScheda(p, regole) });
  const altoparlante = voce.disponibile() ? el("button", { class: "tv-icona tv-muto", type: "button", id: "tv-voce",
    "aria-pressed": String(voceAccesa), "aria-label": t("taverna.voce"),
    onclick: () => {
      voce.sblocca();
      voceAccesa = !voceAccesa;
      try { localStorage.setItem(CHIAVE_VOCE, voceAccesa ? "1" : "0"); } catch { /* resta solo per questa visita */ }
      altoparlante.setAttribute("aria-pressed", String(voceAccesa));
      altoparlante.textContent = voceAccesa ? "🔊" : "🔈";
      if (voceAccesa) leggiUltimo(); else voce.ferma();
    } }, voceAccesa ? "🔊" : "🔈") : null;

  function leggiUltimo() {
    const ultimo = [...p.storia].reverse().find((v) => v.tipo === "master");
    if (ultimo) voce.leggi(ultimo.testo, linguaCorrente(), () => voceAccesa);
  }

  /** Testo di una proposta con i nomi colorati (senza il paragrafo intorno). */
  const nomiInTesto = (s) => [...(paragrafi(s, nomiDaColorare(p))[0]?.childNodes ?? [s])];

  function disegnaStoria() {
    const nomi = nomiDaColorare(p);
    const pezzi = [];
    let scena = "";
    p.storia.forEach((v, i) => {
      if (v.tipo === "master") {
        const chiave = v.scena ? `${v.scena.titolo}|${v.scena.luogo}|${v.scena.momento}` : "";
        if (v.scena && chiave !== scena) { pezzi.push(intestazioneScena(v.scena, p.mondo.nome)); scena = chiave; }
        pezzi.push(...paragrafi(v.testo, nomi), cambi(v.cambi, regole));
      } else if (v.tipo === "azioni") {
        const tiri = p.storia.slice(i + 1).find((x) => x.tipo === "tiri" && x.round === v.round)?.tiri ?? [];
        for (const [nome, azione] of Object.entries(v.azioni)) pezzi.push(mossa(nome, azione, p, tiri.find((x) => x.giocatore === nome), regole));
      } else if (v.tipo === "tiri") {
        pezzi.push(cambi(v.cambi, regole));
      }
    });
    if (occupato) pezzi.push(el("p", { class: "tv-pensa" }, t("taverna.pensa")));
    if (errore) pezzi.push(el("p", { class: "tv-errore", role: "alert", id: "tv-errore" }, errore));
    if (!occupato && !p.iniziata) {
      pezzi.push(el("button", { class: "tv-btn", type: "button", id: "tv-comincia", onclick: () => passo("inizio") }, t("taverna.comincia")));
    } else if (!occupato && p.inSospeso) {
      pezzi.push(el("button", { class: "tv-btn", type: "button", id: "tv-riprova", onclick: () => passo("round", {}) }, t("taverna.riprova")));
    } else if (!occupato && p.tiriInAttesa?.some((x) => !x.risultato)) {
      pezzi.push(el("button", { class: "tv-btn", type: "button", id: "tv-lancia", onclick: () => lanciaInAttesa() }, `🎲 ${t("taverna.dado.lancia")}`));
    } else if (!occupato && p.iniziata && p.suggerimenti.length) {
      const pg = pgDiTurno();
      pezzi.push(el("ol", { class: "tv-proposte" }, p.suggerimenti.map((s, n) => el("li", {},
        el("button", { class: `tv-proposta${s.attributo ? "" : " senza-tiro"}`, type: "button", onclick: () => scegli(s, pg) },
          el("span", { class: "tv-n" }, String(n + 1)),
          el("span", {}, el("b", {}, s.abilita || (s.attributo ? tx(regole.attributi.find((a) => a.id === s.attributo)?.nome) : t("taverna.nessun_tiro"))),
            nomiInTesto(s.testo)))))));
    }
    storia.replaceChildren(...pezzi.filter(Boolean));
  }

  function disegna() {
    const pg = p.giocatori[0];
    ritratto.replaceChildren(immagine(pg.ritratto || descrizioneRitratto(pg, p.mondo.stile),
      { alt: "", iniziali: pg.nome.slice(0, 2), larghezza: 256, altezza: 256 }));
    disegnaStoria();
    area.disabled = occupato || !p.iniziata || Boolean(p.tiriInAttesa?.length) || Boolean(p.inSospeso);
    tastoInvia.disabled = area.disabled;
    area.placeholder = occupato ? t("taverna.pensa")
      : p.giocatori.length > 1 ? t("taverna.cosa_fa", { nome: pgDiTurno().nome }) : t("taverna.scrivi_azione");
  }

  async function passo(tipo, corpo) {
    if (occupato) return;
    occupato = true;
    errore = "";
    disegna();
    storia.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" });
    try {
      p = await api.post(`/api/taverna/${id}/${tipo}`, corpo);
      if (tipo === "round") area.value = "";
    } catch (e) {
      errore = e.message;
      p = await api.get(`/api/taverna/${id}`).catch(() => p); // i dadi già lanciati restano salvati
    } finally {
      occupato = false;
      disegna();
    }
    // Si torna all'inizio di ciò che è appena arrivato, come girando pagina.
    const prima = storia.querySelectorAll(".tv-mossa");
    (prima[prima.length - 1] ?? storia.lastElementChild)?.scrollIntoView({ block: "start", behavior: "smooth" });
    if (voceAccesa && p.storia.length > lettoFinoA) leggiUltimo();
    lettoFinoA = p.storia.length;
    if (p.tiriInAttesa?.some((x) => !x.risultato)) lanciaInAttesa();
  }

  function infoDado(pg, richiesta) {
    const a = anteprima(regole, pg, richiesta);
    return { titolo: richiesta.abilita || tx(a.attributo.nome), valore: a.valore, soglia: a.soglia, meccanica: a.meccanica,
      livello: a.livello, vantaggio: richiesta.vantaggio ?? 0 };
  }

  async function scegli(s, pg) {
    if (occupato) return;
    if (!s.attributo) return passo("round", { azioni: { [pg.nome]: s.testo } });
    try {
      await lancioDado(infoDado(pg, s), async () => {
        p = await api.post(`/api/taverna/${id}/tira`, { giocatore: pg.nome, attributo: s.attributo, difficolta: s.difficolta, abilita: s.abilita, motivo: s.testo });
        return p.tiriPronti.find((x) => x.giocatore === pg.nome);
      });
    } catch (e) {
      errore = e.annullato ? "" : e.message;
      disegna();
      return;
    }
    await passo("round", { azioni: { [pg.nome]: s.testo } });
  }

  let lanciando = false;
  async function lanciaInAttesa() {
    if (lanciando) return;
    lanciando = true;
    let fatto = false;
    try {
      fatto = await lanciaTutti();
    } finally {
      lanciando = false;
    }
    if (fatto) await passo("round", {});
  }

  async function lanciaTutti() {
    for (const [i, r] of (p.tiriInAttesa ?? []).entries()) {
      if (r.risultato) continue;
      const pg = p.giocatori.find((g) => g.nome === r.giocatore) ?? p.giocatori[0];
      try {
        await lancioDado(infoDado(pg, r), async () => {
          p = await api.post(`/api/taverna/${id}/tira`, { indice: i });
          return p.tiriInAttesa[i].risultato;
        });
      } catch (e) {
        errore = e.annullato ? "" : e.message;
        disegna();
        return false;
      }
    }
    return true;
  }

  function invia() {
    const testo = area.value.trim();
    if (!testo || area.disabled) return;
    passo("round", { azioni: { [pgDiTurno().nome]: testo } });
  }

  main.append(el("div", { class: "tv tv-tavolo" },
    el("header", { class: "tv-testa" }, el("a", { class: "tv-logo", href: "#/taverna" }, t("taverna.logo")), el("span", { class: "tv-spazio" }),
      altoparlante, ritratto),
    storia, piede));
  disegna();
  if (!p.iniziata && (avviaSubito || !p.storia.length)) {
    history.replaceState(null, "", `#/taverna?id=${id}`); // ricaricando la pagina non riparte da capo
    passo("inizio");
  } else if (p.tiriInAttesa?.some((x) => !x.risultato)) {
    lanciaInAttesa();
  }
  storia.lastElementChild?.scrollIntoView({ block: "end" });
}
