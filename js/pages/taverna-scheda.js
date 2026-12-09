/* Taverna: la scheda del personaggio in un cassetto laterale (ritratto, PF, attributi, inventario, missioni, storia finora). */
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { testo } from "../sistemi.js";
import { immagine, descrizioneRitratto } from "../taverna/immagini.js";

function barra(valore, max, verso) {
  return el("span", { class: `tv-barra-pf ${verso}`, style: `--pieno:${Math.round((valore / max) * 100)}%` });
}

function scheda(g, p, regole) {
  return el("section", {},
    immagine(g.ritratto || descrizioneRitratto(g, p.mondo.stile), { classe: "tv-grande", alt: g.nome, iniziali: g.nome.slice(0, 2) }),
    el("h2", {}, g.nome),
    el("p", { class: "tv-sotto" }, [g.classe?.nome, `${t("taverna.livello")} ${g.livello}`].filter(Boolean).join(" · ")),
    el("dl", {}, regole.risorse.flatMap((r) => [el("dt", {}, testo(r.nome)),
      el("dd", {}, barra(g.risorse[r.id] ?? r.iniziale, r.max, r.verso), `${g.risorse[r.id] ?? r.iniziale}/${r.max}`)])),
    el("h4", { class: "tv-maiusc" }, t("taverna.attributi")),
    el("dl", {}, regole.attributi.flatMap((a) => [el("dt", {}, testo(a.nome)), el("dd", {}, String(g.attributi[a.id] ?? a.iniziale))])),
    g.inventario.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.inventario")), el("ul", {}, g.inventario.map((x) => el("li", {}, x)))] : null,
    g.condizioni.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.condizioni")), el("ul", {}, g.condizioni.map((x) => el("li", {}, x)))] : null);
}

function memoria(p) {
  const voci = p.memoria.filter((m) => !m.chiusa);
  return ["missione", "png", "luogo", "reputazione"].map((tipo) => {
    const di = voci.filter((m) => m.tipo === tipo);
    if (!di.length) return null;
    return [el("h4", { class: "tv-maiusc" }, t(`taverna.memoria.${tipo}`)),
      el("ul", {}, di.map((m) => el("li", {}, el("strong", {}, m.nome), ` — ${m.testo}`,
        m.scadenza > 0 ? ` ⏳ ${t("taverna.round_mancanti", { n: m.scadenza })}` : m.scaduta ? ` ⌛ ${t("taverna.scaduta")}` : "")))];
  });
}

/** Apre il cassetto con la scheda di tutti i PG e la memoria del master. */
export function apriScheda(p, regole) {
  const esc = (e) => { if (e.key === "Escape") chiudi(); };
  const chiudi = () => { velo.remove(); document.removeEventListener("keydown", esc); };
  const velo = el("div", { class: "tv tv-cassetto", role: "dialog", "aria-modal": "true", onclick: (e) => { if (e.target === velo) chiudi(); } },
    el("div", {},
      el("div", { class: "tv-riga", style: "justify-content:space-between;margin-bottom:12px" },
        el("a", { class: "tv-btn", href: "#/taverna", onclick: chiudi }, `← ${t("taverna.tutte")}`),
        el("button", { class: "tv-btn", type: "button", onclick: chiudi, "aria-label": t("menu.chiudi") }, "×")),
      p.giocatori.map((g) => scheda(g, p, regole)),
      p.compagno ? [el("h4", { class: "tv-maiusc" }, t("taverna.compagno")), el("p", {}, el("strong", {}, p.compagno.nome), ` — ${p.compagno.descrizione}`)] : null,
      p.combattimento && p.nemici.length ? [el("h4", { class: "tv-maiusc" }, t("taverna.combattimento")),
        el("ul", {}, p.nemici.map((n) => el("li", {}, `${n.nome} — ${n.pf}/${n.pfMax}`)))] : null,
      ...memoria(p),
      p.riassunto ? [el("h4", { class: "tv-maiusc" }, t("taverna.riassunto")), el("p", {}, p.riassunto)] : null));
  document.addEventListener("keydown", esc);
  document.body.append(velo);
}
