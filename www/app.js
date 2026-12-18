(() => {
"use strict";
// Nome dell'app: è l'UNICO punto del codice web dove compare. Tutta l'interfaccia lo prende da qui.
const APP_NAME = "ListLab";
const APP_VERSION = "2.0";
const $ = id => document.getElementById(id);
const MAX = 20;          // foto per annuncio, come Vinted
const AI_PHOTOS = 5;     // foto inviate a Claude (le prime)
const WORK_SIDE = 1500;  // larghezza di decodifica della copia di lavoro
// misure (id dei campi): definite qui in cima perché il codice d'avvio (es. anteprima della descrizione) le usa subito
const MEASURES = { shoulders: "mShoulders", pit: "mPit", length: "mLength", sleeve: "mSleeve", hem: "mHem" };
// articolo aperto salvato da solo (bozza): usati da refresh(), che gira già all'avvio
const DRAFT_KEY = "ll_draft";
// draftRestoring parte VERO: finché la bozza non è stata ripresa, refresh() all'avvio non deve sovrascriverla
let draftTimer = 0, draftRestoring = true, draftSaving = false;
const MEASURE_NAMES = { shoulders: "spalle", pit: "ascella-ascella", length: "lunghezza", sleeve: "manica", hem: "fondo (larghezza orlo)" };
// le prime 5 foto della griglia sono le misure col metro, in quest'ordine; la 6ª (il fronte) è la copertina
const SLOT_ROLES = ["length", "hem", "pit", "shoulders", "sleeve"];
// lettura delle foto misure: usate da refresh(), che gira già all'avvio (quindi qui in cima)
let msyncTimer = 0, mreading = 0;
const mwait = [];
// registro costi (usato anche dalle misure, che si disegnano all'avvio): qui in cima per il TDZ
const COST_KEY = "ll_costs";
const usdText = v => (v || 0).toLocaleString("it-IT", { minimumFractionDigits: (v || 0) < 0.1 ? 3 : 2, maximumFractionDigits: (v || 0) < 0.1 ? 3 : 2 }) + " $";
const SLOT_SHORT = { length: "Lungh.", hem: "Fondo", pit: "Ascella", shoulders: "Spalle", sleeve: "Manica" };
const S = { items: [], cat: "Scarpe", tone: "amichevole", fmt: "34", writing: false, text: null, histId: null };
let nextId = 1;
let viewer = null, studio = null;   // creati più in basso (viewer.js, studio.js)

// ---------- plugin nativi (Capacitor) ----------
// Senza bundler window.Capacitor arriva dal ponte nativo, che espone i plugin in
// Capacitor.Plugins e NON ha registerPlugin: lo usiamo solo se c'è. Un plugin
// mancante non deve mai bloccare il resto dell'app.
const Cap = window.Capacitor;
let native = false;
try { native = !!(Cap && typeof Cap.isNativePlatform === "function" && Cap.isNativePlatform()); } catch (_) {}
function plugin(name) {
  if (!native) return null;
  try {
    const p = Cap.Plugins && Cap.Plugins[name];
    if (p) return p;
    if (typeof Cap.registerPlugin === "function") return Cap.registerPlugin(name);
  } catch (e) { console.warn("Plugin " + name + " non disponibile", e); }
  return null;
}
const Filesystem = plugin("Filesystem");
const Share = plugin("Share");
const Gallery = plugin("GallerySaver");   // plugin locale: plugins/gallery-saver
const Haptics = plugin("Haptics");
function haptic() {
  try {
    if (Haptics) Promise.resolve(Haptics.impact({ style: "LIGHT" })).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(12);
  } catch (_) {}
}
// esegue un pezzo di inizializzazione: se fallisce lo segnala ma l'app va avanti
function on(id, fn) { section(id, () => { $(id).onclick = fn; }); }
function section(name, fn) {
  try { fn(); } catch (e) { if (window.apReportError) window.apReportError(`Avvio (${name}): ${e && e.message || e}`, e); else console.error(e); }
}

// ---------- nome dell'app ----------
section("nome", () => {
  document.title = APP_NAME;
  document.querySelectorAll("[data-app-name]").forEach(el => { el.textContent = APP_NAME; });
  const v = $("appVersion"); if (v) v.textContent = "Versione " + APP_VERSION;
});

// ---------- impostazioni ----------
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
};
let apiKey = store.get("ap_key", "");
let model = store.get("ap_model", "claude-haiku-5-5");
// OpenAI (foto con AI): chiave, modello e qualità, solo in localStorage sul telefono
let openaiKey = store.get("ap_openai_key", "");
let imgModel = store.get("ap_img_model", "gpt-image-2.6-sunburst");
let imgQuality = store.get("ap_img_quality", "high");
// Regista (Claude): modello e conferma prima di ogni copertina
let directorModel = store.get("ap_director_model", "claude-sonnet-5-5");
let confirmCover = store.get("ap_confirm_cover", "1") === "1";
let directorCheck = store.get("ap_director_check", "0") === "1";
// aggiornamento: qualità Alta e modello più recente come predefiniti (una volta sola)
if (store.get("ap_img_v2", "") !== "1") {
  if (imgQuality === "medium") imgQuality = "high";
  if (imgModel === "gpt-image-2" || imgModel === "gpt-image-1") imgModel = "gpt-image-2.5-sunburst";
  store.set("ap_img_quality", imgQuality); store.set("ap_img_model", imgModel); store.set("ap_img_v2", "1");
}
// novembre 2026: GPT-Image-2.6 Sunburst sostituisce 2.5 come modello per le modifiche precise
if (store.get("ap_img_v3", "") !== "1") {
  if (/^gpt-image-2(\.5-sunburst)?$/.test(imgModel)) { imgModel = "gpt-image-2.6-sunburst"; store.set("ap_img_model", imgModel); }
  store.set("ap_img_v3", "1");
}

function segSet(id, v) { [...$(id).children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v))); }
function seg(id, onPick) {
  $(id).addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    segSet(id, b.dataset.v); onPick(b.dataset.v);
  });
}
function updateKeyNotice() { $("keyNotice").hidden = !!apiKey; }
section("impostazioni", () => {
  $("apiKey").value = apiKey; segSet("model", model);
  $("openaiKey").value = openaiKey; $("imgModel").value = imgModel; segSet("imgQuality", imgQuality);
  segSet("directorModel", directorModel); $("confirmCover").checked = confirmCover;
  let pendingModel = model, pendingQuality = imgQuality, pendingDirector = directorModel;
  seg("model", v => { pendingModel = v; });
  seg("imgQuality", v => { pendingQuality = v; });
  seg("directorModel", v => { pendingDirector = v; });
  // la conferma prima di ogni copertina si applica subito
  $("directorCheck").checked = directorCheck;
  $("directorCheck").addEventListener("change", () => { directorCheck = $("directorCheck").checked; store.set("ap_director_check", directorCheck ? "1" : "0"); });
  $("confirmCover").addEventListener("change", () => { confirmCover = $("confirmCover").checked; store.set("ap_confirm_cover", confirmCover ? "1" : "0"); });
  if (window.LLStyleRef) window.LLStyleRef.manage($("styleManager"));
  $("saveSettings").onclick = () => {
    apiKey = $("apiKey").value.trim(); model = pendingModel;
    store.set("ap_key", apiKey); store.set("ap_model", model);
    openaiKey = $("openaiKey").value.trim(); imgModel = $("imgModel").value.trim() || "gpt-image-2.6-sunburst"; imgQuality = pendingQuality;
    store.set("ap_openai_key", openaiKey); store.set("ap_img_model", imgModel); store.set("ap_img_quality", imgQuality);
    directorModel = pendingDirector; store.set("ap_director_model", directorModel);
    const st = $("settingsStatus");
    st.textContent = apiKey ? "Impostazioni salvate ✓" : "Salvate. Senza chiave preparo solo una bozza semplice.";
    st.classList.remove("flash"); void st.offsetWidth; st.classList.add("flash");
    updateKeyNotice();
  };
  updateKeyNotice();
});

// ---------- schede (barra in basso) ----------
let currentTab = "home";
const tabScroll = {};
function showTab(name) {
  const to = $("tab-" + name);
  if (!to || name === currentTab) return;
  tabScroll[currentTab] = window.scrollY;
  $("tab-" + currentTab).hidden = true;
  to.hidden = false;
  to.classList.remove("enter"); void to.offsetWidth; to.classList.add("enter");
  window.scrollTo(0, tabScroll[name] || 0);
  currentTab = name;
  document.querySelectorAll(".tabbar [data-tab]").forEach(b => {
    if (b.dataset.tab === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (name === "settings") {
    showStorage(); renderUsage();
    $("apiKey").value = apiKey; segSet("model", model); $("settingsStatus").textContent = "";
    $("openaiKey").value = openaiKey; $("imgModel").value = imgModel; segSet("imgQuality", imgQuality);
  }
  if (name === "ai" && studio) { studio.sync(); if (studio.updateCost) studio.updateCost(); }
  if (name === "desc") { renderDescPreview(); updateDescNow(); }
  if (name === "stock" && stock) { stock.render(); updateFinish(); }
  if (name === "box" && window.LLArchive) window.LLArchive.render();
}
section("schede", () => {
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-tab],[data-goto]");
    if (b) { e.preventDefault(); showTab(b.dataset.tab || b.dataset.goto); }
  });
});

// ---------- modalità: «Foto + descrizione» o «Solo foto» ----------
const mode = () => store.get("ll_mode", "full") === "photos" ? "photos" : "full";
function setMode(v) {
  store.set("ll_mode", v === "photos" ? "photos" : "full");
  applyMode();
}
function applyMode() {
  const photos = mode() === "photos";
  document.querySelectorAll("[data-mode-seg]").forEach(g => [...g.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === mode()))));
  document.querySelectorAll("[data-photos-only]").forEach(c => { c.checked = photos; });
  const dp = $("detailsPanel"); if (dp) dp.hidden = photos;
  $("go").hidden = photos; $("saveStock").hidden = !photos;
  refresh();
}
section("modalità", () => {
  document.querySelectorAll("[data-mode-seg]").forEach(g => g.addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b) setMode(b.dataset.v); }));
  document.querySelectorAll("[data-photos-only]").forEach(c => c.addEventListener("change", () => setMode(c.checked ? "photos" : "full")));
  applyMode();
});

