/* Taverna: il dado da trascinare. Il giocatore lo lancia col dito; il risultato lo decide l'app (lancia()),
   il dado rotola e si ferma sul numero vero. */
import { el } from "../dom.js";
import { t } from "../i18n.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/** Forma del dado: d20 esagono con facce, d12 pentagono, d10 aquilone, d6 e Fate quadrati. */
function forma(tipo, colore) {
  const g = svg("g", {});
  const tinta = { fill: colore, stroke: "#ffffff30", "stroke-width": "1.5" };
  if (tipo === 20) {
    g.append(svg("polygon", { points: "50,4 90,27 90,73 50,96 10,73 10,27", ...tinta }),
      svg("polygon", { points: "50,22 76,66 24,66", fill: "#ffffff0d", stroke: "#ffffff30", "stroke-width": "1.2" }),
      svg("path", { d: "M50 4 L50 22 M90 27 L76 66 M10 27 L24 66 M50 96 L24 66 M50 96 L76 66 M10 73 L24 66 M90 73 L76 66 M10 27 L50 22 L90 27", stroke: "#ffffff25", fill: "none" }));
  } else if (tipo === 12) {
    g.append(svg("polygon", { points: "50,5 93,36 77,90 23,90 7,36", ...tinta }), svg("polygon", { points: "50,24 72,40 64,68 36,68 28,40", fill: "#ffffff0d", stroke: "#ffffff25" }));
  } else if (tipo === 10 || tipo === 100) {
    g.append(svg("polygon", { points: "50,4 94,46 50,96 6,46", ...tinta }), svg("path", { d: "M6 46 L50 60 L94 46 M50 60 L50 96", stroke: "#ffffff25", fill: "none" }));
  } else {
    g.append(svg("rect", { x: "10", y: "10", width: "80", height: "80", rx: "16", ...tinta }));
  }
  return g;
}

function dado(tipo, valore, colore = "#14161d") {
  const s = svg("svg", { viewBox: "0 0 100 100", class: "tv-dado", "aria-hidden": "true" });
  const scritta = svg("text", { x: "50", y: tipo === 20 ? "56" : tipo === 10 || tipo === 100 ? "52" : "62", "text-anchor": "middle",
    "font-size": tipo === "F" ? "44" : String(valore).length > 2 ? "22" : "28" });
  scritta.textContent = tipo === "F" ? ({ 1: "+", 0: "", "-1": "−" }[valore] ?? "") : String(valore);
  s.append(forma(tipo, colore), scritta);
  return s;
}

/** Quali dadi mostrare per la meccanica del sistema; con il risultato, i loro valori veri. */
function dadiPer(meccanica, quanti, valori) {
  const v = (i, max) => valori?.[i] ?? Math.ceil(Math.random() * max);
  switch (meccanica) {
    case "dualita": return [dado(12, v(0, 12), "#5a4510"), dado(12, v(1, 12), "#2a1846"), ...(valori?.[2] !== undefined ? [dado(6, Math.abs(valori[2]))] : [])];
    case "d10_critico": return (valori ?? [v(0, 10)]).map((x) => dado(10, x));
    case "percentuale": return [dado(100, valori ? valori[0] : v(0, 100))];
    case "fate": return Array.from({ length: 4 }, (_, i) => dado("F", valori ? valori[i] : Math.floor(Math.random() * 3) - 1));
    case "pool_d6": return Array.from({ length: valori?.length ?? Math.max(1, quanti) }, (_, i) => dado(6, v(i, 6)));
    default: return Array.from({ length: valori?.length ?? quanti }, (_, i) => dado(20, v(i, 20)));
  }
}

const classeEsito = (e) => (e === "critico" || e === "successo" ? "ok" : e === "parziale" ? "mezzo" : "ko");

/** Mostra il dado e aspetta il lancio. info: { titolo, valore, soglia, meccanica, livello, vantaggio }.
    lancia(): promessa con il risultato deciso dall'app. Si risolve con il risultato quando il dado si è fermato. */
