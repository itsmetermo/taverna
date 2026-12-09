/* Taverna: il racconto come in un libro. Nomi colorati (PG, compagno, PNG, luoghi), dialoghi in corsivo,
   intestazioni di scena e scheda dell'azione del giocatore. Il testo dell'AI entra solo come testo, mai come HTML. */
import { el } from "../dom.js";
import { t } from "../i18n.js";
import { testo as tx } from "../sistemi.js";
import { immagine, descrizioneRitratto } from "../taverna/immagini.js";

const fuga = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MOMENTI = { alba: "alba", mattina: "mattina", pomeriggio: "pomeriggio", sera: "sera", notte: "notte" };

/** Nomi da colorare: PG, compagno ed entità che il master ha segnalato. */
export function nomiDaColorare(p) {
  const nomi = new Map();
  for (const e of p.entita ?? []) nomi.set(e.nome, `tv-n-${e.tipo}`);
  for (const m of p.memoria ?? []) if (m.tipo === "png" || m.tipo === "luogo") nomi.set(m.nome, m.tipo === "png" ? "tv-n-png" : "tv-n-luogo");
  if (p.compagno?.nome) nomi.set(p.compagno.nome, "tv-n-pg2");
  p.giocatori.forEach((g, i) => nomi.set(g.nome, i === 0 ? "tv-n-pg" : "tv-n-pg2"));
  return nomi;
}

function conNomi(frase, nomi, re) {
  if (!re) return [frase];
  const pezzi = [];
  let ultimo = 0;
  for (const m of frase.matchAll(re)) {
    const inizio = m.index + m[1].length; // m[1]: il carattere prima del nome (niente lookbehind: Safari vecchi)
    if (inizio > ultimo) pezzi.push(frase.slice(ultimo, inizio));
    const classe = [...nomi].find(([n]) => n.toLowerCase() === m[2].toLowerCase())?.[1] ?? "tv-n-png";
    pezzi.push(el("span", { class: classe }, m[2]));
    ultimo = inizio + m[2].length;
  }
  pezzi.push(frase.slice(ultimo));
  return pezzi;
}

/** Paragrafi con dialoghi in corsivo e nomi colorati. */
export function paragrafi(testo, nomi) {
  const elenco = [...nomi.keys()].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
  const re = elenco.length ? new RegExp(`(^|[^\\p{L}])(${elenco.map(fuga).join("|")})(?![\\p{L}])`, "giu") : null;
  return String(testo).split(/\n{2,}|\n/).filter((x) => x.trim()).map((par) => {
    const parti = par.split(/("[^"]+"|“[^”]+”|«[^»]+»)/);
    return el("p", {}, parti.filter(Boolean).flatMap((x) => (/^["“«]/.test(x) ? [el("span", { class: "tv-dialogo" }, conNomi(x, nomi, re))] : conNomi(x, nomi, re))));
  });
}

export function intestazioneScena(scena, mondo) {
  const sopra = [mondo, scena.luogo, MOMENTI[scena.momento] ? t(`taverna.momento.${scena.momento}`) : ""].filter(Boolean);
  return el("div", { class: "tv-scena" },
    sopra.length ? el("span", { class: "tv-maiusc" }, [...new Set(sopra)].slice(-2).join(" · ")) : null,
    el("h2", {}, scena.titolo));
}

const classeEsito = (e) => (e === "critico" || e === "successo" ? "tv-esito-ok" : e === "parziale" ? "tv-esito-mezzo" : "tv-esito-ko");

/** Scheda dell'azione del giocatore, con l'esito del tiro se c'è stato. */
export function mossa(nome, azione, p, tiro, regole) {
  const pg = p.giocatori.find((g) => g.nome === nome) ?? p.giocatori[0];
  const attributo = tiro ? regole.attributi.find((a) => a.id === tiro.attributo) : null;
  return el("div", { class: "tv-mossa" },
    immagine(pg.ritratto || descrizioneRitratto(pg, p.mondo.stile), { alt: "", iniziali: pg.nome.slice(0, 2), larghezza: 256, altezza: 256, genera: false }),
    el("div", {},
      el("div", { class: "tv-chi" }, el("span", {}, nome),
        tiro ? el("span", { class: classeEsito(tiro.esito) }, t(`taverna.esito.${tiro.esito}`)) : null),
      el("p", {}, azione),
      tiro ? el("small", {}, `${tiro.abilita || tx(attributo?.nome) || tiro.attributo}: ${tiro.dadi.join(" · ")} → ${tiro.totale}`) : null));
}

/** Etichette dei cambi alla scheda ("PF −3", "+ corda"). */
export function cambi(elenco, regole) {
  if (!elenco?.length) return null;
  const nome = (id) => tx([...regole.risorse, ...regole.risorseMaster, ...regole.attributi].find((x) => x.id === id)?.nome) || id;
  return el("div", { class: "tv-cambi" }, elenco.map((c) => {
    const chi = c.chi === "master" ? t("taverna.master") : c.chi;
    if (c.testo !== undefined) return el("span", {}, `${chi} ${c.cosa.endsWith("+") ? "+" : "−"} ${c.testo}`);
    if (c.cosa === "livello") return el("span", {}, `${chi} · ${t("taverna.livello")} ${c.delta > 0 ? "+" : ""}${c.delta}`);
    return el("span", {}, `${chi} · ${nome(c.cosa)} ${c.delta > 0 ? "+" : "−"}${Math.abs(c.delta)}`);
  }));
}
