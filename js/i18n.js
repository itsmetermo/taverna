import { risorsa } from "./risorse.js";
import { setting } from "./api.js";

let lingua = "it";
let testi = {};

export function t(chiave, valori = {}) {
  let s = testi[chiave] ?? chiave;
  for (const [k, v] of Object.entries(valori)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function applica(radice = document) {
  radice.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  radice.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
  radice.querySelectorAll("[data-i18n-ph]").forEach((el) => el.setAttribute("placeholder", t(el.dataset.i18nPh)));
}

const carica = (nome) => fetch(risorsa(`/i18n/${nome}.json`)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

/** Ogni tema può rinominare voci e titoli: i suoi testi si sovrappongono a quelli base. */
export async function imposta(nuova, salva = true) {
  lingua = nuova === "en" ? "en" : "it";
  const tema = localStorage.getItem("tema") ?? "cyberpunk";
  const [base, delTema] = await Promise.all([carica(lingua), carica(`${lingua}.${tema}`)]);
  testi = { ...base, ...delTema };
  document.documentElement.lang = lingua;
  localStorage.setItem("lingua", lingua);
  if (salva) setting("lingua", lingua).catch(() => {});
  applica();
  document.dispatchEvent(new CustomEvent("lingua-cambiata"));
}

export const linguaCorrente = () => lingua;