export function lancioDado(info, lancia) {
  return new Promise((risolvi, rifiuta) => {
    const pista = el("div", { class: "tv-pista" }, el("div", { class: "tv-alone" }));
    const quanti = info.meccanica === "pool_d6" ? Math.max(1, info.valore + (info.vantaggio || 0)) : info.vantaggio ? 2 : 1;
    const gruppo = el("div", { class: `tv-dadi${quanti > 2 || info.meccanica === "fate" || info.meccanica === "dualita" ? " molti" : ""}`,
      role: "button", tabindex: "0", "aria-label": t("taverna.dado.lancia") }, dadiPer(info.meccanica, quanti));
    pista.append(gruppo);
    const segno = info.valore >= 0 && ["d20", "d20_sotto", "dualita", "fate"].includes(info.meccanica) ? "+" : "";
    const sopra = info.meccanica === "pool_d6" ? `${quanti} d6 · ${t(`taverna.posizione.${info.soglia}`)}`
      : info.meccanica === "percentuale" || info.meccanica === "d20_sotto" ? `${t("taverna.dado.sotto")} ${info.soglia}`
        : `${t("taverna.dado.cd")} ${info.soglia}`;
    const risultato = el("div", { class: "tv-risultato", "aria-live": "polite" }, el("p", { class: "tv-suggerimento-dado" }, t("taverna.dado.trascina")));
    const annulla = el("button", { class: "tv-icona tv-muto tv-annulla", type: "button", "aria-label": t("menu.chiudi") }, "×");
    const box = el("div", { class: "tv-dado-box" }, annulla,
      el("h3", {}, info.titolo),
      el("div", { class: "tv-mod" }, info.meccanica === "pool_d6" ? null : el("b", { class: info.valore < 0 ? "neg" : "" }, `${segno}${info.valore}`),
        info.meccanica === "pool_d6" ? "" : " · ", el("i", {}, sopra)),
      pista, risultato);
    const velo = el("div", { class: "tv tv-dado-velo", role: "dialog", "aria-modal": "true", "aria-label": info.titolo }, box);
    document.body.append(velo);
    gruppo.focus();
    // Chiuso prima del lancio (×, Esc, indietro): niente tiro, la promessa si chiude con "annullato".
    const chiudi = () => {
      removeEventListener("hashchange", chiudi);
      document.removeEventListener("keydown", esc);
      if (!velo.isConnected) return;
      velo.remove();
      if (!lanciato) rifiuta(Object.assign(new Error(t("taverna.dado.annullato")), { annullato: true }));
    };
    const esc = (e) => { if (e.key === "Escape" && !lanciato) chiudi(); };
    annulla.addEventListener("click", () => { if (!lanciato) chiudi(); });
    addEventListener("hashchange", chiudi);
    document.addEventListener("keydown", esc);

    let inizio = null;
    let lanciato = false;
    const pos = { x: 0, y: 0 };
    const sposta = (x, y) => { pos.x = x; pos.y = y; gruppo.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`; };

    async function tira(vx, vy) {
      if (lanciato) return;
      lanciato = true;
      risultato.replaceChildren();
      box.classList.add("tv-rotola");
      const limiteX = pista.clientWidth / 2 - 60;
      const limiteY = pista.clientHeight / 2 - 60;
      let { x, y } = pos;
      let vx_ = vx || (Math.random() - .5) * 40, vy_ = vy || -30 - Math.random() * 20;
      const cambia = setInterval(() => gruppo.replaceChildren(...dadiPer(info.meccanica, quanti)), 90);
      let fermo = false;
      const passo = () => {
        x += vx_; y += vy_; vx_ *= .93; vy_ *= .93;
        if (Math.abs(x) > limiteX) { x = Math.sign(x) * limiteX; vx_ = -vx_; }
        if (Math.abs(y) > limiteY) { y = Math.sign(y) * limiteY; vy_ = -vy_; }
        sposta(x, y);
        if (!fermo) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
      try {
        const [r] = await Promise.all([lancia(), new Promise((ok) => setTimeout(ok, 1100))]);
        clearInterval(cambia);
        fermo = true;
        box.classList.remove("tv-rotola");
        gruppo.replaceChildren(...dadiPer(info.meccanica, quanti, info.meccanica === "percentuale" ? [r.totale] : r.dadi));
        risultato.replaceChildren(el("strong", { class: classeEsito(r.esito) }, t(`taverna.esito.${r.esito}`)),
          el("span", { class: "tv-suggerimento-dado" }, `${t("taverna.dado.totale")} ${r.totale}`));
        setTimeout(() => { chiudi(); risolvi(r); }, 1600);
      } catch (e) {
        clearInterval(cambia);
        fermo = true;
        chiudi();
        rifiuta(e);
      }
    }

    gruppo.addEventListener("pointerdown", (e) => {
      if (lanciato) return;
      gruppo.setPointerCapture(e.pointerId);
      inizio = { x: e.clientX, y: e.clientY, t: performance.now(), ux: e.clientX, uy: e.clientY, ut: performance.now() };
    });
    gruppo.addEventListener("pointermove", (e) => {
      if (!inizio || lanciato) return;
      sposta(e.clientX - inizio.x, e.clientY - inizio.y);
      inizio.vx = (e.clientX - inizio.ux) / Math.max(1, performance.now() - inizio.ut) * 16;
      inizio.vy = (e.clientY - inizio.uy) / Math.max(1, performance.now() - inizio.ut) * 16;
      Object.assign(inizio, { ux: e.clientX, uy: e.clientY, ut: performance.now() });
    });
    gruppo.addEventListener("pointerup", () => {
      if (!inizio) return;
      // Dito fermo prima di alzarlo: niente velocità vecchia, il dado rotola piano.
      const fermoDaTroppo = performance.now() - inizio.ut > 80;
      const { vx = 0, vy = 0 } = fermoDaTroppo ? {} : inizio;
      inizio = null;
      tira(vx * 1.4, vy * 1.4);
    });
    // iOS può annullare il tocco (gesto dal bordo, notifica): il dado torna al centro e si può riprovare.
    const annullaTocco = () => { if (inizio && !lanciato) { inizio = null; sposta(0, 0); } };
    gruppo.addEventListener("pointercancel", annullaTocco);
    gruppo.addEventListener("lostpointercapture", () => { if (inizio && !lanciato) annullaTocco(); });
    gruppo.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tira(); } });
  });
}
