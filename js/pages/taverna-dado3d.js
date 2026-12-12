/* Taverna: dadi 3D disegnati in CSS (facce vere, luce che cambia mentre girano), suono sintetizzato e vibrazione.
   Il dado gira libero finché l'app non ha deciso il risultato, poi rallenta e si posa sulla faccia giusta. */
import { el } from "../dom.js";
import { poliedro, qMul, qAsse, qInversa, qAsseAngolo, qMatrice, rotazionePer, matrix3d, ruota, dot } from "../taverna/poliedri.js";

const LUCE = (() => { const v = [-0.35, -0.55, 0.76]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
export const COLORI = {
  base: { chiaro: "#2b3346", scuro: "#0b0e15", numero: "#f2c14e" },
  speranza: { chiaro: "#e7c35a", scuro: "#7a5a12", numero: "#1b1405" },
  paura: { chiaro: "#7b52b8", scuro: "#23103d", numero: "#f1e6ff" },
  osso: { chiaro: "#f6f0e2", scuro: "#b9ad93", numero: "#1d1b18" },
  rubino: { chiaro: "#b8323f", scuro: "#3b0b12", numero: "#ffe7c2" },
};
const lento = () => matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const PROSPETTIVA = 900;
const per = (A, B) => A.map((riga) => [0, 1, 2].map((j) => riga[0] * B[0][j] + riga[1] * B[1][j] + riga[2] * B[2][j]));

/**
 * Un dado 3D. tipo: 4, 6, 8, 10, 12, 20, 100 (decine) o "F" (Fate).
 * Niente preserve-3d: ogni faccia riceve la sua trasformazione completa (rotazione del dado × posa della faccia) e le facce
 * girate dietro si nascondono. Così nessun browser riordina male le facce (succedeva col d10 su Chrome).
 */
export function creaDado(tipo, { lato = 120, colori = COLORI.base } = {}) {
  const r = lato / 2;
  const facce = poliedro(tipo, r);
  const corpo = el("div", { class: "tv-corpo3d" });
  const elementi = facce.map((f) => {
    const pts = f.punti.map((p) => { const d = [p[0] - f.centro[0], p[1] - f.centro[1], p[2] - f.centro[2]]; return [dot(d, f.destra), -dot(d, f.su)]; });
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Raggio della circonferenza inscritta: decide quanto è grande il numero.
    const dentro = Math.min(...pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.abs(a[0] * b[1] - a[1] * b[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]); }));
    const posa = [[f.destra[0], -f.su[0], f.normale[0]], [f.destra[1], -f.su[1], f.normale[1]], [f.destra[2], -f.su[2], f.normale[2]]];
    const ombra = el("div", { class: "tv-faccia-ombra" });
    const sottolineato = ["6", "9"].includes(f.valore) && tipo !== 6 && tipo !== "F";
    // La casella stretta attorno al poligono; l'origine (centro della faccia) cade nel centro del dado.
    const faccia = el("div", { class: "tv-faccia", "data-valore": f.valore, style: [`width:${x1 - x0}px`, `height:${y1 - y0}px`,
      `left:calc(50% + ${x0}px)`, `top:calc(50% + ${y0}px)`, `transform-origin:${-x0}px ${-y0}px`,
      `clip-path:polygon(${pts.map(([x, y]) => `${((x - x0) / (x1 - x0)) * 100}% ${((y - y0) / (y1 - y0)) * 100}%`).join(",")})`,
      `--chiaro:${colori.chiaro}`, `--scuro:${colori.scuro}`, `--numero:${colori.numero}`,
      `font-size:${Math.max(10, dentro * (f.valore.length > 1 ? 0.62 : 0.9))}px`].join(";") },
    el("span", { class: sottolineato ? "tv-sottolineato" : "", style: `left:${-x0}px;top:${-y0}px` }, f.valore), ombra);
    return { faccia, ombra, normale: f.normale, centro: f.centro, posa, visibile: true };
  });
  corpo.append(...elementi.map((x) => x.faccia));
  const nodo = el("div", { class: "tv-dado3d", style: `width:${lato}px;height:${lato}px` }, corpo, el("div", { class: "tv-ombra-dado" }));
  const d = { nodo, tipo, facce, q: qAsse([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], Math.random() * 6.28),
    asse: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], omega: 9 + Math.random() * 6, fermo: false, arrivo: null };
  d.applica = () => {
    const m = qMatrice(d.q);
    for (const x of elementi) {
      const n = ruota(m, x.normale);
      const visibile = n[2] > -0.08;
      if (visibile !== x.visibile) { x.faccia.style.visibility = visibile ? "visible" : "hidden"; x.visibile = visibile; }
      if (!visibile) continue;
      x.faccia.style.transform = `perspective(${PROSPETTIVA}px) ${matrix3d(per(m, x.posa), ruota(m, x.centro))}`;
      x.ombra.style.opacity = String(0.7 * (1 - Math.max(0, dot(n, LUCE))));
    }
  };
  d.applica();
  return d;
}

