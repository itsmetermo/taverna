/** Crea un elemento: el("button", { class: "pulsante", onclick: f }, "testo"). */
export function el(tag, attrs = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "i18n") e.dataset.i18n = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...figli.flat().filter((f) => f !== null && f !== undefined));
  return e;
}

export const minuti = (s) => {
  const p = (n) => String(Math.floor(n)).padStart(2, "0");
  return `${p(s / 3600)}:${p((s / 60) % 60)}:${p(s % 60)}`;
};
