# BrainTrack

Strumento personale di supporto al monitoraggio del paziente neuro-rianimatorio: inserimento dei parametri veri giorno per giorno (GHOST-CAP, GCS e pupille, BIS, Doppler transcranico), quadro d'ingresso con scale di gravità calcolate (GCS-P, Rotterdam, ICH score), **punteggi guidati** (RASS, CPOT, GCS, Hunt-Hess, WFNS, Fisher modificato, Marshall, Rotterdam, ICH score, ASPECTS) con definizioni, scelta a un clic e link a immagini, **monitoraggio ad alta densità** (ICP, pressione arteriosa, PRx, CPPopt, CO2Rx e dose di ICP in un unico grafico, con mappe di calore e soglie di letteratura), trend con fasce di riferimento, elenco «da guardare» con soglie e fonti, calcoli (CPP, Vm, PI, Lindegaard, gradiente PaCO2−EtCO2), PV index e letteratura su ogni elemento. I riferimenti sono cercati su PubMed e rimandano alla loro scheda.

Non è un dispositivo medico, non è validato e non sostituisce il giudizio clinico. Nessuna soglia modifica da sola una terapia: l'app segnala e mostra le fonti.

## Privacy

I dati restano nel browser del dispositivo in uso. I pazienti sono identificati solo da un codice fittizio e **non si salvano date di calendario**, solo il numero di giornata di ricovero e l'ora. Non esistono campi di testo libero: solo numeri e scelte da elenco; l'importazione scarta qualsiasi testo e trasforma in giornate le eventuali date vere di un file. L'unico dato temporale reale è l'ora dell'ultima modifica di ogni misura, con una sigla operatore facoltativa che scegli tu. Non inserire nomi, iniziali, date di nascita, numeri di cartella o di letto.

Tre modi per tenere e spostare i dati (scheda **Archivio**):

1. **Su questo dispositivo**, nel browser, anche senza rete.
2. **In un file**: «Salva tutti i casi» e «Importa file». All'import i casi si uniscono misura per misura (vale la modifica più recente), senza duplicati e senza far riapparire misure eliminate; «Annulla ultimo import» ripristina lo stato precedente. Su telefono il salvataggio apre il menu «Condividi». Il file va inviato solo con canali approvati dall'ospedale.
3. **Archivio online cifrato (facoltativo, spento di default)**: un repository GitHub **privato** dove i dati arrivano già cifrati nel browser (AES-256-GCM, chiave derivata dalla passphrase con PBKDF2, 310.000 iterazioni). GitHub vede solo file illeggibili. La passphrase non lascia mai il dispositivo e, se la perdi, i dati cifrati non si recuperano. L'app rifiuta di collegarsi a un repository pubblico. Serve un token a granularità fine limitato a quel repository con il solo permesso «Contents: Read and write». Per eliminare un caso dall'archivio online, eliminalo dall'app mentre è collegato.

Senza backup né archivio online, cancellando i dati del browser o cambiando dispositivo i casi si perdono. Su iPhone l'app installata e Safari hanno archivi dati separati.

## Come si usa

- Telefono: apri l'indirizzo dell'app e scegli «Aggiungi a schermata Home» (Android: «Installa app»); poi funziona anche senza rete.
- Computer: apri l'indirizzo dell'app nel browser (Chrome, Edge, Firefox, Safari recenti), oppure apri `index.html` dalla cartella.

Per iniziare: dalla **Mappa** crea il caso con un clic («Inizia da qui»: codice anonimo già proposto e patologia), poi segui i passi indicati in alto in ogni scheda (caso, ammissione, misure, panoramica). Dai nodi della mappa un pulsante porta direttamente al modulo dove inserire quei dati. L'indicatore del caso in uso è sempre visibile in intestazione.

