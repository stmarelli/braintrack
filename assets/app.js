/* BrainTrack: mappa dei dati, ammissione, cruscotto di esempio, PV index, letteratura e tappe. */

(function(){
const BT=window.BT;
const REFS=BT.REFS,LIT=BT.LIT,AREAS=BT.AREAS;
const $=(s,r)=>(r||document).querySelector(s), $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const f=(v,d)=>v.toFixed(d).replace('.',',').replace('-','−');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

/* ---------- nodi dello schema ---------- */
const ST={script:['Già nei tuoi script','ok'],nuovo:['Da sviluppare','new'],dati:['Dato da recuperare','warn']};
const TABNAME={ammissione:'Ammissione',trend:'Trend',cruscotto:'Cruscotto',pvindex:'PV index'};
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
{id:'centraline',col:'src',t:`Centraline di reparto`,sub:`formato da recuperare`,st:'dati',
 lead:`Non so ancora cosa contengano. Appena hai un file di esempio costruisco l'adattatore di import, come per le altre sorgenti.`,
 note:`I collegamenti tratteggiati sono ipotesi: li confermo quando vedo i dati.`},
/* calcoli */
{id:'gravita',col:'calc',t:`Gravità d'ingresso`,sub:`scale per patologia`,st:'nuovo',tab:'ammissione',
 lead:`Calcola le scale dai dati del quadro d'ingresso e le riassume in un'etichetta che resta visibile sul letto.`,
 lt:'Scale previste',list:[`TBI: Marshall, Rotterdam, GCS-P, modelli IMPACT e CRASH`,`SAH: Hunt-Hess, WFNS, Fisher modificato`,`ICH: ICH score`,`Ictus ischemico: NIHSS, ASPECTS`]},
{id:'dose',col:'calc',t:`CPP, tempo sopra soglia, dose`,sub:`ICP + ABP`,st:'script',
 lead:`CPP = MAP − ICP, al minuto. Per l'ICP il tempo sopra soglia e la dose (area sopra la soglia, in mmHg·ore) per blocchi di ore sono già calcolati dai tuoi script: soglia 22 mmHg, blocchi da 6 ore.`,
 note:`Soglia di ICP e target di CPP sono impostazioni per patologia: nella SAH e nella ICH non sono necessariamente quelle del TBI.`},
{id:'lundberg',col:'calc',t:`Onde di Lundberg A e B`,sub:`solo ICP`,st:'script',
 lead:`Onde B: filtro passa-banda 0,5–2 cicli/min, ampiezza per epoche da 10 minuti e test di ritmicità. Onde A: episodi di ICP elevato e sostenuto.`,
 note:`Con letture a 10 s le onde C non sono valutabili. Con la forma d'onda ad alta frequenza si potrebbero aggiungere ampiezza del polso e RAP.`},
{id:'prx',col:'calc',t:`PRx e CPPopt`,sub:`ICP + ABP`,st:'nuovo',
 lead:`Il PRx è la correlazione mobile tra pressione arteriosa media e ICP. Valori positivi: l'ICP segue la pressione, autoregolazione alterata. Valori attorno a zero o negativi: reattività conservata. Il CPPopt è il CPP a cui il PRx è più basso, cercato su una finestra di alcune ore.`,
 lt:'Come lo calcoliamo',list:[`Implementazione tipica: 30 medie consecutive a 10 s (5 minuti), aggiornata ogni minuto. Da fissare insieme`,`Soglie di letteratura tra 0,05 e 0,25: indicazioni, non cut-off assoluti`,`Uscite: andamento, % di tempo con PRx > 0,25, curva PRx-CPP, CPPopt, distanza CPP − CPPopt, limiti di autoregolazione`],
 note:`Dipende dalla qualità dell'ABP e dall'allineamento degli orologi. I segmenti con artefatti o con drenaggio aperto vanno esclusi prima della correlazione.`},
{id:'co2rx',col:'calc',t:`CO2Rx`,sub:`ICP + EtCO2`,st:'nuovo',tab:'cruscotto',
 lead:`Correlazione mobile tra ICP ed EtCO2 su 60 minuti: positiva se l'ICP segue la CO2 (reattività alla CO2 conservata), vicina a zero o negativa se è alterata. Nel Cruscotto carichi i file di ICP ed EtCO2 e vedi andamento, mappa ICP × EtCO2 e valutazione.`,
 lt:'Come lo calcoliamo',list:[`Dati a circa 5 minuti ricampionati al minuto, media mobile di 10 minuti, finestra di 60 minuti`,`Soglie di letteratura: 0,28 (Gritti 2025) e ≈ 0,25 (Gritti 2026)`,`Uscite: andamento, % di tempo sopra soglia, mediana e IQR, mappa ICP × EtCO2 e sintesi per registrazione nei trend`],
 note:`Indice esplorativo, non validato prospetticamente. Serve l'EtCO2 oltre all'ICP: con la sola pressione arteriosa si calcola il PRx, non il CO2Rx.`},
{id:'cox',col:'calc',t:`COx e Mx`,sub:`NIRS o Doppler + ABP`,st:'dati',
 lead:`Stessa logica del PRx con segnali diversi: il COx correla rSO2 (NIRS) e pressione arteriosa media, il Mx correla la velocità media di flusso al Doppler e la pressione.`,
 note:`Il Mx richiede una registrazione Doppler continua, non la misura puntuale di routine. Senza NIRS e senza registrazioni continue il modulo non serve.`},
{id:'pvi',col:'calc',t:`PV index`,sub:`bolo + ICP`,st:'nuovo',tab:'pvindex',
 lead:`Dal bolo di volume: PVI = ΔV / log10(Pp / P0), con P0 ICP basale e Pp picco dopo il bolo. Da qui si ricavano elastanza e compliance. Lo schema interattivo è nella scheda «PV index».`,
 note:`Con letture a 10 s il picco dopo il bolo può sfuggire. Servono i valori al secondo oppure il picco letto sul monitor e inserito a mano.`},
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
 lead:`Dalle estrazioni Excel si ricostruiscono gli eventi per ora e un punteggio di intensità (Therapy Intensity Level). Serve a leggere ICP e terapia insieme: un ICP buono con terapia massimale non descrive un paziente stabile.`},
/* schermate */
{id:'v_amm',col:'scr',t:`Ammissione`,sub:`scheda unica per patologia`,st:'nuovo',tab:'ammissione',
 lead:`Il quadro iniziale: dati comuni più i campi della patologia scelta. In alto resta un'etichetta di gravità, per esempio «TBI · Marshall III · GCS territorio 6».`},
{id:'v_pan',col:'scr',t:`Panoramica`,sub:`il letto in una schermata`,st:'nuovo',tab:'cruscotto',
 lead:`Per il giro visite: valori attuali di ICP, MAP, CPP, PRx ed EtCO2, ultime 24 ore, semaforo GHOST-CAP, ultimi esami ed etichetta di gravità.`},
{id:'v_trac',col:'scr',t:`Traccia`,sub:`multi-segnale con eventi`,st:'nuovo',
 lead:`ICP, MAP, CPP e PRx con cursore comune e fasce colorate sopra soglia. Eventi e terapie sulla stessa linea del tempo. Zoom da 6 ore a tutto il ricovero.`},
{id:'v_aut',col:'scr',t:`Autoregolazione`,sub:`PRx, CPPopt, COx`,st:'nuovo',
 lead:`Andamento del PRx (e di COx o Mx se disponibili), curva PRx-CPP con CPPopt, distanza dal CPPopt, % del tempo con autoregolazione alterata per giorno.`},
{id:'v_comp',col:'scr',t:`Compliance e onde`,sub:`onde A/B, dose, PV index`,st:'nuovo',tab:'pvindex',
 lead:`Onde A e B per blocchi, dose di ICP e serie dei PV index affiancata alla pressione del momento.`},
{id:'v_neu',col:'scr',t:`Neuro`,sub:`GCS, pupille, Doppler`,st:'nuovo',
 lead:`GCS nel tempo, pupille e NPi, Doppler per vaso con andamento di PI e Lindegaard.`},
{id:'v_gh',col:'scr',t:`GHOST-CAP`,sub:`otto tessere sistemiche`,st:'nuovo',tab:'cruscotto',
 lead:`Una tessera per fattore con valore, intervallo e freschezza del dato, più lo storico di ciascuno.`},
{id:'v_ter',col:'scr',t:`Terapie`,sub:`eventi e intensità`,st:'nuovo',
 lead:`Linea del tempo delle terapie per l'ICP e punteggio TIL per giorno, affiancati a ICP e PRx.`},
/* struttura dell'app (fuori dal grafo) */
{id:'reparto',col:'nav',t:`Reparto`,sub:`griglia dei letti`,st:'nuovo',
 lead:`Pagina di apertura: una riga per letto con ICP, CPP, PRx, semaforo GHOST-CAP e ultimo esame. Chi ha un allarme attivo sale in cima. Serve al giro visite e al passaggio di consegne.`,
 lt:'Cosa contiene',list:[`Etichetta di gravità sotto il numero del letto`,`Ordinamento per allarmi o per numero di letto`,`Un clic apre la scheda del paziente`]},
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
 ['cox','v_aut'],
 ['pvi','v_comp'],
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
      out+=`<section class="card litn"><div class="lh"><div><p class="eyebrow">Parametri del Trend</p><h3>${BT.EVNAMES[k]}</h3></div><button class="chip" data-tab="trend">Vai ai trend</button></div>${bl.map(blockHtml).join('')}</section>`;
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

/* ---------- cruscotto: dati simulati ---------- */
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const N=1440, OFF=359; /* indice i = minuti da 18:01 di ieri; t = i − 359 = minuti dalla mezzanotte di oggi */
const sm=function(x){x=clamp(x,0,1);return x*x*(3-2*x);};
const D=(function(){
  const r=rng(11),o={icp:[],map:[],cpp:[],prx:[],co2:[],opt:[]};var n1=0,n2=0,n3=0,n4=0;
  for(var i=0;i<N;i++){
    var t=i-OFF;
    var e1=t<840?0:t<900?sm((t-840)/60):t<985?1:Math.exp(-(t-985)/22);
    var e2=t<270?0:t<300?sm((t-270)/30):t<315?1:Math.exp(-(t-315)/12);
    n1=.8*n1+.2*(r()-.5)*4; n2=.85*n2+.15*(r()-.5)*8; n3=.9*n3+.1*(r()-.5)*1.4; n4=.8*n4+.2*(r()-.5)*2;
    var icp=11.5+1.5*Math.sin(i/110)+.9*Math.sin(i/17)+17*e1+7*e2+n1;
    var mp=85+4*Math.sin(i/140+1)+6*e1+3*e2+n2;
    o.icp.push(icp);o.map.push(mp);o.cpp.push(mp-icp);
    o.prx.push(clamp(-.02+.12*Math.sin(i/230)+.42*e1+.2*e2+n3,-1,1));
    o.co2.push(34+1.2*Math.sin(i/80)+n4*.5);
    o.opt.push(76+2.5*Math.sin(i/260));
  }
  return o;
})();
const EV=[
 {t:310,k:'O',n:`Mannitolo`},{t:540,k:'P',n:`Pupillometria: NPi 4,4 / 4,3`},{t:660,k:'V',n:`PV index 28 mL`},
 {t:720,k:'G',n:`GCS 7T (E2 VT M5)`},{t:940,k:'D',n:`Doppler ACM dx: PI 1,2`},{t:985,k:'O',n:`NaCl 3% in bolo`},
 {t:1005,k:'S',n:`Sedazione aumentata`},{t:1060,k:'P',n:`Pupillometria: NPi 4,3 / 4,4`}
];
const GH=[
 {L:'G',n:'Glicemia',v:'142',u:'mg/dL',r:'80–180',s:'ok',a:'2 h fa'},
 {L:'H',n:'Emoglobina',v:'8,6',u:'g/dL',r:'7–9',s:'stale',a:'14 h fa · vecchio'},
 {L:'O',n:'Ossigenazione',v:'96',u:'% SpO2',r:'94–97',s:'ok',a:'adesso'},
 {L:'S',n:'Sodio',v:'148',u:'mEq/L',r:'135–155',s:'ok',a:'2 h fa · osmoterapia'},
 {L:'T',n:'Temperatura',v:'38,2',u:'°C',r:'evitare > 38,0',s:'warn',a:'adesso'},
 {L:'C',n:'Comfort',v:'−3',u:'RASS',r:'da protocollo',s:'ok',a:'1 h fa'},
 {L:'A',n:'Pressione arteriosa',v:'86 / 75',u:'MAP / CPP',r:'MAP ≥ 80 · CPP ≥ 60',s:'ok',a:'adesso'},
 {L:'P',n:'PaCO2',v:'38',u:'mmHg',r:'35–45 · gradiente 4',s:'ok',a:'2 h fa'}
];
const EX=[
 ['GCS','7T (E2 VT M5)','6 h fa'],
 ['Pupille','NPi 4,3 / 4,4 · diametro 3 / 3 mm','20 min fa'],
 ['Doppler ACM dx','Vs 118 · Vd 38 · Vm 65 · PI 1,2','2 h fa'],
 ['PV index','28 mL (ΔV 2 mL: 11 → 13 mmHg)','7 h fa']
];
const S={cur:940+OFF,thr:true,opt:true,ev:true};
function clock(i){var t=i-OFF,m=((t%1440)+1440)%1440,h=Math.floor(m/60),mm=m%60;return String(h).padStart(2,'0')+':'+String(mm).padStart(2,'0');}
function dayOf(i){return i-OFF<0?'ieri':'oggi';}
const KEV={'ICP':'dose','MAP':'map','CPP':'dose','PRx':'prx','EtCO2':'paco2','CPP − CPPopt':'prx'};
function renderKpis(i){
  const icp=D.icp[i],mp=D.map[i],cp=D.cpp[i],px=D.prx[i],co=D.co2[i],dl=cp-D.opt[i];
  const it=[
   ['ICP',f(icp,1),'mmHg','--s-icp',icp>22?['crit','sopra soglia']:['ok','entro soglia']],
   ['MAP',f(mp,0),'mmHg','--s-map',null],
   ['CPP',f(cp,0),'mmHg','--s-cpp',cp<60?['crit','sotto 60']:['ok','sopra 60']],
   ['PRx',f(px,2),'','--s-prx',px>.25?['crit','alterata']:px>.05?['warn','borderline']:['ok','conservata']],
   ['EtCO2',f(co,0),'mmHg','--ink',null],
   ['CPP − CPPopt',(dl>0?'+':'')+f(dl,0),'mmHg','--ink',Math.abs(dl)>10?['warn','lontano dal CPPopt']:['ok','vicino al CPPopt']]
  ];
  $('#kpis').innerHTML=it.map(function(k){return `<div class="kpi"><span class="eyebrow">${k[0]} ${BT.evBtn(KEV[k[0]])}</span><span class="kv" style="color:var(${k[3]})">${k[1]}<small>${k[2]}</small></span>${k[4]?`<span class="pill ${k[4][0]}">${k[4][1]}</span>`:'<span class="pill" style="visibility:hidden">&nbsp;</span>'}</div>`;}).join('');
}
const GEV={G:'glu',H:'hb',O:'o2',S:'na',T:'temp',C:'comfort',A:'map',P:'paco2'},XEV={'GCS':'gcs','Pupille':'npi','Doppler ACM dx':'tcd_v','PV index':'pvi'};
function renderStatic(){
  $('#ghost').innerHTML=GH.map(function(g){return `<div class="gt" data-s="${g.s}"><div class="gl"><b>${g.L}</b>${g.n} ${BT.evBtn(GEV[g.L])}</div><div class="gv">${g.v}<small>${g.u}</small></div><div class="gr">${g.r} · ${g.a}</div></div>`;}).join('');
  $('#exams').innerHTML=EX.map(function(x){return `<div class="exam"><span><b>${x[0]} ${BT.evBtn(XEV[x[0]])}</b>${x[1]}</span><em>${x[2]}</em></div>`;}).join('');
}
var chartGeom=null;
function drawChart(){
  const host=$('#chart'); if(!host||!host.clientWidth)return;
  const W=Math.max(300,host.clientWidth),cp=W<560,L=cp?36:46,Rr=12;
  const P=[{id:'icp',h:cp?120:150,lo:0,hi:40,tk:[0,10,20,30,40]},{id:'cpp',h:cp?110:130,lo:40,hi:110,tk:[40,60,80,100]},{id:'prx',h:cp?90:110,lo:-.6,hi:.8,tk:[-.5,0,.5]}];
  var y=8; P.forEach(function(p){p.y0=y;y+=p.h+14;});
  const laneY=y, lane=S.ev?36:0; y+=lane; const axisY=y, H=axisY+24;
  const sx=function(i){return L+(W-L-Rr)*i/(N-1);};
  const sy=function(p,v){return p.y0+p.h*(1-(clamp(v,p.lo,p.hi)-p.lo)/(p.hi-p.lo));};
  const line=function(a,p){var d='';for(var i=0;i<N;i++){d+=(i?'L':'M')+sx(i).toFixed(1)+' '+sy(p,a[i]).toFixed(1);}return d;};
  const area=function(a,p){return line(a,p)+'L'+sx(N-1).toFixed(1)+' '+(p.y0+p.h)+'L'+L+' '+(p.y0+p.h)+'Z';};
  var s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Andamento di ICP, MAP, CPP e PRx nelle ultime 24 ore (dati simulati)">`;
  P.forEach(function(p){
    p.tk.forEach(function(v){var yy=sy(p,v).toFixed(1);s+=`<line class="${v===0&&p.id==='prx'?'g-zero':'g-grid'}" x1="${L}" x2="${W-Rr}" y1="${yy}" y2="${yy}"/><text class="g-txt" x="${L-6}" y="${(+yy+3.5).toFixed(1)}" text-anchor="end">${f(v,p.id==='prx'?1:0).replace('−0,0','0')}</text>`;});
  });
  const pI=P[0],pC=P[1],pX=P[2];
  s+=`<text class="g-ttl" x="${L+6}" y="${pI.y0+13}">ICP · mmHg</text><text class="g-ttl" x="${L+6}" y="${pC.y0+13}">MAP e CPP · mmHg · fascia verde 60–70 di esempio</text><text class="g-ttl" x="${L+6}" y="${pX.y0+13}">PRx</text>`;
  if(S.thr){
    const ty=sy(pI,22);
    s+=`<defs><clipPath id="cl1"><rect x="${L}" y="${pI.y0}" width="${W-L-Rr}" height="${(ty-pI.y0).toFixed(1)}"/></clipPath></defs><path class="a-dose" clip-path="url(#cl1)" d="${area(D.icp,pI)}"/><line class="l-thr" x1="${L}" x2="${W-Rr}" y1="${ty.toFixed(1)}" y2="${ty.toFixed(1)}"/><text class="g-txt" x="${W-Rr-2}" y="${(ty-4).toFixed(1)}" text-anchor="end" style="fill:var(--crit-text)">soglia 22</text>`;
  }
  s+=`<path class="l-icp" d="${line(D.icp,pI)}"/>`;
  s+=`<rect class="a-band" x="${L}" y="${sy(pC,70).toFixed(1)}" width="${W-L-Rr}" height="${(sy(pC,60)-sy(pC,70)).toFixed(1)}"/>`;
  s+=`<path class="l-map" d="${line(D.map,pC)}"/>`;
  if(S.opt)s+=`<path class="l-opt" d="${line(D.opt,pC)}"/>`;
  s+=`<path class="l-cpp" d="${line(D.cpp,pC)}"/>`;
  const y25=sy(pX,.25);
  s+=`<defs><clipPath id="cl2"><rect x="${L}" y="${pX.y0}" width="${W-L-Rr}" height="${(y25-pX.y0).toFixed(1)}"/></clipPath></defs><path class="a-prx" clip-path="url(#cl2)" d="${area(D.prx,pX)}"/><line class="l-ref" x1="${L}" x2="${W-Rr}" y1="${y25.toFixed(1)}" y2="${y25.toFixed(1)}"/><text class="g-txt" x="${W-Rr-2}" y="${(y25-4).toFixed(1)}" text-anchor="end" style="fill:var(--s-prx)">0,25</text><path class="l-prx" d="${line(D.prx,pX)}"/>`;
  if(S.ev){
    s+=`<line class="g-grid" x1="${L}" x2="${W-Rr}" y1="${laneY+18}" y2="${laneY+18}"/>`;
    EV.forEach(function(e,k){var x=sx(e.t+OFF).toFixed(1);s+=`<g class="ev" data-ev="${k}"><line x1="${x}" x2="${x}" y1="${P[0].y0}" y2="${laneY+10}"/><circle cx="${x}" cy="${laneY+18}" r="8"/><text x="${x}" y="${laneY+21.2}">${e.k}</text></g>`;});
  }
  for(var k=0;k<=6;k++){
    if(cp&&k%2)continue;
    var i=N-1-240*k,x=sx(i),anc=k===0?'end':k===6?'start':'middle';
    s+=`<line class="g-grid" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${axisY}" y2="${axisY+4}"/><text class="g-txt" x="${x.toFixed(1)}" y="${axisY+17}" text-anchor="${anc}">${(i-OFF<0?'ieri ':'')+clock(i)}</text>`;
  }
  s+=`<g class="cur" id="cur"><line id="cl" x1="0" x2="0" y1="${P[0].y0}" y2="${axisY}"/><circle id="c1" r="4.5" style="fill:var(--s-icp)"/><circle id="c2" r="4.5" style="fill:var(--s-cpp)"/><circle id="c3" r="4.5" style="fill:var(--s-prx)"/></g><rect id="hit" x="${L}" y="0" width="${W-L-Rr}" height="${axisY}" fill="transparent"/></svg>`;
  host.innerHTML=s; chartGeom={W:W,L:L,R:Rr,P:P,sx:sx,sy:sy};
  moveCursor(S.cur);
}
function moveCursor(i){
  S.cur=i; if(!chartGeom)return;
  const g=chartGeom,x=g.sx(i);
  const set=function(id,a){const el=$('#'+id);if(el)for(var k in a)el.setAttribute(k,a[k]);};
  set('cl',{x1:x,x2:x});
  set('c1',{cx:x,cy:g.sy(g.P[0],D.icp[i])});
  set('c2',{cx:x,cy:g.sy(g.P[1],D.cpp[i])});
  set('c3',{cx:x,cy:g.sy(g.P[2],D.prx[i])});
  const t=i-OFF; var near=-1;
  EV.forEach(function(e,k){if(Math.abs(e.t-t)<=8)near=k;});
  $$('.ev').forEach(function(el){el.classList.toggle('on',+el.dataset.ev===near);});
  renderKpis(i);
  $('#caption').innerHTML=`<span><b>${clock(i)}</b> ${dayOf(i)}</span>`+(near>=0?`<span class="pill new">${EV[near].k} · ${EV[near].n}</span>`:'<span class="small">Nessun evento in questo minuto</span>');
}
function onPointer(e){
  if(!chartGeom)return; const svg=$('#chart svg'); if(!svg)return;
  const r=svg.getBoundingClientRect(),x=(e.clientX-r.left)*(chartGeom.W/r.width);
  moveCursor(clamp(Math.round((x-chartGeom.L)/(chartGeom.W-chartGeom.L-chartGeom.R)*(N-1)),0,N-1));
}
$('#chart').addEventListener('pointermove',onPointer);
$('#chart').addEventListener('pointerdown',onPointer);
[['t-thr','thr'],['t-opt','opt'],['t-ev','ev']].forEach(function(a){
  $('#'+a[0]).addEventListener('click',function(){S[a[1]]=!S[a[1]];this.setAttribute('aria-pressed',S[a[1]]);drawChart();});
});
$('#t-now').addEventListener('click',function(){moveCursor(N-1);});

/* ---------- PV index ---------- */
const FLOW=[
 ['1 · Basale',`Si registra <code>P0</code>, l'ICP stabile prima del bolo. L'app può leggerlo dalla traccia all'ora indicata.`],
 ['2 · Bolo',`Si inserisce <code>ΔV</code> in mL (aggiunta o prelievo) e l'ora della manovra.`],
 ['3 · Picco',`<code>Pp</code> è il massimo raggiunto dall'ICP dopo il bolo. Con letture a 10 s può sfuggire: meglio il picco letto sul monitor.`],
 ['4 · Calcolo',`<code>PVI = ΔV / log10(Pp / P0)</code>, poi elastanza e compliance, a fianco di ICP e PRx del momento.`]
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
  $('#pvi').value=clamp(Math.round(pvi),5,50); $('#p0').value=clamp(Math.round(+$('#b-p0').value),4,30); updPV();
});