// ---------- modello di descrizione (scheda Descrizione) ----------
const DESC_KEY = "ll_desc_template";
const DESC_EXAMPLE = `Capo in {condizioni}, tenuto con cura.

🏷️ Marca: {marca}
📏 Taglia: {taglia}
🧵 Materiale: {materiale}
📐 Misure: {misure}

Nessun difetto oltre a quelli visibili in foto.
📦 Spedisco in 24–48 ore, imballato con cura.
💬 Per qualsiasi domanda scrivimi pure!`;
// sostituisce i segnaposto con i dati dell'articolo; toglie le righe con un dato mancante
function fillTemplate(tpl, d) {
  const v = { marca: d.brand, taglia: d.size, materiale: d.material, condizioni: (d.cond || "").toLowerCase(), misure: d.misure };
  const PH = /\{(marca|taglia|materiale|condizioni|misure)\}/g;
  return tpl.split("\n")
    .filter(line => (line.match(PH) || []).every(m => v[m.slice(1, -1)]))
    .map(line => line.replace(PH, (m, k) => v[k]))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function currentFill() {
  const d = getDetails();
  return { brand: d.brand, size: d.size, material: d.material, cond: d.cond, misure: S.cat !== "Scarpe" ? measuresText() : "" };
}
function renderDescPreview() {
  const tpl = $("descTemplate").value.trim(), pv = $("descPreview");
  if (!tpl) { pv.textContent = "Modello vuoto: Claude usa il suo stile standard."; return; }
  const real = currentFill(), any = real.brand || real.size || real.material || real.misure;
  const sample = { brand: "Max Mara", size: "IT 46", material: "80% lana, 20% cashmere", cond: "Ottime condizioni", misure: "spalle 44 cm, lunghezza 98 cm" };
  $("descPreviewHint").textContent = any ? "Con i dati dell'articolo in Carica. Claude poi scrive il testo vero guardando le foto." : "Con dati d'esempio (in Carica non ci sono ancora dati). Claude poi scrive il testo vero guardando le foto.";
  pv.textContent = fillTemplate(tpl, any ? real : sample);
}
function updateDescNow() {
  const n = S.items.length, h = $("descNowHint");
  if (!h) return;
  h.textContent = !n ? "Nessuna foto in Carica: aggiungi o riapri un articolo." : S.text ? `${n} foto · descrizione già scritta: puoi riscriverla col modello aggiornato.` : `${n} foto in Carica, descrizione ancora da scrivere.`;
}
section("misure", () => {
  const ids = Object.values(MEASURES);
  ids.forEach(id => $(id).addEventListener("input", sizeChartSoon));
  $("mLength").addEventListener("input", () => setTimeout(showCut, 0));
  document.querySelectorAll("#coatCut button").forEach(b => b.addEventListener("click", () => { S.cut = b.dataset.v; showCut(); sizeChartSoon(); }));
  ["brand", "size"].forEach(id => { const el = $(id); if (el) el.addEventListener("input", () => { if (!(S.text && S.text.titolo)) sizeChartSoon(); }); });
  const sc = $("sizeChartOn");
  sc.checked = store.get("ll_size_chart", "1") === "1";
  sc.addEventListener("change", () => { store.set("ll_size_chart", sc.checked ? "1" : "0"); sizeChartSoon(); });
  ids.forEach((id, i) => $(id).addEventListener("keydown", e => {
    if (e.key !== "Enter") return; e.preventDefault();
    if (ids[i + 1]) $(ids[i + 1]).focus(); else $(id).blur();
  }));
});

// ---------- MISURE LETTE DALLE FOTO: proposta e conferma (come Vestiaire) ----------
// Le prime 5 foto della griglia sono le misure (SLOT_ROLES). Ogni foto 1-5 dà SEMPRE un valore: Claude legge il metro
// (o stima al meglio) e, se ha un dubbio, aggiunge un CONSIGLIO arancione (mai un errore rosso: il rosso è solo per
// errori tecnici, es. foto che non si apre o rete). La decisione è sempre dell'utente.
// Il valore entra nel campo (e quindi in descrizione, scheda misure, vestibilità) SOLO dopo «Conferma» o la correzione
// a mano; finché le misure confermate non sono 5/5 l'annuncio non si scrive e non si copia.
// Le letture sono legate alla FOTO (impronta del file, ll_mreads), non alla posizione: aggiungere o spostare foto
// dalla 6 in poi non tocca niente; se si riordinano le prime 5, si rilegge solo quella che ha cambiato misura.
// Ogni conferma finisce nel registro ll_measure_log (valore proposto e valore confermato/corretto).
const MPROP_KEY = "ll_mprop", MLOG_KEY = "ll_measure_log", MREAD_KEY = "ll_mreads", MSLOT_KEY = "ll_mslot";
const loadJson = (k, d) => { try { const o = JSON.parse(store.get(k, "")); return o && typeof o === "object" ? o : d; } catch (_) { return d; } };
S.mprop = loadJson(MPROP_KEY, {});     // proposte in attesa: { ruolo: { valore, tipo, margine, hint, fp } }
S.mreads = loadJson(MREAD_KEY, {});    // letture per foto: { impronta: { ruolo: { reading, at } } }
S.mslot = loadJson(MSLOT_KEY, {});     // quale foto (impronta) era in ogni posizione 1-5 l'ultima volta
S.mbusy = {};                          // letture in corso: { ruolo: impronta }
S.merr = {};                           // errori tecnici (solo in memoria): { ruolo: { fp, nota } }
// lettura del metro: prima Haiku (economico); Sonnet solo se la lettura è incerta o con «Rileggi con modello preciso»
const READ_FAST = "claude-haiku-5-5", READ_PRECISE = "claude-sonnet-5-5";
// lettura incerta = da rifare col modello preciso: stimata, margine oltre 1 cm, foto inclinata, valore poco plausibile
function measureUnsure(r) { return !!r && (r.tipo === "stimata" || r.margine_cm > 1 || r.tilted || r.outRange); }
const fmtCm = v => String(Math.round(v * 10) / 10).replace(".", ",");
const MEASURE_ART = { length: "la lunghezza totale", hem: "la larghezza del fondo", pit: "l'ascella-ascella", shoulders: "le spalle", sleeve: "la manica" };
function saveMprop() { store.set(MPROP_KEY, JSON.stringify(S.mprop)); }
function saveMslot() { store.set(MSLOT_KEY, JSON.stringify(S.mslot)); }
function saveMreads() {
  const keys = Object.keys(S.mreads);
  if (keys.length > 120) keys.sort((a, b) => lastAt(S.mreads[a]) - lastAt(S.mreads[b])).slice(0, keys.length - 120).forEach(k => delete S.mreads[k]);
  store.set(MREAD_KEY, JSON.stringify(S.mreads));
}
const lastAt = o => Math.max(0, ...Object.values(o || {}).map(x => x.at || 0));
const cachedReading = (fp, role) => fp && S.mreads[fp] && S.mreads[fp][role] ? S.mreads[fp][role].reading : null;
function pendingMeasures() { return Object.keys(S.mprop).filter(k => MEASURES[k]); }
const measureValue = role => { const e = $(MEASURES[role]); return e ? e.value.trim() : ""; };
const isConfirmed = role => !!measureValue(role) && !S.mprop[role];
function confirmedCount() { return SLOT_ROLES.filter(isConfirmed).length; }
// quanto sono costate finora le letture delle misure dell'articolo aperto (registro ll_costs, voce «Misure»)
// tetto di spesa per le letture delle misure di UN articolo (0,11 $ ≈ 0,10 €): oltre, si chiede prima di leggere ancora
const MEASURE_CAP_USD = 0.11;
S.mpaused = {};      // { ruolo: impronta } letture ferme per il tetto
let mcapAsk = null;
async function measureCapOk(manual) {
  if (measureCost() < MEASURE_CAP_USD) return true;
  const k = S.archId;
  if (S.mcapOk === k) return true;
  if (S.mcapNo === k && !manual) return false;          // l'utente ha detto di fermarsi: niente letture automatiche
  if (!mcapAsk) {
    const q = { title: "Misure: tetto di spesa raggiunto", body: `Le letture delle misure di questo articolo sono già costate ${usdText(measureCost())} (tetto ${usdText(MEASURE_CAP_USD)}, circa 0,10 €). Vuoi continuare a leggere?`, ok: "Continua a leggere", cancel: "Mi fermo qui" };
    mcapAsk = (window.LLAsk ? window.LLAsk(q) : Promise.resolve({ ok: confirm(q.body) })).then(a => {
      mcapAsk = null;
      if (a.ok) { S.mcapOk = k; S.mpaused = {}; msyncSoon(); } else S.mcapNo = k;
      return !!a.ok;
    });
  }
  return mcapAsk;
}
function measureCost() { if (!S.archId) return 0; const c = costLedger()[S.archId]; return (c && c.parts && c.parts.Misure) || 0; }
// blocca scrittura e copia dell'annuncio: con le misure dalle foto servono tutte e 5 confermate
function measureBlock() {
  if (measureFirst() && mode() !== "photos") {
    const n = confirmedCount();
    if (n < SLOT_ROLES.length) return `Misure confermate ${n}/${SLOT_ROLES.length}: conferma tutte le misure in Carica → «Misure dalle prime 5 foto» (tocca «Conferma» o correggi il valore).`;
    return "";
  }
  const p = pendingMeasures();
  return p.length ? `Prima conferma le misure proposte (${p.map(k => MEASURE_NAMES[k]).join(", ")}) in Carica → Dettagli: tocca «Conferma» o correggile.` : "";
}
function measureInputs(role, rootEl) {
  const list = [$(MEASURES[role])];
  if (rootEl && rootEl.querySelectorAll) rootEl.querySelectorAll(`[data-measure="${role}"]`).forEach(x => list.push(x));
  return list.filter(Boolean);
}
function decorateMeasures(rootEl) {
  for (const role of Object.keys(MEASURES)) {
    const p = S.mprop[role];
    for (const inp of measureInputs(role, rootEl)) {
      const host = inp.closest("label") || inp.parentElement;
      let chip = host.querySelector(".mprop");
      inp.classList.toggle("mpending", !!p);
      inp.placeholder = p ? fmtCm(p.valore) : "cm";
      if (!p) { if (chip) chip.remove(); continue; }
      if (!chip) { chip = document.createElement("span"); chip.className = "mprop"; host.append(chip); }
      chip.innerHTML = `<span class="mp-badge mp-${p.tipo}">${p.tipo === "letta" ? "Letta" : "Stimata ±" + fmtCm(p.margine) + " cm"}</span>
        <button type="button" class="mp-ok" data-mconfirm="${role}">Conferma ${fmtCm(p.valore)} cm</button>`;
    }
  }
  const n = pendingMeasures().length, h = $("measureHint");
  if (h) { h.hidden = !n; h.textContent = n ? `${n} ${n === 1 ? "misura letta dalle foto da confermare" : "misure lette dalle foto da confermare"}: tocca «Conferma» se è giusta, oppure scrivi il valore corretto. Finché non confermi, la misura non va nell'annuncio e l'annuncio non si copia.` : ""; }
}
function proposeMeasure(role, r, fp) {
  if (!MEASURES[role] || !r || !(r.valore_cm > 0)) return;
  S.mprop[role] = { valore: r.valore_cm, tipo: r.tipo, margine: r.margine_cm, hint: r.hint || "", fp: fp || null, at: Date.now() };
  saveMprop(); decorateMeasures(document); renderMshots(); refresh();
}
function logMeasure(entry) {
  let log = []; try { log = JSON.parse(store.get(MLOG_KEY, "[]")) || []; } catch (_) {}
  log.push(entry); store.set(MLOG_KEY, JSON.stringify(log.slice(-300)));
}
// conferma (value assente = valore proposto) o correzione (value scritto a mano); senza proposta scrive il valore
function confirmMeasure(role, value) {
  const p = S.mprop[role];
  const typed = value != null && String(value).trim() !== "" ? Number(String(value).replace(",", ".")) : null;
  const okTyped = typed != null && Number.isFinite(typed) && typed > 0;
  if (!p && !okTyped) return;
  const v = okTyped ? typed : p.valore;
  measureInputs(role).forEach(inp => { inp.value = String(v); });
  if (p) logMeasure({ role, proposto: p.valore, tipo: p.tipo, margine: p.margine, confermato: v, corretto: Math.abs(v - p.valore) > 0.01, at: Date.now() });
  delete S.mprop[role]; saveMprop();
  decorateMeasures(document); renderMshots(); sizeChartSoon(); refresh();
}
// un valore scritto a mano in un campo misure: se c'era una proposta vale come correzione
function typedMeasure(role, value) {
  if (S.mprop[role] && String(value || "").trim()) return confirmMeasure(role, value);
  const id = MEASURES[role]; if (id && $(id).value !== value) $(id).value = value;
  renderMshots(); sizeChartSoon();
}
function dropMeasureProposal(role) { if (S.mprop[role]) { delete S.mprop[role]; saveMprop(); decorateMeasures(document); refresh(); } }
// nuovo articolo o articolo riaperto: via le proposte e le posizioni viste (le letture per foto restano in memoria)
function clearMeasureProposals() { S.mprop = {}; saveMprop(); S.mslot = {}; saveMslot(); S.merr = {}; S.mpaused = {}; decorateMeasures(document); renderMshots(); }
section("misure dalle foto", () => {
  document.addEventListener("click", e => { const b = e.target.closest("[data-mconfirm]"); if (b) { e.preventDefault(); confirmMeasure(b.dataset.mconfirm); haptic(); } });
  for (const [role, id] of Object.entries(MEASURES)) {
    $(id).addEventListener("change", () => { if (S.mprop[role] && $(id).value.trim()) confirmMeasure(role, $(id).value); else renderMshots(); });
    $(id).addEventListener("input", () => renderMshotsSoon());
  }
  decorateMeasures(document);
});

// lettura di UNA foto misure: 1) UNA chiamata (Haiku) sulla foto a ~1200 px dà subito valore, tipo, margine e dove sta
// il metro; 2) solo se incerta, l'app ritaglia quella zona dalla foto originale ad alta risoluzione e Sonnet la rilegge.
// Dà SEMPRE un valore.
function canvasFrom(src, sx, sy, sw, sh, maxSide) {
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
const b64Of = (c, q) => c.toDataURL("image/jpeg", q || 0.9).split(",")[1];
async function readMeasure(o) {
  if (!apiKey) throw new Error("Per leggere il metro serve la chiave Claude: aggiungila in Impostazioni.");
  const name = MEASURE_NAMES[o.role] || o.role, T = window.LLClaude.S;
  const img = await window.LLImg.decode(o.blob), W = img.width, H = img.height;
  try {
    // 1) UNA chiamata sulla foto intera a ~1200 px: dove sta il metro, se sembra la misura giusta, e subito il valore
    let q = o.quick;
    if (!q) {
      const order = "Ordine delle foto: 1 lunghezza totale, 2 larghezza fondo, 3 ascella-ascella, 4 larghezza spalle, 5 lunghezza manica.";
      q = await callClaudeB64([b64Of(canvasFrom(img, 0, 0, W, H, o.side || 1200), 0.85)], [
        `${o.pos ? "Questa è la foto " + o.pos + " delle 5 foto delle misure. " : ""}Dovrebbe mostrare la misura «${name}» (${o.title}) di un capo steso in piano, con un metro a nastro sopra.`,
        o.tip ? "Dove va il metro per questa misura: " + o.tip : "",
        o.pos ? order : "",
        "Leggi il metro: valore_cm = numero letto alla fine della misura meno il numero all'inizio (di solito 0).",
        "Dai SEMPRE un valore: l'utente lo controlla e lo conferma, quindi la tua stima migliore è più utile di nessuna risposta.",
        "- tipo \"letta\": il metro copre tutta la misura e i numeri si leggono bene. margine_cm 0,5 (1 se le tacche sono poco nitide).",
        "- tipo \"stimata\": metro tagliato, che non arriva al bordo del capo, numeri poco leggibili o nessun metro. margine_cm realistico (più ampio quando sei meno sicuro).",
        "Leggi il metro così com'è anche se sembra messo su un'altra misura. In quel caso misura_giusta = false e in «sembra» scrivi quale misura sembra, con l'articolo (es. «la lunghezza manica»): è solo un consiglio per l'utente.",
        "Il box (metro + punti di inizio e fine della misura) va dato SEMPRE quando c'è un metro: serve per un eventuale controllo ingrandito."
      ].filter(Boolean).join("\n"), 1200, {
        name: "consegna_misura_rapida", description: "Consegna la misura letta dal metro e dove si trova il metro.",
        input_schema: T.obj({
          trovato: T.bool("true se nella foto c'è un metro a nastro sul capo"),
          misura_giusta: T.bool("true se il metro sembra messo sulla misura richiesta"),
          sembra: T.str("se misura_giusta è false: quale misura sembra, con l'articolo; altrimenti vuoto"),
          inclinata: T.bool("true se la foto non è scattata dall'alto (prospettiva evidente: il capo appare trapezoidale)"),
          box: T.arr(T.num(""), "[x0,y0,x1,y1] da 0 a 1 (0,0 in alto a sinistra): metro + punti di inizio e fine della misura"),
          valore_cm: T.num("misura in centimetri, sempre maggiore di 0"),
          tipo: T.str("uno tra: letta, stimata"),
          margine_cm: T.num("incertezza in cm (± margine)"),
          nota: T.str("nota breve in italiano (vuota se tutto chiaro)")
        })
      }, x => !(Number(x.valore_cm) > 0) ? 'il campo "valore_cm" deve essere maggiore di 0: dai la tua stima migliore'
        : x.trovato && !(Array.isArray(x.box) && x.box.length === 4) ? 'il campo "box" deve avere 4 numeri' : "", o.model || READ_FAST, o.call);
    }
    const found = !!q.trovato;
    const seems = q.misura_giusta === false ? String(q.sembra || "").trim() || "un'altra misura" : "";
    const tilted = !!q.inclinata || (o.sensorTilt != null && o.sensorTilt > 10);
    if (!o.detail) {
      const res = checkMeasure(q, Object.assign({}, o, { found, seems, tilted }));
      res.quick = q;
      return res;
    }
    // 2) SOLO se la prima lettura è incerta: ritaglio della zona del metro dalla foto originale (margine 8%),
    //    lato lungo max 1568 px (senza metro: foto intera), e lettura col modello indicato (Sonnet)
    let [x0, y0, x1, y1] = found && Array.isArray(q.box) && q.box.length === 4 ? q.box.map(Number) : [0, 0, 1, 1];
    if (!(x1 > x0 && y1 > y0)) [x0, y0, x1, y1] = [0, 0, 1, 1];
    const padX = 0.08 * (x1 - x0), padY = 0.08 * (y1 - y0);
    const sx = Math.max(0, (x0 - padX) * W), sy = Math.max(0, (y0 - padY) * H);
    const sw = Math.min(W, (x1 + padX) * W) - sx, sh = Math.min(H, (y1 + padY) * H) - sy;
    const crop = canvasFrom(img, sx, sy, sw, sh, 1568);
    const r = await callClaudeB64([b64Of(crop, 0.92)], [
      `Misura richiesta: «${name}» (${o.title}). L'immagine è ${found ? "un ritaglio" : "una foto"} di ${crop.width}×${crop.height} px di un capo steso${found ? " con un metro a nastro" : ""}.`,
      "Dai SEMPRE un valore in centimetri: l'utente lo controlla e lo conferma, quindi la tua stima migliore è più utile di nessuna risposta.",
      "- tipo \"letta\": il metro copre tutta la misura e i numeri si leggono. valore_cm = numero letto alla fine della misura meno il numero all'inizio (di solito 0). margine_cm 0,5 (1 se le tacche sono poco nitide).",
      "- tipo \"stimata\": il metro è tagliato, non arriva al bordo del capo, i numeri si leggono male o non c'è un metro. Se ci sono tacche: usa DUE o più tacche visibili per ricavare i pixel per centimetro, misura in pixel lo spazio mancante dall'ultima tacca leggibile fino al bordo del capo, convertilo in cm e sommalo all'ultima tacca letta, e compila «stima» con le coordinate in pixel di QUESTA immagine. Senza tacche usabili stima dalle proporzioni del capo. margine_cm realistico (più ampio quando sei meno sicuro).",
      tilted ? "- La foto è INCLINATA (non dall'alto): tieni conto della prospettiva e usa un margine_cm più ampio." : "",
      "Leggi il metro così com'è anche se sembra messo su un'altra misura: non è compito tuo giudicarlo.",
      "Se il tipo non è \"stimata\", metti 0 in tutti i campi di «stima»."
    ].filter(Boolean).join("\n"), 2000, {
      name: "consegna_misura", description: "Consegna la misura letta dal metro.",
      input_schema: T.obj({
        valore_cm: T.num("misura in centimetri, sempre maggiore di 0"),
        tipo: T.str("uno tra: letta, stimata"),
        margine_cm: T.num("incertezza in cm (± margine)"),
        nota: T.str("nota breve in italiano (vuota se tutto chiaro)"),
        inclinata: T.bool("true se la foto è inclinata"),
        stima: T.obj({
          tacca1_cm: T.num("cm della prima tacca usata"), tacca1_px: T.arr(T.num(""), "[x,y] in pixel dell'immagine"),
          tacca2_cm: T.num("cm della seconda tacca usata"), tacca2_px: T.arr(T.num(""), "[x,y] in pixel"),
          ultima_cm: T.num("ultima tacca leggibile, in cm"), ultima_px: T.arr(T.num(""), "[x,y] in pixel"),
          bordo_px: T.arr(T.num(""), "[x,y] in pixel del bordo del capo dove finisce la misura")
        }, "dati della stima (zeri se non stimata o senza tacche)")
      })
    }, x => !(Number(x.valore_cm) > 0) ? 'il campo "valore_cm" deve essere maggiore di 0: dai la tua stima migliore' : "", o.model || READ_PRECISE, o.call);
    return checkMeasure(r, Object.assign({}, o, { found, seems, tilted }));
  } finally { if (img.close) img.close(); }
}
// controlli sulla risposta: calcolo della stima rifatto dall'app, margine, consigli (mai un errore)
function checkMeasure(r, o) {
  let tipo = String(r.tipo || "").trim().toLowerCase() === "letta" ? "letta" : "stimata";
  let v = Number(r.valore_cm), m = Math.abs(Number(r.margine_cm)) || 0;
  if (!o.found || r.inclinata) tipo = "stimata";
  let redo = !o.found || o.tilted || !!r.inclinata, cut = false;
  if (tipo === "stimata") {
    const st = r.stima || {}, P = a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) && (a[0] || a[1]) ? a : null;
    const a = P(st.tacca1_px), b = P(st.tacca2_px), u = P(st.ultima_px), e = P(st.bordo_px), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const dcm = Math.abs(Number(st.tacca1_cm) - Number(st.tacca2_cm));
    if (a && b && u && e && dcm > 0 && dist(a, b) > 5) {
      cut = true;
      const v2 = Number(st.ultima_cm) + dist(u, e) / (dist(a, b) / dcm);
      if (Number.isFinite(v2) && v2 > 0 && Math.abs(v2 - v) > m) m = Math.abs(v2 - v);   // il margine copre anche il calcolo dell'app
    }
    m = Math.max(o.found ? 1 : 3, m);
    if (m > 3) redo = true;
  } else m = Math.min(1, Math.max(0.5, m));
  v = Math.round(v * 2) / 2; m = Math.max(0.5, Math.round(m * 2) / 2);
  // consiglio arancione: «Leggo 72 cm. Sembra la lunghezza manica più che le spalle: controlla la foto 4.»
  const art = MEASURE_ART[o.role] || MEASURE_NAMES[o.role], foto = o.pos ? "la foto " + o.pos : "la foto", why = [];
  if (o.seems) why.push(`Sembra ${o.seems} più che ${art}: controlla ${foto}.`);
  else if (o.range && (v < o.range[0] || v > o.range[1])) why.push(`È ${v < o.range[0] ? "poco" : "tanto"} per ${art}: controlla ${foto}.`);
  if (!o.found) why.push("Non vedo bene il metro: è una stima.");
  else if (cut && !redo) why.push("Il metro non arriva fino al bordo: ho stimato la parte che manca.");
  if (redo) why.push("Rifai la foto dall'alto per una lettura precisa.");
  const hint = why.length ? `Leggo ${tipo === "stimata" ? "circa " : ""}${fmtCm(v)} cm. ${why.join(" ")}` : "";
  const outRange = !!(o.range && (v < o.range[0] || v > o.range[1]));
  return { valore_cm: v, tipo, margine_cm: m, nota: String(r.nota || "").trim(), hint, tilted: !!(o.tilted || r.inclinata), outRange, modello: o.model || READ_FAST };
}

// ---------- MISURE DALLE PRIME 5 FOTO (in base alla posizione nella griglia) ----------
// Foto 1 lunghezza, 2 fondo, 3 ascella-ascella, 4 spalle, 5 manica (SLOT_ROLES); dalla 6 in poi fronte, retro, dettagli.
// La copertina è la foto 6. Casella «ll_mfirst» (attiva). Le letture sono salvate per IMPRONTA della foto (ll_mreads):
// restano anche dopo aver aggiunto, tolto o spostato altre foto, dopo la chiusura dell'app e dopo «Riapri».
function measureFirst() { return store.get("ll_mfirst", "1") === "1" && S.cat !== "Scarpe"; }
const photoItems = () => S.items.filter(i => !i.sizeChart);
function coverIndex() { return measureFirst() ? SLOT_ROLES.length : 0; }
function coverItem() { return photoItems()[coverIndex()] || null; }
function measureRoleOf(it) {
  if (!it || it.sizeChart || !measureFirst()) return null;
  const i = photoItems().indexOf(it);
  return i >= 0 && i < SLOT_ROLES.length ? SLOT_ROLES[i] : null;
}
// ordine per l'annuncio (file, condivisione, Claude): dalla copertina in poi, poi le foto misure, la scheda misure per ultima
function listingItems(list) {
  list = list || S.items;
  const p = list.filter(i => !i.sizeChart), ci = measureFirst() ? Math.min(SLOT_ROLES.length, p.length) : 0;
  return p.slice(ci).concat(p.slice(0, ci), list.filter(i => i.sizeChart));
}
// impronta del file originale della foto (uguale dopo bozza e Riapri, perché il file originale è lo stesso)
async function hashBlob(blob) {
  const n = blob.size, part = 65536;
  const buf = new Uint8Array(await new Blob([blob.slice(0, part), blob.slice(Math.max(part, n - part))]).arrayBuffer());
  try {
    if (window.crypto && crypto.subtle) {
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
      return "f" + n.toString(36) + [...h.slice(0, 10)].map(x => x.toString(16).padStart(2, "0")).join("");
    }
  } catch (_) {}
  let h = 2166136261; for (let i = 0; i < buf.length; i++) { h ^= buf[i]; h = Math.imul(h, 16777619); }
  return "f" + n.toString(36) + (h >>> 0).toString(16);
}
// impronta già nota (dalla bozza o dal Magazzino): niente ricalcolo e, soprattutto, niente nuova lettura
function setFp(it, fp) { if (!it || !fp) return; it.fp = fp; it.fpFile = it.rawFile || it.file; it.fpP = Promise.resolve(fp); }
function fpOf(it) {
  const f = it.rawFile || it.file;
  if (!f) return Promise.resolve(null);
  if (it.fpFile !== f) { it.fpFile = f; it.fpP = hashBlob(f).then(x => (it.fp = x)).catch(() => (it.fp = "u" + it.id)); }
  return it.fpP;
}
function thumbOf(it) {
  const src = it && (it.proc || it.cv); if (!src || !src.width) return "";
  if (it.mthumb && it.mthumbSrc === src) return it.mthumb;
  try {
    const c = document.createElement("canvas"); c.width = 72; c.height = Math.round(72 * src.height / src.width); c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    it.mthumbSrc = src; return (it.mthumb = c.toDataURL("image/jpeg", 0.7));
  } catch (_) { return ""; }
}
let mrenderTimer = 0;
function renderMshotsSoon() { clearTimeout(mrenderTimer); mrenderTimer = setTimeout(renderMshots, 120); }
function renderMshots() {
  const M = window.LL_MEASURES, box = $("mshotList"); if (!M || !box) return;
  const on = measureFirst(); box.hidden = !on;
  ["mshotsHint", "mCount", "mCost"].forEach(id => { const h = $(id); if (h) h.hidden = !on; });
  if (!on) { box.innerHTML = ""; return; }
  const esc = t => String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const p = photoItems(), n = confirmedCount();
  const cnt = $("mCount");
  if (cnt) { cnt.textContent = `Misure confermate ${n}/${SLOT_ROLES.length}`; cnt.classList.toggle("done", n === SLOT_ROLES.length); }
  const mc = $("mCost"), spent = measureCost();
  if (mc) { mc.hidden = !spent; mc.textContent = spent ? `Letture: ${usdText(spent)}` : ""; }
  // se il campo che sta scrivendo l'utente è qui dentro, non ridisegnare (perderebbe il cursore)
  const ae = document.activeElement;
  if (ae && box.contains(ae) && ae.matches("input")) return;
  box.innerHTML = SLOT_ROLES.map((role, i) => {
    const m = M.SHOTS.find(x => x.role === role), it = p[i] || null, fp = it && it.fp;
    const busy = it && S.mbusy[role] && S.mbusy[role] === fp;
    const err = it && S.merr[role] && S.merr[role].fp === fp ? S.merr[role].nota : "";
    const prop = S.mprop[role], r = cachedReading(fp, role), val = measureValue(role);
    let cls = "", st = "", tip = "", act = "";
    if (!it) { st = `Manca la foto ${i + 1}: le prime 5 foto sono le misure.`; }
    else if (busy) { cls = " busy"; st = "Leggo il metro…"; }
    else if (err) { cls = " bad"; st = err; }
    else if (S.mpaused[role] && S.mpaused[role] === fp && !prop) { cls = " todo"; st = "Lettura in pausa"; tip = `Le misure di questo articolo hanno superato il tetto di ${usdText(MEASURE_CAP_USD)} (circa 0,10 €). Tocca «Leggi» per leggere lo stesso, oppure scrivi il valore.`; }
    else if (prop) {
      cls = " todo";
      st = `Da confermare: ${fmtCm(prop.valore)} cm`;
      tip = prop.hint || "";
      act = `<button type="button" class="mp-ok" data-mconfirm="${role}">Conferma ${fmtCm(prop.valore)} cm</button>`;
    } else if (val) { cls = " ok"; st = `✓ Confermata: ${String(val).replace(".", ",")} cm`; }
    else if (!apiKey) st = "Serve la chiave Claude (Impostazioni) per leggere il metro: intanto scrivi il valore.";
    else if (mode() === "photos") st = "In «Solo foto» non leggo le misure.";
    else st = "In attesa della lettura…";
    const badge = prop ? `<span class="mp-badge mp-${prop.tipo}">${prop.tipo === "letta" ? "Letta" : "Stimata ±" + fmtCm(prop.margine) + " cm"}</span>` : "";
    const th = thumbOf(it);
    const fix = it ? `<label class="mfix">${prop ? "Correggi" : val ? "Modifica" : "Scrivi"} <input type="number" inputmode="decimal" min="0" max="300" step="0.5" data-mfix="${role}" placeholder="cm" value=""></label>` : "";
    const reread = it && apiKey && !busy && mode() !== "photos" ? `<button type="button" class="btn small" data-mread="${role}">${r || err ? "Rileggi" : "Leggi"}</button>` +
      (r || err ? `<button type="button" class="btn small" data-mread="${role}" data-precise="1">Rileggi con modello preciso</button>` : "") : "";
    return `<div class="mrow${cls}" data-role="${role}">
      ${th ? `<img class="mthumb" src="${th}" alt="">` : `<span class="mill">${M.ILL[role] || ""}</span>`}
      <div class="mtxt"><strong>Foto ${i + 1} · ${esc(m.title)}</strong><small>${esc(m.tips[0])}</small><small class="mst">${esc(st)} ${badge}</small>${tip ? `<small class="mtip">${esc(tip)}</small>` : ""}</div>
      <div class="mbtns">${act}${fix}${reread}</div></div>`;
  }).join("");
}
// controlla le posizioni 1-5: legge solo le foto nuove in quella posizione (o spostate su un'altra misura)
function msyncSoon() { clearTimeout(msyncTimer); msyncTimer = setTimeout(msync, 900); }
let msyncRun = false;
async function msync() {
  if (draftRestoring || msyncRun) { msyncSoon(); return; }
  msyncRun = true;
  try {
    const on = measureFirst(), p = photoItems();
    let changed = false;
    for (let i = 0; i < SLOT_ROLES.length; i++) {
      const role = SLOT_ROLES[i], it = on ? p[i] : null;
      if (!it) {
        if (S.mslot[role]) { delete S.mslot[role]; changed = true; }
        if (S.mprop[role]) dropMeasureProposal(role);     // la foto di questa misura non c'è più
        continue;
      }
      if (it.incoming || it.el.classList.contains("failed") || !(it.rawFile || it.file)) continue;
      const fp = await fpOf(it);
      if (photoItems()[i] !== it || measureFirst() !== on) { msyncSoon(); return; }   // nel frattempo l'ordine è cambiato
      const prev = S.mslot[role];
      const canRead = apiKey && mode() !== "photos";
      if (prev === fp) {
        // stessa foto di prima: legge solo se non c'è ancora niente (lettura interrotta dalla chiusura dell'app)
        if (canRead && !cachedReading(fp, role) && !S.mbusy[role] && S.mpaused[role] !== fp && !(S.merr[role] && S.merr[role].fp === fp) && !S.mprop[role] && !measureValue(role)) readSlot(role, it, fp);
        continue;
      }
      S.mslot[role] = fp; changed = true;
      if (S.mprop[role] && S.mprop[role].fp !== fp) { delete S.mprop[role]; saveMprop(); decorateMeasures(document); }
      const c = cachedReading(fp, role);
      if (c) {                                               // già letta (es. rimessa al suo posto): nessuna spesa
        if (Math.abs((Number(measureValue(role).replace(",", ".")) || 0) - c.valore_cm) > 0.01) proposeMeasure(role, c, fp);
        continue;
      }
      if (prev === undefined && measureValue(role)) continue;   // articolo ripreso con la misura già confermata
      if (canRead) readSlot(role, it, fp);
    }
    if (changed) saveMslot();
  } finally { msyncRun = false; }
  renderMshots();
}
async function readSlot(role, it, fp, precise, manual) {
  const M = window.LL_MEASURES, m = M.SHOTS.find(x => x.role === role), pos = SLOT_ROLES.indexOf(role) + 1;
  if (S.mbusy[role] === fp) return;
  delete S.mpaused[role];
  S.mbusy[role] = fp; delete S.merr[role]; renderMshots();
  if (mreading >= 3) await new Promise(res => mwait.push(res));
  mreading++;
  let r = null, err = "", paused = false;
  try {
    if (S.mbusy[role] !== fp || S.mslot[role] !== fp) return;   // nel frattempo la foto è stata spostata
    // tetto di spesa: controllato quando tocca a questa foto (le letture precedenti sono già nel registro)
    if (!(await measureCapOk(manual))) { paused = true; return; }
    const blob = await originalBlob(it);
    const base = { role, title: m.title, tip: m.tips.join(" "), range: m.range, blob, pos, call: { what: "Misure", tag: articleKey(), maxAttempts: 2 } };
    // una chiamata con Haiku sulla foto a ~1200 px; se incerta (o «Rileggi con modello preciso») UNA seconda
    // chiamata: ritaglio del metro ad alta risoluzione letto da Sonnet (se fallisce resta la prima lettura)
    r = await readMeasure(Object.assign({ model: READ_FAST }, base));
    // con il metodo B (scelto dopo la prova a confronto) niente seconda chiamata automatica
    if ((precise || (measureMethod() === "C" && measureUnsure(r))) && S.mbusy[role] === fp && (precise || await measureCapOk(manual))) {
      try { r = await readMeasure(Object.assign({ model: READ_PRECISE, detail: true, quick: r.quick }, base)); } catch (e) { if (precise) throw e; }
    }
    if (r) delete r.quick;
  } catch (e) {
    err = (e && (e.userText || e.message)) || "Lettura non riuscita: tocca «Rileggi».";
    if (window.LLError && window.LLError.explain) { try { const x = window.LLError.explain(err); if (x && x.text && x.title !== "Qualcosa non ha funzionato") err = x.text; } catch (_) {} }
  } finally {
    mreading--; const nx = mwait.shift(); if (nx) nx();
    if (S.mbusy[role] === fp) delete S.mbusy[role];
    if (paused) { S.mpaused[role] = fp; renderMshots(); }
  }
  if (r) {
    (S.mreads[fp] = S.mreads[fp] || {})[role] = { reading: r, at: Date.now() }; saveMreads();
    if (S.mslot[role] === fp && measureRoleOf(it) === role) proposeMeasure(role, r, fp);
  } else if (err && S.mslot[role] === fp) S.merr[role] = { fp, nota: `Foto ${pos}: ${err}` };
  renderMshots();
}
const measuresReading = () => Object.keys(S.mbusy).length > 0;
// testo per il campo «Dimensioni» di Vestiaire Collective (solo misure confermate, nell'ordine delle foto)
function measuresPlain() {
  const m = getDetails().measures;
  return SLOT_ROLES.filter(k => m[k]).map(k => `${MEASURE_NAMES[k].replace(/^./, c => c.toUpperCase())}: ${String(m[k]).replace(".", ",")} cm`).join("\n");
}
section("misure dalle prime 5 foto", () => {
  const cb = $("mFirst");
  cb.checked = store.get("ll_mfirst", "1") === "1";
  cb.addEventListener("change", () => { store.set("ll_mfirst", cb.checked ? "1" : "0"); refresh(); msync(); });
  const box = $("mshotList");
  box.addEventListener("click", async e => {
    const b = e.target.closest("[data-mread]"); if (!b) return;
    const role = b.dataset.mread, it = photoItems()[SLOT_ROLES.indexOf(role)]; if (!it) return;
    const fp = await fpOf(it);
    if (S.mreads[fp]) { delete S.mreads[fp][role]; saveMreads(); }
    delete S.merr[role]; S.mslot[role] = fp; saveMslot();
    readSlot(role, it, fp, !!b.dataset.precise, true);
  });
  // correzione a mano accanto alla foto: vale come conferma del valore scritto
  box.addEventListener("change", e => {
    const f = e.target.closest("[data-mfix]"); if (!f || !String(f.value).trim()) return;
    const role = f.dataset.mfix; f.blur(); confirmMeasure(role, f.value);
  });
  box.addEventListener("keydown", e => { const f = e.target.closest("[data-mfix]"); if (f && e.key === "Enter") { e.preventDefault(); f.blur(); } });
  box.addEventListener("focusout", () => setTimeout(renderMshots, 0));
  $("copyMeasures").addEventListener("click", async () => {
    const blk = measureBlock(); if (blk) { setStatus(blk, true); return; }
    const t = measuresPlain(); if (!t) { setStatus("Nessuna misura confermata da copiare.", true); return; }
    await copyPlain(t); setStatus("Misure copiate: incollale nel campo «Dimensioni» di Vestiaire Collective.");
  });
  renderMshots();
});

// ---------- scheda misure: immagine con sagoma e misure, sempre ultima foto, si aggiorna da sola ----------
let chartTimer = 0, chartSeq = 0;
// lunghezza del capo nella scheda: scelta a mano (S.cut) oppure dedotta dalla misura Lunghezza
function coatCut() { return S.cut || (window.LLSizeChart ? window.LLSizeChart.guessCut($("mLength").value) : "medio"); }
function showCut() { const v = coatCut(); document.querySelectorAll("#coatCut button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v))); }
// titolo dell'articolo per Vinted: quello scritto da Claude, altrimenti tipo + marca + taglia
function chartTitle() {
  if (S.text && S.text.titolo) return S.text.titolo;
  const d = getDetails();
  const tipo = S.cat === "Capispalla" ? "Capospalla" : "";
  return [tipo, d.brand, d.size && "taglia " + d.size].filter(Boolean).join(" ");
}
function sizeChartSoon() { clearTimeout(chartTimer); chartTimer = setTimeout(updateSizeChart, 700); }
async function updateSizeChart() {
  if (!window.LLSizeChart) return;
  const my = ++chartSeq;
  const old = S.items.find(i => i.sizeChart);
  const m = $("measuresField").hidden ? {} : getDetails().measures;
  const on = store.get("ll_size_chart", "1") === "1";
  const photos = S.items.filter(i => !i.sizeChart).length;
  if (!on || !photos || !Object.keys(m).length) { if (old) removeItem(old); return; }
  const blob = await window.LLSizeChart.make({ measures: m, title: chartTitle(), cut: coatCut() });
  if (my !== chartSeq || !blob) return;
  if (old) removeItem(old);
  if (S.items.length >= MAX) return;
  const it = newItem(new File([blob], "misure.jpg", { type: "image/jpeg" }), { noEnhance: true, aiNative: true, lockCrop: true, sizeChart: true });
  startItem(it); refresh();
  if (S.archId && window.LLArchive && window.LLArchive.has(S.archId)) archiveSoon();
}

section("flusso", () => {
  $("finishHome").addEventListener("click", finishArticle);
  $("finishStock").addEventListener("click", finishArticle);
  $("readyBtn").addEventListener("click", () => { if (S.items.length) showTab("ai"); });
  $("toDesc").addEventListener("click", () => showTab("desc"));
});

section("descrizione", () => {
  const ta = $("descTemplate"), st = $("descStatus");
  ta.value = store.get(DESC_KEY, "");
  const say = t => { st.textContent = t; st.classList.remove("flash"); void st.offsetWidth; st.classList.add("flash"); };
  let t = 0;
  const persist = () => { store.set(DESC_KEY, ta.value.trim()); $("descSaved").textContent = ta.value.trim() ? "salvato ✓" : ""; renderDescPreview(); };
  ta.addEventListener("input", () => { clearTimeout(t); t = setTimeout(persist, 400); });
  $("descChips").addEventListener("click", e => {
    const b = e.target.closest("[data-ph]"); if (!b) return;
    const a = ta.selectionStart ?? ta.value.length, z = ta.selectionEnd ?? a;
    ta.value = ta.value.slice(0, a) + b.dataset.ph + ta.value.slice(z);
    ta.focus(); ta.selectionStart = ta.selectionEnd = a + b.dataset.ph.length;
    persist();
  });
  $("descExample").addEventListener("click", e => {
    const b = e.currentTarget;
    if (ta.value.trim() && b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Sostituisco il tuo modello?"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Usa l'esempio"; }, 3000); return; }
    b.dataset.sure = ""; b.textContent = "Usa l'esempio";
    ta.value = DESC_EXAMPLE; persist(); say("Esempio inserito: modificalo come preferisci.");
  });
  $("descReset").addEventListener("click", e => {
    const b = e.currentTarget;
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tocca di nuovo per svuotare"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Svuota"; }, 3000); return; }
    b.dataset.sure = ""; b.textContent = "Svuota";
    ta.value = ""; persist(); say("Modello svuotato: userò lo stile standard.");
  });
  persist();
});