/** Orientamento finale per mostrare "valore" verso chi guarda, un po' ruotato come un dado vero. */
function orientamento(d, valore) {
  const faccia = d.facce.find((f) => f.valore === String(valore)) ?? d.facce[0];
  return qMul(qAsse([0, 0, 1], (Math.random() - 0.5) * 0.5), rotazionePer(faccia));
}

/** Suono dei dadi, sintetizzato (niente file): tocco sul tavolo e colpo finale. */
let audio = null;
export function suono(tipo = "tocco", forza = 1) {
  try {
    if (localStorage.getItem("tv_suoni") === "0") return;
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const ora = audio.currentTime;
    const durata = tipo === "posa" ? 0.16 : 0.07;
    const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * durata), audio.sampleRate);
    const dati = buffer.getChannelData(0);
    for (let i = 0; i < dati.length; i++) dati[i] = (Math.random() * 2 - 1) * (1 - i / dati.length) ** (tipo === "posa" ? 2 : 4);
    const fonte = audio.createBufferSource();
    fonte.buffer = buffer;
    const filtro = audio.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.frequency.value = tipo === "posa" ? 900 : 2200 + Math.random() * 1200;
    const volume = audio.createGain();
    volume.gain.value = Math.min(0.5, 0.18 * forza);
    fonte.connect(filtro).connect(volume).connect(audio.destination);
    fonte.start(ora);
    navigator.vibrate?.(tipo === "posa" ? 18 : 6);
  } catch (e) {
    console.warn("Taverna: suono dei dadi non disponibile", e);
  }
}

/** Fa girare i dadi finché non arriva il risultato. Restituisce { posa(valori, durata) → Promise }. */
export function rotola(dadi, { energia = 1 } = {}) {
  let ultimo = performance.now();
  let fine = null;
  let attivo = true;
  const finito = new Promise((ok) => { fine = ok; });
  for (const d of dadi) d.omega *= 0.6 + energia * 0.6;
  function frame(ora) {
    if (!attivo) return;
    const dt = Math.min(0.05, (ora - ultimo) / 1000);
    ultimo = ora;
    for (const d of dadi) {
      if (d.fermo) continue;
      if (d.arrivo) {
        const t = Math.max(0, Math.min(1, (ora - d.arrivo.inizio) / d.arrivo.durata));
        const e = 1 - (1 - t) ** 3;
        d.q = qMul(d.arrivo.fine, qAsse(d.arrivo.asse, d.arrivo.angolo * (1 - e)));
        if (t >= 1) { d.fermo = true; suono("posa"); }
      } else {
        d.q = qMul(d.q, qAsse(d.asse, d.omega * dt));
        d.omega = Math.max(5, d.omega * 0.995);
      }
      d.applica();
    }
    if (dadi.every((d) => d.fermo)) { attivo = false; fine(); } else requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {
    /** Ferma subito l'animazione (dadi sostituiti, finestra chiusa, errore). */
    ferma() { attivo = false; fine(); },
    posa(valori, durata = 950) {
      dadi.forEach((d, i) => {
        const arrivo = orientamento(d, valori[i]);
        if (lento()) { d.q = arrivo; d.fermo = true; d.applica(); return; }
        const { asse, angolo } = qAsseAngolo(qMul(qInversa(arrivo), d.q));
        // Un giro in più prima di posarsi: stessa posizione di partenza (2π), ma il dado rallenta in modo naturale.
        d.arrivo = { fine: arrivo, asse, angolo: angolo + 2 * Math.PI, inizio: performance.now() + i * 90, durata };
      });
      if (dadi.every((d) => d.fermo)) fine();
      return finito;
    },
  };
}
