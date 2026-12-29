/* BrainTrack: EEG dal monitor BIS VISTA.
   Il monitor esporta su chiavetta due tipi di dati:
   - «Live Data»: tendenze al secondo (.spa), EEG grezzo (.r4a a 4 canali o .r2a a 2) e la sua intestazione (.h_a);
   - «History Data»: una riga al minuto per molte registrazioni (.spa), con l'elenco degli avvii nel registro (.m_a). Non contiene EEG.
   Dai dati grezzi l'app calcola indici quantitativi dell'EEG (rapporto alfa/delta e sua variabilità, ampiezza, ritmicità, asimmetria), li affianca ai numeri del
   monitor, segnala i quadri da guardare e, a richiesta, salva nel caso un riepilogo orario (che compare in Trend, Da guardare e Sintesi). Il resto resta nel browser.
   Il formato dei file non è documentato dal produttore: è stato ricavato dai file stessi e, per l'EEG grezzo, dal lettore
   pubblico Tiakat/intraop-eeg-pipeline (GitHub). */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function fin(x) { return x !== null && x !== undefined && isFinite(x); }
  function nf(v, d) { if (!fin(v)) return '–'; return Number(v).toFixed(d === undefined ? 0 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function quant(a, q) { if (!a.length) return NaN; var s = Float64Array.from(a).sort(), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }
  function median(a) { return quant(a, 0.5); }

  /* ---------- letteratura (riferimenti verificati su PubMed) ---------- */
  Object.assign(BT.REFS, {
    purdon2015: { pmid: '26275092', doi: '10.1097/ALN.0000000000000841', lab: 'Purdon 2015', cit: 'Purdon PL, et al. Clinical Electroencephalography for Anesthesiologists: Part I: Background and Basic Signatures. Anesthesiology 2015;123(4):937-60.' },
    prerau2017: { pmid: '27927806', doi: '10.1152/physiol.00062.2015', lab: 'Prerau 2017', cit: 'Prerau MJ, et al. Sleep Neurophysiological Dynamics Through the Lens of Multitaper Spectral Analysis. Physiology (Bethesda) 2017;32(1):60-92.' },
    hernandez2016: { pmid: '26615579', doi: '10.1016/j.seizure.2015.11.001', lab: 'Hernández 2016', cit: 'Hernández-Hernández MA, et al. Color density spectral array of bilateral bispectral index system: Electroencephalographic correlate in comatose patients with nonconvulsive status epilepticus. Seizure 2016;34:18-25.' },
    ntahe2018: { pmid: '30298108', doi: '10.1155/2018/1208401', lab: 'Ntahe 2018', cit: 'Ntahe A. Early Diagnosis of Nonconvulsive Status Epilepticus Recurrence with Raw EEG of a Bispectral Index Monitor. Case Rep Crit Care 2018;2018:1208401.' },
    gimson2021: { pmid: '34229228', doi: '10.1016/j.seizure.2021.06.011', lab: 'Gimson 2021', cit: 'Gimson A, et al. Processed EEG from depth of anaesthesia monitors and seizures: A scoping review. Seizure 2021;91:198-206.' },
    musialowicz2010: { pmid: '20132290', doi: '10.1111/j.1528-1167.2009.02514.x', lab: 'Musialowicz 2010', cit: 'Musialowicz T, et al. Can BIS monitoring be used to assess the depth of propofol anesthesia in the treatment of refractory status epilepticus? Epilepsia 2010;51(8):1580-6.' },
    tobias2008: { pmid: '18508838', doi: '10.1177/0885066608318459', lab: 'Tobias 2008', cit: 'Tobias JD. Bispectral index monitoring documents burst suppression during pentobarbital coma. J Intensive Care Med 2008;23(4):258-62.' },
    prins2007: { pmid: '17897479', doi: '10.1186/cc6138', lab: 'Prins 2007', cit: 'Prins SA, et al. Continuous noninvasive monitoring of barbiturate coma in critically ill children using the Bispectral index monitor. Crit Care 2007;11(5):R108.' },
    eertmans2018: { pmid: '29500559', doi: '10.1186/s13613-018-0380-z', lab: 'Eertmans 2018', cit: 'Eertmans W, et al. The prognostic value of bispectral index and suppression ratio monitoring after out-of-hospital cardiac arrest: a prospective observational study. Ann Intensive Care 2018;8(1):34.' },
    arbas2022: { pmid: '35570124', doi: '10.1016/j.rec.2022.03.004', lab: 'Arbas-Redondo 2022', cit: 'Arbas-Redondo E, et al. Bispectral index and suppression ratio after cardiac arrest: are they useful as bedside tools for rational treatment escalation plans? Rev Esp Cardiol (Engl Ed) 2022;75(12):992-1000.' },
    vivien2002: { pmid: '11967595', doi: '10.1007/s00134-002-1219-4', lab: 'Vivien 2002', cit: 'Vivien B, et al. Detection of brain death onset using the bispectral index in severely comatose patients. Intensive Care Med 2002;28(4):419-25.' },
    claassen2004: { pmid: '15546778', doi: '10.1016/j.clinph.2004.06.017', lab: 'Claassen 2004', cit: 'Claassen J, et al. Quantitative continuous EEG for detecting delayed cerebral ischemia in patients with poor-grade subarachnoid hemorrhage. Clin Neurophysiol 2004;115(12):2699-710.' },
    rosenthal2018: { pmid: '29659050', doi: '10.1002/ana.25232', lab: 'Rosenthal 2018', cit: 'Rosenthal ES, et al. Continuous electroencephalography predicts delayed cerebral ischemia after subarachnoid hemorrhage: A prospective study of diagnostic accuracy. Ann Neurol 2018;83(5):958-969.' },
    kang2019: { pmid: '30788707', doi: '10.1007/s12028-019-00673-z', lab: 'Kang 2019', cit: 'Kang JH, et al. A Trial of Real-Time Electrographic Seizure Detection by Neuro-ICU Nurses Using a Panel of Quantitative EEG Trends. Neurocrit Care 2019;31(2):312-320.' },
    swisher2015: { pmid: '26241242', doi: '10.1097/WNP.0000000000000144', lab: 'Swisher 2015', cit: 'Swisher CB, et al. Diagnostic Accuracy of Electrographic Seizure Detection by Neurophysiologists and Non-Neurophysiologists in the Adult ICU Using a Panel of Quantitative EEG Trends. J Clin Neurophysiol 2015;32(4):324-30.' },
    baang2022: { pmid: '34510093', doi: '10.1097/WNP.0000000000000754', lab: 'Baang 2022', cit: 'Baang HY, et al. The Utility of Quantitative EEG in Detecting Delayed Cerebral Ischemia After Aneurysmal Subarachnoid Hemorrhage. J Clin Neurophysiol 2022;39(3):207-215.' },
    tolonen2018: { pmid: '29172703', doi: '10.1177/1550059417742232', lab: 'Tolonen 2018', cit: 'Tolonen A, et al. Quantitative EEG Parameters for Prediction of Outcome in Severe Traumatic Brain Injury: Development Study. Clin EEG Neurosci 2018;49(4):248-257.' },
    verboom2026: { pmid: '41048039', doi: '10.1177/08977151251381351', lab: 'Verboom 2026', cit: 'Verboom M, et al. Prognostic Value of Electroencephalography in Critically Ill Adult Patients with Traumatic Brain Injury: A Systematic Review. J Neurotrauma 2026;43(1-2):13-34.' },
    herman2015: { pmid: '25626778', doi: '10.1097/WNP.0000000000000166', lab: 'Herman 2015', cit: 'Herman ST, et al. Consensus statement on continuous EEG in critically ill adults and children, part I: indications. J Clin Neurophysiol 2015;32(2):87-95.' },
    hirsch2021: { pmid: '33475321', doi: '10.1097/WNP.0000000000000806', lab: 'Hirsch 2021 (ACNS)', cit: 'Hirsch LJ, et al. American Clinical Neurophysiology Society\'s Standardized Critical Care EEG Terminology: 2021 Version. J Clin Neurophysiol 2021;38(1):1-29.' }
  });
  Object.assign(BT.EVNAMES, { eeg_qeeg: 'Indici dall\'EEG grezzo', eeg_find: 'Segnali da guardare (EEG)', eeg_sef: 'SEF95 e bande di frequenza', eeg_sr: 'Soppressione (SR)', eeg_asym: 'Asimmetria tra i lati' });
  Object.assign(BT.EV, {
    eeg_qeeg: [
      { k: 'Misurazione', t: 'Calcolati da BrainTrack sull\'EEG grezzo di ogni canale, a epoche di 10 s (4 finestre di Hann di 4 s). Rapporto alfa/delta: potenza 8–13 Hz diviso potenza 1–4 Hz. Alfa relativa: alfa sulla potenza 1–20 Hz; variabilità = deviazione standard tra le mediane al minuto. Ampiezza: EEG filtrato 2–15 Hz, picco-picco al secondo, margine inferiore e superiore (10° e 90° percentile) per epoca, come nell\'EEG integrato in ampiezza. Ritmicità: quota della potenza 1–20 Hz concentrata entro ± 1 Hz attorno al picco tra 5 e 15 Hz (la finestra parte da 4 Hz per non contare il delta). Asimmetria: (potenza sinistra − destra) / somma, in %. Le finestre con saturazione, segnale piatto o oltre 200 µV si scartano.', r: ['hirsch2021'] },
      { k: 'Scelta di progetto', t: 'Epoca ritmica se la concentrazione è ≥ 0,5; epoca continua se il margine inferiore è ≥ 5 µV; avviso di ritmicità se ≥ 30% delle epoche sono ritmiche; avviso di asimmetria da 40% in su; calo dell\'alfa/delta se gli ultimi valori sono oltre il 10% sotto la base (mediana dei primi due). Sono soglie dell\'app, non cut-off validati sul BIS: servono a dire «guarda meglio», non a diagnosticare. La ritmicità non vede il delta ritmico.', r: [] },
      { k: 'Evidenza e limiti', t: 'Ischemia tardiva dopo emorragia subaracnoidea: con il cEEG completo il rapporto alfa/delta era il parametro più associato (calo mediano del 24% nei pazienti con ischemia contro un aumento del 3% negli altri; 6 registrazioni consecutive con calo > 10%: sensibilità 100%, specificità 76%, 34 pazienti); lo studio prospettico successivo ha confermato il ruolo del cEEG. Sulle sole derivazioni frontali del BIS non è validato.', r: ['claassen2004', 'rosenthal2018', 'baang2022'] },
      { k: 'Evidenza e limiti', t: 'Trauma cranico grave: potenza alfa (AUC 0,87) e variabilità della potenza theta veloce relativa (AUC 0,84) predicevano l\'esito in 28 pazienti. La revisione sistematica 2026 (27 studi, rischio di bias moderato-alto) trova che maggiore variabilità dell\'alfa, tracciato più continuo, reattività e sonno predicono esito migliore; crisi e scariche epilettiformi non sono associate in modo coerente.', r: ['tolonen2018', 'verboom2026'] },
      { k: 'Evidenza e limiti', t: 'Crisi: un pannello di indici quantitativi (ritmicità, ampiezza integrata, asimmetria, spettro) ha dato sensibilità 85–87% e specificità 61–90% anche a personale non neurofisiologo, ma gli autori concludono che non basta da solo: serve il tracciato. Con il BIS i dati sono soprattutto casi clinici.', r: ['swisher2015', 'kang2019', 'gimson2021'] },
      { k: 'Evidenza e limiti', t: 'Solo derivazioni frontali, nessuno stimolo né reattività: un quadro tranquillo non esclude crisi o ischemia altrove. L\'EEG standard o continuo resta il riferimento.', r: ['herman2015'] }
    ],
    eeg_find: [
      { k: 'Scelta di progetto', t: 'Gli avvisi sono calcolati sul tratto visibile (e, per l\'alfa/delta, sull\'intera registrazione) con le stesse regole di «Da guardare» in Trend. Ogni voce indica il sospetto e che cosa considerare; nessuna decisione è automatica.', r: [] },
      { k: 'Sedazione e ICP', t: 'Sedazione e analgesia adeguate sono tra i primi passi della terapia dell\'ICP; il coma farmacologico (barbiturico, propofol) è un gradino successivo. Il BIS e il rapporto di soppressione aiutano a non andare oltre il bersaglio: con propofol nello stato epilettico refrattario SR e BIS seguivano la frequenza dei burst, con pentobarbital in 7 bambini un SR 65–85% corrispondeva a 3–5 burst al minuto (studi piccoli). Nel cerebroleso non esiste un cut-off validato del BIS: il bersaglio lo fissa il protocollo.', r: ['carney2017', 'sibicc2019', 'musialowicz2010', 'tobias2008'] },
      { k: 'Evidenza e limiti', t: 'Sensibilità per le crisi degli indici quantitativi 85–87% (specificità 61–90%) in studi con EEG completo; con il solo BIS i dati sono casi clinici. Un avviso è una ragione per fare un EEG, non una diagnosi; un tracciato senza avvisi non esclude crisi.', r: ['swisher2015', 'kang2019', 'gimson2021'] }
    ],
    eeg_sef: [
      { k: 'Misurazione', t: 'SEF95: frequenza sotto cui sta il 95% della potenza. È il valore calcolato dal monitor, con un metodo non documentato.', r: ['purdon2015'] }
    ],
    eeg_sr: [
      { k: 'Misurazione', t: 'Rapporto di soppressione del monitor: percentuale degli ultimi 63 secondi in cui l\'EEG è considerato soppresso (manuale BIS VISTA). Nella terminologia ACNS la soppressione è attività sotto 10 µV.', r: ['hirsch2021'] },
      { k: 'Cut-off', t: 'Coma farmacologico: con pentobarbital (7 bambini, retrospettivo) un SR del 65–85% corrispondeva a 3–5 burst al minuto. Con propofol nello stato epilettico refrattario (10 adulti) SR e BIS seguivano bene la frequenza dei burst, ma il monitor non riconosceva attività epilettica regionale né scariche nei burst. Validazione pilota anche in 8 bambini.', r: ['tobias2008', 'musialowicz2010', 'prins2007'] },
      { k: 'Cut-off', t: 'Dopo arresto cardiaco: SR medio ≥ 3% alla 23ª ora, sensibilità 74% e specificità 92% per esito sfavorevole (77 pazienti); SR medio > 24% nelle prime 12 ore, sensibilità 92% e specificità 82% (340 pazienti). Soglie molto diverse tra studi: non usarle da sole.', r: ['eertmans2018', 'arbas2022'] },
      { k: 'Evidenza e limiti', t: 'In 56 pazienti in coma il BIS è sceso a 0 in quelli in morte encefalica, confermata con EEG o angiografia: può segnalare quando avviare l\'accertamento, non lo sostituisce.', r: ['vivien2002'] }
    ],
    eeg_asym: [
      { k: 'Scelta di progetto', t: 'Indice di asimmetria del monitor. Nei file di prova coincide con la quota di potenza totale del lato sinistro (canali 1–2): 50 = lati uguali, sopra 50 più potenza a sinistra. Definizione ricavata dai file, non dal manuale: confrontala con il monitor. Nessuna soglia validata per il danno cerebrale acuto.', r: [] }
    ]
  });

  BT.EV.bis = (BT.EV.bis || []).concat([{ k: 'Riepilogo dal monitor', t: 'Salvando dalla scheda EEG (BIS) un riepilogo orario compaiono anche SEF95, EMG, variabilità del BIS, rapporto alfa/delta, variabilità dell\'alfa, ritmicità, asimmetria e continuità, con i relativi avvisi in «Da guardare».', r: ['kang2019', 'claassen2004', 'verboom2026'] }]);

  /* ---------- lettura dei file ---------- */
  function eachLine(text, fn) {
    var i = 0, n = text.length, k = 0;
    while (i < n) { var j = text.indexOf('\n', i); if (j < 0) j = n; var l = text.substring(i, text.charCodeAt(j - 1) === 13 ? j - 1 : j); if (l !== '') fn(l, k++); i = j + 1; }
  }
  function epoch(s) {                              // «MM/GG/AAAA hh:mm:ss» come secondi, senza fuso orario
    var m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d\d):(\d\d)/.exec(s);
    return m ? Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +m[6]) / 1000 : NaN;
  }
  function cells(l) { return l.split('|').map(function (x) { return x.trim(); }); }
  function toF(a) { return Float32Array.from(a); }

  var LIVE = { bis: 'DB13U01', sr: 'SR12', sef: 'SEF08', mf: 'MEDFRQ08', sqi: 'SQI10', emg: 'EMGLOW01', tp: 'TOTPOW08' };
  var HIST = { bis: 'AVGBIS', bmin: 'MINBIS', bmax: 'MAXBIS', sqi: 'AVGSQI', emg: 'AVGEMG', sr: 'AVGSR' };
  function liveVal(s) { if (s === undefined) return NaN; s = s.trim(); var x = Number(s); return (s === '' || !isFinite(x) || x <= -327) ? NaN : x; }   // −3276,8 e simili = dato assente
  function histVal(s) { if (s === undefined) return NaN; s = s.trim(); var x = Number(s); return (s === '' || !isFinite(x) || x === 255 || x <= -327) ? NaN : x; }

  /* completa una registrazione: maschera dei dati validi (SQI da 50 in su) e lato destro assente se non ha mai segnale */
  function finishRec(rec) {
    var n = rec.time.length;
    [rec.L, rec.R].forEach(function (d) { if (!d) return; d.ok = new Uint8Array(n); d.on = new Uint8Array(n); for (var i = 0; i < n; i++) { d.ok[i] = d.sqi[i] >= 50 ? 1 : 0; d.on[i] = d.sqi[i] > 0 ? 1 : 0; } });
    if (rec.R && !rec.R.ok.some(function (x) { return x; })) rec.R = null;
    rec.asymOk = new Uint8Array(n); for (var i = 0; i < n; i++) rec.asymOk[i] = rec.R && rec.L.ok[i] && rec.R.ok[i] ? 1 : 0;
    rec.T = n ? rec.time[n - 1] + rec.step : 0;
    return rec;
  }

  /* tendenze al secondo dell'esportazione «Live Data»: gruppi Ch 1 (sinistra) e Ch 3 (destra) */
  function parseLive(text) {
    var grp = [], names = [], idx = null, t = [], vals = { L: {}, R: {} }, asym = [], asymCol = -1, t0 = null, keys = Object.keys(LIVE);
    function col(name, ch) { for (var i = 0; i < names.length; i++) if (names[i] === name && (ch === null || grp[i] === ch)) return i; return -1; }
    eachLine(text, function (l, k) {
      if (k === 0) { var cur = ''; cells(l).forEach(function (g, i) { if (/^Ch\s*\d/.test(g)) cur = g.replace(/\s+/g, ''); grp[i] = cur; }); return; }
      if (k === 1) {
        names = cells(l); var hasCh = grp.indexOf('Ch1') >= 0, right = grp.indexOf('Ch3') >= 0; idx = { L: {}, R: right ? {} : null };
        keys.forEach(function (key) { idx.L[key] = col(LIVE[key], hasCh ? 'Ch1' : null); vals.L[key] = []; if (right) { idx.R[key] = col(LIVE[key], 'Ch3'); vals.R[key] = []; } });
        asymCol = col('ASYM09', hasCh ? 'Ch1' : null); return;
      }
      var tt = epoch(l); if (!isFinite(tt)) return;
      var r = l.split('|'); if (t0 === null) t0 = tt; t.push(tt - t0);
      keys.forEach(function (key) { vals.L[key].push(liveVal(r[idx.L[key]])); if (idx.R) vals.R[key].push(liveVal(r[idx.R[key]])); });
      asym.push(liveVal(r[asymCol]));
    });
    if (!idx || idx.L.bis < 0 || !t.length) return null;
    var rec = { kind: 'live', step: 1, t0: t0, time: Float64Array.from(t), L: {}, R: idx.R ? {} : null, asym: toF(asym), eeg: null };
    keys.forEach(function (key) { rec.L[key] = toF(vals.L[key]); if (rec.R) rec.R[key] = toF(vals.R[key]); });
    return finishRec(rec);
  }

  /* storico al minuto: prima le colonne di sinistra (o del sensore unico), poi quelle sotto l'intestazione RIGHT */
  function parseHistory(text) {
    var g = [], names = [], cl = {}, cr = {}, ca = -1, t = [], L = {}, R = {}, asym = [], keys = Object.keys(HIST), bad = false;
    eachLine(text, function (l, k) {
      if (k === 0) { g = cells(l); return; }
      if (k === 1) {
        names = cells(l); var first = names.indexOf('AVGBIS'), second = names.indexOf('AVGBIS', first + 1), split = g.indexOf('RIGHT'); if (split < 0) split = second;
        if (first < 0) { bad = true; return; }
        keys.forEach(function (key) { cl[key] = names.indexOf(HIST[key]); cr[key] = split > 0 ? names.indexOf(HIST[key], split) : -1; L[key] = []; R[key] = []; });
        ca = names.indexOf('AVGASYM'); return;
      }
      if (bad) return;
      var tt = epoch(l); if (!isFinite(tt)) return;
      var r = l.split('|'); t.push(tt);
      keys.forEach(function (key) { L[key].push(histVal(r[cl[key]])); R[key].push(cr[key] >= 0 ? histVal(r[cr[key]]) : NaN); });
      var a = ca >= 0 ? histVal(r[ca]) : NaN; asym.push(a === 254 ? NaN : a);
    });
    if (bad || !t.length) return null;
    var h = { time: Float64Array.from(t), L: {}, R: {}, asym: toF(asym) };
    keys.forEach(function (key) { h.L[key] = toF(L[key]); h.R[key] = toF(R[key]); });
    return h;
  }
  function parseStarts(log) {                      // avvii delle registrazioni, dal registro del modulo BISx
    var out = [], re = /Start Case Date\/Time:\s*(\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d\d:\d\d)/g, m;
    while ((m = re.exec(String(log || '')))) { var t = epoch(m[1]); if (isFinite(t)) out.push(t); }
    return out.sort(function (a, b) { return a - b; });
  }
  /* divide lo storico in registrazioni: a ogni avvio del registro, a un buco di oltre 10 minuti o se l'orologio torna indietro */
  function segments(h, starts) {
    var out = [], cur = null, i, n = h.time.length;
    for (i = 0; i < n; i++) {
      var t = h.time[i], lo = 0, hi = starts.length; while (lo < hi) { var m = (lo + hi) >> 1; if (starts[m] <= t + 59) lo = m + 1; else hi = m; }
      if (!cur || cur.k !== lo || t - h.time[i - 1] > 600 || t <= h.time[i - 1]) { cur = { a: i, b: i + 1, k: lo, valid: 0 }; out.push(cur); } else cur.b = i + 1;
      if ((h.L.sqi[i] >= 50 && fin(h.L.bis[i])) || (h.R.sqi[i] >= 50 && fin(h.R.bis[i]))) cur.valid++;
    }
    return out.filter(function (s) { return s.valid >= 5; });
  }
  function segmentRec(h, s) {
    var t0 = h.time[s.a], rec = { kind: 'hist', step: 60, t0: t0, time: h.time.slice(s.a, s.b).map(function (x) { return x - t0; }), L: {}, R: {}, asym: h.asym.slice(s.a, s.b), eeg: null };
    Object.keys(HIST).forEach(function (key) { rec.L[key] = h.L[key].slice(s.a, s.b); rec.R[key] = h.R[key].slice(s.a, s.b); });
    return finishRec(rec);
  }

  /* intestazione dell'EEG grezzo: canali (byte 184), frequenza (186), guadagno (702) e zero (766) di ogni canale */
  function parseHeader(buf) {
    if (!buf || buf.byteLength < 782) return null;
    var d = new DataView(buf), nch = d.getInt16(184, true), fs = d.getInt16(186, true), gain = [], off = [], c;
    if (!(nch >= 1 && nch <= 4 && fs >= 64 && fs <= 1024)) return null;
    for (c = 0; c < nch; c++) { gain.push(d.getFloat32(702 + 4 * c, true)); off.push(d.getFloat32(766 + 4 * c, true)); }
    if (!gain.every(function (g) { return g > 0.001 && g < 10; }) || !off.every(fin)) return null;
    return { nch: nch, fs: fs, gain: gain, off: off };
  }
  function makeEeg(buf, hdr, ext) {                // interi a 16 bit, canali alternati campione per campione
    var h = hdr || { nch: ext === 'r2a' ? 2 : 4, fs: 128, gain: [0.05, 0.05, 0.05, 0.05], off: [0, 0, 0, 0] };
    var data = new Int16Array(buf, 0, Math.floor(buf.byteLength / 2));
    return { data: data, nch: h.nch, fs: h.fs, gain: h.gain, off: h.off, n: Math.floor(data.length / h.nch), guessed: !hdr };
  }
  function chName(nch, c) { return nch === 4 ? (c < 2 ? 'Sinistra' : 'Destra') + ' · canale ' + (c + 1) : 'Canale ' + (c + 1); }
  /* l'EEG ha gli stessi secondi delle righe delle tendenze: il campione s appartiene alla riga s / fs */
  function tOfSample(rec, s) { var fs = rec.eeg.fs, n = rec.time.length, k = Math.floor(s / fs); if (!n) return s / fs; return k < n ? rec.time[k] + (s / fs - k) : rec.time[n - 1] + (s / fs - (n - 1)); }
  function lowerBound(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function fft(re, im) {
    var n = re.length, i, j = 0, t;
    for (i = 1; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (var k = 0; k < half; k++) {
          var a = i + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  /* ---------- indici dall'EEG grezzo ----------
     Epoche di 10 s; in ognuna 4 finestre di Hann di 4 s (passo 2 s). Per ogni canale: potenza nelle bande delta 1–4, theta 4–8, alfa 8–13 e beta 13–20 Hz;
     ampiezza dell'EEG filtrato 2–15 Hz (picco-picco al secondo: margine inferiore e superiore, come nell'EEG integrato in ampiezza);
     ritmicità = quota della potenza 1–20 Hz concentrata entro ± 1 Hz (da 4 Hz in su, per non contare il delta) attorno al picco tra 5 e 15 Hz.
     Le finestre con saturazione, segnale piatto o oltre 200 µV si scartano; un'epoca vale se ne restano almeno 2 su 4. Soglie: scelte di progetto, non validate. */
  var QSTEP = 10, QWIN = 4, QHOP = 2, QRHY = 0.5, QAEEG = 5;
  function biquad(hp, f0, fs) {                      // filtro di 2° ordine (Butterworth), cascata passa-alto + passa-basso
    var w = 2 * Math.PI * f0 / fs, cs = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al, b0 = (hp ? (1 + cs) : (1 - cs)) / 2 / a0, b1 = (hp ? -(1 + cs) : (1 - cs)) / a0;
    return { b0: b0, b1: b1, b2: b0, a1: -2 * cs / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }
  function bq(f, x) { var y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; }
  function tick() { return new Promise(function (ok) { setTimeout(ok, 0); }); }
  function nanArr(n) { return new Float32Array(n).fill(NaN); }
  async function qChannel(eeg, c, progress, stop) {
    var fs = eeg.fs, nch = eeg.nch, d = eeg.data, g = eeg.gain[c], off = eeg.off[c], L = Math.round(QWIN * fs), N = 1, i, e, w, k, j, sec;
    while (N < L) N <<= 1;
    var df = fs / N, k1 = Math.ceil(1 / df - 1e-9), k2 = Math.floor(20 / df + 1e-9), kr1 = Math.ceil(5 / df - 1e-9), kt = Math.ceil(4 / df - 1e-9), kr2 = Math.floor(15 / df + 1e-9), hw = Math.round(1 / df);
    var E = Math.round(QSTEP * fs), ne = Math.floor(eeg.n / E), hop = Math.round(QHOP * fs), nw = Math.floor((E - L) / hop) + 1;
    var o = { ok: new Uint8Array(ne), pd: nanArr(ne), pth: nanArr(ne), pa: nanArr(ne), pb: nanArr(ne), rhy: nanArr(ne), lo: nanArr(ne), hi: nanArr(ne) };
    var hann = new Float64Array(L); for (i = 0; i < L; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1));
    var hp = biquad(true, 2, fs), lp = biquad(false, 15, fs), x = new Float64Array(L), re = new Float64Array(N), im = new Float64Array(N), psd = new Float64Array(k2 + 1), xf = new Float64Array(E), p2 = new Float64Array(QSTEP), last = Date.now();
    for (e = 0; e < ne; e++) {
      var s0 = e * E;
      for (i = 0; i < E; i++) xf[i] = bq(lp, bq(hp, (d[(s0 + i) * nch + c] - off) * g));      // il filtro scorre senza interruzioni, anche sulle epoche scartate
      psd.fill(0); var na = 0;
      for (w = 0; w < nw; w++) {
        var ws = s0 + w * hop, sum = 0, sxy = 0, tm = (L - 1) / 2, first = d[ws * nch + c], flat = true, bad = false, v;
        for (i = 0; i < L; i++) { v = d[(ws + i) * nch + c]; if (v >= 32767 || v <= -32768) { bad = true; break; } if (v !== first) flat = false; v = (v - off) * g; x[i] = v; sum += v; sxy += (i - tm) * v; }
        if (bad || flat) continue;
        var mean = sum / L, slope = sxy / (L * (L * L - 1) / 12);
        for (i = 0; i < L; i++) { v = x[i] - mean - slope * (i - tm); if (v > 200 || v < -200) { bad = true; break; } x[i] = v; }
        if (bad) continue;
        for (i = 0; i < N; i++) { re[i] = i < L ? x[i] * hann[i] : 0; im[i] = 0; }
        fft(re, im);
        for (k = k1; k <= k2; k++) psd[k] += re[k] * re[k] + im[k] * im[k];
        na++;
      }
      if (na >= 2) {
        var pd = 0, pth = 0, pa = 0, pb = 0, pt;
        for (k = k1; k <= k2; k++) { var f = k * df, sp = psd[k] / na; if (f < 4) pd += sp; else if (f < 8) pth += sp; else if (f < 13) pa += sp; else pb += sp; }
        pt = pd + pth + pa + pb;
        if (pt > 0) {
          var best = 0;
          for (k = kr1; k <= kr2; k++) { var sm = 0; for (j = Math.max(kt, k - hw); j <= Math.min(k2, k + hw); j++) sm += psd[j]; if (sm > best) best = sm; }
          for (sec = 0; sec < QSTEP; sec++) { var mn = Infinity, mx = -Infinity; for (i = sec * fs; i < (sec + 1) * fs; i++) { if (xf[i] < mn) mn = xf[i]; if (xf[i] > mx) mx = xf[i]; } p2[sec] = mx - mn; }
          o.ok[e] = 1; o.pd[e] = pd; o.pth[e] = pth; o.pa[e] = pa; o.pb[e] = pb; o.rhy[e] = best / na / pt; o.lo[e] = quant(p2, 0.1); o.hi[e] = quant(p2, 0.9);
        }
      }
      if (e % 40 === 0 && Date.now() - last > 60) { progress(c, e / ne); await tick(); if (stop()) return null; last = Date.now(); }
    }
    return o;
  }
  async function qeegAsync(rec, progress, stop) {
    var eeg = rec.eeg, E = Math.round(QSTEP * eeg.fs), ne = Math.floor(eeg.n / E), ch = [], c, e;
    for (c = 0; c < eeg.nch; c++) {
      var o = await qChannel(eeg, c, function (cc, f) { progress((cc + f) / eeg.nch); }, stop);
      if (!o) return null; ch.push(o);
    }
    var t = new Float64Array(ne); for (e = 0; e < ne; e++) t[e] = tOfSample(rec, e * E);
    return { step: QSTEP, ne: ne, t: t, nch: eeg.nch, ch: ch, side: [null, null], asy: null };
  }
  /* un lato = media dei suoi canali validi (4 canali: 1–2 sinistra, 3–4 destra; con 2 canali un solo lato) */
  function qSide(rec, s) {
    var q = rec.q; if (!q) return null; if (q.side[s]) return q.side[s];
    var idx = q.nch === 4 ? (s ? [2, 3] : [0, 1]) : (s ? [] : q.ch.map(function (_, i) { return i; }));
    if (!idx.length) return null;
    var n = q.ne, o = { ok: new Uint8Array(n), adr: nanArr(n), ra: nanArr(n), rhy: nanArr(n), lo: nanArr(n), hi: nanArr(n), pt: nanArr(n) }, e;
    for (e = 0; e < n; e++) {
      var m = 0, pd = 0, pth = 0, pa = 0, pb = 0, rh = 0, lo = 0, hi = 0;
      idx.forEach(function (c) { var h = q.ch[c]; if (h.ok[e]) { m++; pd += h.pd[e]; pth += h.pth[e]; pa += h.pa[e]; pb += h.pb[e]; rh += h.rhy[e]; lo += h.lo[e]; hi += h.hi[e]; } });
      if (!m) continue;
      pd /= m; pth /= m; pa /= m; pb /= m; var pt = pd + pth + pa + pb;
      o.ok[e] = 1; o.adr[e] = pd > 0 ? pa / pd : NaN; o.ra[e] = 100 * pa / pt; o.rhy[e] = rh / m; o.lo[e] = lo / m; o.hi[e] = hi / m; o.pt[e] = pt;
    }
    q.side[s] = o; return o;
  }
  /* asimmetria epoca per epoca: 100 × (potenza sinistra − destra) / somma; serve che entrambi i lati siano validi */
  function qAsy(rec) {
    var q = rec.q; if (!q) return null; if (q.asy) return q.asy;
    var L = qSide(rec, 0), R = qSide(rec, 1), a = nanArr(q.ne);
    if (L && R) for (var e = 0; e < q.ne; e++) if (L.ok[e] && R.ok[e]) a[e] = 100 * (L.pt[e] - R.pt[e]) / (L.pt[e] + R.pt[e]);
    q.asy = a; return a;
  }
  function sdOf(a) { if (a.length < 2) return NaN; var mu = a.reduce(function (x, y) { return x + y; }, 0) / a.length; return Math.sqrt(a.reduce(function (x, y) { return x + (y - mu) * (y - mu); }, 0) / (a.length - 1)); }
  function meanOf(a) { a = a.filter(fin); return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN; }
  /* indici di un lato nel tratto [a, b) in secondi */
  function qWin(rec, s, a, b) {
    var q = rec.q, d = qSide(rec, s); if (!d) return null;
    var i0 = lowerBound(q.t, a), i1 = lowerBound(q.t, b), adr = [], ra = [], lo = [], hi = [], rit = 0, cont = 0, n = 0, mins = {}, i;
    for (i = i0; i < i1; i++) {
      if (!d.ok[i]) continue; n++;
      if (fin(d.adr[i])) adr.push(d.adr[i]);
      ra.push(d.ra[i]); lo.push(d.lo[i]); hi.push(d.hi[i]);
      if (d.rhy[i] >= QRHY) rit++; if (d.lo[i] >= QAEEG) cont++;
      var mk = Math.floor(q.t[i] / 60); (mins[mk] = mins[mk] || []).push(d.ra[i]);
    }
    var mm = Object.keys(mins).map(function (k) { return median(mins[k]); });
    return { n: n, tot: i1 - i0, adr: median(adr), ra: median(ra), rav: mm.length >= 5 ? sdOf(mm) : NaN, rit: n ? 100 * rit / n : NaN, cont: n ? 100 * cont / n : NaN, lo: median(lo), hi: median(hi) };
  }
  function qAsym(rec, a, b) {
    var q = rec.q, as = qAsy(rec); if (!as) return NaN;
    var i0 = lowerBound(q.t, a), i1 = lowerBound(q.t, b), v = [], i;
    for (i = i0; i < i1; i++) if (fin(as[i])) v.push(as[i]);
    return v.length >= 30 ? median(v) : NaN;
  }
  /* ---------- dati simulati (passano dagli stessi lettori dei file veri) ---------- */
  function demoFiles() {
    var fs = 128, T = 2400, nch = 4, data = new Int16Array(T * fs * nch), r = 11, i, c, s, bg = [0, 0, 0, 0];
    function rnd() { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; }
    var ph = [0.3, 1.1, 2.0, 2.9];
    for (i = 0; i < T * fs; i++) {
      var t = i / fs, phase = Math.min(3, Math.floor(t / 600));
      for (c = 0; c < nch; c++) {
        bg[c] = 0.95 * bg[c] + rnd() * 4;             // fondo che cala con la frequenza, come nell'EEG
        var u5 = t % 5, env = u5 < 1.6 ? Math.sin(Math.PI * u5 / 1.6) : 0, spindle = Math.sin(2 * Math.PI * 13 * t + ph[c]) * 10 * env;   // fusi di 1,6 s ogni 5 s
        var slow = Math.sin(2 * Math.PI * 1.1 * t + ph[c] + 2 * Math.sin(t / 3)) * 16 + Math.sin(2 * Math.PI * 2.3 * t + c) * 7, v;
        if (phase === 0) v = slow + spindle + bg[c];
        else if (phase === 1) { var u = t % 9; v = u < 2.5 ? Math.sin(Math.PI * u / 2.5) * (slow * 1.4 + Math.sin(2 * Math.PI * 13 * t + c) * 12 + Math.sin(2 * Math.PI * 5.5 * t + c) * 14) + bg[c] : rnd() * 3; }
        else if (phase === 2) v = c < 2 ? slow + spindle + bg[c] : slow * 0.75 + bg[c] * 0.6;
        else v = c < 2 ? Math.sin(2 * Math.PI * 5 * t + ph[c]) * 30 + Math.sin(2 * Math.PI * 5.4 * t + c) * 8 + bg[c] * 0.5 : slow * 0.75 + bg[c] * 0.6;   // crisi simulata a sinistra: onda regolare a 5 Hz
        if (t > 300 && t < 320) v += Math.sin(2 * Math.PI * 0.7 * t) * 400 + rnd() * 200;          // artefatto da movimento
        data[i * nch + c] = clamp(Math.round(v / 0.05 - 3000), -32768, 32767);
      }
    }
    var names = ['SR12', 'SEF08', 'MEDFRQ08', 'DB13U01', 'TOTPOW08', 'EMGLOW01', 'SQI10', 'ASYM09'];
    function w(x) { return String(x).padStart(8); }
    var l0 = ['S_HDR3', 'VISTA', '3.50'].concat(names.map(function (_, k) { return k ? '' : 'Ch 1'; }), names.map(function (_, k) { return k ? '' : 'Ch 3'; })).map(w).join('|');
    var l1 = ['Time', 'PIC_ID', 'X'].concat(names, names).map(w).join('|'), rows = [l0, l1], sup = new Float64Array(T);
    for (s = 0; s < T; s++) {                       // soppressione: tratti di 0,5 s entro ±5 µV, media degli ultimi 63 s
      var nq = 0; for (var hs = 0; hs < 2; hs++) { var mx = 0; for (i = s * fs + hs * 64; i < s * fs + (hs + 1) * 64; i++) mx = Math.max(mx, Math.abs((data[i * nch] + 3000) * 0.05)); if (mx < 5) nq++; }
      sup[s] = nq / 2;
    }
    for (s = 0; s < T; s++) {
      var ph_ = Math.min(3, Math.floor(s / 600)), m = 0, sr = 0; for (i = Math.max(0, s - 62); i <= s; i++) { sr += sup[i]; m++; } sr = 100 * sr / m;
      var art = s >= 300 && s < 320, sides = [0, 1].map(function (side) {
        var d2 = ph_ === 2 && side === 1;
        return [sr.toFixed(1), ((ph_ === 3 ? 6.5 : d2 ? 7 : ph_ === 1 ? 11 : 12.5) + rnd()).toFixed(1), ((d2 ? 1.8 : 2.5) + rnd() * 0.4).toFixed(1), (ph_ === 3 ? 40 + 22 * Math.sin(s / 40) + rnd() * 3 : (ph_ === 1 ? 14 : d2 ? 36 : 45) + rnd() * 6).toFixed(1), ((d2 ? 55 : ph_ === 1 ? 54 : 59) + rnd()).toFixed(1), (31 + rnd() * 4).toFixed(1), art ? '12.0' : '98.0', side ? '-3276.8' : (ph_ === 3 ? 76 + rnd() * 3 : ph_ === 2 ? (68 + rnd() * 4) : (50 + rnd() * 5)).toFixed(1)];
      });
      var hh = 8 + Math.floor(s / 3600), mm = Math.floor(s / 60) % 60;
      rows.push(['01/01/2000 ' + pad(hh) + ':' + pad(mm) + ':' + pad(s % 60), '1', '0'].concat(sides[0], sides[1]).map(w).join('|'));
    }
    var hdr = new ArrayBuffer(2048), dv = new DataView(hdr);
    dv.setInt16(184, nch, true); dv.setInt16(186, fs, true);
    for (c = 0; c < nch; c++) { dv.setFloat32(702 + 4 * c, 0.05, true); dv.setFloat32(766 + 4 * c, -3000, true); }
    return { spa: rows.join('\n'), hdr: hdr, raw: data.buffer };
  }

  /* ---------- caricamento ---------- */
  var st = { recs: [], sel: 0, view: null, err: '', note: '', msg: '', demo: false, start: null };
  var own = S.perCase(st);
  var job = 0, busy = '';
  function when(t) { var d = new Date(t * 1000); return d.getUTCFullYear() < 1990 ? 'orologio non impostato' : pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function durTxt(s) { s = Math.round(s); if (s < 120) return s + ' s'; if (s < 7200) return Math.round(s / 60) + ' min'; return Math.floor(s / 3600) + ' h ' + pad(Math.round(s % 3600 / 60) % 60) + ' min'; }
  function liveEntry(rec, demo) { return { live: true, rec: rec, label: (demo ? 'Dati simulati' : rec.eeg ? 'EEG completo (Live Data) · ' + when(rec.t0) : 'Live Data senza EEG grezzo · ' + when(rec.t0)) + ' · ' + durTxt(rec.T) }; }
  function histEntries(h, starts) {
    return segments(h, starts).reverse().map(function (s) { return { live: false, h: h, seg: s, rec: null, valid: s.valid, label: 'Storico · ' + when(h.time[s.a]) + ' · ' + durTxt(h.time[s.b - 1] - h.time[s.a] + 60) + ' (' + s.valid + ' min validi)' }; });
  }
  function recOf(i) { var e = st.recs[i]; if (!e) return null; if (!e.rec) e.rec = segmentRec(e.h, e.seg); return e.rec; }

  /* raggruppa i file per nome (senza estensione) e cartella, poi li legge */
  async function readFiles(list) {
    var groups = {}, out = { recs: [], note: [] };
    Array.prototype.forEach.call(list, function (f) {
      var path = f.webkitRelativePath || f.name, m = /^(.*)\.([^./]+)$/.exec(path); if (!m) return;
      var ext = m[2].toLowerCase(); if (['spa', 'r2a', 'r4a', 'h_a', 'm_a'].indexOf(ext) < 0) return;
      (groups[m[1].toLowerCase()] = groups[m[1].toLowerCase()] || {})[ext] = f;
    });
    var names = Object.keys(groups).sort(), i;
    for (i = 0; i < names.length; i++) {
      var g = groups[names[i]], raw = g.r4a || g.r2a, spa = g.spa ? await g.spa.text() : null, hist = spa !== null && /^\s*HISTORY/.test(spa);
      if (hist) {
        var h = parseHistory(spa);
        if (!h) { out.note.push('Uno storico non è leggibile.'); continue; }
        var starts = g.m_a ? parseStarts(await g.m_a.text()) : [];
        if (!g.m_a) out.note.push('Manca il file .m_a dello storico: le registrazioni sono divise solo dai buchi di oltre 10 minuti.');
        var es = histEntries(h, starts); if (!es.length) out.note.push('Nello storico non ci sono tratti con almeno 5 minuti di segnale valido.');
        out.recs = out.recs.concat(es);
      } else if (spa !== null || raw) {
        var rec = spa !== null ? parseLive(spa) : null;
        if (spa !== null && !rec) { out.note.push('Un file di tendenze (.spa) ha un formato che non riconosco.'); }
        if (raw) {
          var hdr = g.h_a ? parseHeader(await g.h_a.arrayBuffer()) : null, eeg = makeEeg(await raw.arrayBuffer(), hdr, g.r4a ? 'r4a' : 'r2a');
          if (!hdr) out.note.push('Manca o non è leggibile l\'intestazione .h_a: uso ' + eeg.nch + ' canali a 128 Hz con la scala abituale (0,05 µV per passo).');
          if (!rec) rec = { kind: 'live', step: 1, t0: 0, time: new Float64Array(0), L: null, R: null, asym: new Float32Array(0), eeg: eeg, T: eeg.n / eeg.fs };
          else {
            rec.eeg = eeg;
            var diff = eeg.n / eeg.fs - rec.time.length;
            if (Math.abs(diff) > 30) out.note.push('L\'EEG grezzo (' + durTxt(eeg.n / eeg.fs) + ') e le tendenze (' + durTxt(rec.time.length) + ') non hanno la stessa durata: li allineo dall\'inizio, controlla che i tempi coincidano.');
          }
        }
        if (rec) out.recs.push(liveEntry(rec, false));
      }
    }
    out.recs.sort(function (a, b) { return (b.live && b.rec.eeg ? 1 : 0) - (a.live && a.rec.eeg ? 1 : 0); });
    return out;
  }
  function defaultSel(recs) {
    var i; for (i = 0; i < recs.length; i++) if (recs[i].live) return i;
    for (i = 0; i < recs.length; i++) if (recs[i].valid >= 30) return i;
    return 0;
  }
  function loadFiles(list) {
    if (!list || !list.length) return Promise.resolve();
    own(); var who = S.state().current, my = ++job; busy = 'Lettura dei file…'; st.err = ''; render();
    return readFiles(list).then(function (out) {
      if (my !== job || S.state().current !== who) return;
      busy = ''; st.demo = false; st.note = out.note.join(' ');
      if (!out.recs.length) { st.recs = []; st.err = 'Non trovo dati del BIS in questi file: servono i file .spa (e, per l\'EEG, .r4a o .r2a con .h_a) della cartella esportata dal monitor.'; render(); return; }
      st.recs = out.recs; return select(defaultSel(out.recs));
    }).catch(function () { if (my !== job) return; busy = ''; st.err = 'Lettura dei file non riuscita (file troppo grande o danneggiato).'; render(); });
  }
  /* giornata di ricovero e ora proposte per l'inizio della registrazione: l'ora è quella dell'orologio del monitor */
  function startOf(rec) {
    var c = S.cur(), d = c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1, x = new Date(rec.t0 * 1000);
    return { d: d, hm: x.getUTCFullYear() < 1990 ? '08:00' : pad(x.getUTCHours()) + ':' + pad(x.getUTCMinutes()) };
  }
  function select(i) {
    st.sel = i; st.view = null; st.err = ''; st.msg = ''; job++; busy = '';
    var rec = recOf(i); st.start = rec ? startOf(rec) : null;
    render();
    return computeQ();
  }
  /* calcola gli indici dall'EEG grezzo, se non sono già pronti */
  function computeQ() {
    var rec = st.recs.length ? recOf(st.sel) : null;
    if (!rec || !rec.eeg || rec.q) return Promise.resolve();
    var my = ++job, who = S.state().current;
    return qeegAsync(rec, function (f) { busy = 'Calcolo degli indici dall\'EEG… ' + Math.round(100 * f) + '%'; var e = $('#eg-prog'); if (e) e.textContent = busy; }, function () { return my !== job || S.state().current !== who; })
      .then(function (q) { if (!q) return; busy = ''; rec.q = q; render(); });
  }
  function useDemo() {
    own(); job++; var f = demoFiles(), rec = parseLive(f.spa); rec.eeg = makeEeg(f.raw, parseHeader(f.hdr), 'r4a');
    st.recs = [liveEntry(rec, true)]; st.demo = true; st.note = ''; busy = '';
    return select(0);
  }

  /* ---------- scheda ---------- */
  var ML = 52, MR = 62;                            // margini comuni (a destra c'è la barra dei colori)
  function full(rec) { return Math.max(rec.T, rec.eeg ? tOfSample(rec, rec.eeg.n) : 0, 1); }
  function view(rec) { return st.view || { a: 0, b: full(rec) }; }
  function inMinutes(rec) { return rec.kind === 'live' && full(rec) <= 3 * 3600; }   // asse in minuti fino a 3 ore, poi ora dell'orologio
  function opts(list, sel) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  var OVER = '<div class="eg-sel" hidden></div>';
  /* avviso: che un lato sia sinistro o destro non è scritto in un documento del produttore */
  var SIDE_SHORT = 'Sinistra e destra sono dedotti dai file, non da un documento del produttore: confrontali con il monitor.';
  function sideLong(rec) {
    return rec.kind === 'hist' ? 'Nello storico il file dichiara solo l\'inizio delle colonne «RIGHT»: che le altre siano la sinistra è dedotto, e così il verso dell\'asimmetria (quota di potenza a sinistra). Non è scritto in un documento del produttore: la prima volta confrontalo con il monitor.'
      : 'Sinistra = canali 1–2 e destra = canali 3–4, e l\'asimmetria come quota di potenza a sinistra, sono <b>dedotti dai file</b> (impedenze e valori dello storico), non da un documento del produttore: la prima volta confrontali con il monitor.';
  }
  var EXPORT_HELP = '<details class="small" style="max-width:90ch;margin-top:8px"><summary>Come esportare dal monitor BIS VISTA</summary><p style="margin-top:6px">Chiavetta nella porta USB rettangolare sul retro, poi Menu → Next → Export Data. <b>Live Data</b>: tendenze al secondo ed EEG grezzo (file .r4a), serve per gli indici dall\'EEG (alfa/delta, ampiezza, ritmicità, asimmetria). <b>History Data</b>: una riga al minuto di molte registrazioni, senza EEG né SEF. Infine Begin Export. Qui scegli la cartella creata sulla chiavetta (o i file .spa, .r4a o .r2a, .h_a, .m_a). I file restano nel browser: non vengono inviati né salvati.</p></details>';
  function render() {
    var host = $('#eeg-card'); if (!host) return;
    if (own()) { job++; busy = ''; }
    var rec = st.recs.length ? recOf(st.sel) : null;
    var h = '<div class="f-act"><label class="btn primary file">Scegli la cartella esportata<input type="file" id="eg-dir" webkitdirectory multiple hidden></label><label class="btn file">Scegli i singoli file<input type="file" id="eg-files" multiple hidden></label><button class="btn" id="eg-demo">Prova con dati simulati</button></div>' + EXPORT_HELP;
    if (st.err) h += '<p class="f-msg bad">' + esc(st.err) + '</p>';
    if (busy && !(rec && rec.eeg)) h += '<p class="small" id="eg-prog" role="status">' + esc(busy) + '</p>';
    if (rec) {
      var bil = !!(rec.L && rec.R);
      h += '<div class="f-top" style="margin-top:14px"><label class="f-lab">Registrazione (' + st.recs.length + ')<select id="eg-sel">' + st.recs.map(function (e, i) { return '<option value="' + i + '"' + (i === st.sel ? ' selected' : '') + '>' + esc(e.label) + '</option>'; }).join('') + '</select></label></div>';
      if (st.demo) h += '<p class="cx-verdict warn">Dati simulati: 10 minuti di sedazione con onde lente e fusi, 10 di burst suppression, 10 con il lato destro attenuato, 10 con attività regolare a 5 Hz a sinistra (crisi simulata). Non sono di un paziente.</p>';
      if (st.note) h += '<p class="small">' + esc(st.note) + '</p>';
      if (rec.kind === 'hist') h += '<p class="small">Storico al minuto: ci sono BIS (medio, minimo, massimo), soppressione, EMG, qualità del segnale e asimmetria. <b>Non ci sono EEG grezzo né SEF</b>, quindi mancano gli indici dall\'EEG (alfa/delta, ampiezza, ritmicità): per quelli serve l\'esportazione «Live Data» con il file dell\'EEG grezzo.</p>';
      else if (!rec.eeg) h += '<p class="small">Non c\'è il file dell\'EEG grezzo (.r4a o .r2a): mancano gli indici dall\'EEG (alfa/delta, ampiezza, ritmicità, asimmetria calcolata).</p>';
      else if (!rec.q) h += '<p class="small" id="eg-prog" role="status">' + esc(busy || 'Calcolo degli indici dall\'EEG…') + '</p>';
      h += '<div class="eg-bar"><div class="toggles"><button class="tg" id="eg-all">Tutta la registrazione</button><button class="tg" id="eg-in">Ingrandisci</button><button class="tg" id="eg-out">Allarga</button><button class="tg" id="eg-back" aria-label="Indietro nel tempo">◀</button><button class="tg" id="eg-fwd" aria-label="Avanti nel tempo">▶</button></div><span class="small" id="eg-win"></span></div>' +
        '<p class="small">Trascina sui grafici per ingrandire un tratto, doppio clic per tornare a tutto.</p>';
      h += '<div id="eg-find"></div>';
      if (rec.L) h += '<h4 style="margin-top:20px">Grafici' + (bil ? ' <span class="small"><span class="eg-key" style="--k:var(--s-icp)">sinistra</span> <span class="eg-key" style="--k:var(--s-map)">destra</span></span>' : '') + '</h4>' + (bil || (rec.eeg && rec.eeg.nch === 4) ? '<p class="small eg-side">' + SIDE_SHORT + '</p>' : '') + '<div class="eg-charts" id="eg-charts"><div id="eg-trends"></div>' + OVER + '</div>';
      h += '<h4 style="margin-top:18px">Riepilogo del tratto visibile ' + BT.evBtn('eeg_sr') + '</h4><div id="eg-sum"></div>';
      h += '<h4 style="margin-top:18px">Salva nel caso</h4>';
      var cs = S.cur();
      if (st.demo) h += '<p class="small">Con i dati simulati non si salva nulla nel caso.</p>';
      else if (!cs) h += '<p class="small">Seleziona o crea un caso per salvare il riepilogo orario.</p>';
      else h += '<p class="small" style="max-width:84ch">Salva un riepilogo per ogni ora della registrazione (BIS, soppressione, SEF95, EMG e, se c\'è l\'EEG grezzo, alfa/delta, variabilità dell\'alfa, ritmicità, asimmetria e continuità): compare nel Trend (scheda BIS), in «Da guardare» e nella Sintesi. Se ricarichi la stessa registrazione, i riepiloghi orari già salvati nello stesso tratto vengono sostituiti.</p>' +
        '<div class="f-top"><label class="f-lab">Giornata di ricovero dell\'inizio<input type="number" id="eg-day" min="1" max="99" value="' + (st.start ? st.start.d : 1) + '"></label><label class="f-lab">Ora di inizio<input type="time" id="eg-hm" value="' + (st.start ? st.start.hm : '08:00') + '"></label><button class="btn primary" id="eg-save">Salva i riepiloghi orari</button></div>' +
        (st.msg ? '<p class="small" role="status">' + esc(st.msg) + '</p>' : '');
      h += '<div class="cx-lim"><h4>Limiti</h4><ul><li>Solo derivazioni frontali: un tracciato tranquillo non esclude crisi o ischemia altrove. Non è un cEEG: davanti a un dubbio clinico, né un avviso né un tracciato «pulito» sostituiscono l\'EEG standard o continuo.</li><li>BIS, SR, SEF95 e asimmetria del monitor vengono da algoritmi del produttore, non pubblicati e sviluppati per l\'anestesia. Gli indici dall\'EEG grezzo sono calcolati dall\'app con soglie di progetto, non validate sul BIS del cerebroleso.</li><li>Muscolo (EMG), movimento, elettrobisturi e sedativi (propofol, dexmedetomidina: alfa e fusi) alterano numeri e indici: controlla la qualità del segnale, la terapia in corso e il tracciato sul monitor.</li>' +
        (rec.R || (rec.eeg && rec.eeg.nch === 4) ? '<li>' + sideLong(rec) + '</li>' : '') + '</ul></div>';
    }
    host.innerHTML = h; bind(rec); if (rec) draw(rec);
  }
  function setView(rec, a, b) {
    var all = full(rec), min = rec.kind === 'hist' ? 600 : 20;
    if (a === null) st.view = null;
    else { var span = Math.max(min, b - a); if (span >= all) st.view = null; else { var lo = clamp((a + b) / 2 - span / 2, 0, all - span); st.view = { a: lo, b: lo + span }; } }
    draw(rec);
  }
  /* sui grafici: trascinare ingrandisce, doppio clic torna a tutto */
  function attach(rec, box) {
    var drag = null, sel = box.querySelector('.eg-sel');
    function px(e) { return e.clientX - box.getBoundingClientRect().left; }
    function tAt(x) { var v = view(rec), W = box.clientWidth; return v.a + (clamp(x, ML, W - MR) - ML) / (W - ML - MR) * (v.b - v.a); }
    box.onpointerdown = function (e) { if (e.button > 0) return; var x = px(e); if (x < ML || x > box.clientWidth - MR) return; drag = { x: x }; try { box.setPointerCapture(e.pointerId); } catch (er) { /* evento sintetico */ } };
    box.onpointermove = function (e) { if (!drag) return; var x = clamp(px(e), ML, box.clientWidth - MR); if (Math.abs(x - drag.x) < 5) { sel.hidden = true; return; } sel.hidden = false; sel.style.left = Math.min(x, drag.x) + 'px'; sel.style.width = Math.abs(x - drag.x) + 'px'; };
    box.onpointerup = function (e) {
      if (!drag) return; var x = px(e), x0 = drag.x; drag = null; sel.hidden = true;
      if (Math.abs(x - x0) >= 5) setView(rec, tAt(Math.min(x, x0)), tAt(Math.max(x, x0)));
    };
    box.onpointercancel = function () { drag = null; sel.hidden = true; };
    box.ondblclick = function () { setView(rec, null); };
  }
  function bind(rec) {
    ['#eg-files', '#eg-dir'].forEach(function (id) { var e = $(id); if (e) e.onchange = function () { loadFiles(Array.prototype.slice.call(this.files)); this.value = ''; }; });
    var dm = $('#eg-demo'); if (dm) dm.onclick = useDemo;
    if (!rec) return;
    $('#eg-sel').onchange = function () { select(+this.value); };
    function zoom(k) { var v = view(rec), c = (v.a + v.b) / 2, s = (v.b - v.a) * k; setView(rec, c - s / 2, c + s / 2); }
    $('#eg-all').onclick = function () { setView(rec, null); };
    $('#eg-in').onclick = function () { zoom(0.5); }; $('#eg-out').onclick = function () { zoom(2); };
    $('#eg-back').onclick = function () { var v = view(rec), s = (v.b - v.a) / 2; setView(rec, v.a - s, v.b - s); };
    $('#eg-fwd').onclick = function () { var v = view(rec), s = (v.b - v.a) / 2; setView(rec, v.a + s, v.b + s); };
    Array.prototype.forEach.call(document.querySelectorAll('#eeg-card .eg-charts'), function (box) { attach(rec, box); });
    var sv = $('#eg-save'); if (sv) sv.onclick = saveCase;
  }
  /* ---------- salvataggio nel caso: un riepilogo per ogni ora ---------- */
  function spanOf(e) { var m = (S.dayOf(e.t) - 1) * 1440 + (+S.hmOf(e.t).slice(0, 2)) * 60 + (+S.hmOf(e.t).slice(3)); return { a: m - e.v.dur / 2, b: m + e.v.dur / 2 }; }   // tratto coperto da un riepilogo, in minuti dall'inizio della giornata 1
  function saveCase() {
    if (own()) { render(); return; }
    var c = S.cur(), rec = st.recs.length ? recOf(st.sel) : null; if (!c || !rec) return;
    var dd = Math.round(Number($('#eg-day').value)), hm = $('#eg-hm').value;
    if (!(dd >= 1 && dd <= 99) || !/^\d\d:\d\d$/.test(hm)) { st.msg = 'Indica giornata di ricovero (1–99) e ora di inizio.'; render(); return; }
    st.start = { d: dd, hm: hm };
    var sm = +hm.slice(0, 2) * 60 + +hm.slice(3), A = (dd - 1) * 1440 + sm, Tt = full(rec), add = [], bad = '';
    for (var a = 0; a < Tt; a += 3600) {
      var b = Math.min(Tt, a + 3600); if (b - a < 1200) continue;                  // meno di 20 minuti: non si riassume
      var v = summaryVals(rec, a, b); if (!fin(v.bis)) continue;
      v.ini = (sm + Math.round(a / 60)) % 1440; v.dur = Math.round((b - a) / 60);
      var mid = sm + Math.round((a + b) / 120), t = S.mk(dd, pad(Math.floor(mid / 60)) + ':' + pad(mid % 60)), r = S.validate('bis', t, v);
      if (!r.ok) { bad = r.err; continue; } add.push({ t: t, k: 'bis', v: r.v });
    }
    if (!add.length) { st.msg = bad || 'Nessun tratto di almeno 20 minuti con BIS valido da riassumere.'; render(); return; }
    var B = A + Math.round(Tt / 60), drop = c.entries.filter(function (e) { if (e.k !== 'bis' || e.v.dur === undefined) return false; var g = spanOf(e); return g.a < B && g.b > A; }).map(function (e) { return e.id; });
    if (!S.replaceEntries(drop, add)) { st.msg = 'Salvataggio non riuscito (spazio del browser pieno?).'; render(); return; }
    st.msg = 'Salvati ' + add.length + ' riepiloghi orari' + (drop.length ? ' (sostituiti ' + drop.length + ' già presenti nello stesso tratto)' : '') + ', dalla giornata ' + dd + ' alle ' + hm + '. Li trovi nel Trend (scheda BIS), in «Da guardare» e nella Sintesi.'; render();
  }

  /* ---------- disegno ---------- */
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888'; }
  var STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];
  function clock(rec, t, sec) { var x = rec.t0 + t, d = new Date(x * 1000); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + (sec ? ':' + pad(d.getUTCSeconds()) : ''); }
  function axis(rec, W, caption) {
    var v = view(rec), span = v.b - v.a, pw = W - ML - MR, n = Math.max(2, Math.floor(pw / 80)), step = STEPS.filter(function (s) { return span / s <= n; })[0] || 172800, mins = inMinutes(rec), s = '<svg viewBox="0 0 ' + W + ' ' + (caption ? 32 : 18) + '">';
    for (var t = mins ? Math.ceil(v.a / step) * step : Math.ceil((rec.t0 + v.a) / step) * step - rec.t0; t <= v.b; t += step) {
      var x = ML + pw * (t - v.a) / span, day = Math.floor((rec.t0 + t) / 86400) - Math.floor(rec.t0 / 86400);
      var lab = mins ? (step >= 60 ? nf(t / 60) : Math.floor(t / 60) + ':' + pad(Math.round(t % 60))) : (day ? '+' + day + 'g ' : '') + clock(rec, t, step < 60);
      s += '<line class="g-day" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="0" y2="4"/><text class="g-txt" x="' + x.toFixed(1) + '" y="14" text-anchor="' + (x > W - MR - 14 ? 'end' : x < ML + 14 ? 'start' : 'middle') + '">' + lab + '</text>';
    }
    if (caption) s += '<text class="g-ttl" x="' + (ML + pw / 2) + '" y="29" text-anchor="middle">' + (mins ? 'Tempo (minuti)' : 'Ora') + '</text>';
    return s + '</svg>';
  }
  /* tratti continui di una serie nella finestra: se i campioni sono più dei pixel, media per pixel */
  function paths(rec, val, ok, a, b, nbins) {
    var t = rec.time, i0 = lowerBound(t, a - rec.step), i1 = lowerBound(t, b + rec.step), out = [], cur = null, i;
    function push(tt, v) { if (!cur) { cur = []; out.push(cur); } cur.push([tt, v]); }
    if (i1 - i0 <= nbins) {
      for (i = i0; i < i1; i++) { var v = val[i]; if (v !== v || (ok && !ok[i])) { cur = null; continue; } if (i > i0 && t[i] - t[i - 1] > 2.5 * rec.step) cur = null; push(t[i], v); }
    } else {
      var w = (b - a) / nbins; i = i0;
      for (var k = 0; k < nbins; k++) {
        var hi = a + (k + 1) * w, s = 0, n = 0;
        for (; i < i1 && t[i] < hi; i++) { var y = val[i]; if (t[i] >= a + k * w && y === y && (!ok || ok[i])) { s += y; n++; } }
        if (n) push(a + (k + 0.5) * w, s / n); else cur = null;
      }
    }
    return out;
  }
  var COL = ['var(--s-icp)', 'var(--s-map)'];
  function panel(rec, W, o) {
    var v = view(rec), H = o.h || 100, T = 17, B = 5, pw = W - ML - MR, X = function (t) { return ML + pw * (t - v.a) / (v.b - v.a); }, Y = function (y) { return T + (H - T - B) * (1 - (clamp(y, o.lo, o.hi) - o.lo) / (o.hi - o.lo)); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.t) + '"><clipPath id="egc-' + o.id + '"><rect x="' + ML + '" y="0" width="' + pw + '" height="' + H + '"/></clipPath>';
    o.ticks.forEach(function (y, ti) { s += '<line class="g-grid" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + Y(y).toFixed(1) + '" y2="' + Y(y).toFixed(1) + '"/><text class="g-txt" x="' + (ML - 6) + '" y="' + (Y(y) + 3.5).toFixed(1) + '" text-anchor="end">' + (o.tl ? o.tl[ti] : nf(y, 0)) + '</text>'; });
    if (o.ref !== undefined) s += '<line class="ln ln-warn" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + Y(o.ref).toFixed(1) + '" y2="' + Y(o.ref).toFixed(1) + '"/>';
    s += '<g clip-path="url(#egc-' + o.id + ')">';
    o.series.forEach(function (q) {
      if (q.band) {                                // fascia minimo-massimo dello storico
        var lo = q.band[0], hi = q.band[1];
        paths(rec, hi, q.ok, v.a, v.b, pw).forEach(function (seg, k) { var low = paths(rec, lo, q.ok, v.a, v.b, pw)[k]; if (!low) return; s += '<path style="fill:' + q.c + ';opacity:.13" d="M' + seg.map(function (p) { return X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('L') + 'L' + low.slice().reverse().map(function (p) { return X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('L') + 'Z"/>'; });
      }
      var d = ''; paths(rec, q.v, q.ok, v.a, v.b, pw).forEach(function (seg) { d += 'M' + seg.map(function (p) { return X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('L') + (seg.length === 1 ? 'h0.1' : ''); });
      if (d) s += '<path class="sl" style="stroke:' + q.c + ';stroke-width:1.3" d="' + d + '"/>';
    });
    return s + '</g><text class="g-ttl" x="' + (ML + 4) + '" y="11">' + esc(o.t) + '</text></svg>';
  }
  /* pannelli degli indici dall'EEG grezzo: un punto ogni 10 s, sullo stesso asse del tempo */
  function qPanels(rec, W) {
    var q = rec.q, qr = Object.create(rec); qr.time = q.t; qr.step = QSTEP; qr.eeg = null;   // senza eeg, così la durata resta quella della registrazione
    function sides(fn) { return [0, 1].map(function (s) { var d = qSide(rec, s); return d ? fn(d, s) : null; }).filter(Boolean); }
    var top = 1, all = []; sides(function (d) { for (var i = 0; i < d.adr.length; i++) if (fin(d.adr[i])) all.push(d.adr[i]); });
    var p98 = quant(all, 0.98); [1, 2, 5, 10, 20, 50].some(function (x) { top = x; return x >= p98; });
    function AT(x) { return !fin(x) ? NaN : x < 10 ? x / 2 : Math.min(10, 5 + 5 * Math.log10(x / 10)); }   // 0–10 µV lineare nella metà bassa, 10–100 µV logaritmico in quella alta
    var tf = function (a) { return Float32Array.from(a, AT); };
    var h = panel(qr, W, { id: 'adr', t: 'Rapporto alfa/delta (dall\'EEG grezzo)', lo: 0, hi: top, ticks: [0, top / 2, top], tl: ['0', nf(top / 2, top < 2 ? 1 : 0), nf(top, 0)], series: sides(function (d, s) { return { v: d.adr, ok: null, c: COL[s] }; }) });
    h += panel(qr, W, { id: 'aeeg', t: 'Ampiezza (margini inferiore e superiore, µV; scala 0–10 lineare, poi logaritmica)', h: 120, lo: 0, hi: 10, ticks: [0, 2.5, 5, 7.5, 10], tl: ['0', '5', '10', '30', '100'], series: sides(function (d, s) { var lo = tf(d.lo), hi = tf(d.hi), mid = lo.map(function (x, i) { return (x + hi[i]) / 2; }); return { v: mid, ok: null, c: COL[s], band: [lo, hi] }; }) });
    h += panel(qr, W, { id: 'rhy', t: 'Ritmicità (0–1; da 0,5 attività regolare)', h: 90, lo: 0, hi: 1, ticks: [0, 0.5, 1], tl: ['0', '0,5', '1'], ref: 0.5, series: sides(function (d, s) { return { v: d.rhy, ok: null, c: COL[s] }; }) });
    if (rec.R) h += panel(qr, W, { id: 'asyq', t: 'Asimmetria dall\'EEG grezzo (% potenza, sinistra − destra)', h: 90, lo: -100, hi: 100, ticks: [-100, -50, 0, 50, 100], ref: 0, series: [{ v: qAsy(rec), ok: null, c: 'var(--s-prx)' }] });
    return h;
  }
  function maxOf(a, ok) { var m = -Infinity; for (var i = 0; i < a.length; i++) if (a[i] > m && (!ok || ok[i])) m = a[i]; return m; }
  function drawTrends(rec, W) {
    var host = $('#eg-trends'); if (!host) return;
    var sides = [rec.L, rec.R].filter(function (x) { return x; });
    function ser(key, masked) { return sides.map(function (d, i) { return { v: d[key], ok: masked ? d.ok : key === 'emg' ? d.on : null, c: COL[i], band: key === 'bis' && d.bmin ? [d.bmin, d.bmax] : null }; }); }
    var srMax = Math.max.apply(null, sides.map(function (d) { return maxOf(d.sr, d.ok); })), srTop = srMax > 40 ? 100 : srMax > 20 ? 40 : 20;
    var h = panel(rec, W, { id: 'bis', t: 'BIS' + (rec.kind === 'hist' ? ' (medio; fascia = minimo–massimo)' : ''), h: 130, lo: 0, hi: 100, ticks: [0, 20, 40, 60, 80, 100], series: ser('bis', true) }) +
      panel(rec, W, { id: 'sr', t: 'Rapporto di soppressione (%)', lo: 0, hi: srTop, ticks: [0, srTop / 2, srTop], series: ser('sr', true) });
    if (rec.kind === 'live') h += panel(rec, W, { id: 'sef', t: 'SEF95 del monitor (Hz)', lo: 0, hi: 30, ticks: [0, 10, 20, 30], series: ser('sef', true) });
    if (rec.q) h += qPanels(rec, W);
    h += panel(rec, W, { id: 'emg', t: 'EMG (dB)', h: 80, lo: 25, hi: 60, ticks: [30, 45, 60], series: ser('emg', false) });
    if (rec.R && !rec.q) h += panel(rec, W, { id: 'asym', t: 'Asimmetria: quota a sinistra (dedotta dai file)', h: 90, lo: 0, hi: 100, ticks: [0, 25, 50, 75, 100], ref: 50, series: [{ v: rec.asym, ok: rec.asymOk, c: 'var(--s-prx)' }] });
    h += panel(rec, W, { id: 'sqi', t: 'Qualità (SQI): sotto 50 numeri nascosti', h: 74, lo: 0, hi: 100, ticks: [0, 50, 100], ref: 50, series: ser('sqi', false) }) + axis(rec, W, true);
    host.innerHTML = h;
  }
  /* valori del tratto [a, b): solo campioni con segnale valido */
  function stats(rec, d, a, b) {
    var i0 = lowerBound(rec.time, a), i1 = lowerBound(rec.time, b), bis = [], sr = [], sef = [], mf = [], emg = [], sq = [], nok = 0, i, supp = 0;
    for (i = i0; i < i1; i++) {
      if (d.on[i] && fin(d.emg[i])) emg.push(d.emg[i]);
      if (d.on[i] && fin(d.sqi[i])) sq.push(d.sqi[i]);
      if (!d.ok[i]) continue; nok++;
      if (fin(d.bis[i])) bis.push(d.bis[i]);
      if (fin(d.sr[i])) { sr.push(d.sr[i]); if (d.sr[i] > 0) supp++; }
      if (d.sef && fin(d.sef[i])) sef.push(d.sef[i]);
      if (d.mf && fin(d.mf[i])) mf.push(d.mf[i]);
    }
    return { n: i1 - i0, valid: i1 > i0 ? 100 * nok / (i1 - i0) : NaN, bis: median(bis), q1: quant(bis, 0.25), q3: quant(bis, 0.75), sr: median(sr), srMax: sr.length ? maxOf(sr) : NaN, pSupp: sr.length ? 100 * supp / sr.length : NaN, sef: median(sef), mf: median(mf), emg: median(emg), sqi: median(sq) };
  }
  /* ---------- riepilogo di un tratto (per la tabella, per gli avvisi e per il salvataggio nel caso) ---------- */
  function bisSD(rec, d, a, b) {                   // deviazione standard delle mediane al minuto del BIS, solo con qualità sufficiente
    var i0 = lowerBound(rec.time, a), i1 = lowerBound(rec.time, b), g = {}, i;
    for (i = i0; i < i1; i++) if (d.ok[i] && fin(d.bis[i])) { var k = Math.floor(rec.time[i] / 60); (g[k] = g[k] || []).push(d.bis[i]); }
    var m = Object.keys(g).map(function (k) { return median(g[k]); });
    return m.length >= 5 ? sdOf(m) : NaN;
  }
  function summaryVals(rec, a, b) {
    var v = {}, sides = [rec.L, rec.R].filter(function (x) { return x; }), ss = sides.map(function (d) { return stats(rec, d, a, b); });
    function put(k, x, dec) { if (fin(x)) v[k] = Math.round(x * Math.pow(10, dec)) / Math.pow(10, dec); }
    if (!sides.length) return v;
    put('bis', meanOf(ss.map(function (x) { return x.bis; })), 0);
    var srs = ss.map(function (x) { return x.sr; }).filter(fin); put('sr', srs.length ? Math.max.apply(null, srs) : NaN, 0);
    put('sqi', meanOf(ss.map(function (x) { return x.sqi; })), 0);
    put('sef', meanOf(ss.map(function (x) { return x.sef; })), 1);
    put('emg', meanOf(ss.map(function (x) { return x.emg; })), 0);
    put('bsd', meanOf(sides.map(function (d) { return bisSD(rec, d, a, b); })), 1);
    if (rec.q) {
      var qs = [0, 1].map(function (s) { return qWin(rec, s, a, b); }).filter(function (x) { return x && x.n >= 30; });      // almeno 5 minuti di EEG valido per lato
      if (qs.length) {
        put('adr', meanOf(qs.map(function (x) { return x.adr; })), 2); put('rav', meanOf(qs.map(function (x) { return x.rav; })), 1);
        put('rit', Math.max.apply(null, qs.map(function (x) { return x.rit; })), 0); put('cont', meanOf(qs.map(function (x) { return x.cont; })), 0);
      }
      put('asy', qAsym(rec, a, b), 0);
    }
    if (rec.R && !fin(v.asy)) {                    // senza EEG grezzo: asimmetria del monitor, nella stessa scala (2 × quota a sinistra − 100)
      var i0 = lowerBound(rec.time, a), i1 = lowerBound(rec.time, b), as = [];
      for (var i = i0; i < i1; i++) if (rec.asymOk[i] && fin(rec.asym[i])) as.push(2 * rec.asym[i] - 100);
      if (as.length >= 5) put('asy', median(as), 0);
    }
    return v;
  }
  /* avvisi del tratto visibile: le regole sono quelle di «Da guardare» (trend.js); l'alfa/delta si confronta con l'inizio della registrazione (finestre di 10 minuti) */
  function findings(rec, a, b) {
    var T = BT.trend, fl = T.eegFlags(summaryVals(rec, a, b), {});
    if (rec.q) {
      var vals = [], w, Tt = full(rec);
      for (w = 0; w + 600 <= Tt; w += 600) { var qs = [0, 1].map(function (s) { return qWin(rec, s, w, w + 600); }).filter(function (x) { return x && x.n >= 12 && fin(x.adr); }); if (qs.length) vals.push(meanOf(qs.map(function (x) { return x.adr; }))); }
      var dd = T.adrDrop(vals, 6); if (dd) fl.push(T.adrFlag(dd));
    }
    var rank = { crit: 0, warn: 1, info: 2 };
    return fl.sort(function (x, y) { return rank[x.sev] - rank[y.sev]; });
  }
  function drawFind(rec) {
    var host = $('#eg-find'); if (!host) return;
    var v = view(rec), fl = findings(rec, v.a, v.b);
    host.innerHTML = '<h4 style="margin-top:16px">Da guardare nel tratto visibile ' + BT.evBtn('eeg_find') + '</h4>' + (fl.length ? '<ul class="alerts">' + fl.map(function (f) {
      return '<li class="al-' + f.sev + '"><span class="pill ' + (f.sev === 'info' ? 'new' : f.sev) + '">' + ({ crit: 'Attenzione', warn: 'Controllare', info: 'Nota' })[f.sev] + '</span><span class="al-t">' + esc(f.txt) + '</span><span class="lr">' + f.refs.map(function (r) { return BT.ui.refA(r); }).join('') + '</span></li>';
    }).join('') + '</ul>' : '<p class="small">Nessun quadro fuori dai criteri nel tratto visibile. Con le sole derivazioni frontali questo non esclude crisi, ischemia o altre alterazioni: valgono la clinica e l\'EEG.</p>');
  }
  function drawSum(rec) {
    var host = $('#eg-sum'); if (!host) return;
    var v = view(rec), h = '';
    if (rec.L) {
      var sides = [rec.L, rec.R].filter(function (x) { return x; }), s = sides.map(function (d) { return stats(rec, d, v.a, v.b); });
      var rows = [['BIS mediano (IQR)', function (x) { return '<b>' + nf(x.bis) + '</b>' + (fin(x.bis) ? ' (' + nf(x.q1) + '–' + nf(x.q3) + ')' : ''); }],
        ['Soppressione: mediana / massimo', function (x) { return nf(x.sr) + '% / ' + nf(x.srMax) + '%'; }],
        ['Tempo con soppressione > 0', function (x) { return nf(x.pSupp) + '%'; }]];
      if (rec.kind === 'live') rows.push(['SEF95 del monitor (mediano) ' + BT.evBtn('eeg_sef'), function (x) { return nf(x.sef, 1) + ' Hz'; }], ['Frequenza mediana', function (x) { return nf(x.mf, 1) + ' Hz'; }]);
      rows.push(['EMG mediano', function (x) { return nf(x.emg) + ' dB'; }], ['Tempo con SQI ≥ 50', function (x) { return nf(x.valid) + '%'; }]);
      var i0 = lowerBound(rec.time, v.a), i1 = lowerBound(rec.time, v.b), as = [];
      for (var i = i0; i < i1; i++) if (rec.asymOk[i] && fin(rec.asym[i])) as.push(rec.asym[i]);
      h += '<div class="reg-w"><table class="reg"><thead><tr><th>Dal monitor</th>' + (rec.R ? '<th>Sinistra</th><th>Destra</th>' : '<th>Valore</th>') + '</tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td>' + r[0] + '</td>' + s.map(function (x) { return '<td class="mono">' + r[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') +
        (rec.R ? '<tr><td>Asimmetria mediana (quota a sinistra, dedotta dai file; 50 = lati uguali) ' + BT.evBtn('eeg_asym') + '</td><td class="mono" colspan="2">' + nf(median(as)) + '%' + (as.length ? ' (IQR ' + nf(quant(as, 0.25)) + '–' + nf(quant(as, 0.75)) + ')' : '') + '</td></tr>' : '') + '</tbody></table></div>';
    } else h = '<p class="small">Senza il file delle tendenze (.spa) non ci sono numeri del monitor.</p>';
    if (rec.q) {
      var qs = [rec.L, rec.R].map(function (d, s) { return d ? qWin(rec, s, v.a, v.b) : null; }).filter(function (x) { return x; });
      var qr = [['Rapporto alfa/delta (mediano)', function (x) { return nf(x.adr, 2); }], ['Alfa relativa (mediana)', function (x) { return nf(x.ra) + '%'; }],
        ['Variabilità dell\'alfa relativa (DS tra minuti)', function (x) { return nf(x.rav, 1) + ' punti %'; }], ['Ampiezza: margine inferiore – superiore (mediana)', function (x) { return nf(x.lo, 1) + ' – ' + nf(x.hi, 1) + ' µV'; }],
        ['Epoche continue (margine inferiore ≥ 5 µV)', function (x) { return nf(x.cont) + '%'; }], ['Epoche ritmiche (da 0,5)', function (x) { return nf(x.rit) + '%'; }], ['EEG valido (epoche da 10 s)', function (x) { return nf(100 * x.n / Math.max(1, x.tot)) + '%'; }]];
      var as = qAsym(rec, v.a, v.b);
      h += '<div class="reg-w" style="margin-top:12px"><table class="reg"><thead><tr><th>Dall\'EEG grezzo ' + BT.evBtn('eeg_qeeg') + '</th>' + (rec.R ? '<th>Sinistra</th><th>Destra</th>' : '<th>Valore</th>') + '</tr></thead><tbody>' +
        qr.map(function (r) { return '<tr><td>' + r[0] + '</td>' + qs.map(function (x) { return '<td class="mono">' + r[1](x) + '</td>'; }).join('') + '</tr>'; }).join('') +
        (rec.R ? '<tr><td>Asimmetria (potenza sinistra − destra, % della somma)</td><td class="mono" colspan="2">' + nf(as) + '%</td></tr>' : '') + '</tbody></table></div>';
    }
    host.innerHTML = h;
  }
  function draw(rec) {
    var box = document.querySelector('#eeg-card .eg-charts'), W = Math.max(320, box ? box.clientWidth : $('#eeg-card').clientWidth - 40), v = view(rec);
    drawFind(rec); drawTrends(rec, W); drawSum(rec);
    var w = $('#eg-win'); if (w) w.textContent = when(rec.t0 + v.a) + ' – ' + when(rec.t0 + v.b) + ' · ' + durTxt(v.b - v.a);
  }
  var rz = null;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { var p = $('#tab-eeg'); if (p && !p.hidden && st.recs.length) draw(recOf(st.sel)); }, 150); });

  BT.hooks = BT.hooks || {};
  var prev = BT.hooks.eeg;
  BT.hooks.eeg = function () { if (prev) prev(); render(); };
  BT.eeg = { parseLive: parseLive, parseHistory: parseHistory, parseStarts: parseStarts, segments: segments, segmentRec: segmentRec, parseHeader: parseHeader, makeEeg: makeEeg, qeeg: qeegAsync, qSide: qSide, qWin: qWin, qAsym: qAsym, summaryVals: summaryVals, findings: findings, fft: fft, stats: stats, tOfSample: tOfSample, demoFiles: demoFiles, loadFiles: loadFiles, readFiles: readFiles, useDemo: useDemo, render: render, save: saveCase, state: st };
})();
