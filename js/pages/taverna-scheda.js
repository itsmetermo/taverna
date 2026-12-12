/* Taverna: il cassetto laterale. Linguette: Personaggio (ritratto con la scheda Prompt, PF, attributi, inventario),
   Trama (istruzioni, essenziali, nota dell'autore, riassunto), Mondo (schede con parole chiave), Memoria (ricordi e contesto). */
import { api } from "../api.js";
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { testo } from "../sistemi.js";
import { immagine, descrizioneRitratto } from "../taverna/immagini.js";
import { componi } from "../taverna/prompt-immagine.js";
import { stileImmaginiPerLivello } from "../taverna/livelli.js";
import { apriPrompt } from "./taverna-prompt.js";
import { pannelloTrama, pannelloMondo, pannelloMemoria } from "./taverna-trama.js";

const LINGUETTE = ["personaggio", "trama", "mondo", "memoria"];

function barra(valore, max, verso) {
  return el("span", { class: `tv-barra-pf ${verso}`, style: `--pieno:${Math.round((valore / max) * 100)}%` });
}

/** Scheda Prompt del ritratto: il master riscrive la descrizione, il giocatore la corregge; resta sul servizio gratuito. */
function apriRitratto(p, i, salva) {
  const g = p.giocatori[i];
  apriPrompt({
    titolo: t("taverna.ritratto.titolo", { nome: g.nome }),
    tipo: "ritratto",
    dati: { descrizione: g.aspetto ?? "", prompt: g.ritrattoGrezzo || g.ritratto || descrizioneRitratto(g, p.mondo.stile),
      inquadratura: g.ritrattoInquadratura ?? "primo_piano", stile: p.mondo.stile ?? "", servizio: "base" },
    proAttivo: false,
    anteprima: () => immagine(p.giocatori[i].ritratto || descrizioneRitratto(g, p.mondo.stile), { classe: "tv-grande", alt: g.nome, iniziali: g.nome.slice(0, 2) }),
    scriviPrompt: async (descrizione) => (await api.post(`/api/taverna/${p.id}/immagine/prompt`, { tipo: "ritratto", giocatore: i, descrizione })).prompt,
    genera: async (campi) => {
      let finale = componi({ prompt: campi.prompt, inquadratura: campi.inquadratura, stile: campi.stile, livello: stileImmaginiPerLivello(p) });
      // Stessa descrizione → stessa immagine: per averne un'altra cambia una parola (e quindi il seme).
      if (finale === p.giocatori[i].ritratto) finale = `${finale}, variation ${Math.floor(Math.random() * 1000)}`;
      const nuova = await salva(api.put(`/api/taverna/${p.id}`, { giocatore: i, ritratto: finale, ritrattoGrezzo: campi.prompt,
        ritrattoInquadratura: campi.inquadratura }));
      return { ...campi, prompt: nuova.giocatori[i].ritrattoGrezzo ?? campi.prompt };
    },
  });
}

