# TIL Basic: sotto-item e fonti

Il TIL Basic (0–4) è il livello massimo tra i sotto-item di terapia anti-ICP somministrati nella giornata; vale 0 se non ce n'è nessuno. L'app lo calcola spuntando i sotto-item nella scheda **TIL** e salva una voce al giorno (giornata di ricovero), senza date né testo libero. Nel Cruscotto l'ICP di ogni giornata si legge accanto al TIL.

Nel Cruscotto il TIL si legge soltanto: nel grafico ad alta densità una striscia sotto la dose di ICP mostra, per ogni giornata coperta dalla registrazione, il TIL Basic e la percentuale di tempo con ICP sopra la soglia scelta nella stessa giornata (dose del giorno e giornate parziali nella descrizione di ogni casella). Le giornate si allineano con quella indicata come inizio della registrazione.

Sotto-item e livelli sono quelli della Tabella 1 di [Bhattacharyay 2024](https://pubmed.ncbi.nlm.nih.gov/37795563/) (J Neurotrauma 41:887–909, ad accesso aperto), a sua volta tratta dai Common Data Elements 2011.

| Livello | Sotto-item |
| --- | --- |
| 1 · cure di base | Posizionamento (testa sollevata per l'ICP o posizione orizzontale per la CPP); sedazione a basse dosi (quella necessaria per la ventilazione) |
| 2 · lieve | Sedazione a dose più alta per l'ICP (senza burst suppression); drenaggio liquorale a basso volume (< 120 mL/24 h); fluid loading; vasopressori; ipocapnia lieve (PaCO2 35 – < 40 mmHg); mannitolo fino a 2 g/kg/24 h; ipertonica fino a 0,3 g/kg/24 h |
| 3 · moderato | Drenaggio liquorale ad alto volume (≥ 120 mL/24 h); ipocapnia moderata (PaCO2 30 – < 35); mannitolo > 2 g/kg/24 h; ipertonica > 0,3 g/kg/24 h; raffreddamento per l'ICP (≥ 35 °C) |
| 4 · estremo | Propofol ad alte dosi o barbiturici; ipocapnia intensa (PaCO2 < 30); ipotermia terapeutica (< 35 °C); intervento intracranico per lesione espansiva progressiva non programmata all'ingresso; craniectomia decompressiva |

Non sono punteggiati nel TIL Basic il blocco neuromuscolare e il controllo della febbre: valgono punti solo nel TIL a 38 punti. La craniectomia decompressiva eseguita come ultima risorsa per l'ipertensione refrattaria si conta nel giorno dell'intervento e in tutti i giorni successivi: l'app la riporta da sola nei giorni seguenti.

## Conversione dal TIL a 38 punti

Intervalli ottimizzati della Tabella 3 dello stesso articolo (con molta sovrapposizione, soprattutto tra 6 e 10): TIL24 1–2 → livello 1; 3–6 → livello 2; 7–8 → livello 3; 9 o più → livello 4.

## Come usarlo

- Il TIL Basic giornaliero o mediano è un sostituto accettabile del TIL a 38 punti quando la valutazione completa non è fattibile (copertura dell'informazione fino al 33%); il TIL Basic massimo ha un forte effetto tetto (17%) e non va usato al posto del TIL massimo.
- Le soglie per l'ipertensione endocranica refrattaria (TIL mediano ≥ 7,5, TIL massimo ≥ 14, TIL24 ≥ 9 per il controllo chirurgico) valgono per il TIL a 38 punti, non per il Basic.
- I dati di ICP non si interpretano senza la terapia somministrata: il TIL è un surrogato della fisiopatologia più sensibile dell'ICP.

## Altre fonti

- [Zuercher 2016](https://pubmed.ncbi.nlm.nih.gov/26866876/): affidabilità e validità del TIL.
- [Bhattacharyay 2025](https://pubmed.ncbi.nlm.nih.gov/39747195/): previsione del TIL Basic del giorno dopo.
