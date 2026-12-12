/* Taverna: partite con il master AI, come in una taverna dove si entra e si gioca subito.
   #/taverna → le tue avventure; #/taverna?crea=1 → creazione a schermate; #/taverna?id=N → il tavolo di gioco. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { immagine, impostaSicuro } from "../taverna/immagini.js";
import { immaginiSicure } from "../taverna/livelli.js";
import partita from "./taverna-partita.js";
import crea from "./taverna-crea.js";
import { masterPronto, riquadroChiave } from "./taverna-chiave.js";
import { riquadroPro } from "./taverna-pro.js";
import { disponibile as suClaude } from "../taverna/disegno.js";

/** Il router sostituisce il contenuto di main: un messaggio di errore resta dentro l'aspetto della Taverna. */
function errore(main, e) {
  main.append(el("div", { class: "tv" }, el("div", { class: "tv-colonna" },
    el("p", { class: "tv-errore", role: "alert" }, e.message), el("a", { class: "tv-btn", href: "#/taverna" }, t("taverna.tutte")))));
}

export default async function taverna(main, parametri) {
  const id = Number(parametri.get("id"));
  impostaSicuro(true); // elenco delle partite: immagini col filtro (la partita per adulti lo toglie da sé)
  try {
    if (Number.isInteger(id) && id > 0) return await partita(main, id, parametri.get("avvia") === "1");
    if (parametri.get("crea") === "1") return await crea(main);
  } catch (e) {
    return errore(main, e);
  }
  const elenco = el("ul", { class: "tv-partite", id: "tv-elenco" });
  const ricarica = async () => {
    const tutte = await api.get("/api/taverna");
    elenco.replaceChildren(...(tutte.length ? tutte.map((p) => el("li", { class: "tv-partita" },
      immagine(p.ritratto || p.immagine || p.nome, { alt: "", iniziali: p.giocatori[0]?.slice(0, 2) ?? "", genera: false, sicuro: immaginiSicure(p) }),
      el("a", { href: `#/taverna?id=${p.id}` }, el("strong", {}, p.nome),
        el("small", {}, [p.mondo, p.sistemaNome, `${t("taverna.round")} ${p.round}`].filter(Boolean).join(" · "))),
      el("button", { type: "button", "aria-label": t("modulo.elimina"), onclick: async (e) => {
        // Nella pagina pubblicata su claude.ai confirm() non esiste: si elimina con un secondo tocco.
        const b = e.currentTarget;
        if (b?.dataset.conferma !== "1") { b.dataset.conferma = "1"; b.textContent = "✓?"; return; }
        await api.del(`/api/taverna/${p.id}`);
        ricarica();
      } }, "🗑")))
      : [el("li", { class: "tv-sotto" }, t("taverna.vuota"))]));
  };
  const chiave = el("div");
  // ⚙: chiave del master (gratis) e, sotto, la chiave facoltativa del proprio servizio di immagini a pagamento.
  // Nella pagina su claude.ai i servizi esterni sono bloccati (le immagini le disegna Claude): lì niente riquadro pro.
  const mostraImpostazioni = () => chiave.replaceChildren(riquadroChiave(() => {}), ...(suClaude() ? [] : [riquadroPro()]));
  if (!(await masterPronto())) chiave.replaceChildren(riquadroChiave(() => setTimeout(() => chiave.replaceChildren(), 1200)));
  main.append(el("div", { class: "tv" }, el("div", { class: "tv-colonna" },
    el("div", { class: "tv-riga", style: "justify-content:space-between;align-items:center" }, el("h1", {}, t("nav.taverna")),
      el("button", { class: "tv-icona tv-muto", type: "button", id: "tv-impostazioni", "aria-label": t("taverna.chiave.titolo"), onclick: mostraImpostazioni }, "⚙")),
    el("p", { class: "tv-sotto" }, t("taverna.intro")),
    chiave,
    el("a", { class: "tv-nuovo", href: "#/taverna?crea=1", id: "tv-nuova" },
      el("span", { class: "tv-piu" }, "+"), el("span", {}, t("taverna.nuova"))),
    elenco)));
  await ricarica();
}
