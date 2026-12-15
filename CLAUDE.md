# ListLab — istruzioni per Claude Code

ListLab (prima "Annuncio Pronto") è un'app Android (Capacitor 7) che sistema le foto per Vinted e scrive titolo, descrizione e hashtag con l'API di Anthropic. L'utente parla italiano: rispondi in italiano, con spiegazioni semplici (non è uno sviluppatore).

## Struttura
- `www/` — tutta l'app, HTML/CSS/JS puro, nessun bundler.
  - `index.html`, `style.css`, `app.js` — interfaccia e logica. Il nome dell'app è SOLO nella costante `APP_NAME` di `app.js` (gli elementi con `data-app-name` lo ricevono da lì; anche la cartella nella Galleria).
  - `viewer.js` — visualizzatore a schermo intero (`createViewer(api)`): zoom con due dita e doppio tocco, scorrimento tra le foto, Originale/Sistemata, Ruota, Elimina, chiusura con ✕, Esc, trascinamento in basso o tasto indietro (via `history.pushState`).
  - `studio.js` — ritocchi nella scheda Foto (`createStudio(api)`): striscia di foto selezionabili, Sistemazione automatica, Ritaglio intelligente (Claude), Raddrizza (±10°).
  - `stock.js` — scheda Magazzino (`createStock(api)`): articoli salvati in `localStorage` `ap_history` (stesso formato dello storico di prima + `status` todo/live/sold, `photosOnly`, `tipo`, `details`, `photos` = numero di foto), foto finali in ordine in IndexedDB `listlab-stock/photos` (chiavi `<id>:<n>`; DB separato da `listlab`, che il servizio guidato svuota). Filtri per stato, Riapri (le foto tornano in Carica come `stored`, già sistemate: niente nuova correzione), Copia testo, Elimina (doppio tocco).
  - Copertina con AI = "doppio lavoro" REGISTA (Claude) + FOTOGRAFO (OpenAI). L'app NON scrive prompt: orchestra soltanto.
  - `claude-call.js` — `window.LLClaude.callTool`: OGNI chiamata a Claude (regista, controllo, etichette, inquadratura, ritaglio, annuncio) passa da qui. Risposta strutturata con tool use: uno strumento con `strict: true` e schema completo (`LLClaude.S`: tutti i campi in `required`, `additionalProperties:false`), si legge `content[].type === "tool_use"` → `input`. `tool_choice` forzato NON è accettato da Sonnet/Opus 5.5 (errore 400): si usa `{type:"auto", disable_parallel_tool_use:true}` + richiesta che nomina lo strumento + controllo. Paracadute: `stop_reason` `max_tokens` → 1 ripetizione con token raddoppiati e richiesta di concisione; tool_use mancante o campo vuoto (`validate`/`need`) → 1 ripetizione; poi parser tollerante del testo; infine errore `code: "badresponse"` con `raw` (mostrato in «Dettagli tecnici»). Mai chiedere "rispondi solo in JSON" nel testo.
  - `director-prompt.js` — istruzioni del regista (system prompt, facile da modificare), testo delle richieste brief/correzione/controllo e strumenti `BRIEF_TOOL` (`consegna_brief`: `analisi`, `visto`, `sintesi`, `prompt_fotografo`, `checklist`) e `CHECK_TOOL` (`consegna_controllo`: `approvata`, `voto`, `controlli`, `problemi`, `prompt_corretto`).
  - `director.js` — `createDirector(cfg)` (max_tokens 4000): `brief` (Claude, foto originale + foto modello a 1024 px), `shoot` (1 scatto OpenAI col prompt del regista così com'è), `check` (Claude), `estimate`; costo reale Claude da `usage` (Sonnet 5.5 2/10 $ per M, Haiku 5.5 0,10/0,50).
  - `director-ui.js` — `createDirectorFlow`: cronologia a fasi, «Sintesi del lavoro» (Procedi = unico che chiama OpenAI, Correggi = il regista aggiorna brief e prompt, Annulla), «Dettagli tecnici» col prompt inglese, esito con spunte ✓/✗ e pulsanti Usa questa / Riprova con correzione (mini sintesi + conferma, usa `prompt_corretto`) / Tieni l'originale, riepilogo con costo reale Claude/OpenAI. MAI più di 1 foto senza conferma; nessuno scatto automatico dopo una bocciatura. `showReport` = scheda «Controllo regista» nel visualizzatore.
  - `ai-images.js` — FOTOGRAFO: `/v1/images/edits` multipart, solo il prompt del regista (nessuna aggiunta), `n=1`. Modello `gpt-image-2.6-sunburst` (uscito il 4/11/2026, verificato sui documenti OpenAI), ripiego 2.6-flare, 2.5-sunburst, gpt-image-2; qualità `high` (Bozza = `low`); `input_fidelity` omesso per i 2.x (sempre alta fedeltà); input = originale a piena risoluzione (`fullQuality`), seconda immagine = foto modello (`image[]`); uscita PNG 1024x1536; costo reale da `usage`.
  - `ai-ui.js` — `LLStyleRef`: "Stile copertina", più foto modello (IndexedDB `listlab-ref`, ridotte a 1024 px) con una predefinita; `mount` (riquadro compatto) e `manage` (Impostazioni). All'avvio controlla che ogni foto salvata si apra (`bad`: non usata, segnata «Non si apre: eliminala» in Impostazioni, avviso una volta); ogni scelta/aggiunta è in try/catch col messaggio italiano. `LLAsk`, `LLPickImage` (= `LLImg.pick`).
  - `presets.js` — `window.LL_MEASURES`: i 5 scatti delle «Misure dalle foto» (`SHOTS`: ruolo, titolo, intervallo plausibile, consigli), consigli comuni, disegni di dove va il metro (`ILL`) e la sagoma della fotocamera (`SHAPES.detail`). Il SERVIZIO GUIDATO È STATO TOLTO (richiesta dell'utente, dic. 2026): niente più `guided.js`, `quality.js`, scaletta, preset per categoria.
  - `guided-camera.js` — fotocamera con la bolla per le «Misure dalle foto» (`createGuidedCamera({plugin, haptic})` → `openLevel({title, hint})` / `pickFile`): `@capacitor-community/camera-preview` dietro la pagina (`html.camera-on`), bolla (accelerometro, livello flat), avviso luce; ripiego sulla fotocamera di sistema (`@capacitor/camera`), poi selettore file.
  - `enhance.js` — correzione foto (usata sia dalla pagina sia dal worker).
  - `worker.js` — Web Worker che applica `enhancePixels` senza bloccare lo schermo.
  - `errors.js` — riquadro errori in fondo allo schermo (caricato per primo). Chi usa l'app vede titolo + frase in italiano (`LLError.explain` traduce i messaggi tecnici più comuni); il testo tecnico va in «Dettagli per chi ti aiuta» (chiuso, con «Copia»). Stesso errore = una riga sola con «(N volte)»; dopo «Chiudi» ricompare solo se succede di nuovo. API: `LLError.show({title, text, detail})`, `apReportError(msg, err)` (usa `err.userTitle/userText` se ci sono); anche `error` e `unhandledrejection` passano da qui. `LLImg`: `decode(blob)` (createImageBitmap → `<img>`, altrimenti errore `code: "badimage"` in italiano), `canOpen`, `pick()` = una foto dalla galleria, sul telefono via plugin Camera (`getPhoto` PHOTOS, sempre JPEG: converte anche HEIC). Usarlo per ogni nuova lettura di immagini.
  - Regola: costanti usate da codice che gira all'avvio (es. `MEASURES`, `MEASURE_NAMES`) vanno dichiarate in cima ad `app.js`, prima di ogni `section(...)`: le `const` dichiarate più in basso danno «Cannot access … before initialization» (successo con l'anteprima della Descrizione quando c'è un modello salvato).
  - `vendor/jszip.min.js` — JSZip locale (niente CDN), caricato solo quando serve lo ZIP.
  - `logo.svg` — logo (splash in pagina, intestazioni, Impostazioni).
- Interfaccia: quattro schede con barra fissa in basso — **Carica** (`tab-home`, icona gruccia; si parte qui) · **Foto** (`tab-ai`) · **Descrizione** (`tab-desc`) · **Magazzino** (`tab-stock`). Impostazioni (`tab-settings`) dietro l'ingranaggio in alto a destra di ogni scheda (`data-goto="settings"`).
  - Carica: «Nuovo articolo» = solo la modalità («Foto + descrizione» / «Solo foto», `localStorage` `ll_mode`). Poi Foto (griglia) e Dettagli (con «Misure dalle foto»); in modalità solo foto spariscono Dettagli e «Scrivi l'annuncio» e compare «Salva in Magazzino».
  - Foto: tipo di copertina, Copertina con AI, vestibilità e ritocchi (studio).
  - Descrizione: modello (`ll_desc_template`, salvataggio automatico), segnaposto {marca} {taglia} {materiale} {condizioni} {misure} da toccare, «Usa l'esempio», anteprima con i dati di Carica (o d'esempio), «Scrivi la descrizione ora». `fillTemplate` toglie le righe con un dato mancante; la bozza senza chiave segue il modello; nel prompt di `buildPrompt` il modello va come guida.
  - Ogni annuncio scritto (`saveHistory` → `stock.upsert`) e ogni «Salva in Magazzino» crea/aggiorna l'articolo (`S.histId` = id del Magazzino); le foto si salvano quando la griglia ha finito (`snapshotSoon`). Gesti sulla griglia: tocco breve → schermo intero; pressione lunga ferma → vibrazione (`@capacitor/haptics`) e schermo intero al rilascio; pressione lunga + trascinamento → riordino. Pulsante occhio per vedere l'originale.
- Grafica: sfondo verde salvia chiaro `#E8F3EC`, schede bianche, verde scuro `#23584A` per azioni e scheda attiva; tema scuro verde molto scuro (`#0E1A14`). Barre di sistema Android colorate da `scripts/android-setup.mjs`.
- Risultati AI: NIENTE post-elaborazione. Gli item con `aiNative` saltano correzione, schiarimento e nitidezza; `nativeCanvas` porta al 3:4 solo aggiungendo margine (bordi prolungati), mai ridimensionando verso il basso; JPEG qualità 1. Il visualizzatore mostra la risoluzione reale. `rawFile` = file originale dell'item, è quello che va a OpenAI/ChatGPT.
- Copertina con AI (scheda Foto): solo foto modello («Usa la foto di riferimento stile», Cambia, Togli) e «Crea copertina» (foto selezionata o prima della griglia; se approvata va al primo posto con badge AI). Nessuna opzione preimpostata.
- Impostazioni → AI: modello del regista (Sonnet "Più accurato" predefinito), «Chiedi conferma prima di ogni copertina» (`ap_confirm_cover`, attiva; se spenta la sintesi è una notifica e parte 1 scatto), «Stile copertina».
- L'analisi del regista compila Materiale (se vuoto) e va nel prompt dell'annuncio (`S.directorAnalysis`).
- Alternativa gratuita nel visualizzatore: «Modifica con l'app ChatGPT» (condivide l'originale + copia il prompt scritto dal regista) e «Importa risultato» (sostituisce la foto con badge AI).
- Regola: i DETTAGLI (etichette, fodera, difetti, metro) non vanno MAI modificati con l'AI. Se la copertina è AI, la descrizione chiude con "Copertina con sfondo ritoccato, le altre foto mostrano il capo reale." Chiave OpenAI in Impostazioni (`ap_openai_key`), mai nel codice.
- Dettagli in Home: anche Materiale e (per Capispalla) misure spalle, ascella-ascella, lunghezza, manica; i campi letti dall'etichetta hanno la classe `auto` e il chip «letto dall'etichetta».
- `plugins/gallery-saver/` — plugin Capacitor locale (Java) `GallerySaver.saveImage({data, root, folder, fileName, time})`: salva in `Pictures/<root>/<cartella>` via MediaStore, con date crescenti. Collegato in `package.json` come `file:plugins/gallery-saver`.
- `scripts/android-setup.mjs` — da eseguire dopo `npx cap sync android`: nome sotto l'icona (da `appName`), colori delle barre di sistema, splash di Android 12+ (sfondo bianco, `assets/android/splash_icon.png`).
- Logo: beuta da laboratorio con la L e una scintilla (IA), chiara su verde scuro `#23584A` (proposta «I6», scelta dall'utente). Sorgente `assets/logo-mark.svg`; `npm run logo` (serve Playwright) rigenera `assets/icon.png`, `assets/icon-foreground.png`, `assets/icon-background.png`, `www/logo.svg` e `assets/android/splash_icon.png`.
- `signing/debug.keystore` — keystore di debug fisso usato dal workflow (password `android`).
- `capacitor.config.json` — appName `ListLab`, appId `it.annunciopronto.app` (NON cambiarlo: è l'identità dell'app su Android, cambiandolo ListLab si installerebbe come app nuova invece di aggiornare quella esistente), `CapacitorHttp` attivo (le chiamate `fetch` all'API passano dal lato nativo, niente problemi CORS).
- `assets/icon.png`, `icon-foreground.png`, `icon-background.png` — icone 1024×1024 per `@capacitor/assets` (il primo piano viene inserito con un margine del 16,7%).
- La cartella `android/` NON è inclusa: va generata (vedi sotto).

## Obiettivo principale: produrre l'APK installabile
1. Verifica i prerequisiti e, se mancano, spiega all'utente come installarli (non installare software di sistema senza chiedere):
   - Node.js 20 o più recente (`node -v`)
   - JDK 21 (`java -version`); Android Studio include un JDK: su Windows/macOS puoi usare quello impostando `JAVA_HOME`.
   - Android SDK (si installa con Android Studio); imposta `ANDROID_HOME` (o crea `android/local.properties` con `sdk.dir=...`).
2. `npm install`
3. `npx cap add android` (solo la prima volta)
4. `npm run icons` (genera le icone dell'app da `assets/icon.png`)
5. `npx cap sync android` e poi `node scripts/android-setup.mjs`
6. Compila: `cd android && ./gradlew assembleDebug` (su Windows `gradlew.bat assembleDebug`)
7. L'APK è in `android/app/build/outputs/apk/debug/app-debug.apk`. Copialo in una cartella facile da trovare (es. la cartella del progetto come `ListLab.apk`) e spiega all'utente come installarlo:
   - collegare il telefono via USB con "Debug USB" attivo ed eseguire `adb install -r ListLab.apk`, oppure
   - mandarsi il file (Google Drive, Telegram, email) e aprirlo sul telefono, consentendo "Installa app sconosciute" quando Android lo chiede.

Se la versione 7 di Capacitor non è più l'ultima, va bene restare sulla 7; aggiorna solo se la compilazione lo richiede, e sempre tutti i pacchetti `@capacitor/*` insieme.

## Permessi Android
- Fotocamera e galleria passano dal selettore file della WebView: non servono permessi extra.
- «Salva nel telefono» usa il plugin `GallerySaver` (MediaStore, nessun permesso da Android 10; fino ad Android 9 chiede il permesso di scrittura) e salva in `Pictures/ListLab/<cartella>` (`root` = `APP_NAME`). Se il plugin manca, ripiega su `Filesystem` in Documenti/ListLab.
- `@capacitor/haptics` aggiunge il permesso VIBRATE (nessuna richiesta all'utente).
- Fotocamera con la bolla (Misure dalle foto): `scripts/android-setup.mjs` aggiunge `android.permission.CAMERA` (e `uses-feature camera` non obbligatoria) al manifest; il permesso viene chiesto all'utente al primo uso. camera-preview resta alla 7.x (la 8 richiede Capacitor 8).
- `Filesystem` scrive nella cache per «Condividi tutte» e «Scarica ZIP».
- File sempre nell'ordine della griglia: `01-copertina.jpg`, `02.jpg`, … Cartella = titolo dell'annuncio, oppure «Annuncio AAAA-MM-GG HH.MM».

## Plugin senza bundler
`window.Capacitor` arriva dal ponte nativo: espone i plugin in `Capacitor.Plugins.Nome` e NON ha `registerPlugin` (che esiste solo importando `@capacitor/core` con un bundler). In `app.js` i plugin si prendono con `plugin("Nome")`, che restituisce `null` se mancano: un plugin assente non deve mai fermare l'app.

## Compilazione su GitHub
`.github/workflows/build-apk.yml` («Compila APK») parte a ogni push su qualsiasi ramo (e a mano). Link: `https://github.com/pgiovanniisaia-spec/annuncio-pronto/releases/download/build-<numero>/ListLab.apk`. Le build dei rami diversi da `main` (es. `nuova-interfaccia`) escono come pre-release col nome del ramo e non diventano l'«ultima versione».

## Firma dell'APK
Il workflow mette in `~/.android/debug.keystore` il secret `DEBUG_KEYSTORE_BASE64` se esiste, altrimenti `signing/debug.keystore` (password `android`, alias `androiddebugkey`): tutte le build hanno la stessa firma e si installano sopra le precedenti. Non cambiare questo keystore, o l'utente dovrà disinstallare l'app.

## Splash
`@capacitor/splash-screen`: splash nativa bianca col logo, nascosta da `app.js` appena la pagina è pronta (massimo 1,5 s, `capacitor.config.json`). Poi la splash in pagina (`#splash`) anima il logo e si dissolve. Le icone si generano con `npm run icons` (splash bianca).

## Prova nel browser
`npm run serve` e apri http://localhost:8080 — la sistemazione foto funziona; condividi/salva scaricano i file.

## Regole
- Non inserire mai una chiave API nel codice o nei commit. L'utente la inserisce in Impostazioni dentro l'app (salvata in `localStorage` sul telefono).
- Modelli usati: `claude-haiku-5-5` (Veloce) e `claude-sonnet-5-5` (Più accurato). Se l'API risponde 404 sul modello, cerca il nome corrente su docs.claude.com e aggiornalo in `www/index.html`.
- Mantieni l'app senza bundler, a meno che l'utente non chieda funzioni che lo richiedono.
- Dopo ogni modifica a `www/`, ricorda `npx cap sync android` prima di ricompilare.

## Idee per i prossimi passi (se l'utente le chiede)
- Rimozione completa dello sfondo sul telefono (modello di segmentazione, es. MediaPipe o ONNX Runtime Web incluso nell'app).
- APK firmato per release (`assembleRelease` con keystore) o pubblicazione sul Play Store.

## Flusso a tre passi (ramo nuova-interfaccia)
- Carica: solo foto e dati dell'articolo, poi il pulsante «Pronto» porta a Foto. Qui NON si scrive più l'annuncio.
- Foto: tipo di copertina e copertina; in fondo «Avanti: scrivi la descrizione».
- Descrizione: modello del venditore, tono, pulsante `go` («Scrivi l'annuncio») e risultato (`resText`). Se c'è il modello (`ll_desc_template`), `buildPrompt` impone a Claude di copiarlo riga per riga; senza modello vale lo stile standard.

## Velocità, sottofondo e «Salva articolo»
- `plugins/keep-alive/` — plugin locale (Java) `KeepAlive.start({text})` / `stop()`: servizio in primo piano (`dataSync`) con notifica e wake lock (max 30 min), WebView a priorità alta e timer accesi. `www/keepalive.js` avvolge `fetch`: lo accende a ogni chiamata a api.anthropic.com / api.openai.com e lo spegne 10 s dopo l'ultima. `LLKeep.run(promessa)` per lavori lunghi senza rete. Android 13+ chiede il permesso notifiche al primo uso.
- Impostazioni → AI: «Controllo del regista dopo lo scatto» (`ap_director_check`, spento): se spento, `director-ui.js` salta `D.check` e mostra «Pronta: guardala tu».
- «Salva articolo» (`finishArticle` in app.js): pulsante in fondo a Carica (`finishHome`) e riquadro «Articolo in corso» in Magazzino (`finishStock`). Aspetta le foto, salva in Magazzino e in Archivio, annulla il servizio guidato e svuota tutto (`clearArticle`). Se la descrizione sta arrivando, chiude appena è pronta (`S.finishAfter`).
- Misure: visibili per Abbigliamento e Capispalla (non Scarpe); «Avanti» della tastiera passa al campo successivo.
- Archivio (`archive.js`, scheda `tab-box`): solo le foto fatte con l'AI (`aiNative` + edit "ai") e la descrizione così com'è; pulsanti «Scarica foto AI» (GallerySaver in Pictures/ListLab/<titolo>), «Copia descrizione», «Elimina».
- Copertina in SOTTOFONDO (`createCover` → `directorAuto` in app.js): niente finestra del regista; brief → 1 scatto → controllo solo se `ap_director_check`; massimo 2 lavori insieme (`coverSlot`). L'articolo entra subito nella scatola con `status: "working"` e `step` (`LLArchive.touch`), la foto arriva con `LLArchive.addCover` (prima posizione); se l'articolo è ancora aperto (`S.archId` uguale) diventa anche la copertina in Carica. Anche il servizio guidato usa `directorAuto`. `director-ui.js` (`flow.run`) resta per usi interattivi: ogni sessione ha un numero (`runSeq`) e le risposte di una sessione chiusa non toccano più lo schermo; mai `doShoot` senza prompt.
- Connessione interrotta (es. «Software caused connection abort»): `retryNet` in app.js ripete brief/scatto/controllo fino a 3 volte, aspettando che l'app torni aperta e online (`LLKeep.whenBack`). Il servizio KeepAlive resta acceso per tutta la copertina (`LLKeep.begin/end`) e parte senza aspettare il permesso notifiche (chiesto all'avvio con `requestPermissions`). In scatola, le copertine non riuscite hanno «Riprova la copertina» (`window.LLCoverRetry`, valido finché l'app non viene chiusa).
- Scheda misure (`sizechart.js`, `LLSizeChart.make`): immagine 3:4 disegnata sul telefono (niente AI) con sagoma del cappotto, frecce e cm. `updateSizeChart` in app.js la mette come ULTIMA foto (`it.sizeChart`, badge «Misure», `aiNative`) quando c'è almeno una misura e si rigenera a ogni modifica (`sizeChartSoon`, anche dopo nuove foto, cambio categoria, `setDetails`). Casella «Aggiungi la scheda misure alle foto» (`ll_size_chart`, attiva). Non va in Archivio (non è una foto AI).
- Foto modello con una PERSONA: `director-prompt.js` (FOTO MODELLO, caso A appeso / caso B indossato) e `LAVORI.cover` fanno decidere al regista: se in Image 2 c'è una persona, la copertina è il capo di Image 1 indossato da quella persona (stessa posa, sfondo, luce), senza gruccia. L'utente usa sue modelle.
- Fotocamera guidata con sagoma TOLTA (richiesta dell'utente): le foto si fanno con la fotocamera normale o dalla galleria; la fotocamera con la bolla resta solo per le «Misure dalle foto».
- Archivio: la scheda misure (`it.sizeChart`) va nella scatola dopo le foto AI (`chart: true`, file `NN-misure.jpg`), «Scarica foto» le salva insieme; `addCover` mette la copertina prima e lascia la scheda in fondo. «Copia titolo» in scatola e in Magazzino (`copytitle`, `api.copyText` / `window.LLCopy`), accanto a «Copia testo» che resta uguale.
- Misura aggiuntiva «Fondo (larghezza orlo)» (`mHem`, `MEASURES.hem`): nei campi, nella scheda misure (freccia in basso) e nel testo. Le misure ora valgono per tutte le categorie tranne Scarpe (`S.cat !== "Scarpe"`).
- VESTIBILITÀ (scheda Foto, riquadro «Vestibilità»): `fit.js` (`LLFit.compute`) calcola dalle misure, senza AI, taglia indicativa (petto ×2 − 14 cm di agio → IT), altezza ideale (manica ≈ 34% dell'altezza, 158–182 cm), dove arriva l'orlo su 160/170/180 cm, linea (spalle, fondo). «Crea foto vestibilità» (`createFitPhoto`) = lavoro in sottofondo come la copertina (`directorAuto` con `job.lavoro` = brief inglese di `LLFit`, nessuna foto modello): modella ideale inventata col capo addosso; la foto va in SECONDA posizione (`moveTo`) e in scatola (`addCover(id, blob, 1)`). Nella descrizione `buildPrompt` aggiunge la riga «Vestibilità indicativa: …» (e la nota sulla foto AI se `S.fitPhoto`). Sezione «FOTO VESTIBILITÀ» in `director-prompt.js`.
- Scheda misure v2: in alto il TITOLO dell'articolo per Vinted (`chartTitle()`: `S.text.titolo`, altrimenti tipo + marca + taglia; si rigenera quando arriva o si modifica il titolo) e sotto «Misure in cm, misurate a capo steso». Sagoma corto / medio / lungo (`CUTS` in `sizechart.js`): scelta in Carica sopra le misure (`#coatCut`, `S.cut`, si azzera a ogni articolo), altrimenti dedotta dalla Lunghezza (`LLSizeChart.guessCut`: <80 corto, ≤100 medio, >100 lungo).

## Copertina: Appeso / In piano / Indossato
- Scelta sopra «Crea copertina» (scheda Foto, `#coverStyle`), ricordata per categoria (`localStorage` `ll_cover_style_<categoria>`; `coverStyle()` / `setCoverStyle()` in app.js). La decide l'utente: il regista non la cambia (casi A appesa, B indossata, C in piano in `director-prompt.js`). `COVER_STYLES[stile].lavoro` va nel «Lavoro richiesto»; `createCover` fissa lo stile al momento del tocco.
- In piano (copertina e anche fronte/retro): `flatPromptProblem` è passato come `validate` a `director.brief`. Il prompt del fotografo deve descrivere la scena in positivo («Top-down flat lay photo…») e NON nominare mai hanger/hook/wall/mannequin/person, nemmeno per escluderli; altrimenti `callTool` ripete una volta con «ATTENZIONE». Nel controllo il regista boccia se compare una gruccia.
- Foto modello per tipo (`LLStyleRef`): ogni foto ha `uses` (`hang`/`flat`/`worn`), predefinita per tipo in `defaults` (IndexedDB `listlab-ref`); `get(use)`, `add(blob, def, use)`, `mount(host, use)`; Impostazioni mostra tre sezioni. Le foto salvate prima valgono per Appeso e Indossato. In piano: dalla foto modello solo luce e sfondo.

## Misure lette dalle foto (proposta e conferma)
- Carica → Dettagli → «Misure dalle foto» (`renderMshots`, `captureMshot` in app.js): 5 scatti con RUOLO (`LL_MEASURES.SHOTS`: `length`, `hem`, `pit`, `shoulders`, `sleeve` = chiavi di `MEASURES`), disegno del metro, fotocamera con la bolla o galleria; la foto diventa JPEG senza GPS e va a `readMeasure`. Stato (non le foto) in `localStorage` `ll_mshots`; non vanno tra le foto dell'annuncio.
- `readMeasure` (app.js): 1) `consegna_zona_metro` su foto ridotta a 1500 px (trovato, box, inclinata); 2) ritaglio della zona dalla foto originale (`:raw`), lato lungo max 1568 px; 3) `consegna_misura` {valore_cm, tipo letta|stimata|illeggibile, margine_cm, nota, inclinata, stima{tacche e bordo in px}} con il modello del regista (`READ_MODEL`). `checkMeasure`: stimata + foto inclinata (Claude o sensore > 10°) → «Rifai la foto dall'alto»; la stima viene ricalcolata dai pixel e il margine si allarga se serve (>5 cm → illeggibile); valore fuori `range` → illeggibile; arrotondamento a 0,5 cm.
- Proposta (`S.mprop`, `localStorage` `ll_mprop`): il valore NON entra nel campo finché non si conferma (✓) o si corregge a mano; badge «Letta» o «Stimata ±X cm», campo evidenziato, avviso `#measureHint`. Registro `ll_measure_log` (proposto, confermato, corretto). Descrizione, scheda misure e vestibilità usano solo i campi, quindi solo valori confermati, senza dire quali erano stimati. `measureBlock()` blocca la copia (Copia/Copia tutto, servizio guidato, Magazzino per l'articolo aperto) finché ci sono proposte. I dati di Carica (anche le misure confermate) si salvano subito nella bozza (`saveDraftFields`).
- Immagini a Claude: circa 1500 px (`aiImage`, regista, inquadratura, etichette); per le misure il ritaglio del metro a buona risoluzione.

## Gestione foto: originali, bozza, backup, costi
- Foto in entrata (Carica `cleanIncoming`, Misure dalle foto): JPEG → `LLImg.cleanJpeg` (SENZA ricomprimere: toglie APP1 Exif/XMP, APP13 IPTC e commenti, rimette solo l'orientamento in un APP1 minimo; pixel identici, ~1 ms); altri formati/HEIC → `LLImg.toJpeg` → JPEG dritto (EXIF orientamento applicato), lato max 4096, qualità 0,95, SENZA EXIF/GPS; HEIC/HEIF aperte con `vendor/heic2any.min.js` (MIT, include libheif LGPL; caricato solo quando la foto non si apre). È l'ORIGINALE (`rawFile`), mai sovrascritto: le versioni sistemate e AI sono collegate.
- Magazzino: `stock.savePhotos(id, finali, originali)` salva anche l'originale collegato (`<id>:o<n>`) per le foto sistemate o AI (`orderedVersions`); «Riapri» le ripristina (Originale e AI dall'originale).
- Bozza dell'articolo aperto in Carica (`saveDraft`/`restoreDraft`, IndexedDB `listlab-draft/files` + `localStorage` `ll_draft`): foto finali + originali, dati, testo; si salva da sola (`draftSoon` da `refresh()` e dagli input) e torna alla riapertura; `clearDraft` con Nuovo/Salva articolo. Le variabili della bozza sono dichiarate IN CIMA ad app.js (le usa `refresh()` all'avvio).
- `navigator.storage.persist()` all'avvio; Impostazioni → «Backup e spazio» mostra spazio usato e se è protetto.
- `backup.js` (`createBackup`): «Esporta tutto (ZIP)» = `listlab-backup.json` (localStorage `ap_*`/`ll_*` tranne `ap_key`/`ap_openai_key`) + tutte le foto degli archivi IndexedDB (stock, archive, ref, draft) in `files/`; ai JPEG `LLImg.stripJpegMeta` toglie APP1 (EXIF/XMP/GPS). Sul telefono scrittura a pezzi (`Filesystem.appendFile`) e condivisione; nel browser download. «Importa backup» unisce `ap_history`/`ll_archive` per id (vince il più recente), `ll_costs`, e rimette le foto; non tocca un servizio guidato in corso; poi ricarica l'app.
- Dopo un'esportazione: gli articoli venduti (`soldAt`, messo quando lo stato diventa Venduto) da più di 30 giorni ed esportati perdono le foto grandi (`stock.dropPhotosKeepData`): restano anteprima, dati e `archived` (data del backup).
- Costi AI per articolo: `claude-call.js` e `ai-images.js` mandano l'evento `ll-cost` ({provider, usd, tag}); app.js lo registra in `ll_costs` sotto `articleKey()` (= `S.archId`) o sotto `tag` (copertina e vestibilità in sottofondo passano `tag: artId` fino a director.brief/shoot/check). Il Magazzino salva `archId` nell'articolo e mostra «AI x $» e il dettaglio Claude/OpenAI.

## Servizio guidato TOLTO (dic. 2026)
- Richiesta dell'utente: «rimuovi il servizio guidato». Tolti `guided.js`, `quality.js`, la scaletta (Carica e Foto), i preset per categoria e il codice collegato in app.js (`directorRun`, `writeListing`, `replaceGrid`, regole/nota del guidato). Le misure dalle foto sono rimaste, in Carica.
- `migrateOldGuided` (all'avvio, una volta): se c'era un servizio guidato a metà (`ll_guided_v1` + IndexedDB `listlab`), le sue foto (AI comprese) e i dati passano in Carica, poi i vecchi dati vengono cancellati.
- Bozza: i DATI si salvano subito (`saveDraftFields`, anche senza foto), le FOTO dopo 1,5 s (`saveDraft`). `draftRestoring` parte vero: finché `restoreDraft` non ha finito, `refresh()` all'avvio non sovrascrive la bozza.

## Ottimizzazioni (dic. 2026)
- Foto in entrata: niente più doppia decodifica: i JPEG si puliscono senza ricomprimere (`cleanJpeg`), poi una sola decodifica ridotta per la griglia. Misurato: 6 foto da 12 MP con CPU 4× più lenta da 7,3 s a 2,8 s.
- Script caricati solo quando servono con `loadScript` in app.js: `director-ui.js` (`getFlow()`, solo per «Controllo regista» nel visualizzatore), `backup.js` (`getBackup()`, Esporta/Importa), già prima `vendor/jszip.min.js` e `vendor/heic2any.min.js`. JS caricato all'avvio da 342 KB (21 file) a 248 KB (17 file); CSS da 51 a 41 KB.
- Foto modello salvate: il controllo «si apre?» le decodifica in miniatura (`canOpen` con `resizeWidth: 32`).

## Impostazioni → «Credito e consumi»
- Riepilogo calcolato dall'app (`renderUsage` in app.js): Oggi / Questo mese / Mese scorso / Totale registrato, diviso Claude / OpenAI con il numero di chiamate, e i 3 articoli più costosi (titolo dal Magazzino via `archId`). Registro per giorno `ll_cost_days` (`addCostDay`, dall'evento `ll-cost`; la prima volta i costi per articolo di `ll_costs` vanno sul giorno della loro ultima chiamata).
- Limite mensile facoltativo (`ll_budget`): barra e avviso (`appToast`) una volta al mese quando si supera (`ll_budget_warned`).
- «Ricarica Claude» / «Ricarica OpenAI» e «Consumi su …» aprono le pagine ufficiali (`EXT`: platform.claude.com/spending/billing e /spending/api-usage — verificate; platform.openai.com/settings/organization/billing/overview e /usage) con `openExternal` (sul telefono `location.href` → Capacitor apre il browser). L'app non può ricaricare né leggere il saldo: serve una chiave admin che l'utente non ha.
