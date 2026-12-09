import { applica } from "./i18n.js";
import { chiudi } from "./popover.js";

const pagine = {};

export function registra(nome, render) { pagine[nome] = render; }

/** Le pagine ricevono (main, parametri): i parametri vengono da "#/pagina?chiave=valore". */

export function avvia() {
  window.addEventListener("hashchange", mostra);
  document.addEventListener("lingua-cambiata", mostra);
  mostra();
}

function mostra() {
  const [percorso, query = ""] = location.hash.replace(/^#\//, "").split("?");
  const nome = percorso || "plancia";
  const render = pagine[nome] ?? pagine.plancia;
  const parametri = new URLSearchParams(query);
  chiudi();
  document.querySelectorAll(".voce").forEach((a) => {
    const attiva = a.dataset.pagina === nome;
    a.classList.toggle("attiva", attiva);
    if (attiva) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const main = document.getElementById("pagina");
  main.replaceChildren();
  window.scrollTo(0, 0);
  render(main, parametri);
  applica(main);
}
