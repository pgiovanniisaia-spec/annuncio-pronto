# ListLab — come ottenere l'app sul telefono Android

ListLab è il nuovo nome di "Annuncio Pronto": si installa sopra la versione già presente, senza perdere chiave e storico.

## Cosa ti serve sul computer (una volta sola)
1. **Claude Code**, che hai già.
2. **Node.js**: scaricalo da nodejs.org (versione LTS).
3. **Android Studio**: scaricalo da developer.android.com/studio. Aprilo una volta e lascia che installi l'Android SDK.

## Creare l'app
1. Estrai questo zip in una cartella, per esempio `Documenti/annuncio-pronto`.
2. Apri il terminale in quella cartella e avvia `claude`.
3. Scrivi: **«Compila l'APK seguendo CLAUDE.md»**.
   Claude Code controlla cosa manca, ti guida e alla fine crea il file `ListLab.apk`.

## Installarla sul telefono
- Mandati il file `ListLab.apk`, per esempio con Google Drive, Telegram o una mail a te stesso.
- Aprilo dal telefono. Android ti chiede di consentire l'installazione da quella app: conferma.

## La chiave per le descrizioni
Le foto si sistemano anche senza internet. Per scrivere le descrizioni serve una chiave API di Anthropic:
1. Vai su console.anthropic.com, registrati e aggiungi un po' di credito (bastano 5 €).
2. Crea una chiave in "API Keys".
3. Nell'app tocca **Impostazioni** nella barra in basso, incollala e salva. Resta solo sul tuo telefono.

Costo indicativo: con "Veloce", meno di un centesimo per annuncio. Con "Più accurato", qualche centesimo.

## Le quattro schede
La barra in basso ha quattro schede. Le **Impostazioni** sono dietro l'ingranaggio ⚙️ in alto a destra.
1. **Carica** (gruccia) — il punto di partenza di ogni articolo: scegli **Foto + descrizione** oppure **Solo foto**,
   aggiungi le foto (galleria o fotocamera; le prime 5 sono le misure col metro) e compila i dettagli.
2. **Foto** — il tipo di copertina (Appeso / In piano / Indossato), la Copertina con AI, la vestibilità e i ritocchi.
3. **Descrizione** — il tuo modello di descrizione. Tocca **Usa l'esempio** e modificalo; le parole tra graffe
   ({marca}, {taglia}, {materiale}, {condizioni}, {misure}) vengono sostituite con i dati veri.
4. **Magazzino** — tutti gli articoli salvati con foto e stato (**Da pubblicare**, **Pubblicato**, **Venduto**).
   Tocca un articolo per cambiare lo stato, **Riapri** (torna in Carica con foto e testo), **Copia testo** o **Elimina**.

## Credito e consumi
In **Impostazioni → Credito e consumi** vedi quanto hai speso in AI oggi, questo mese, il mese scorso e in tutto (Claude e OpenAI separati) e quali articoli sono costati di più. **Ricarica Claude** e **Ricarica OpenAI** aprono la pagina di ricarica nel browser. Puoi anche scrivere un **limite mensile**: quando lo superi, l'app te lo dice.