/* ---------- tappe ---------- */
const SEV={'Online e trend manuali':'design:ident','Dati e qualità':'dati','Traccia, CPP e dose':'dose','PRx e CPPopt':'prx','Ammissione e gravità':'gravita','Esami al letto':'neuro','GHOST-CAP ed emogas':'ghost','Terapie e intensità':'til','Moduli opzionali e report':'report'};
const STEPS=[
 ['Online e trend manuali',`App sul web (GitHub Pages) con inserimento e trend multi-giorno di GHOST-CAP, GCS, BIS e Doppler, con letteratura su ogni elemento. I dati restano nel browser.`,`Fatto in questa versione: da provare e correggere insieme.`,true],
 ['Dati e qualità',`Import Cerelink più pressione arteriosa sullo stesso orologio, controlli di qualità, griglia a 10 s e mediane a 1 minuto.`,`Un file di esempio con ABP (ed EtCO2) dallo stesso letto di Cerelink. Se possibile, anche un esempio delle centraline.`,true],
 ['Traccia, CPP e dose',`La traccia multi-segnale con soglia e CPP, più i calcoli dei tuoi script (dose, onde A e B) portati dentro l'app.`,`Niente di nuovo: riuso degli script R che hai già.`,true],
 ['PRx e CPPopt',`Autoregolazione continua, curva PRx-CPP, CPPopt e distanza da esso.`,`Finestre e soglie che preferisci usare, con la letteratura di riferimento.`,false],
 ['Ammissione e gravità',`Scheda per patologia con Marshall, GCS sul territorio, Hunt-Hess e le altre scale, più l'etichetta di gravità sul letto.`,`L'elenco dei campi che vuoi davvero compilare: meglio pochi e sempre completi.`,false],
 ['Esami al letto',`GCS, pupillometria, Doppler e PV index con i grafici nel tempo.`,`Il protocollo di reparto per il PV index e le misure Doppler di routine.`,false],
 ['GHOST-CAP ed emogas',`Semaforo sistemico con la freschezza del dato.`,`Gli intervalli di reparto per sodio, temperatura e comfort.`,false],
 ['Terapie e intensità',`Linea del tempo degli eventi dall'Excel e punteggio TIL.`,`Un esempio dell'Excel con le terapie per l'ICP.`,false],
 ['Moduli opzionali e report',`COx e Mx se hai NIRS o Doppler continuo, consegna di turno, export anonimo per R.`,`Conferma di quali sensori ci sono davvero in reparto.`,false]
];
$('#steps').innerHTML=STEPS.map(function(s,i){return `<li class="step${s[3]?' go':''}"><span class="n">${i+1}</span><div><h3>${s[0]} ${BT.evBtn(SEV[s[0]])}</h3><p>${s[1]}</p></div><div class="need"><b>Cosa mi serve</b>${s[2]}</div></li>`;}).join('');

