// Vestibilità calcolata dalle misure (niente AI, solo proporzioni medie del corpo): taglia indicativa,
// altezza ideale della modella, dove arriva l'orlo, linea. Serve per la «Foto vestibilità» (brief al regista)
// e per la riga «Vestibilità indicativa» della descrizione. LLFit.compute({shoulders,pit,length,sleeve,hem}).
(function () {
  "use strict";
  const n = v => { const x = parseFloat(String(v || "").replace(",", ".")); return x > 0 ? x : 0; };
  // punti del corpo come frazione dell'altezza (da terra)
  const SHOULDER = 0.818;
  const MARKS = [[0.50, "sotto il sedere", "just below the hips"], [0.44, "a fine sedere", "at the bottom of the hips"], [0.37, "a metà coscia", "at mid-thigh"],
    [0.31, "sopra il ginocchio", "just above the knee"], [0.27, "al ginocchio", "at the knee"], [0.21, "sotto il ginocchio", "just below the knee"],
    [0.15, "a metà polpaccio", "at mid-calf"], [0, "alla caviglia", "at the ankle"]];
  function hemAt(H, len) {
    const r = (H * SHOULDER - len) / H;
    for (const [lim, it, en] of MARKS) if (r >= lim) return { it, en };
    return { it: "fino a terra", en: "down to the floor" };
  }
  // taglia italiana donna dalla circonferenza del corpo (petto)
  function itSize(bust) { return Math.max(38, Math.min(60, 42 + 2 * Math.round((bust - 88) / 4))); }

  function compute(m) {
    const sh = n(m.shoulders), pit = n(m.pit), len = n(m.length), sl = n(m.sleeve), hem = n(m.hem);
    if (!pit && !len && !sl) return null;
    const spec = {};
    // taglia: petto del capo meno l'agio tipico di un capospalla (14 cm)
    if (pit) { const body = pit * 2 - 14; spec.size = itSize(body); spec.sizeTxt = "IT " + spec.size + "–" + (spec.size + 2); }
    // altezza ideale: manica al polso (braccio spalla→polso ≈ 34% dell'altezza)
    let H = sl ? Math.round(sl / 0.34) : 170;
    H = Math.max(158, Math.min(182, H));
    spec.height = H;
    if (len) {
      spec.hem = hemAt(H, len);
      spec.byHeight = [160, 170, 180].map(h => ({ h, at: hemAt(h, len).it }));
    }
    if (sl) spec.sleeve = { it: "manica al polso", en: "sleeves ending exactly at the wrist" };
    // linea: spalle larghe rispetto alla taglia = spalla scesa/oversize; fondo più largo del petto = svasato
    const fit = [];
    if (sh && spec.size) {
      const ideal = 38 + (spec.size - 42) * 0.6;
      if (sh >= ideal + 4) fit.push(["spalla scesa, linea morbida", "dropped shoulders, relaxed fit"]);
      else if (sh <= ideal - 2) fit.push(["spalla stretta, linea aderente", "narrow shoulders, close fit"]);
      else fit.push(["spalla giusta, linea regolare", "shoulder seams at the natural shoulder, regular fit"]);
    }
    if (hem && pit) {
      if (hem >= pit + 6) fit.push(["fondo svasato ad A", "A-line, flaring at the hem"]);
      else if (hem <= pit - 4) fit.push(["fondo stretto", "tapered towards the hem"]);
      else fit.push(["linea dritta", "straight cut"]);
    }
    spec.line = fit;
    // testi
    const parts = [];
    if (spec.sizeTxt) parts.push("veste circa una " + spec.sizeTxt);
    if (spec.byHeight) parts.push(spec.byHeight.map(b => b.at + " su " + b.h + " cm").join(", "));
    if (sl) parts.push("manica giusta per un'altezza di circa " + H + " cm");
    if (fit.length) parts.push(fit.map(f => f[0]).join(", "));
    spec.text = parts.join("; ");
    spec.brief = [
      "FIT PHOTO (foto vestibilità). Invent an ideal, natural-looking model (not a real person), adult, " + H + " cm tall" + (spec.size ? ", body size IT " + spec.size + " (EU " + (spec.size - 6) + ")" : "") + ", wearing the garment of Image 1 buttoned/closed as in the original.",
      "Full body, head to shoes, standing straight, front view, arms relaxed along the body, neutral light background, soft natural light, realistic smartphone photo, 3:4.",
      spec.hem ? "The hem must fall " + spec.hem.en + "." : "",
      sl ? "Sleeves end exactly at the wrist." : "",
      fit.length ? "Fit: " + fit.map(f => f[1]).join(", ") + "." : "",
      "Garment measurements (laid flat, cm): " + [sh && "shoulders " + sh, pit && "pit to pit " + pit, len && "length " + len, sl && "sleeve " + sl, hem && "hem width " + hem].filter(Boolean).join(", ") + ".",
      "Simple neutral outfit under/with it (plain dark trousers or tights, simple shoes). No text, no logos."
    ].filter(Boolean).join(" ");
    spec.caption = "Vestibilità indicativa" + (spec.sizeTxt ? ": veste circa " + spec.sizeTxt : "") + (spec.hem ? "; su " + H + " cm arriva " + spec.hem.it : "") + ".";
    return spec;
  }
  window.LLFit = { compute };
})();
