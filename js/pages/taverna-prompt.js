/* Taverna: scheda "Prompt" delle immagini, per renderle fedeli a quello che si ha in mente.
   Due linguette: Immagine (anteprima e versioni) e Prompt (descrizione in italiano, prompt in inglese scritto dal master
   o a mano, inquadratura, formato, stile, seme, servizio gratuito o pro). Serve per le immagini della storia e per i ritratti. */
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { immagine, indirizzo } from "../taverna/immagini.js";
import { componi, FORMATI, INQUADRATURE } from "../taverna/prompt-immagine.js";

/** <img> di una voce immagine: file salvato (pro) o indirizzo del servizio gratuito. */
export function immagineVoce(v, classe = "") {
  const [larghezza, altezza] = FORMATI[v.formato] ?? FORMATI.orizzontale;
  if (v.file) return immagine(componi(v), { classe, alt: v.descrizione || "", file: v.file, seme: v.seme, larghezza, altezza, sicuro: v.sicuro, migliora: false });
  const img = immagine(componi(v), { classe, alt: v.descrizione || "", seme: v.seme, larghezza, altezza, sicuro: v.sicuro, migliora: false });
  img.dataset.src = indirizzo(componi(v), { seme: v.seme, larghezza, altezza, sicuro: v.sicuro, migliora: false });
  return img;
}

/** Immagine nel racconto, con il tasto per aprire la scheda Prompt. */
export function figuraStoria(v, apri) {
  return el("figure", { class: "tv-figura" },
    el("button", { type: "button", class: "tv-figura-img", "aria-label": t("taverna.prompt.apri"), onclick: apri }, immagineVoce(v)),
    el("figcaption", {}, v.descrizione || t("taverna.prompt.scena"),
      v.servizio === "pro" ? el("span", { class: "tv-pill" }, "PRO") : null,
      el("button", { type: "button", class: "tv-link", onclick: apri }, `✎ ${t("taverna.prompt.titolo")}`)),
    v.avviso ? el("p", { class: "tv-avviso" }, v.avviso) : null);
}

const scelta = (nome, valori, attuale, etichetta) => el("div", { class: "tv-scelte", role: "radiogroup", "aria-label": etichetta },
  ...valori.map((v) => el("label", { class: "tv-scelta" },
    el("input", { type: "radio", name: nome, value: v, checked: v === attuale }), el("span", {}, t(`taverna.prompt.${nome}.${v}`)))));

/**
 * Apre la scheda. o: { titolo, tipo ("scena" | "ritratto"), dati: { descrizione, prompt, inquadratura, formato, stile, seme, servizio },
 *   proAttivo, anteprima(dati) → Node, scriviPrompt(descrizione) → Promise<string>, genera(campi) → Promise<dati>,
 *   versioni: { quante, scegli(k) → Promise<dati> } (facoltativo) }.
 */
