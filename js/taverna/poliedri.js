/* Taverna: geometria dei dadi 3D (d4, d6, d8, d10, d12, d20 e dado Fate), senza librerie.
   Dai vertici si trovano le facce (inviluppo convesso), le normali e un "alto" per ogni faccia, così il numero resta dritto.
   Le rotazioni usano i quaternioni: il dado gira libero e poi si posa sulla faccia del risultato vero. */

const EPS = 1e-6;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));

const PHI = (1 + Math.sqrt(5)) / 2;
const segni = (...xs) => xs.reduce((acc, x) => acc.flatMap((p) => (x === 0 ? [[...p, 0]] : [[...p, x], [...p, -x]])), [[]]);

function verticiDi(lati) {
  if (lati === 4) return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  if (lati === 6) return segni(1, 1, 1);
  if (lati === 8) return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  if (lati === 12) {
    const a = 1 / PHI;
    return [...segni(1, 1, 1), ...segni(0, a, PHI), ...segni(a, PHI, 0).map(([x, y]) => [x, y, 0]), ...segni(PHI, 0, a).map(([x, , z]) => [x, 0, z])];
  }
  if (lati === 20) return [...segni(0, 1, PHI), ...segni(1, PHI, 0).map(([x, y]) => [x, y, 0]), ...segni(PHI, 0, 1).map(([x, , z]) => [x, 0, z])];
  // d10: trapezoedro pentagonale. Anello a z alterno ±z0 scelto perché i quattro punti di ogni faccia stiano su un piano.
  const h = 1.15;
  const z0 = (h * (1 - Math.cos(Math.PI / 5))) / (1 + Math.cos(Math.PI / 5));
  const anello = Array.from({ length: 10 }, (_, k) => [Math.cos((k * Math.PI) / 5), Math.sin((k * Math.PI) / 5), k % 2 ? -z0 : z0]);
  return [[0, 0, h], [0, 0, -h], ...anello];
}

/** Facce dell'inviluppo convesso: insiemi di vertici complanari con tutti gli altri da una parte, in ordine attorno al centro. */
function facce(vertici) {
  const trovate = new Map();
  const n = vertici.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let normale = cross(sub(vertici[j], vertici[i]), sub(vertici[k], vertici[i]));
    if (len(normale) < EPS) continue;
    normale = norm(normale);
    const d = dot(normale, vertici[i]);
    const lati = vertici.map((v) => dot(normale, v) - d);
    if (lati.every((x) => x <= 1e-4)) { /* normale già verso l'esterno */ } else if (lati.every((x) => x >= -1e-4)) normale = mul(normale, -1);
    else continue;
    const sulPiano = vertici.map((_, q) => q).filter((q) => Math.abs(lati[q]) < 1e-4);
    const chiave = sulPiano.join(",");
    if (!trovate.has(chiave)) trovate.set(chiave, { indici: sulPiano, normale });
  }
  return [...trovate.values()].map(({ indici, normale }) => {
    const c = mul(indici.reduce((s, q) => add(s, vertici[q]), [0, 0, 0]), 1 / indici.length);
    const asse = norm(sub(vertici[indici[0]], c));
    const altro = cross(normale, asse);
    const angolo = (q) => { const r = sub(vertici[q], c); return Math.atan2(dot(r, altro), dot(r, asse)); };
    return { punti: [...indici].sort((a, b) => angolo(a) - angolo(b)).map((q) => vertici[q]), normale, centro: c };
  });
}

/** "Alto" della faccia: verso un vertice; per il cubo verso il centro di un lato, per il d10 verso il polo. */
function alto(faccia, lati) {
  const { punti, centro, normale } = faccia;
  let verso;
  if (lati === 6) verso = sub(mul(add(punti[0], punti[1]), 0.5), centro);
  else if (lati === 10) verso = sub(punti.reduce((m, p) => (Math.abs(p[2]) > Math.abs(m[2]) ? p : m)), centro);
  else verso = sub(punti[0], centro);
  return norm(sub(verso, mul(normale, dot(verso, normale))));
}

