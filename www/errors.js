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
      if (detail) pre.textContent += (pre.textContent ? "\n\n" : "") + new Date().toLocaleTimeString("it-IT") + " · " + detail;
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
  /** Apre un'immagine: createImageBitmap, poi <img>. Errore con code "badimage" se non si apre. */
  async function decode(blob, opts) {
    if (!blob || !blob.size) throw badImage("file vuoto");
    var first = "";
    try { return await createImageBitmap(blob, Object.assign({ imageOrientation: "from-image" }, opts || {})); }
    catch (e) { first = e && e.message || String(e); }
    try { return await viaImg(blob); }
    catch (_) { throw badImage((blob.type || "formato sconosciuto") + ", " + first); }
  }
  /** true se il blob si apre (per controllare le foto salvate). */
  async function canOpen(blob) {
    try { var b = await decode(blob); if (b && b.close) b.close(); return true; } catch (_) { return false; }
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
  window.LLImg = { decode: decode, canOpen: canOpen, pick: pick, badImage: badImage };
})();