export function apriPrompt(o) {
  let dati = o.dati;
  let linguetta = "immagine";
  let occupato = false;
  let errore = "";
  const corpo = el("div", { class: "tv-foglio-corpo" });
  const chiudi = () => { foglio.remove(); document.removeEventListener("keydown", tasti); removeEventListener("hashchange", chiudi); };
  const tasti = (e) => { if (e.key === "Escape") chiudi(); };

  async function lavora(fn) {
    if (occupato) return;
    occupato = true;
    errore = "";
    disegna();
    try {
      await fn();
    } catch (e) {
      errore = e.message;
    } finally {
      occupato = false;
      disegna();
    }
  }

  function pannelloImmagine() {
    const n = o.versioni?.quante?.() ?? 0;
    return el("div", { class: "tv-foglio-immagine" },
      o.anteprima(dati),
      n ? el("div", { class: "tv-versioni" }, el("span", {}, t("taverna.prompt.versioni", { n })),
        ...Array.from({ length: n }, (_, k) => el("button", { type: "button", disabled: occupato,
          onclick: () => lavora(async () => { dati = await o.versioni.scegli(k); }) }, String(k + 1)))) : null,
      dati.avviso ? el("p", { class: "tv-avviso" }, dati.avviso) : null,
      el("button", { type: "button", class: "tv-btn", onclick: () => { linguetta = "prompt"; disegna(); } }, `✎ ${t("taverna.prompt.cambia")}`));
  }

  function pannelloPrompt() {
    const descrizione = el("textarea", { class: "tv-campo", id: "tv-prompt-descrizione", rows: 3, placeholder: t("taverna.prompt.descrizione_aiuto") });
    descrizione.value = dati.descrizione ?? "";
    const prompt = el("textarea", { class: "tv-campo", id: "tv-prompt-testo", rows: 6 });
    prompt.value = dati.prompt ?? "";
    const stile = el("input", { class: "tv-campo", id: "tv-prompt-stile", value: dati.stile ?? "" });
    const seme = el("input", { class: "tv-campo tv-corto", id: "tv-prompt-seme", type: "number", min: 0, value: String(dati.seme ?? 0) });
    const blocca = el("input", { type: "checkbox", id: "tv-prompt-blocca" });
    const valore = (nome) => pannello.querySelector(`input[name="${nome}"]:checked`)?.value;
    const campi = () => ({ descrizione: descrizione.value, prompt: prompt.value, stile: stile.value, inquadratura: valore("inquadratura"),
      formato: valore("formato"), servizio: valore("servizio") ?? "base", ...(blocca.checked ? { seme: Number(seme.value) || 0 } : {}) });
    const pannello = el("div", { class: "tv-foglio-prompt" },
      el("label", { for: "tv-prompt-descrizione" }, t("taverna.prompt.descrizione")), descrizione,
      el("button", { type: "button", class: "tv-btn tv-secondario", id: "tv-prompt-scrivi", disabled: occupato,
        onclick: () => {
          const prima = campi(); // letti prima che il pannello si ridisegni
          lavora(async () => { dati = { ...dati, ...prima, prompt: await o.scriviPrompt(prima.descrizione) }; });
        } },
      `✍ ${t("taverna.prompt.scrivi")}`),
      el("label", { for: "tv-prompt-testo" }, t("taverna.prompt.testo")), prompt,
      el("p", { class: "tv-aiuto" }, t("taverna.prompt.testo_aiuto")),
      el("span", { class: "tv-etichetta" }, t("taverna.prompt.inquadratura.titolo")),
      scelta("inquadratura", Object.keys(INQUADRATURE), dati.inquadratura, t("taverna.prompt.inquadratura.titolo")),
      o.tipo === "scena" ? el("span", { class: "tv-etichetta" }, t("taverna.prompt.formato.titolo")) : null,
      o.tipo === "scena" ? scelta("formato", Object.keys(FORMATI), dati.formato, t("taverna.prompt.formato.titolo")) : null,
      el("label", { for: "tv-prompt-stile" }, t("taverna.prompt.stile")), stile,
      o.tipo === "scena" ? el("div", { class: "riga spunta" }, blocca, el("label", { for: "tv-prompt-blocca" }, t("taverna.prompt.blocca")), seme) : null,
      o.tipo === "scena" ? el("span", { class: "tv-etichetta" }, t("taverna.prompt.servizio.titolo")) : null,
      o.tipo === "scena" ? el("div", { class: "tv-scelte" },
        el("label", { class: "tv-scelta" }, el("input", { type: "radio", name: "servizio", value: "base", checked: dati.servizio !== "pro" }), el("span", {}, t("taverna.prompt.servizio.base"))),
        el("label", { class: "tv-scelta" }, el("input", { type: "radio", name: "servizio", value: "pro", checked: dati.servizio === "pro", disabled: !o.proAttivo }),
          el("span", {}, o.proAttivo ? t("taverna.prompt.servizio.pro") : t("taverna.prompt.servizio.pro_spento")))) : null,
      el("button", { type: "button", class: "tv-btn", id: "tv-prompt-genera", disabled: occupato,
        onclick: () => {
          const scelti = campi(); // letti prima che il pannello si ridisegni
          lavora(async () => { dati = await o.genera(scelti); linguetta = "immagine"; });
        } }, `🎨 ${t("taverna.prompt.genera")}`));
    return pannello;
  }

  function disegna() {
    const tab = (k) => el("button", { type: "button", role: "tab", class: "tv-linguetta", "aria-selected": String(linguetta === k),
      onclick: () => { linguetta = k; disegna(); } }, t(`taverna.prompt.linguetta.${k}`));
    corpo.replaceChildren(
      el("div", { class: "tv-linguette", role: "tablist" }, tab("immagine"), tab("prompt")),
      linguetta === "immagine" ? pannelloImmagine() : pannelloPrompt(),
      occupato ? el("p", { class: "tv-pensa" }, t("taverna.prompt.lavoro")) : null,
      errore ? el("p", { class: "tv-errore", role: "alert" }, errore) : null);
  }

  const foglio = el("div", { class: "tv tv-foglio", role: "dialog", "aria-modal": "true", "aria-label": o.titolo },
    el("div", { class: "tv-foglio-box" },
      el("header", { class: "tv-foglio-testa" }, el("h2", {}, o.titolo),
        el("button", { type: "button", class: "tv-icona", "aria-label": t("menu.chiudi"), onclick: chiudi }, "×")),
      corpo));
  foglio.addEventListener("click", (e) => { if (e.target === foglio) chiudi(); });
  document.addEventListener("keydown", tasti);
  addEventListener("hashchange", chiudi);
  disegna();
  document.body.append(foglio);
  return { chiudi };
}
