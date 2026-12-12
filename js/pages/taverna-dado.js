/* Taverna: il dado da trascinare. Il giocatore lo lancia col dito; il risultato lo decide l'app (lancia()).
   I dadi sono solidi 3D veri: girano mentre volano, rimbalzano sui bordi con un tocco di suono e si posano sul numero vero.
   Critico e disastro hanno un effetto loro. */
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { creaDado, rotola, suono, COLORI } from "./taverna-dado3d.js";

/** Dadi da mostrare per la meccanica (tipo e colori). */
function dadiPer(meccanica, quanti) {
  switch (meccanica) {
    case "dualita": return [{ tipo: 12, colori: COLORI.speranza }, { tipo: 12, colori: COLORI.paura }];
    case "d10_critico": return [{ tipo: 10, colori: COLORI.rubino }];
    case "percentuale": return [{ tipo: 100, colori: COLORI.osso }, { tipo: 10, colori: COLORI.osso }];
    case "fate": return Array.from({ length: 4 }, () => ({ tipo: "F", colori: COLORI.osso }));
    case "pool_d6": return Array.from({ length: Math.max(1, quanti) }, () => ({ tipo: 6, colori: COLORI.osso }));
    default: return Array.from({ length: quanti }, () => ({ tipo: 20, colori: COLORI.base }));
  }
}

/** Valori da mostrare sulle facce per il risultato vero dell'app. */
function valoriPer(meccanica, r) {
  if (meccanica === "percentuale") {
    const n = r.totale % 100;
    return [`${Math.floor(n / 10)}0`, String(n % 10)];
  }
  if (meccanica === "d10_critico") return r.dadi.map((x) => String(x % 10));
  if (meccanica === "fate") return r.dadi.map((x) => ({ 1: "+", 0: "", "-1": "−" }[x] ?? ""));
  if (meccanica === "dualita") return r.dadi.map((x) => String(Math.abs(x)));
  return r.dadi.map(String);
}

/** Tipi dei dadi per il risultato (il d10 esplode, la Dualità può aggiungere un d6). */
function tipiPerRisultato(meccanica, r, base) {
  if (meccanica === "d10_critico") return r.dadi.map(() => ({ tipo: 10, colori: COLORI.rubino }));
  if (meccanica === "dualita" && r.dadi.length > 2) return [...base, { tipo: 6, colori: COLORI.osso }];
  if (meccanica !== "percentuale" && r.dadi.length !== base.length) return r.dadi.map(() => base[0]);
  return base;
}

const classeEsito = (e) => (e === "critico" || e === "successo" ? "ok" : e === "parziale" ? "mezzo" : "ko");

/** Scintille del critico: piccoli punti che partono dal centro in direzioni a caso. */
function scintille(pista) {
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
    const d = 90 + Math.random() * 90;
    const s = el("span", { class: "tv-scintilla", style: `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--ritardo:${Math.random() * 120}ms` });
    pista.append(s);
    setTimeout(() => s.remove(), 1400);
  }
}

/** Mostra il dado e aspetta il lancio. info: { titolo, valore, soglia, meccanica, livello, vantaggio }.
    lancia(): promessa con il risultato deciso dall'app. Si risolve con il risultato quando il dado si è fermato. */
