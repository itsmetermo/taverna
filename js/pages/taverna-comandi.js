/* Taverna: la barra dei comandi in basso, come in AI Dungeon.
   Modi dell'azione: Fai, Di', Racconta, Vedi (crea un'immagine della scena, non cambia la storia).
   Sotto: Riprova (rifà l'ultima risposta del master, stessi dadi), Continua (il master va avanti da solo), Annulla. */
import { el } from "../dom.js";
import { t } from "../i18n.js";

export const MODI = ["fai", "di", "racconta", "vedi"];
const ICONE = { fai: "⚔", di: "💬", racconta: "📜", vedi: "🖼" };

/**
 * azioni: { invia(testo, modo), vedi(testo), continua(), riprova(), annulla() }.
 * Restituisce { elemento, aggiorna(stato) } con stato: { bloccata, occupato, puoRiprovare, puoAnnullare, puoContinuare, segnaposto }.
 */
export function barraComandi(azioni) {
  let modo = "fai";
  let stato = {};
  const area = el("textarea", { rows: 1, id: "tv-azione",
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); invia(); } } });
  const tastoInvia = el("button", { type: "button", id: "tv-invia", "aria-label": t("taverna.invia"), onclick: () => invia() }, "↑");
  const chip = Object.fromEntries(MODI.map((m) => [m, el("button", { type: "button", class: "tv-modo", "data-modo": m,
    "aria-pressed": String(m === modo), onclick: () => { modo = m; aggiorna(stato); area.focus(); } }, `${ICONE[m]} ${t(`taverna.modo.${m}`)}`)]));
  const comando = (id, icona, chiave, fn) => el("button", { type: "button", class: "tv-comando", id, onclick: () => fn() }, `${icona} ${t(chiave)}`);
  const riprova = comando("tv-riprova-master", "↻", "taverna.comandi.riprova", () => azioni.riprova());
  const continua = comando("tv-continua-master", "⏵", "taverna.comandi.continua", () => azioni.continua());
  const annulla = comando("tv-annulla", "↶", "taverna.comandi.annulla", () => azioni.annulla());

  function invia() {
    const testo = area.value.trim();
    if (tastoInvia.disabled) return;
    if (modo === "vedi") {
      azioni.vedi(testo);
      area.value = "";
      return;
    }
    if (!testo) return;
    azioni.invia(testo, modo);
  }

  function aggiorna(nuovo) {
    stato = nuovo;
    for (const [m, b] of Object.entries(chip)) b.setAttribute("aria-pressed", String(m === modo));
    const bloccata = Boolean(stato.bloccata) && modo !== "vedi";
    area.disabled = Boolean(stato.occupato) || bloccata;
    tastoInvia.disabled = area.disabled;
    area.placeholder = stato.occupato ? t("taverna.pensa") : modo === "fai" ? stato.segnaposto ?? t("taverna.scrivi_azione") : t(`taverna.modo.segnaposto_${modo}`);
    riprova.disabled = Boolean(stato.occupato) || !stato.puoRiprovare;
    continua.disabled = Boolean(stato.occupato) || !stato.puoContinuare;
    annulla.disabled = Boolean(stato.occupato) || !stato.puoAnnullare;
  }

  // In basso i modi e la casella; Riprova, Continua e Annulla stanno sotto l'ultima risposta (come in AI Dungeon),
  // così sul telefono la riga dei modi ci sta tutta.
  const elemento = el("div", { class: "tv-comandi" },
    el("div", { class: "tv-modi", role: "group", "aria-label": t("taverna.modo.titolo") }, ...Object.values(chip)),
    el("div", { class: "tv-scrivi" }, area, tastoInvia));
  const comandi = el("div", { class: "tv-riga-comandi" }, riprova, continua, annulla);
  return { elemento, comandi, aggiorna, svuota: () => { area.value = ""; } };
}