section("dettagli", () => {
const sizeHints = { Scarpe: "es. 42 EU", Abbigliamento: "es. M o 44 IT", Capispalla: "es. L o 50 IT" };
seg("cat", v => setCategory(v));
seg("tone", v => { S.tone = v; });
seg("fmt", v => { S.fmt = v; $("grid").classList.toggle("square", v === "11"); rerenderAll(); });
$("whiten").addEventListener("change", rerenderAll);
});

function setStatus(msg, err) { ["status", "status2"].forEach(id => { const s = $(id); if (s) { s.textContent = msg; s.classList.toggle("err", !!err); } }); }

function setCategory(v) {
  S.cat = v; segSet("cat", v);
  const hints = { Scarpe: "es. 42 EU", Abbigliamento: "es. M o 44 IT", Capispalla: "es. L o 50 IT" };
  $("size").placeholder = hints[v] || "";
  $("measuresField").hidden = v === "Scarpe"; sizeChartSoon(); refresh();
}
// ---------- dettagli: lettura e scrittura ----------
function getDetails() {
  const measures = {};
  for (const [k, id] of Object.entries(MEASURES)) { const v = $(id).value.trim(); if (v) measures[k] = v; }
  return { brand: $("brand").value.trim(), size: $("size").value.trim(), material: $("material").value.trim(),
    cond: $("cond").value, notes: $("notes").value.trim(), measures,
    _auto: ["brand", "size", "material"].filter(id => $(id).classList.contains("auto")) };
}
// i campi letti dall'etichetta si segnano «letti dall'etichetta» finché l'utente non li modifica
function setDetails(d, autoKeys) {
  d = d || {}; sizeChartSoon();
  for (const id of ["brand", "size", "material", "notes"]) if (d[id] != null) $(id).value = d[id];
  if (d.cond) $("cond").value = d.cond;
  if (d.measures) for (const [k, id] of Object.entries(MEASURES)) $(id).value = d.measures[k] || "";
  (autoKeys || []).forEach(id => markAuto(id, true));
}
function markAuto(id, on) {
  const el = $(id); if (!el) return;
  el.classList.toggle("auto", on);
  const lab = document.querySelector(`label[for="${id}"]`);
  let chip = lab && lab.querySelector(".autochip");
  if (on && lab && !chip) { chip = document.createElement("span"); chip.className = "autochip"; chip.textContent = "letto dall'etichetta"; lab.append(chip); }
  if (!on && chip) chip.remove();
}
section("campi", () => {
  ["brand", "size", "material"].forEach(id => $(id).addEventListener("input", () => markAuto(id, false)));
});
function measuresText() {
  const m = getDetails().measures;
  return Object.entries(m).map(([k, v]) => `${MEASURE_NAMES[k]} ${v} cm`).join(", ");
}

// ---------- worker pool ----------
const pool = [];
const pending = new Map();
let jobSeq = 0, rr = 0;
try {
  const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  for (let i = 0; i < n; i++) {
    const w = new Worker("worker.js");
    w.onmessage = e => { const cb = pending.get(e.data.job); if (cb) { pending.delete(e.data.job); cb(e.data); } };
    pool.push(w);
  }
} catch (_) { /* senza worker si lavora sul thread principale */ }

function enhanceAsync(img, whiten) {
  if (!pool.length) { enhancePixels(img.data, img.width, img.height, whiten); return Promise.resolve(img); }
  return new Promise(res => {
    const job = ++jobSeq;
    pending.set(job, d => res(new ImageData(new Uint8ClampedArray(d.buf), d.w, d.h)));
    pool[rr++ % pool.length].postMessage({ job, buf: img.data.buffer, w: img.width, h: img.height, whiten }, [img.data.buffer]);
  });
}

// coda: massimo 3 foto decodificate insieme, per non saturare la memoria
let active = 0; const queue = [];
function enqueue(fn) { return new Promise((res, rej) => { queue.push(() => fn().then(res, rej)); pump(); }); }
function pump() { while (active < 3 && queue.length) { active++; queue.shift()().finally(() => { active--; pump(); }); } }

// ---------- aggiunta foto ----------
const drop = $("drop"), fileInput = $("file");
section("foto", () => {
drop.addEventListener("click", () => fileInput.click());
["dragover", "dragenter"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, () => drop.classList.remove("over")));
drop.addEventListener("drop", e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
fileInput.addEventListener("change", () => { const f = [...(fileInput.files || [])]; fileInput.value = ""; addFiles(f); });
});

function newItem(file, props) {
  // rawFile = foto originale così come scelta/scattata: è quella che va a OpenAI
  return Object.assign({ id: nextId++, file, rawFile: file, rawRot: null, aiNative: false, rot: 0, tilt: 0, edits: new Set(), forceWhiten: false, box: null, boxRot: 0,
    src: null, origSrc: null, noEnhance: false, lockCrop: false, step: null, ver: 0, out: null, outPromise: null }, props || {});
}
function startItem(it) {
  S.items.push(it); makeTile(it);
  return enqueue(() => cleanIncoming(it).then(() => prepare(it)).then(() => { drawTile(it, rotated(it.src, it.rot)); return renderItem(it); })).catch(() => failTile(it));
}
// foto in entrata (galleria o fotocamera): JPEG dritto, senza GPS né EXIF, anche se era HEIC.
// Diventa l'ORIGINALE dell'articolo (rawFile): non viene mai sovrascritto, le altre sono versioni collegate.
async function cleanIncoming(it) {
  if (!it.incoming || !window.LLImg) return;
  it.incoming = false;
  // JPEG: pulizia senza ricomprimere (veloce, identica al pixel); HEIC e altri formati: conversione
  const j = await window.LLImg.cleanJpeg(it.file).catch(() => null) || await window.LLImg.toJpeg(it.file, 4096, 0.95);
  const name = String(it.file.name || "foto").replace(/\.[^.]*$/, "") + ".jpg";
  it.file = it.rawFile = new File([j], name, { type: "image/jpeg" });
}
function addFiles(list) {
  // Su Android il selettore spesso restituisce file senza tipo, o con tipo generico
  // "application/octet-stream", e senza estensione: li accettiamo e lasciamo decidere
  // alla decodifica. Scartiamo solo ciò che è sicuramente altro (video, testo, PDF…).
  const files = [...list].filter(f => !f.type || f.type.startsWith("image/") || f.type === "application/octet-stream" ||
    /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || ""));
  if (!files.length) { setStatus("Nessuna foto ricevuta. Riprova scegliendo dalla Galleria.", true); return; }
  let skipped = 0;
  $("status").classList.remove("err");
  for (const f of files) {
    if (S.items.length >= MAX) { skipped++; continue; }
    const nit = newItem(f, { incoming: true }); startItem(nit);
  }
  refresh(); sizeChartSoon();   // la scheda misure torna in fondo
  if (skipped) setStatus(`Massimo ${MAX} foto: ${skipped} non aggiunte.`, true);
}

