import { applica, t } from "./i18n.js";

let aperto = null;

export function chiudi() {
  if (!aperto) return;
  aperto.osservatore?.disconnect();
  aperto.menu.remove();
  aperto.origine.setAttribute("aria-expanded", "false");
  aperto = null;
}

/** Apre un menù rapido accanto a `origine`. `contenuto(corpo)` riempie il menù. */
export function apri(origine, titolo, contenuto, azioneTitolo) {
  const eraLoStesso = aperto?.origine === origine;
  chiudi();
  if (eraLoStesso) return;

  const menu = document.createElement("section");
  menu.className = "menu-rapido";
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", titolo);
  menu.innerHTML = `<div class="testa"><h3></h3></div><div class="corpo"></div>`;
  menu.querySelector("h3").textContent = titolo;
  const testa = menu.querySelector(".testa");
  if (azioneTitolo) testa.append(azioneTitolo);
  const x = document.createElement("button");
  x.className = "pulsante";
  x.type = "button";
  x.textContent = "×";
  x.setAttribute("aria-label", t("menu.chiudi"));
  x.addEventListener("click", chiudi);
  testa.append(x);
  const pronto = contenuto(menu.querySelector(".corpo"));
  applica(menu);
  document.body.append(menu);

  const posiziona = () => {
    const r = origine.getBoundingClientRect();
    const larg = menu.offsetWidth, alt = menu.offsetHeight;
    const left = Math.min(Math.max(12, r.left), innerWidth - larg - 12);
    const sotto = r.bottom + 8 + alt < innerHeight;
    menu.style.left = `${left}px`;
    // Mai oltre il bordo inferiore: se il menù è alto resta nello schermo e scorre al suo interno.
    const top = Math.min(sotto ? r.bottom + 8 : r.top - alt - 8, innerHeight - alt - 12);
    menu.style.top = `${Math.max(12, top)}px`;
  };
  posiziona();
  // I menu che caricano dati (scontro, scaletta...) crescono dopo: li riposiziono quando sono pronti.
  if (pronto instanceof Promise) {
    pronto.then(() => { applica(menu); posiziona(); })
      .catch((err) => { menu.querySelector(".corpo").append(Object.assign(document.createElement("p"), { className: "tenue", textContent: `${t("errore")}: ${err.message}` })); });
  }

  // Quando il contenuto cambia (turni aggiunti, testi caricati) il menù cambia altezza: lo riposiziono.
  const osservatore = typeof ResizeObserver === "function" ? new ResizeObserver(posiziona) : null;
  osservatore?.observe(menu);

  origine.setAttribute("aria-expanded", "true");
  aperto = { menu, origine, osservatore };
  x.focus();
}

document.addEventListener("keydown", (e) => { if (e.key === "Escape") chiudi(); });
document.addEventListener("pointerdown", (e) => {
  if (aperto && !aperto.menu.contains(e.target) && !aperto.origine.contains(e.target)) chiudi();
});
