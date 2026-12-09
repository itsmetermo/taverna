/* Taverna: collegare il master a Gemini con una chiave gratuita (quando non c'è già un altro servizio AI). */
import { api, setting } from "../api.js";
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { chat, pronta } from "../locale/note-ai.js";
import { URL_GEMINI } from "../locale/gemini.js";

export const masterPronto = () => pronta().catch(() => false);

/** Riquadro per incollare la chiave di Google AI Studio; fatto() quando la prova riesce. */
export function riquadroChiave(fatto) {
  const campo = el("input", { class: "tv-campo", id: "tv-chiave", type: "password", autocomplete: "off", placeholder: "AIza…" });
  const esito = el("p", { class: "tv-sotto", role: "status" });
  const prova = el("button", { class: "tv-continua", type: "button", id: "tv-salva-chiave", onclick: async () => {
    const chiave = campo.value.trim();
    if (!chiave) { esito.textContent = t("taverna.chiave.vuota"); return; }
    prova.disabled = true;
    esito.textContent = t("taverna.chiave.prova");
    const vecchie = await api.get("/api/settings");
    try {
      await setting("ai_url", URL_GEMINI);
      await setting("ai_modello", "");
      await setting("ai_chiave", chiave);
      await chat("Rispondi solo con la parola: ok");
      esito.textContent = t("taverna.chiave.ok");
      fatto();
    } catch (e) {
      // Chiave sbagliata: si torna al servizio di prima.
      for (const k of ["ai_url", "ai_modello", "ai_chiave"]) await setting(k, vecchie[k] ?? "").catch(() => {});
      esito.textContent = `${t("taverna.chiave.errore")} ${e.message}`;
    } finally {
      prova.disabled = false;
    }
  } }, t("taverna.chiave.salva"));
  return el("section", { class: "tv-dettaglio", id: "tv-riquadro-chiave", style: "padding:20px;margin:20px 0" },
    el("h2", { style: "font-size:28px;margin:0 0 8px" }, t("taverna.chiave.titolo")),
    el("ol", { class: "tv-sotto", style: "padding-left:20px" },
      el("li", {}, t("taverna.chiave.passo1"), " ", el("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener" }, "aistudio.google.com/apikey")),
      el("li", {}, t("taverna.chiave.passo2")),
      el("li", {}, t("taverna.chiave.passo3"))),
    campo, el("div", { style: "height:12px" }), prova, esito);
}