async function loadBitmap(file) {
  // Decodifica già ridotta: molto più veloce delle foto da 12+ megapixel.
  try { return await createImageBitmap(file, { imageOrientation: "from-image", resizeWidth: WORK_SIDE, resizeQuality: "medium" }); } catch (_) {}
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (_) {}
  return await new Promise((res, rej) => {
    const im = new Image(); const u = URL.createObjectURL(file);
    im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("decode")); }; im.src = u;
  });
}
async function prepare(it) {
  if (it.origFile && !it.origSrc) it.origSrc = await fileCanvas(it.origFile);
  it.src = await fileCanvas(it.file, it.aiNative);
}
// full = true per i risultati AI: nessuna riduzione (fino a 4096 px)
async function fileCanvas(file, full) {
  const bmp = full ? await createImageBitmap(file, { imageOrientation: "from-image" }) : await loadBitmap(file);
  const k = Math.min(1, (full ? 4096 : WORK_SIDE * 4 / 3) / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return c;
}
// la foto "originale" (prima dell'AI) per occhio, visualizzatore e «Tieni l'originale»
const origOf = it => it.origSrc || it.src;

// ---------- ritaglio e correzione ----------
function rotated(src, rot) {
  const r = ((rot % 360) + 360) % 360;
  if (!r) return src;
  const c = document.createElement("canvas");
  c.width = r % 180 ? src.height : src.width; c.height = r % 180 ? src.width : src.height;
  const x = c.getContext("2d");
  x.translate(c.width / 2, c.height / 2); x.rotate(r * Math.PI / 180);
  x.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}
// rotazione fine (Raddrizza): ingrandisce quel tanto che basta per non lasciare angoli vuoti
function coverScale(deg, w, h) {
  const a = Math.abs(deg || 0) * Math.PI / 180;
  if (!a) return 1;
  const c = Math.cos(a), sn = Math.sin(a);
  return Math.max((w * c + h * sn) / w, (w * sn + h * c) / h);
}
function oriented(it) {
  const base = rotated(it.src, it.rot);
  if (!it.tilt) return base;
  const w = base.width, h = base.height, k = coverScale(it.tilt, w, h);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
  x.translate(w / 2, h / 2); x.rotate(it.tilt * Math.PI / 180); x.scale(k, k); x.drawImage(base, -w / 2, -h / 2);
  return c;
}
function rotateBox(b, deg) {
  let r = ((deg % 360) + 360) % 360, box = b;
  while (r > 0) { const [x0, y0, x1, y1] = box; box = [1 - y1, x0, 1 - y0, x1]; r -= 90; }
  return box;
}
function validBox(b) {
  return Array.isArray(b) && b.length === 4 && b.every(v => typeof v === "number" && isFinite(v)) &&
    b[2] - b[0] > 0.15 && b[3] - b[1] > 0.15;
}
function borderColor(c) {
  const s = document.createElement("canvas"); s.width = 48; s.height = 48;
  const x = s.getContext("2d"); x.drawImage(c, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data, R = [], G = [], B = [];
  for (let i = 0; i < 48; i++) for (const [px, py] of [[i, 0], [i, 47], [0, i], [47, i]]) {
    const k = (py * 48 + px) * 4; R.push(d[k]); G.push(d[k + 1]); B.push(d[k + 2]);
  }
  const med = a => a.sort((p, q) => p - q)[a.length >> 1];
  return [med(R), med(G), med(B)];
}

// risultato AI: alla sua risoluzione reale, senza filtri; per il formato 3:4 si aggiunge solo
// un margine prolungando i bordi (mai ridimensionare verso il basso)
function nativeCanvas(Src) {
  const W = Src.width, H = Src.height, A = S.fmt === "34" ? 3 / 4 : 1;
  let OW = W, OH = H;
  if (W / H > A) OH = Math.round(W / A); else OW = Math.round(H * A);
  const out = document.createElement("canvas"); out.width = OW; out.height = OH;
  const x = out.getContext("2d"), dx = Math.floor((OW - W) / 2), dy = Math.floor((OH - H) / 2);
  x.imageSmoothingEnabled = false;
  if (dx > 0) { x.drawImage(Src, 0, 0, 1, H, 0, dy, dx, H); x.drawImage(Src, W - 1, 0, 1, H, dx + W, dy, OW - dx - W, H); }
  if (dy > 0) { x.drawImage(Src, 0, 0, W, 1, dx, 0, W, dy); x.drawImage(Src, 0, H - 1, W, 1, dx, dy + H, W, OH - dy - H); }
  x.drawImage(Src, dx, dy);
  return out;
}
async function renderItem(it) {
  if (!it.src) return;
  const v = ++it.ver;
  setWorking(it, true);
  if (it.aiNative) {
    const out = nativeCanvas(it.src);
    await new Promise(r => setTimeout(r, 0));
    if (v !== it.ver || !S.items.includes(it)) return;
    setProcessed(it, out); setWorking(it, false);
    it.el.classList.remove("done"); void it.el.offsetWidth; it.el.classList.add("done");
    it.out = null;
    // qualità JPEG massima: il risultato AI resta com'è (nessuna perdita visibile)
    it.outPromise = new Promise(r => out.toBlob(r, "image/jpeg", 1)).then(b => {
      if (v === it.ver) { it.out = b; refresh(); if (viewer) viewer.refreshItem(it); }
      return b;
    });
    refresh();
    return;
  }
  const Src = oriented(it), W = Src.width, H = Src.height;
  const OW = 1200, OH = S.fmt === "34" ? 1600 : 1200, A = OW / OH;
  let rx, ry, rw, rh;
  const box = validBox(it.box) ? rotateBox(it.box.map(n => Math.min(1, Math.max(0, n))), it.rot - it.boxRot) : null;
  if (box) {
    let bx0 = box[0] * W, by0 = box[1] * H, bx1 = box[2] * W, by1 = box[3] * H;
    const pad = 0.09 * Math.max(bx1 - bx0, by1 - by0);
    bx0 -= pad; by0 -= pad; bx1 += pad; by1 += pad;
    let bw = bx1 - bx0, bh = by1 - by0;
    if (bw / bh > A) bh = bw / A; else bw = bh * A;
    rw = bw; rh = bh; rx = (bx0 + bx1) / 2 - rw / 2; ry = (by0 + by1) / 2 - rh / 2;
  } else {
    if (W / H > A) { rh = H; rw = H * A; } else { rw = W; rh = W / A; }
    rx = (W - rw) / 2; ry = (H - rh) / 2;
  }
  rx = rw <= W ? Math.min(Math.max(rx, 0), W - rw) : (W - rw) / 2;
  ry = rh <= H ? Math.min(Math.max(ry, 0), H - rh) : (H - rh) / 2;

  const out = document.createElement("canvas"); out.width = OW; out.height = OH;
  const x = out.getContext("2d");
  const bg = borderColor(Src);
  x.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`; x.fillRect(0, 0, OW, OH);
  const sx0 = Math.max(0, rx), sy0 = Math.max(0, ry), sx1 = Math.min(W, rx + rw), sy1 = Math.min(H, ry + rh), k = OW / rw;
  x.imageSmoothingQuality = "high";
  x.drawImage(Src, sx0, sy0, sx1 - sx0, sy1 - sy0, (sx0 - rx) * k, (sy0 - ry) * k, (sx1 - sx0) * k, (sy1 - sy0) * k);
  if (!it.orig) drawTile(it, out); // il nuovo taglio si vede subito

  // le foto già rifatte dall'AI non passano dalla correzione locale
  const img = it.noEnhance ? x.getImageData(0, 0, OW, OH) : await enhanceAsync(x.getImageData(0, 0, OW, OH), $("whiten").checked || it.forceWhiten);
  if (v !== it.ver || !S.items.includes(it)) return;
  x.putImageData(img, 0, 0);
  setProcessed(it, out);
  setWorking(it, false);
  it.el.classList.remove("done"); void it.el.offsetWidth; it.el.classList.add("done");
  // il JPG finale si prepara in sottofondo, serve solo per salvare o condividere
  it.out = null;
  it.outPromise = new Promise(r => out.toBlob(r, "image/jpeg", 0.92)).then(b => {
    if (v === it.ver) { it.out = b; refresh(); if (viewer) viewer.refreshItem(it); }
    return b;
  });
  refresh();
}

let rerenderTimer = 0;
function rerenderAll() {
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => S.items.forEach(it => { if (it.src) enqueue(() => renderItem(it)); }), 80);
}

// ---------- griglia ----------
const TILE_W = 240;
function tileH() { return S.fmt === "34" ? 320 : 240; }
function drawTile(it, source) {
  const c = it.cv, h = tileH();
  if (c.width !== TILE_W || c.height !== h) { c.width = TILE_W; c.height = h; }
  const x = c.getContext("2d"), s = Math.max(TILE_W / source.width, h / source.height);
  const w = source.width * s, hh = source.height * s;
  x.imageSmoothingQuality = "medium";
  x.drawImage(source, (TILE_W - w) / 2, (h - hh) / 2, w, hh);
  it.el.classList.add("has-img");
}
// it.proc = anteprima sistemata; la casella mostra quella o, col pulsante occhio, l'originale
function setProcessed(it, out) {
  const p = it.proc || (it.proc = document.createElement("canvas"));
  const h = tileH(); p.width = TILE_W; p.height = h;
  const x = p.getContext("2d"), k = Math.max(TILE_W / out.width, h / out.height);
  x.imageSmoothingQuality = "medium";
  x.drawImage(out, (TILE_W - out.width * k) / 2, (h - out.height * k) / 2, out.width * k, out.height * k);
  paintTile(it);
}
function paintTile(it) {
  if (it.orig && it.src) drawTile(it, rotated(origOf(it), it.rot));
  else if (it.proc) drawTile(it, it.proc);
  it.el.classList.toggle("orig", !!it.orig);
  if (it.eye) { it.eye.setAttribute("aria-pressed", String(!!it.orig)); it.eye.setAttribute("aria-label", it.orig ? "Mostra la foto sistemata" : "Mostra l'originale"); }
  if (!it.el.classList.contains("failed")) it.badge.textContent = it.orig ? "Originale" : label(it);
  paintEdits(it);
}
const EDIT_NAMES = { auto: "Auto", crop: "Ritaglio", straighten: "Dritta", ai: "AI" };
function editLabel(it) {
  if (!it.edits || !it.edits.size) return "";
  const names = [...it.edits].map(e => EDIT_NAMES[e] || e);
  return names.length === 1 ? names[0] : `${names.length} modifiche`;
}
function paintEdits(it) {
  if (!it.ebadge) return;
  const l = editLabel(it);
  it.ebadge.hidden = !l; it.ebadge.textContent = l ? "✦ " + l : "";
  it.ebadge.title = l ? "Modifiche AI: " + [...it.edits].map(e => EDIT_NAMES[e] || e).join(", ") : "";
}
const EYE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function makeTile(it) {
  const t = document.createElement("div"); t.className = "tile working"; t.dataset.id = it.id;
  t.style.animationDelay = Math.min(S.items.length - 1, 10) * 30 + "ms";
  t.addEventListener("animationend", e => { if (e.animationName === "pop") t.classList.add("in"); });
  const cv = document.createElement("canvas"); cv.width = TILE_W; cv.height = tileH();
  const badge = document.createElement("span"); badge.className = "badge";
  const x = document.createElement("button"); x.type = "button"; x.className = "ico x"; x.textContent = "×"; x.setAttribute("aria-label", "Rimuovi foto");
  const r = document.createElement("button"); r.type = "button"; r.className = "ico rot"; r.textContent = "↻"; r.setAttribute("aria-label", "Ruota foto");
  const eye = document.createElement("button"); eye.type = "button"; eye.className = "ico eye"; eye.innerHTML = EYE_SVG;
  eye.setAttribute("aria-pressed", "false"); eye.setAttribute("aria-label", "Mostra l'originale");
  x.onclick = e => { e.stopPropagation(); removeItem(it); };
  r.onclick = e => {
    e.stopPropagation(); it.rot = (it.rot + 90) % 360;
    r.classList.remove("spin"); void r.offsetWidth; r.classList.add("spin");
    if (it.orig && it.src) drawTile(it, rotated(origOf(it), it.rot));
    rotateItem(it);
  };
  // occhio: tocca per vedere l'originale, ritocca per tornare alla foto sistemata
  eye.onclick = e => { e.stopPropagation(); if (!it.src) return; it.orig = !it.orig; paintTile(it); };
  const ebadge = document.createElement("span"); ebadge.className = "ebadge"; ebadge.hidden = true;
  const ring = document.createElement("i"); ring.className = "ring"; ring.setAttribute("aria-hidden", "true");
  t.append(cv, ring, badge, ebadge, x, eye, r);
  it.el = t; it.cv = cv; it.badge = badge; it.eye = eye; it.ebadge = ebadge;
  setupDrag(it);
  $("grid").append(t);
}

// ---------- gesti sulla griglia (Pointer Events) ----------
// • tocco breve → foto a schermo intero
// • pressione lunga senza muovere il dito → piccola vibrazione, poi al rilascio schermo intero
// • pressione lunga + trascinamento → riordino
// Se il dito si muove prima della pressione lunga è un normale scorrimento della pagina.
const LONG_PRESS = 300, SLOP = 10;
let drag = null;
function setupDrag(it) {
  const t = it.el;
  let press = null;
  const clear = () => { if (press) { clearTimeout(press.timer); press = null; } t.classList.remove("armed"); };
  t.addEventListener("pointerdown", e => {
    if (drag || press || (e.pointerType === "mouse" && e.button !== 0) || e.target.closest("button")) return;
    if (!S.items.includes(it)) return;
    const p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, armed: false };
    p.timer = setTimeout(() => {
      if (press !== p) return;
      p.armed = true; t.classList.add("armed"); haptic();
    }, LONG_PRESS);
    press = p;
  });
  t.addEventListener("pointermove", e => {
    if (!press || e.pointerId !== press.id) return;
    press.x = e.clientX; press.y = e.clientY;
    if (Math.hypot(press.x - press.x0, press.y - press.y0) <= SLOP) return;
    if (press.armed && S.items.length > 1) { const p = press; clear(); startDrag(it, p); }
    else if (!press.armed) clear();
  });
  t.addEventListener("pointerup", e => {
    if (!press || e.pointerId !== press.id) return;
    clear();
    openViewer(it);
  });
  t.addEventListener("pointercancel", e => { if (press && e.pointerId === press.id) clear(); });
  // dopo la pressione lunga (e mentre si trascina) la pagina non deve scorrere col dito (Android)
  t.addEventListener("touchmove", e => {
    if (((drag && drag.it === it) || (press && press.armed)) && e.cancelable) e.preventDefault();
  }, { passive: false });
  t.addEventListener("contextmenu", e => e.preventDefault());
}
function pageSlot(el) { const r = el.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height }; }
function startDrag(it, p) {
  if (!S.items.includes(it)) return;
  const slots = S.items.map(i => pageSlot(i.el));
  const from = S.items.indexOf(it);
  drag = { it, from, to: from, slots, id: p.id, sx: p.x + window.scrollX, sy: p.y + window.scrollY, px: p.x, py: p.y, raf: 0 };
  try { it.el.setPointerCapture(p.id); } catch (_) {}
  it.el.classList.add("dragging"); $("grid").classList.add("sorting");
  document.addEventListener("pointermove", onDragMove, true);
  document.addEventListener("pointerup", onDragEnd, true);
  document.addEventListener("pointercancel", onDragEnd, true);
  drag.raf = requestAnimationFrame(dragFrame);
  updateDrag();
}
function onDragMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  drag.px = e.clientX; drag.py = e.clientY;
  if (e.cancelable) e.preventDefault();
  updateDrag();
}
function updateDrag() {
  const d = drag, X = d.px + window.scrollX, Y = d.py + window.scrollY;
  d.it.el.style.transform = `translate(${X - d.sx}px, ${Y - d.sy}px) scale(1.07)`;
  let best = d.to, bd = Infinity;
  d.slots.forEach((sl, i) => {
    const dx = X - (sl.x + sl.w / 2), dy = Y - (sl.y + sl.h / 2), dd = dx * dx + dy * dy;
    if (dd < bd) { bd = dd; best = i; }
  });
  if (best !== d.to) { d.to = best; layoutOthers(); }
}
// le altre foto scorrono per fare spazio
function layoutOthers() {
  const d = drag, order = S.items.filter(i => i !== d.it);
  order.splice(d.to, 0, d.it);
  order.forEach((i, k) => {
    if (i === d.it) return;
    const cur = d.slots[S.items.indexOf(i)], dst = d.slots[k];
    i.el.style.transform = cur === dst ? "" : `translate(${dst.x - cur.x}px, ${dst.y - cur.y}px)`;
  });
}
// scorrimento automatico della pagina vicino ai bordi
function dragFrame() {
  if (!drag) return;
  const bar = document.querySelector(".tabbar"), barH = bar ? bar.offsetHeight : 0;
  const edge = 80, top = edge, bottom = window.innerHeight - barH - edge;
  let v = 0;
  if (drag.py < top) v = -Math.ceil((top - drag.py) / 5);
  else if (drag.py > bottom) v = Math.ceil((drag.py - bottom) / 5);
  if (v) { const y0 = window.scrollY; window.scrollBy(0, Math.max(-24, Math.min(24, v))); if (window.scrollY !== y0) updateDrag(); }
  drag.raf = requestAnimationFrame(dragFrame);
}
function onDragEnd(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  cancelAnimationFrame(d.raf);
  document.removeEventListener("pointermove", onDragMove, true);
  document.removeEventListener("pointerup", onDragEnd, true);
  document.removeEventListener("pointercancel", onDragEnd, true);
  try { d.it.el.releasePointerCapture(d.id); } catch (_) {}
  const el = d.it.el, X = d.px + window.scrollX, Y = d.py + window.scrollY;
  const curX = d.slots[d.from].x + (X - d.sx), curY = d.slots[d.from].y + (Y - d.sy);
  S.items.splice(d.from, 1); S.items.splice(d.to, 0, d.it);
  const grid = $("grid");
  S.items.forEach(i => { i.el.style.transition = "none"; i.el.style.transform = ""; grid.append(i.el); });
  // la foto parte da dove l'hai lasciata e scivola nella sua nuova casella
  const dst = d.slots[d.to];
  el.style.transform = `translate(${curX - dst.x}px, ${curY - dst.y}px) scale(1.07)`;
  void el.offsetWidth;
  S.items.forEach(i => { i.el.style.transition = ""; });
  el.classList.remove("dragging"); el.classList.add("dropping");
  el.style.transform = "";
  grid.classList.remove("sorting");
  setTimeout(() => el.classList.remove("dropping"), 260);
  refresh();
  if (d.to !== d.from) {
    const r = measureRoleOf(d.it);
    setStatus(r ? `Foto ${d.to + 1}: conta come misura «${MEASURE_NAMES[r]}».` : d.it === coverItem() ? "Nuova copertina impostata." : `Foto spostata in posizione ${d.to + 1}.`);
  }
}

function label(it) {
  if (it.sizeChart) return "Misure";
  const r = measureRoleOf(it); if (r) return (SLOT_ROLES.indexOf(r) + 1) + " · " + SLOT_SHORT[r];
  return coverItem() === it ? "Copertina" : String(S.items.indexOf(it) + 1);
}
function setWorking(it, on) {
  if (!it.el) return;
  it.el.classList.toggle("working", on);
  if (viewer) viewer.refreshItem(it);
  if (studio) studio.sync();
}
function rotateItem(it) { it.rot = (it.rot + 90) % 360; enqueue(() => renderItem(it)); }
function failTile(it) {
  setWorking(it, false); it.el.classList.add("failed");
  setStatus("Una foto non si apre (formato non supportato). Toccala con × e prova con un'altra.", true);
  it.badge.textContent = "Errore";
}
function removeItem(it) {
  it.ver++; S.items = S.items.filter(x => x !== it);
  it.el.classList.add("leaving");
  setTimeout(() => it.el.remove(), 180);
  refresh();
}
function refresh() {
  if (typeof draftSoon === "function") draftSoon();
  S.items.forEach(it => { it.el.classList.toggle("mslot", !!measureRoleOf(it)); if (!it.el.classList.contains("failed")) it.badge.textContent = it.orig ? "Originale" : label(it); });
  if (typeof msyncSoon === "function") msyncSoon();
  const n = S.items.length, ready = S.items.filter(i => i.proc && !i.el.classList.contains("working")).length;
  const c = $("count"); const txt = `${n} / ${MAX}`;
  if (c.textContent !== txt) { c.textContent = txt; c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
  $("photoTools").hidden = !ready;
  $("go").disabled = !n || S.writing; $("readyBtn").disabled = !n; updateFinish(); updateFitInfo();
  $("saveStock").disabled = !n || ready < n;
  if (studio) studio.sync();
  updateDescNow();
  if (!S.writing && !$("status").classList.contains("err")) {
    setStatus(!n ? "Aggiungi almeno una foto per iniziare." : ready < n ? `Sistemo le foto… ${ready} di ${n}` : `${n} ${n === 1 ? "foto pronta" : "foto pronte"}. ${mode() === "photos" ? "Salvale in Magazzino o condividile." : "Tocca «Pronto» per passare alle foto."}`);
  }
}

// ---------- salvataggio e condivisione ----------
// I file seguono sempre l'ordine della griglia: 01-copertina.jpg, 02.jpg, 03.jpg…
const blobToB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(b); });
const fname = i => i === 0 ? "01-copertina.jpg" : `${String(i + 1).padStart(2, "0")}.jpg`;
const isCancel = e => /cancel|annull|abort/i.test(String(e && (e.message || e)));
const pad2 = n => String(n).padStart(2, "0");

function folderName() {
  const clean = t => String(t || "").replace(/[\\/:*?"<>|\u0000-\u001f#%]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 50).trim();
  const fromTitle = clean(S.text && S.text.titolo);
  if (fromTitle) return fromTitle;
  const d = new Date();
  return `Annuncio ${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}.${pad2(d.getMinutes())}`;
}
function photosReady() {
  const ok = S.items.filter(i => !i.el.classList.contains("failed"));
  if (!ok.length) { setStatus("Nessuna foto da salvare.", true); return false; }
  if (ok.some(i => i.el.classList.contains("working") || !i.outPromise)) { setStatus("Aspetta un attimo: sto ancora sistemando le foto.", true); return false; }
  return true;
}
// foto finali + originale collegato per quelle sistemate a mano o fatte con l'AI (non la scheda misure)
async function orderedVersions() {
  const ok = S.items.filter(i => !i.el.classList.contains("failed"));
  const finals = await Promise.all(ok.map(i => i.outPromise));
  const origs = ok.map(i => (!i.sizeChart && i.rawFile && (i.aiNative || (i.edits && i.edits.size))) ? i.rawFile : null);
  const keep = finals.map((b, k) => !!b);
  // impronte delle foto (per le misure): «Riapri» ritrova le letture già fatte anche se l'originale non è salvato
  const fps = ok.map(i => (!i.sizeChart && i.fp) || null);
  return { finals: finals.filter((b, k) => keep[k]), origs: origs.filter((b, k) => keep[k]), fps: fps.filter((b, k) => keep[k]) };
}
async function orderedBlobs() {
  const ok = listingItems(S.items.filter(i => !i.el.classList.contains("failed")));
  return (await Promise.all(ok.map(i => i.outPromise))).filter(Boolean);
}
async function writeAll(blobs, directory, folder) {
  const uris = [];
  for (let i = 0; i < blobs.length; i++) {
    const r = await Filesystem.writeFile({ path: `${folder}/${fname(i)}`, data: await blobToB64(blobs[i]), directory, recursive: true });
    uris.push(r.uri);
  }
  return uris;
}
function busy(id, on) { const b = $(id); if (b) b.disabled = on; }

on("shareAll", async () => {
  if (!photosReady()) return;
  const blobs = await orderedBlobs();
  if (!native || !Filesystem || !Share) return browserDownload(blobs);
  busy("shareAll", true);
  try {
    setStatus("Preparo le foto…");
    try { await Filesystem.rmdir({ path: "condividi", directory: "CACHE", recursive: true }); } catch (_) {}
    const files = await writeAll(blobs, "CACHE", "condividi");
    await Share.share({ title: "Foto annuncio", files });
    setStatus("Foto condivise nell'ordine della griglia.");
  } catch (e) {
    if (!isCancel(e)) setStatus("Condivisione non riuscita. Prova «Salva nel telefono».", true); else refresh();
  } finally { busy("shareAll", false); }
});

on("saveAll", async () => {
  if (!photosReady()) return;
  const blobs = await orderedBlobs(), folder = folderName();
  if (!native || (!Gallery && !Filesystem)) return browserDownload(blobs);
  busy("saveAll", true);
  try {
    if (Gallery) {
      // date crescenti: anche la Galleria mostra le foto nell'ordine della griglia
      const base = Date.now() - blobs.length * 1000;
      for (let i = 0; i < blobs.length; i++) {
        setStatus(`Salvo nella Galleria… ${i + 1} di ${blobs.length}`);
        await Gallery.saveImage({ data: await blobToB64(blobs[i]), root: APP_NAME, folder, fileName: fname(i), time: base + i * 1000 });
      }
      setStatus(`Salvate ${blobs.length} foto nella Galleria › ${APP_NAME} › ${folder}`);
    } else {
      await writeAll(blobs, "DOCUMENTS", `${APP_NAME}/${folder}`);
      setStatus(`Foto salvate in Documenti › ${APP_NAME} › ${folder}`);
    }
  } catch (e) {
    setStatus("Salvataggio non riuscito" + (e && e.message ? ` (${e.message})` : "") + ". Prova «Scarica ZIP» o «Condividi tutte».", true);
  } finally { busy("saveAll", false); }
});

let jszipLoading = null;
function loadJSZip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  return jszipLoading || (jszipLoading = new Promise((res, rej) => {
    const sc = document.createElement("script"); sc.src = "vendor/jszip.min.js";
    sc.onload = () => window.JSZip ? res(window.JSZip) : rej(new Error("JSZip non disponibile"));
    sc.onerror = () => { jszipLoading = null; rej(new Error("JSZip non caricato")); };
    document.head.append(sc);
  }));
}
on("zipAll", async () => {
  if (!photosReady()) return;
  busy("zipAll", true);
  try {
    setStatus("Preparo lo ZIP…");
    const [JSZip, blobs] = await Promise.all([loadJSZip(), orderedBlobs()]);
    const folder = folderName(), zip = new JSZip(), dir = zip.folder(folder), base = Date.now() - blobs.length * 1000;
    blobs.forEach((b, i) => dir.file(fname(i), b, { binary: true, date: new Date(base + i * 1000) }));
    const zipName = folder.replace(/\s+/g, "-") + ".zip";
    if (native && Filesystem && Share) {
      const data = await zip.generateAsync({ type: "base64", compression: "STORE" });
      try { await Filesystem.rmdir({ path: "zip", directory: "CACHE", recursive: true }); } catch (_) {}
      const r = await Filesystem.writeFile({ path: `zip/${zipName}`, data, directory: "CACHE", recursive: true });
      await Share.share({ title: zipName, files: [r.uri] });
      setStatus(`ZIP pronto: ${zipName}`);
    } else {
      downloadBlob(await zip.generateAsync({ type: "blob", compression: "STORE" }), zipName);
      setStatus(`ZIP scaricato: ${zipName}`);
    }
  } catch (e) {
    if (isCancel(e)) refresh(); else setStatus("ZIP non riuscito" + (e && e.message ? ` (${e.message})` : "") + ".", true);
  } finally { busy("zipAll", false); }
});

function downloadBlob(b, name) {
  const u = URL.createObjectURL(b);
  const a = document.createElement("a"); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}
function browserDownload(blobs) { blobs.forEach((b, i) => downloadBlob(b, fname(i))); }

// ---------- testo con Claude ----------
function buildPrompt(n) {
  const TPL = store.get("ll_desc_template", "").trim();
  const brand = $("brand").value.trim(), size = $("size").value.trim(), notes = $("notes").value.trim();
  const material = $("material").value.trim(), mis = S.cat !== "Scarpe" ? measuresText() : "";
  return `Sei un venditore esperto su Vinted Italia. Ti mostro ${n} foto dello STESSO articolo usato da vendere.
Categoria: ${S.cat}
Marca indicata dal venditore: ${brand || "non indicata"}
Taglia: ${size || "non indicata"}
Materiale: ${material || "non indicato"}
Misure: ${mis || "non indicate"}${fitText() ? "\nVestibilità calcolata dalle misure (indicativa): " + fitText() : ""}${S.fitPhoto ? "\nTra le foto c'è una foto vestibilità generata con AI su una modella ideale di " + S.fitPhoto + " cm." : ""}
Condizioni: ${$("cond").value}
Note del venditore: ${notes || "nessuna"}
Tono: ${S.tone === "amichevole" ? "amichevole e caldo, come una persona reale, senza esagerare" : "essenziale e ordinato, frasi brevi"}

Regole:
- Scrivi in italiano. Non inventare marca, materiale o misure: usali solo se indicati dal venditore o chiaramente leggibili in foto (logo, etichetta). Se un dettaglio non è certo, non scriverlo.
- titolo: massimo 60 caratteri, con tipo di capo, colore, marca (se nota) e taglia (se nota). Niente emoji, niente maiuscolo.
${TPL ? "- descrizione: usa ESATTAMENTE il MODELLO DEL VENDITORE riportato più sotto. Copia il modello riga per riga, con le stesse righe, lo stesso ordine, le stesse parole fisse, le stesse emoji e gli stessi a-capo, e completa solo le parti da riempire (segnaposto tra graffe e voci come Colore, Composizione, Misure) con i dati dell'articolo o con quello che vedi in foto. Se un dato non è noto, togli quella riga. NON aggiungere introduzioni, frasi tue o righe vuote in più. Il tono richiesto qui sopra vale solo per titolo e controlli." : "descrizione: 4-8 righe. Prima cosa è, colore, stile e dettagli visibili; poi una riga \"Taglia: ...\" e una riga \"Condizioni: ...\" se note; includi i difetti indicati nelle note; chiudi con una frase cortese su spedizione o domande. Niente segnaposto tra parentesi."}
${fitText() ? "- vestibilità: chiudi la descrizione con UNA riga «Vestibilità indicativa: …» riassunta dalla vestibilità calcolata (taglia, dove arriva su 160/170/180 cm, linea), anche se usi il modello del venditore" + (S.fitPhoto ? ", e aggiungi «(foto vestibilità generata con AI su modella ideale)»" : "") + ".\n" : ""}- hashtag: da 4 a 6, minuscoli, senza spazi, pertinenti.
- controlli: cose da verificare prima di pubblicare (possibili macchie o segni visti in foto, marca non leggibile). Lista vuota se nulla.
- box: per OGNI foto, nell'ordine, il riquadro che contiene l'intero articolo (per le scarpe tutto il paio visibile) come [x0,y0,x1,y1] con valori da 0 a 1 (0,0 in alto a sinistra). Se l'articolo riempie già la foto usa [0,0,1,1].

${store.get("ll_desc_template", "").trim() ? "\nMODELLO DI DESCRIZIONE DEL VENDITORE (da copiare riga per riga nel campo descrizione; sostituisci {marca}, {taglia}, {materiale}, {condizioni}, {misure} con i dati reali; togli le righe di cui non hai il dato, senza inventare):\n" + store.get("ll_desc_template", "").trim() + "\n" : ""}${S.directorAnalysis ? "\nAnalisi del capo fatta dal regista (usala per la descrizione, senza inventare): " + JSON.stringify(S.directorAnalysis) + "\n" : ""}`;
}

function aiImage(it) {
  const Src = rotated(it.src, it.rot);
  const k = Math.min(1, 1500 / Math.max(Src.width, Src.height));      // a Claude: circa 1500 px
  const c = document.createElement("canvas"); c.width = Math.round(Src.width * k); c.height = Math.round(Src.height * k);
  c.getContext("2d").drawImage(Src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

// Tutte le chiamate a Claude passano da claude-call.js: tool use con schema rigoroso (niente JSON.parse
// di testo libero), ripetizione automatica se manca un campo o la risposta è troncata, parser tollerante.
const T = window.LLClaude ? window.LLClaude.S : null;
const BOX = () => T.arr(T.arr(T.num(""), "[x0,y0,x1,y1] da 0 a 1, 0,0 in alto a sinistra"), "per OGNI foto, nell'ordine, il riquadro che contiene l'intero articolo; [0,0,1,1] se lo riempie già");
const LISTING_TOOL = () => ({
  name: "consegna_annuncio", description: "Consegna l'annuncio Vinted: titolo, descrizione, hashtag, controlli e riquadri.",
  input_schema: T.obj({
    titolo: T.str("massimo 60 caratteri"), descrizione: T.str(store.get("ll_desc_template", "").trim() ? "il modello del venditore, copiato riga per riga e completato" : "4-8 righe"), hashtag: T.arr(T.str(""), "da 4 a 6, minuscoli, con #"),
    controlli: T.arr(T.str(""), "cose da verificare prima di pubblicare; vuota se nulla"), box: BOX()
  })
});
const BOXES_TOOL = () => ({ name: "consegna_riquadri", description: "Consegna i riquadri dell'articolo in ogni foto.", input_schema: T.obj({ box: BOX() }) });
async function askClaude(items) {
  return callClaude(items, buildPrompt(items.length), 4000, LISTING_TOOL(), x => window.LLClaude.need(x, ["titolo", "descrizione"]));
}
async function askBoxes(items) {
  const prompt = `Ti mostro ${items.length} foto dello stesso articolo da vendere su Vinted (categoria: ${S.cat}).
Per OGNI foto, nell'ordine, indica il riquadro che contiene l'intero articolo (per le scarpe tutto il paio visibile).`;
  const r = await callClaude(items, prompt, 2000, BOXES_TOOL(), x => Array.isArray(x.box) && x.box.length ? "" : 'il campo "box" è vuoto');
  return r.box;
}
async function callClaude(items, prompt, maxTokens, tool, validate) { return callClaudeB64(items.map(aiImage), prompt, maxTokens, tool, validate); }
async function callClaudeB64(images, prompt, maxTokens, tool, validate, modelOverride, extra) {
  const r = await window.LLClaude.callTool(Object.assign({ key: apiKey, model: modelOverride || model, images, prompt, tool, maxTokens: Math.max(maxTokens || 0, 2000), validate }, extra || {}));
  return r.input;
}

function errMsg(e, offline) {
  if (e.code === "credit") return e.message;
  if (e.status === 401 || e.status === 403) return "Chiave API non valida: controllala in Impostazioni.";
  if (e.status === 429) return "Troppe richieste ravvicinate: riprova tra un minuto.";
  if (e.status === 400) return e.message;   // frase di friendly(); il messaggio vero è nei «Dettagli»
  if (e.status === 529 || e.status >= 500) return "Il servizio è occupato: riprova tra poco.";
  if (e.code === "badresponse") return "Claude non ha risposto correttamente: tocca di nuovo il pulsante per riprovare.";
  if (e.code === "refusal" || e.code === "nokey") return e.message;
  return offline || "Nessuna connessione. Ho preparato una bozza semplice.";
}

function fallbackText() {
  const brand = $("brand").value.trim(), size = $("size").value.trim(), notes = $("notes").value.trim();
  const material = $("material").value.trim(), mis = S.cat !== "Scarpe" ? measuresText() : "";
  const tipo = { Scarpe: "Scarpe", Abbigliamento: "Capo", Capispalla: "Giacca" }[S.cat];
  const cond = $("cond").value;
  const tpl = store.get(DESC_KEY, "").trim();
  return {
    titolo: [tipo, brand, size && ("taglia " + size)].filter(Boolean).join(" "),
    descrizione: tpl ? [fillTemplate(tpl, currentFill()), ...(notes ? ["", notes] : [])].join("\n") : [
      `${tipo}${brand ? " " + brand : ""} in ${cond.toLowerCase()}.`,
      ...(notes ? [notes] : []),
      ...(size ? [`Taglia: ${size}`] : []),
      ...(material ? [`Materiale: ${material}`] : []),
      ...(mis ? [`Misure: ${mis}`] : []),
      `Condizioni: ${cond.toLowerCase()}`,
      "",
      "Spedisco con cura. Per qualsiasi domanda scrivimi pure!"
    ].join("\n"),
    hashtag: ["#" + S.cat.toLowerCase(), brand && "#" + brand.toLowerCase().replace(/\s+/g, "")].filter(Boolean),
    controlli: []
  };
}

on("go", async () => {
  if (S.writing || !S.items.length) return;
  if (measuresReading()) { setStatus("Sto ancora leggendo le misure dalle prime 5 foto: aspetta un attimo.", true); return; }
  { const blk = measureBlock(); if (blk) { setStatus(blk, true); return; } }
  const ready = listingItems().filter(i => i.src && !i.sizeChart && !measureRoleOf(i)).slice(0, AI_PHOTOS);
  if (!ready.length) { setStatus("Aspetta che le foto siano pronte.", true); return; }
  S.writing = true; $("go").disabled = true;
  $("resText").hidden = false;
  $("resText").classList.remove("show"); void $("resText").offsetWidth; $("resText").classList.add("show");
  $("out").innerHTML = '<div class="skel"><i></i><i></i><i></i><i></i></div>';
  $("resText").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  let ai = null, note = "";
  if (!apiKey) note = "Aggiungi la chiave API in Impostazioni per la descrizione automatica. Intanto ecco una bozza.";
  else {
    setStatus("Claude guarda le foto e scrive…");
    try { ai = await askClaude(ready); } catch (e) { note = errMsg(e); }
  }
  if (ai && Array.isArray(ai.box)) {
    ai.box.forEach((b, i) => { const it = ready[i]; if (it && !it.lockCrop && S.items.includes(it) && validBox(b)) { it.box = b; it.boxRot = it.rot; enqueue(() => renderItem(it)); } });
  }
  const text = ai && ai.titolo && ai.descrizione ? ai : fallbackText();
  S.text = text; sizeChartSoon();
  S.histId = saveHistory(text, S.histId);
  renderText(text, S.histId);
  snapshotSoon(S.histId); archiveSoon();
  S.writing = false;
  $("status").classList.remove("err");
  if (note) setStatus(note, true); else { setStatus("Fatto. Condividi le foto e copia il testo su Vinted."); }
  $("go").disabled = false; $("go").textContent = "Riscrivi l'annuncio";
  if (S.finishAfter) setTimeout(finishArticle, 300);
  $("reset").hidden = false;
  updateDescNow();
});

function mkBtn(text, fn, cls) { const b = document.createElement("button"); b.type = "button"; b.className = "btn small" + (cls ? " " + cls : ""); b.textContent = text; b.onclick = fn; return b; }
const fullText = t => `${t.titolo}\n\n${t.descrizione}\n\n${(t.hashtag || []).join(" ")}`.trim();

// Mostra l'annuncio. Titolo e descrizione si possono modificare: le modifiche
// valgono per i pulsanti «Copia» e vengono salvate nello storico (histId).
function renderText(t, histId, fromHistory) {
  const o = $("out"); o.innerHTML = "";
  const head = document.createElement("div"); head.className = "outhead";
  const l = document.createElement("span"); l.className = "label";
  l.textContent = fromHistory ? `Annuncio del ${fmtDate(fromHistory)}` : "Annuncio";
  head.append(l, mkBtn("Copia tutto", e => copy(fullText(t), e.target), "primary"));
  const onEdit = () => saveHistoryEditSoon(histId, t);
  o.append(head,
    block("Titolo", t, "titolo", "outtitle", onEdit),
    block("Descrizione", t, "descrizione", "outtext", onEdit));
  if (t.hashtag && t.hashtag.length) {
    const b = document.createElement("div"); b.className = "outblock";
    const h = document.createElement("div"); h.className = "outhead";
    const lb = document.createElement("span"); lb.className = "label"; lb.textContent = "Hashtag";
    h.append(lb, mkBtn("Copia", e => copy(t.hashtag.join(" "), e.target)));
    const tg = document.createElement("div"); tg.className = "tags";
    t.hashtag.forEach(x => { const s = document.createElement("span"); s.textContent = x; tg.append(s); });
    b.append(h, tg); o.append(b);
  }
  if (t.controlli && t.controlli.length) {
    const c = document.createElement("div"); c.className = "check";
    const s = document.createElement("strong"); s.textContent = "Da controllare prima di pubblicare";
    const ul = document.createElement("ul");
    t.controlli.forEach(x => { const li = document.createElement("li"); li.textContent = x; ul.append(li); });
    c.append(s, ul); o.append(c);
  }
  const hint = document.createElement("span"); hint.className = "hint";
  hint.textContent = "Puoi toccare titolo e descrizione per correggerli prima di copiarli.";
  o.append(hint);
}
function block(label, t, key, cls, onEdit) {
  const b = document.createElement("div"); b.className = "outblock";
  const h = document.createElement("div"); h.className = "outhead";
  const l = document.createElement("span"); l.className = "label"; l.textContent = label;
  h.append(l, mkBtn("Copia", e => copy(t[key], e.target)));
  const f = document.createElement("textarea"); f.className = "edit " + cls; f.value = t[key];
  f.rows = 1; f.setAttribute("aria-label", label); f.spellcheck = true;
  const fit = () => { f.style.height = "auto"; f.style.height = f.scrollHeight + 2 + "px"; };
  f.addEventListener("input", () => { t[key] = key === "titolo" ? f.value.replace(/\n/g, " ") : f.value; fit(); onEdit(); });
  b.append(h, f); requestAnimationFrame(fit); return b;
}
async function copy(text, el) {
  const blk = measureBlock();
  if (blk) { const old = el.textContent; setStatus(blk, true); el.textContent = "Conferma le misure"; setTimeout(() => { el.textContent = old; }, 2500); return; }
  const old = el.textContent;
  try { await navigator.clipboard.writeText(text); el.textContent = "Copiato ✓"; el.classList.add("ok"); }
  catch (_) {
    const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove(); el.textContent = ok ? "Copiato" : "Seleziona a mano";
  }
  setTimeout(() => { el.textContent = old; el.classList.remove("ok"); }, 1500);
}

// ---------- Magazzino (stock.js): ogni annuncio scritto o «solo foto» salvato diventa un articolo ----------
let stock = null;
function coverThumb() {
  const c0 = coverItem(), it = c0 && c0.cv && c0.el.classList.contains("has-img") ? c0 : S.items.find(i => i.cv && i.el.classList.contains("has-img"));
  if (!it) return "";
  const c = document.createElement("canvas"); c.width = 96; c.height = Math.round(96 * it.cv.height / it.cv.width);
  try { c.getContext("2d").drawImage(it.proc || it.cv, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.7); } catch (_) { return ""; }
}
// ---------- costo AI per articolo: ogni chiamata a Claude e OpenAI manda un evento "ll-cost" ----------
// Registro in localStorage "ll_costs": { <chiave articolo>: { claude, openai, calls, last } }. La chiave è
// S.archId (la stessa dell'Archivio); il Magazzino la conserva nell'articolo (archId) e mostra il totale.
function articleKey() { if (!S.archId) S.archId = S.histId ? String(S.histId) : ("a" + Date.now().toString(36)); return S.archId; }
function costLedger() { try { return JSON.parse(store.get(COST_KEY, "{}")) || {}; } catch (_) { return {}; } }
// consumi per GIORNO (per «Credito e consumi» in Impostazioni): localStorage "ll_cost_days"
// { "AAAA-MM-GG": { claude, openai, calls } }, ultimi 400 giorni
const DAYS_KEY = "ll_cost_days", BUDGET_KEY = "ll_budget";
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function costDays() {
  let D = null; try { D = JSON.parse(store.get(DAYS_KEY, "null")); } catch (_) {}
  if (!D) {        // prima volta: i costi già registrati per articolo vanno sul giorno della loro ultima chiamata
    D = {};
    for (const c of Object.values(costLedger())) {
      const k = dayKey(c.last || Date.now()), x = D[k] || (D[k] = { claude: 0, openai: 0, calls: 0 });
      x.claude += c.claude || 0; x.openai += c.openai || 0; x.calls += c.calls || 0;
    }
    store.set(DAYS_KEY, JSON.stringify(D));
  }
  return D;
}
function addCostDay(d) {
  const D = costDays(), k = dayKey(Date.now()), x = D[k] || (D[k] = { claude: 0, openai: 0, calls: 0 });
  x[d.provider === "openai" ? "openai" : "claude"] += d.usd; x.calls++;
  const keys = Object.keys(D).sort(); keys.slice(0, Math.max(0, keys.length - 400)).forEach(k2 => delete D[k2]);
  store.set(DAYS_KEY, JSON.stringify(D));
  // avviso una volta al mese quando si supera il limite scelto
  const budget = Number(store.get(BUDGET_KEY, "0")) || 0, m = k.slice(0, 7);
  if (budget > 0 && store.get("ll_budget_warned", "") !== m) {
    const spent = sumDays(D, x2 => x2.startsWith(m)).total;
    if (spent >= budget) { store.set("ll_budget_warned", m); appToast(`Attenzione: questo mese hai speso ${usdText(spent)} in AI, oltre il limite di ${usdText(budget)}.`); }
  }
}
function sumDays(D, pick) {
  const t = { claude: 0, openai: 0, calls: 0 };
  for (const [k, x] of Object.entries(D)) if (pick(k)) { t.claude += x.claude || 0; t.openai += x.openai || 0; t.calls += x.calls || 0; }
  t.total = t.claude + t.openai; return t;
}
// ---------- Impostazioni → «Credito e consumi» ----------
// pagine ufficiali di ricarica e consumi (si aprono nel browser del telefono)
const EXT = {
  claudeBilling: "https://platform.claude.com/spending/billing",
  claudeUsage: "https://platform.claude.com/spending/api-usage",
  openaiBilling: "https://platform.openai.com/settings/organization/billing/overview",
  openaiUsage: "https://platform.openai.com/usage"
};
// sul telefono un indirizzo esterno caricato dalla pagina lo apre Capacitor nel browser (l'app resta aperta)
function openExternal(url) { if (native) location.href = url; else window.open(url, "_blank", "noopener"); }
function renderUsage() {
  const box = $("usageBox"); if (!box) return;
  const D = costDays(), now = new Date(), today = dayKey(now.getTime()), m = today.slice(0, 7);
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1), pm = dayKey(prev.getTime()).slice(0, 7);
  const L = costLedger(), all = { claude: 0, openai: 0, calls: 0 };
  Object.values(L).forEach(c => { all.claude += c.claude || 0; all.openai += c.openai || 0; all.calls += c.calls || 0; });
  all.total = all.claude + all.openai;
  const rows = [["Oggi", sumDays(D, k => k === today)], ["Questo mese", sumDays(D, k => k.startsWith(m))], ["Mese scorso", sumDays(D, k => k.startsWith(pm))], ["Totale registrato", all]];
  const budget = Number(store.get(BUDGET_KEY, "0")) || 0, month = rows[1][1].total;
  // articoli più costosi (titolo dal Magazzino, se c'è)
  let hist = []; try { hist = JSON.parse(store.get("ap_history", "[]")) || []; } catch (_) {}
  const nameOf = k => { const e = hist.find(x => x.archId === k || String(x.id) === k); return e ? (e.titolo || (e.tipo || e.cat || "Articolo") + " · solo foto") : `Articolo del ${fmtDate(L[k].last || Date.now())}`; };
  const top = Object.keys(L).map(k => [k, (L[k].claude || 0) + (L[k].openai || 0)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  box.innerHTML = `<table class="usetab"><thead><tr><th></th><th>Claude</th><th>OpenAI</th><th>Totale</th></tr></thead><tbody>${rows.map(([t, x]) =>
      `<tr><th>${t}<small>${x.calls} ${x.calls === 1 ? "chiamata" : "chiamate"}</small></th><td>${usdText(x.claude)}</td><td>${usdText(x.openai)}</td><td><b>${usdText(x.total)}</b></td></tr>`).join("")}</tbody></table>
    ${budget > 0 ? `<div class="usebar${month >= budget ? " over" : ""}"><i style="width:${Math.min(100, month / budget * 100).toFixed(1)}%"></i></div>
      <span class="hint">${month >= budget ? "Limite superato" : "Questo mese"}: ${usdText(month)} su ${usdText(budget)}</span>` : ""}
    ${top.length ? `<span class="label">Articoli che sono costati di più</span><ol class="usetop">${top.map(([k, v]) => `<li><span>${esc(nameOf(k))}</span><b>${usdText(v)}</b></li>`).join("")}</ol>` : `<span class="hint">Nessun consumo registrato finora.</span>`}`;
  const b = $("budget"); if (b && document.activeElement !== b) b.value = budget > 0 ? String(budget) : "";
}
section("credito e consumi", () => {
  $("usagePanel").addEventListener("click", e => { const b = e.target.closest("[data-ext]"); if (b && EXT[b.dataset.ext]) openExternal(EXT[b.dataset.ext]); });
  $("budget").addEventListener("change", () => {
    const v = Number(String($("budget").value).replace(",", "."));
    store.set(BUDGET_KEY, v > 0 ? String(v) : "0"); store.set("ll_budget_warned", ""); renderUsage();
  });
});
section("costi per articolo", () => {
  window.addEventListener("ll-cost", e => {
    const d = e.detail || {}; if (!(d.usd > 0)) return;
    try { addCostDay(d); } catch (_) {}
    const key = d.tag || articleKey(), L = costLedger(), c = L[key] || { claude: 0, openai: 0, calls: 0 };
    c[d.provider === "openai" ? "openai" : "claude"] += d.usd; c.calls++; c.last = Date.now();
    // voci per tipo di lavoro (es. «Misure»): le chiamate senza voce restano solo nel totale
    if (d.what === "Misure") { c.parts = c.parts || {}; c.parts.Misure = (c.parts.Misure || 0) + d.usd; }
    L[key] = c;
    const keys = Object.keys(L);                       // si tengono gli ultimi 400 articoli
    if (keys.length > 400) keys.sort((a, b) => (L[a].last || 0) - (L[b].last || 0)).slice(0, keys.length - 400).forEach(k => delete L[k]);
    store.set(COST_KEY, JSON.stringify(L));
    if (stock && currentTab === "stock") stock.render();
    if (currentTab === "settings") renderUsage();
    if (d.what === "Misure") renderMshotsSoon();
  });
});
// ---------- Impostazioni → «Misure: prova a confronto» ----------
// Sull'articolo aperto, con le 5 misure CONFERMATE a mano (= valori veri), rilegge le foto 1-5 con tre metodi e
// registra costo ed errore: A = come prima (Sonnet, foto a 1500 px + ritaglio, fino a 3 tentativi), B = una chiamata
// Haiku, C = Haiku e Sonnet sul ritaglio solo se incerta (metodo attuale). Risultati in localStorage «ll_measure_trials»;
// la media su più articoli dice quale metodo tenere: il più economico con tutti gli errori nei limiti
// (letta ±1 cm, stimata ±3 cm). Il metodo scelto è in «ll_measure_method» (B o C; predefinito C).
const TRIAL_KEY = "ll_measure_trials";
const TRIAL_METHODS = {
  A: { name: "A · come prima (Sonnet, 2 chiamate)", run: (base, on) => readMeasure(Object.assign({ model: READ_PRECISE, side: 1500 }, base, on)).then(q => readMeasure(Object.assign({ model: READ_PRECISE, detail: true, quick: q.quick }, base, on))) },
  B: { name: "B · una chiamata Haiku", run: (base, on) => readMeasure(Object.assign({ model: READ_FAST }, base, on)) },
  C: { name: "C · Haiku, poi Sonnet se incerta", run: (base, on) => readMeasure(Object.assign({ model: READ_FAST }, base, on)).then(q => measureUnsure(q) ? readMeasure(Object.assign({ model: READ_PRECISE, detail: true, quick: q.quick }, base, on)).catch(() => q) : q) }
};
const measureMethod = () => store.get("ll_measure_method", "C") === "B" ? "B" : "C";
function trials() { try { return JSON.parse(store.get(TRIAL_KEY, "[]")) || []; } catch (_) { return []; } }
const withinLimit = (err, tipo) => err <= (tipo === "letta" ? 1 : 3) + 0.01;
function trialSummary() {
  const T = trials(), out = {};
  for (const k of Object.keys(TRIAL_METHODS)) {
    const rows = T.filter(t => t.methods && t.methods[k]);
    if (!rows.length) continue;
    let cost = 0, errSum = 0, n = 0, ok = 0, worst = 0;
    rows.forEach(t => { const m = t.methods[k]; cost += m.cost; m.errs.forEach((e, i) => { if (e == null) return; errSum += e; n++; worst = Math.max(worst, e); if (withinLimit(e, m.tipi[i])) ok++; }); });
    out[k] = { articles: rows.length, cost: cost / rows.length, err: n ? errSum / n : 0, worst, okAll: ok === n, ok, n };
  }
  return out;
}
function renderTrials() {
  const box = $("mTrialBox"); if (!box) return;
  const T = trials(), sum = trialSummary(), keys = Object.keys(sum);
  if (!keys.length) { box.innerHTML = `<span class="hint">Nessuna prova ancora.</span>`; return; }
  const good = keys.filter(k => sum[k].okAll).sort((a, b) => sum[a].cost - sum[b].cost);
  const best = good[0] || null, cur = measureMethod();
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  box.innerHTML = `<table class="usetab"><thead><tr><th>Metodo</th><th>Costo medio</th><th>Errore medio</th><th>Nei limiti</th></tr></thead><tbody>${keys.map(k =>
      `<tr><th>${esc(TRIAL_METHODS[k].name)}<small>${sum[k].articles} ${sum[k].articles === 1 ? "articolo" : "articoli"} · peggiore ${fmtCm(sum[k].worst)} cm</small></th><td>${usdText(sum[k].cost)}</td><td>${fmtCm(sum[k].err)} cm</td><td>${sum[k].ok}/${sum[k].n}</td></tr>`).join("")}</tbody></table>
    <span class="hint">${best ? `Il più economico con tutti gli errori nei limiti (letta ±1 cm, stimata ±3 cm): <b>${esc(TRIAL_METHODS[best].name)}</b>.` : "Nessun metodo ha tutti gli errori nei limiti: guarda il dettaglio qui sotto prima di scegliere."} In uso: <b>${esc(TRIAL_METHODS[cur].name)}</b>.</span>
    ${best && best !== "A" && best !== cur ? `<button type="button" class="btn small" data-mmethod="${best}">Usa ${esc(TRIAL_METHODS[best].name)}</button>` : ""}
    ${cur === "B" ? `<button type="button" class="btn small" data-mmethod="C">Torna al metodo C</button>` : ""}
    <details class="mtrial-det"><summary>Dettaglio per articolo</summary>${T.slice().reverse().map(t => `<p class="hint"><b>${esc(t.title)}</b> · ${esc(fmtDate(t.at))}<br>A mano: ${t.hand.map(fmtCm).join(" / ")} cm<br>${Object.entries(t.methods).map(([k, m]) =>
      `${k}: ${m.vals.map((v, i) => v == null ? "—" : fmtCm(v) + (m.tipi[i] === "stimata" ? "~" : "")).join(" / ")} · ${usdText(m.cost)}`).join("<br>")}</p>`).join("")}</details>`;
}
async function runTrial() {
  const st = $("mTrialStatus"), say = (t, err) => { st.textContent = t; st.classList.toggle("err", !!err); };
  if (!apiKey) return say("Serve la chiave Claude in Impostazioni.", true);
  if (!measureFirst()) return say("Attiva «Le prime 5 foto sono le misure col metro» in Carica.", true);
  const p = photoItems().slice(0, SLOT_ROLES.length);
  if (p.length < SLOT_ROLES.length || confirmedCount() < SLOT_ROLES.length)
    return say("Apri in Carica un articolo con le 5 foto col metro e conferma le 5 misure prese A MANO (sono i valori veri del confronto).", true);
  const ask = window.LLAsk ? await window.LLAsk({ title: "Prova a confronto", body: "Rileggo le 5 foto con i 3 metodi. Costa circa 0,10–0,50 $ (quasi tutto il metodo A, come prima). Le misure confermate non cambiano.", ok: "Fai la prova", cancel: "Annulla" }) : { ok: true };
  if (!ask.ok) return;
  const btn = $("mTrialRun"); btn.disabled = true;
  const hand = SLOT_ROLES.map(r => Number(measureValue(r).replace(",", ".")));
  const M = window.LL_MEASURES, tag = articleKey(), res = {};
  let spent = 0;
  const onCost = e => { const d = e.detail || {}; if (String(d.what || "").startsWith("Prova misure")) spent += d.usd || 0; };
  window.addEventListener("ll-cost", onCost);
  try {
    const blobs = await Promise.all(p.map(it => originalBlob(it)));
    for (const k of Object.keys(TRIAL_METHODS)) {
      spent = 0; const vals = [], tipi = [], errs = [];
      for (let i = 0; i < SLOT_ROLES.length; i++) {
        const role = SLOT_ROLES[i], m = M.SHOTS.find(x => x.role === role);
        say(`Metodo ${k}: foto ${i + 1} di 5…`);
        const base = { role, title: m.title, tip: m.tips.join(" "), range: m.range, blob: blobs[i], pos: i + 1 };
        const on = { call: { what: "Prova misure " + k, tag, maxAttempts: k === "A" ? 3 : 2 } };
        try { const r = await TRIAL_METHODS[k].run(base, on); vals.push(r.valore_cm); tipi.push(r.tipo); errs.push(Math.round(Math.abs(r.valore_cm - hand[i]) * 10) / 10); }
        catch (e) { vals.push(null); tipi.push("letta"); errs.push(null); if (e && e.code === "credit") throw e; }
      }
      res[k] = { cost: spent, vals, tipi, errs };
    }
    const t = trials();
    t.push({ at: Date.now(), title: (S.text && S.text.titolo) || [S.cat, $("brand").value].filter(Boolean).join(" ") || "Articolo", hand, methods: res });
    store.set(TRIAL_KEY, JSON.stringify(t.slice(-20)));
    say("Prova fatta. Ripetila su altri articoli misurati a mano: la tabella fa la media.");
  } catch (e) { say((e && (e.userText || e.message)) || "Prova non riuscita.", true); }
  finally { window.removeEventListener("ll-cost", onCost); btn.disabled = false; renderTrials(); }
}
section("prova misure", () => {
  $("mTrialRun").addEventListener("click", runTrial);
  $("mTrialPanel").addEventListener("click", e => {
    const b = e.target.closest("[data-mmethod]");
    if (b) { store.set("ll_measure_method", b.dataset.mmethod); renderTrials(); return; }
    if (e.target.closest("#mTrialClear")) { store.set(TRIAL_KEY, "[]"); renderTrials(); }
  });
  renderTrials();
});
function saveHistory(t, id) {
  if (!stock) return id || null;
  return stock.upsert({ id: id || undefined, archId: articleKey(), cat: S.cat, photosOnly: false,
    titolo: t.titolo, descrizione: t.descrizione, hashtag: t.hashtag || [], controlli: t.controlli || [],
    thumb: coverThumb() || undefined, details: getDetails() });
}
let editTimer = 0;
function saveHistoryEditSoon(id, t) {
  if (!id || !stock) return;
  clearTimeout(editTimer);
  sizeChartSoon();
  draftSoon();
  editTimer = setTimeout(() => { stock.patch(id, { titolo: t.titolo, descrizione: t.descrizione }); if (window.LLArchive && S.archId) window.LLArchive.patch(S.archId, { titolo: t.titolo, descrizione: t.descrizione }); }, 400);
}
function fmtDate(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short" }) + ", " + d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}
// Archivio (la scatola): salva da solo descrizione + prime 4 foto quando una copertina AI è approvata o l'annuncio è scritto
let archTimer = 0;
function archiveSoon() {
  if (!window.LLArchive) return;
  clearTimeout(archTimer);
  const t0 = Date.now();
  const tick = async () => {
    const busy = queue.length || active || S.items.some(i => i.el.classList.contains("working") || !i.outPromise);
    if (busy && Date.now() - t0 < 60000) { archTimer = setTimeout(tick, 600); return; }
    await archiveNow();
  };
  archTimer = setTimeout(tick, 900);
}
async function archiveNow() {
    if (!window.LLArchive || !S.items.length || !(S.text || S.items.some(i => i.aiNative && i.edits.has("ai")) || (S.archId && window.LLArchive.has(S.archId)))) return;
    try {
      if (!S.archId) S.archId = S.histId || ("a" + Date.now().toString(36));
      const t = S.text || {};
      const aiItems = S.items.filter(i => i.aiNative && i.edits.has("ai") && !i.el.classList.contains("failed"));
      const chart = S.items.filter(i => i.sizeChart && !i.el.classList.contains("failed"));   // scheda misure: sempre accanto, per ultima
      const aiBlobs = (await Promise.all(aiItems.concat(chart).map(i => i.outPromise))).filter(Boolean);
      await window.LLArchive.save({ id: S.archId, titolo: t.titolo, descrizione: t.descrizione, hashtag: t.hashtag, chart: chart.length > 0 }, aiBlobs);
    } catch (_) {}
}
// foto finali in Magazzino: si aspetta che la griglia abbia finito di sistemarle (massimo 1 minuto)
let snapTimer = 0;
function snapshotSoon(id) {
  if (!id || !stock) return;
  clearTimeout(snapTimer);
  const t0 = Date.now();
  const tick = async () => {
    const busy = queue.length || active || S.items.some(i => i.el.classList.contains("working") || !i.outPromise);
    if (busy && Date.now() - t0 < 60000) { snapTimer = setTimeout(tick, 600); return; }
    try { const v = await orderedVersions(); await stock.savePhotos(id, v.finals, v.origs); stock.patch(id, { fps: v.fps }); } catch (_) {}
  };
  snapTimer = setTimeout(tick, 600);
}
async function saveStockNow(extra) {
  if (!stock || !photosReady()) return null;
  const id = stock.upsert(Object.assign({ id: S.histId || undefined, archId: articleKey(), cat: S.cat, photosOnly: !S.text, thumb: coverThumb() || undefined, details: getDetails() },
    S.text ? { titolo: S.text.titolo, descrizione: S.text.descrizione, hashtag: S.text.hashtag || [] } : {}, extra || {}));
  S.histId = id;
  { const v = await orderedVersions(); await stock.savePhotos(id, v.finals, v.origs); stock.patch(id, { fps: v.fps }); }
  return id;
}
// riapre un articolo del Magazzino in Carica: foto finali (già sistemate), dettagli e testo
async function reopenArticle(e, blobs, origs) {
  clearMeasureProposals();
  showTab("home");
  window.scrollTo({ top: 0 });
  // foto finali così come sono; dove c'è l'originale collegato torna anche «Originale» (e va all'AI)
  await loadGrid(blobs.map((b, i) => Object.assign({ blob: b, name: fname(i), stored: true }, origs && origs[i] ? { rawBlob: origs[i], origBlob: origs[i] } : {})));
  { const full = (stock && stock.get(e.id)) || e; if (Array.isArray(full.fps)) S.items.forEach((it, i) => setFp(it, full.fps[i])); }
  if (["Scarpe", "Abbigliamento", "Capispalla"].includes(e.cat)) setCategory(e.cat);
  ["brand", "size", "material", "notes", ...Object.values(MEASURES)].forEach(id => { $(id).value = ""; });
  if (e.details) setDetails(e.details);
  S.histId = e.id; S.archId = e.archId || null;
  if (e.descrizione) {
    S.text = { titolo: e.titolo, descrizione: e.descrizione, hashtag: e.hashtag || [], controlli: [] };
    $("resText").hidden = false; renderText(S.text, e.id, e.date);
    $("go").textContent = "Riscrivi l'annuncio";
  } else { $("go").textContent = "Scrivi l'annuncio"; }
  $("reset").hidden = false;
  refresh();
  setStatus(blobs.length ? `Articolo riaperto: ${blobs.length} foto.` : "Articolo riaperto (foto non salvate su questo telefono).", !blobs.length);
}
section("magazzino", () => {
  stock = window.createStock({
    haptic,
    copy: e => (e.id === S.histId && measureBlock() ? Promise.resolve(false) : copyPlain(fullText(e))),
    copyText: t => copyPlain(t),
    busyGrid: id => S.items.length > 0 && S.histId !== id,
    reopen: reopenArticle,
    onRemoved: id => { if (S.histId === id) S.histId = null; }
  });
});
on("saveStock", async () => {
  busy("saveStock", true);
  try {
    const id = await saveStockNow();
    if (id) { setStatus("Salvato in Magazzino ✓"); $("reset").hidden = false; }
  } finally { busy("saveStock", false); refresh(); }
});

// ---------- nuovo annuncio ----------
on("reset", () => {
  const b = $("reset");
  if (b.dataset.sure !== "1") {
    b.dataset.sure = "1"; b.textContent = "Tocca di nuovo per svuotare tutto";
    setTimeout(() => { b.dataset.sure = ""; b.textContent = "+ Nuovo articolo"; }, 3000);
    return;
  }
  b.dataset.sure = ""; b.textContent = "+ Nuovo articolo";
  clearArticle();
});
function clearArticle() {
  $("reset").hidden = true;
  S.items.forEach(it => { it.ver++; it.el.remove(); });
  $("grid").classList.remove("sorting");
  S.items = []; S.text = null; S.histId = null; S.archId = null; S.fitPhoto = 0; S.cut = null; setTimeout(showCut, 0); S.directorAnalysis = null;
  clearMeasureProposals(); clearDraft();
  ["brand", "size", "notes", "material", ...Object.values(MEASURES)].forEach(id => { $(id).value = ""; });
  ["brand", "size", "material"].forEach(id => markAuto(id, false));
  $("cond").value = "Ottime condizioni";
  $("resText").hidden = true; $("out").innerHTML = "";
  $("go").textContent = "Scrivi l'annuncio";
  $("status").classList.remove("err");
  refresh();
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// ---------- «Salva articolo»: chiude l'articolo in corso, lo mette in Magazzino e svuota tutto per il prossimo ----------
async function finishArticle() {
  if (!S.items.length) return;
  if (S.writing) {           // la descrizione sta arrivando: si chiude da solo appena è pronta
    S.finishAfter = true; setStatus("Salvo l'articolo appena finisce la descrizione…"); updateFinish(); return;
  }
  const btns = ["finishHome", "finishStock"].map($).filter(Boolean);
  btns.forEach(b => { b.disabled = true; });
  setStatus("Salvo l'articolo…");
  try {
    await (window.LLKeep ? window.LLKeep.run(waitPhotos()) : waitPhotos());
    const id = await saveStockNow(S.text ? {} : { photosOnly: true });
    clearTimeout(archTimer); await archiveNow();
    clearArticle();
    S.finishAfter = false;
    if (stock) stock.render();
    if (window.LLArchive) window.LLArchive.play();
    appToast(id ? "Articolo salvato in Magazzino ✓ Puoi caricare il prossimo." : "Articolo chiuso. Puoi caricare il prossimo.");
    showTab("home");
  } finally { btns.forEach(b => { b.disabled = false; }); updateFinish(); }
}
function waitPhotos() {
  return new Promise(res => {
    const t0 = Date.now();
    const tick = () => {
      const busy = queue.length || active || S.items.some(i => i.el.classList.contains("working") || !i.outPromise);
      if (busy && Date.now() - t0 < 60000) setTimeout(tick, 400); else res();
    };
    tick();
  });
}
function updateFinish() {
  const n = S.items.length;
  const fh = $("finishHome"); if (fh) fh.hidden = !n;
  const cc = $("curCard"); if (cc) cc.hidden = !n;
  const ch = $("curHint");
  if (ch) ch.textContent = n ? n + " foto" + (S.text ? " · descrizione scritta" : " · descrizione non ancora scritta") + (S.finishAfter ? " · lo salvo appena finisce" : "") : "";
}

// ---------- foto modificate con l'AI (OpenAI, ai-images.js) ----------
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("blob")), type || "image/jpeg", q || 0.92));
const imgSize = () => S.fmt === "11" ? "1024x1024" : "1024x1536";
// sostituisce la foto con la versione AI (così com'è); l'originale resta per «Originale» e «Tieni l'originale»
async function useAiImage(it, blob) {
  if (!it.origSrc) { it.origSrc = it.tilt ? oriented(it) : rotated(it.src, it.rot); it.rawRot = it.rot; }
  it.src = await fileCanvas(blob, true);
  it.rot = 0; it.tilt = 0; it.box = null; it.boxRot = 0;
  it.noEnhance = true; it.aiNative = true; it.lockCrop = true; it.edits.add("ai");
  await enqueue(() => renderItem(it));
  if (S.histId) snapshotSoon(S.histId);
  archiveSoon();
}
async function keepOriginal(it) {
  if (!it.origSrc) return;
  it.src = it.origSrc; it.origSrc = null;
  it.noEnhance = false; it.aiNative = false; it.lockCrop = false; it.box = null; it.edits.delete("ai");
  await enqueue(() => renderItem(it));
}
// foto originale a piena qualità per OpenAI / ChatGPT (orientamento corretto, JPEG 95, niente filtri)
function originalBlob(it) {
  const rot = it.rawRot != null ? it.rawRot : it.rot;
  return window.AIImages.fullQuality(it.rawFile || it.file, rot);
}
// ---------- copertina con AI: REGISTA (Claude) + FOTOGRAFO (OpenAI) ----------
// L'app non scrive prompt: orchestra i due ruoli (director.js / director-ui.js) e passa i dati.
// creati dentro section(): un errore qui non deve mai fermare il resto dell'app
let director = null, flow = null;
// script caricati solo quando servono (avvio più leggero)
const scriptLoads = {};
function loadScript(src, ready) {
  if (ready && ready()) return Promise.resolve();
  return scriptLoads[src] || (scriptLoads[src] = new Promise((res, rej) => {
    const sc = document.createElement("script"); sc.src = src;
    sc.onload = () => res(); sc.onerror = () => { delete scriptLoads[src]; rej(new Error(src + " non caricato")); };
    document.head.append(sc);
  }));
}
async function getFlow() {
  if (flow) return flow;
  await loadScript("director-ui.js", () => !!window.createDirectorFlow);
  flow = flow || window.createDirectorFlow({ director, confirm: () => confirmCover, check: () => directorCheck, toast: msg => appToast(msg) });
  return flow;
}
section("regista", () => {
  director = window.createDirector({
    claudeKey: () => apiKey, directorModel: () => directorModel,
    openaiKey: () => openaiKey, imgModel: () => imgModel, imgQuality: () => imgQuality, imgSize
  });
  // la finestra del regista (director-ui.js) serve solo per «Controllo regista» nel visualizzatore:
  // si carica la prima volta che serve (getFlow)
});
function appToast(msg) {
  let t = document.getElementById("gToast");
  if (!t) { t = document.createElement("div"); t.id = "gToast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 4500);
}
// Tipo di copertina scelto dall'utente (Appeso / In piano / Indossato), ricordato per categoria.
const COVER_STYLES = {
  hang: { label: "Appeso", lavoro: "copertina APPESA (caso A): capo appeso alla gruccia contro un muro chiaro" },
  flat: { label: "In piano", lavoro: "copertina IN PIANO (caso C): capo steso su una superficie chiara e uniforme, visto dall'alto, maniche distese, luce naturale morbida; dalla foto modello solo luce e sfondo" },
  worn: { label: "Indossato", lavoro: "copertina INDOSSATA (caso B): il capo indossato dalla persona della foto modello, oppure da una modella/un modello realistico inventato se non c'è una persona" }
};
const coverStyleKey = () => "ll_cover_style_" + S.cat;
function coverStyle() { const v = store.get(coverStyleKey(), "hang"); return COVER_STYLES[v] ? v : "hang"; }
function setCoverStyle(v) { if (COVER_STYLES[v]) store.set(coverStyleKey(), v); }
const LAVORI = { cover: COVER_STYLES.hang.lavoro, front: "fronte in piano: capo steso su superficie chiara, foto dall'alto", back: "retro in piano: capo steso girato su superficie chiara, foto dall'alto" };
const lavoroOf = job => job.lavoro || (job.kind === "cover" || !job.kind ? COVER_STYLES[job.style || coverStyle()].lavoro : LAVORI[job.kind]);
const isFlatJob = job => !job.lavoro && ((job.kind === "cover" || !job.kind) ? (job.style || coverStyle()) === "flat" : job.kind === "front" || job.kind === "back");
// foto in piano: il prompt del fotografo deve descrivere la scena dall'alto e non nominare mai grucce,
// ganci, muri, manichini o persone (una parola nominata tende a comparire nella foto)
const FLAT_BAD = /\b(hangers?|hanging|hung|hook|hooks|wall|walls|mannequin|dress form|person|people|human|woman|man|model wearing|worn by|wearing)\b/i;
const FLAT_GOOD = /flat[- ]?lay|laid flat|lying flat|top[- ]down|from (directly )?above|overhead/i;
function flatPromptProblem(b) {
  const p = (b && b.prompt_fotografo) || "";
  const bad = p.match(FLAT_BAD);
  if (bad) return `il prompt_fotografo nomina «${bad[0]}»: per una foto IN PIANO descrivi solo la scena in positivo (capo steso sulla superficie, visto dall'alto) senza nominare grucce, ganci, muri, manichini o persone, nemmeno per escluderli`;
  if (!FLAT_GOOD.test(p)) return "il prompt_fotografo non descrive una foto in piano vista dall'alto: inizia con \"Top-down flat lay photo of the garment from Image 1…\"";
  return "";
}
window.LLFlatCheck = flatPromptProblem;   // per i test
function knownInfo() { const d = getDetails(); return { categoria: S.cat, marca: d.brand, taglia: d.size, materiale: d.material }; }
// l'analisi del regista compila i campi vuoti e alimenta la descrizione
function applyAnalysis(an) {
  if (!an) return;
  S.directorAnalysis = an;
  if (!$("material").value.trim() && an.materiale) $("material").value = an.materiale;
}
const record = r => ({ brief: r.brief, report: r.report, prompt: r.prompt, shots: r.shots, costs: r.costs });
const costLine = c => `Claude ${(c.claude || 0).toLocaleString("it-IT", { maximumFractionDigits: 3 })} $ + OpenAI ${(c.openai || 0).toLocaleString("it-IT", { maximumFractionDigits: 3 })} $`;
// ---------- vestibilità: calcolo dalle misure + foto AI su modella ideale (in sottofondo, come la copertina) ----------
function fitSpec() { return window.LLFit && S.cat !== "Scarpe" ? window.LLFit.compute(getDetails().measures) : null; }
function fitText() { const f = fitSpec(); return f ? f.text : ""; }
function updateFitInfo() {
  const box = $("fitInfo"), b = $("fitBtn"); if (!box) return;
  const f = fitSpec();
  box.textContent = f ? "📏 " + f.caption.replace("Vestibilità indicativa: ", "Veste circa così: ") + (f.byHeight ? " Su 160 / 170 / 180 cm: " + f.byHeight.map(x => x.at).join(" / ") + "." : "") + (f.line.length ? " Linea: " + f.line.map(x => x[0]).join(", ") + "." : "")
    : "Inserisci le misure in Carica (almeno ascella-ascella, lunghezza o manica).";
  b.disabled = !f || !S.items.some(i => !i.sizeChart);
}
function moveTo(it, pos) {
  const i = S.items.indexOf(it); if (i < 0) return;
  S.items.splice(i, 1); S.items.splice(Math.min(pos, S.items.length), 0, it);
  S.items.forEach(x => $("grid").append(x.el));
  refresh();
}
async function createFitPhoto() {
  const f = fitSpec();
  if (!f) return "Inserisci prima le misure in Carica.";
  if (!apiKey) return "Per il regista serve la chiave Claude: aggiungila in Impostazioni.";
  if (!openaiKey) return "Per il fotografo serve la chiave OpenAI: aggiungila in Impostazioni.";
  const pics = photoItems().filter(i => !measureRoleOf(i));
  const src = pics.find(i => !i.aiNative) || pics[0];
  if (!src) return measureFirst() ? "Aggiungi la foto del fronte (6ª foto): le prime 5 sono le misure." : "Aggiungi prima una foto in Carica.";
  if (!S.archId) S.archId = S.histId || ("a" + Date.now().toString(36));
  const artId = S.archId, A = window.LLArchive;
  const t = S.text || {}, d = getDetails();
  const titolo = t.titolo || ["Articolo", d.brand, d.size && "taglia " + d.size].filter(Boolean).join(" ");
  const original = await originalBlob(src), info = knownInfo();
  const lavoro = "foto vestibilità su modella ideale (NON copertina appesa, NON foto modello). " + f.brief;
  if (A) { A.touch(artId, { titolo, descrizione: t.descrizione || "", hashtag: t.hashtag || [], status: "working", step: "Vestibilità: in coda…" }); A.play(); }
  const job = async () => {
    await coverSlot();
    if (window.LLKeep) window.LLKeep.begin();
    try {
      const r = await directorAuto({ original, kind: "fit", lavoro, useRef: false, info, tag: artId }, step => A && A.touch(artId, { step: "Vestibilità: " + step }));
      if (A) { await A.addCover(artId, r.blob, 1); A.touch(artId, { status: "ready", step: "" }); }
      if (S.archId === artId && S.items.length < MAX) {      // articolo ancora aperto: la foto va in seconda posizione
        const it = newItem(new File([r.blob], "vestibilita.png", { type: r.blob.type || "image/png" }), { noEnhance: true, aiNative: true, lockCrop: true });
        it.edits.add("ai");
        startItem(it);
        if (S.histId) snapshotSoon(S.histId);
        archiveSoon();
        it.director = record(r);
        moveTo(it, coverIndex() + 1);
        S.fitPhoto = f.height;
      }
      appToast("Foto vestibilità pronta ✓ (" + costLine(r.costs) + ")");
    } catch (e) {
      if (A) A.touch(artId, { status: "error", step: "vestibilità: " + ((e && e.message) || "errore") });
      coverRetry.set(artId, () => { A && A.touch(artId, { status: "working", step: "Vestibilità: in coda…" }); job(); });
      appToast("Foto vestibilità non riuscita: " + ((e && e.message) || "errore"));
    } finally { coverFree(); if (window.LLKeep) window.LLKeep.end(); }
  };
  job();
  return "Foto vestibilità in lavorazione nella scatola ⏳ Modella ideale di " + f.height + " cm. Puoi continuare: arriva subito dopo la copertina.";
}
section("vestibilità", () => {
  ["mShoulders", "mPit", "mLength", "mSleeve", "mHem"].forEach(id => $(id).addEventListener("input", () => setTimeout(updateFitInfo, 0)));
  $("fitBtn").addEventListener("click", async () => {
    const b = $("fitBtn"); b.disabled = true;
    try { $("fitHint").textContent = await createFitPhoto(); } catch (e) { $("fitHint").textContent = (e && e.message) || "Operazione non riuscita."; }
    setTimeout(updateFitInfo, 1500);
  });
});

// la copertina va al posto della copertina: prima foto, o la 6ª quando le prime 5 sono le misure
function moveToFront(it) { if (S.items.indexOf(it) !== coverIndex()) moveTo(it, coverIndex()); }
// Copertina in SOTTOFONDO: regista (Claude) → 1 scatto (OpenAI) [→ controllo se acceso], senza bloccare lo schermo.
// L'articolo entra subito nella scatola «in lavorazione»; quando la foto arriva va in Archivio e, se l'articolo
// è ancora aperto in Carica, diventa la copertina (badge AI). Intanto si può caricare l'articolo successivo.
let coverJobs = 0;
const coverRetry = new Map();   // id scatola → rilancia la copertina non riuscita
window.LLCoverRetry = id => { const f = coverRetry.get(id); if (!f) return false; coverRetry.delete(id); f(); return true; };
const coverWaiters = [];
async function coverSlot() { if (coverJobs < 2) { coverJobs++; return; } await new Promise(r => coverWaiters.push(r)); coverJobs++; }
function coverFree() { coverJobs--; const n = coverWaiters.shift(); if (n) n(); }
// connessione interrotta (app in sottofondo, rete persa): si riprova lo stesso passo quando l'app torna aperta, fino a 3 volte
const NET_ERR = /connection abort|connessione|network|failed to fetch|timeout|timed out|socket|reset|unreachable|offline|abort/i;
async function retryNet(fn, onStep, label) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      const msg = String((e && e.message) || e);
      if (i >= 3 || !(NET_ERR.test(msg) || (e && e.code === "offline"))) throw e;
      onStep && onStep("Connessione interrotta: riprendo " + label + " appena l'app è aperta…");
      if (window.LLKeep) await window.LLKeep.whenBack(); else await new Promise(r => setTimeout(r, 3000));
      onStep && onStep("Riprendo " + label + "…");
    }
  }
}
async function directorAuto(job, onStep) {
  if (!director) throw new Error("Il regista non è disponibile su questo telefono.");
  if (!apiKey) throw new Error("Per il regista serve la chiave Claude: aggiungila in Impostazioni.");
  if (!openaiKey) throw new Error("Per il fotografo serve la chiave OpenAI: aggiungila in Impostazioni.");
  const style = job.style || coverStyle();
  const reference = job.useRef ? await window.LLStyleRef.get((job.kind === "cover" || !job.kind) ? style : "flat") : null;
  const costs = { claude: 0, openai: 0 };
  const lavoro = lavoroOf(Object.assign({}, job, { style }));
  const validate = isFlatJob(Object.assign({}, job, { style })) ? flatPromptProblem : null;
  onStep && onStep("Il regista studia il capo…");
  const tag = job.tag || articleKey();            // il costo va all'articolo giusto anche se nel frattempo ne apri un altro
  const b = await retryNet(() => director.brief({ original: job.original, reference, lavoro, info: job.info || knownInfo(), validate, tag }), onStep, "il regista");
  costs.claude += b.cost;
  const prompt = (b.brief.prompt_fotografo || "").trim();
  if (!prompt) throw new Error("Il regista non ha preparato le istruzioni. Riprova.");
  onStep && onStep("Il fotografo scatta…");
  const s = await retryNet(() => director.shoot({ original: job.original, reference, prompt, tag }), onStep, "lo scatto");
  costs.openai += s.cost;
  let report = { approvata: true, voto: "–", controlli: [], problemi: [], prompt_corretto: "", skipped: true };
  if (directorCheck) {
    onStep && onStep("Il regista controlla la foto…");
    const c = await retryNet(() => director.check({ original: job.original, result: s.blob, prompt, brief: b.brief, lavoro, tag }), onStep, "il controllo");
    costs.claude += c.cost; report = c.report;
  }
  return { choice: "ai", blob: s.blob, brief: b.brief, report, prompt, shots: [{ prompt, approvata: report.approvata, voto: report.voto }], costs };
}
async function createCover(it, useRef) {
  if (!it || measureRoleOf(it)) it = coverItem();
  if (!it) return "La copertina è la foto 6 (il fronte): le prime 5 sono le misure. Aggiungi la foto del fronte in Carica.";
  if (!apiKey) return "Per il regista serve la chiave Claude: aggiungila in Impostazioni.";
  if (!openaiKey) return "Per il fotografo serve la chiave OpenAI: aggiungila in Impostazioni.";
  if (!S.archId) S.archId = S.histId || ("a" + Date.now().toString(36));
  const artId = S.archId, A = window.LLArchive;
  const t = S.text || {}, d = getDetails();
  const titolo = t.titolo || ["Articolo", d.brand, d.size && "taglia " + d.size].filter(Boolean).join(" ");
  const info = knownInfo();
  const original = await originalBlob(it);
  const style = coverStyle();            // scelto ora: se poi cambi categoria, questo lavoro resta com'era
  if (A) { A.touch(artId, { titolo, descrizione: t.descrizione || "", hashtag: t.hashtag || [], status: "working", step: "In coda…" }); A.play(); }
  const job = async () => {
    await coverSlot();
    if (window.LLKeep) window.LLKeep.begin();
    try {
      const r = await directorAuto({ original, kind: "cover", style, useRef, info, tag: artId }, step => A && A.touch(artId, { step }));
      if (A) { await A.addCover(artId, r.blob); A.touch(artId, { status: "ready", step: "" }); }
      if (S.archId === artId && S.items.includes(it)) {      // l'articolo è ancora aperto: diventa la copertina
        await useAiImage(it, r.blob);
        it.director = record(r);
        moveToFront(it);
        if (r.brief) applyAnalysis(r.brief.analisi);
      }
      appToast("Copertina pronta nella scatola ✓ (" + costLine(r.costs) + ")");
    } catch (e) {
      if (A) A.touch(artId, { status: "error", step: (e && e.message) || "errore" });
      coverRetry.set(artId, () => { A && A.touch(artId, { status: "working", step: "In coda…" }); job(); });
      appToast("Copertina non riuscita: " + ((e && e.message) || "errore"));
    } finally { coverFree(); if (window.LLKeep) window.LLKeep.end(); }
  };
  job();
  return "Copertina in lavorazione nella scatola ⏳ Puoi continuare o passare al prossimo articolo: quando è pronta la trovi in Archivio (e qui, se l'articolo è ancora aperto).";
}

