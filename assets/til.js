/* BrainTrack: TIL Basic giornaliero (intensità delle terapie anti-ICP) e confronto con l'andamento dell'ICP.
   TIL Basic = livello massimo (0–4) tra i sotto-item somministrati nella giornata; 0 = nessuna terapia anti-ICP.
   Sotto-item e punteggi dalla Tabella 1 di Bhattacharyay 2024 (J Neurotrauma 41:887–909, CENTER-TBI). Nel TIL Basic non sono
   punteggiati il blocco neuromuscolare e il controllo della febbre, che valgono punti solo nel TIL a 38 punti. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 1 : d).replace('.', ',').replace('-', '−'); }
  var LV = ['Nessuna terapia anti-ICP', 'Livello 1 · cure di base', 'Livello 2 · lieve', 'Livello 3 · moderato', 'Livello 4 · estremo'];
  var ITEMS = [   // l'ordine = bit del codice salvato (tilm)
    { l: 1, t: 'Posizionamento: testa sollevata per il controllo dell\'ICP, oppure posizione orizzontale per la CPP' },
    { l: 1, t: 'Sedazione a basse dosi (quella necessaria per la ventilazione meccanica)' },
    { l: 2, t: 'Sedazione a dose più alta per controllare l\'ICP (senza burst suppression)' },
    { l: 2, t: 'Drenaggio liquorale a basso volume (meno di 120 mL nelle 24 ore)' },
    { l: 2, t: 'Fluid loading per sostenere la CPP' },
    { l: 2, t: 'Vasopressori per sostenere la CPP' },
    { l: 2, t: 'Ipocapnia lieve (PaCO2 da 35 a meno di 40 mmHg)' },
    { l: 2, t: 'Mannitolo fino a 2 g/kg nelle 24 ore' },
    { l: 2, t: 'Soluzione ipertonica fino a 0,3 g/kg nelle 24 ore' },
    { l: 3, t: 'Drenaggio liquorale ad alto volume (120 mL o più nelle 24 ore)' },
    { l: 3, t: 'Ipocapnia moderata (PaCO2 da 30 a meno di 35 mmHg)' },
    { l: 3, t: 'Mannitolo oltre 2 g/kg nelle 24 ore' },
    { l: 3, t: 'Soluzione ipertonica oltre 0,3 g/kg nelle 24 ore' },
    { l: 3, t: 'Raffreddamento per l\'ICP (temperatura 35 °C o più)' },
    { l: 4, t: 'Propofol ad alte dosi o barbiturici (soppressione metabolica)' },
    { l: 4, t: 'Ipocapnia intensa (PaCO2 sotto 30 mmHg)' },
    { l: 4, t: 'Ipotermia terapeutica (sotto 35 °C)' },
    { l: 4, t: 'Intervento intracranico per lesione espansiva progressiva, non programmato all\'ingresso' },
    { l: 4, t: 'Craniectomia decompressiva', note: 'se eseguita come ultima risorsa per l\'ipertensione refrattaria, vale dal giorno dell\'intervento e in tutti i giorni successivi', dc: true }
  ];
  var DC = ITEMS.length - 1;
  /* motivi per cui una giornata è «da ricontrollare» (bit di tilr, salvati come numero: niente testo libero) */
  var TILR = { 1: 'Nel file ci sono boli di liquidi: se erano carico idrico per sostenere la CPP, spunta «Fluid loading».', 2: 'Dose di mannitolo o di soluzione ipertonica da verificare (nel file mancano la concentrazione o il peso).' };
  function rWhy(m) { return Object.keys(TILR).filter(function (b) { return m & b; }).map(function (b) { return TILR[b]; }); }
  function tilb(mask) { var m = 0; ITEMS.forEach(function (it, i) { if (mask & (1 << i) && it.l > m) m = it.l; }); return m; }
  function entries() { var c = S.cur(); return c ? c.entries.filter(function (e) { return e.k === 'til'; }).sort(function (a, b) { return S.dayOf(a.t) - S.dayOf(b.t); }) : []; }
  function lastDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }
  function dayEntry(d) { return entries().filter(function (e) { return S.dayOf(e.t) === d; })[0] || null; }
  function dcBefore(d) { return entries().some(function (e) { return S.dayOf(e.t) < d && (e.v.tilm & (1 << DC)); }); }
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  /* ---------- modulo giornaliero ---------- */
  var cur = { day: null, mask: 0, msg: '' };
  function loadDay(d) { var e = dayEntry(d); cur.day = d; cur.mask = e ? e.v.tilm : (dcBefore(d) ? (1 << DC) : 0); }
  function formHtml() {
    if (!S.cur()) return '<h3>TIL giornaliero</h3><p class="small">Crea o scegli un caso (scheda Mappa) per registrare il TIL.</p>';
    if (cur.day === null) loadDay(lastDay());
    var e = dayEntry(cur.day), b = tilb(cur.mask), h = '<h3>TIL Basic del giorno ' + BT.evBtn('til') + '</h3><div class="f-top"><label class="f-lab">Giornata di ricovero<input type="number" id="til-d" min="1" max="99" step="1" value="' + cur.day + '"></label></div>' +
      '<p class="small">Spunta le terapie anti-ICP somministrate in quella giornata: il TIL Basic è il livello più alto raggiunto (0 se non ce n\'è nessuna).' + (e ? ' Per questa giornata c\'è già un valore: salvando lo sostituisci.' : '') + '</p>' +
      (e && e.v.tilr ? '<p class="note"><b>Giornata da ricontrollare.</b> ' + rWhy(e.v.tilr).map(esc).join(' ') + ' Quando hai verificato, salva la giornata: il segnale si toglie.</p>' : '');
    [1, 2, 3, 4].forEach(function (l) {
      h += '<div class="til-lv til-l' + l + '"><h4>' + LV[l] + '</h4>' + ITEMS.map(function (it, i) { return it.l !== l ? '' : '<label class="sc-c"><input type="checkbox" data-bit="' + i + '"' + ((cur.mask & (1 << i)) ? ' checked' : '') + '><span><b>' + esc(it.t) + '</b>' + (it.note ? '<em>' + esc(it.note) + '</em>' : '') + '</span></label>'; }).join('') + '</div>';
    });
    h += '<div class="sc-res on" id="til-res"><span class="sc-sc">' + b + '</span><span>TIL Basic ' + b + ': ' + LV[b] + '.</span></div>' +
      '<div class="f-act"><button class="btn primary" id="til-save">Salva il TIL del giorno ' + cur.day + '</button><span class="f-msg" id="til-msg" role="status">' + esc(cur.msg) + '</span></div>' +
      '<p class="small">Non punteggiati nel TIL Basic: il blocco neuromuscolare e il controllo della febbre (valgono punti solo nel TIL a 38 punti). Se hai il TIL a 38 punti del giorno, i suoi intervalli corrispondono a questi livelli: 1–2 → 1, 3–6 → 2, 7–8 → 3, 9 o più → 4 (con molta sovrapposizione). Il TIL Basic è un sostituto ridotto: il massimo ha un forte effetto tetto, meglio guardare il valore giornaliero o il mediano.</p>';
    return h;
  }
  function listHtml() {
    var es = entries(); if (!S.cur()) return '';
    if (!es.length) return '<h3>TIL registrato</h3><p class="small">Nessun giorno ancora.</p>';
    var first7 = es.filter(function (e) { return S.dayOf(e.t) <= 7; }).map(function (e) { return e.v.tilb; });
    return '<h3>TIL registrato (' + es.length + ' giorni) ' + BT.evBtn('til') + '</h3><div class="til-chart" id="til-chart-p"></div>' +
      '<div class="reg-w"><table class="reg"><thead><tr><th>Giornata</th><th>TIL Basic</th><th>Terapie spuntate</th><th></th></tr></thead><tbody>' +
      es.slice().reverse().map(function (e) { var its = ITEMS.filter(function (it, i) { return e.v.tilm & (1 << i); }); return '<tr><td class="mono">G' + S.dayOf(e.t) + '</td><td class="mono"><b>' + e.v.tilb + '</b></td><td class="small">' + (its.length ? its.map(function (it) { return esc(it.t.split(' (')[0].split(':')[0]); }).join(' · ') : 'nessuna') + (e.v.tilr ? ' <span class="pill warn">da ricontrollare</span>' : '') + '</td><td class="act"><button class="lnk" data-tiledit="' + S.dayOf(e.t) + '">Modifica</button><button class="lnk del" data-tildel="' + e.id + '">Elimina</button></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small">' + (first7.length ? 'TIL Basic mediano dei giorni 1–7: <b>' + nf(median(first7), 1) + '</b>. ' : '') + 'Nello studio CENTER-TBI il TIL Basic giornaliero o mediano è un sostituto accettabile del TIL a 38 punti quando la valutazione completa non è fattibile; le soglie per l\'ipertensione refrattaria (TIL mediano ≥ 7,5, TIL massimo ≥ 14) valgono per il TIL a 38 punti, non per il Basic.</p>';
  }
  function renderPage() {
    var f = $('#til-form'), l = $('#til-list'); if (!f) return;
    f.innerHTML = formHtml(); l.innerHTML = listHtml();
    var d = $('#til-d'); if (d) d.onchange = function () { var v = Math.round(Number(d.value)); if (v >= 1 && v <= 99) { loadDay(v); cur.msg = ''; renderPage(); } };
    f.querySelectorAll('[data-bit]').forEach(function (c) { c.onchange = function () { var bit = 1 << (+c.dataset.bit); cur.mask = c.checked ? (cur.mask | bit) : (cur.mask & ~bit); var b = tilb(cur.mask); $('#til-res').innerHTML = '<span class="sc-sc">' + b + '</span><span>TIL Basic ' + b + ': ' + LV[b] + '.</span>'; }; });
    var sv = $('#til-save'); if (sv) sv.onclick = save;
    l.querySelectorAll('[data-tildel]').forEach(function (b) { b.onclick = function () { S.deleteEntry(b.dataset.tildel); cur.day = null; }; });
    l.querySelectorAll('[data-tiledit]').forEach(function (b) { b.onclick = function () { loadDay(+b.dataset.tiledit); cur.msg = ''; renderPage(); $('#til-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }; });
    drawChart($('#til-chart-p'));
  }
  function save() {
    var c = S.cur(); if (!c) return;
    var t = S.mk(cur.day, '12:00'), v = { tilb: tilb(cur.mask), tilm: cur.mask }, r = S.validate('til', t, v);
    if (!r.ok) { cur.msg = r.err; renderPage(); return; }
    var e = dayEntry(cur.day), ok = e ? S.updateEntry(e.id, 'til', t, r.v) : S.addEntry('til', t, r.v);
    cur.msg = ok ? 'TIL del giorno ' + cur.day + ' salvato: TIL Basic ' + v.tilb + '.' : 'Salvataggio non riuscito.';
    renderPage(); if (BT.trend) BT.trend.render();
  }

  /* ---------- ICP per giornata dalle sintesi salvate (ad alta densità) o dai valori puntuali di GHOST-CAP ---------- */
  function icpByDay() {
    var c = S.cur(), out = {}; if (!c) return out;
    c.entries.forEach(function (e) {
      var d = S.dayOf(e.t), v = e.v, o;
      if (e.k === 'hd' && v.icp !== undefined && !(v.dur > 1500)) { o = out[d] = out[d] || { w: 0, icp: 0, pct: 0, pw: 0, dose: 0, thr: v.thr, hd: true }; if (!o.hd) { o = out[d] = { w: 0, icp: 0, pct: 0, pw: 0, dose: 0, thr: v.thr, hd: true }; } var w = v.dur || 60; o.w += w; o.icp += v.icp * w; if (v.pcti !== undefined) { o.pct += v.pcti * w; o.pw += w; } if (v.dose !== undefined) o.dose += v.dose; if (v.thr !== undefined) o.thr = v.thr; }
    });
    c.entries.forEach(function (e) { if (e.k === 'ghost' && e.v.icp !== undefined) { var d = S.dayOf(e.t); if (!out[d] || !out[d].hd) { var o = out[d] = out[d] || { n: 0, sum: 0 }; o.n = (o.n || 0) + 1; o.sum = (o.sum || 0) + e.v.icp; } } });
    Object.keys(out).forEach(function (d) { var o = out[d]; if (o.hd) { o.mean = o.icp / o.w; o.pctv = o.pw ? o.pct / o.pw : null; } else { o.mean = o.sum / o.n; o.pctv = null; } });
    return out;
  }
  var COL = ['var(--muted)', 'var(--ok)', 'var(--warn)', '#E39A4A', 'var(--crit)'];
  function drawChart(host) {
    if (!host) return;
    var es = entries(), ic = icpByDay(), days = {};
    es.forEach(function (e) { days[S.dayOf(e.t)] = 1; }); Object.keys(ic).forEach(function (d) { days[d] = 1; });
    var ds = Object.keys(days).map(Number).sort(function (a, b) { return a - b; });
    if (!ds.length) { host.innerHTML = ''; return; }
    var d0 = ds[0], d1 = ds[ds.length - 1], n = d1 - d0 + 1, W = Math.max(300, host.clientWidth || 600), L = 44, R = 10, slot = (W - L - R) / n, hasIcp = Object.keys(ic).length > 0;
    var hI = hasIcp ? 110 : 0, hT = 90, gap = hasIcp ? 26 : 0, H = 10 + hI + gap + hT + 26, sx = function (d) { return L + slot * (d - d0 + 0.5); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ICP e TIL Basic per giornata">';
    var yI = function (v) { return 10 + hI * (1 - Math.min(40, Math.max(0, v)) / 40); }, y0T = 10 + hI + gap, yT = function (v) { return y0T + hT * (1 - v / 4); };
    if (hasIcp) {
      [0, 10, 20, 30, 40].forEach(function (v) { s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yI(v) + '" y2="' + yI(v) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (yI(v) + 3.5) + '" text-anchor="end">' + v + '</text>'; });
      s += '<text class="g-ttl" x="' + (L + 6) + '" y="22">ICP medio del giorno · mmHg (tratteggio 22)</text><line class="ln ln-warn" x1="' + L + '" x2="' + (W - R) + '" y1="' + yI(22) + '" y2="' + yI(22) + '"/>';
      var path = '', pen = false;
      ds.forEach(function (d) { if (ic[d]) { path += (pen ? 'L' : 'M') + sx(d).toFixed(1) + ' ' + yI(ic[d].mean).toFixed(1); pen = true; } else pen = false; });
      s += '<path class="sl" style="stroke:var(--s-icp);stroke-width:1.5" d="' + path + '"/>';
      ds.forEach(function (d) { if (ic[d]) s += '<circle cx="' + sx(d).toFixed(1) + '" cy="' + yI(ic[d].mean).toFixed(1) + '" r="4" style="fill:var(--s-icp)"><title>G' + d + ' · ICP medio ' + nf(ic[d].mean, 1) + ' mmHg' + (ic[d].pctv !== null ? ' · ' + nf(ic[d].pctv, 0) + '% del tempo sopra ' + ic[d].thr : '') + (ic[d].hd ? '' : ' (da valori puntuali)') + '</title></circle>'; });
    }
    [0, 1, 2, 3, 4].forEach(function (v) { s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yT(v) + '" y2="' + yT(v) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (yT(v) + 3.5) + '" text-anchor="end">' + v + '</text>'; });
    s += '<text class="g-ttl" x="' + (L + 6) + '" y="' + (y0T + 12) + '">TIL Basic (0–4)</text>';
    es.forEach(function (e) { var d = S.dayOf(e.t), b = e.v.tilb, w = Math.max(6, slot * 0.6), hh = hT * b / 4; s += '<rect x="' + (sx(d) - w / 2).toFixed(1) + '" y="' + (y0T + hT - Math.max(hh, 2)).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(hh, 2).toFixed(1) + '" style="fill:' + COL[b] + ';opacity:.85"><title>G' + d + ' · TIL Basic ' + b + ' · ' + LV[b] + '</title></rect>'; });
    ds.forEach(function (d) { if (n <= 16 || (d - d0) % Math.ceil(n / 16) === 0) s += '<text class="g-txt" x="' + sx(d).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">G' + d + '</text>'; });
    host.innerHTML = s + '</svg>';
  }
  function cardHtml() {
    var c = S.cur(), es = entries(), ic = icpByDay();
    var h = '<div class="cx-head"><div><p class="eyebrow">Terapie e pressione intracranica</p><h3>ICP e intensità terapeutica (TIL Basic) ' + BT.evBtn('til') + '</h3><p class="small" style="max-width:74ch">L\'ICP non si interpreta senza considerare quanta terapia viene somministrata: a parità di ICP, un TIL più alto indica un carico patologico maggiore. L\'ICP per giornata viene dalle sintesi salvate dal monitoraggio ad alta densità o, in mancanza, dai valori puntuali di GHOST-CAP.</p></div></div>';
    if (!c) return h + '<p class="small">Crea o scegli un caso per vedere il confronto.</p>';
    if (c.entries.some(function (e) { return e.k === 'hd' && e.v.dur > 1500; })) h += '<p class="note">Questo caso contiene una sintesi di più giorni salvata con una versione precedente: non è usata qui, perché assegnerebbe tutto alla prima giornata. Ricarica i file nel monitoraggio ad alta densità e salva di nuovo per averle giorno per giorno.</p>';
    if (!es.length && !Object.keys(ic).length) return h + '<p class="small">Nessun dato ancora: registra il TIL di ogni giornata nella scheda TIL e salva le sintesi dell\'ICP dal monitoraggio ad alta densità.</p><div class="f-act"><button class="btn primary" data-tab="til">Apri la scheda TIL</button></div>';
    var days = {}, flag = {}; es.forEach(function (e) { days[S.dayOf(e.t)] = e.v.tilb; flag[S.dayOf(e.t)] = e.v.tilr; }); Object.keys(ic).forEach(function (d) { if (!(d in days)) days[d] = null; });
    var ds = Object.keys(days).map(Number).sort(function (a, b) { return a - b; });
    h += '<div class="cx-charts"><div id="til-chart-c"></div></div><div class="reg-w"><table class="reg"><thead><tr><th>Giornata</th><th>TIL Basic</th><th>ICP medio</th><th>ICP sopra soglia</th><th>Dose</th></tr></thead><tbody>' +
      ds.map(function (d) { var o = ic[d], b = days[d]; return '<tr><td class="mono">G' + d + '</td><td class="mono">' + (b === null ? '<span class="small">non registrato</span>' : '<b>' + b + '</b>' + (flag[d] ? ' <span class="pill warn">da ricontrollare</span>' : '')) + '</td><td class="mono">' + (o ? nf(o.mean, 1) : '–') + (o && !o.hd ? ' <span class="small">(puntuale)</span>' : '') + '</td><td class="mono">' + (o && o.pctv !== null ? nf(o.pctv, 0) + '% <span class="small">(> ' + o.thr + ')</span>' : '–') + '</td><td class="mono">' + (o && o.hd ? nf(o.dose, 1) + ' mmHg·h' : '–') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small">Il TIL Basic è un riassunto in 5 livelli: copre solo una parte dell\'informazione del TIL a 38 punti e ha un effetto tetto. Per i giorni senza TIL registrato l\'ICP va letto con cautela.</p>';
    return h;
  }
  function renderCard() { var host = $('#til-card'); if (!host) return; host.innerHTML = cardHtml(); drawChart($('#til-chart-c')); }
  function render() { renderPage(); renderCard(); }
  S.onChange(function () { if (!$('#tab-til').hidden) { renderPage(); } renderCard(); });
  window.addEventListener('resize', function () { drawChart($('#til-chart-p')); drawChart($('#til-chart-c')); });
  BT.hooks = BT.hooks || {};
  var pc = BT.hooks.cruscotto, pt = BT.hooks.til;
  BT.hooks.cruscotto = function () { if (pc) pc(); renderCard(); };
  BT.hooks.til = function () { if (pt) pt(); cur.day = null; renderPage(); };
  BT.til = { TILR: TILR, rWhy: rWhy, ITEMS: ITEMS, LV: LV, COL: COL, dayEntry: dayEntry, tilb: tilb, render: render, icpByDay: icpByDay, state: cur };
})();
