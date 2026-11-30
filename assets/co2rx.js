/* BrainTrack: CO2Rx, indice di reattività cerebrovascolare alla CO2 (Gritti 2025, 2026).
   CO2Rx = correlazione mobile di Pearson tra ICP ed EtCO2 su finestre di 60 minuti, calcolata ogni minuto.
   Pipeline pubblicata: dati a ~5 minuti, ricampionati al minuto con interpolazione lineare, media mobile di 10 minuti,
   EtCO2 fuori da 10–80 mmHg scartato. Le date dei file servono solo a ordinare i dati e non vengono salvate. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 2 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  var TH = 0.25, TH2 = 0.28;                     // soglie di letteratura: ≈0,25 (Gritti 2026), 0,28 (Gritti 2025)
  var WIN = 60, SMOOTH = 10, BIN = 5, MINVALID = 48, MAXGAP = 30;   // finestra, media mobile, passo originale; minimo di coppie valide; salto massimo da interpolare (scelta dell'app)

  /* ---------- lettura dei file ---------- */
  function detectDelim(lines) {
    var c = { '\t': 0, ';': 0, ',': 0 }, k, best = ',';
    lines.slice(0, 6).forEach(function (l) { for (k in c) c[k] += l.split(k).length - 1; });
    if (c['\t'] >= c[';'] && c['\t'] >= c[','] && c['\t'] > 0) best = '\t'; else if (c[';'] >= c[','] && c[';'] > 0) best = ';';
    return best;
  }
  function parseText(text) {
    var lines = String(text).replace(/\r/g, '').split('\n').filter(function (l) { return l.trim() !== ''; });
    if (lines.length < 3) return { err: 'Il file è vuoto o troppo corto.' };
    var d = detectDelim(lines), cells = lines.map(function (l) { return l.split(d).map(function (x) { return x.trim().replace(/^"|"$/g, ''); }); });
    var head = cells[0], rows = cells.slice(1);
    if (head.length < 2) return { err: 'Non riesco a separare le colonne (attese tabulazioni, punto e virgola o virgole).' };
    return { delim: d, head: head, rows: rows };
  }
  function guess(head) {
    var g = { date: -1, time: -1, icp: -1, co2: -1, abp: -1 };
    head.forEach(function (h, i) {
      var s = h.toLowerCase();
      if (g.date < 0 && /^(date|data|giorno)\b/.test(s)) g.date = i;
      else if (g.time < 0 && /^(time|ora\b|orario|timestamp|tempo|datetime)/.test(s)) g.time = i;
      if (g.icp < 0 && /icp|\bpic\b|intracran/.test(s)) g.icp = i;
      if (g.co2 < 0 && /co2|capno/.test(s)) g.co2 = i;
      if (g.abp < 0 && /abp|\bmap\b|\bpam\b|arter|\bpa\b/.test(s)) g.abp = i;
    });
    return g;
  }
  function toNum(s, comma) { s = String(s).trim(); if (s === '') return NaN; if (comma) s = s.replace(',', '.'); var x = Number(s); return isFinite(x) ? x : NaN; }
  function dateFmt(vals) {
    var iso = vals.some(function (s) { return /^\d{4}-\d{1,2}-\d{1,2}/.test(s); });
    if (iso) return 'ymd';
    var a = 0, b = 0;
    vals.slice(0, 200).forEach(function (s) { var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s); if (m) { if (+m[1] > 12) a++; if (+m[2] > 12) b++; } });
    return b > a ? 'mdy' : 'dmy';
  }
  function parseDate(s, fmt) {
    var m;
    if (fmt === 'ymd') { m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s); return m ? [+m[1], +m[2], +m[3]] : null; }
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s); if (!m) return null;
    var y = +m[3]; if (y < 100) y += 2000;
    return fmt === 'mdy' ? [y, +m[1], +m[2]] : [y, +m[2], +m[1]];
  }
  /* costruisce, per ogni segnale richiesto, la serie (minuti dall'origine comune) a partire dalle colonne scelte */
  function buildFile(parsed, map) {
    var comma = parsed.delim !== ',' && parsed.rows.some(function (r) { return /\d,\d/.test(r.join('|')); });
    var dateCol = map.date >= 0 ? parsed.rows.map(function (r) { return r[map.date] || ''; }) : null;
    var fmt = dateCol ? dateFmt(dateCol) : null, out = { t: [], sig: {} }, names = ['icp', 'co2', 'abp'];
    names.forEach(function (k) { if (map[k] >= 0) out.sig[k] = []; });
    var dayAdd = 0, lastTod = -1, bad = 0;
    for (var i = 0; i < parsed.rows.length; i++) {
      var r = parsed.rows[i], ts = r[map.time] || '', dstr = dateCol ? dateCol[i] : ts;
      var tm = /(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?/.exec(ts);
      if (!tm) { bad++; continue; }
      var tod = (+tm[1]) * 3600 + (+tm[2]) * 60 + (+(tm[3] || 0)) + (tm[4] ? +('0.' + tm[4]) : 0), ms;
      var dp = parseDate(dstr, fmt || dateFmt([dstr]));
      if (dp) ms = Date.UTC(dp[0], dp[1] - 1, dp[2]) + tod * 1000;
      else { if (lastTod >= 0 && tod < lastTod - 600) dayAdd += 86400; lastTod = tod; ms = (dayAdd + tod) * 1000; }
      out.t.push(ms / 60000);
      names.forEach(function (k) { if (map[k] >= 0) out.sig[k].push(toNum(r[map[k]], comma)); });
    }
    out.bad = bad; return out;
  }

  /* ---------- calcolo (stessa pipeline dell'articolo) ---------- */
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quant(a, q) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }
  function fin(x) { return x !== null && x !== undefined && isFinite(x); }
  /* medie su intervalli di 5 minuti (se i dati sono più fitti) per riprodurre il passo dell'articolo */
  function bin5(t, v) {
    var d = []; for (var i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]);
    if (!d.length || median(d) >= 4.5) return { t: t, v: v };
    var sum = {}, cnt = {};
    for (i = 0; i < t.length; i++) if (fin(v[i])) { var b = Math.floor(t[i] / BIN); sum[b] = (sum[b] || 0) + v[i]; cnt[b] = (cnt[b] || 0) + 1; }
    var tt = [], vv = []; Object.keys(sum).map(Number).sort(function (a, b) { return a - b; }).forEach(function (b) { tt.push(b * BIN + BIN / 2); vv.push(sum[b] / cnt[b]); });
    return { t: tt, v: vv };
  }
  /* interpolazione lineare sulla griglia al minuto, solo tra due punti validi distanti al massimo MAXGAP minuti */
  function toGrid(t, v, t0, n) {
    var g = new Array(n), k = 0, i;
    for (i = 0; i < n; i++) g[i] = NaN;
    var P = []; for (i = 0; i < t.length; i++) if (fin(v[i])) P.push([t[i], v[i]]);
    for (i = 0; i + 1 < P.length; i++) {
      var a = P[i], b = P[i + 1]; if (b[0] - a[0] > MAXGAP) continue;
      for (var m = Math.max(0, Math.ceil(a[0] - t0)); m < n && t0 + m <= b[0]; m++) if (t0 + m >= a[0]) g[m] = a[1] + (b[1] - a[1]) * ((t0 + m - a[0]) / (b[0] - a[0] || 1));
    }
    return g;
  }
  function movmean(a, w) {
    var n = a.length, o = new Array(n), h = w / 2, i, j;
    for (i = 0; i < n; i++) { var s = 0, c = 0; for (j = Math.max(0, Math.ceil(i - h)); j <= Math.min(n - 1, Math.floor(i + h)); j++) if (fin(a[j])) { s += a[j]; c++; } o[i] = c >= w / 2 ? s / c : NaN; }
    return o;
  }
  function pearson(x, y) {
    var n = 0, sx = 0, sy = 0, i;
    for (i = 0; i < x.length; i++) if (fin(x[i]) && fin(y[i])) { n++; sx += x[i]; sy += y[i]; }
    if (n < 3) return NaN;
    var mx = sx / n, my = sy / n, sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < x.length; i++) if (fin(x[i]) && fin(y[i])) { var dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return (sxx > 1e-12 && syy > 1e-12) ? sxy / Math.sqrt(sxx * syy) : NaN;
  }
  function movcorr(a, b, w, minValid) {
    var n = a.length, o = new Array(n), i;
    for (i = 0; i < n; i++) {
      if (i < w - 1) { o[i] = NaN; continue; }
      var xs = a.slice(i - w + 1, i + 1), ys = b.slice(i - w + 1, i + 1), c = 0;
      for (var j = 0; j < w; j++) if (fin(xs[j]) && fin(ys[j])) c++;
      o[i] = c >= minValid ? pearson(xs, ys) : NaN;
    }
    return o;
  }
  /* sig: { icp: {t:[min], v:[]}, co2: {t:[min], v:[]} } ; restituisce la griglia al minuto e il CO2Rx */
  function analyze(sig) {
    function clean(s, lo, hi) { return { t: s.t, v: s.v.map(function (x) { return (fin(x) && x >= lo && x <= hi) ? x : NaN; }) }; }
    var I = bin5(sig.icp.t, clean(sig.icp, -10, 120).v), C = bin5(sig.co2.t, clean(sig.co2, 10, 80).v);
    var ts = I.t.concat(C.t); if (!ts.length) return null;
    var t0 = Math.ceil(Math.min.apply(null, ts)), t1 = Math.floor(Math.max.apply(null, ts)), n = t1 - t0 + 1;
    if (n < WIN + 5) return { err: 'Registrazione troppo breve: servono almeno ' + (WIN + 5) + ' minuti di dati di ICP ed EtCO2.' };
    var gi = toGrid(I.t, I.v, t0, n), gc = toGrid(C.t, C.v, t0, n);
    var rx = movcorr(movmean(gi, SMOOTH), movmean(gc, SMOOTH), WIN, MINVALID);
    return { t0: t0, n: n, icp: gi, co2: gc, rx: rx };
  }
  var ROIS = [
    { id: 'fav', t: 'ICP ≤ 20 e EtCO2 30–40', ok: function (i, c) { return i <= 20 && c >= 30 && c <= 40; }, ref: 'mediana 0,27 (IQR 0,20–0,37)', read: 'Favorevole' },
    { id: 'a', t: 'ICP > 20 e EtCO2 30–40', ok: function (i, c) { return i > 20 && c >= 30 && c <= 40; }, ref: 'mediana 0,15 (IQR 0,11–0,23)', read: 'Prevalentemente sfavorevole' },
    { id: 'b', t: 'ICP > 20 e EtCO2 20–30', ok: function (i, c) { return i > 20 && c >= 20 && c < 30; }, ref: 'mediana 0,09 (IQR −0,02–0,15)', read: 'Sfavorevole' },
    { id: 'c', t: 'ICP ≤ 20 e EtCO2 > 45', ok: function (i, c) { return i <= 20 && c > 45; }, ref: 'valori verso 0', read: 'Potenzialmente favorevole, con possibile sovradistensione' },
    { id: 'd', t: 'ICP > 30 e EtCO2 > 45', ok: function (i, c) { return i > 30 && c > 45; }, ref: 'valori verso 0', read: 'Potenzialmente sfavorevole, quadro incerto' }
  ];
  function summarize(res) {
    var v = []; res.rx.forEach(function (x) { if (fin(x)) v.push(x); });
    if (!v.length) return { nvalid: 0 };
    var s = { nvalid: v.length, pctValid: 100 * v.length / res.n, med: median(v), q1: quant(v, 0.25), q3: quant(v, 0.75),
      p25: 100 * v.filter(function (x) { return x >= TH; }).length / v.length, p28: 100 * v.filter(function (x) { return x >= TH2; }).length / v.length };
    var mi = [], mc = [];
    res.icp.forEach(function (x, i) { if (fin(x)) mi.push(x); if (fin(res.co2[i])) mc.push(res.co2[i]); });
    s.meanIcp = mi.length ? mi.reduce(function (a, b) { return a + b; }, 0) / mi.length : NaN; s.meanCo2 = mc.length ? mc.reduce(function (a, b) { return a + b; }, 0) / mc.length : NaN;
    s.rois = ROIS.map(function (r) {
      var vals = []; res.rx.forEach(function (x, i) { if (fin(x) && fin(res.icp[i]) && fin(res.co2[i]) && r.ok(res.icp[i], res.co2[i])) vals.push(x); });
      return { r: r, n: vals.length, med: median(vals), q1: quant(vals, 0.25), q3: quant(vals, 0.75) };
    });
    return s;
  }
  function verdict(med) {
    if (!fin(med)) return { cls: 'stale', t: 'Non valutabile: dati insufficienti o EtCO2 quasi costante nelle finestre.' };
    if (med >= TH2) return { cls: 'ok', t: 'Sopra la soglia di 0,28 (Gritti 2025): reattività alla CO2 conservata nel periodo.' };
    if (med >= TH) return { cls: 'ok', t: 'Vicino alla soglia di reattività conservata (≈ 0,25–0,28).' };
    if (med > 0) return { cls: 'warn', t: 'Sotto la soglia di ≈ 0,25: reattività alla CO2 ridotta.' };
    return { cls: 'crit', t: 'Zero o negativo: reattività alterata o indice non interpretabile. Controlla artefatti e quanta variabilità di EtCO2 c\'è nelle finestre.' };
  }

  /* serie simulata per la dimostrazione: prima metà reattiva, seconda no */
  function demo() {
    var t = [], icp = [], co2 = [], x = 35, r = 7;
    function rnd() { r = (r * 16807) % 2147483647; return r / 2147483647; }
    var target = 35;
    for (var m = 0; m < 8 * 360; m++) {          // 8 ore a 10 secondi
      var min = m / 6; if (m % 240 === 0) target = 29 + rnd() * 12;
      x += (target - x) * 0.01 + (rnd() - 0.5) * 0.15;
      var k = min < 240 ? 0.9 : 0.0;
      t.push(min); co2.push(x); icp.push(11 + k * (x - 35) + (rnd() - 0.5) * 1.2 + 1.5 * Math.sin(min / 6));
    }
    return { icp: { t: t, v: icp }, co2: { t: t, v: co2 } };
  }

  /* ---------- scheda nel Cruscotto ---------- */
  var st = { files: [], res: null, sum: null, start: null, msg: '', err: '', name: '' };
  function lastDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }

  function selOpts(head, sel, withNone) {
    return (withNone ? '<option value="-1">non presente</option>' : '') + head.map(function (h, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(h || ('colonna ' + (i + 1))) + '</option>'; }).join('');
  }
  function fileBlock(f, i) {
    var m = f.map;
    return '<div class="cx-file" data-f="' + i + '"><div class="cx-fh"><b>' + esc(f.name) + '</b><span class="small">' + f.parsed.rows.length + ' righe · separatore «' + (f.parsed.delim === '\t' ? 'tab' : f.parsed.delim) + '»</span><button class="lnk del" data-rm="' + i + '">Rimuovi</button></div>' +
      '<div class="f-grid">' +
      '<label class="f-lab"><span class="f-name">Data (facoltativa)</span><select data-k="date">' + selOpts(f.parsed.head, m.date, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">Ora o data-ora</span><select data-k="time">' + selOpts(f.parsed.head, m.time, false) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">ICP</span><select data-k="icp">' + selOpts(f.parsed.head, m.icp, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">EtCO2</span><select data-k="co2">' + selOpts(f.parsed.head, m.co2, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">Pressione arteriosa (per i prossimi calcoli)</span><select data-k="abp">' + selOpts(f.parsed.head, m.abp, true) + '</select></label></div></div>';
  }
  function chartsHtml() { return '<div class="cx-charts"><div id="cx-ts"></div><p class="tp-t" id="cx-ro" style="min-height:20px"></p></div><div class="cx-heat"><h4>Mappa ICP × EtCO2 ' + BT.evBtn('co2rx') + '</h4><div id="cx-heat"></div><p class="small">Ogni cella è la mediana del CO2Rx nei minuti con quei valori di ICP ed EtCO2 (celle da almeno 10 minuti). Linee tratteggiate: ICP 20 mmHg ed EtCO2 30 e 40 mmHg, come nelle zone dell\'articolo.</p></div>'; }

  function render() {
    var host = $('#co2rx-card'); if (!host) return;
    if (/[?&]cxdemo/.test(location.search) && !st.res && !st.demoDone) { st.demoDone = true; st.start = { d: lastDay(), hm: '08:00' }; run(demo()); return; }   // ?cxdemo: apre già calcolato con dati simulati
    var h = '<div class="cx-head"><div><p class="eyebrow">Reattività cerebrovascolare</p><h3>CO2Rx · correlazione mobile ICP–EtCO2 ' + BT.evBtn('co2rx') + '</h3>' +
      '<p class="small" style="max-width:70ch">Finestra di 60 minuti aggiornata ogni minuto, con la pipeline pubblicata (dati a 5 minuti, interpolazione al minuto, media mobile di 10 minuti). Indice esplorativo, non validato prospetticamente.</p></div></div>';
    h += '<div class="f-act"><label class="btn primary file">Carica file ICP / EtCO2<input type="file" id="cx-file" accept=".csv,.tsv,.txt,text/csv,text/plain" multiple hidden></label><button class="btn" id="cx-demo">Prova con dati simulati</button></div>' +
      '<p class="small">Si possono caricare due file (per esempio ICP da Cerelink e EtCO2 dal monitor). Le date presenti nei file servono solo a ordinare i dati: non vengono salvate, resta la giornata di ricovero.</p>';
    if (st.err) h += '<p class="f-msg bad">' + esc(st.err) + '</p>';
    if (st.files.length) {
      h += st.files.map(fileBlock).join('');
      h += '<div class="f-top" style="margin-top:12px"><label class="f-lab">Giornata di ricovero dell\'inizio registrazione<input type="number" id="cx-day" min="1" max="99" value="' + (st.start ? st.start.d : lastDay()) + '"></label><label class="f-lab">Ora di inizio<input type="time" id="cx-hm" value="' + (st.start ? st.start.hm : '08:00') + '"></label></div>' +
        '<div class="f-act"><button class="btn primary" id="cx-go">Calcola il CO2Rx</button></div>';
    }
    if (st.res && st.sum) {
      var s = st.sum, v = verdict(s.med);
      h += '<div class="cx-res"><div class="cx-kpis">' +
        '<div class="kpi"><span class="eyebrow">CO2Rx mediano</span><span class="kv" style="color:var(--s-cpp)">' + nf(s.med, 2) + '</span><span class="pill ' + v.cls + '">' + (s.med >= TH2 ? 'conservato' : s.med >= TH ? 'vicino alla soglia' : s.med > 0 ? 'ridotto' : 'alterato') + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">IQR</span><span class="kv">' + nf(s.q1, 2) + '<small>–</small>' + nf(s.q3, 2) + '</span></div>' +
        '<div class="kpi"><span class="eyebrow">Tempo ≥ 0,25</span><span class="kv">' + nf(s.p25, 0) + '<small>%</small></span></div>' +
        '<div class="kpi"><span class="eyebrow">Tempo ≥ 0,28</span><span class="kv">' + nf(s.p28, 0) + '<small>%</small></span></div>' +
        '<div class="kpi"><span class="eyebrow">Analizzato</span><span class="kv">' + nf(st.res.n / 60, 1) + '<small>h</small></span><span class="small">finestre valide ' + nf(s.pctValid, 0) + '%</span></div></div>' +
        '<p class="cx-verdict ' + v.cls + '">' + esc(v.t) + ' <span class="small">Soglie: 0,28 (Gritti 2025), ≈ 0,25 (Gritti 2026). Mediana del CO2Rx medio per paziente nell\'articolo: 0,27 con esito non fatale, 0,17 fatale.</span></p>' +
        '<p class="small">Attenzione: se in una finestra ICP ed EtCO2 hanno entrambi solo andamenti lenti e quasi lineari, la correlazione può risultare alta per coincidenza. Guarda sempre il grafico e la variabilità dei due segnali prima di fidarti del numero.</p>' +
        chartsHtml() +
        '<h4 style="margin-top:18px">Per zona ICP–EtCO2 ' + BT.evBtn('co2rx') + '</h4><div class="reg-w"><table class="reg"><thead><tr><th>Zona</th><th>Minuti</th><th>CO2Rx qui</th><th>Nell\'articolo</th><th>Lettura dell\'articolo</th></tr></thead><tbody>' +
        s.rois.map(function (r) { return '<tr><td>' + r.r.t + '</td><td class="mono">' + r.n + '</td><td class="mono">' + (r.n >= 30 ? nf(r.med, 2) + ' <span class="small">(' + nf(r.q1, 2) + '–' + nf(r.q3, 2) + ')</span>' : '<span class="small">meno di 30 minuti</span>') + '</td><td class="small">' + r.r.ref + '</td><td class="small">' + r.r.read + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="small">Le letture dell\'articolo descrivono la coorte, non un singolo paziente. Con ICP elevata valori molto alti possono indicare iper-reattività con ridotta capacità compensatoria. Le mediane nelle zone con pochi dati (ICP molto alta, EtCO2 molto bassa) sono poco affidabili.</p>' +
        '<div class="f-act"><button class="btn primary" id="cx-save"' + (S.cur() ? '' : ' disabled') + '>Salva la sintesi nel caso (G' + (st.start ? st.start.d : lastDay()) + ' ' + (st.start ? st.start.hm : '') + ')</button><span class="f-msg" id="cx-msg" role="status">' + esc(st.msg) + '</span></div></div>';
    }
    host.innerHTML = h; bind(); if (st.res && st.sum) { drawTS(); drawHeat(); }
  }

  function bind() {
    var f = $('#cx-file'); if (f) f.onchange = function () { loadFiles(this.files); this.value = ''; };
    var d = $('#cx-demo'); if (d) d.onclick = function () { st.err = ''; st.files = []; st.start = { d: lastDay(), hm: '08:00' }; run(demo()); };
    var g = $('#cx-go'); if (g) g.onclick = go;
    var sv = $('#cx-save'); if (sv) sv.onclick = save;
    var host = $('#co2rx-card');
    host.querySelectorAll('.cx-file select').forEach(function (sel) { sel.onchange = function () { var i = +sel.closest('.cx-file').dataset.f; st.files[i].map[sel.dataset.k] = +sel.value; }; });
    host.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { st.files.splice(+b.dataset.rm, 1); st.res = null; render(); }; });
  }
  function loadFiles(list) {
    var arr = Array.prototype.slice.call(list), i = 0; st.err = '';
    (function next() {
      if (i >= arr.length) { render(); return; }
      var file = arr[i++], rd = new FileReader();
      rd.onload = function () {
        var p = parseText(String(rd.result));
        if (p.err) { st.err = file.name + ': ' + p.err; } else {
          var g = guess(p.head); if (g.time < 0) g.time = g.date >= 0 ? g.date : 0;
          // primo orario di registrazione come ora di inizio proposta
          var tm = /(\d{1,2}):(\d{2})/.exec(p.rows[0][g.time] || ''); if (tm && !st.start) st.start = { d: lastDay(), hm: pad(+tm[1]) + ':' + tm[2] };
          st.files.push({ name: file.name, parsed: p, map: g });
        }
        next();
      };
      rd.onerror = function () { st.err = file.name + ': lettura non riuscita'; next(); };
      rd.readAsText(file);
    })();
  }
  function go() {
    var dd = Math.round(Number($('#cx-day').value)), hm = $('#cx-hm').value;
    if (!(dd >= 1 && dd <= 99) || !/^\d\d:\d\d$/.test(hm)) { st.err = 'Indica giornata di ricovero (1–99) e ora di inizio.'; render(); return; }
    st.start = { d: dd, hm: hm }; st.err = '';
    var abs = { icp: null, co2: null }, t0 = Infinity;
    st.files.forEach(function (f) {
      var b = buildFile(f.parsed, f.map);
      if (b.t.length < 3) { st.err = f.name + ': nessuna riga con un orario leggibile (controlla la colonna Ora).'; return; }
      ['icp', 'co2'].forEach(function (k) { if (b.sig[k] && !abs[k]) { abs[k] = { t: b.t, v: b.sig[k] }; } });
      t0 = Math.min(t0, b.t[0]);
    });
    if (st.err) { render(); return; }
    if (!abs.icp || !abs.co2) { st.err = 'Servono sia una colonna ICP sia una colonna EtCO2 (anche in due file diversi).'; render(); return; }
    ['icp', 'co2'].forEach(function (k) { abs[k] = { t: abs[k].t.map(function (x) { return x - t0; }), v: abs[k].v }; });
    run(abs);
  }
  function run(sig) {
    var res = analyze(sig);
    if (!res) { st.err = 'Nessun dato utilizzabile.'; st.res = null; render(); return; }
    if (res.err) { st.err = res.err; st.res = null; render(); return; }
    st.res = res; st.sum = summarize(res); st.msg = ''; st.err = ''; render();
  }
  function save() {
    var s = st.sum, c = S.cur(); if (!c || !s) return;
    var t = S.mk(st.start.d, st.start.hm), v = { cox: Math.round(s.med * 100) / 100, coxp: Math.round(s.p25), dur: Math.round(st.res.n) };
    if (fin(s.meanIcp)) v.icp = Math.round(s.meanIcp * 10) / 10; if (fin(s.meanCo2)) v.etco2 = Math.round(s.meanCo2 * 10) / 10;
    var r = S.validate('co2rx', t, v);
    if (!r.ok) { st.msg = r.err; render(); return; }
    S.addEntry('co2rx', t, r.v); st.msg = 'Sintesi salvata nel caso ' + c.id + '. Compare nei trend.'; render();
    if (BT.trend) BT.trend.render();
  }

  /* ---------- disegno ---------- */
  function xlab(min) { var tot = (st.start ? (+st.start.hm.slice(0, 2)) * 60 + (+st.start.hm.slice(3)) : 0) + min, day = (st.start ? st.start.d : 1) + Math.floor(tot / 1440), m = tot % 1440; return 'G' + day + ' ' + pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function path(arr, sx, sy, lo, hi) {
    var d = '', pen = false;
    for (var i = 0; i < arr.length; i++) { var v = arr[i]; if (!fin(v)) { pen = false; continue; } d += (pen ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(Math.min(hi, Math.max(lo, v))).toFixed(1); pen = true; }
    return d;
  }
  function drawTS() {
    var host = $('#cx-ts'); if (!host || !st.res) return;
    var W = Math.max(300, host.clientWidth), L = 46, R = 10, res = st.res, n = res.n;
    var P = [{ t: 'ICP · mmHg', a: res.icp, c: 'var(--s-icp)', lo: 0, hi: 40, tk: [0, 10, 20, 30, 40], h: 110, ln: [{ y: 20, k: 'warn' }] },
             { t: 'EtCO2 · mmHg', a: res.co2, c: 'var(--s-prx)', lo: 20, hi: 50, tk: [20, 30, 40, 50], h: 100, band: [30, 40], bk: 'bd-ok' },
             { t: 'CO2Rx', a: res.rx, c: 'var(--s-cpp)', lo: -1, hi: 1, tk: [-1, -0.5, 0, 0.5, 1], h: 130, band: [TH, TH2], bk: 'bd-gray', ln: [{ y: 0, k: 'ok0' }] }];
    var y = 6; P.forEach(function (p) { p.y0 = y; y += p.h + 16; });
    var H = y + 14, sx = function (i) { return L + (W - L - R) * i / Math.max(1, n - 1); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ICP, EtCO2 e CO2Rx nel tempo">';
    P.forEach(function (p) {
      var sy = function (v) { return p.y0 + p.h * (1 - (v - p.lo) / (p.hi - p.lo)); };
      if (p.band) s += '<rect class="bd ' + p.bk + '" x="' + L + '" y="' + sy(p.band[1]).toFixed(1) + '" width="' + (W - L - R) + '" height="' + (sy(p.band[0]) - sy(p.band[1])).toFixed(1) + '"/>';
      p.tk.forEach(function (v) { var yy = sy(v).toFixed(1); s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (+yy + 3.5) + '" text-anchor="end">' + nf(v, p.lo < 0 ? 1 : 0).replace('−1,0', '−1').replace('1,0', '1').replace('0,0', '0') + '</text>'; });
      (p.ln || []).forEach(function (l) { if (l.k === 'warn') s += '<line class="ln ln-warn" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(l.y).toFixed(1) + '" y2="' + sy(l.y).toFixed(1) + '"/>'; });
      s += '<text class="g-ttl" x="' + (L + 6) + '" y="' + (p.y0 + 12) + '">' + p.t + (p.band && p.hi === 1 ? ' · fascia grigia 0,25–0,28' : p.band ? ' · fascia verde 30–40' : '') + '</text>';
      s += '<path class="sl" style="stroke:' + p.c + '" d="' + path(p.a, sx, sy, p.lo, p.hi) + '"/>';
    });
    var step = n > 12 * 60 ? 180 : n > 5 * 60 ? 120 : 60;
    for (var m = 0; m <= n; m += step) s += '<line class="g-grid" x1="' + sx(m).toFixed(1) + '" x2="' + sx(m).toFixed(1) + '" y1="6" y2="' + (H - 18) + '"/><text class="g-txt" x="' + sx(m).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + xlab(m) + '</text>';
    s += '<line class="cur-l" id="cx-cur" x1="0" x2="0" y1="6" y2="' + (H - 18) + '" visibility="hidden"/><rect class="hit" id="cx-hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (H - 18) + '"/></svg>';
    host.innerHTML = s;
    var svg = host.firstChild, hit = $('#cx-hit'), cur = $('#cx-cur');
    hit.addEventListener('pointermove', function (e) {
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width), i = Math.round((Math.min(W - R, Math.max(L, x)) - L) / (W - L - R) * (n - 1));
      cur.setAttribute('x1', sx(i)); cur.setAttribute('x2', sx(i)); cur.setAttribute('visibility', 'visible');
      $('#cx-ro').innerHTML = '<b>' + xlab(i) + '</b> · ICP ' + nf(res.icp[i], 1) + ' · EtCO2 ' + nf(res.co2[i], 1) + ' · CO2Rx ' + nf(res.rx[i], 2);
    });
    hit.addEventListener('pointerleave', function () { cur.setAttribute('visibility', 'hidden'); });
  }
  function colorFor(v) {          // rosso (basso) → giallo → verde (alto), compatibile con tema chiaro e scuro
    var t = Math.max(0, Math.min(1, (v + 0.3) / 0.8)), r, g, b;
    if (t < 0.5) { var u = t / 0.5; r = 214; g = Math.round(80 + 120 * u); b = 80; } else { var w = (t - 0.5) / 0.5; r = Math.round(214 - 150 * w); g = Math.round(200 - 10 * w); b = Math.round(80 + 40 * w); }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function drawHeat() {
    var host = $('#cx-heat'); if (!host || !st.res) return;
    var res = st.res, cells = {}, minC = 99, maxC = 0, maxI = 0, i;
    for (i = 0; i < res.n; i++) if (fin(res.rx[i]) && fin(res.icp[i]) && fin(res.co2[i])) {
      var cx = Math.floor(res.co2[i] / 2) * 2, ci = Math.floor(res.icp[i] / 2) * 2, key = cx + '_' + ci;
      (cells[key] = cells[key] || { x: cx, y: ci, v: [] }).v.push(res.rx[i]);
      minC = Math.min(minC, cx); maxC = Math.max(maxC, cx); maxI = Math.max(maxI, ci);
    }
    var keys = Object.keys(cells).filter(function (k) { return cells[k].v.length >= 10; });
    if (!keys.length) { host.innerHTML = '<p class="small">Poche osservazioni: nessuna cella ha almeno 10 minuti di dati.</p>'; return; }
    var xs = Math.min(20, minC), xe = Math.max(50, maxC + 2), ye = Math.max(30, maxI + 2), W = Math.max(300, host.clientWidth), L = 40, B = 38, T = 8, R = 10, H = 290;
    var cw = (W - L - R) / ((xe - xs) / 2), ch = (H - T - B) / (ye / 2), s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Mappa ICP per EtCO2 colorata per CO2Rx mediano">';
    keys.forEach(function (k) {
      var c = cells[k], m = median(c.v), x = L + (c.x - xs) / 2 * cw, yy = T + (ye / 2 - 1 - c.y / 2) * ch;
      s += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + ch.toFixed(1) + '" style="fill:' + colorFor(m) + '"><title>EtCO2 ' + c.x + '–' + (c.x + 2) + ' · ICP ' + c.y + '–' + (c.y + 2) + ' · CO2Rx mediano ' + nf(m, 2) + ' · ' + c.v.length + ' min</title></rect>';
    });
    function gx(v) { return L + (v - xs) / 2 * cw; } function gy(v) { return T + (ye / 2 - v / 2) * ch; }
    for (var v = xs; v <= xe; v += 10) s += '<text class="g-txt" x="' + gx(v) + '" y="' + (H - 22) + '" text-anchor="middle">' + v + '</text>';
    for (v = 0; v <= ye; v += 10) s += '<text class="g-txt" x="' + (L - 6) + '" y="' + (gy(v) + 3.5) + '" text-anchor="end">' + v + '</text>';
    s += '<line class="ln ln-warn" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy(20) + '" y2="' + gy(20) + '"/>';
    [30, 40].forEach(function (c) { s += '<line class="ln ln-ok" x1="' + gx(c) + '" x2="' + gx(c) + '" y1="' + T + '" y2="' + (H - B) + '"/>'; });
    s += '<text class="g-ttl" x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end">EtCO2 · mmHg</text><text class="g-ttl" x="' + L + '" y="' + (T + 10) + '" dx="6">ICP · mmHg</text>';
    s += '</svg><div class="cx-leg"><span>−0,3</span><i style="background:linear-gradient(90deg,' + colorFor(-0.3) + ',' + colorFor(0.05) + ',' + colorFor(0.5) + ')"></i><span>+0,5 CO2Rx</span></div>';
    host.innerHTML = s;
  }
  window.addEventListener('resize', function () { if (st.res) { drawTS(); drawHeat(); } });
  if (window.ResizeObserver) { var ro = new ResizeObserver(function () { var c = $('#co2rx-card'); if (c && st.res && c.offsetParent !== null) { drawTS(); drawHeat(); } }); document.addEventListener('DOMContentLoaded', function () { var c = $('#co2rx-card'); if (c) ro.observe(c); }); }

  BT.co2rx = { render: render, parseText: parseText, guess: guess, buildFile: buildFile, analyze: analyze, summarize: summarize, pearson: pearson, movcorr: movcorr, verdict: verdict, demo: demo, state: st, TH: TH, TH2: TH2, run: run, ROIS: ROIS };
  BT.hooks = BT.hooks || {};
  var prev = BT.hooks.cruscotto;
  BT.hooks.cruscotto = function () { if (prev) prev(); render(); };
})();