// ---------- alternativa gratuita: app ChatGPT ----------
// il prompt lo scrive il regista (se la foto ha già un brief si riusa quello)
async function chatgptPrompt(it) {
  if (it.director && it.director.prompt) return it.director.prompt;
  if (!apiKey) throw new Error("Per preparare il prompt serve la chiave Claude (il regista).");
  const flat = coverStyle() === "flat";
  const r = await director.brief({ original: await originalBlob(it), reference: null, lavoro: COVER_STYLES[coverStyle()].lavoro, info: knownInfo(), validate: flat ? flatPromptProblem : null });
  applyAnalysis(r.brief.analisi);
  it.chatgptPrompt = r.brief.prompt_fotografo;
  return r.brief.prompt_fotografo;
}
async function shareToChatGPT(it) {
  const prompt = it.chatgptPrompt || await chatgptPrompt(it), blob = await originalBlob(it);
  const copied = await copyPlain(prompt);
  const note = copied ? "Prompt del regista copiato: incollalo in ChatGPT insieme alla foto, poi salva il risultato e usa «Importa risultato»." : "Apri ChatGPT, allega la foto e incolla il prompt.";
  try {
    if (native && Filesystem && Share) {
      const r = await Filesystem.writeFile({ path: "chatgpt/foto-originale.jpg", data: await blobToB64(blob), directory: "CACHE", recursive: true });
      await Share.share({ title: "Modifica con ChatGPT", text: prompt, files: [r.uri], dialogTitle: "Apri con ChatGPT" });
    } else if (navigator.canShare && navigator.canShare({ files: [new File([blob], "foto.jpg", { type: "image/jpeg" })] })) {
      await navigator.share({ files: [new File([blob], "foto-originale.jpg", { type: "image/jpeg" })], text: prompt });
    } else downloadBlob(blob, "foto-originale.jpg");
  } catch (e) { if (!isCancel(e)) return "Condivisione non riuscita."; }
  return note;
}
async function importResult(it) {
  const f = await window.LLPickImage();
  if (!f) return "";
  await useAiImage(it, f);
  return "Risultato importato al posto della foto, con il badge ✦ AI.";
}

