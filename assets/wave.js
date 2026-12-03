/* BrainTrack: forma d'onda dell'ICP (Codman / Cerelink) e rapporto P2/P1.
   Dai campioni della pressione intracranica l'app trova le pulsazioni, ne fa la media per blocchi di 30 secondi e individua
   i punti caratteristici P1, P2 e P3 (picchi, oppure «spalle» quando l'onda è liscia e i picchi non sono separati).
   P2/P1 = altezza di P2 / altezza di P1, entrambe misurate dal piede della pulsazione. Tempo a P1 = dal piede al punto P1.
   Si possono caricare più file consecutivi (per esempio le 24 ore esportate a pezzi da un'ora): vengono ordinati e analizzati uno
   alla volta. I marcatori trovati dall'app si possono correggere a mano. Le soglie di P2/P1 della letteratura vengono da studi
   con sensore non invasivo: qui sono estese alla forma d'onda invasiva e vanno lette con cautela. Date e ore dei file servono solo
   a ordinare i dati e a ricavare la frequenza: non vengono salvate. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 2 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fin(x) { return x !== null && x !== undefined && isFinite(x); }
  var BLK = 30, MAXMIN = 60;                     // blocchi di 30 s; si analizzano al massimo 60 minuti per file

  /* ---------- lettura del file ---------- */
  function toNum(s) { s = String(s).trim().replace(',', '.'); if (s === '') return NaN; var x = Number(s); return isFinite(x) ? x : NaN; }
  function parseText(text) {
    var lines = String(text).replace(/\r/g, '').split('\n').filter(function (l) { return l.trim() !== ''; });
    if (lines.length < 50) return { err: 'Il file è troppo corto per contenere una forma d\'onda.' };
    var l1 = lines[1] || '', best = null;           // separatore: tab, punto e virgola, virgola (se non è un decimale), spazio; altrimenti una sola colonna
    if (l1.indexOf('\t') >= 0) best = '\t'; else if (l1.indexOf(';') >= 0) best = ';';
    else if (l1.indexOf(',') >= 0 && !/^\s*-?\d+,\d+\s*$/.test(l1)) best = ',';
    else if (/^\s*\S+\s+\S+/.test(l1)) best = ' ';
    var cells = lines.map(function (l) { var p = best ? (best === ' ' ? l.trim().split(/\s+/) : l.trim().split(best)) : [l.trim()]; return p.map(function (x) { return x.trim().replace(/^"|"$/g, ''); }); });
    var firstNum = cells[0].every(function (x) { return fin(toNum(x)) || /^\d{1,2}:\d{2}/.test(x); });
    var head = firstNum ? cells[0].map(function (_, i) { return 'colonna ' + (i + 1); }) : cells[0];
    return { delim: best, head: head, rows: firstNum ? cells : cells.slice(1), headerless: firstNum };
  }
  function guess(head) {
    var g = { date: -1, time: -1, icp: -1 };
    head.forEach(function (h, i) { var s = h.toLowerCase(); if (g.date < 0 && /^(date|data|giorno)\b/.test(s)) g.date = i; else if (g.time < 0 && /time|ora\b|tempo|sec|msec|stamp/.test(s)) g.time = i; else if (g.icp < 0 && /icp|pic\b|press|wave|onda|mmhg/.test(s)) g.icp = i; });
    if (g.icp < 0) g.icp = head.length === 1 ? 0 : (g.time === 0 ? 1 : 0);
    return g;
  }
  function parseTime(s) {
    var m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?$/.exec(String(s).trim().replace(/^.*\s(?=\d{1,2}:)/, ''));
    if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0)) + (m[4] ? +('0.' + m[4]) : 0);
    return toNum(s);
  }
  function parseDay(s) {                           // secondi (UTC, arbitrari) dell'inizio del giorno; serve solo a ordinare i file
    var m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(String(s).trim());
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 1000;
    m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(String(s).trim());
    if (m) return Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]) / 1000;
    return 0;
  }
  /* restituisce { x: Float64Array dei campioni, fsAuto, startAbs (secondi, solo per ordinare i file), startTod (secondi dalla mezzanotte) } */
  function buildSeries(parsed, map, fsUser, unit) {
    var rows = parsed.rows, n = rows.length, x = new Float64Array(n), t = null, i, fsAuto = null, startAbs = 0, startTod = null;
    for (i = 0; i < n; i++) x[i] = toNum(rows[i][map.icp]);
    if (map.time >= 0) {
      t = new Float64Array(Math.min(n, 4000)); for (i = 0; i < t.length; i++) t[i] = parseTime(rows[i][map.time]);
      var d = []; for (i = 1; i < t.length; i++) if (t[i] > t[i - 1]) d.push(t[i] - t[i - 1]);
      d.sort(function (a, b) { return a - b; }); var dm = d.length ? d[d.length >> 1] : NaN;
      var u = unit === 'ms' ? 1000 : unit === 's' ? 1 : (/:/.test(String(rows[0][map.time])) ? 1 : (dm > 0.5 ? 1000 : 1));
      if (fin(dm) && dm > 0) fsAuto = u / dm;
      var t0 = parseTime(rows[0][map.time]); if (/:/.test(String(rows[0][map.time])) && fin(t0)) { startTod = t0; startAbs = t0 + (map.date >= 0 ? parseDay(rows[0][map.date]) : 0); }
    }
    return { x: x, fsAuto: fsAuto, startAbs: startAbs, startTod: startTod };
  }

  /* ---------- elaborazione ---------- */
  function fillGaps(x) {
    var n = x.length, y = new Float64Array(n), bad = new Uint8Array(n), last = -1, i, j;
    for (i = 0; i < n; i++) {
      if (fin(x[i])) {
        if (last >= 0 && i - last > 1) { for (j = last + 1; j < i; j++) { y[j] = x[last] + (x[i] - x[last]) * (j - last) / (i - last); bad[j] = 1; } }
        else if (last < 0) { for (j = 0; j < i; j++) { y[j] = x[i]; bad[j] = 1; } }
        y[i] = x[i]; last = i;
      }
    }
    if (last >= 0) for (j = last + 1; j < n; j++) { y[j] = x[last]; bad[j] = 1; } else return null;
    return { y: y, bad: bad };
  }
  function ma(y, w) {                              // media mobile centrata con somme cumulate
    var n = y.length, o = new Float64Array(n), c = new Float64Array(n + 1), h = w >> 1, i;
    if (w <= 1) { o.set(y); return o; }
    for (i = 0; i < n; i++) c[i + 1] = c[i] + y[i];
    for (i = 0; i < n; i++) { var a = Math.max(0, i - h), b = Math.min(n - 1, i + h); o[i] = (c[b + 1] - c[a]) / (b - a + 1); }
    return o;
  }
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quant(a, q) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : NaN; }
  function corr(a, b) {
    var n = a.length, ma_ = 0, mb = 0, i; for (i = 0; i < n; i++) { ma_ += a[i]; mb += b[i]; } ma_ /= n; mb /= n;
    var sab = 0, saa = 0, sbb = 0; for (i = 0; i < n; i++) { var da = a[i] - ma_, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
    return (saa > 0 && sbb > 0) ? sab / Math.sqrt(saa * sbb) : 0;
  }
  /* inizio delle pulsazioni: massimi della derivata (salita sistolica) e «piede» della salita (derivata sotto il 10% del massimo) */
  function onsets(s, fs) {
    var n = s.length, d = new Float64Array(n), i, j;
    for (i = 1; i < n - 1; i++) d[i] = (s[i + 1] - s[i - 1]) * fs / 2;
    var chunk = Math.round(fs), nch = Math.ceil(n / chunk), mx = new Float64Array(nch), half = Math.round(2.5 * fs);
    for (var k = 0; k < nch; k++) { var m = -Infinity; for (j = Math.max(0, k * chunk - half); j < Math.min(n, (k + 1) * chunk + half); j++) if (d[j] > m) m = d[j]; mx[k] = m; }
    var w15 = Math.round(0.15 * fs), cand = [];
    for (i = w15; i < n - w15; i++) {
      var th = 0.5 * mx[Math.floor(i / chunk)]; if (!(d[i] > 0) || d[i] < th) continue;
      var top = true; for (j = i - w15; j <= i + w15; j++) if (d[j] > d[i]) { top = false; break; }
      if (top) cand.push(i);
    }
    var up = [], dmin = Math.round(0.33 * fs);
    cand.forEach(function (c) { var l = up.length ? up[up.length - 1] : -1e9; if (c - l >= dmin) up.push(c); else if (d[c] > d[l]) up[up.length - 1] = c; });
    var out = [];
    up.forEach(function (u) {
      var lim = Math.max(0, u - Math.round(0.3 * fs)), o = u; while (o > lim && d[o] > 0.1 * d[u]) o--;
      if (!out.length || o - out[out.length - 1] >= dmin) out.push(o);
    });
    return out;
  }
  /* punti caratteristici della pulsazione media: minimi della derivata seconda (curvatura più negativa), cioè le cime della curva.
     Sono picchi veri se lì c'è un massimo locale, altrimenti «spalle» (l'onda dei file Codman è spesso liscia e P2 non è un picco). */
  function landmarks(m, fs) {
    var n = m.length, w = Math.max(1, Math.round(0.02 * fs)), sm = ma(m, Math.max(1, Math.round(0.02 * fs))), d2 = new Float64Array(n), i, j;
    for (i = w; i < n - w; i++) d2[i] = sm[i + w] - 2 * sm[i] + sm[i - w];
    var lim = Math.round(0.8 * n), mn = 0, w2 = Math.max(2, Math.round(0.03 * fs)), sn = Math.max(2, Math.round(0.04 * fs));
    for (i = w; i < lim; i++) if (d2[i] < mn) mn = d2[i];
    if (!(mn < 0)) return [];
    var cand = [];
    for (i = w + w2; i < lim; i++) {
      if (d2[i] > 0.15 * mn) continue;
      var isMin = true; for (j = i - w2; j <= i + w2; j++) if (d2[j] < d2[i]) { isMin = false; break; }
      if (!isMin) continue;
      var best = i; for (j = Math.max(1, i - sn); j <= Math.min(n - 2, i + sn); j++) if (sm[j] > sm[best]) best = j;
      var isTop = best > 0 && best < n - 1 && sm[best] >= sm[best - 1] && sm[best] >= sm[best + 1] && Math.abs(best - i) < sn;
      var idx = isTop ? best : i, last = cand.length ? cand[cand.length - 1] : null;
      if (last && Math.abs(idx - last.i) <= w2 * 2) { if (d2[i] < last.c) cand[cand.length - 1] = { i: idx, c: d2[i], k: isTop ? 'picco' : 'spalla' }; continue; }
      cand.push({ i: idx, c: d2[i], k: isTop ? 'picco' : 'spalla' });
    }
    return cand;
  }
  /* P1, P2 e P3 sono i primi tre punti di svolta della pulsazione media (picchi o spalle). Il pattern segue lo schema didattico:
     se tra P1 e P2 c'è una discesa vera (almeno il 4% dell'escursione) i picchi sono separati: P2 < P1 = «normale» (P1 > P2 > P3),
     P2 ≥ P1 = «ridotta» (compliance ridotta). Se la curva passa da P1 a P2 senza discesa, i due punti sono parti di un'unica cresta
     arrotondata = «fusi» (perdita critica di compliance nello schema): il rapporto P2/P1 si calcola lo stesso sui due punti di svolta,
     ma è una stima meno robusta. */
  function classify(b) {
    var L = b.lm || [], m = b.mean, range = b.amp || 1, j;
    b.k = {}; b.p1 = b.p2 = b.p3 = undefined; b.pat = 'nd';
    if (!L.length) return;
    b.p1 = L[0].i; b.k.p1 = L[0].k;
    if (L.length < 2) { b.pat = 'fusi'; return; }                      // una sola cima: onda arrotondata
    b.p2 = L[1].i; b.k.p2 = L[1].k; if (L[2]) { b.p3 = L[2].i; b.k.p3 = L[2].k; }
    var vmin = Infinity; for (j = L[0].i; j <= L[1].i; j++) if (m[j] < vmin) vmin = m[j];
    var sep = Math.min(m[L[0].i], m[L[1].i]) - vmin >= 0.04 * range;
    b.pat = !sep ? 'fusi' : (m[b.p2] >= m[b.p1] ? 'ridotta' : 'normale');
  }
  var PAT = { normale: 'P1 > P2 > P3 (compliance conservata)', ridotta: 'P2 > P1 (compliance ridotta)', fusi: 'P1 e P2 fusi in un\'unica cresta arrotondata (perdita critica di compliance nello schema)', nd: 'non classificabile' };
  function blockStats(b) {                         // altezze, tempi e rapporto dai marcatori (automatici, con eventuali correzioni manuali)
    var m = b.mean, fs = b.fs, p = { p1: b.p1, p2: b.p2, p3: b.p3 }, man = !!b.man;
    if (man) ['p1', 'p2', 'p3'].forEach(function (k) { if (b.man[k] !== undefined) p[k] = b.man[k]; });
    var r = { p1: p.p1, p2: p.p2, p3: p.p3, manual: man, k: b.k || {}, pat: b.pat };
    if (p.p1 !== undefined && p.p1 !== null) { r.a1 = m[p.p1]; r.ttp = p.p1 / fs; }
    if (p.p3 !== undefined && p.p3 !== null) r.t3 = p.p3 / fs;
    if (p.p1 === undefined || p.p2 === undefined || p.p1 === null || p.p2 === null) return r;
    r.a2 = m[p.p2]; r.ratio = (r.a1 > 0 && r.a2 > 0) ? r.a2 / r.a1 : NaN; r.t2 = p.p2 / fs;
    if (man && fin(r.ratio)) r.pat = r.ratio >= 1 ? 'ridotta' : 'normale';
    return r;
  }
  /* x: Float64Array dei campioni (mmHg), fs in Hz. Restituisce i blocchi con la pulsazione media e i punti caratteristici */
  function analyze(x, fs, opt) {
    opt = opt || {};
    if (!(fs >= 25 && fs <= 2000)) return { err: 'La frequenza di campionamento deve essere tra 25 e 2000 Hz.' };
    var maxN = Math.round(MAXMIN * 60 * fs), note = '';
    if (x.length > maxN) { x = x.subarray(0, maxN); note = 'Analizzati i primi ' + MAXMIN + ' minuti di ogni file.'; }
    if (x.length < BLK * fs) return { err: 'Servono almeno ' + BLK + ' secondi di registrazione.' };
    var g = fillGaps(x); if (!g) return { err: 'Nessun campione numerico nella colonna scelta.' };
    var y = g.y, bad = g.bad, s = ma(y, Math.max(1, Math.round(0.025 * fs))), on = onsets(s, fs);
    if (on.length < 10) return { err: 'Non riconosco pulsazioni regolari: controlla la colonna, la frequenza di campionamento e che il segnale sia la forma d\'onda (non la media al minuto).' };
    var bl = Math.round(BLK * fs), blocks = [], b, i;
    var hrAll = []; for (i = 1; i < on.length; i++) hrAll.push((on[i] - on[i - 1]) / fs);
    for (b = 0; b * bl + bl <= y.length; b++) {
      var lo = b * bl, hi = lo + bl, os = on.filter(function (o) { return o >= lo && o < hi; });
      var blk = { i0: lo, i1: hi, fs: fs, ok: false, np: 0, kept: 0 };
      blocks.push(blk);
      if (os.length < 8) { blk.why = 'poche pulsazioni'; continue; }
      var Ts = []; for (i = 1; i < os.length; i++) Ts.push((os[i] - os[i - 1]) / fs);
      var Tm = median(Ts), L = Math.round(Tm * fs), pul = [];
      if (!(Tm > 0.33 && Tm < 1.5)) { blk.why = 'frequenza cardiaca non plausibile'; continue; }
      for (i = 0; i < os.length - 1; i++) {
        var T = (os[i + 1] - os[i]) / fs, o = os[i]; if (Math.abs(T - Tm) > 0.25 * Tm || o + L >= y.length) continue;
        var clean = true; for (var j = o; j < o + L; j++) if (bad[j]) { clean = false; break; }
        if (!clean) continue;
        var arr = new Float64Array(L), base = s[o]; for (j = 0; j < L; j++) arr[j] = y[o + j] - base; pul.push(arr);
      }
      blk.np = pul.length; if (pul.length < 6) { blk.why = 'poche pulsazioni pulite'; continue; }
      var tmpl = new Float64Array(L); pul.forEach(function (a) { for (var q = 0; q < L; q++) tmpl[q] += a[q] / pul.length; });
      var keep = pul.filter(function (a) { return corr(a, tmpl) >= 0.85; });
      if (keep.length < 6 || keep.length < 0.5 * pul.length) { blk.why = 'pulsazioni troppo diverse tra loro (artefatti)'; continue; }
      var mean_ = new Float64Array(L); keep.forEach(function (a) { for (var q = 0; q < L; q++) mean_[q] += a[q] / keep.length; });
      blk.kept = keep.length; blk.mean = ma(mean_, Math.max(1, Math.round(0.015 * fs))); blk.T = Tm; blk.sample = keep.slice(0, 8);
      var sum = 0, cnt = 0; for (i = lo; i < hi; i++) { sum += y[i]; cnt++; } blk.icp = sum / cnt;
      var mxv = -Infinity, mnv = Infinity; for (i = 0; i < L; i++) { if (blk.mean[i] > mxv) mxv = blk.mean[i]; if (blk.mean[i] < mnv) mnv = blk.mean[i]; } blk.amp = mxv - mnv;
      blk.lm = landmarks(blk.mean, fs); classify(blk);
      blk.ok = true; if (blk.pat === 'fusi') blk.why = 'P1 e P2 fusi in un\'unica cresta';
    }
    return { fs: fs, n: y.length, blocks: blocks, onsets: on, y: Float32Array.from(y), hr: 60 / median(hrAll), note: note };
  }
  function summarize(res) {
    var rs = [], tt = [], t2 = [], am = [], ic = [], c = { normale: 0, ridotta: 0, fusi: 0 }, st = res.blocks.map(function (b) { return b.ok ? blockStats(b) : null; });
    res.blocks.forEach(function (b, i) { var q = st[i]; if (q && fin(q.ratio)) rs.push(q.ratio); if (q && fin(q.ttp)) tt.push(q.ttp); if (q && fin(q.t2)) t2.push(q.t2); if (q && c[q.pat] !== undefined) c[q.pat]++; if (b.ok) { am.push(b.amp); ic.push(b.icp); } });
    var nok = res.blocks.filter(function (b) { return b.ok; }).length;
    var s = { nValid: rs.length, nOk: nok, nBlocks: res.blocks.length, minutes: res.n / res.fs / 60, hr: res.hr, stats: st, pat: c, pNorm: nok ? 100 * c.normale / nok : NaN, pRid: nok ? 100 * c.ridotta / nok : NaN, pFus: nok ? 100 * c.fusi / nok : NaN };
    if (rs.length) { s.med = median(rs); s.q1 = quant(rs, 0.25); s.q3 = quant(rs, 0.75); s.p1 = 100 * rs.filter(function (x) { return x >= 1; }).length / rs.length; s.p12 = 100 * rs.filter(function (x) { return x >= 1.2; }).length / rs.length; }
    s.ttp = median(tt); s.t2 = median(t2); s.amp = median(am); s.icp = mean(ic);
    return s;
  }
  function verdict(med, pFus) {
    var fus = fin(pFus) && pFus >= 50, tail = fus ? ' P1 e P2 sono fusi in un\'unica cresta arrotondata nel ' + nf(pFus, 0) + '% dei blocchi: nello schema didattico è la perdita critica di compliance, e il rapporto è calcolato sui punti di svolta della cresta (stima meno robusta).' : '';
    if (!fin(med)) return fus ? { cls: 'crit', t: 'Onda arrotondata:' + tail } : { cls: 'stale', t: 'P2/P1 non calcolabile: nessun blocco con due punti P1 e P2 riconoscibili. Puoi posizionarli a mano.' };
    var cls = med >= 1.2 ? 'crit' : med >= 1 ? 'warn' : 'ok', t = med >= 1.2 ? 'P2/P1 mediano da 1,2 in su: compliance intracranica ridotta secondo le soglie della letteratura (ipertensione intracranica).' : med >= 1 ? 'P2/P1 mediano tra 1,0 e 1,19: P2 uguaglia o supera P1, possibile alterazione della compliance.' : 'P2/P1 mediano sotto 1: P1 prevale su P2, morfologia compatibile con compliance conservata.';
    return { cls: fus ? 'crit' : cls, t: t + tail };
  }
  /* unisce i file analizzati (in ordine di tempo) in un'unica registrazione */
  function combine(parts, fs) {
    parts.sort(function (a, b) { return a.startAbs - b.startAbs; });
    var t0 = parts.length ? parts[0].startAbs : 0, blocks = [], n = 0, hr = [], note = '';
    parts.forEach(function (p, pi) {
      p.t0 = p.startAbs - t0; n += p.res.n; hr.push(p.res.hr); if (p.res.note) note = p.res.note;
      p.res.blocks.forEach(function (b) { b.part = pi; b.tAbs = p.t0 + b.i0 / fs; blocks.push(b); });
    });
    var span = parts.length ? parts[parts.length - 1].t0 + parts[parts.length - 1].res.n / fs : 0;
    return { fs: fs, parts: parts, blocks: blocks, n: n, hr: median(hr), note: note, span: span };
  }

  /* onda simulata: 10 minuti a 100 Hz; nei primi 5 P2 < P1, nei successivi 5 P2 > P1; con respiro, rumore e un artefatto di tosse */
  function pulseTemplate(t, a) { function g(c, s, h) { var z = (t - c) / s; return h * Math.exp(-0.5 * z * z); } return g(0.13, 0.045, a[0]) + g(0.30, 0.06, a[1]) + g(0.47, 0.07, a[2]); }
  function demo(seed) {
    var fs = 100, N = 600 * fs, x = new Float64Array(N), r = seed || 5, i, t = 0;
    function rnd() { r = (r * 16807) % 2147483647; return r / 2147483647; }
    var starts = [], T = 0.77; while (t < 600) { starts.push(t); T = 0.77 * (1 + 0.03 * (rnd() - 0.5) * 2); t += T; }
    var amps = [[3, 2, 1.2], [2.4, 3.4, 1.5]];
    for (i = 0; i < N; i++) {
      var tt = i / fs, k = 0; while (k + 1 < starts.length && starts[k + 1] <= tt) k++;
      var a = amps[tt < 300 ? 0 : 1], base = 11 + 1.0 * Math.sin(2 * Math.PI * 0.25 * tt) + 0.5 * Math.sin(2 * Math.PI * 0.03 * tt);
      x[i] = base + pulseTemplate(tt - starts[k], a) + (k > 0 ? pulseTemplate(tt - starts[k - 1], a) : 0) + (rnd() - 0.5) * 0.3;
      if (tt > 190 && tt < 194) x[i] += 25 * Math.sin(Math.PI * (tt - 190) / 4);   // tosse
    }
    return { x: x, fs: fs, expect: [templateRatio(amps[0]), templateRatio(amps[1])] };
  }
  function templateRatio(a) {                    // rapporto vero del modello (campionato fine)
    var m = [], i; for (i = 0; i < 800; i++) m.push(pulseTemplate(i / 1000, a));
    var pk = []; for (i = 5; i < 795; i++) if (m[i] > m[i - 1] && m[i] >= m[i + 1] && m[i] > 0.2) pk.push(m[i]);
    return pk[1] / pk[0];
  }

  /* ---------- scheda ---------- */
  var st = { files: [], parsed: null, map: { date: -1, time: -1, icp: 0 }, fs: 100, unit: 'auto', res: null, sum: null, sel: 0, part: 0, win: 0, mark: null, start: null, msg: '', err: '' };
  var own = S.perCase(st);   // file e risultati restano legati al paziente con cui sono stati caricati
  var busy = '';             // messaggio di avanzamento dell'analisi in corso
  function lastDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }
  function startMin() { var h = st.start ? st.start.hm : '00:00'; return (+h.slice(0, 2)) * 60 + (+h.slice(3)); }
  function selOpts(head, sel, none) { return (none ? '<option value="-1">non presente</option>' : '') + head.map(function (h, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(h) + '</option>'; }).join(''); }
  function mmss(sec) { sec = Math.max(0, Math.round(sec)); return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60); }
  function clock(sec) { var tot = startMin() + sec / 60, day = (st.start ? st.start.d : 1) + Math.floor(tot / 1440), m = Math.floor(tot % 1440); return 'G' + day + ' ' + pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function stamp(offMin) { var tot = startMin() + offMin, d = st.start.d + Math.floor(tot / 1440), m = Math.floor(tot % 1440); return S.mk(d, pad(Math.floor(m / 60)) + ':' + pad(m % 60)); }
  function render() {
    var host = $('#wave-card'); if (!host) return;
    own();
    if (/[?&]wvdemo/.test(location.search) && !st.res && !st.demoDone) { st.demoDone = true; useDemo(); return; }
    var h = '<div class="f-act"><label class="btn primary file">Carica i file dell\'onda ICP<input type="file" id="wv-file" accept=".csv,.tsv,.txt,text/csv,text/plain" multiple hidden></label><button class="btn" id="wv-demo">Prova con un\'onda simulata</button></div>' +
      '<p class="small" style="max-width:80ch">Servono file di testo con i campioni della pressione intracranica (una riga per campione), per esempio l\'export dell\'onda del Cerelink/Codman a pezzi da un\'ora: puoi sceglierne anche 24 insieme, vengono ordinati e analizzati uno alla volta (circa un secondo ciascuno). Vanno bene sia le colonne data, ora e ICP sia la sola colonna dei valori con la frequenza di campionamento. Date e ore servono solo a ordinare i file: non vengono salvate.</p>';
    if (st.err) h += '<p class="f-msg bad">' + esc(st.err) + '</p>';
    if (st.parsed) {
      h += '<div class="cx-file"><div class="cx-fh"><b>' + st.files.length + (st.files.length === 1 ? ' file selezionato' : ' file selezionati') + '</b><span class="small">primo file: ' + st.parsed.rows.length + ' righe' + (st.parsed.headerless ? ' · senza intestazione' : '') + '</span></div><div class="f-grid">' +
        '<label class="f-lab"><span class="f-name">Data (facoltativa)</span><select id="wv-date">' + selOpts(st.parsed.head, st.map.date, true) + '</select></label>' +
        '<label class="f-lab"><span class="f-name">Ora (facoltativa)</span><select id="wv-time">' + selOpts(st.parsed.head, st.map.time, true) + '</select></label>' +
        '<label class="f-lab"><span class="f-name">Colonna dell\'ICP</span><select id="wv-icp">' + selOpts(st.parsed.head, st.map.icp, false) + '</select></label>' +
        '<label class="f-lab"><span class="f-name">Unità del tempo</span><select id="wv-unit"><option value="auto">automatica</option><option value="s">secondi</option><option value="ms">millisecondi</option></select></label>' +
        '<label class="f-lab"><span class="f-name">Frequenza di campionamento (Hz)</span><span class="f-in"><input type="number" id="wv-fs" min="25" max="2000" step="1" value="' + st.fs + '"><em>Hz</em></span></label></div>' +
        '<div class="f-top" style="margin-top:10px"><label class="f-lab">Giornata di ricovero dell\'inizio<input type="number" id="wv-day" min="1" max="99" value="' + (st.start ? st.start.d : lastDay()) + '"></label><label class="f-lab">Ora di inizio<input type="time" id="wv-hm" value="' + (st.start ? st.start.hm : '08:00') + '"></label></div>' +
        '<div class="f-act"><button class="btn primary" id="wv-go"' + (busy ? ' disabled' : '') + '>Analizza</button><span class="small" id="wv-prog">' + esc(busy) + '</span></div></div>';
    }
    if (st.res && st.sum) {
      var s = st.sum, v = verdict(s.med, s.pFus), nh = Math.ceil(st.res.span / 3600);
      h += '<div class="cx-res"><div class="cx-kpis">' +
        '<div class="kpi"><span class="eyebrow">P2/P1 mediano</span><span class="kv" style="color:var(--s-prx)">' + nf(s.med, 2) + '</span><span class="pill ' + v.cls + '">' + (s.med >= 1.2 ? 'alterato' : s.med >= 1 ? 'intermedio' : fin(s.med) ? 'normale' : 'non calcolabile') + '</span><span class="small">' + (fin(s.med) ? 'IQR ' + nf(s.q1, 2) + '–' + nf(s.q3, 2) + ' · ' + s.nValid + ' blocchi' + (s.pFus >= 50 ? ' · stima su onda fusa' : '') : 'P1 e P2 non riconoscibili') + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">Morfologia dei blocchi</span><span class="kv">' + nf(s.pFus, 0) + '<small>% fusi</small></span><span class="small">normale ' + nf(s.pNorm, 0) + '% · ridotta ' + nf(s.pRid, 0) + '% · ' + s.nOk + ' blocchi su ' + s.nBlocks + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">Tempo a P1</span><span class="kv">' + nf(s.ttp, 2) + '<small>s</small></span><span class="small">normale &lt; 0,20 s' + (fin(s.t2) ? ' · P2 a ' + nf(s.t2, 2) + ' s' : '') + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">Ampiezza del polso</span><span class="kv">' + nf(s.amp, 1) + '<small>mmHg</small></span><span class="small">ICP medio ' + nf(s.icp, 1) + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">Analizzato</span><span class="kv">' + nf(s.minutes >= 60 ? s.minutes / 60 : s.minutes, 1) + '<small>' + (s.minutes >= 60 ? 'h' : 'min') + '</small></span><span class="small">frequenza cardiaca ' + nf(s.hr, 0) + '/min</span></div></div>' +
        '<p class="cx-verdict ' + v.cls + '">' + esc(v.t) + '</p>' +
        '<p class="small"><b>Riferimenti numerici</b> (sensore non invasivo, estesi qui alla forma d\'onda invasiva): normale &lt; 1,0; 1,0–1,19 compliance alterata; ≥ 1,2 ipertensione intracranica ' + BT.ui.refA('ess2023') + '. Con ICP invasiva: soglia 0,8 sensibilità 92% e specificità 19%, soglia 1,4 specificità 90% ' + BT.ui.refA('b4c2025') + '. Media 1,17 ± 0,30 in 114 pazienti con danno cerebrale acuto ' + BT.ui.refA('brasil2026opt') + '; revisione di 16 studi, AUC 0,71–0,83 ' + BT.ui.refA('caldas2026') + '. Tempo a P1: normale &lt; 0,20 s, ipertensione da 0,25 s ' + BT.ui.refA('ess2023') + ' (0,3 s, specificità 92% ' + BT.ui.refA('b4c2025') + ').</p>';
      if (st.res.note) h += '<p class="small">' + esc(st.res.note) + '</p>';
      h += '<p class="small">Classificazione come nello schema didattico: <b>normale</b> P1 &gt; P2 &gt; P3; <b>compliance ridotta</b> P2 &gt; P1; <b>fusi</b> quando P1 e P2 si uniscono in un\'unica cresta arrotondata (perdita critica di compliance nello schema). Se P1 e P2 sono fusi il rapporto è calcolato sui due punti di svolta della cresta (P1 = primo, P2 = successivo) ed è una stima meno robusta: puoi correggere i punti a mano. I punti grigi sono le cime o le spalle della curva.</p>' +
        '<h4>Onda registrata ' + BT.evBtn('p2p1') + '</h4><div class="f-act" style="margin:4px 0"><button class="btn" id="wv-prev">◀ 10 s</button><button class="btn" id="wv-next">10 s ▶</button><span class="small" id="wv-win"></span></div><div class="cx-charts"><div id="wv-raw"></div></div>' +
        '<h4 style="margin-top:16px">Pulsazione media del blocco <span id="wv-bn"></span> ' + BT.evBtn('p2p1') + '</h4><div class="f-act" style="margin:4px 0"><button class="btn" id="wv-bprev">◀ blocco</button><button class="btn" id="wv-bnext">blocco ▶</button>' +
        '<button class="btn" data-mk="1">Sposta P1</button><button class="btn" data-mk="2">Sposta P2</button><button class="btn" data-mk="3">Sposta P3</button><button class="btn" id="wv-reset">Ripristina i marcatori automatici</button></div>' +
        '<p class="small" id="wv-hint">Per correggere un punto premi «Sposta P1/P2/P3» e poi clicca sul punto giusto del grafico.</p><div class="cx-charts"><div id="wv-mean"></div></div><p class="tp-t" id="wv-ro" style="min-height:20px"></p>' +
        '<h4 style="margin-top:16px">P2/P1 nel tempo ' + BT.evBtn('p2p1') + '</h4><div class="cx-charts"><div id="wv-trend"></div></div><p class="small">Un punto per blocco di 30 secondi; clicca un punto per vedere la sua pulsazione media. Punti con bordo chiaro = P1 e P2 fusi (rapporto stimato sui punti di svolta); cerchi grigi in basso = blocchi scartati per artefatti.</p>';
      if (nh >= 2) {
        var hrs = hourRows(); h += '<h4 style="margin-top:16px">Per ora</h4><div class="reg-w"><table class="reg"><thead><tr><th>Ora</th><th>Blocchi utili</th><th>P2/P1 mediano</th><th>Blocchi fusi</th><th>ICP medio</th><th>Ampiezza</th></tr></thead><tbody>' +
          hrs.map(function (r) { return '<tr><td class="mono">' + clock(r.h * 3600) + '</td><td class="mono">' + r.nok + ' / ' + r.nb + '</td><td class="mono"><b>' + nf(r.med, 2) + '</b></td><td class="mono">' + (fin(r.pFus) ? nf(r.pFus, 0) + '%' : '–') + '</td><td class="mono">' + nf(r.icp, 1) + '</td><td class="mono">' + nf(r.amp, 1) + '</td></tr>'; }).join('') + '</tbody></table></div>';
      }
      h += '<div class="f-act"><button class="btn primary" id="wv-save"' + (S.cur() ? '' : ' disabled') + '>Salva la sintesi complessiva (' + clock(0) + ')</button>' + (nh >= 2 ? '<button class="btn" id="wv-saveh"' + (S.cur() ? '' : ' disabled') + '>Salva una sintesi per ogni ora (' + hourRows().filter(function (r) { return r.nok >= 4; }).length + ')</button>' : '') + '<span class="f-msg" id="wv-msg" role="status">' + esc(st.msg) + '</span></div></div>';
    }
    host.innerHTML = h; bind(); if (st.res && st.sum) drawAll();
  }
  function hourRows() {
    var res = st.res, by = {}; res.blocks.forEach(function (b, i) { var hh = Math.floor(b.tAbs / 3600); (by[hh] = by[hh] || []).push(i); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (hh) {
      var idx = by[hh], rs = [], tt = [], am = [], ic = [], nok = 0, nf_ = 0;
      idx.forEach(function (i) { var q = st.sum.stats[i], b = res.blocks[i]; if (q && fin(q.ratio)) rs.push(q.ratio); if (q && fin(q.ttp)) tt.push(q.ttp); if (b.ok) { nok++; am.push(b.amp); ic.push(b.icp); if (q.pat === 'fusi') nf_++; } });
      return { h: hh, nb: idx.length, nok: nok, nv: rs.length, med: median(rs), pFus: nok ? 100 * nf_ / nok : NaN, icp: mean(ic), amp: median(am), ttp: median(tt) };
    });
  }
  function bind() {
    var f = $('#wv-file'); if (f) f.onchange = function () { loadFiles(this.files); this.value = ''; };
    var d = $('#wv-demo'); if (d) d.onclick = useDemo;
    var g = $('#wv-go'); if (g) g.onclick = go;
    ['date', 'time', 'icp'].forEach(function (k) { var e = $('#wv-' + k); if (e) e.onchange = function () { st.map[k] = +e.value; }; });
    var uu = $('#wv-unit'); if (uu) { uu.value = st.unit; uu.onchange = function () { st.unit = uu.value; }; }
    var fs = $('#wv-fs'); if (fs) fs.onchange = function () { st.fs = +fs.value; };
    if (!st.res) return;
    $('#wv-prev').onclick = function () { st.win = Math.max(0, st.win - 10); drawRaw(); };
    $('#wv-next').onclick = function () { var p = st.res.parts[st.part]; st.win = Math.min(Math.max(0, p.res.n / st.res.fs - 10), st.win + 10); drawRaw(); };
    $('#wv-bprev').onclick = function () { selectBlock(st.sel - 1); };
    $('#wv-bnext').onclick = function () { selectBlock(st.sel + 1); };
    document.querySelectorAll('#wave-card [data-mk]').forEach(function (b) { b.onclick = function () { st.mark = +b.dataset.mk; $('#wv-hint').textContent = 'Clicca sul grafico per posizionare P' + st.mark + '.'; }; });
    $('#wv-reset').onclick = function () { var b = st.res.blocks[st.sel]; if (b) { delete b.man; resum(); } };
    var sv = $('#wv-save'); if (sv) sv.onclick = save;
    var sh = $('#wv-saveh'); if (sh) sh.onclick = saveHourly;
  }
  function readText(file) { return new Promise(function (ok, ko) { var rd = new FileReader(); rd.onload = function () { ok(String(rd.result)); }; rd.onerror = function () { ko(new Error('lettura non riuscita')); }; rd.readAsText(file); }); }
  function tick() { return new Promise(function (ok) { setTimeout(ok, 0); }); }
  function loadFiles(list) {
    var files = Array.prototype.slice.call(list); if (!files.length) return; own(); st.err = ''; st.res = null;
    var who = S.state().current;
    files.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    return readText(files[0]).then(function (text) {
      if (S.state().current !== who) return;   // nel frattempo è cambiato paziente
      var p = parseText(text);
      if (p.err) { st.err = p.err; st.parsed = null; st.files = []; } else {
        st.files = files; st.parsed = p; st.map = guess(p.head);
        var b = buildSeries(p, st.map, null, 'auto'); st.fs = b.fsAuto && b.fsAuto >= 25 && b.fsAuto <= 2000 ? Math.round(b.fsAuto * 10) / 10 : 100;
        if (b.startTod !== null) { var hm = Math.floor(b.startTod / 3600), mi = Math.floor(b.startTod % 3600 / 60); st.start = { d: lastDay(), hm: pad(hm % 24) + ':' + pad(mi) }; }
      }
      render();
    }, function () { st.err = 'Lettura del file non riuscita.'; render(); });
  }
  async function go() {
    if (own()) { render(); return; }
    var who = S.state().current;
    var dd = Math.round(Number($('#wv-day').value)), hm = $('#wv-hm').value;
    if (!(dd >= 1 && dd <= 99) || !/^\d\d:\d\d$/.test(hm)) { st.err = 'Indica giornata di ricovero (1–99) e ora di inizio.'; render(); return; }
    st.start = { d: dd, hm: hm }; st.err = ''; st.fs = +$('#wv-fs').value; st.unit = $('#wv-unit').value; st.map.date = +$('#wv-date').value; st.map.time = +$('#wv-time').value; st.map.icp = +$('#wv-icp').value;
    var parts = [], bad = 0, fs = st.fs, i, files = st.files, first = st.parsed, map0 = st.map, unit = st.unit;
    for (i = 0; i < files.length; i++) {
      busy = 'Analisi del file ' + (i + 1) + ' di ' + files.length + '…'; var pr = $('#wv-prog'); if (pr) pr.textContent = busy; var gb = $('#wv-go'); if (gb) gb.disabled = true; await tick();
      if (S.state().current !== who) { busy = ''; return; }   // cambiato paziente: l'analisi si interrompe
      try {
        var p = i === 0 ? first : parseText(await readText(files[i]));
        if (p.err) { bad++; continue; }
        var map = (i === 0 || p.head.length === first.head.length) ? map0 : guess(p.head), b = buildSeries(p, map, fs, unit), res = analyze(b.x, fs);
        if (res.err) { bad++; continue; }
        parts.push({ startAbs: b.startAbs, res: res });
      } catch (e) { bad++; }
      await tick();
    }
    busy = '';
    if (S.state().current !== who) return;
    if (!parts.length) { st.err = 'Nessun file analizzabile: controlla la colonna dell\'ICP e la frequenza di campionamento.'; st.res = null; render(); return; }
    finish(combine(parts, fs), bad ? bad + ' file su ' + files.length + ' non analizzabili e saltati.' : '');
  }
  function useDemo() { own(); st.err = ''; st.parsed = null; st.files = []; st.start = { d: lastDay(), hm: '08:00' }; var d = demo(); st.expect = d.expect; run(d.x, d.fs); }
  function run(x, fs) {
    var res = analyze(x, fs);
    if (res.err) { st.err = res.err; st.res = null; render(); return; }
    finish(combine([{ startAbs: 0, res: res }], fs), '');
  }
  function finish(c, note) {
    st.res = c; if (note) st.res.note = (st.res.note ? st.res.note + ' ' : '') + note;
    st.sum = summarize(c); st.sel = firstValid(); st.part = c.blocks[st.sel] ? c.blocks[st.sel].part : 0; st.win = c.blocks[st.sel] ? c.blocks[st.sel].i0 / c.fs : 0; st.mark = null; st.msg = ''; st.err = ''; render();
  }
  function firstValid() { var b = st.res.blocks, i = Math.floor(b.length / 2); for (var k = 0; k < b.length; k++) { var j = (i + k) % b.length; if (b[j].ok && b[j].p2 !== undefined) return j; } return 0; }
  function resum() { st.sum = summarize(st.res); render(); }
  function selectBlock(i) { var bl = st.res.blocks; if (i < 0 || i >= bl.length) return; st.sel = i; st.part = bl[i].part; st.win = bl[i].i0 / st.res.fs; st.mark = null; drawAll(); }
  function summaryEntry(s, durMin) {
    var v = { dur: Math.max(1, Math.round(durMin)), fus: Math.round(s.pFus) };
    if (fin(s.med)) v.p2p1 = Math.round(s.med * 100) / 100;
    if (fin(s.ttp)) v.ttp = Math.round(s.ttp * 100) / 100; if (fin(s.amp)) v.amp = Math.round(s.amp * 10) / 10; if (fin(s.icp)) v.icp = Math.round(s.icp * 10) / 10;
    return v;
  }
  function save() {
    if (own()) { render(); return; }
    var s = st.sum, c = S.cur(); if (!c || !s || !s.nOk) { st.msg = 'Nessun blocco utilizzabile da salvare.'; render(); return; }
    var t = stamp(0), r = S.validate('wave', t, summaryEntry(s, s.minutes)); if (!r.ok) { st.msg = r.err; render(); return; }
    S.addEntry('wave', t, r.v); st.msg = 'Sintesi salvata nel caso ' + c.id + '. Compare nei trend.'; render(); if (BT.trend) BT.trend.render();
  }
  function saveHourly() {
    if (own()) { render(); return; }
    var c = S.cur(); if (!c) return; var n = 0, err = '';
    hourRows().forEach(function (r) {
      if (r.nok < 4 || err) return;
      var t = stamp(r.h * 60), q = S.validate('wave', t, summaryEntry({ med: r.med, ttp: r.ttp, amp: r.amp, icp: r.icp, pFus: r.pFus }, r.nb * BLK / 60));
      if (!q.ok) { err = q.err; return; } S.addEntry('wave', t, q.v); n++;
    });
    st.msg = err ? err : n + ' sintesi orarie salvate nel caso ' + c.id + '. Compaiono nei trend.'; render(); if (BT.trend) BT.trend.render();
  }

  /* ---------- disegno ---------- */
  function drawAll() { drawRaw(); drawMean(); drawTrend(); }
  function drawRaw() {
    var host = $('#wv-raw'); if (!host || !st.res) return;
    var part = st.res.parts[st.part], pr = part.res, fs = st.res.fs, W = Math.max(300, host.clientWidth), H = 190, L = 44, R = 10, T = 10, B = 24, i0 = Math.round(st.win * fs), i1 = Math.min(pr.n, i0 + Math.round(10 * fs));
    var lo = Infinity, hi = -Infinity, i; for (i = i0; i < i1; i++) { var v = pr.y[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    var pd = (hi - lo) * 0.1 || 1; lo -= pd; hi += pd;
    var sx = function (k) { return L + (W - L - R) * (k - i0) / Math.max(1, i1 - i0 - 1); }, sy = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Forma d\'onda dell\'ICP, finestra di 10 secondi">', d = '';
    var step = Math.max(1, Math.floor((i1 - i0) / (W * 2)));
    for (i = i0; i < i1; i += step) d += (d ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(pr.y[i]).toFixed(1);
    for (var q = 0; q <= 5; q++) { var vv = lo + (hi - lo) * q / 5; s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(vv).toFixed(1) + '" y2="' + sy(vv).toFixed(1) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (sy(vv) + 3.5).toFixed(1) + '" text-anchor="end">' + nf(vv, 0) + '</text>'; }
    for (var t = Math.ceil(st.win); t <= st.win + 10; t++) s += '<text class="g-txt" x="' + sx(t * fs).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (sx(t * fs) > W - 26 ? 'end' : 'middle') + '">' + (st.res.span > 3600 ? clock(part.t0 + t).slice(-5) + ':' + pad(t % 60) : mmss(t)) + '</text>';
    pr.onsets.forEach(function (o) { if (o >= i0 && o < i1) s += '<line class="ln ln-ok" x1="' + sx(o).toFixed(1) + '" x2="' + sx(o).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '" style="opacity:.5"/>'; });
    s += '<path class="sl" style="stroke:var(--s-icp);stroke-width:1.4" d="' + d + '"/><text class="g-ttl" x="' + (L + 6) + '" y="' + (T + 10) + '">ICP · mmHg · righe verdi = inizio delle pulsazioni</text></svg>';
    host.innerHTML = s; var w = $('#wv-win'); if (w) w.textContent = (st.res.span > 3600 ? clock(part.t0 + st.win) + ' · ' : '') + mmss(st.win) + '–' + mmss(Math.min(st.win + 10, pr.n / fs)) + ' di ' + mmss(pr.n / fs) + (st.res.parts.length > 1 ? ' (file ' + (st.part + 1) + ' di ' + st.res.parts.length + ')' : '');
  }
  var MK = ['', 'P1', 'P2', 'P3'], MC = ['', 'var(--s-icp)', 'var(--warn)', 'var(--s-cpp)'];
  function drawMean() {
    var host = $('#wv-mean'), b = st.res && st.res.blocks[st.sel]; if (!host) return;
    var bn = $('#wv-bn'); if (bn) bn.textContent = (st.sel + 1) + ' di ' + st.res.blocks.length + ' (' + (st.res.span > 3600 ? clock(b.tAbs) : mmss(b.i0 / st.res.fs) + '–' + mmss(b.i1 / st.res.fs)) + ')';
    if (!b || !b.ok) { host.innerHTML = '<p class="small">Blocco non utilizzabile' + (b && b.why ? ': ' + esc(b.why) : '') + '.</p>'; $('#wv-ro').textContent = ''; return; }
    var fs = b.fs, m = b.mean, n = m.length, W = Math.max(300, host.clientWidth), H = 250, L = 44, R = 10, T = 12, B = 26, i;
    var lo = Infinity, hi = -Infinity; for (i = 0; i < n; i++) { if (m[i] < lo) lo = m[i]; if (m[i] > hi) hi = m[i]; } var p_ = (hi - lo) * 0.15 || 1; lo -= p_; hi += p_;
    var sx = function (k) { return L + (W - L - R) * k / (n - 1); }, sy = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pulsazione media con i punti P1, P2 e P3" id="wv-meansvg">', d = '';
    for (var q = 0; q <= 4; q++) { var vv = lo + (hi - lo) * q / 4; s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(vv).toFixed(1) + '" y2="' + sy(vv).toFixed(1) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (sy(vv) + 3.5).toFixed(1) + '" text-anchor="end">' + nf(vv, 1) + '</text>'; }
    for (var t = 0; t <= n / fs; t += 0.1) s += '<text class="g-txt" x="' + sx(t * fs).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + nf(t, 1) + '</text>';
    (b.sample || []).forEach(function (a) { var dd = ''; for (i = 0; i < n; i++) dd += (dd ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(a[i]).toFixed(1); s += '<path class="sl" style="stroke:var(--muted);stroke-width:.8;opacity:.25" d="' + dd + '"/>'; });
    for (i = 0; i < n; i++) d += (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(m[i]).toFixed(1);
    s += '<line class="ln ln-ok0" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(0).toFixed(1) + '" y2="' + sy(0).toFixed(1) + '"/><path class="sl" style="stroke:var(--s-icp);stroke-width:2.2" d="' + d + '"/>';
    (b.lm || []).forEach(function (l) { s += '<circle cx="' + sx(l.i).toFixed(1) + '" cy="' + sy(m[l.i]).toFixed(1) + '" r="2.5" style="fill:var(--muted);opacity:.7"><title>punto di svolta (' + l.k + ') a ' + nf(l.i / fs, 2) + ' s</title></circle>'; });
    var r = blockStats(b);
    [r.p1, r.p2, r.p3].forEach(function (idx, k) { if (idx === undefined || idx === null) return; s += '<line class="ln" x1="' + sx(idx).toFixed(1) + '" x2="' + sx(idx).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '" style="stroke:' + MC[k + 1] + ';stroke-dasharray:3 3"/><circle cx="' + sx(idx).toFixed(1) + '" cy="' + sy(m[idx]).toFixed(1) + '" r="5" style="fill:' + MC[k + 1] + '"/><text class="g-ttl" x="' + (sx(idx) + 7).toFixed(1) + '" y="' + (sy(m[idx]) - 8).toFixed(1) + '">' + MK[k + 1] + '</text>'; });
    s += '<text class="g-ttl" x="' + (W - R) + '" y="' + (T + 10) + '" text-anchor="end">asse x: secondi dal piede della pulsazione · punti grigi = punti di svolta trovati</text></svg>';
    host.innerHTML = s;
    var kd = function (k) { return k ? ' (' + k + ')' : ''; };
    $('#wv-ro').innerHTML = (r.manual ? '<b>Marcatori manuali</b> · ' : '') + '<b>' + esc(PAT[r.pat] || '') + '</b> · ' + ('P1' + kd(r.k.p1) + ' ' + nf(r.a1, 2) + ' mmHg a ' + nf(r.ttp, 2) + ' s · P2' + kd(r.k.p2) + ' ' + nf(r.a2, 2) + ' mmHg a ' + nf(r.t2, 2) + ' s · <b>P2/P1 ' + nf(r.ratio, 2) + '</b>') + (r.t3 !== null && r.t3 !== undefined ? ' · P3 a ' + nf(r.t3, 2) + ' s' : '') + ' · ' + b.kept + ' pulsazioni mediate su ' + b.np + ' · FC ' + nf(60 / b.T, 0) + '/min · ampiezza ' + nf(b.amp, 1) + ' mmHg';
    var svg = $('#wv-meansvg');
    svg.onclick = function (e) {
      if (!st.mark) return; var rc = svg.getBoundingClientRect(), x = (e.clientX - rc.left) * (W / rc.width), idx = Math.round((Math.min(W - R, Math.max(L, x)) - L) / (W - L - R) * (n - 1));
      var best = idx, w = Math.max(2, Math.round(0.04 * fs)), j; for (j = Math.max(0, idx - w); j <= Math.min(n - 1, idx + w); j++) if (m[j] > m[best]) best = j;   // si aggancia al massimo vicino, se c'è
      if (!(best > 0 && best < n - 1 && m[best] >= m[best - 1] && m[best] >= m[best + 1] && Math.abs(best - idx) <= w)) best = idx;
      b.man = b.man || {}; b.man['p' + st.mark] = best; st.mark = null;
      resum();
    };
  }
  function drawTrend() {
    var host = $('#wv-trend'); if (!host || !st.res) return;
    var res = st.res, bl = res.blocks, st_ = st.sum.stats, n = bl.length, span = Math.max(1, res.span), W = Math.max(300, host.clientWidth), H = 190, L = 44, R = 10, T = 10, B = 26;
    var sx = function (t) { return L + (W - L - R) * (t + BLK / 2) / (span + BLK / 2); }, sy = function (v) { return T + (H - T - B) * (1 - (Math.min(2.4, Math.max(0.2, v)) - 0.2) / 2.2); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="P2/P1 per blocco di 30 secondi">';
    s += '<rect class="bd bd-warn" x="' + L + '" y="' + sy(1.2) + '" width="' + (W - L - R) + '" height="' + (sy(1) - sy(1.2)) + '"/><rect class="bd bd-crit" x="' + L + '" y="' + sy(2.4) + '" width="' + (W - L - R) + '" height="' + (sy(1.2) - sy(2.4)) + '"/>';
    [0.5, 1, 1.5, 2].forEach(function (v) { s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(v) + '" y2="' + sy(v) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (sy(v) + 3.5) + '" text-anchor="end">' + nf(v, 1) + '</text>'; });
    s += '<line class="ln ln-warn" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(1) + '" y2="' + sy(1) + '"/><line class="ln ln-crit" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(1.2) + '" y2="' + sy(1.2) + '"/>';
    var stepS = span > 12 * 3600 ? 3 * 3600 : span > 3 * 3600 ? 3600 : span > 1800 ? 600 : 120;
    for (var t = 0; t <= span; t += stepS) s += '<text class="g-txt" x="' + sx(t).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + (span > 3600 ? clock(t).slice(-5) : mmss(t)) + '</text>';
    var rad = n > 600 ? 2.2 : n > 200 ? 3 : 4.5;
    bl.forEach(function (b, i) {
      var q = st_[i], ok = q && fin(q.ratio), fus = q && q.pat === 'fusi', col = ok ? (q.ratio >= 1.2 ? 'var(--crit)' : q.ratio >= 1 ? 'var(--warn)' : 'var(--ok)') : fus ? 'var(--crit)' : 'var(--muted)';
      s += '<circle data-b="' + i + '" cx="' + sx(b.tAbs).toFixed(1) + '" cy="' + (ok ? sy(q.ratio) : sy(0.3)).toFixed(1) + '" r="' + (i === st.sel ? 6 : rad) + '" style="' + (ok ? 'fill:' + col + (fus ? ';stroke:var(--ink);stroke-width:.6' : '') : 'fill:none;stroke:' + col + ';stroke-width:1') + (i === st.sel ? ';stroke:var(--ink);stroke-width:2' : '') + '"><title>' + (span > 3600 ? clock(b.tAbs) : mmss(b.tAbs)) + ' · ' + (ok ? 'P2/P1 ' + nf(q.ratio, 2) + (fus ? ' (P1 e P2 fusi)' : '') : (b.why || 'non valutabile')) + '</title></circle>';
    });
    s += '<text class="g-ttl" x="' + (L + 6) + '" y="' + (T + 10) + '">P2/P1 · fasce: 1,0–1,19 e ≥ 1,2</text></svg>';
    host.innerHTML = s;
    host.querySelectorAll('circle[data-b]').forEach(function (c) { c.style.cursor = 'pointer'; c.onclick = function () { selectBlock(+c.dataset.b); }; });
  }
  window.addEventListener('resize', function () { if (st.res) drawAll(); });
  BT.hooks = BT.hooks || {};
  var prev = BT.hooks.onda;
  BT.hooks.onda = function () { if (prev) prev(); render(); };

  BT.wave = { parseText: parseText, guess: guess, buildSeries: buildSeries, analyze: analyze, combine: combine, summarize: summarize, verdict: verdict, demo: demo, blockStats: blockStats, landmarks: landmarks, classify: classify, state: st, render: render, run: run, loadFiles: loadFiles, go: go };
})();
