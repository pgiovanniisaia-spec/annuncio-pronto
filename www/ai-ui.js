// Pezzi d'interfaccia condivisi per la copertina con AI:
//  • LLStyleRef: "Stile copertina" = una o più foto modello salvate sul telefono (IndexedDB
//    "listlab-ref", ridotte a 1024 px) con una predefinita; riquadro compatto (Cambia/Togli) e gestore
//    completo per le Impostazioni;
//  • LLAsk: foglio di conferma generico;  LLPickImage: selettore di una foto.
(function () {
  "use strict";

  // ---------- archivio ----------
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no idb"));
    const r = indexedDB.open("listlab-ref", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("ref");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction("ref", mode); const q = fn(t.objectStore("ref")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  const get = k => tx("readonly", s => s.get(k)).catch(() => null);
  const put = (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => {});

  // Foto modello per tipo di copertina: "hang" (appeso), "flat" (in piano), "worn" (indossato).
  // Ogni foto ha `uses` (per quali tipi vale) e ogni tipo ha la sua predefinita (`defaults`).
  // Le foto salvate prima di questa versione valgono per appeso e indossato (il regista vedeva la persona).
  const USES = ["hang", "flat", "worn"];
  const USE_LABEL = { hang: "Appeso", flat: "In piano", worn: "Indossato" };
  const USE_HINT = {
    hang: "Il regista ne copia scena, luce e inquadratura, mai il capo.",
    flat: "Dalla foto modello prendo solo luce e sfondo (superficie), mai la posa.",
    worn: "Il capo viene indossato dalla persona di questa foto (stessa posa e luce)."
  };
  let list = null, defaults = null, listeners = [], loading = null;
  const LLErr = () => window.LLError || { show() {} };
  // errore mostrato all'utente in italiano (titolo, cosa fare) + dettaglio tecnico nascosto
  const fail = (e, title, text) => LLErr().show({ title: title || "Questa foto non si apre", text: text || "Prova a ricaricarla o scegline un'altra (meglio in formato JPG).", detail: (e && e.message) || String(e || "") });
  const useOf = u => (USES.includes(u) ? u : "hang");
  const usesOf = x => (Array.isArray(x.uses) && x.uses.length ? x.uses : ["hang", "worn"]);
  function load() { return loading || (loading = doLoad().catch(e => { list = list || []; defaults = defaults || {}; loading = null; throw e; })); }
  async function doLoad() {
    list = (await get("list")) || [];
    defaults = (await get("defaults")) || null;
    if (!defaults) {                                       // versione precedente: una sola predefinita
      const def = (await get("default")) || null;
      defaults = { hang: def, flat: null, worn: def };
    }
    const old = await get("style");                       // foto unica della versione ancora prima
    if (old && !list.length) { const id = "s" + Date.now(); list.push({ id, blob: old }); defaults.hang = defaults.worn = id; await save(); }
    // controllo delle foto salvate: quelle rovinate non si usano e si segnalano (una volta)
    let bad = 0;
    for (const x of list) { x.bad = !(window.LLImg ? await window.LLImg.canOpen(x.blob) : true); if (x.bad) bad++; }
    if (bad) LLErr().show({ title: bad === 1 ? "Una foto modello salvata non si apre" : `${bad} foto modello salvate non si aprono`,
      text: "Non la uso per le copertine. Eliminala in Impostazioni → Stile copertina e scegline un'altra.", detail: "listlab-ref: " + list.filter(x => x.bad).map(x => x.id + " (" + ((x.blob && x.blob.type) || "?") + ", " + ((x.blob && x.blob.size) || 0) + " byte)").join(", ") });
  }
  async function save() { await put("list", list.map(x => ({ id: x.id, blob: x.blob, uses: x.uses }))); await put("defaults", defaults); }
  const notify = () => { listeners.forEach(f => { try { f(); } catch (_) {} }); };
  const current = use => {
    const id = defaults && defaults[useOf(use)];
    const it = list && list.find(x => x.id === id && !x.bad && usesOf(x).includes(useOf(use)));
    return it ? it.blob : null;
  };
  const firstFor = use => { const x = list.find(y => !y.bad && usesOf(y).includes(use)); return x ? x.id : null; };

  const StyleRef = {
    USES, USE_LABEL,
    /** Foto modello predefinita per quel tipo di copertina (null se non c'è). */
    async get(use) { try { await load(); } catch (_) { return null; } return current(use); },
    async all() { try { await load(); } catch (_) { return []; } return list.slice(); },
    defaultId: use => (defaults ? defaults[useOf(use)] : null),
    async add(blob, makeDefault, use) {
      await load();
      use = useOf(use);
      const c = await toCanvas(blob, 1024), b = await new Promise(r => c.toBlob(r, "image/jpeg", 0.92));
      if (!b) throw (window.LLImg ? window.LLImg.badImage("conversione JPEG") : new Error("conversione JPEG"));
      const id = "s" + Date.now() + Math.random().toString(36).slice(2, 5);
      list.push({ id, blob: b, uses: [use] }); if (makeDefault || !current(use)) defaults[use] = id;
      await save(); notify(); return id;
    },
    async set(blob, use) { return StyleRef.add(blob, true, use); },
    async setDefault(id, use) { await load(); defaults[useOf(use)] = id; await save(); notify(); },
    async remove(id) {
      await load(); list = list.filter(x => x.id !== id);
      USES.forEach(u => { if (defaults[u] === id) defaults[u] = firstFor(u); });
      await save(); notify();
    },
    async clear(use) { await load(); defaults[useOf(use)] = null; await save(); notify(); },     // nessuna foto modello in uso per quel tipo
    onChange(f) { listeners.push(f); return () => { listeners = listeners.filter(x => x !== f); }; },

    // riquadro compatto per un tipo di copertina: foto modello in uso, «Cambia» (aggiunge e usa una nuova foto), «Togli»
    mount(host, use) {
      use = useOf(use);
      host.classList.add("refbox");
      host.innerHTML = `<img class="ref-thumb" alt="" hidden><span class="ref-ph" aria-hidden="true">🖼️</span>
        <div class="ref-txt"><strong>Foto modello · ${USE_LABEL[use]}</strong><small>${USE_HINT[use]} Puoi salvarne più di una in Impostazioni.</small></div>
        <div class="ref-btns"><button type="button" class="btn small" data-ref="pick">Scegli</button><button type="button" class="linkbtn" data-ref="clear" hidden>Togli</button></div>`;
      const img = host.querySelector(".ref-thumb"), ph = host.querySelector(".ref-ph"), pick = host.querySelector('[data-ref="pick"]'), clr = host.querySelector('[data-ref="clear"]');
      let u = null;
      const show = b => {
        if (u) URL.revokeObjectURL(u); u = b ? URL.createObjectURL(b) : null;
        img.hidden = !b; ph.hidden = !!b; if (b) img.src = u;
        pick.textContent = b ? "Cambia" : "Scegli"; clr.hidden = !b;
      };
      const refresh = () => StyleRef.get(use).then(show, () => show(null));
      refresh();
      const off = StyleRef.onChange(refresh);
      host._off && host._off(); host._off = off;
      host.onclick = async e => {
        const b = e.target.closest("[data-ref]"); if (!b) return;
        try {
          if (b.dataset.ref === "clear") return await StyleRef.clear(use);
          const f = await pickImage(); if (f) await StyleRef.add(f, true, use);
        } catch (err) { fail(err); }
      };
    },

    // gestore completo (Impostazioni → Stile copertina): una sezione per tipo; tocca per renderla
    // predefinita di quel tipo, × per eliminarla
    async manage(host) {
      try { await load(); } catch (err) { fail(err, "Le foto modello non si aprono", "Riapri l'app e riprova."); return; }
      const urls = [];
      const draw = () => {
        urls.splice(0).forEach(x => URL.revokeObjectURL(x));
        host.innerHTML = USES.map(use => `<div class="ref-sec"><strong class="ref-sec-t">${USE_LABEL[use]}</strong><span class="hint">${USE_HINT[use]}</span>
          <div class="ref-grid">${list.filter(x => usesOf(x).includes(use)).map(x => { const u = URL.createObjectURL(x.blob); urls.push(u); const on = defaults[use] === x.id && !x.bad;
            return `<div class="ref-cell${on ? " on" : ""}${x.bad ? " bad" : ""}"><button type="button" class="ref-pick" data-id="${x.id}" data-use="${use}" aria-pressed="${on}" aria-label="Usa come predefinita per ${USE_LABEL[use]}" ${x.bad ? "disabled" : ""}>${x.bad ? `<span class="ref-bad">Non si apre: eliminala</span>` : `<img src="${u}" alt="">`}</button>
              <button type="button" class="ref-del" data-del="${x.id}" aria-label="Elimina">×</button>${on ? `<span class="ref-def">Predefinita</span>` : ""}</div>`; }).join("")}
            <button type="button" class="ref-add" data-add="${use}"><span>+</span>Aggiungi</button></div></div>`).join("");
      };
      draw(); StyleRef.onChange(draw);
      host.onclick = async e => {
        const p = e.target.closest("[data-id]"), d = e.target.closest("[data-del]"), a = e.target.closest("[data-add]");
        try {
          if (d) return await StyleRef.remove(d.dataset.del);
          if (p) return await StyleRef.setDefault(p.dataset.id, p.dataset.use);
          if (a) { const f = await pickImage(); if (f) await StyleRef.add(f, false, a.dataset.add); }
        } catch (err) { fail(err); }
      };
    }
  };

  async function toCanvas(blob, maxSide) {
    const bmp = window.LLImg ? await window.LLImg.decode(blob) : await createImageBitmap(blob, { imageOrientation: "from-image" });
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
    return c;
  }
  function pickImage() {
    if (window.LLImg) return window.LLImg.pick();
    return new Promise(res => {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.style.cssText = "position:fixed;left:-9999px;opacity:0";
      inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); res(f || null); };
      document.body.append(inp); inp.click();
    });
  }

  // ---------- foglio di conferma generico ----------
  function ask(o) {
    return new Promise(res => {
      const w = document.createElement("div"); w.className = "ll-sheet";
      w.innerHTML = `<div class="ll-sheet-box" role="dialog" aria-modal="true"><h3>${o.title}</h3>${o.body ? `<p>${o.body}</p>` : ""}
        <div class="ll-btns"><button type="button" class="btn" data-a="no">${o.cancel || "Annulla"}</button><button type="button" class="btn primary" data-a="ok">${o.ok || "OK"}</button></div></div>`;
      document.body.append(w);
      w.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (!b) return; w.remove(); res({ ok: b.dataset.a === "ok" }); });
    });
  }

  window.LLStyleRef = StyleRef;
  window.LLAsk = ask;
  window.LLPickImage = pickImage;
})();