/* ---------- schede ---------- */
const TABS=['mappa','ammissione','trend','cruscotto','pvindex','letteratura','archivio','tappe'];
function showTab(name,keepHash){
  if(TABS.indexOf(name)<0)name='mappa';
  TABS.forEach(function(t){const p=$('#tab-'+t);if(p)p.hidden=t!==name;});
  $$('.tab').forEach(function(b){b.setAttribute('aria-selected',b.dataset.tab===name);});
  if(!keepHash&&location.hash!=='#'+name)location.hash=name;
  requestAnimationFrame(function(){drawEdges();drawChart();drawPV();});
  if(BT.hooks&&BT.hooks[name])BT.hooks[name]();
  window.scrollTo({top:0});
}
$('#tabs').addEventListener('click',function(e){const b=e.target.closest('.tab');if(b)showTab(b.dataset.tab);});
window.addEventListener('hashchange',function(){showTab(location.hash.slice(1),true);});

/* ---------- avvio ---------- */
BT.NODES=NODES;BT.BY=BY;BT.lineage=lineage;BT.showTab=showTab;BT.hooks=BT.hooks||{};
BT.init=function(){
buildMap();buildSitemap();renderAmm();renderLit();renderStatic();updPV();updBolus();
select('prx',false);
showTab(location.hash.slice(1)||'mappa',true);
if(window.ResizeObserver){new ResizeObserver(function(){drawEdges();drawChart();drawPV();}).observe(document.body);}
else{window.addEventListener('resize',function(){drawEdges();drawChart();drawPV();});}
if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){drawEdges();drawChart();drawPV();});}
};
})();
