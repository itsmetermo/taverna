/* Taverna: chiave del proprio servizio di immagini a pagamento (facoltativo).
   Si incolla una chiave qualsiasi: Google (Gemini), OpenAI (ChatGPT) o Pollinations; il servizio si riconosce da solo.
   Serve per le immagini delle scene; se l'interruttore è acceso anche per copertine e ritratti (una volta sola, poi salvate).
   «Prova la chiave» crea una piccola immagine vera e, se non riesce, dice perché (es. fatturazione Google non attiva). */
import { api } from "../api.js";
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { ripristinaChiave } from "../taverna/immagini.js";

const NOMI = { gemini: "Google (Gemini)", openai: "OpenAI (ChatGPT)", pollinations: "Pollinations" };
const COSTO = { gemini: 0.06, openai: 0.05, pollinations: 0.02 };

export function riquadroPro() {
  const box = el("section", { class: "tv-dettaglio tv-pro", id: "tv-riquadro-pro" });

  async function disegna(messaggio = "") {
    const s = await api.get("/api/taverna-pro").catch(() => ({ attivo: false, tetto: 40, immagini: 0 }));
    const campo = el("input", { class: "tv-campo", id: "tv-pro-chiave", type: "password", autocomplete: "off", placeholder: t("taverna.pro.chiave_esempio") });
    const servizio = el("select", { class: "tv-campo", id: "tv-pro-servizio" },
      el("option", { value: "" }, t("taverna.pro.riconosci")), ...Object.entries(NOMI).map(([k, n]) => el("option", { value: k }, n)));
    const tetto = el("input", { class: "tv-campo tv-corto", id: "tv-pro-tetto", type: "number", min: 0, max: 1000, value: String(s.tetto) });
    const esito = el("p", { class: "tv-sotto", role: "status" }, messaggio);
    const azione = async (fn) => {
      try { await fn(); } catch (e) { esito.textContent = `${t("taverna.chiave.errore")} ${e.message}`; }
    };
    const salva = el("button", { class: "tv-btn", type: "button", id: "tv-pro-salva", onclick: () => azione(async () => {
      if (!campo.value.trim()) { esito.textContent = t("taverna.chiave.vuota"); return; }
      const nuovo = await api.put("/api/taverna-pro", { chiave: campo.value.trim(), servizio: servizio.value || undefined });
      ripristinaChiave();
      await disegna(t("taverna.pro.salvata", { servizio: NOMI[nuovo.servizio] }));
    }) }, t("taverna.pro.salva"));
    const modelli = s.attivo ? await api.get("/api/taverna-pro/modelli").catch(() => []) : [];
    const sceltaModello = el("select", { class: "tv-campo", id: "tv-pro-modello", onchange: (e) => azione(async () => {
      await api.put("/api/taverna-pro", { modello: e.target.value });
      esito.textContent = t("taverna.pro.modello_salvato");
    }) }, el("option", { value: "" }, t("taverna.pro.modello_auto")),
    ...modelli.map((m) => el("option", { value: m, selected: m === s.modello }, m)));
    box.replaceChildren(...[
      el("h2", {}, t("taverna.pro.titolo")),
      el("p", { class: "tv-sotto" }, t("taverna.pro.spiega")),
      s.attivo ? el("p", { class: "tv-pro-attivo" }, t("taverna.pro.attiva", { servizio: NOMI[s.servizio] ?? s.servizio, finale: s.finale })) : null,
      el("label", { for: "tv-pro-chiave" }, s.attivo ? t("taverna.pro.cambia") : t("taverna.pro.chiave")), campo,
      el("label", { for: "tv-pro-servizio" }, t("taverna.pro.servizio")), servizio,
      el("p", { class: "tv-aiuto" }, t("taverna.pro.google")),
      salva,
      ...(s.attivo ? [el("label", { for: "tv-pro-modello" }, t("taverna.pro.modello")), sceltaModello,
        el("label", { for: "tv-pro-tetto" }, t("taverna.pro.tetto")), tetto,
        el("button", { type: "button", class: "tv-btn tv-secondario", onclick: () => azione(async () => {
          await api.put("/api/taverna-pro", { tetto: Math.max(0, Math.min(1000, Math.trunc(Number(tetto.value) || 0))) });
          await disegna(t("taverna.pro.tetto_salvato"));
        }) }, t("taverna.trama.salva")),
        el("button", { type: "button", class: "tv-btn tv-secondario", id: "tv-pro-prova", onclick: async (e) => {
          e.currentTarget.disabled = true;
          esito.textContent = t("taverna.pro.prova_in_corso");
          try {
            const r = await api.post("/api/taverna-pro/prova", {});
            ripristinaChiave();
            await disegna(t("taverna.pro.prova_ok", { modello: r.modello }));
          } catch (x) {
            await disegna(`${t("taverna.chiave.errore")} ${x.message}`);
          }
        } }, t("taverna.pro.prova")),
        s.errore?.messaggio && !messaggio
          ? el("p", { class: "tv-avviso", id: "tv-pro-errore" }, t("taverna.pro.ultimo_errore", { messaggio: s.errore.messaggio })) : null,
        el("label", { class: "tv-spunta" }, el("input", { type: "checkbox", id: "tv-pro-base", checked: s.base !== false,
          onchange: (e) => azione(async () => {
            await api.put("/api/taverna-pro", { base: e.target.checked });
            esito.textContent = t("taverna.pro.base_salvato");
          }) }), ` ${t("taverna.pro.base")}`),
        el("p", { class: "tv-sotto" }, t("taverna.pro.conto", { n: s.immagini, tetto: s.tetto,
          costo: (s.immagini * (COSTO[s.servizio] ?? 0.05)).toLocaleString(undefined, { style: "currency", currency: "USD" }) })),
        el("button", { type: "button", class: "tv-link", id: "tv-pro-togli", onclick: () => azione(async () => {
          await api.put("/api/taverna-pro", { chiave: "" });
          await disegna(t("taverna.pro.tolta"));
        }) }, `🗑 ${t("taverna.pro.togli")}`)] : []),
      esito].filter(Boolean));
  }
  disegna();
  return box;
}
