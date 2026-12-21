/* BrainTrack: EEG dal monitor BIS VISTA.
   Il monitor esporta su chiavetta due tipi di dati:
   - «Live Data»: tendenze al secondo (.spa), EEG grezzo (.r4a a 4 canali o .r2a a 2) e la sua intestazione (.h_a);
   - «History Data»: una riga al minuto per molte registrazioni (.spa), con l'elenco degli avvii nel registro (.m_a). Non contiene EEG.
   Dai dati grezzi di un canale l'app calcola la densitometria spettrale (DSA) e ne descrive il quadro. Tutto resta nel browser: nulla viene salvato.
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
    hirsch2021: { pmid: '33475321', doi: '10.1097/WNP.0000000000000806', lab: 'Hirsch 2021 (ACNS)', cit: 'Hirsch LJ, et al. American Clinical Neurophysiology Society\'s Standardized Critical Care EEG Terminology: 2021 Version. J Clin Neurophysiol 2021;38(1):1-29.' }
  });
  Object.assign(BT.EVNAMES, { eeg_dsa: 'DSA (densitometria spettrale)', eeg_sef: 'SEF95 e bande di frequenza', eeg_sr: 'Soppressione (SR)', eeg_asym: 'Asimmetria tra i lati' });
  Object.assign(BT.EV, {
    eeg_dsa: [
      { k: 'Misurazione', t: 'Densitometria calcolata da BrainTrack sull\'EEG grezzo di un canale con il metodo multitaper, su tratti di 3 secondi con 0,5 s di sovrapposizione (come nell\'articolo di riferimento); 5 finestre sinusoidali. Potenza in dB (µV²/Hz), scala fissa da −25 a 10 dB per confrontare registrazioni diverse. I tratti con ampiezza oltre 200 µV, saturati o piatti restano in bianco. Può differire dalla DSA del monitor.', r: ['purdon2015', 'prerau2017'] },
      { k: 'Scelta di progetto', t: 'Il titolo sopra il grafico descrive lo spettro medio del tratto visibile: «soppressione» se il SR mediano del monitor è almeno 10%; «onde lente e delta» se fanno almeno metà della potenza fino a 20 Hz; «alfa o fusi» se tra 8 e 16 Hz c\'è un picco di almeno 3 dB sopra l\'andamento di fondo. Criteri scelti per l\'app, non validati: la descrizione va confermata sul grafico e sul tracciato del monitor.', r: [] },
      { k: 'Evidenza e limiti', t: 'Le firme spettrali dipendono dal farmaco e sono descritte in anestesia: nel cerebroleso possono essere alterate, e la densitometria va letta sapendo cosa è in infusione.', r: ['purdon2015'] },
      { k: 'Evidenza e limiti', t: 'In 15 pazienti in coma con stato epilettico non convulsivo la DSA del BIS bilaterale mostrava toni rossi continui o intermittenti, SEF in banda delta-theta, con o senza asimmetria e BIS molto variabile, diversamente dalla sedazione profonda. Studio retrospettivo: non è un criterio diagnostico.', r: ['hernandez2016'] },
      { k: 'Evidenza e limiti', t: 'Il calo del rapporto alfa/delta come segnale di ischemia cerebrale ritardata dopo ESA è stato studiato sul cEEG completo (9 casi su 34 pazienti; poi studio prospettico), non sulle derivazioni frontali del BIS: le percentuali per banda sotto il titolo sono solo descrittive.', r: ['claassen2004', 'rosenthal2018'] },
      { k: 'Evidenza e limiti', t: 'Guardare sempre il tracciato sul monitor: in un caso di stato epilettico non convulsivo ricorrente punte e punta-onda erano visibili nell\'EEG grezzo mentre BIS e SR restavano invariati.', r: ['ntahe2018'] },
      { k: 'Evidenza e limiti', t: 'Quattro derivazioni frontali non esplorano il resto della corteccia: un tracciato senza anomalie non esclude crisi né ischemia. L\'EEG standard o continuo resta il riferimento.', r: ['gimson2021', 'musialowicz2010'] }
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
  /* densitometria di un canale: metodo multitaper (5 finestre sinusoidali) su tratti di 3 s con 0,5 s di sovrapposizione */
  var DSA_COLS = 1800, FMAX = 30, TAPERS = 5;
  function dsaPlan(eeg) {
    var L = Math.round(3 * eeg.fs), N = 1; while (N < L) N <<= 1;
    var step = Math.round(2.5 * eeg.fs), nep = eeg.n >= L ? Math.floor((eeg.n - L) / step) + 1 : 0, k = Math.max(1, Math.ceil(nep / DSA_COLS)), ncol = Math.ceil(nep / k), df = eeg.fs / N, nb = Math.floor(FMAX / df) + 1;
    var p = { L: L, N: N, step: step, nep: nep, k: k, ncol: ncol, df: df, nb: nb, pow: new Float32Array(ncol * nb), cnt: new Uint16Array(ncol), tap: [], x: new Float64Array(L), re: new Float64Array(N), im: new Float64Array(N) };
    for (var q = 1; q <= TAPERS; q++) { var w = new Float64Array(L); for (var i = 0; i < L; i++) w[i] = Math.sqrt(2 / (L + 1)) * Math.sin(Math.PI * q * (i + 1) / (L + 1)); p.tap.push(w); }
    return p;
  }
  /* un tratto: toglie la retta di tendenza, scarta saturazioni, segnale piatto e ampiezze oltre 200 µV */
  function dsaEpoch(eeg, p, c, e) {
    var L = p.L, s0 = e * p.step, nch = eeg.nch, d = eeg.data, g = eeg.gain[c], off = eeg.off[c], x = p.x, re = p.re, im = p.im, i, q, v, sum = 0, sxy = 0, tm = (L - 1) / 2, first = d[s0 * nch + c], flat = true;
    for (i = 0; i < L; i++) { v = d[(s0 + i) * nch + c]; if (v >= 32767 || v <= -32768) return false; if (v !== first) flat = false; v = (v - off) * g; x[i] = v; sum += v; sxy += (i - tm) * v; }
    if (flat) return false;
    var mean = sum / L, slope = sxy / (L * (L * L - 1) / 12);
    for (i = 0; i < L; i++) { v = x[i] - mean - slope * (i - tm); if (v > 200 || v < -200) return false; x[i] = v; }
    var col = Math.floor(e / p.k), base = col * p.nb, sc = 2 / (eeg.fs * TAPERS);
    for (q = 0; q < TAPERS; q++) {
      var w = p.tap[q];
      for (i = 0; i < p.N; i++) { re[i] = i < L ? x[i] * w[i] : 0; im[i] = 0; }
      fft(re, im);
      for (i = 0; i < p.nb; i++) p.pow[base + i] += (re[i] * re[i] + im[i] * im[i]) * sc;
    }
    p.cnt[col]++;
    return true;
  }
  function dsaFinish(rec, p) {
    var nb = p.nb, ncol = p.ncol, j, b, good = 0, sample = [];
    var out = { ncol: ncol, nb: nb, df: p.df, pow: p.pow, cnt: p.cnt, a: new Float64Array(ncol), b: new Float64Array(ncol), nep: p.nep };
    for (j = 0; j < ncol; j++) {
      var n = p.cnt[j], base = j * nb;
      out.a[j] = tOfSample(rec, j * p.k * p.step + (p.L - p.step) / 2); out.b[j] = tOfSample(rec, Math.min(p.nep, (j + 1) * p.k) * p.step + (p.L - p.step) / 2);
      good += n;
      for (b = 0; b < nb; b++) p.pow[base + b] = n ? p.pow[base + b] / n : NaN;
      if (n) for (b = 2; b < nb; b += 4) sample.push(10 * Math.log10(p.pow[base + b] + 1e-12));
    }
    out.rej = p.nep ? 100 * (1 - good / p.nep) : NaN;
    var lo = quant(sample, 0.05), hi = quant(sample, 0.99);
    out.auto = fin(lo) ? [Math.floor(lo), Math.ceil(Math.max(hi, lo + 10))] : [-25, 10];
    return out;
  }
  function dsaSync(rec, c) { var p = dsaPlan(rec.eeg); for (var e = 0; e < p.nep; e++) dsaEpoch(rec.eeg, p, c || 0, e); return dsaFinish(rec, p); }
  function tick() { return new Promise(function (ok) { setTimeout(ok, 0); }); }
  async function dsaAsync(rec, c, progress, stop) {
    var p = dsaPlan(rec.eeg), last = Date.now();
    for (var e = 0; e < p.nep; e++) {
      dsaEpoch(rec.eeg, p, c, e);
      if (e % 32 === 0 && Date.now() - last > 60) { progress(e / p.nep); await tick(); if (stop()) return null; last = Date.now(); }
    }
    return dsaFinish(rec, p);
  }

  /* spettro medio del tratto [a, b): bande, voltaggio e picco alfa o fusi sopra l'andamento di fondo */
  var BANDS = [['lente e delta', 0.5, 4], ['theta', 4, 8], ['alfa', 8, 13], ['beta', 13, 20.01]];
  function describe(d, a, b) {
    var nb = d.nb, sp = new Float64Array(nb), n = 0, all = 0, i, j;
    for (j = 0; j < d.ncol; j++) { var t = (d.a[j] + d.b[j]) / 2; if (t < a || t >= b) continue; all++; if (!d.cnt[j]) continue; n++; for (i = 0; i < nb; i++) sp[i] += d.pow[j * nb + i]; }
    var r = { n: n, rej: all ? 100 * (all - n) / all : NaN, low: false, band: [], peak: null };
    if (!n) return r;
    for (i = 0; i < nb; i++) sp[i] /= n;
    var lo = Math.ceil(0.5 / d.df), hi = Math.min(nb - 1, Math.floor(20 / d.df)), tot = 0;
    for (i = lo; i <= hi; i++) tot += sp[i];
    r.low = !(tot * d.df >= 4);                    // sotto 2 µV efficaci
    r.band = BANDS.map(function (bd) { var s = 0; for (var k = lo; k <= hi; k++) if (k * d.df >= bd[1] && k * d.df < bd[2]) s += sp[k]; return 100 * s / tot; });
    function db(k) { return 10 * Math.log10(sp[k] + 1e-12); }
    function meanDb(f1, f2) { var s = 0, m = 0; for (var k = Math.ceil(f1 / d.df); k <= Math.floor(f2 / d.df); k++) { s += db(k); m++; } return s / m; }
    var y1 = meanDb(5, 7), y2 = meanDb(17, 20), best = -Infinity, fp = null;   // fondo: retta in dB su log(frequenza) tra 6 e 18,5 Hz
    for (i = Math.ceil(8 / d.df); i <= Math.floor(16 / d.df); i++) { var ex = db(i) - (y1 + (y2 - y1) * Math.log(i * d.df / 6) / Math.log(18.5 / 6)); if (ex > best) { best = ex; fp = i * d.df; } }
    r.peak = !r.low && best >= 3 ? fp : null;
    return r;
  }
  function headline(r, sr) {
    if (!r.n) return 'nessun dato utilizzabile in questo tratto';
    if (fin(sr) && sr >= 10) return 'soppressione presente (SR mediano ' + nf(sr) + '%)';
    if (r.low) return 'voltaggio molto basso (meno di 2 µV efficaci)';
    var pk = r.peak ? 'attività a ' + nf(r.peak) + ' Hz (alfa o fusi)' : '';
    if (r.band[0] >= 50) return 'onde lente e delta' + (pk ? ' con ' + pk : ', senza picco alfa o fusi');
    return pk || 'attività distribuita, senza una banda prevalente';
  }

  /* ---------- dati simulati (passano dagli stessi lettori dei file veri) ---------- */
  function demoFiles() {
    var fs = 128, T = 1800, nch = 4, data = new Int16Array(T * fs * nch), r = 11, i, c, s, bg = [0, 0, 0, 0];
    function rnd() { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; }
    var ph = [0.3, 1.1, 2.0, 2.9];
    for (i = 0; i < T * fs; i++) {
      var t = i / fs, phase = t < 600 ? 0 : t < 1200 ? 1 : 2;
      for (c = 0; c < nch; c++) {
        bg[c] = 0.95 * bg[c] + rnd() * 4;             // fondo che cala con la frequenza, come nell'EEG
        var u5 = t % 5, env = u5 < 1.6 ? Math.sin(Math.PI * u5 / 1.6) : 0, spindle = Math.sin(2 * Math.PI * 13 * t + ph[c]) * 10 * env;   // fusi di 1,6 s ogni 5 s
        var slow = Math.sin(2 * Math.PI * 1.1 * t + ph[c] + 2 * Math.sin(t / 3)) * 16 + Math.sin(2 * Math.PI * 2.3 * t + c) * 7, v;
        if (phase === 0) v = slow + spindle + bg[c];
        else if (phase === 1) { var u = t % 9; v = u < 2.5 ? Math.sin(Math.PI * u / 2.5) * (slow * 1.4 + Math.sin(2 * Math.PI * 13 * t + c) * 12 + Math.sin(2 * Math.PI * 5.5 * t + c) * 14) + bg[c] : rnd() * 3; }
        else v = c < 2 ? slow + spindle + bg[c] : slow * 0.75 + bg[c] * 0.6;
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
      var ph_ = s < 600 ? 0 : s < 1200 ? 1 : 2, m = 0, sr = 0; for (i = Math.max(0, s - 62); i <= s; i++) { sr += sup[i]; m++; } sr = 100 * sr / m;
      var art = s >= 300 && s < 320, sides = [0, 1].map(function (side) {
        var d2 = ph_ === 2 && side === 1;
        return [sr.toFixed(1), ((d2 ? 7 : ph_ === 1 ? 11 : 12.5) + rnd()).toFixed(1), ((d2 ? 1.8 : 2.5) + rnd() * 0.4).toFixed(1), ((ph_ === 1 ? 14 : d2 ? 36 : 45) + rnd() * 6).toFixed(1), ((d2 ? 55 : ph_ === 1 ? 54 : 59) + rnd()).toFixed(1), (31 + rnd() * 4).toFixed(1), art ? '12.0' : '98.0', side ? '-3276.8' : (ph_ === 2 ? (68 + rnd() * 4) : (50 + rnd() * 5)).toFixed(1)];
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
  var st = { recs: [], sel: 0, view: null, ch: 0, fmax: 20, scale: '-25,10', err: '', note: '', demo: false };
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
  function select(i) {
    st.sel = i; st.view = null; st.err = ''; job++; busy = '';
    render();
    return computeDsa();
  }
  function setChannel(c) { st.ch = c; job++; busy = ''; render(); return computeDsa(); }
  /* calcola la densitometria del solo canale scelto, se non è già pronta */
  function computeDsa() {
    var rec = st.recs.length ? recOf(st.sel) : null;
    if (!rec || !rec.eeg) return Promise.resolve();
    var ch = st.ch = Math.min(st.ch, rec.eeg.nch - 1);
    rec.dsa = rec.dsa || [];
    if (rec.dsa[ch]) return Promise.resolve();
    var my = ++job, who = S.state().current;
    return dsaAsync(rec, ch, function (f) { busy = 'Calcolo della densitometria… ' + Math.round(100 * f) + '%'; var e = $('#eg-prog'); if (e) e.textContent = busy; }, function () { return my !== job || S.state().current !== who; })
      .then(function (d) { if (!d) return; busy = ''; rec.dsa[ch] = d; render(); });
  }
  function useDemo() {
    own(); job++; var f = demoFiles(), rec = parseLive(f.spa); rec.eeg = makeEeg(f.raw, parseHeader(f.hdr), 'r4a');
    st.recs = [liveEntry(rec, true)]; st.demo = true; st.note = ''; st.ch = 0; busy = '';
    return select(0);
  }

  /* ---------- scheda ---------- */
  var ML = 52, MR = 62;                            // margini comuni (a destra c'è la barra dei colori)
  function full(rec) { return Math.max(rec.T, rec.eeg ? tOfSample(rec, rec.eeg.n) : 0, 1); }
  function view(rec) { return st.view || { a: 0, b: full(rec) }; }
  function side(rec) { return rec.eeg && rec.eeg.nch === 4 && st.ch >= 2 && rec.R ? rec.R : rec.L; }
  function inMinutes(rec) { return rec.kind === 'live' && full(rec) <= 3 * 3600; }   // asse in minuti fino a 3 ore, poi ora dell'orologio
  function opts(list, sel) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  var OVER = '<div class="eg-sel" hidden></div>';
  var READ = '<details class="eg-how"><summary>Come leggere la densitometria</summary><p class="small">Il colore è la potenza (rosso alta, blu bassa) a ogni frequenza, minuto per minuto. Quadri descritti in anestesia con EEG frontale; nel cerebroleso possono essere alterati.</p><ul class="small">' +
    '<li><b>Dexmedetomidina</b>: onde lente e delta con fusi a 9–15 Hz di 1–2 s (striature tra 9 e 15 Hz); a dose più alta restano soprattutto onde lente.</li>' +
    '<li><b>Propofol</b>, paziente non cosciente: onde lente e delta più una banda alfa continua; in sedazione leggera attività beta-gamma.</li>' +
    '<li><b>Sevoflurano</b>: simile al propofol; a dosi alte si aggiunge il theta e il colore diventa uniforme fino all\'alfa.</li>' +
    '<li><b>Ketamina</b>: attività rapida a 25–32 Hz con onde lente irregolari (porta le frequenze a 30 Hz).</li>' +
    '<li><b>Burst suppression</b>: righe verticali, attività alternata a silenzio.</li></ul>';
  /* avviso: che un lato sia sinistro o destro non è scritto in un documento del produttore */
  var SIDE_SHORT = 'Sinistra e destra sono dedotti dai file, non da un documento del produttore: confrontali con il monitor.';
  function sideLong(rec) {
    return rec.kind === 'hist' ? 'Nello storico il file dichiara solo l\'inizio delle colonne «RIGHT»: che le altre siano la sinistra è dedotto, e così il verso dell\'asimmetria (quota di potenza a sinistra). Non è scritto in un documento del produttore: la prima volta confrontalo con il monitor.'
      : 'Sinistra = canali 1–2 e destra = canali 3–4, e l\'asimmetria come quota di potenza a sinistra, sono <b>dedotti dai file</b> (impedenze e valori dello storico), non da un documento del produttore: la prima volta confrontali con il monitor.';
  }
  function render() {
    var host = $('#eeg-card'); if (!host) return;
    if (own()) { job++; busy = ''; }
    var rec = st.recs.length ? recOf(st.sel) : null;
    var h = '<div class="f-act"><label class="btn primary file">Scegli la cartella esportata<input type="file" id="eg-dir" webkitdirectory multiple hidden></label><label class="btn file">Scegli i singoli file<input type="file" id="eg-files" multiple hidden></label><button class="btn" id="eg-demo">Prova con dati simulati</button></div>' +
      '<details class="small" style="max-width:90ch;margin-top:8px"><summary>Come esportare dal monitor BIS VISTA</summary><p style="margin-top:6px">Chiavetta nella porta USB rettangolare sul retro, poi Menu → Next → Export Data. <b>Live Data</b>: tendenze al secondo ed EEG grezzo, serve per la densitometria. <b>History Data</b>: una riga al minuto di molte registrazioni, senza EEG né SEF. Infine Begin Export. Qui scegli la cartella creata sulla chiavetta (o i file .spa, .r4a o .r2a, .h_a, .m_a). I file restano nel browser: non vengono inviati né salvati.</p></details>';
    if (st.err) h += '<p class="f-msg bad">' + esc(st.err) + '</p>';
    if (busy && !(rec && rec.eeg)) h += '<p class="small" id="eg-prog" role="status">' + esc(busy) + '</p>';
    if (rec) {
      var bil = !!(rec.L && rec.R), d = rec.eeg && rec.dsa && rec.dsa[st.ch];
      h += '<div class="f-top" style="margin-top:14px"><label class="f-lab">Registrazione (' + st.recs.length + ')<select id="eg-sel">' + st.recs.map(function (e, i) { return '<option value="' + i + '"' + (i === st.sel ? ' selected' : '') + '>' + esc(e.label) + '</option>'; }).join('') + '</select></label></div>';
      if (st.demo) h += '<p class="cx-verdict warn">Dati simulati: 10 minuti di sedazione con onde lente e fusi, 10 di burst suppression, 10 con il lato destro attenuato. Non sono di un paziente.</p>';
      if (st.note) h += '<p class="small">' + esc(st.note) + '</p>';
      if (rec.kind === 'hist') h += '<p class="small">Storico al minuto: ci sono BIS (medio, minimo, massimo), soppressione, EMG, qualità del segnale e asimmetria. <b>Non ci sono EEG grezzo né SEF</b>, quindi niente densitometria: per quella serve l\'esportazione «Live Data».</p>';
      else if (!rec.eeg) h += '<p class="small">Non c\'è il file dell\'EEG grezzo (.r4a o .r2a): niente densitometria.</p>';
      h += '<div class="eg-bar"><div class="toggles"><button class="tg" id="eg-all">Tutta la registrazione</button><button class="tg" id="eg-in">Ingrandisci</button><button class="tg" id="eg-out">Allarga</button><button class="tg" id="eg-back" aria-label="Indietro nel tempo">◀</button><button class="tg" id="eg-fwd" aria-label="Avanti nel tempo">▶</button></div><span class="small" id="eg-win"></span></div>' +
        '<p class="small">Trascina sui grafici per ingrandire un tratto, doppio clic per tornare a tutto' + '.</p>';
      if (rec.eeg) {
        h += '<div class="eg-h"><h4>Densitometria spettrale ' + BT.evBtn('eeg_dsa') + '</h4><div class="eg-ctl">' +
          '<label class="small">Canale <select id="eg-ch">' + opts(Array.from({ length: rec.eeg.nch }, function (_, c) { return [c, chName(rec.eeg.nch, c)]; }), st.ch) + '</select></label>' +
          '<label class="small">Frequenze <select id="eg-fmax">' + opts([[20, '0–20 Hz'], [30, '0–30 Hz']], st.fmax) + '</select></label>' +
          '<label class="small">Colori <select id="eg-scale">' + opts([['-25,10', 'da −25 a 10 dB'], ['-10,25', 'da −10 a 25 dB'], ['auto', 'automatici']], st.scale) + '</select></label></div></div>' + (rec.eeg.nch === 4 ? '<p class="small eg-side">' + SIDE_SHORT + '</p>' : '') +
          '<p class="eg-title" id="eg-title"></p><p class="small" id="eg-desc"></p>';
        if (d) h += '<div class="eg-charts" id="eg-dsabox"><canvas class="eg-dsa" role="img" aria-label="Densitometria spettrale"></canvas><div id="eg-dsax"></div>' + OVER + '</div>';
        else h += '<p class="small" id="eg-prog" role="status">' + esc(busy || 'Calcolo della densitometria…') + '</p>';
        h += READ + '<p class="small">' + BT.ui.refA('purdon2015') + '</p></details>';
      }
      if (rec.L) h += '<h4 style="margin-top:20px">Numeri del monitor' + (bil ? ' <span class="small"><span class="eg-key" style="--k:var(--s-icp)">sinistra</span> <span class="eg-key" style="--k:var(--s-map)">destra</span></span>' : '') + '</h4>' + (bil ? '<p class="small eg-side">' + SIDE_SHORT + '</p>' : '') + '<div class="eg-charts" id="eg-charts"><div id="eg-trends"></div>' + OVER + '</div>';
      h += '<h4 style="margin-top:18px">Riepilogo del tratto visibile ' + BT.evBtn('eeg_sr') + '</h4><div id="eg-sum"></div>';
      h += '<div class="cx-lim"><h4>Limiti</h4><ul><li>Solo derivazioni frontali: un tracciato tranquillo non esclude crisi o ischemia altrove. Non è un cEEG.</li><li>BIS, SR e asimmetria vengono da algoritmi del produttore, non pubblicati e sviluppati per l\'anestesia.</li><li>Muscolo (EMG), movimento, elettrobisturi e dispositivi alterano numeri e densitometria: controlla la qualità del segnale e il tracciato sul monitor.</li>' +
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
    if (!rec.eeg) return;
    $('#eg-ch').onchange = function () { setChannel(+this.value); };
    $('#eg-fmax').onchange = function () { st.fmax = +this.value; draw(rec); };
    $('#eg-scale').onchange = function () { st.scale = this.value; draw(rec); };
  }

  /* ---------- disegno ---------- */
  var LUT = (function () {                         // scala «jet», come nelle densitometrie della letteratura
    var out = [];
    for (var i = 0; i < 256; i++) { var x = i / 255; out.push([3, 2, 1].map(function (k) { return Math.round(255 * clamp(1.5 - Math.abs(4 * x - k), 0, 1)); })); }
    return out;
  })();
  function scaleRange(d) { return st.scale === 'auto' ? d.auto : st.scale.split(',').map(Number); }
  function dsaImage(d) {
    var rg = scaleRange(d), key = rg.join(',');
    if (d.img && d.img.key === key) return d.img.cv;
    var cv = document.createElement('canvas'); cv.width = Math.max(1, d.ncol); cv.height = d.nb;
    var ctx = cv.getContext('2d'), im = ctx.createImageData(cv.width, d.nb), j, b;
    for (j = 0; j < d.ncol; j++) for (b = 0; b < d.nb; b++) {
      var v = d.pow[j * d.nb + b]; if (v !== v) continue;
      var col = LUT[clamp(Math.round(255 * (10 * Math.log10(v + 1e-12) - rg[0]) / (rg[1] - rg[0])), 0, 255)], o = 4 * ((d.nb - 1 - b) * cv.width + j);
      im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255;
    }
    ctx.putImageData(im, 0, 0); d.img = { key: key, cv: cv };
    return cv;
  }
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888'; }
  function drawDsa(rec, canvas, W) {
    var d = rec.dsa[st.ch], v = view(rec), H = 230, T = 6, B = 6, dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + 'px';
    var ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
    var img = dsaImage(d), h = H - T - B, pw = W - ML - MR, bm = Math.min(d.nb - 1, Math.round(st.fmax / d.df)), rg = scaleRange(d), j, i;
    var X = function (t) { return ML + pw * (t - v.a) / (v.b - v.a); }, Y = function (f) { return T + h * (1 - f / st.fmax); };
    ctx.fillStyle = css('--surface-2'); ctx.fillRect(ML, T, pw, h);
    ctx.save(); ctx.beginPath(); ctx.rect(ML, T, pw, h); ctx.clip(); ctx.imageSmoothingEnabled = false;
    for (j = 0; j < d.ncol; j++) if (d.b[j] > v.a && d.a[j] < v.b) { var x0 = X(d.a[j]); ctx.drawImage(img, j, d.nb - 1 - bm, 1, bm + 1, x0, T, Math.max(0.6, X(d.b[j]) - x0) + 0.4, h); }
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    [4, 8, 13].forEach(function (f) { ctx.beginPath(); ctx.moveTo(ML, Y(f)); ctx.lineTo(ML + pw, Y(f)); ctx.stroke(); });
    ctx.setLineDash([]); ctx.font = '600 13px ' + css('--f-body'); ctx.textAlign = 'center';
    [['δ', 2], ['θ', 6], ['α', 10.5], ['β', (13 + st.fmax) / 2]].forEach(function (b) { ctx.fillStyle = 'rgba(12,20,34,.65)'; ctx.fillRect(ML + pw - 22, Y(b[1]) - 9, 18, 18); ctx.fillStyle = '#fff'; ctx.fillText(b[0], ML + pw - 13, Y(b[1]) + 4.5); });
    ctx.restore();
    var ink = css('--muted'), cx = W - MR + 8;
    ctx.fillStyle = ink; ctx.font = '10.5px ' + css('--f-mono'); ctx.textAlign = 'right';
    for (i = 0; i <= st.fmax; i += st.fmax > 20 ? 10 : 5) ctx.fillText(String(i), ML - 6, clamp(Y(i) + 3.5, 10, H - 2));
    for (i = 0; i < h; i++) { ctx.fillStyle = 'rgb(' + LUT[Math.round(255 * (1 - i / (h - 1)))].join(',') + ')'; ctx.fillRect(cx, T + i, 11, 1.2); }
    ctx.fillStyle = ink; ctx.textAlign = 'left';
    for (i = Math.ceil(rg[0] / 5) * 5; i <= rg[1]; i += 5) ctx.fillText(nf(i), cx + 15, clamp(T + h * (1 - (i - rg[0]) / (rg[1] - rg[0])) + 3.5, 10, H - 2));
    ctx.textAlign = 'center'; ctx.font = '11px ' + css('--f-body');
    [['Frequenza (Hz)', 13], ['Potenza (dB)', W - 6]].forEach(function (l) { ctx.save(); ctx.translate(l[1], T + h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(l[0], 0, 0); ctx.restore(); });
  }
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
    o.ticks.forEach(function (y) { s += '<line class="g-grid" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + Y(y).toFixed(1) + '" y2="' + Y(y).toFixed(1) + '"/><text class="g-txt" x="' + (ML - 6) + '" y="' + (Y(y) + 3.5).toFixed(1) + '" text-anchor="end">' + nf(y, 0) + '</text>'; });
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
  function maxOf(a, ok) { var m = -Infinity; for (var i = 0; i < a.length; i++) if (a[i] > m && (!ok || ok[i])) m = a[i]; return m; }
  function drawTrends(rec, W) {
    var host = $('#eg-trends'); if (!host) return;
    var sides = [rec.L, rec.R].filter(function (x) { return x; });
    function ser(key, masked) { return sides.map(function (d, i) { return { v: d[key], ok: masked ? d.ok : key === 'emg' ? d.on : null, c: COL[i], band: key === 'bis' && d.bmin ? [d.bmin, d.bmax] : null }; }); }
    var srMax = Math.max.apply(null, sides.map(function (d) { return maxOf(d.sr, d.ok); })), srTop = srMax > 40 ? 100 : srMax > 20 ? 40 : 20;
    var h = panel(rec, W, { id: 'bis', t: 'BIS' + (rec.kind === 'hist' ? ' (medio; fascia = minimo–massimo)' : ''), h: 130, lo: 0, hi: 100, ticks: [0, 20, 40, 60, 80, 100], series: ser('bis', true) }) +
      panel(rec, W, { id: 'sr', t: 'Rapporto di soppressione (%)', lo: 0, hi: srTop, ticks: [0, srTop / 2, srTop], series: ser('sr', true) });
    if (rec.kind === 'live') h += panel(rec, W, { id: 'sef', t: 'SEF95 del monitor (Hz)', lo: 0, hi: 30, ticks: [0, 10, 20, 30], series: ser('sef', true) });
    h += panel(rec, W, { id: 'emg', t: 'EMG (dB)', h: 80, lo: 25, hi: 60, ticks: [30, 45, 60], series: ser('emg', false) });
    if (rec.R) h += panel(rec, W, { id: 'asym', t: 'Asimmetria: quota a sinistra (dedotta dai file)', h: 90, lo: 0, hi: 100, ticks: [0, 25, 50, 75, 100], ref: 50, series: [{ v: rec.asym, ok: rec.asymOk, c: 'var(--s-prx)' }] });
    h += panel(rec, W, { id: 'sqi', t: 'Qualità (SQI): sotto 50 numeri nascosti', h: 74, lo: 0, hi: 100, ticks: [0, 50, 100], ref: 50, series: ser('sqi', false) }) + axis(rec, W, true);
    host.innerHTML = h;
  }
  /* valori del tratto [a, b): solo campioni con segnale valido */
  function stats(rec, d, a, b) {
    var i0 = lowerBound(rec.time, a), i1 = lowerBound(rec.time, b), bis = [], sr = [], sef = [], mf = [], emg = [], nok = 0, i, supp = 0;
    for (i = i0; i < i1; i++) {
      if (d.on[i] && fin(d.emg[i])) emg.push(d.emg[i]);
      if (!d.ok[i]) continue; nok++;
      if (fin(d.bis[i])) bis.push(d.bis[i]);
      if (fin(d.sr[i])) { sr.push(d.sr[i]); if (d.sr[i] > 0) supp++; }
      if (d.sef && fin(d.sef[i])) sef.push(d.sef[i]);
      if (d.mf && fin(d.mf[i])) mf.push(d.mf[i]);
    }
    return { n: i1 - i0, valid: i1 > i0 ? 100 * nok / (i1 - i0) : NaN, bis: median(bis), q1: quant(bis, 0.25), q3: quant(bis, 0.75), sr: median(sr), srMax: sr.length ? maxOf(sr) : NaN, pSupp: sr.length ? 100 * supp / sr.length : NaN, sef: median(sef), mf: median(mf), emg: median(emg) };
  }
  /* titolo che descrive il quadro, come nelle figure della letteratura */
  function drawTitle(rec) {
    var t = $('#eg-title'), e = $('#eg-desc'); if (!t) return;
    var d = rec.dsa && rec.dsa[st.ch]; if (!d) { t.textContent = ''; e.textContent = ''; return; }
    var v = view(rec), r = describe(d, v.a, v.b), mon = side(rec), sr = mon ? stats(rec, mon, v.a, v.b).sr : NaN, txt = headline(r, sr);
    t.textContent = chName(rec.eeg.nch, st.ch) + ': ' + txt;
    e.textContent = r.n ? 'Potenza fino a 20 Hz nel tratto visibile: ' + BANDS.map(function (b, i) { return b[0] + ' ' + nf(r.band[i]) + '%'; }).join(' · ') + (r.rej >= 1 ? ' · ' + nf(r.rej) + '% scartato per artefatti' : '') + '. Descrizione automatica, da confermare sul grafico.' : '';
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
    host.innerHTML = h;
  }
  function draw(rec) {
    var box = document.querySelector('#eeg-card .eg-charts'), W = Math.max(320, box ? box.clientWidth : $('#eeg-card').clientWidth - 40), v = view(rec);
    var dbox = $('#eg-dsabox'); if (dbox) { drawDsa(rec, dbox.querySelector('canvas'), W); $('#eg-dsax').innerHTML = axis(rec, W, true); }
    drawTitle(rec); drawTrends(rec, W); drawSum(rec);
    var w = $('#eg-win'); if (w) w.textContent = when(rec.t0 + v.a) + ' – ' + when(rec.t0 + v.b) + ' · ' + durTxt(v.b - v.a);
  }
  var rz = null;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { var p = $('#tab-eeg'); if (p && !p.hidden && st.recs.length) draw(recOf(st.sel)); }, 150); });

  BT.hooks = BT.hooks || {};
  var prev = BT.hooks.eeg;
  BT.hooks.eeg = function () { if (prev) prev(); render(); };
  BT.eeg = { parseLive: parseLive, parseHistory: parseHistory, parseStarts: parseStarts, segments: segments, segmentRec: segmentRec, parseHeader: parseHeader, makeEeg: makeEeg, dsaSync: dsaSync, describe: describe, headline: headline, fft: fft, stats: stats, tOfSample: tOfSample, demoFiles: demoFiles, loadFiles: loadFiles, readFiles: readFiles, useDemo: useDemo, setChannel: setChannel, render: render, state: st };
})();