## Foto al sicuro e backup
- Ogni foto che carichi (anche **HEIC** dell'iPhone) viene salvata come JPEG dritto **senza la posizione GPS**. L'originale non viene mai sovrascritto: le foto sistemate e quelle fatte con l'AI sono versioni a parte.
- Se chiudi l'app con un articolo aperto in **Carica**, alla riapertura lo ritrovi con foto, dati e testo.
- In **Impostazioni → Backup e spazio**: **Esporta tutto (ZIP)** salva in un unico file articoli, foto, Archivio, foto modello e impostazioni (senza chiavi API e senza GPS). Su un altro telefono usa **Importa backup**, poi reinserisci le chiavi.
- Dopo ogni esportazione, gli articoli **venduti da più di 30 giorni** tengono solo anteprima e dati: le foto grandi restano nel file di backup.
- In **Magazzino** vedi quanto è costato ogni articolo in AI (Claude + OpenAI).

## Misure dalle foto (le prime 5 foto)
Carica le foto sempre in quest'ordine: **foto 1** lunghezza totale, **2** larghezza del fondo, **3** ascella-ascella, **4** larghezza spalle, **5** lunghezza manica, tutte col metro sul capo steso. Dalla **foto 6** in poi: fronte (è la **copertina**, anche per la copertina AI), retro, dettagli, etichette. Claude legge il metro di ogni foto in base alla posizione (se sposti le foto conta il nuovo ordine) e ti propone la misura in **Carica → Dettagli**: «Letta» oppure «Stimata ±X cm» (se il metro non arrivava fino in fondo). Se una foto non mostra un metro o sembra un'altra misura te lo dice e non scrive niente. Tocca **✓** se è giusta o scrivi il valore corretto. Finché non confermi, la misura non va nell'annuncio e l'annuncio non si copia. «Copia misure» copia le misure confermate, pronte per il campo «Dimensioni» di Vestiaire Collective. Se un articolo non ha le foto misure, togli la spunta «Le prime 5 foto sono le misure col metro».


Servono due chiavi, da inserire in **Impostazioni**: quella di **Anthropic** (testo, etichette, controllo dell'inquadratura) e quella di **OpenAI** (copertina e pulizia dello sfondo). Senza la chiave OpenAI puoi usare «Solo sistemazione locale», che è gratuita.

## Copertina con AI: Regista + Fotografo
Nella scheda **Foto** scegli il **tipo di copertina** e tocca **Crea copertina**:
- **Appeso**: su gruccia contro un muro chiaro;
- **In piano**: steso su una superficie chiara, visto dall'alto, senza gruccia (dalla foto modello si prendono solo luce e sfondo);
- **Indossato**: addosso alla persona della tua foto modello, o a una modella realistica.
La scelta resta ricordata per ogni categoria. Ogni tipo ha la sua foto modello (Impostazioni → Stile copertina).
1. 🎬 Il **regista** (Claude) studia il capo e la tua foto modello e prepara le istruzioni.
2. Ti mostra la **Sintesi del lavoro**: cosa ha visto, cosa farà il fotografo, cosa controllerà e il costo stimato.
   - **Procedi**: parte lo scatto (è l'unico pulsante che spende su OpenAI).
   - **Correggi**: scrivi cosa cambiare (es. «gruccia di legno», «più spazio sopra») e il regista aggiorna la sintesi, senza costi OpenAI.
   - **Annulla**: non succede nulla.
3. 📷 Il **fotografo** (OpenAI) fa **uno** scatto dalla foto originale.
4. 🎬 Il regista controlla il risultato voce per voce (✓/✗). Scegli **Usa questa**, **Riprova con correzione** (nuova conferma, sempre una sola foto) o **Tieni l'originale**.
5. Alla fine vedi il riepilogo con il costo reale, diviso tra Claude e OpenAI.

Se il regista risponde in modo incompleto, ListLab ripete da solo la richiesta (una volta). Se non funziona ancora, vedi «Il regista non ha risposto correttamente. Tocca Riprova»: non viene addebitato nessuno scatto OpenAI.

In **Impostazioni** trovi lo **Stile copertina** (carica una o più foto modello e scegli la predefinita), il modello del regista e «Chiedi conferma prima di ogni copertina».

Costo indicativo per copertina: circa **0,25 $** (regista circa 0,04 $ per brief e controllo, fotografo circa 0,21 $ per uno scatto in qualità Alta). Ogni «Riprova» aggiunge circa 0,23 $.

**Gratis con ChatGPT**: nel visualizzatore tocca «Modifica con l'app ChatGPT». La foto originale va a ChatGPT e il prompt preparato dal regista viene copiato: incollalo, salva il risultato e torna su ListLab con «Importa risultato».

## Come si usa
La barra in basso ha tre schede: **AI**, **Home** e **Impostazioni**. L'app si apre su Home.

1. In **Home** aggiungi o scatta fino a 20 foto: si sistemano subito.
   - **Tocca** una foto per vederla a schermo intero: zoom con due dita o doppio tocco, scorri a destra e sinistra, confronta «Originale / Sistemata», ruota o elimina. Chiudi con ✕, col tasto indietro o trascinando verso il basso.
   - **Tieni premuta** una foto: senti una piccola vibrazione. Se lasci, si apre grande; se invece la **trascini**, cambi l'ordine. La prima è sempre la copertina.
   - L'**occhio** mostra l'originale nella griglia, ↻ ruota, × toglie.
2. Nella scheda **AI** scegli una o più foto e applica:
   - **Sistemazione automatica** (luce, colori, sfondo chiaro);
   - **Ritaglio intelligente** (Claude trova il capo e lo centra; serve la chiave API);
   - **Raddrizza** (rotazione fine fino a ±10°).
   Le foto modificate tornano in Home con il segno ✦. «Modifica con AI (OpenAI)» arriva nel prossimo aggiornamento.
3. Scegli la categoria e inserisci marca, taglia e condizioni.
4. Tocca **Scrivi l'annuncio**. Le prime 5 foto vengono anche ritagliate meglio attorno al capo.
5. Le foto, nell'ordine dell'annuncio (01-copertina.jpg = la foto 6, poi le altre, le 5 foto misure in fondo):
   - **Condividi tutte**: mandale direttamente a Vinted.
   - **Salva nel telefono**: finiscono nella Galleria, in Immagini › ListLab › (titolo dell'annuncio).
   - **Scarica ZIP**: un unico file da mandare dove vuoi.
6. Usa **Copia tutto** e incolla il testo nell'annuncio.

La chiave API si inserisce nella scheda **Impostazioni**.
