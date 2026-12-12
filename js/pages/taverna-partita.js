/* Taverna: il tavolo di gioco. Un racconto che scorre come un libro, tre azioni proposte con l'abilità,
   il dado da trascinare quando serve un tiro e, come in AI Dungeon, i modi Fai / Di' / Racconta / Vedi
   con Riprova, Continua, Annulla, le versioni del master e il testo modificabile. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { linguaCorrente, t } from "../i18n.js";
import { testo as tx } from "../sistemi.js";
import { carica as caricaRegole } from "../taverna/regole.js";
import { anteprima } from "../taverna/dadi.js";
import { immagine, descrizioneRitratto, impostaSicuro } from "../taverna/immagini.js";
import { immaginiSicure } from "../taverna/livelli.js";
import * as voce from "../taverna/voce.js";
import { nomiDaColorare, paragrafi } from "./taverna-testo.js";
import { lancioDado } from "./taverna-dado.js";
import { apriScheda } from "./taverna-scheda.js";
import { barraComandi } from "./taverna-comandi.js";
import { racconto, proposte } from "./taverna-racconto.js";
import { figuraStoria, immagineVoce, apriPrompt } from "./taverna-prompt.js";

const CHIAVE_VOCE = "tv_voce";

export default async function partita(main, id, avviaSubito = false) {
  let p = await api.get(`/api/taverna/${id}`);
  const regole = await caricaRegole(p.sistema);
  impostaSicuro(immaginiSicure(p));
  let occupato = false;
  let errore = "";
  let lettoFinoA = p.storia.length;
  let voceAccesa = (() => { try { return localStorage.getItem(CHIAVE_VOCE) === "1"; } catch { return false; } })();

  const pgDiTurno = () => p.giocatori[p.round % p.giocatori.length];
  const storia = el("div", { class: "tv-storia", id: "tv-storia" });
  const barra = barraComandi({
    invia: (testo, modo) => passo("round", { azioni: { [pgDiTurno().nome]: testo }, modi: { [pgDiTurno().nome]: modo } }),
    vedi: (testo) => passo("vedi", { testo }),
    continua: () => passo("continua"),
    riprova: () => passo(p.inSospeso ? "round" : "riprova", {}),
    annulla: () => passo("annulla"),
  });
  const piede = el("div", { class: "tv-piede" }, el("div", {}, barra.elemento, el("p", { class: "tv-avviso-ia" }, t("taverna.avviso_ia"))));
  const ritratto = el("button", { class: "tv-icona", type: "button", id: "tv-scheda", "aria-label": t("taverna.scheda"),
    onclick: () => apriScheda(p, regole, { aggiornata: (nuova) => { p = nuova; disegna(); } }) });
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

  /** Scheda Prompt di un'immagine della storia. */
  async function apriImmagine(i) {
    const pro = await api.get("/api/taverna-pro").catch(() => ({ attivo: false }));
    const v = () => p.storia[i];
    apriPrompt({
      titolo: t("taverna.prompt.titolo"), tipo: "scena", dati: v(), proAttivo: pro.attivo,
      anteprima: (d) => immagineVoce(d, "tv-grande"),
      scriviPrompt: async (descrizione) => (await api.post(`/api/taverna/${id}/immagine/prompt`, { tipo: "scena", descrizione })).prompt,
      genera: async (campi) => { p = await api.put(`/api/taverna/${id}/storia/${i}/immagine`, campi); disegna(); return v(); },
      versioni: { quante: () => v()?.versioni?.length ?? 0,
        scegli: async (k) => { p = await api.post(`/api/taverna/${id}/storia/${i}/immagine/versione`, { indice: k }); disegna(); return v(); } },
    });
  }

  function disegnaStoria() {
    const pezzi = racconto(p, regole, {
      occupato,
      modifica: async (i, testo, giocatore) => { p = await api.put(`/api/taverna/${id}/storia/${i}`, { testo, giocatore }); disegna(); },
      torna: (i) => passo("torna", { indice: i }),
      versione: (k) => passo("versione", { indice: k }),
      figura: (v, i) => figuraStoria(v, () => apriImmagine(i)),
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
      pezzi.push(proposte(p, regole, pgDiTurno(), scegli, nomiInTesto));
    }
    if (p.iniziata) pezzi.push(barra.comandi);
    storia.replaceChildren(...pezzi.filter(Boolean));
  }

  function disegna() {
    const pg = p.giocatori[0];
    ritratto.replaceChildren(immagine(pg.ritratto || descrizioneRitratto(pg, p.mondo.stile),
      { alt: "", iniziali: pg.nome.slice(0, 2), larghezza: 256, altezza: 256 }));
    disegnaStoria();
    const dadiLanciati = p.tiriInAttesa?.some((x) => x.risultato);
    barra.aggiorna({
      occupato,
      bloccata: !p.iniziata || Boolean(p.tiriInAttesa?.length) || Boolean(p.inSospeso),
      puoRiprovare: Boolean(p.inSospeso) || (Boolean(p.ultimoMaster?.foto) && !dadiLanciati),
      puoContinuare: p.iniziata && !p.tiriInAttesa?.length && !p.inSospeso,
      puoAnnullare: (p.annulla?.length ?? 0) > 0,
      segnaposto: p.giocatori.length > 1 ? t("taverna.cosa_fa", { nome: pgDiTurno().nome }) : t("taverna.scrivi_azione"),
    });
  }

  async function passo(tipo, corpo) {
    if (occupato) return;
    occupato = true;
    errore = "";
    disegna();
    storia.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" });
    try {
      p = await api.post(`/api/taverna/${id}/${tipo}`, corpo);
      if (tipo === "round" && corpo?.azioni) barra.svuota();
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
    if (voceAccesa && p.storia.length > lettoFinoA && !["annulla", "torna", "vedi"].includes(tipo)) leggiUltimo();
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