function personaggio(g, p, regole, i, salva) {
  return el("section", {},
    el("button", { type: "button", class: "tv-figura-img", "aria-label": t("taverna.prompt.apri"), onclick: () => apriRitratto(p, i, salva) },
      immagine(g.ritratto || descrizioneRitratto(g, p.mondo.stile), { classe: "tv-grande", alt: g.nome, iniziali: g.nome.slice(0, 2) })),
    p.id ? el("button", { class: "tv-btn", type: "button", "data-ritratto": String(i), onclick: () => apriRitratto(p, i, salva) }, `🎨 ${t("taverna.ritratto.nuovo")}`) : null,
    el("h2", {}, g.nome),
    el("p", { class: "tv-sotto" }, [g.classe?.nome, `${t("taverna.livello")} ${g.livello}`].filter(Boolean).join(" · ")),
    el("dl", {}, regole.risorse.flatMap((r) => [el("dt", {}, testo(r.nome)),
      el("dd", {}, barra(g.risorse[r.id] ?? r.iniziale, r.max, r.verso), `${g.risorse[r.id] ?? r.iniziale}/${r.max}`)])),
    el("h4", { class: "tv-maiusc" }, t("taverna.attributi")),
    el("dl", {}, regole.attributi.flatMap((a) => [el("dt", {}, testo(a.nome)), el("dd", {}, String(g.attributi[a.id] ?? a.iniziale))])),
    ...(g.inventario.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.inventario")), el("ul", {}, g.inventario.map((x) => el("li", {}, x)))] : []),
    ...(g.condizioni.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.condizioni")), el("ul", {}, g.condizioni.map((x) => el("li", {}, x)))] : []));
}

function noteDelMaster(p) {
  const voci = p.memoria.filter((m) => !m.chiusa);
  return ["missione", "png", "luogo", "reputazione"].flatMap((tipo) => {
    const di = voci.filter((m) => m.tipo === tipo);
    if (!di.length) return [];
    return [el("h4", { class: "tv-maiusc" }, t(`taverna.memoria.${tipo}`)),
      el("ul", {}, di.map((m) => el("li", {}, el("strong", {}, m.nome), ` — ${m.testo}`,
        m.scadenza > 0 ? ` ⏳ ${t("taverna.round_mancanti", { n: m.scadenza })}` : m.scaduta ? ` ⌛ ${t("taverna.scaduta")}` : "")))];
  });
}

/** Apre il cassetto. aggiornata(p) avvisa il tavolo quando la partita cambia (ritratto, trama, schede). */
export function apriScheda(partita, regole, { aggiornata = () => {}, linguetta = "personaggio" } = {}) {
  let p = partita;
  let scelta = LINGUETTE.includes(linguetta) ? linguetta : "personaggio";
  // Con il foglio del prompt aperto sopra, Esc chiude solo quello.
  const esc = (e) => { if (e.key === "Escape" && !document.querySelector(".tv-foglio")) chiudi(); };
  const chiudi = () => { velo.remove(); document.removeEventListener("keydown", esc); removeEventListener("hashchange", chiudi); };
  const contenuto = el("div", { class: "tv-cassetto-corpo" });

  /** Aspetta il salvataggio, aggiorna il tavolo e (se serve) ridisegna la linguetta. */
  async function salva(promessa, { ridisegna = true } = {}) {
    p = await promessa;
    aggiornata(p);
    if (ridisegna) disegna();
    return p;
  }

  function disegna() {
    const pannello = {
      personaggio: () => [...p.giocatori.map((g, i) => personaggio(g, p, regole, i, salva)),
        ...(p.compagno ? [el("h4", { class: "tv-maiusc" }, t("taverna.compagno")), el("p", {}, el("strong", {}, p.compagno.nome), ` — ${p.compagno.descrizione}`)] : []),
        ...(p.combattimento && p.nemici.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.combattimento")),
          el("ul", {}, p.nemici.map((n) => el("li", {}, `${n.nome} — ${n.pf}/${n.pfMax}`)))] : []),
        ...noteDelMaster(p)],
      trama: () => [pannelloTrama(p, salva)],
      mondo: () => [pannelloMondo(p, salva, disegna)],
      memoria: () => [pannelloMemoria(p, salva)],
    }[scelta];
    contenuto.replaceChildren(
      el("div", { class: "tv-linguette", role: "tablist" }, ...LINGUETTE.map((k) => el("button", { type: "button", role: "tab", class: "tv-linguetta",
        id: `tv-linguetta-${k}`, "aria-selected": String(k === scelta), onclick: () => { scelta = k; disegna(); } }, t(`taverna.cassetto.${k}`)))),
      ...pannello());
  }

  const velo = el("div", { class: "tv tv-cassetto", role: "dialog", "aria-modal": "true", onclick: (e) => { if (e.target === velo) chiudi(); } },
    el("div", {},
      el("div", { class: "tv-riga", style: "justify-content:space-between;margin-bottom:12px" },
        el("a", { class: "tv-btn", href: "#/taverna", onclick: chiudi }, `← ${t("taverna.tutte")}`),
        el("button", { class: "tv-btn", type: "button", onclick: chiudi, "aria-label": t("menu.chiudi") }, "×")),
      contenuto));
  disegna();
  document.addEventListener("keydown", esc);
  addEventListener("hashchange", chiudi);
  document.body.append(velo);
}
