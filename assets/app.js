/* BrainTrack: mappa dei dati, ammissione, PV index e letteratura. */

(function(){
const BT=window.BT;
const REFS=BT.REFS,LIT=BT.LIT,AREAS=BT.AREAS;
const $=(s,r)=>(r||document).querySelector(s), $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const f=(v,d)=>v.toFixed(d).replace('.',',').replace('-','−');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* ---------- nodi dello schema ---------- */
const ST={script:['Già nei tuoi script','ok'],nuovo:['Da sviluppare','new'],dati:['Dato da recuperare','warn']};
const TABNAME={reparto:'Reparto',ammissione:'Ammissione',trend:'Trend',cruscotto:'Cruscotto',pvindex:'PV index'};
const NODES=[
/* fonti */
{id:'ingresso',col:'src',t:`Quadro d'ingresso`,sub:`patologia · territorio · TC · scale`,st:'nuovo',tab:'ammissione',
 lead:`Un modulo compilato una volta sola all'arrivo. Cambia in base alla patologia: TBI, SAH, ICH, ictus ischemico, altro.`,
 lt:'Cosa contiene',list:[`GCS e pupille sul territorio, con ora e indicazione intubato o sedato`,`Tempi: evento, arrivo, TC, ingresso in Neuro-ICU`,`Esame TC e scale della patologia`,`Sensori attivi: decidono quali moduli compaiono`]},
{id:'cerelink',col:'src',t:`Cerelink · ICP`,sub:`una lettura ogni 10 s`,st:'script',
 lead:`Export in testo con tabulazioni (colonne Data, Ora, ICP, Alarm, Marker): lo stesso che leggono già icp_trend.R e icp_analisi.R.`,
 lt:'Come lo trattiamo',list:[`ICP in mmHg, sei letture al minuto`,`I valori entrano come sono: nessuna correzione silenziosa. Gli artefatti si marcano, non si cancellano`],
 note:`Dal formato letto dagli script, l'export contiene solo l'ICP. Per PRx e CPP serve la pressione arteriosa sullo stesso orologio. Le colonne Alarm e Marker oggi non vengono usate: potrebbero portare allarmi ed eventi (zero, aspirazioni, drenaggio) direttamente sulla traccia.`},
{id:'monitor',col:'src',t:`Monitor al letto`,sub:`ABP · EtCO2 · SpO2 · temperatura`,st:'dati',tab:'trend',kind:'ghost',
 lead:`Serve la pressione arteriosa con la stessa risoluzione dell'ICP (10 s o meglio) e un orologio allineato a Cerelink. EtCO2, SpO2 e temperatura alimentano il controllo GHOST-CAP.`,
 note:`Da chiarire: da quale dispositivo si può esportare e in che formato. Va registrato anche il livello di zero del trasduttore arterioso (cuore o trago), perché cambia il valore di CPP.`},
{id:'nirs',col:'src',t:`NIRS · rSO2`,sub:`se disponibile`,st:'dati',
 lead:`Serve solo per il COx. Se in reparto non c'è, il modulo resta spento: l'app lo sa dai sensori attivi indicati all'ingresso.`},
{id:'letto',col:'src',t:`Inserimento al letto`,sub:`GCS · pupille · Doppler · PV index`,st:'nuovo',tab:'trend',kind:'gcs',
 lead:`Moduli rapidi per ciò che non esce da nessun monitor. Ogni valore ha data, ora e sigla dell'operatore, mai il nome.`,
 lt:'Cosa si inserisce',list:[`GCS in tre componenti (E, V, M), sedazione e RASS`,`Pupillometro: NPi e diametro a destra e sinistra, velocità di costrizione`,`Doppler transcranico: Vs, Vd, Vm per vaso e lato`,`PV index: volume del bolo, pressione basale e di picco`]},
{id:'emogas',col:'src',t:`Emogas e laboratorio`,sub:`glicemia · Hb · Na · PaCO2 · PaO2`,st:'nuovo',tab:'trend',kind:'ghost',
 lead:`All'inizio si inseriscono a mano, poi si valuta un import dall'emogas. Ogni valore porta la sua ora, così l'app sa quanto è fresco.`},
{id:'excel',col:'src',t:`Excel terapie`,sub:`estrazioni per la gestione dell'ICP`,st:'nuovo',
 lead:`Le tue estrazioni con le terapie fatte per l'ICP. Quando mi mandi un esempio mappo le colonne in un'unica tabella di eventi: tipo, farmaco o intervento, dose, inizio, fine.`},
{id:'centraline',col:'src',t:`Centraline di reparto`,sub:`CSV al minuto (Margherita3)`,st:'nuovo',
 lead:`File CSV in UTF-16 con un valore al minuto per parametro (Timestamp, Parametro, Sottotipo, Valore). L'app importa la pressione arteriosa media invasiva, l'EtCO2 e la temperatura vescicale; l'ICP del monitor allinea l'orologio con il Codman e, se il Codman non c'è, diventa l'ICP dei grafici (un valore al minuto, quindi LAx e non PRx).`,
 note:`Nel file di esempio non ci sono sodio, glicemia né terapie: i collegamenti tratteggiati con GHOST-CAP e TIL restano ipotesi.`},
/* calcoli */
{id:'gravita',col:'calc',t:`Gravità d'ingresso`,sub:`scale per patologia`,st:'nuovo',tab:'ammissione',
 lead:`Calcola le scale dai dati del quadro d'ingresso e le riassume in un'etichetta che resta visibile sul letto.`,
 lt:'Scale previste',list:[`TBI: Marshall, Rotterdam, GCS-P, modelli IMPACT e CRASH`,`SAH: Hunt-Hess, WFNS, Fisher modificato`,`ICH: ICH score`,`Ictus ischemico: NIHSS, ASPECTS`]},
{id:'dose',col:'calc',t:`CPP, tempo sopra soglia, dose`,sub:`ICP + ABP`,st:'nuovo',tab:'cruscotto',
 lead:`CPP = MAP − ICP, al minuto. Per l'ICP il tempo sopra soglia e la dose (area sopra la soglia, in mmHg·ore) per blocchi di 6 ore allineati all'orologio, con soglia a scelta tra 18, 22 e 25 mmHg: nel Cruscotto carichi i file dei monitor e li vedi nello stesso grafico di ICP, pressione, PRx e CO2Rx.`,
 note:`Soglia di ICP e target di CPP sono impostazioni per patologia: nella SAH e nella ICH non sono necessariamente quelle del TBI.`},
{id:'lundberg',col:'calc',t:`Onde di Lundberg A e B`,sub:`solo ICP`,st:'script',
 lead:`Onde B: filtro passa-banda 0,5–2 cicli/min, ampiezza per epoche da 10 minuti e test di ritmicità. Onde A: episodi di ICP elevato e sostenuto.`,
 note:`Con letture a 10 s le onde C non sono valutabili. Con la forma d'onda ad alta frequenza si potrebbero aggiungere ampiezza del polso e RAP.`},
{id:'prx',col:'calc',t:`PRx e CPPopt`,sub:`ICP + ABP`,st:'nuovo',tab:'cruscotto',
 lead:`Il PRx è la correlazione mobile tra pressione arteriosa media e ICP. Valori positivi: l'ICP segue la pressione, autoregolazione alterata. Valori attorno a zero o negativi: reattività conservata. Il CPPopt è il CPP a cui il PRx è più basso, cercato su una finestra di alcune ore.`,
 lt:'Come lo calcoliamo',list:[`Nell'app: 30 medie consecutive a 10 s (5 minuti), un valore al minuto; CPPopt pesato su 36 finestre fino a 8 ore (algoritmo di Cambridge) e, accanto, sulle sole ultime 4 ore; fascia ± 5 mmHg, limiti di reattività e confronto con il CO2Rx`,`Soglie di letteratura tra 0,05 e 0,25: indicazioni, non cut-off assoluti`,`Uscite: andamento, % di tempo con PRx > 0,25, curva PRx-CPP, CPPopt, distanza CPP − CPPopt, limiti di autoregolazione`],
 note:`Dipende dalla qualità dell'ABP e dall'allineamento degli orologi. I segmenti con artefatti o con drenaggio aperto vanno esclusi prima della correlazione.`},
{id:'lax',col:'calc',t:`LAx e CPPopt (dati al minuto)`,sub:`ICP + ABP a 1 minuto`,st:'nuovo',tab:'cruscotto',
 lead:`Il LAx è la correlazione mobile tra medie di 1 minuto di ICP e pressione arteriosa media. Serve quando la pressione arriva a un valore al minuto (file delle centraline) e il PRx a 10 secondi non si può calcolare. Si legge come il PRx, ma è meno preciso e non ha soglie validate.`,
 lt:'Come lo calcoliamo',list:[`Nell'app: medie di 1 minuto, finestra di 20 minuti (come il LPRx di CENTER-TBI), un valore al minuto; CPPopt come media pesata di curve su più finestre (LAx da 3 a 120 minuti, dati da 1 a 24 ore, come in Depreitere 2014), con fascia ± 5 mmHg, limiti di reattività e confronto con il CO2Rx`,`Nessuna soglia validata: le zone del PRx sono mostrate solo per confronto`,`Uscite: andamento, mediana, curva LAx-CPP, CPPopt e mappa CPP × ICP, come per il PRx`],
 note:`Limiti: discrimina l'esito meno del PRx, la finestra non è standardizzata (da 3 a 120 minuti in letteratura), la formula del peso del CPPopt non è pubblicata e i criteri di accettazione sono quelli del PRx, non è noto se il valore al minuto del monitor sia una media. Studi sul trauma cranico, indice esplorativo.`},
{id:'co2rx',col:'calc',t:`CO2Rx`,sub:`ICP + EtCO2`,st:'nuovo',tab:'cruscotto',
 lead:`Correlazione mobile tra ICP ed EtCO2 su 60 minuti: positiva se l'ICP segue la CO2 (reattività alla CO2 conservata), vicina a zero o negativa se è alterata. Nel Cruscotto carichi i file di ICP ed EtCO2 e vedi andamento, mappa ICP × EtCO2 e valutazione.`,
 lt:'Come lo calcoliamo',list:[`Dati a circa 5 minuti ricampionati al minuto, media mobile di 10 minuti, finestra di 60 minuti`,`Soglie di letteratura: 0,28 (Gritti 2025) e ≈ 0,25 (Gritti 2026)`,`Uscite: andamento, % di tempo sopra soglia, mediana e IQR, mappa ICP × EtCO2 e sintesi per giornata nei trend`,`Curva CO2Rx–CPP sullo stesso asse del CPPopt: CPP al massimo, fascia ± 5 mmHg e CPP con CO2Rx da 0,25 in su (uso esplorativo)`],
 note:`Indice esplorativo, non validato prospetticamente. Serve l'EtCO2 oltre all'ICP: con la sola pressione arteriosa si calcola il PRx, non il CO2Rx.`},
{id:'cox',col:'calc',t:`COx e Mx`,sub:`NIRS o Doppler + ABP`,st:'dati',
 lead:`Stessa logica del PRx con segnali diversi: il COx correla rSO2 (NIRS) e pressione arteriosa media, il Mx correla la velocità media di flusso al Doppler e la pressione.`,
 note:`Il Mx richiede una registrazione Doppler continua, non la misura puntuale di routine. Senza NIRS e senza registrazioni continue il modulo non serve.`},
{id:'pvi',col:'calc',t:`PV index`,sub:`bolo + ICP`,st:'nuovo',tab:'pvindex',
 lead:`Dal bolo di volume: PVI = ΔV / log10(Pp / P0), con P0 ICP basale e Pp picco dopo il bolo. Da qui si ricavano elastanza e compliance. Lo schema interattivo è nella scheda «PV index».`,
 note:`Con letture a 10 s il picco dopo il bolo può sfuggire. Servono i valori al secondo oppure il picco letto sul monitor e inserito a mano.`},
{id:'p2p1',col:'calc',t:`P2/P1 · onda ICP`,sub:`forma d'onda Codman`,st:'nuovo',tab:'onda',
 lead:`Dalla forma d'onda dell'ICP si ricavano i picchi della pulsazione (P1, P2, P3) e il rapporto P2/P1, indice di compliance intracranica: sotto 1 normale, da 1,2 in su compliance ridotta nelle soglie della letteratura. Nella scheda «Onda ICP» carichi il file del Codman e correggi i marcatori a mano.`,
 note:`Le soglie vengono da studi con sensore non invasivo: sulla forma d'onda invasiva sono un'estensione. Servono campioni a 25 Hz o più.`},
{id:'tcd',col:'calc',t:`Indici Doppler`,sub:`Vs · Vd · Vm`,st:'nuovo',
 lead:`Da velocità sistolica, diastolica e media: indice di pulsatilità PI = (Vs − Vd) / Vm, indice di resistenza, rapporto di Lindegaard (ACM / ACI extracranica) per il vasospasmo, asimmetria tra i lati.`,
 lt:'Come lo trattiamo',list:[`Ogni misura è legata a vaso, lato e profondità`,`Andamento nel tempo per vaso, non solo l'ultimo valore`,`Lindegaard resta il riferimento nella SAH (soglie classiche 3 e 6)`]},
{id:'neuro',col:'calc',t:`GCS, pupille, NPi`,sub:`esame neurologico`,st:'nuovo',
 lead:`GCS in componenti, con indicazione di sedazione o intubazione, e punteggio motorio a parte. Pupillometria: NPi destra e sinistra (scala 0–5, sotto 3 anomalo), diametro, velocità di costrizione, latenza, asimmetria.`,
 note:`Il tuo capitolo sulla pupillometria ha già riferimenti da riusare.`},
{id:'ghost',col:'calc',t:`GHOST-CAP`,sub:`controllo sistemico`,st:'nuovo',tab:'cruscotto',
 lead:`Otto fattori sistemici che possono peggiorare il quadro cerebrale: glucosio, emoglobina, ossigeno, sodio, temperatura, comfort, pressione arteriosa, CO2. Per ciascuno un semaforo con ultimo valore ed età del dato.`,
 lt:'Da dove arrivano i dati',list:[`Glicemia, emoglobina, sodio: emogas e laboratorio`,`Ossigenazione: SpO2 e PaO2`,`Temperatura: monitor`,`Comfort: RASS e dolore, più sedazione e analgesia dalle terapie`,`Pressione arteriosa: MAP e CPP`,`CO2: PaCO2 e gradiente EtCO2-PaCO2`],
 note:`GHOST-CAP è un acronimo mnemonico (editoriale di Taccone e coll., 2020), non uno studio con soglie validate. Nell'app gli intervalli sono modificabili e si fissano con il protocollo del reparto.`},
{id:'til',col:'calc',t:`Intensità delle terapie`,sub:`TIL`,st:'nuovo',
 lead:`Dalle estrazioni Excel si ricostruiscono gli eventi per ora e un punteggio di intensità (Therapy Intensity Level). Serve a leggere ICP e terapia insieme: un ICP buono con terapia massimale non descrive un paziente stabile. Nel Cruscotto il TIL di ogni giornata compare sotto la dose di ICP, sullo stesso asse del tempo.`},
/* schermate */
{id:'v_amm',col:'scr',t:`Ammissione`,sub:`scheda unica per patologia`,st:'nuovo',tab:'ammissione',
 lead:`Il quadro iniziale: dati comuni più i campi della patologia scelta. In alto resta un'etichetta di gravità, per esempio «TBI · Marshall III · GCS territorio 6».`},
{id:'v_pan',col:'scr',t:`Panoramica`,sub:`il letto in una schermata`,st:'nuovo',tab:'cruscotto',
 lead:`Per il giro visite: valori attuali di ICP, MAP, CPP, PRx ed EtCO2, ultime 24 ore, semaforo GHOST-CAP, ultimi esami ed etichetta di gravità.`},
{id:'v_trac',col:'scr',t:`Traccia`,sub:`multi-segnale con eventi`,st:'nuovo',
 lead:`ICP, MAP, CPP e PRx con cursore comune e fasce colorate sopra soglia. Eventi e terapie sulla stessa linea del tempo. Zoom da 6 ore a tutto il ricovero.`},
{id:'v_aut',col:'scr',t:`Autoregolazione`,sub:`PRx, CPPopt, COx`,st:'nuovo',
 lead:`Andamento del PRx, o del LAx con dati al minuto (e di COx o Mx se disponibili), curva PRx-CPP con CPPopt, distanza dal CPPopt, % del tempo con autoregolazione alterata per giorno.`},
{id:'v_comp',col:'scr',t:`Compliance e onde`,sub:`onde A/B, dose, PV index`,st:'nuovo',tab:'pvindex',
 lead:`Onde A e B per blocchi, dose di ICP e serie dei PV index affiancata alla pressione del momento.`},
{id:'v_neu',col:'scr',t:`Neuro`,sub:`GCS, pupille, Doppler`,st:'nuovo',
 lead:`GCS nel tempo, pupille e NPi, Doppler per vaso con andamento di PI e Lindegaard.`},
{id:'v_gh',col:'scr',t:`GHOST-CAP`,sub:`otto tessere sistemiche`,st:'nuovo',tab:'cruscotto',
 lead:`Una tessera per fattore con valore, intervallo e freschezza del dato, più lo storico di ciascuno.`},
{id:'v_ter',col:'scr',t:`Terapie`,sub:`eventi e intensità`,st:'nuovo',
 lead:`Linea del tempo delle terapie per l'ICP e punteggio TIL per giorno, affiancati a ICP e PRx.`},
/* struttura dell'app (fuori dal grafo) */
{id:'reparto',col:'nav',t:`Reparto`,sub:`6 posti letto e archivio`,st:'nuovo',tab:'reparto',
 lead:`Pagina di apertura: la terapia intensiva disegnata, con 6 posti letto (numeri da 4 a 9). Ogni letto occupato mostra codice anonimo, patologia, ultimi ICP, CPP, PRx o LAx e GCS e quanti avvisi ci sono. A monitoraggio finito il paziente si toglie dal letto e passa tra gli archiviati.`,
 lt:'Cosa contiene',list:[`Un clic sul letto apre i dati del paziente`,`«Togli dal letto» con il motivo: il caso resta archiviato con tutti i dati`,`Pazienti archiviati: elenco, dati inseriti e ritorno a letto`]},
{id:'dati',col:'nav',t:`Dati`,sub:`import e qualità`,st:'nuovo',
 lead:`Qui si caricano i file e si controlla che i dati siano affidabili prima di calcolare qualsiasi indice. Ogni sorgente ha il suo adattatore e ogni valore conserva il file da cui arriva.`,
 lt:'Controlli di qualità',list:[`Copertura per ora e buchi nella registrazione`,`Scarto tra gli orologi dei dispositivi`,`Artefatti marcati (tosse, aspirazioni, zero), non cancellati`,`Stato del drenaggio EVD: con drenaggio aperto l'ICP non è confrontabile`,`Livello di zero del trasduttore arterioso e posizione della testa`]},
{id:'report',col:'nav',t:`Report e ricerca`,sub:`consegna ed export`,st:'nuovo',
 lead:`Consegna di turno in una pagina e riepilogo per paziente. Per la ricerca, un export anonimo pronto per R.`,
 lt:'Cosa contiene',list:[`Per paziente: % di tempo con PRx > 0,25, dose di ICP, CPPopt, TIL per giorno`,`Campi di esito (per esempio GOS-E) legati al ricovero`,`Export CSV senza identificativi diretti`]},
{id:'impost',col:'nav',t:`Impostazioni`,sub:`soglie e protocolli`,st:'nuovo',
 lead:`Tutto ciò che nell'app è un valore di default sta qui: le soglie le decide il reparto, non il codice.`,
 lt:'Cosa si imposta',list:[`Soglie di ICP e CPP per patologia`,`Intervalli GHOST-CAP e dopo quanto un dato diventa «vecchio»`,`Sensori attivi per letto`,`Mappatura delle colonne di ogni sorgente`,`Elenco delle terapie e loro punteggio di intensità`]}
];
const BY={}; NODES.forEach(n=>BY[n.id]=n);
const EDGES=[
 ['ingresso','gravita'],
 ['cerelink','co2rx'],['monitor','co2rx'],['co2rx','v_pan'],['co2rx','v_aut'],
 ['cerelink','dose'],['cerelink','lundberg'],['cerelink','prx'],['cerelink','pvi'],
 ['monitor','dose'],['monitor','prx'],['monitor','cox'],['monitor','ghost'],
 ['nirs','cox'],
 ['letto','cox'],['letto','pvi'],['letto','tcd'],['letto','neuro'],['letto','ghost'],
 ['emogas','ghost'],
 ['excel','til'],['excel','ghost'],
 ['centraline','ghost',1],['centraline','til',1],
 ['gravita','v_amm'],['gravita','v_pan'],
 ['dose','v_pan'],['dose','v_trac'],
 ['lundberg','v_trac'],['lundberg','v_comp'],
 ['prx','v_pan'],['prx','v_trac'],['prx','v_aut'],
 ['cerelink','lax'],['centraline','lax'],['lax','v_pan'],['lax','v_trac'],['lax','v_aut'],
 ['cox','v_aut'],
 ['pvi','v_comp'],['monitor','p2p1'],['p2p1','v_comp'],['p2p1','v_pan'],
 ['tcd','v_neu'],
 ['neuro','v_neu'],['neuro','v_pan'],
 ['ghost','v_gh'],['ghost','v_pan'],
 ['til','v_ter'],['til','v_trac'],['til','v_pan']
];
const UP={},DOWN={};
EDGES.forEach(function(e){(DOWN[e[0]]=DOWN[e[0]]||[]).push(e[1]);(UP[e[1]]=UP[e[1]]||[]).push(e[0]);});
function lineage(id){
  const s=new Set([id]);
  const walk=function(m,x){(m[x]||[]).forEach(function(y){if(!s.has(y)){s.add(y);walk(m,y);}});};
  walk(UP,id);walk(DOWN,id);return s;
}

/* ---------- letteratura: rendering (condiviso con evidence.js) ---------- */
const esc=BT.ui.esc,refA=BT.ui.refA,blockHtml=BT.ui.blockHtml,citLi=BT.ui.citLi;
function litHtml(id){return BT.ui.litHtml(id);}
var litArea='all',litQ='';
function renderLit(){
  $('#lit-areas').innerHTML=[['all','Tutto']].concat(AREAS.map(function(a){return [a[0],a[1]];})).concat([['par','Parametri del Trend']]).map(function(a){return `<button class="tg" data-area="${a[0]}" aria-pressed="${a[0]===litArea}">${a[1]}</button>`;}).join('');
  const q=litQ.trim().toLowerCase(); var out='';
  AREAS.forEach(function(a){
    if(litArea!=='all'&&litArea!==a[0])return;
    a[2].forEach(function(id){
      const n=BY[id];
      const blocks=(LIT[id]||[]).filter(function(b){return !q||(b.t+' '+n.t+' '+b.r.map(function(r){return REFS[r].cit;}).join(' ')).toLowerCase().indexOf(q)>=0;});
      if(!blocks.length)return;
      out+=`<section class="card litn"><div class="lh"><div><p class="eyebrow">${a[1]}</p><h3>${n.t}</h3></div><button class="chip" data-go="${id}" data-tab="mappa">Vedi nella mappa</button></div>${blocks.map(blockHtml).join('')}</section>`;
    });
  });
  if(litArea==='all'||litArea==='par'){
    Object.keys(BT.EV).forEach(function(k){
      const bl=BT.EV[k].filter(function(b){return !q||(b.t+' '+BT.EVNAMES[k]+' '+b.r.map(function(r){return REFS[r].cit;}).join(' ')).toLowerCase().indexOf(q)>=0;});
      if(!bl.length)return;
      const eg=k.indexOf('eeg_')===0;
      out+=`<section class="card litn"><div class="lh"><div><p class="eyebrow">${eg?'EEG dal BIS':'Parametri del Trend'}</p><h3>${BT.EVNAMES[k]}</h3></div><button class="chip" data-tab="${eg?'eeg':'trend'}">${eg?'Vai all\'EEG':'Vai ai trend'}</button></div>${bl.map(blockHtml).join('')}</section>`;
    });
  }
  $('#lit-list').innerHTML=out||'<p class="small">Nessun risultato per questa ricerca.</p>';
  const all=Object.keys(REFS).sort(function(x,y){return REFS[x].cit.localeCompare(REFS[y].cit);});
  $('#bib-sum').textContent='Bibliografia completa: '+all.length+' riferimenti, tutti verificati su PubMed';
  $('#bib-list').innerHTML=all.map(citLi).join('');
}
$('#lit-q').addEventListener('input',function(){litQ=this.value;renderLit();});
$('#lit-areas').addEventListener('click',function(e){const b=e.target.closest('[data-area]');if(b){litArea=b.dataset.area;renderLit();}});

/* ---------- mappa ---------- */
const map=$('#map'); let sel='prx'; const nodeEl={};
function nodeBtn(n){return `<button class="node" data-id="${n.id}" data-st="${n.st}"><i class="dot"></i><span class="nt">${n.t}</span><span class="ns">${n.sub}</span></button>`;}
function buildMap(){
  const c={src:[],calc:[],scr:[]};
  NODES.forEach(function(n){if(c[n.col])c[n.col].push(n);});
  map.innerHTML=`<svg class="edges" aria-hidden="true"></svg>
   <div class="col"><h3>Fonti</h3><div class="stack">${c.src.map(nodeBtn).join('')}</div></div>
   <div class="col"><h3>Calcoli</h3><div class="qc"><span class="qc-l">Pulizia e allineamento: orologi, griglia a 10 s, artefatti, stato del drenaggio</span><div class="stack">${c.calc.map(nodeBtn).join('')}</div></div></div>
   <div class="col"><h3>Schermate</h3><div class="stack">${c.scr.map(nodeBtn).join('')}</div></div>`;
  $$('.node',map).forEach(function(b){nodeEl[b.dataset.id]=b;});
}
function drawEdges(){
  const svg=$('.edges',map); if(!svg||getComputedStyle(svg).display==='none')return;
  const mr=map.getBoundingClientRect(); if(!mr.width)return;
  svg.setAttribute('viewBox','0 0 '+mr.width+' '+mr.height);
  let h='';
  EDGES.forEach(function(e){
    const A=nodeEl[e[0]].getBoundingClientRect(),B=nodeEl[e[1]].getBoundingClientRect();
    const x1=A.right-mr.left,y1=A.top+A.height/2-mr.top,x2=B.left-mr.left,y2=B.top+B.height/2-mr.top,dx=(x2-x1)*.5;
    h+=`<path data-a="${e[0]}" data-b="${e[1]}" class="edge${e[2]?' tent':''}" d="M${x1.toFixed(1)} ${y1.toFixed(1)} C${(x1+dx).toFixed(1)} ${y1.toFixed(1)} ${(x2-dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  });
  svg.innerHTML=h; applySel();
}
function applySel(){
  const inMap=nodeEl[sel]!==undefined;
  if(inMap){map.setAttribute('data-sel','1');}else{map.removeAttribute('data-sel');}
  const L=inMap?lineage(sel):new Set();
  Object.keys(nodeEl).forEach(function(id){
    const el=nodeEl[id]; el.classList.toggle('sel',id===sel);
    el.classList.toggle('on',inMap&&L.has(id)&&id!==sel);
    el.classList.toggle('dim',inMap&&!L.has(id));
  });
  $$('.edge',map).forEach(function(p){p.classList.toggle('on',inMap&&L.has(p.dataset.a)&&L.has(p.dataset.b));});
  $$('#sitemap .chip').forEach(function(c){c.classList.toggle('cur',c.dataset.go===sel);});
}
function chipsFor(ids){return `<div class="chips">${ids.map(function(i){return `<button class="chip" data-go="${i}">${BY[i].t}</button>`;}).join('')}</div>`;}
function renderDetail(id){
  const n=BY[id], names={src:'Fonte',calc:'Calcolo',scr:'Schermata',nav:'Struttura dell\'app'};
  const inc=UP[id]||[], out=DOWN[id]||[];
  let h=`<div><p class="eyebrow">${names[n.col]}</p><h2>${n.t}</h2><span class="pill ${ST[n.st][1]}">${ST[n.st][0]}</span><p class="lead">${n.lead}</p></div>`;
  if(n.list)h+=`<div class="dsec"><h4>${n.lt}</h4><ul>${n.list.map(function(x){return '<li>'+x+'</li>';}).join('')}</ul></div>`;
  if(inc.length)h+=`<div class="dsec"><h4>Riceve da</h4>${chipsFor(inc)}</div>`;
  if(out.length)h+=`<div class="dsec"><h4>Alimenta</h4>${chipsFor(out)}</div>`;
  if(n.note)h+=`<div class="note">${n.note}</div>`;
  if(n.tab)h+=`<div><button class="btn primary" data-tab="${n.tab}"${n.kind?` data-kind="${n.kind}"`:''}>${n.col==='src'?'Inserisci qui i dati →':'Apri la scheda «'+TABNAME[n.tab]+'»'}</button></div>`;
  h+=litHtml(id);
  $('#detail').innerHTML=h;
}
function select(id,scroll){
  sel=id; applySel(); renderDetail(id);
  if(scroll&&window.innerWidth<=1100){var d=$('#detail');if(d)d.scrollIntoView({block:'nearest',behavior:'smooth'});}
}
function buildSitemap(){
  const pat=['v_amm','v_pan','v_trac','v_aut','v_comp','v_neu','v_gh','v_ter'];
  const c=function(i){return `<button class="chip" data-go="${i}">${BY[i].t}</button>`;};
  $('#sitemap').innerHTML=`<h3>Navigazione dell'app</h3><div class="sm">${c('reparto')}<div class="sm-pat"><span class="eyebrow">Paziente</span><div class="sm-sub">${pat.map(c).join('')}</div></div>${c('dati')}${c('report')}${c('impost')}</div>`;
}
document.addEventListener('click',function(e){
  const g=e.target.closest('[data-go]'); if(g){if(g.dataset.tab)showTab(g.dataset.tab);select(g.dataset.go,!g.dataset.tab);return;}
  const nd=e.target.closest('.node'); if(nd){select(nd.dataset.id,true);return;}
  const t=e.target.closest('[data-tab]'); if(t){showTab(t.dataset.tab);}
});

/* ---------- ammissione ---------- */
const AMM={
 common:[
  ['Identificazione',[`Codice interno del ricovero, nessun nome`,`Età in anni, mai la data di nascita`,`Sesso`]],
  ['Tempi',[`Ora dell'evento`,`Ora di arrivo in ospedale`,`Ora della prima TC`,`Ora di ingresso in Neuro-ICU`]],
  ['Territorio',[`GCS sul territorio: E, V, M con l'ora`,`Intubato, sedato, curarizzato (sì/no)`,`Pupille: diametro e reattività`,`Pressione sistolica minima e SpO2 minima documentate`]],
  ['Ingresso in ospedale',[`GCS e pupille dopo stabilizzazione`,`Segni focali`,`Anticoagulanti e antiaggreganti`,`Comorbidità rilevanti`]],
  ['Procedure e sensori',[`Chirurgia (evacuazione, craniectomia decompressiva)`,`Drenaggio ventricolare esterno (EVD)`,`Sensore di ICP: tipo e sede`,`ABP, EtCO2, NIRS e altri sensori attivi`]]
 ],
 paths:{
  TBI:{label:'Trauma cranico',spec:[
    ['TC',[`Classificazione di Marshall (I–VI)`,`Rotterdam CT score`,`Cisterne basali e spostamento della linea mediana (mm)`,`Lesioni: ematoma epidurale e subdurale, contusioni, SAH traumatica, emoventricolo`]],
    ['Contesto',[`Meccanismo del trauma`,`Lesioni extracraniche (AIS o ISS)`,`Ipotensione e ipossia documentate`]],
    ['Laboratorio',[`Glicemia, emoglobina, piastrine, coagulazione`]]],
   scales:['Marshall','Rotterdam','GCS motorio','GCS-P','IMPACT','CRASH'],
   change:`Soglie di default per ICP e CPP del TBI. PRx e CPPopt in primo piano.`},
  SAH:{label:'Emorragia subaracnoidea',spec:[
    ['Gravità clinica',[`Hunt-Hess (1–5)`,`WFNS (1–5)`]],
    ['TC e angiografia',[`Fisher modificato (0–4)`,`Aneurisma: sede e dimensioni`,`Idrocefalo`]],
    ['Trattamento',[`Coiling o clipping, con l'ora`,`Risanguinamento`,`EVD`]],
    ['Tempi',[`Giorno dall'emorragia: guida il monitoraggio del vasospasmo`]]],
   scales:['Hunt-Hess','WFNS','Fisher modificato'],
   change:`Doppler (Lindegaard) e giorno dall'emorragia in primo piano. Il target di CPP lo decide il protocollo locale.`},
  ICH:{label:'Emorragia intracerebrale',spec:[
    ['TC',[`Volume dell'ematoma (ABC/2)`,`Estensione intraventricolare`,`Sede: profonda, lobare, sottotentoriale`]],
    ['Contesto',[`Anticoagulanti e reversal`,`Espansione dell'ematoma`,`Chirurgia`]]],
   scales:['ICH score (0–6)'],
   change:`Volume dell'ematoma e ICH score in evidenza. Controllo pressorio nella scheda sistemica.`},
  ISC:{label:'Ictus ischemico',spec:[
    ['Clinica e imaging',[`NIHSS`,`ASPECTS`,`Vaso occluso`,`Spostamento della linea mediana`]],
    ['Trattamento',[`Trombolisi, trombectomia e riperfusione (TICI)`,`Craniectomia decompressiva: decisione e ora`]]],
   scales:['NIHSS','ASPECTS'],
   change:`Spostamento della linea mediana e decisione sulla craniectomia in evidenza. ICP solo se monitorato.`},
  ALT:{label:'Altro',spec:[
    ['Causa',[`Anossico-ischemico dopo arresto cardiaco`,`Encefalite o meningite`,`Stato epilettico`,`Altro (testo libero)`]],
    ['Dati chiave',[`Tempo di no-flow e low-flow se arresto cardiaco`,`EEG e imaging disponibili`,`Sensori attivi`]]],
   scales:['Da definire insieme'],
   change:`I moduli compaiono in base ai sensori presenti. Le scale vanno definite caso per caso.`}
 }
};
let path='TBI';
function gEv(n){var m={'Identificazione':'design:ident','Tempi':'design:tempi','Procedure e sensori':'design:sensori','Dati chiave':'design:sensori','Causa':'design:alt','Territorio':'sc:ALL','Ingresso in ospedale':'sc:ALL'};var k=m[n]||'sc:'+path;return BT.evBtn(k);}
function grp(a){return a.map(function(g){return `<div class="grp"><h4>${g[0]} ${gEv(g[0])}</h4><ul>${g[1].map(function(x){return '<li>'+x+'</li>';}).join('')}</ul></div>`;}).join('');}
function renderAmm(){
  $('#pathsel').innerHTML=Object.keys(AMM.paths).map(function(k){return `<button data-p="${k}" aria-pressed="${k===path}">${AMM.paths[k].label}</button>`;}).join('');
  $('#amm-common').innerHTML=`<h3>Comuni a tutti ${BT.evBtn('sc:ALL')}</h3>${grp(AMM.common)}`;
  const p=AMM.paths[path];
  $('#amm-spec').innerHTML=`<h3>${p.label} ${BT.evBtn('sc:'+path)}</h3><div class="scales">${p.scales.map(function(s){return '<span class="scale">'+s+'</span>';}).join('')}</div>${grp(p.spec)}<div class="change"><b>Cosa cambia nelle schermate.</b> ${p.change}</div>`;
  const lb=(LIT.gravita||[]).filter(function(x){return x.p==='ALL'||x.p===path;});
  $('#amm-lit').innerHTML=`<h3>Letteratura: misurazione e cut-off</h3>${lb.map(blockHtml).join('')}${path==='ALT'?'<p class="small">Per le altre cause le scale vanno definite insieme, caso per caso.</p>':''}`;
}
$('#pathsel').addEventListener('click',function(e){const b=e.target.closest('[data-p]');if(b){path=b.dataset.p;renderAmm();}});

/* ---------- PV index ---------- */
const FLOW=[
 ['1 · Basale',`Si registra <code>P0</code>, l'ICP stabile prima del bolo, letto sul monitor.`],
 ['2 · Bolo',`Di solito 2 mL dalla DVE: si inserisce <code>ΔV</code> in mL e l'ora della manovra.`],
 ['3 · Picco',`<code>Pp</code> è il massimo raggiunto dall'ICP dopo il bolo: meglio il picco letto sul monitor, perché con letture a 10 s può sfuggire.`],
 ['4 · Calcolo',`<code>PVI = ΔV / log10(Pp / P0)</code>, poi elastanza e compliance. La misura si salva nel caso e compare nei trend.`]
];
$('#flow').innerHTML=FLOW.map(function(x){return `<div class="fstep"><b>${x[0]}</b><span>${x[1]}</span></div>`;}).join('');
function pvVals(){return{pvi:+$('#pvi').value,p0:+$('#p0').value,dv:+$('#dv').value,log:$('#logy').checked};}
function drawPV(){
  const host=$('#pvchart'); if(!host||!host.clientWidth)return;
  const v=pvVals(),W=Math.max(300,host.clientWidth),H=300,L=44,Rr=14,T=12,B=34,xmax=30,ymax=v.log?100:60,ymin=v.log?4:0;
  const sx=function(x){return L+(W-L-Rr)*x/xmax;};
  const sy=function(p){return v.log?T+(H-T-B)*(1-(Math.log10(p)-Math.log10(ymin))/(Math.log10(ymax)-Math.log10(ymin))):T+(H-T-B)*(1-(p-ymin)/(ymax-ymin));};
  const curve=function(pvi,p0){var d='',first=true;for(var x=0;x<=xmax+.001;x+=.25){var p=p0*Math.pow(10,x/pvi);if(p>ymax){var xc=pvi*Math.log10(ymax/p0);d+=(first?'M':'L')+sx(xc).toFixed(1)+' '+sy(ymax).toFixed(1);break;}d+=(first?'M':'L')+sx(x).toFixed(1)+' '+sy(p).toFixed(1);first=false;}return d;};
  var s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva pressione-volume con PV index ${v.pvi} mL">`;
  (v.log?[5,10,20,50,100]:[0,10,20,30,40,50,60]).forEach(function(t){const yy=sy(t);s+=`<line class="g-grid" x1="${L}" x2="${W-Rr}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text class="g-txt" x="${L-6}" y="${(yy+3.5).toFixed(1)}" text-anchor="end">${t}</text>`;});
  for(var x=0;x<=xmax;x+=5)s+=`<text class="g-txt" x="${sx(x).toFixed(1)}" y="${H-B+16}" text-anchor="middle">${x}</text>`;
  s+=`<text class="g-ttl" x="${L}" y="${T+2}" dy="2">ICP · mmHg</text><text class="g-ttl" x="${W-Rr}" y="${H-4}" text-anchor="end">Volume aggiunto · mL</text>`;
  const y22=sy(22);
  s+=`<line class="l-thr" x1="${L}" x2="${W-Rr}" y1="${y22.toFixed(1)}" y2="${y22.toFixed(1)}"/><text class="g-txt" x="${W-Rr-2}" y="${(y22-4).toFixed(1)}" text-anchor="end" style="fill:var(--crit-text)">22</text>`;
  if(v.pvi!==25)s+=`<path d="${curve(25,v.p0)}" fill="none" stroke="var(--line-2)" stroke-width="1.5" stroke-dasharray="4 4"/><text class="g-txt" x="${L+8}" y="${H-B-8}">tratteggio: PVI 25 mL a pari P0</text>`;
  s+=`<path d="${curve(v.pvi,v.p0)}" fill="none" stroke="var(--s-icp)" stroke-width="2.4" stroke-linejoin="round"/>`;
  if(v.p0<22){const x22=v.pvi*Math.log10(22/v.p0);if(x22<=xmax)s+=`<line x1="${sx(x22).toFixed(1)}" x2="${sx(x22).toFixed(1)}" y1="${y22.toFixed(1)}" y2="${H-B}" stroke="var(--crit)" stroke-width="1" stroke-dasharray="2 3"/><text class="g-txt" x="${sx(x22).toFixed(1)}" y="${(H-B-6).toFixed(1)}" text-anchor="${x22>xmax-6?'end':'start'}" dx="${x22>xmax-6?-4:4}" style="fill:var(--crit-text)">riserva ${f(x22,1)} mL</text>`;}
  const pd=v.p0*Math.pow(10,v.dv/v.pvi),py=sy(Math.min(pd,ymax)),px=sx(v.dv);
  s+=`<line x1="${L}" x2="${px.toFixed(1)}" y1="${py.toFixed(1)}" y2="${py.toFixed(1)}" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="2 3"/><line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${py.toFixed(1)}" y2="${H-B}" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="2 3"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="6" fill="var(--s-icp)" stroke="var(--surface)" stroke-width="2"/>`;
  s+=`<text class="g-ttl" x="${(px>W-110?px-10:px+10).toFixed(1)}" y="${(py-10).toFixed(1)}" text-anchor="${px>W-110?'end':'start'}">${pd>ymax?'oltre '+ymax:f(pd,1)} mmHg</text></svg>`;
  host.innerHTML=s;
}
function updPV(){
  const v=pvVals();
  $('#o-pvi').textContent=v.pvi+' mL'; $('#o-p0').textContent=v.p0+' mmHg'; $('#o-dv').textContent=f(v.dv,1)+' mL';
  const pd=v.p0*Math.pow(10,v.dv/v.pvi),E=2.303*v.p0/v.pvi,res=v.p0<22?v.pvi*Math.log10(22/v.p0):0;
  $('#pvout').innerHTML=
   `<div class="pvo"><span>ICP dopo il volume aggiunto</span><b style="color:${pd>22?'var(--crit-text)':'var(--ink)'}">${f(pd,1)} mmHg</b></div>`+
   `<div class="pvo"><span>Riserva fino a 22 mmHg</span><b>${v.p0<22?f(res,1)+' mL':'già sopra'}</b></div>`+
   `<div class="pvo"><span>Elastanza a P0 (dP/dV)</span><b>${f(E,2)} mmHg/mL</b></div>`+
   `<div class="pvo"><span>Compliance a P0</span><b>${f(1/E,2)} mL/mmHg</b></div>`;
  drawPV();
}
['pvi','p0','dv','logy'].forEach(function(id){$('#'+id).addEventListener('input',updPV);});
function preset(a,b,c){$('#pvi').value=a;$('#p0').value=b;$('#dv').value=c;updPV();}
$('#pre-ok').addEventListener('click',function(){preset(28,10,10);});
$('#pre-low').addEventListener('click',function(){preset(14,16,6);});
function updBolus(){
  const dv=+$('#b-dv').value,p0=+$('#b-p0').value,pp=+$('#b-pp').value,el=$('#b-res');
  if(!(dv>0&&p0>0&&pp>p0)){el.className='res bad';el.innerHTML='Servono ΔV maggiore di 0 e un picco più alto della pressione basale.';return null;}
  const pvi=dv/Math.log10(pp/p0);
  el.className='res';el.innerHTML=`PVI <b>${f(pvi,1)} mL</b><br><span class="small" style="color:inherit">Come riferimento si cita circa 25 mL come valore normale; valori più bassi indicano meno riserva compensatoria.</span>`;
  return pvi;
}
['b-dv','b-p0','b-pp'].forEach(function(id){$('#'+id).addEventListener('input',updBolus);});
$('#b-show').addEventListener('click',function(){
  const pvi=updBolus(); if(pvi===null)return;
  $('#pvi').value=clamp(Math.round(pvi),2,50); $('#p0').value=clamp(Math.round(+$('#b-p0').value),4,30); updPV();
});

/* ---------- schede ---------- */
const TABS=['reparto','mappa','ammissione','trend','cruscotto','pvindex','onda','eeg','til','sintesi','letteratura','archivio'];
function showTab(name,keepHash){
  if(TABS.indexOf(name)<0)name='reparto';
  TABS.forEach(function(t){const p=$('#tab-'+t);if(p)p.hidden=t!==name;});
  $$('.tab').forEach(function(b){b.setAttribute('aria-selected',b.dataset.tab===name);});
  if(!keepHash&&location.hash!=='#'+name)location.hash=name;
  requestAnimationFrame(function(){drawEdges();drawPV();});
  if(BT.hooks&&BT.hooks[name])BT.hooks[name]();
  window.scrollTo({top:0});
}
$('#tabs').addEventListener('click',function(e){const b=e.target.closest('.tab');if(b)showTab(b.dataset.tab);});
window.addEventListener('hashchange',function(){showTab(location.hash.slice(1),true);});

/* ---------- avvio ---------- */
BT.NODES=NODES;BT.BY=BY;BT.lineage=lineage;BT.showTab=showTab;BT.hooks=BT.hooks||{};
BT.init=function(){
buildMap();buildSitemap();renderAmm();renderLit();updPV();updBolus();
select('prx',false);
showTab(location.hash.slice(1)||'reparto',true);
if(window.ResizeObserver){new ResizeObserver(function(){drawEdges();drawPV();}).observe(document.body);}
else{window.addEventListener('resize',function(){drawEdges();drawPV();});}
if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){drawEdges();drawPV();});}
};
})();