// ---------- visualizzatore a schermo intero (viewer.js) ----------
const viewable = () => S.items.filter(i => i.src && !i.el.classList.contains("failed"));
const urlCache = new WeakMap();
function cachedUrl(it, key, make) {
  const c = urlCache.get(it) || {};
  if (c[key[0]] && c[key[0]].key === key) return c[key[0]].url;
  const url = make(); if (!url) return null;
  if (c[key[0]] && c[key[0]].url.startsWith("blob:")) URL.revokeObjectURL(c[key[0]].url);
  c[key[0]] = { key, url }; urlCache.set(it, c);
  return url;
}
const phCache = new WeakMap();
function placeholder(it, orig) {
  const key = orig ? `o${it.rot}` : `f${it.ver}`;
  const c = phCache.get(it) || {};
  if (c[orig ? "o" : "f"] && c[orig ? "o" : "f"].key === key) return c[orig ? "o" : "f"].url;
  const src = orig ? (it.src && rotated(origOf(it), it.rot)) : (it.proc || it.cv);
  if (!src) return null;
  const k = Math.min(1, 480 / Math.max(src.width, src.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k);
  cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height);
  const url = cv.toDataURL("image/jpeg", 0.8);
  c[orig ? "o" : "f"] = { key, url }; phCache.set(it, c);
  return url;
}
async function fullUrl(it, orig) {
  if (orig) {
    if (!it.src) return null;
    const key = `o${it.rot}`, have = (urlCache.get(it) || {}).o;
    if (have && have.key === key) return have.url;
    const blob = await new Promise(r => rotated(origOf(it), it.rot).toBlob(r, "image/jpeg", 0.92));
    return blob ? cachedUrl(it, key, () => URL.createObjectURL(blob)) : null;
  }
  const v = it.ver, blob = it.out || (it.outPromise && await it.outPromise);
  if (!blob) return null;
  return cachedUrl(it, `f${v}`, () => URL.createObjectURL(blob));
}
function openViewer(it) {
  if (!viewer || !it.src || it.el.classList.contains("failed")) return;
  viewer.open(it);
}
section("visualizzatore", () => {
  viewer = window.createViewer({
    items: viewable, label,
    tileRect: it => (it.el && it.el.isConnected && !$("tab-home").hidden) ? it.el.getBoundingClientRect() : null,
    placeholder, fullUrl,
    aspect: () => S.fmt === "34" ? 4 / 3 : 1,
    isWorking: it => it.el.classList.contains("working"),
    rotate: it => rotateItem(it),
    remove: it => removeItem(it),
    chatgpt: it => shareToChatGPT(it),
    importResult: it => importResult(it),
    hasReport: it => !!it.director,
    report: async it => (await getFlow()).showReport(it.director, async () => { await keepOriginal(it); it.director = null; if (viewer) viewer.refreshItem(it); })
  });
});

