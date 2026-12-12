/* Taverna: linguette del cassetto per guidare il master, come i Plot Components di AI Dungeon.
   Trama (istruzioni, essenziali, nota dell'autore, riassunto), Mondo (schede con parole chiave), Memoria (ricordi, note del master
   e "Cosa vede il master"). Ogni pannello riceve la partita e la funzione che salva e restituisce la partita aggiornata. */
import { api } from "../api.js";
import { el } from "../dom.js";
import { t } from "../i18n.js";

const MAX = { istruzioni: 2000, essenziali: 2000, nota: 300, riassunto: 8000 };
const TIPI = ["personaggio", "luogo", "fazione", "oggetto", "creatura", "altro"];

function esito(contenitore, testo, errore = false) {
  contenitore.querySelector(".tv-esito")?.remove();
  contenitore.append(el("p", { class: `tv-esito${errore ? " tv-errore" : ""}`, role: errore ? "alert" : "status" }, testo));
}

/** Trama: quattro campi con il contatore dei caratteri. */
export function pannelloTrama(p, salva) {
  const tr = p.trama ?? {};
  const campi = Object.fromEntries(Object.keys(MAX).map((k) => {
    const area = el("textarea", { class: "tv-campo", id: `tv-trama-${k}`, rows: k === "nota" ? 2 : 4, maxlength: MAX[k],
      placeholder: t(`taverna.trama.${k}_aiuto`) });
    area.value = k === "riassunto" ? p.riassunto ?? "" : tr[k] ?? "";
    const conta = el("span", { class: "tv-conta" }, `${area.value.length}/${MAX[k]}`);
    area.addEventListener("input", () => { conta.textContent = `${area.value.length}/${MAX[k]}`; });
    return [k, { area, conta }];
  }));
  const box = el("div", { class: "tv-pannello" },
    el("p", { class: "tv-aiuto" }, t("taverna.trama.spiega")),
    ...Object.entries(campi).flatMap(([k, c]) => [el("label", { for: `tv-trama-${k}` }, t(`taverna.trama.${k}`), c.conta), c.area]),
    el("button", { type: "button", class: "tv-btn", id: "tv-trama-salva", onclick: async () => {
      try {
        await salva(api.put(`/api/taverna/${p.id}/trama`, Object.fromEntries(Object.entries(campi).map(([k, c]) => [k, c.area.value]))), { ridisegna: false });
        esito(box, t("taverna.trama.salvata"));
      } catch (e) {
        esito(box, e.message, true);
      }
    } }, t("taverna.trama.salva")));
  return box;
}

/** Modulo di una scheda del mondo (nuova o da modificare), con "Genera col master". */
function moduloScheda(p, s, salva, fine) {
  const tipo = el("select", { class: "tv-campo", id: "tv-scheda-tipo" }, TIPI.map((x) => el("option", { value: x, selected: (s?.tipo ?? "personaggio") === x }, t(`taverna.mondo.tipo.${x}`))));
  const nome = el("input", { class: "tv-campo", id: "tv-scheda-nome", maxlength: 100, value: s?.nome ?? "" });
  const voce = el("textarea", { class: "tv-campo", id: "tv-scheda-voce", rows: 5, maxlength: 2000, placeholder: t("taverna.mondo.voce_aiuto") });
  voce.value = s?.voce ?? "";
  const inneschi = el("input", { class: "tv-campo", id: "tv-scheda-inneschi", maxlength: 100, value: (s?.inneschi ?? []).join(", "), placeholder: t("taverna.mondo.inneschi_aiuto") });
  const fissata = el("input", { type: "checkbox", id: "tv-scheda-fissata", checked: Boolean(s?.fissata) });
  const box = el("div", { class: "tv-modulo-scheda" });
  const genera = el("button", { type: "button", class: "tv-btn tv-secondario", id: "tv-scheda-genera", onclick: async () => {
    genera.disabled = true;
    try {
      const r = await api.post(`/api/taverna/${p.id}/schede/genera`, { nome: nome.value, tipo: tipo.value });
      voce.value = r.voce;
      inneschi.value = r.inneschi;
    } catch (e) {
      esito(box, e.message, true);
    } finally {
      genera.disabled = false;
    }
  } }, `✍ ${t("taverna.mondo.genera")}`);
  box.append(el("label", { for: "tv-scheda-tipo" }, t("taverna.mondo.tipo.titolo")), tipo,
    el("label", { for: "tv-scheda-nome" }, t("taverna.mondo.nome")), nome, genera,
    el("label", { for: "tv-scheda-voce" }, t("taverna.mondo.voce")), voce,
    el("label", { for: "tv-scheda-inneschi" }, t("taverna.mondo.inneschi")), inneschi,
    el("div", { class: "riga spunta" }, fissata, el("label", { for: "tv-scheda-fissata" }, t("taverna.mondo.fissata"))),
    el("div", { class: "tv-riga" },
      el("button", { type: "button", class: "tv-btn", id: "tv-scheda-salva", onclick: async () => {
        const dati = { tipo: tipo.value, nome: nome.value, voce: voce.value, inneschi: inneschi.value, fissata: fissata.checked };
        try {
          await salva(s ? api.put(`/api/taverna/${p.id}/schede/${s.id}`, dati) : api.post(`/api/taverna/${p.id}/schede`, dati));
          fine();
        } catch (e) {
          esito(box, e.message, true);
        }
      } }, t("taverna.trama.salva")),
      el("button", { type: "button", class: "tv-btn tv-secondario", onclick: fine }, t("taverna.racconto.annulla"))));
  return box;
}

