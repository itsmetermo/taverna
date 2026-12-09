/* Avvio della Taverna sul web (pagina su claude.ai o GitHub Pages): solo la pagina Taverna.
   Su claude.ai il master è Claude della pagina; altrove Gemini con una chiave gratuita. */
import { imposta } from "./i18n.js";
import { avvia, registra } from "./router.js";
import taverna from "./pages/taverna.js";

try { localStorage.setItem("tema", "fantasy"); } catch { /* memoria del browser non disponibile: testi senza tema */ }
let lingua = "it";
try { lingua = localStorage.getItem("lingua") ?? "it"; } catch { /* resta l'italiano */ }
await imposta(lingua, false);

registra("taverna", taverna);
registra("plancia", taverna); // indirizzo vuoto o sconosciuto: si apre la Taverna
avvia();