// ---------- scheda AI (studio.js) ----------
section("studio", () => {
  const rerender = list => Promise.all(list.map(it => enqueue(() => renderItem(it))));
  studio = window.createStudio({
    items: viewable, label,
    thumbSource: it => it.proc || it.cv,
    isWorking: it => it.el.classList.contains("working"),
    editLabel,
    coverScale,
    async applyAuto(list) {
      list.forEach(it => { it.forceWhiten = true; it.edits.add("auto"); });
      await rerender(list);
    },
    async applyCrop(list) {
      if (!apiKey) throw new Error("Per il ritaglio intelligente serve la chiave API: aggiungila nella scheda Impostazioni.");
      let found = 0;
      for (let i = 0; i < list.length; i += AI_PHOTOS) {
        const batch = list.slice(i, i + AI_PHOTOS);
        let boxes;
        try { boxes = await askBoxes(batch); }
        catch (e) { throw new Error(errMsg(e, "Nessuna connessione: il ritaglio intelligente ha bisogno di internet.")); }
        batch.forEach((it, k) => {
          const b = boxes[k];
          if (S.items.includes(it) && validBox(b)) { it.box = b; it.boxRot = it.rot; it.edits.add("crop"); found++; }
        });
      }
      await rerender(list);
      return found ? `Ritaglio fatto su ${found} ${found === 1 ? "foto" : "foto"}. Le trovi in Carica.` : "Claude non ha trovato un ritaglio migliore: le foto restano com'erano.";
    },
    createCover: (it, useRef) => createCover(it, useRef),
    coverStyle, setCoverStyle, coverStyles: COVER_STYLES, category: () => S.cat,
    async keepOriginal(list) { for (const it of list) await keepOriginal(it); return "Ripristinate le foto originali."; },
    async applyTilt(list, deg) {
      list.forEach(it => { it.tilt = deg; if (deg) it.edits.add("straighten"); else it.edits.delete("straighten"); });
      await rerender(list);
      return deg ? `Foto raddrizzate di ${deg.toLocaleString("it-IT")}°. Le trovi in Carica.` : "Raddrizzamento tolto.";
    }
  });
  studio.sync();
});