/** Numeri sulle facce: opposte con somma costante (come i dadi veri), d10 da 0 a 9, Fate + + − − e vuoto. */
function numera(facceDado, lati) {
  const valori = new Array(facceDado.length).fill(null);
  const primo = lati === 10 ? 0 : 1;
  const ultimo = lati === 10 ? 9 : lati;
  let prossimo = primo;
  facceDado.forEach((f, i) => {
    if (valori[i] !== null) return;
    valori[i] = prossimo++;
    const opposta = facceDado.findIndex((g, k) => k !== i && valori[k] === null && dot(g.normale, f.normale) < -0.999);
    if (opposta >= 0) valori[opposta] = primo + ultimo - valori[i];
  });
  // Facce senza opposta (d4): numeri in ordine.
  let resto = Math.max(...valori.filter((v) => v !== null), primo - 1) + 1;
  return valori.map((v) => v ?? resto++);
}

const cache = new Map();

/** Dado pronto: facce con punti, normale, centro, alto, destra e valore. raggio = mezzo lato del dado in pixel. */
export function poliedro(tipo, raggio) {
  const chiave = `${tipo}:${raggio}`;
  if (cache.has(chiave)) return cache.get(chiave);
  const lati = tipo === "F" ? 6 : tipo === 100 ? 10 : tipo;
  const grezzi = verticiDi(lati);
  const scala = raggio / Math.max(...grezzi.map(len));
  const facceDado = facce(grezzi.map((v) => mul(v, scala)));
  const valori = numera(facceDado, lati);
  const fate = { 1: "+", 6: "+", 2: "−", 5: "−", 3: "", 4: "" };
  const pronto = facceDado.map((f, i) => {
    const su = alto(f, lati);
    const destra = cross(f.normale, su);
    const valore = tipo === "F" ? fate[valori[i]] : tipo === 100 ? `${valori[i]}0` : String(valori[i]);
    return { ...f, su, destra, valore };
  });
  cache.set(chiave, pronto);
  return pronto;
}

/* Quaternioni [w, x, y, z]. */
export const qMul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
export const qAsse = (asse, angolo) => { const s = Math.sin(angolo / 2); const a = norm(asse); return [Math.cos(angolo / 2), a[0] * s, a[1] * s, a[2] * s]; };
export const qInversa = (q) => [q[0], -q[1], -q[2], -q[3]];

/** Asse e angolo di un quaternione (angolo tra 0 e 2π). */
export function qAsseAngolo(q) {
  const w = Math.max(-1, Math.min(1, q[0]));
  const s = Math.sqrt(1 - w * w);
  return { asse: s < EPS ? [0, 0, 1] : [q[1] / s, q[2] / s, q[3] / s], angolo: 2 * Math.acos(w) };
}

/** Matrice 3×3 (per righe) da quaternione. */
export function qMatrice([w, x, y, z]) {
  return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
}

/** Quaternione da matrice di rotazione (per righe). */
function quaternioneDa(m) {
  const tr = m[0][0] + m[1][1] + m[2][2];
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return [s / 4, (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s]; }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; return [(m[2][1] - m[1][2]) / s, s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s]; }
  if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; return [(m[0][2] - m[2][0]) / s, (m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s]; }
  const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2;
  return [(m[1][0] - m[0][1]) / s, (m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4];
}

/** Rotazione che porta la faccia verso chi guarda (asse z dello schermo) con il numero dritto (alto = −y in CSS). */
export function rotazionePer(faccia) {
  return quaternioneDa([faccia.destra, mul(faccia.su, -1), faccia.normale]);
}

/** CSS matrix3d da una matrice 3×3 per righe (colonne in CSS) e uno spostamento. */
export function matrix3d(m, t = [0, 0, 0]) {
  return `matrix3d(${m[0][0]},${m[1][0]},${m[2][0]},0,${m[0][1]},${m[1][1]},${m[2][1]},0,${m[0][2]},${m[1][2]},${m[2][2]},0,${t[0]},${t[1]},${t[2]},1)`;
}

/** Ruota un vettore con una matrice per righe. */
export const ruota = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
