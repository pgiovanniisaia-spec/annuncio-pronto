// Misure lette dalle foto (Carica → Dettagli): una foto per misura, ognuna col suo RUOLO
// (= chiave di MEASURES in app.js), in quest'ordine. Claude legge il metro e propone il valore;
// l'utente lo conferma. Qui: testi, consigli, intervallo plausibile e disegno di dove va il metro.
(function () {
  "use strict";

  const S = (inner) => `<svg viewBox="0 0 120 90" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const COAT_FLAT = `<path d="M47 24l-15 8-12 22 7 4 13-15v34h40V43l13 15 7-4-12-22-15-8"/><path d="M53 24l7 10 7-10M60 34v40"/>`;
  // dove va il metro (linea tratteggiata spessa) sul capo steso
  const ILL = {
    length: S(`<g transform="translate(0 -4)" opacity=".55">${COAT_FLAT}</g><path d="M86 18v62" stroke-width="4" stroke-dasharray="5 3"/><path d="M82 18h8M82 80h8"/>`),
    hem: S(`<g transform="translate(0 -4)" opacity=".55">${COAT_FLAT}</g><path d="M40 75h40" stroke-width="4" stroke-dasharray="5 3"/><path d="M40 71v8M80 71v8"/>`),
    pit: S(`<g transform="translate(0 -4)" opacity=".55">${COAT_FLAT}</g><path d="M40 40h40" stroke-width="4" stroke-dasharray="5 3"/><path d="M40 36v8M80 36v8"/>`),
    shoulders: S(`<g transform="translate(0 -4)" opacity=".55">${COAT_FLAT}</g><path d="M46 21h28" stroke-width="4" stroke-dasharray="5 3"/><path d="M46 17v8M74 17v8"/>`),
    sleeve: S(`<g transform="translate(0 -4)" opacity=".55">${COAT_FLAT}</g><path d="M73 21l22 30" stroke-width="4" stroke-dasharray="5 3"/><path d="M70 24l6-5M92 54l6-5"/>`),
  };
  // sagoma della fotocamera con la bolla (guided-camera.js): riquadro semplice
  const SHAPES = { detail: `<rect x="14" y="40" width="72" height="70" rx="6"/>` };

  const SHOTS = [
    { role: "length", title: "Lunghezza totale", range: [40, 200],
      tips: ["Metro dal punto più alto della spalla, vicino al collo, fino all'orlo in basso.", "Lo zero del metro sulla spalla, il numero letto sull'orlo."] },
    { role: "hem", title: "Larghezza del fondo", range: [25, 120],
      tips: ["Metro dritto lungo l'orlo in basso, da un lato all'altro.", "Capo chiuso e ben disteso."] },
    { role: "pit", title: "Ascella-ascella", range: [30, 90],
      tips: ["Metro da un'ascella all'altra, subito sotto le maniche.", "Capo chiuso, davanti in su."] },
    { role: "shoulders", title: "Larghezza spalle", range: [28, 80],
      tips: ["Metro da una cucitura della spalla all'altra, sul retro o sul davanti."] },
    { role: "sleeve", title: "Lunghezza manica", range: [25, 100],
      tips: ["Metro dalla cucitura della spalla fino al fondo del polsino, lungo la manica distesa."] }
  ];
  const TIPS = ["Capo steso in piano.", "Metro teso, con i numeri ben visibili.", "Telefono parallelo al piano (bolla verde), dall'alto."];

  window.LL_MEASURES = { SHOTS, TIPS, ILL, SHAPES };
})();
