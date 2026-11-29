// Scheda misure: disegna sul telefono (senza AI, gratis) un'immagine 3:4 con il titolo dell'articolo,
// la sagoma del capo (corto / medio / lungo), le frecce delle misure e i numeri in cm.
// LLSizeChart.make({measures:{shoulders,pit,length,sleeve,hem}, title, cut:"corto"|"medio"|"lungo"}) → Blob JPEG.
(function () {
  "use strict";
  const W = 1536, H = 2048, INK = "#23584A", BG = "#E8F3EC", BODY = "#FFFFFF", LINE = "#9DB8AC", SOFT = "#4E6E62";
  const FONT = w => `${w} system-ui, -apple-system, Roboto, sans-serif`;
  // fondo del cappotto per lunghezza: altezza dell'orlo e larghezza (metà) del fondo
  const CUTS = { corto: { y: 1260, half: 300 }, medio: { y: 1600, half: 324 }, lungo: { y: 1780, half: 352 } };
  const TOP = 400;   // linea delle spalle (sotto titolo e freccia delle spalle)

  function coat(cut) {
    const c = CUTS[cut] || CUTS.medio, cx = W / 2;
    return [[700, TOP - 60], [836, TOP - 60], [1056, TOP], [1262, TOP + 800], [1150, TOP + 832], [1010, TOP + 230],
      [cx + c.half, c.y], [cx - c.half, c.y], [526, TOP + 230], [386, TOP + 832], [274, TOP + 800], [480, TOP]];
  }
  function arrow(x, a, b, c, d) {
    const ang = Math.atan2(d - b, c - a), L = 34;
    x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke();
    [[a, b, ang], [c, d, ang + Math.PI]].forEach(([px, py, t]) => {
      x.beginPath();
      x.moveTo(px, py); x.lineTo(px + L * Math.cos(t - 0.45), py + L * Math.sin(t - 0.45));
      x.moveTo(px, py); x.lineTo(px + L * Math.cos(t + 0.45), py + L * Math.sin(t + 0.45));
      x.stroke();
    });
  }
  function pill(x, text, cx, cy) {
    x.font = FONT("700 56px");
    const w = x.measureText(text).width + 56, h = 90;
    x.fillStyle = INK; x.beginPath(); x.roundRect(cx - w / 2, cy - h / 2, w, h, 45); x.fill();
    x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, cx, cy + 3);
  }
  // testo su più righe centrato (per titoli lunghi)
  function lines(x, text, cx, y, maxW, lh, max) {
    const words = String(text).split(/\s+/); let line = "", out = [];
    for (const w of words) { const t = line ? line + " " + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    out = out.slice(0, max);
    out.forEach((l, i) => x.fillText(l, cx, y + i * lh));
    return out.length;
  }
  const fmt = v => String(v).replace(".", ",") + " cm";

  async function make(o) {
    o = o || {};
    const m = o.measures || {}, cut = CUTS[o.cut] ? o.cut : "medio", c = CUTS[cut];
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    x.fillStyle = BG; x.fillRect(0, 0, W, H);

    // intestazione: titolo dell'articolo (Vinted), poi «Misure in cm»
    x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillStyle = INK;
    let y = 110;
    if (o.title) { x.font = FONT("800 64px"); y += (lines(x, o.title, W / 2, y, W - 160, 74, 2) - 1) * 74; }
    else { x.font = FONT("800 80px"); x.fillText("Misure", W / 2, y); }
    x.font = FONT("500 44px"); x.fillStyle = SOFT;
    x.fillText((o.title ? "Misure " : "") + "in cm, misurate a capo steso", W / 2, y + 64);

    // sagoma
    x.beginPath(); coat(cut).forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py)); x.closePath();
    x.fillStyle = BODY; x.fill(); x.lineWidth = 8; x.strokeStyle = LINE; x.lineJoin = "round"; x.stroke();
    x.beginPath(); x.moveTo(700, TOP - 60); x.lineTo(768, TOP + 100); x.lineTo(836, TOP - 60); x.stroke();
    x.beginPath(); x.moveTo(768, TOP + 100); x.lineTo(768, c.y); x.lineWidth = 5; x.stroke();
    x.fillStyle = LINE;
    const nb = cut === "corto" ? 3 : cut === "lungo" ? 5 : 4, top = TOP + 260, step = (c.y - 140 - top) / (nb - 1);
    for (let i = 0; i < nb; i++) { x.beginPath(); x.arc(810, top + i * step, 14, 0, 7); x.fill(); }

    // frecce, poi etichette sopra (nessuna scritta tagliata da una linea)
    const sy = TOP - 70, py = TOP + 280, lx = 600, hy = c.y + 70;
    x.strokeStyle = INK; x.lineWidth = 9; x.lineCap = "round";
    if (m.shoulders) arrow(x, 486, sy, 1050, sy);
    if (m.pit) arrow(x, 540, py, 996, py);
    if (m.length) arrow(x, lx, TOP + 50, lx, c.y - 10);
    if (m.sleeve) arrow(x, 1090, TOP - 8, 1290, TOP + 780);
    if (m.hem) arrow(x, W / 2 - c.half + 6, hy, W / 2 + c.half - 6, hy);
    if (m.shoulders) pill(x, "Spalle " + fmt(m.shoulders), W / 2, sy);
    if (m.pit) pill(x, "Ascella-ascella " + fmt(m.pit), 790, py + 100);
    if (m.length) pill(x, "Lunghezza " + fmt(m.length), lx, TOP + 50 + (c.y - TOP - 60) * 0.72);
    if (m.sleeve) { x.save(); x.translate(1200, TOP + 420); x.rotate(Math.atan2(788, 200) - Math.PI / 2); pill(x, "Manica " + fmt(m.sleeve), 0, 0); x.restore(); }
    if (m.hem) pill(x, "Fondo " + fmt(m.hem), W / 2, hy);

    // riepilogo in basso
    const rows = [["Spalle", m.shoulders], ["Ascella-ascella", m.pit], ["Lunghezza", m.length], ["Manica", m.sleeve], ["Fondo", m.hem]].filter(r => r[1]);
    x.font = FONT("600 50px"); x.fillStyle = INK; x.textAlign = "center"; x.textBaseline = "alphabetic";
    x.fillText(rows.map(r => r[0] + " " + fmt(r[1])).join("  ·  "), W / 2, 1985, W - 80);

    return await new Promise(res => cv.toBlob(res, "image/jpeg", 0.95));
  }
  /** Lunghezza del capo dedotta dalla misura (cm dalla spalla all'orlo). */
  function guessCut(len) { const v = parseFloat(String(len || "").replace(",", ".")); return !v ? "medio" : v < 80 ? "corto" : v <= 100 ? "medio" : "lungo"; }
  window.LLSizeChart = { make, guessCut };
})();