Schede: **Mappa** (come si collegano fonti, calcoli e schermate), **Ammissione** (quadro d'ingresso e scale), **Trend** (casi, inserimento, grafici, registro; moduli GHOST-CAP ogni 6 ore, GCS e pupille, BIS, Doppler con stima di CPP e ICP, ONSD), **Cruscotto** (parametri veri, «da guardare», ultimi valori, monitoraggio ad alta densità, ICP accanto al TIL), **PV index** (bolo da DVE di 2 mL, salvataggio e media per giornata), **Onda ICP** (forma d'onda del Cerelink/Codman, anche 24 file orari insieme: pulsazione media, P1/P2/P3 classificati come nello schema didattico — normale, compliance ridotta, P1 e P2 fusi — con rapporto P2/P1 numerico e riferimenti della letteratura (sulle onde fuse stimato sui punti di svolta), marcatori correggibili, tabella per ora), **TIL** (TIL Basic giornaliero), **Letteratura**, **Archivio**. Il pulsante **i** accanto a ogni parametro apre metodica di misurazione, cut-off ed evidenza con le fonti. Link utili: `?demo` apre con un caso simulato, `?cxdemo` apre il monitoraggio ad alta densità già calcolato su dati simulati, `?wvdemo` apre l'onda ICP simulata con P2/P1, `?score=mfisher` apre un punteggio guidato, `?open=prx` apre direttamente la letteratura di un elemento.

## Struttura del repository

- `index.html`: pagina unica. `assets/`: `app.js` (mappa, cruscotto d'esempio, PV index, letteratura), `trend.js` e `charts.js` (inserimento, grafici, avvisi), `admission.js` (quadro d'ingresso), `store.js` (archivio locale, unione, import/export), `sync.js` (file, archivio online cifrato, installazione), `evidence.js` (pannello della letteratura), `data.js` (riferimenti ed evidenza, generato), `fonts/` (font con licenza OFL, incorporati: nessuna richiesta a servizi esterni).
- `sw.js`, `manifest.webmanifest`, icone: servono per installarla e usarla offline.
- `assets/hd.js`: monitoraggio ad alta densità nel Cruscotto. Legge i file dei monitor (colonne riconosciute da sole, date non salvate) e calcola CPP, PRx (30 medie da 10 s), CPPopt (finestra di 4 ore, parabola sulla curva PRx–CPP), dose di ICP per blocchi di 6 ore e CO2Rx (pipeline di Gritti 2025 e 2026) e, se c'è una colonna di temperatura, la tendenza a media oraria, in un unico grafico, con due mappe di calore (CO2Rx: ICP × EtCO2; PRx: CPP × ICP) e la tabella delle soglie. `assets/scores.js`: punteggi guidati. `assets/pv.js`: PV index da bolo con salvataggio. `assets/til.js`: TIL Basic giornaliero e confronto con l'ICP. `assets/wave.js`: lettura della forma d'onda, pulsazione media, picchi e P2/P1 (le pulsazioni si riconoscono dal massimo della derivata, le onde si mediano per blocchi di 30 s). I file di esempio del Cerelink sono tab separati con colonne Date, Time e ICP [mmHg]: onda a 100 Hz per file da un'ora (l'export dell'onda copre le ultime 24 ore), trend a 10 s con Alarm e Marker.
- `docs/Punteggi_e_fonti.md`: definizioni, fonti e link di ogni punteggio.
- `docs/Regole_da_guardare.md`: tutte le regole di avviso con soglie, testo e fonti, per la revisione.
- `tests/mock_github.py`: finto server GitHub per provare la sincronizzazione senza toccare GitHub.

## Verifiche automatiche

Dalla cartella del progetto: `python3 tests/mock_github.py 8766 &` e `python3 -m http.server 8765 &`, poi apri `http://localhost:8765/index.html?selftest=1&mock=http://127.0.0.1:8766`. In fondo alla pagina compare «n/n ok, 0 falliti». Le verifiche salvano e ripristinano l'archivio del browser, ma conviene eseguirle in locale e non sull'indirizzo che usi per lavorare.

## Fonti

Elenco completo nella scheda Letteratura e nel file `data.js`. Le soglie vanno lette alla fonte prima di essere usate in un lavoro.
