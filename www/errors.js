// Riquadro errori in fondo allo schermo. Caricato per primo, così mostra anche gli errori che
// impediscono all'app di partire. Chi usa l'app vede un titolo e una frase in italiano semplice
// (cosa non ha funzionato e cosa fare); il messaggio tecnico resta in «Dettagli per chi ti aiuta»
// (chiuso, con «Copia»). Lo stesso errore compare una volta sola; dopo «Chiudi» ricompare solo se
// succede di nuovo. Tutti gli errori passano da qui: window.LLError.show / window.apReportError.
//
// Qui c'è anche LLImg: apertura sicura delle immagini (più metodi, errore chiaro se il file non si
// apre) e scelta di una foto dalla galleria convertita in JPEG sul telefono (anche HEIC).
(function () {
  "use strict";

  // ---------- testi in italiano per gli errori tecnici più comuni ----------
  var RULES = [
    [/could not be decoded|decode|immagine non leggibile|InvalidStateError.*(image|bitmap)|source image|non si apre|badimage/i,
      "Questa foto non si apre", "Prova a ricaricarla o scegline un'altra (meglio in formato JPG)."],
    [/failed to fetch|networkerror|network request|load failed|connection abort|internet|offline|ERR_INTERNET|ERR_NAME/i,
      "Connessione assente", "Controlla internet e riprova."],
    [/quota|QuotaExceeded|storage.*full|spazio/i,
      "Memoria piena", "Elimina qualche articolo dal Magazzino o dall'Archivio e riprova."],
    [/permission|denied|NotAllowedError/i,
      "Permesso negato", "Consenti l'accesso quando il telefono lo chiede, poi riprova."],
    [/before initialization|is not defined|is not a function|cannot read prop|undefined|null|TypeError|ReferenceError|SyntaxError|Avvio \(/i,
      "Errore interno dell'app", "Chiudi e riapri l'app. Se succede ancora, manda i dettagli a chi ti aiuta."]
  ];
  function explain(technical) {
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(technical)) return { title: RULES[i][1], text: RULES[i][2] };
    return { title: "Qualcosa non ha funzionato", text: "Riprova. Se succede ancora, manda i dettagli a chi ti aiuta." };
  }

  var box = null, list = null, pre = null, shown = {};   // chiave → riga mostrata (solo finché il riquadro è aperto)
  function ensure() {
    if (box) return;
    box = document.createElement("div");
    box.id = "errbox"; box.setAttribute("role", "alert"); box.hidden = true;
    var head = document.createElement("div"); head.className = "errhead";
    var t = document.createElement("strong"); t.className = "errtitle";
    var x = document.createElement("button"); x.type = "button"; x.textContent = "Chiudi";
    x.onclick = close;
    head.appendChild(t); head.appendChild(x);
    list = document.createElement("ul");
    var det = document.createElement("details"); det.className = "errdet";
    var sum = document.createElement("summary"); sum.textContent = "Dettagli per chi ti aiuta";
    pre = document.createElement("pre");
    var copy = document.createElement("button"); copy.type = "button"; copy.className = "errcopy"; copy.textContent = "Copia";
    copy.onclick = function () {
      var txt = pre.textContent, done = function (ok) { copy.textContent = ok ? "Copiato ✓" : "Seleziona a mano"; setTimeout(function () { copy.textContent = "Copia"; }, 1500); };
      try { navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(fallbackCopy(txt)); }); }
      catch (_) { done(fallbackCopy(txt)); }
    };
    det.appendChild(sum); det.appendChild(pre); det.appendChild(copy);
    box.appendChild(head); box.appendChild(list); box.appendChild(det);
    (document.body || document.documentElement).appendChild(box);
  }
  function fallbackCopy(txt) {
    var ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove(); return ok;
  }
  function close() {
    if (!box) return;
    box.hidden = true; list.innerHTML = ""; pre.textContent = ""; shown = {};
  }

  /**
   * Mostra un errore. o.title/o.text = testo per chi usa l'app (se mancano si ricavano dal
   * dettaglio); o.detail = messaggio tecnico (va solo in «Dettagli per chi ti aiuta»).
   */
  function show(o) {
    try {
      o = o || {};
      var detail = String(o.detail || "");
      var ex = explain(detail + " " + (o.title || ""));
      var title = o.title || ex.title, text = o.text || ex.text;
      var key = title + "|" + text;
      ensure();
      if (shown[key]) {                         // stesso errore già visibile: non si ripete
        var n = (shown[key].n = shown[key].n + 1);
        shown[key].count.textContent = " (" + n + " volte)";
      } else {
        var li = document.createElement("li");
        var b = document.createElement("b"); b.textContent = title;
        var c = document.createElement("span"); c.className = "errn";
        var p = document.createElement("span"); p.textContent = text;
        li.appendChild(b); li.appendChild(c); li.appendChild(p);
        list.appendChild(li);
        shown[key] = { n: 1, count: c };
      }
      // lo stesso dettaglio tecnico si scrive una volta sola (il conteggio è già nella riga)
      if (detail && pre.textContent.indexOf(" · " + detail) < 0) pre.textContent += (pre.textContent ? "\n\n" : "") + new Date().toLocaleTimeString("it-IT") + " · " + detail;
      box.querySelector(".errtitle").textContent = list.children.length > 1 ? "Ci sono dei problemi" : "Qualcosa non ha funzionato";
      box.hidden = false;
    } catch (_) {}
  }

  // compatibilità: (messaggio tecnico, errore) → solo dettaglio, il testo italiano si ricava da sé
  function report(msg, err) {
    var text = String(msg || "Errore sconosciuto");
    if (err && err.stack) {
      var where = String(err.stack).split("\n").filter(function (l) { return /\.js/.test(l); })[0];
      if (where) text += "\n" + where.trim().replace(/^at\s+/, "").replace(/https?:\/\/[^/]+\//, "");
    }
    show({ detail: text, title: err && err.userTitle, text: err && err.userText });
  }
  window.apReportError = report;
  window.LLError = { show: show, report: report, close: close, explain: explain };

  window.addEventListener("error", function (e) {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) return; // risorse (es. font offline)
    var where = e.filename ? " (" + String(e.filename).split("/").pop() + ":" + e.lineno + ")" : "";
    report((e.message || "Errore") + where, e.error);
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    try { e.preventDefault(); } catch (_) {}
    report("Promessa non gestita: " + (r && r.message ? r.message : String(r)), r);
  });

  // ---------- LLImg: immagini aperte in modo sicuro ----------
  function badImage(cause) {
    var e = new Error("Questa foto non si apre" + (cause ? ": " + cause : ""));
    e.code = "badimage"; e.userTitle = "Questa foto non si apre"; e.userText = "Prova a ricaricarla o scegline un'altra (meglio in formato JPG).";
    return e;
  }
  function viaImg(blob) {
    return new Promise(function (res, rej) {
      var im = new Image(), u = URL.createObjectURL(blob);
      im.onload = function () { URL.revokeObjectURL(u); res(im); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("decode")); };
      im.src = u;
    });
  }
  // HEIC/HEIF (foto di iPhone e di alcuni Android): il telefono non le apre nella pagina, quindi si
  // convertono in JPEG con heic2any (vendor/heic2any.min.js, ~1,3 MB, caricato solo quando serve).
  async function isHeic(blob) {
    if (/hei[cf]/i.test(blob.type || "") || /\.hei[cf]$/i.test(blob.name || "")) return true;
    try {
      var head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      var brand = String.fromCharCode.apply(null, head.slice(4, 12));
      return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(brand);
    } catch (_) { return false; }
  }
  var heicLib = null;
  function loadHeic() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    return heicLib || (heicLib = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "vendor/heic2any.min.js";
      s.onload = function () { window.heic2any ? res(window.heic2any) : rej(new Error("heic2any")); };
      s.onerror = function () { heicLib = null; rej(new Error("heic2any non caricato")); };
      document.head.appendChild(s);
    }));
  }
  async function heicToJpeg(blob) {
    var conv = await loadHeic();
    var out = await conv({ blob: blob, toType: "image/jpeg", quality: 0.95 });
    return Array.isArray(out) ? out[0] : out;
  }
  /** Apre un'immagine: createImageBitmap, poi <img>, poi (HEIC) conversione. Errore con code "badimage" se non si apre. */
  async function decode(blob, opts) {
    if (!blob || !blob.size) throw badImage("file vuoto");
    var first = "";
    try { return await createImageBitmap(blob, Object.assign({ imageOrientation: "from-image" }, opts || {})); }
    catch (e) { first = e && e.message || String(e); }
    try { return await viaImg(blob); } catch (_) {}
    if (await isHeic(blob)) {
      try { var j = await heicToJpeg(blob); return await createImageBitmap(j, Object.assign({ imageOrientation: "from-image" }, opts || {})); }
      catch (e2) { first += " · HEIC: " + (e2 && e2.message || e2); }
    }
    throw badImage((blob.type || "formato sconosciuto") + ", " + first);
  }
  /**
   * Foto in entrata → JPEG pulito: orientamento applicato (EXIF), lato lungo al massimo `maxSide`,
   * qualità alta, SENZA dati EXIF né posizione GPS (il canvas non li copia). HEIC compresi.
   */
  async function toJpeg(blob, maxSide, quality) {
    var bmp = await decode(blob);
    var M = maxSide || 4096, w0 = bmp.width, h0 = bmp.height, k = Math.min(1, M / Math.max(w0, h0));
    var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    var out = await new Promise(function (r) { c.toBlob(r, "image/jpeg", quality || 0.95); });
    if (!out) throw badImage("conversione JPEG");
    return out;
  }
  /** Toglie i blocchi EXIF/XMP (APP1) da un JPEG senza ricodificarlo: niente GPS nei file esportati. */
  function stripJpegMeta(bytes) {
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u[0] !== 0xFF || u[1] !== 0xD8) return u;
    var parts = [u.subarray(0, 2)], i = 2;
    while (i + 4 <= u.length && u[i] === 0xFF) {
      var m = u[i + 1];
      if (m === 0xDA) break;                           // inizio dei dati dell'immagine: il resto si copia così com'è
      var len = (u[i + 2] << 8) | u[i + 3];
      if (m !== 0xE1) parts.push(u.subarray(i, i + 2 + len));   // APP1 = Exif/XMP (GPS): tolto
      i += 2 + len;
    }
    parts.push(u.subarray(i));
    var n = 0; parts.forEach(function (p) { n += p.length; });
    var out = new Uint8Array(n), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; });
    return out;
  }
  /** Orientamento EXIF (1–8) letto da un blocco APP1 "Exif", oppure 1. */
  function exifOrientation(u, start, len) {
    try {
      var o = start + 4;                                   // dopo marker+lunghezza
      if (String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]) !== "Exif") return 1;
      var t = o + 6, le = u[t] === 0x49;                   // "II" = little endian
      var r16 = function (i) { return le ? u[i] | (u[i + 1] << 8) : (u[i] << 8) | u[i + 1]; };
      var r32 = function (i) { return le ? (u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)) >>> 0 : ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0; };
      var ifd = t + r32(t + 4), n = r16(ifd);
      for (var k = 0; k < n; k++) { var e = ifd + 2 + k * 12; if (r16(e) === 0x0112) { var v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
    } catch (_) {}
    return 1;
  }
  /**
   * JPEG pulito SENZA ricomprimere (veloce, identico al pixel): toglie EXIF/XMP (APP1), IPTC (APP13)
   * e commenti, cioè anche la posizione GPS; rimette solo l'orientamento in un blocco EXIF minimo,
   * così la foto resta dritta. Restituisce null se non è un JPEG.
   */
  async function cleanJpeg(blob) {
    var u = new Uint8Array(await blob.arrayBuffer());
    if (u[0] !== 0xFF || u[1] !== 0xD8) return null;
    var parts = [], i = 2, orient = 1;
    while (i + 4 <= u.length && u[i] === 0xFF) {
      var m = u[i + 1];
      if (m === 0xDA) break;
      var len = (u[i + 2] << 8) | u[i + 3];
      if (m === 0xE1) { var o = exifOrientation(u, i, len); if (o !== 1) orient = o; }
      else if (m !== 0xED && m !== 0xFE) parts.push(u.subarray(i, i + 2 + len));   // via APP13 (IPTC) e commenti
      i += 2 + len;
    }
    if (i + 4 > u.length) return null;
    var head = [new Uint8Array([0xFF, 0xD8])];
    if (orient !== 1) head.push(new Uint8Array([0xFF, 0xE1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,       // APP1 "Exif\0\0"
      0x4D, 0x4D, 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,                                                          // TIFF big endian, IFD a 8
      0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orient, 0x00, 0x00,                     // 1 voce: Orientation
      0x00, 0x00, 0x00, 0x00]));                                                                                // nessun altro IFD
    return new Blob(head.concat(parts, [u.subarray(i)]), { type: "image/jpeg" });
  }
  /** true se nel JPEG c'è un blocco Exif con la posizione GPS (per i controlli). */
  function hasGps(bytes) {
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), i = 2;
    while (i + 4 <= u.length && u[i] === 0xFF) {
      var m = u[i + 1], len = (u[i + 2] << 8) | u[i + 3];
      if (m === 0xDA) break;
      if (m === 0xE1) for (var j = i + 4; j < i + 2 + len - 1; j++) if ((u[j] === 0x88 && u[j + 1] === 0x25) || (u[j] === 0x25 && u[j + 1] === 0x88)) return true;
      i += 2 + len;
    }
    return false;
  }
  /** true se il blob si apre (per controllare le foto salvate). */
  async function canOpen(blob) {
    // in miniatura: basta sapere che si apre, senza decodificare tutta la foto
    try { var b = await decode(blob, { resizeWidth: 32, resizeQuality: "low" }); if (b && b.close) b.close(); return true; } catch (_) { return false; }
  }
  // scelta di UNA foto dalla galleria: sul telefono passa dal plugin Camera, che restituisce sempre
  // un JPEG (Android converte anche HEIC); nel browser, selettore di file.
  function pickFile() {
    return new Promise(function (res) {
      var inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.style.cssText = "position:fixed;left:-9999px;opacity:0";
      inp.onchange = function () { var f = inp.files && inp.files[0]; inp.remove(); res(f || null); };
      inp.addEventListener("cancel", function () { inp.remove(); res(null); });
      document.body.appendChild(inp); inp.click();
    });
  }
  async function pick() {
    var C = window.Capacitor, Cam = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Camera;
    if (Cam && Cam.getPhoto) {
      try {
        var r = await Cam.getPhoto({ source: "PHOTOS", resultType: "base64", quality: 92, width: 2048, correctOrientation: true });
        if (!r || !r.base64String) return null;
        var bin = atob(r.base64String), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new File([arr], "foto.jpg", { type: "image/" + (r.format === "png" ? "png" : "jpeg") });
      } catch (e) {
        if (/cancel/i.test(String(e && (e.message || e)))) return null;
        // plugin non disponibile o permesso negato: selettore di file
      }
    }
    return pickFile();
  }
  window.LLImg = { decode: decode, canOpen: canOpen, pick: pick, badImage: badImage, toJpeg: toJpeg, stripJpegMeta: stripJpegMeta, hasGps: hasGps, isHeic: isHeic, cleanJpeg: cleanJpeg };
})();