// sostituisce le foto della griglia; stored = foto finali dal Magazzino (già sistemate: nessuna nuova correzione)
async function loadGrid(entries) {
  S.items.forEach(it => { it.ver++; it.el.remove(); });
  S.items = []; S.text = null; S.histId = null; S.archId = null; S.fitPhoto = 0; S.cut = null; setTimeout(showCut, 0);
  $("resText").hidden = true; $("out").innerHTML = "";
  $("status").classList.remove("err");
  const jobs = entries.slice(0, MAX).map((e, i) => {
    const file = new File([e.blob], `${String(i + 1).padStart(2, "0")}-${e.name || "foto.jpg"}`, { type: e.blob.type || "image/jpeg" });
    const it = newItem(file, {
      step: e.step || null, lockCrop: true,           // ordine e ritaglio già decisi (Magazzino, bozza)
      noEnhance: !!(e.ai || e.stored), aiNative: !!(e.ai || e.stored), box: e.ai || e.stored ? null : (e.box || null),
      ...(e.rawBlob ? { rawFile: new File([e.rawBlob], "originale.jpg", { type: e.rawBlob.type || "image/jpeg" }) } : {}),
      origFile: e.origBlob ? new File([e.origBlob], "originale.jpg", { type: e.origBlob.type || "image/jpeg" }) : null
    });
    if (e.ai) it.edits.add("ai");
    if (e.director) it.director = e.director;
    if (e.straightened) it.edits.add("straighten");
    return startItem(it);
  });
  refresh();
  await Promise.all(jobs);
  await Promise.all(S.items.map(i => i.outPromise).filter(Boolean));
}
window.LLCopy = t => copyPlain(t);
async function copyPlain(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (_) {
    const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (_) {}
    ta.remove(); return ok;
  }
}
// ---------- articolo aperto in Carica: si salva da solo e torna alla riapertura dell'app ----------
// Foto (versione finale + originale senza GPS) in IndexedDB "listlab-draft/files" (chiavi "<uid>:out|raw"),
// dati e testo in localStorage "ll_draft". Si svuota con «Nuovo articolo» / «Salva articolo».
const draftDB = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no idb"));
    const r = indexedDB.open("listlab-draft", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction("files", mode); const q = fn(t.objectStore("files")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return {
    put: (k, v) => tx("readwrite", st => st.put(v, k)),
    get: k => tx("readonly", st => st.get(k)).catch(() => null),
    del: k => tx("readwrite", st => st.delete(k)).catch(() => {}),
    clear: () => tx("readwrite", st => st.clear()).catch(() => {})
  };
})();
function draftMeta() { try { return JSON.parse(store.get(DRAFT_KEY, "null")); } catch (_) { return null; } }
// i DATI (campi, misure, testo) si salvano subito, anche senza foto; le FOTO poco dopo (saveDraft)
function draftSoon() { if (draftRestoring) return; saveDraftFields(); clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 1500); }
function draftFields() { return { at: Date.now(), fields: getDetails(), cat: S.cat, text: S.text, histId: S.histId, archId: S.archId, cut: S.cut, fitPhoto: S.fitPhoto }; }
function saveDraftFields() {
  try {
    const d = Object.assign({ items: [] }, draftMeta() || {}, draftFields());
    const empty = !d.items.length && !d.text && !d.histId && !Object.values(d.fields.measures || {}).length && !["brand", "size", "material", "notes"].some(k => d.fields[k]);
    if (empty) { if (draftMeta()) store.set(DRAFT_KEY, ""); return; }
    store.set(DRAFT_KEY, JSON.stringify(d));
  } catch (_) {}
}
function clearDraft() { clearTimeout(draftTimer); store.set(DRAFT_KEY, ""); try { localStorage.removeItem(DRAFT_KEY); } catch (_) {} draftDB.clear(); }
async function saveDraft() {
  if (draftRestoring) return;
  if (draftSaving) { draftSoon(); return; }
  const items = S.items.filter(i => !i.el.classList.contains("failed") && !i.sizeChart);
  if (items.some(i => i.el.classList.contains("working") || !i.outPromise)) { draftSoon(); return; }
  draftSaving = true;
  try {
    const meta = [];
    for (const it of items) {
      if (!it.uid) it.uid = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const out = await it.outPromise; if (!out) continue;
      if (it.draftVer !== it.ver) { await draftDB.put(it.uid + ":out", out); it.draftVer = it.ver; }
      if (it.rawFile && !it.draftRaw) { await draftDB.put(it.uid + ":raw", it.rawFile); it.draftRaw = true; }
      meta.push({ uid: it.uid, ai: !!(it.aiNative && it.edits.has("ai")), edits: [...it.edits], step: it.step || null, raw: !!it.rawFile, orig: !!(it.aiNative || it.edits.size), director: it.director || null, fp: it.fp || null });
    }
    const prev = draftMeta();
    ((prev && prev.items) || []).forEach(x => { if (!meta.some(m => m.uid === x.uid)) { draftDB.del(x.uid + ":out"); draftDB.del(x.uid + ":raw"); } });
    store.set(DRAFT_KEY, JSON.stringify(Object.assign(draftFields(), { items: meta })));
    saveDraftFields();
  } catch (_) { /* spazio finito o IndexedDB assente: si riprova alla prossima modifica */ }
  finally { draftSaving = false; }
}
async function restoreDraft() {
  const d = draftMeta();
  draftRestoring = true;
  try {
    if (!d || S.items.length) return false;
    const entries = [];
    for (const m of (d.items || [])) {
      const out = await draftDB.get(m.uid + ":out"); if (!out) continue;
      const raw = m.raw ? await draftDB.get(m.uid + ":raw") : null;
      entries.push({ blob: out, name: "foto.jpg", stored: true, ai: m.ai, step: m.step, director: m.director, rawBlob: raw || null, origBlob: m.orig && raw ? raw : null, _m: m });
    }
    if (d.cat) setCategory(d.cat);
    if (entries.length) await loadGrid(entries);
    S.items.forEach((it, i) => { const m = entries[i] && entries[i]._m; if (!m) return; it.uid = m.uid; it.draftRaw = !!m.raw; (m.edits || []).forEach(x => it.edits.add(x)); paintEdits(it); setFp(it, m.fp); });
    if (d.fields) setDetails(d.fields, d.fields._auto || []);
    S.histId = d.histId || null; S.archId = d.archId || null; S.cut = d.cut || null; S.fitPhoto = d.fitPhoto || 0; showCut();
    if (d.text && d.text.titolo) { S.text = d.text; $("resText").hidden = false; renderText(S.text, S.histId); $("go").textContent = "Riscrivi l'annuncio"; }
    $("reset").hidden = false;
    refresh();
    setStatus(entries.length ? `Ho ripreso l'articolo che avevi aperto: ${entries.length} foto.` : "Ho ripreso i dati dell'articolo che avevi aperto.");
    sizeChartSoon();
    return true;
  } catch (e) { console.error(e); return false; }
  finally { draftRestoring = false; draftSoon(); }
}
async function migrateOldGuided() {
  let G = null; try { G = JSON.parse(localStorage.getItem("ll_guided_v1") || "null"); } catch (_) {}
  if (!G) return;
  try {
    if (!S.items.length && Array.isArray(G.shots) && window.indexedDB) {
      const db = await new Promise((res, rej) => { const r = indexedDB.open("listlab", 1); r.onupgradeneeded = () => r.result.createObjectStore("blobs"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const get = k => new Promise(res => { try { const q = db.transaction("blobs").objectStore("blobs").get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (_) { res(null); } });
      const entries = [];
      for (const sh of G.shots.filter(x => x.status === "ok" && x.kind !== "measure")) {
        const ai = sh.choice === "ai" ? await get(sh.uid + ":ai") : null, raw = await get(sh.uid + ":raw"), orig = await get(sh.uid + ":orig");
        const blob = ai || raw || orig; if (!blob) continue;
        entries.push(ai ? { blob: ai, name: "foto.jpg", ai: true, rawBlob: raw || orig, origBlob: orig || raw } : { blob, name: "foto.jpg", rawBlob: raw || null });
      }
      db.close();
      if (entries.length) {
        await loadGrid(entries);
        if (G.fields) setDetails(G.fields, G.fields._auto || []);
        $("reset").hidden = false; refresh();
        setStatus(`Il servizio guidato non c'è più: ho spostato qui le ${entries.length} foto dell'articolo che avevi iniziato.`);
      }
    }
  } catch (e) { console.error(e); }
  finally { try { localStorage.removeItem("ll_guided_v1"); indexedDB.deleteDatabase("listlab"); } catch (_) {} }
}
section("bozza", () => {
  $("tab-home").addEventListener("input", draftSoon);
  $("tab-home").addEventListener("change", draftSoon);
  // l'app era stata chiusa con un articolo aperto: torna com'era; poi, una volta sola, le foto di un
  // vecchio servizio guidato rimasto a metà passano in Carica (il servizio guidato non c'è più)
  restoreDraft().then(migrateOldGuided, migrateOldGuided);
});

// ---------- spazio persistente e backup «Esporta / Importa» ----------
let backup = null;
async function showStorage() {
  const el = $("storageInfo"); if (!el) return;
  const st = navigator.storage, mb = b => (b / 1e6).toLocaleString("it-IT", { maximumFractionDigits: b < 1e8 ? 1 : 0 }) + " MB";
  try {
    const persisted = st && st.persisted ? await st.persisted() : false;
    const est = st && st.estimate ? await st.estimate() : null;
    el.textContent = (est ? `Spazio usato da ${APP_NAME}: ${mb(est.usage || 0)}${est.quota ? ` (disponibile ${mb(est.quota)})` : ""}. ` : "") +
      (persisted ? "Foto protette: il telefono non le cancella da solo per fare spazio." : "Il telefono potrebbe cancellare le foto se manca spazio: fai un backup ogni tanto.");
  } catch (_) { el.textContent = ""; }
  const le = $("lastExport"); if (le) {
    let x = null; try { x = JSON.parse(store.get("ll_last_export", "null")); } catch (_) {}
    le.textContent = x ? `Ultimo backup: ${fmtDate(x.at)} · ${x.articles} articoli, ${x.files} foto.` : "Nessun backup fatto finora.";
  }
}
section("spazio persistente", () => {
  // chiede al telefono di non cancellare IndexedDB (foto) quando lo spazio scarseggia
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
});
// backup.js si carica solo quando si tocca Esporta / Importa
async function getBackup(st) {
  if (backup) return backup;
  await loadScript("backup.js", () => !!window.createBackup);
  backup = backup || window.createBackup({ loadJSZip, downloadBlob, Filesystem, Share, native, stock, appName: APP_NAME, status: st });
  return backup;
}
section("backup", () => {
  const st = (t, err) => { const s = $("backupStatus"); s.textContent = t; s.classList.toggle("err", !!err); };
  $("exportAll").onclick = async () => {
    busy("exportAll", true); busy("importAll", true);
    try { st(await (await getBackup(st)).exportAll()); if (stock) stock.render(); showStorage(); }
    catch (e) {
      if (isCancel(e)) st("Esportazione annullata: il file non è stato salvato.");
      else { st("Backup non riuscito.", true); window.LLError && window.LLError.show({ title: "Backup non riuscito", text: "Libera un po' di spazio e riprova. Se succede ancora, manda i dettagli a chi ti aiuta.", detail: (e && e.message) || String(e) }); }
    } finally { busy("exportAll", false); busy("importAll", false); }
  };
  $("importAll").onclick = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".zip,application/zip,application/x-zip-compressed,application/octet-stream";
    inp.style.cssText = "position:fixed;left:-9999px;opacity:0";
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      busy("exportAll", true); busy("importAll", true);
      try {
        const t = await (await getBackup(st)).importFile(f);
        if (t) { st(t + " Riavvio l'app…"); setTimeout(() => location.reload(), 2200); }
        else st("");
      } catch (e) {
        st("Importazione non riuscita.", true);
        window.LLError && window.LLError.show({ title: (e && e.userTitle) || "Importazione non riuscita", text: (e && e.userText) || "Controlla di aver scelto il file di backup giusto e riprova.", detail: (e && e.message) || String(e) });
      } finally { busy("exportAll", false); busy("importAll", false); }
    };
    document.body.append(inp); inp.click();
  };
});

// ---------- caricamento iniziale ----------
// La splash nativa (bianca, col logo) si chiude appena la pagina è pronta; la splash
// in pagina continua con la stessa grafica e un'animazione, poi si dissolve.
section("splash", () => {
  const SplashScreen = plugin("SplashScreen");
  if (SplashScreen) { try { Promise.resolve(SplashScreen.hide({ fadeOutDuration: 120 })).catch(() => {}); } catch (_) {} }
  const el = $("splash");
  if (!el) return;
  const wait = Math.max(0, 750 - performance.now());
  setTimeout(() => {
    el.classList.add("out"); setTimeout(() => el.remove(), 320);
  }, wait);
});
})();
