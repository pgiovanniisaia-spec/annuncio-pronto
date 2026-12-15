// Backup completo «Esporta / Importa»: un file ZIP con articoli e foto (Magazzino, con gli originali
// collegati), Archivio, foto modello, articolo in corso (Carica e servizio guidato) e impostazioni.
// (il vecchio archivio "listlab" del servizio guidato non c'è più: un backup vecchio che lo contiene lo ignora)
// - Le chiavi API NON vengono mai esportate (ap_key, ap_openai_key): dopo l'importazione si reinseriscono.
// - Ai JPEG vengono tolti i blocchi EXIF/XMP (niente posizione GPS) con LLImg.stripJpegMeta.
// - Sul telefono lo ZIP si scrive a pezzi (Filesystem.appendFile), così anche backup grandi non riempiono
//   la memoria; poi si condivide (Drive, File, email…). Nel browser si scarica.
// - Dopo un'esportazione riuscita, gli articoli VENDUTI da più di 30 giorni tengono solo anteprima e dati:
//   le foto grandi si tolgono dal telefono (sono nel backup).
// app.js lo crea con createBackup(api).
(function () {
  "use strict";

  const FORMAT = "listlab-backup", VERSION = 1, DAY = 86400000, SOLD_DAYS = 30;
  const SECRET = /^(ap_key|ap_openai_key)$/;
  const KEEP = /^(ap_|ll_)/;
  // archivi IndexedDB dell'app: nome, tabella (stessa struttura dei moduli che li usano)
  const DBS = [
    { name: "listlab-stock", store: "photos" },     // Magazzino: foto finali e originali collegati
    { name: "listlab-archive", store: "photos" },   // Archivio (scatola): foto AI
    { name: "listlab-ref", store: "ref" },          // foto modello
    { name: "listlab-draft", store: "files" }       // articolo aperto in Carica
  ];
  const MERGE_BY_ID = ["ap_history", "ll_archive"];

  function openDb(d) {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error("IndexedDB non disponibile"));
      const r = indexedDB.open(d.name, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(d.store)) r.result.createObjectStore(d.store); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function readAll(d) {
    const db = await openDb(d);
    return new Promise((res, rej) => {
      const out = [], t = db.transaction(d.store, "readonly"), st = t.objectStore(d.store);
      const c = st.openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } };
      t.oncomplete = () => { db.close(); res(out); }; t.onerror = () => { db.close(); rej(t.error); };
    });
  }
  async function putAll(d, entries) {
    if (!entries.length) return;
    const db = await openDb(d);
    await new Promise((res, rej) => {
      const t = db.transaction(d.store, "readwrite"), st = t.objectStore(d.store);
      entries.forEach(([k, v]) => st.put(v, k));
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
    db.close();
  }

  // valori con dentro dei Blob (es. foto modello: [{id, blob, uses}]) ↔ JSON + file nello ZIP
  async function pack(value, addFile) {
    if (value instanceof Blob) return { __file: await addFile(value) };
    if (Array.isArray(value)) { const a = []; for (const v of value) a.push(await pack(v, addFile)); return a; }
    if (value && typeof value === "object") { const o = {}; for (const k of Object.keys(value)) o[k] = await pack(value[k], addFile); return o; }
    return value;
  }
  async function unpack(value, getFile) {
    if (value && typeof value === "object" && !Array.isArray(value) && value.__file) return getFile(value.__file);
    if (Array.isArray(value)) { const a = []; for (const v of value) a.push(await unpack(v, getFile)); return a; }
    if (value && typeof value === "object") { const o = {}; for (const k of Object.keys(value)) o[k] = await unpack(value[k], getFile); return o; }
    return value;
  }
  const extOf = t => (/png/.test(t) ? "png" : /webp/.test(t) ? "webp" : /jpe?g/.test(t) || !t ? "jpg" : "bin");

  function u8ToB64(u) {
    let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }

  window.createBackup = function createBackup(api) {
    const say = (t, err) => api.status && api.status(t, err);

    /** Prepara lo ZIP. Restituisce { zip, stats, stockIds }. */
    async function build() {
      const JSZip = await api.loadJSZip(), zip = new JSZip();
      const meta = { format: FORMAT, version: VERSION, app: api.appName || "ListLab", createdAt: Date.now(), localStorage: {}, idb: {} };
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (KEEP.test(k) && !SECRET.test(k)) meta.localStorage[k] = localStorage.getItem(k);
      }
      let nFiles = 0, bytes = 0, gpsFound = 0;
      const addFile = async blob => {
        const path = `files/${String(++nFiles).padStart(5, "0")}.${extOf(blob.type)}`;
        let data = new Uint8Array(await blob.arrayBuffer());
        if (extOf(blob.type) === "jpg" && window.LLImg) {
          data = window.LLImg.stripJpegMeta(data);             // niente posizione GPS nei file esportati
          if (window.LLImg.hasGps(data)) gpsFound++;
        }
        bytes += data.length;
        zip.file(path, data, { binary: true });
        return { path, type: blob.type || "image/jpeg" };
      };
      for (const d of DBS) {
        let rows = [];
        try { rows = await readAll(d); } catch (_) { rows = []; }
        const out = [];
        for (const [k, v] of rows) out.push([k, await pack(v, addFile)]);
        meta.idb[d.name + "/" + d.store] = out;
      }
      zip.file("listlab-backup.json", JSON.stringify(meta));
      let stockIds = [];
      try { stockIds = JSON.parse(meta.localStorage.ap_history || "[]").map(e => e.id); } catch (_) {}
      return { zip, stats: { files: nFiles, bytes, gpsFound, articles: stockIds.length }, stockIds, createdAt: meta.createdAt };
    }

    function fileName(at) {
      const d = new Date(at), p = n => String(n).padStart(2, "0");
      return `ListLab-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.zip`;
    }

    /** Esporta tutto. Restituisce un testo per l'utente. */
    async function exportAll() {
      say("Preparo il backup…");
      const b = await build(), name = fileName(b.createdAt);
      const FS = api.Filesystem, Share = api.Share;
      if (api.native && FS && Share) {
        // scrittura a pezzi da ~1 MB: anche un backup di centinaia di MB non riempie la memoria
        const path = "backup/" + name;
        try { await FS.rmdir({ path: "backup", directory: "CACHE", recursive: true }); } catch (_) {}
        await FS.writeFile({ path, data: "", directory: "CACHE", recursive: true });
        await new Promise((res, rej) => {
          let buf = [], size = 0, chain = Promise.resolve(), done = 0;
          const flush = () => {
            if (!size) return;
            const all = new Uint8Array(size); let o = 0; buf.forEach(c => { all.set(c, o); o += c.length; }); buf = []; size = 0;
            chain = chain.then(() => FS.appendFile({ path, data: u8ToB64(all), directory: "CACHE" }));
          };
          const st = b.zip.generateInternalStream({ type: "uint8array", compression: "STORE", streamFiles: true });
          st.on("data", (chunk, m) => { buf.push(chunk); size += chunk.length; if (size >= 1 << 20) flush(); if (m && m.percent - done >= 5) { done = m.percent; say(`Scrivo il backup… ${Math.round(m.percent)}%`); } })
            .on("error", rej)
            .on("end", () => { flush(); chain.then(res, rej); })
            .resume();
        });
        const uri = (await FS.getUri({ path, directory: "CACHE" })).uri;
        await Share.share({ title: name, files: [uri], dialogTitle: "Salva il backup di ListLab" });
      } else {
        api.downloadBlob(await b.zip.generateAsync({ type: "blob", compression: "STORE" }), name);
      }
      localStorage.setItem("ll_last_export", JSON.stringify({ at: b.createdAt, name, articles: b.stats.articles, files: b.stats.files, bytes: b.stats.bytes }));
      const freed = await cleanupSold(b.stockIds, b.createdAt);
      const mb = (b.stats.bytes / 1e6).toLocaleString("it-IT", { maximumFractionDigits: 1 });
      return `Backup pronto: ${b.stats.articles} ${b.stats.articles === 1 ? "articolo" : "articoli"}, ${b.stats.files} foto, ${mb} MB (${name}).` +
        (freed ? ` Tolte dal telefono le foto grandi di ${freed} ${freed === 1 ? "articolo venduto" : "articoli venduti"} da più di 30 giorni.` : "");
    }

    /** Articoli venduti da più di 30 giorni ed esportati: restano anteprima e dati, le foto grandi si tolgono. */
    async function cleanupSold(exportedIds, at) {
      if (!api.stock) return 0;
      const now = Date.now(); let n = 0;
      for (const e of api.stock.load()) {
        if (e.status !== "sold" || !(e.photos > 0) || !exportedIds.includes(e.id)) continue;
        const soldAt = e.soldAt || e.updated || e.date;
        if (now - soldAt < SOLD_DAYS * DAY) continue;
        await api.stock.dropPhotosKeepData(e.id, at); n++;
      }
      return n;
    }

    /** Importa un backup (file ZIP). Restituisce un testo per l'utente; poi l'app si ricarica. */
    async function importFile(file) {
      const JSZip = await api.loadJSZip();
      say("Leggo il backup…");
      let zip;
      try { zip = await JSZip.loadAsync(file); } catch (_) { throw Object.assign(new Error("Il file non è un backup di ListLab (ZIP non leggibile)."), { userTitle: "Backup non valido", userText: "Scegli il file .zip creato con «Esporta tutto»." }); }
      const mf = zip.file("listlab-backup.json");
      if (!mf) throw Object.assign(new Error("Manca listlab-backup.json"), { userTitle: "Backup non valido", userText: "Scegli il file .zip creato con «Esporta tutto»." });
      const meta = JSON.parse(await mf.async("string"));
      if (meta.format !== FORMAT) throw Object.assign(new Error("Formato sconosciuto"), { userTitle: "Backup non valido", userText: "Scegli il file .zip creato con «Esporta tutto»." });
      let arts = 0; try { arts = JSON.parse(meta.localStorage.ap_history || "[]").length; } catch (_) {}
      const when = new Date(meta.createdAt).toLocaleString("it-IT", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const ok = await (window.LLAsk ? window.LLAsk({ title: "Importare il backup?", body: `Backup del ${when}: ${arts} ${arts === 1 ? "articolo" : "articoli"} con foto, Archivio, foto modello e impostazioni. Gli articoli già presenti con lo stesso codice vengono aggiornati, gli altri aggiunti. Le chiavi API non sono nel backup.`, ok: "Importa" }) : Promise.resolve({ ok: true }));
      if (!ok.ok) return "";
      say("Importo…");
      const getFile = async f => { const zf = zip.file(f.path); if (!zf) return null; return new Blob([await zf.async("uint8array")], { type: f.type || "image/jpeg" }); };
      const guidedHere = true;     // il servizio guidato non esiste più: i suoi dati vecchi non si importano
      // dati
      for (const [k, v] of Object.entries(meta.localStorage || {})) {
        if (SECRET.test(k) || !KEEP.test(k)) continue;
        if (k === "ll_guided_v1" && guidedHere) continue;     // c'è già un servizio guidato in corso qui: non si tocca
        if (MERGE_BY_ID.includes(k)) {
          let mine = [], theirs = [];
          try { mine = JSON.parse(localStorage.getItem(k) || "[]"); } catch (_) {}
          try { theirs = JSON.parse(v || "[]"); } catch (_) {}
          const byId = new Map(mine.map(e => [String(e.id), e]));
          theirs.forEach(e => { const m = byId.get(String(e.id)); if (!m || (e.updated || e.date || 0) >= (m.updated || m.date || 0)) byId.set(String(e.id), e); });
          localStorage.setItem(k, JSON.stringify([...byId.values()].sort((a, b) => (b.date || 0) - (a.date || 0))));
        } else if (k === "ll_costs") {
          let mine = {}; try { mine = JSON.parse(localStorage.getItem(k) || "{}"); } catch (_) {}
          let theirs = {}; try { theirs = JSON.parse(v || "{}"); } catch (_) {}
          localStorage.setItem(k, JSON.stringify(Object.assign({}, mine, theirs)));
        } else localStorage.setItem(k, v);
      }
      // foto
      let nFiles = 0;
      for (const d of DBS) {
        if (d.name === "listlab" && guidedHere) continue;
        const rows = (meta.idb || {})[d.name + "/" + d.store] || [];
        const out = [];
        for (const [k, v] of rows) { out.push([k, await unpack(v, async f => { nFiles++; return getFile(f); })]); }
        await putAll(d, out);
      }
      return `Backup importato: ${arts} ${arts === 1 ? "articolo" : "articoli"}, ${nFiles} foto. Reinserisci le chiavi API in Impostazioni se servono.`;
    }

    return { exportAll, importFile, cleanupSold, build };
  };
})();