/** Mondo: elenco delle schede con parole chiave, fissate in alto. */
export function pannelloMondo(p, salva, ridisegna) {
  const box = el("div", { class: "tv-pannello" });
  const elenco = [...(p.schede ?? [])].sort((a, b) => Number(b.fissata) - Number(a.fissata));
  const apri = (s) => box.replaceChildren(moduloScheda(p, s, salva, ridisegna));
  box.append(el("p", { class: "tv-aiuto" }, t("taverna.mondo.spiega")),
    el("button", { type: "button", class: "tv-btn", id: "tv-scheda-nuova", onclick: () => apri(null) }, `+ ${t("taverna.mondo.nuova")}`),
    el("ul", { class: "tv-elenco-schede" }, elenco.map((s) => el("li", {},
      el("div", {}, el("strong", {}, `${s.fissata ? "📌 " : ""}${s.nome}`), el("span", { class: "tv-pill" }, t(`taverna.mondo.tipo.${s.tipo}`))),
      el("p", {}, s.voce),
      el("p", { class: "tv-inneschi" }, `🔑 ${s.inneschi.join(", ")}`),
      el("div", { class: "tv-riga" },
        el("button", { type: "button", class: "tv-link", onclick: () => apri(s) }, `✎ ${t("taverna.racconto.modifica")}`),
        el("button", { type: "button", class: "tv-link", onclick: async (e) => {
          if (e.currentTarget.dataset.conferma !== "1") { e.currentTarget.dataset.conferma = "1"; e.currentTarget.textContent = t("taverna.conferma_elimina"); return; }
          try { await salva(api.del(`/api/taverna/${p.id}/schede/${s.id}`)); } catch (err) { esito(box, err.message, true); }
        } }, `🗑 ${t("taverna.elimina")}`))))));
  if (!elenco.length) box.append(el("p", { class: "tv-sotto" }, t("taverna.mondo.vuoto")));
  return box;
}

/** Cosa vede il master: le parti del contesto con le dimensioni, e il testo completo. */
async function vistaContesto(p, box) {
  box.replaceChildren(el("p", { class: "tv-pensa" }, t("taverna.pensa")));
  try {
    const c = await api.get(`/api/taverna/${p.id}/contesto`);
    const s = c.parti.statistiche;
    box.replaceChildren(
      el("ul", { class: "tv-numeri" },
        el("li", {}, t("taverna.contesto.storia", { n: s.voci_mostrate, tot: s.voci })),
        el("li", {}, t("taverna.contesto.schede", { n: s.schede })),
        el("li", {}, t("taverna.contesto.ricordi", { n: s.ricordi, tot: s.ricordi_salvati })),
        el("li", {}, t("taverna.contesto.caratteri", { n: c.prompt.length.toLocaleString(), max: c.spazio.toLocaleString() }))),
      el("details", {}, el("summary", {}, t("taverna.contesto.tutto")), el("pre", { class: "tv-pre" }, c.prompt)));
  } catch (e) {
    box.replaceChildren(el("p", { class: "tv-errore", role: "alert" }, e.message));
  }
}

/** Memoria: ricordi a lungo termine (si possono fissare o cancellare) e la vista del contesto. */
export function pannelloMemoria(p, salva) {
  const box = el("div", { class: "tv-pannello" });
  const contesto = el("div", {});
  const ricordi = [...(p.ricordi ?? [])].reverse();
  box.append(el("p", { class: "tv-aiuto" }, t("taverna.memoria.spiega")),
    el("button", { type: "button", class: "tv-btn tv-secondario", id: "tv-contesto", onclick: () => vistaContesto(p, contesto) }, `👁 ${t("taverna.contesto.titolo")}`),
    contesto,
    el("h4", { class: "tv-maiusc" }, t("taverna.memoria.ricordi", { n: ricordi.length })),
    ricordi.length ? el("ul", { class: "tv-ricordi" }, ricordi.map((r) => el("li", {},
      el("span", {}, `${r.fissato ? "📌 " : ""}${t("taverna.memoria.round", { n: r.round })} · ${r.testo}`),
      el("button", { type: "button", class: "tv-link", "aria-label": t("taverna.memoria.fissa"),
        onclick: () => salva(api.put(`/api/taverna/${p.id}/ricordi/${r.id}`, { fissato: !r.fissato })).catch((e) => esito(box, e.message, true)) }, r.fissato ? "📍" : "📌"),
      el("button", { type: "button", class: "tv-link", "aria-label": t("taverna.elimina"),
        onclick: () => salva(api.del(`/api/taverna/${p.id}/ricordi/${r.id}`)).catch((e) => esito(box, e.message, true)) }, "🗑")))) : el("p", { class: "tv-sotto" }, t("taverna.memoria.vuota")));
  return box;
}