export function lancioDado(info, lancia) {
  return new Promise((risolvi, rifiuta) => {
    const pista = el("div", { class: "tv-pista" }, el("div", { class: "tv-alone" }));
    const quanti = info.meccanica === "pool_d6" ? Math.max(1, info.valore + (info.vantaggio || 0)) : info.vantaggio ? 2 : 1;
    const tipi = dadiPer(info.meccanica, quanti);
    const lato = tipi.length > 3 ? 64 : tipi.length > 1 ? 92 : 132;
    let dadi = tipi.map((x) => creaDado(x.tipo, { lato, colori: x.colori }));
    const gruppo = el("div", { class: `tv-dadi${tipi.length > 1 ? " molti" : ""}`, role: "button", tabindex: "0", "aria-label": t("taverna.dado.lancia") },
      ...dadi.map((d) => d.nodo));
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
      box.classList.add("tv-rotola", "tv-lanciato");
      // Il gruppo parte al 55% dell'altezza della pista: i bordi sopra e sotto non sono simmetrici.
      const limiteX = Math.max(0, pista.clientWidth / 2 - gruppo.offsetWidth / 2);
      const sopra = -Math.max(0, pista.clientHeight * 0.55 - gruppo.offsetHeight / 2);
      const sotto = Math.max(0, pista.clientHeight * 0.45 - gruppo.offsetHeight / 2);
      let { x, y } = pos;
      let vx_ = vx || (Math.random() - 0.5) * 40;
      let vy_ = vy || -30 - Math.random() * 20;
      let giro = rotola(dadi, { energia: Math.min(2, Math.hypot(vx_, vy_) / 25) });
      let fermo = false;
      const passo = () => {
        x += vx_; y += vy_; vx_ *= 0.93; vy_ *= 0.93;
        if (Math.abs(x) > limiteX) { x = Math.sign(x) * limiteX; vx_ = -vx_ * 0.8; suono("tocco", Math.abs(vx_) / 20); }
        if (y < sopra || y > sotto) { y = y < sopra ? sopra : sotto; vy_ = -vy_ * 0.8; suono("tocco", Math.abs(vy_) / 20); }
        sposta(x, y);
        if (!fermo && Math.hypot(vx_, vy_) > 0.15) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
      try {
        const [r] = await Promise.all([lancia(), new Promise((ok) => setTimeout(ok, 900))]);
        const tipiFinali = tipiPerRisultato(info.meccanica, r, tipi);
        if (tipiFinali.length !== dadi.length) {
          // Il d10 è esploso (o c'è un dado in più): compaiono gli altri dadi, già in volo.
          giro.ferma();
          dadi = tipiFinali.map((x) => creaDado(x.tipo, { lato: tipiFinali.length > 3 ? 64 : 92, colori: x.colori }));
          gruppo.classList.add("molti");
          gruppo.replaceChildren(...dadi.map((d) => d.nodo));
          giro = rotola(dadi, { energia: 1 });
        }
        await giro.posa(valoriPer(info.meccanica, r));
        fermo = true;
        box.classList.remove("tv-rotola");
        // Il dado torna al centro piano piano, così il risultato sotto si legge.
        gruppo.style.transition = "transform .45s cubic-bezier(.2, .8, .2, 1)";
        sposta(0, 0);
        box.classList.add(`tv-esito-${r.esito}`);
        if (r.esito === "critico") scintille(pista);
        risultato.replaceChildren(el("strong", { class: classeEsito(r.esito) }, t(`taverna.esito.${r.esito}`)),
          el("span", { class: "tv-suggerimento-dado" }, `${t("taverna.dado.totale")} ${r.totale}`));
        setTimeout(() => { chiudi(); risolvi(r); }, 1700);
      } catch (e) {
        fermo = true;
        giro.ferma();
        chiudi();
        rifiuta(e);
      }
    }

    gruppo.addEventListener("pointerdown", (e) => {
      if (lanciato) return;
      gruppo.setPointerCapture(e.pointerId);
      inizio = { x: e.clientX - pos.x, y: e.clientY - pos.y, ux: e.clientX, uy: e.clientY, ut: performance.now() };
    });
    gruppo.addEventListener("pointermove", (e) => {
      if (!inizio || lanciato) return;
      sposta(e.clientX - inizio.x, e.clientY - inizio.y);
      inizio.vx = ((e.clientX - inizio.ux) / Math.max(1, performance.now() - inizio.ut)) * 16;
      inizio.vy = ((e.clientY - inizio.uy) / Math.max(1, performance.now() - inizio.ut)) * 16;
      Object.assign(inizio, { ux: e.clientX, uy: e.clientY, ut: performance.now() });
    });
    gruppo.addEventListener("pointerup", () => {
      if (!inizio) return;
      // Dito fermo prima di alzarlo: niente velocità vecchia, il dado rotola piano.
      const fermoDaTroppo = performance.now() - inizio.ut > 80;
      const { vx = 0, vy = 0 } = fermoDaTroppo ? {} : inizio;
      inizio = null;
      suono("tocco", 0.6); // sblocca l'audio su iPhone: serve un gesto
      tira(vx * 1.4, vy * 1.4);
    });
    // iOS può annullare il tocco (gesto dal bordo, notifica): il dado torna al centro e si può riprovare.
    const annullaTocco = () => { if (inizio && !lanciato) { inizio = null; sposta(0, 0); } };
    gruppo.addEventListener("pointercancel", annullaTocco);
    gruppo.addEventListener("lostpointercapture", () => { if (inizio && !lanciato) annullaTocco(); });
    gruppo.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); suono("tocco", 0.6); tira(); } });
  });
}
