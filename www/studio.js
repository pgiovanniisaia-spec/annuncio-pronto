// Scheda "AI": lo studio dove si applicano le sistemazioni alle foto selezionate.
// app.js lo crea con createStudio(api); i risultati tornano nella griglia di Carica (stesse foto, stesso ordine).
(function () {
  "use strict";

  window.createStudio = function createStudio(api) {
    const $ = id => document.getElementById(id);
    const strip = $("aiStrip"), sel = new Set(), thumbs = new Map();
    const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    let busy = false;

    function status(msg, err) { const s = $("aiStatus"); s.textContent = msg || ""; s.classList.toggle("err", !!err); }
    const selected = () => api.items().filter(it => sel.has(it.id));

    function makeThumb(it) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "sthumb"; b.setAttribute("role", "option");
      const cv = document.createElement("canvas"); cv.width = 120; cv.height = 160;
      const n = document.createElement("span"); n.className = "snum";
      const ck = document.createElement("span"); ck.className = "scheck"; ck.innerHTML = CHECK;
      const ed = document.createElement("span"); ed.className = "sedit"; ed.textContent = "✦";
      const ring = document.createElement("i"); ring.className = "ring"; ring.setAttribute("aria-hidden", "true");
      b.append(cv, ring, n, ck, ed);
      b.addEventListener("click", () => {
        if (sel.has(it.id)) sel.delete(it.id); else sel.add(it.id);
        sync();
      });
      return { el: b, cv, n, drawn: "" };
    }
    function draw(t, it) {
      const src = api.thumbSource(it);
      if (!src) return;
      const key = (it.ver || 0) + ":" + src.width + "x" + src.height + ":" + (it.orig ? 1 : 0);
      if (t.drawn === key) return;
      t.drawn = key;
      const c = t.cv, h = Math.round(120 * src.height / src.width);
      if (c.height !== h) c.height = h;
      c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    }

    // ridisegna la striscia: chiamata da app.js quando le foto cambiano
    function sync() {
      const list = api.items();
      const ids = new Set(list.map(i => i.id));
      [...sel].forEach(id => { if (!ids.has(id)) sel.delete(id); });
      for (const [id, t] of thumbs) if (!ids.has(id)) { t.el.remove(); thumbs.delete(id); }
      list.forEach((it, i) => {
        let t = thumbs.get(it.id);
        if (!t) { t = makeThumb(it); thumbs.set(it.id, t); }
        if (strip.children[i] !== t.el) strip.insertBefore(t.el, strip.children[i] || null);
        draw(t, it);
        t.n.textContent = api.label ? api.label(it) : i === 0 ? "Copertina" : String(i + 1);
        const on = sel.has(it.id);
        t.el.classList.toggle("on", on);
        t.el.setAttribute("aria-selected", String(on));
        t.el.setAttribute("aria-label", `Foto ${i + 1}${on ? ", selezionata" : ""}`);
        t.el.classList.toggle("working", api.isWorking(it));
        t.el.classList.toggle("edited", !!(it.edits && it.edits.size));
        t.el.title = api.editLabel(it) || "";
      });
      const empty = !list.length;
      $("aiEmpty").hidden = !empty; strip.hidden = empty; $("aiSelTools").hidden = empty;
      $("aiSelCount").textContent = empty ? "" : sel.size ? `${sel.size} di ${list.length} selezionate` : `${list.length} foto`;
      ["aiAuto", "aiCrop", "aiTiltApply", "aiTiltReset"].forEach(id => { $(id).disabled = busy || !sel.size; });
      $("aiCover").disabled = busy || empty;
      previewTilt();
    }

    // anteprima del raddrizzamento sulle miniature selezionate, mentre si muove il cursore
    function previewTilt() {
      const v = Number($("aiTilt").value) || 0;
      $("aiTiltVal").textContent = (v > 0 ? "+" : "") + v.toLocaleString("it-IT") + "°";
      for (const [id, t] of thumbs) {
        const it = api.items().find(x => x.id === id);
        const d = sel.has(id) && it ? v - (it.tilt || 0) : 0;
        const k = api.coverScale(d, t.cv.width, t.cv.height);
        t.cv.style.transform = d ? `rotate(${d}deg) scale(${k})` : "";
      }
    }
    $("aiTilt").addEventListener("input", previewTilt);

    async function run(label, fn) {
      const list = selected();
      if (!list.length) { status("Seleziona almeno una foto nella striscia qui sopra.", true); return; }
      busy = true; sync(); status(`${label}…`);
      try {
        const msg = await fn(list);
        status(msg || `Fatto: ${list.length} ${list.length === 1 ? "foto aggiornata" : "foto aggiornate"}. Le trovi in Carica.`);
      } catch (e) {
        status(e && e.message ? e.message : "Operazione non riuscita.", true);
      } finally { busy = false; sync(); }
    }

    $("aiAll").addEventListener("click", () => { api.items().forEach(it => sel.add(it.id)); sync(); });
    $("aiNone").addEventListener("click", () => { sel.clear(); sync(); });
    $("aiAuto").addEventListener("click", () => run("Sistemazione automatica in corso", api.applyAuto));
    $("aiCrop").addEventListener("click", () => run("Claude cerca il capo nelle foto", api.applyCrop));
    $("aiTiltApply").addEventListener("click", () => {
      const v = Number($("aiTilt").value) || 0;
      run("Raddrizzo le foto", list => api.applyTilt(list, v));
    });
    $("aiTiltReset").addEventListener("click", () => {
      $("aiTilt").value = "0"; previewTilt();
      run("Tolgo il raddrizzamento", list => api.applyTilt(list, 0));
    });

    // copertina con AI: Regista (Claude) + Fotografo (OpenAI). Nessuna opzione preimpostata:
    // decide il regista partendo dal capo e dalla foto modello.
    // tipo di copertina (Appeso / In piano / Indossato), ricordato per categoria; ogni tipo ha la sua foto modello
    let hasRef = false, drawn = "";
    const STYLE_HINT = {
      hang: "Su gruccia, contro un muro chiaro.",
      flat: "Steso su una superficie chiara, visto dall'alto, senza gruccia. Dalla foto modello prendo solo luce e sfondo.",
      worn: "Indossato dalla persona della tua foto modello, o da una modella realistica se non ce l'hai."
    };
    const onRef = () => { if (!window.LLStyleRef) return; window.LLStyleRef.get(api.coverStyle()).then(b => { hasRef = !!b; $("aiUseRef").closest("label").hidden = !b; }); };
    function drawStyle(force) {
      const v = api.coverStyle(), key = v + "|" + api.category();
      if (!force && key === drawn) return;
      drawn = key;
      [...$("coverStyle").children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
      $("coverStyleHint").textContent = STYLE_HINT[v] + " Ricordato per " + api.category() + ".";
      if (window.LLStyleRef) window.LLStyleRef.mount($("aiRefBox"), v);
      onRef();
    }
    $("coverStyle").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; api.setCoverStyle(b.dataset.v); drawStyle(true); });
    if (window.LLStyleRef) window.LLStyleRef.onChange(onRef);
    drawStyle(true);
    $("aiCover").addEventListener("click", async () => {
      const list = api.items(), it = selected()[0] || list[0];
      if (!it) { status("Aggiungi prima una foto in Carica.", true); return; }
      busy = true; sync(); status("Il regista è al lavoro…");
      try { status(await api.createCover(it, $("aiUseRef").checked && hasRef)); }
      catch (e) { status(e && e.message ? e.message : "Operazione non riuscita.", true); }
      finally { busy = false; sync(); }
    });

    return { sync: () => { sync(); drawStyle(); }, updateCost: () => {} };
  };
})();
