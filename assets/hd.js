/* BrainTrack: monitoraggio ad alta densità (ICP, pressione arteriosa, EtCO2) nel Cruscotto.
   - PRx: correlazione mobile di Pearson tra MAP e ICP su 30 medie consecutive di 10 secondi (finestra di 5 minuti), calcolata ogni minuto.
   - LAx, al posto del PRx quando ICP o pressione sono a un valore al minuto (per esempio il file delle centraline): correlazione di Pearson tra medie di
     1 minuto di ICP e MAP su 20 minuti (LPRx di Riemann 2020; LAx di Depreitere 2014), con lo stesso CPPopt. Per il LAx non ci sono soglie validate:
     le zone del PRx sono mostrate solo per confronto, e i limiti sono scritti nei risultati.
   - CPP = MAP − ICP. CPPopt: CPP al minimo delle curve indice–CPP, mediate su più finestre (PRx: Liu 2017 e Beqiri 2023; LAx: Depreitere 2014);
     con il PRx anche la sola finestra di 4 ore (Aries 2012). In più la curva CO2Rx–CPP, con CPP al massimo (esplorativa).
   - Dose di ICP: area sopra soglia (mmHg·h) e % di tempo sopra soglia, per blocchi di 6 ore allineati all'orologio.
   - CO2Rx: correlazione mobile ICP–EtCO2 su 60 minuti, con la pipeline pubblicata (Gritti 2025, 2026): dati a 5 minuti,
     interpolazione al minuto, media mobile di 10 minuti, EtCO2 fuori da 10–80 mmHg scartato.
   File delle centraline (Margherita3): CSV in UTF-16 con righe «Timestamp; Parametro; Sottotipo; Valore», un valore al minuto per parametro.
   L'app sceglie da sola MAP invasiva, EtCO2 e temperatura centrale, scarta i valori non plausibili e allinea l'orario all'ICP del Codman (scelte di progetto).
   Se il file del Codman non c'è, l'ICP dei grafici è quello del monitor delle centraline (interi, uno al minuto, filtrato): CPP, LAx e dose, non il PRx.
   Con il Codman l'orario si corregge da solo solo se la correlazione degli ICP è almeno 0,8 (con ICP veri: giusti > 0,9, casuali < 0,75); altrimenti si spiega perché e si può indicare lo scarto.
   Le date dei file servono solo a ordinare i dati e non vengono salvate: resta la giornata di ricovero. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 2 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  var TH = 0.25, TH2 = 0.28;                          // CO2Rx: ≈0,25 (Gritti 2026), 0,28 (Gritti 2025)
  var WIN = 60, SMOOTH = 10, BIN = 5, MINVALID = 48, MAXGAP = 30;   // CO2Rx: finestra, media mobile, passo originale, coppie valide minime, salto massimo da interpolare
  var PRXW = 30, PRXMIN = 24;                         // PRx: 30 medie da 10 s; minimo di coppie valide (80%)
  var LAXW = 20, LAXMIN = 16, LAXMAXDT = 90;          // LAx: 20 medie da 1 minuto (Riemann 2020); minimo di coppie valide (80%); passo massimo dei dati, in secondi
  var CPPW = 240, CPPBIN = 5, CPPSTEP = 5;            // finestra singola di 4 h; classi di CPP da 5 mmHg; passo di ricalcolo del CPPopt dal LAx: 5 minuti
  var THRS = [18, 22, 25];                            // soglie di ICP per la dose: 22 (BTF e SIBICC), 18 (esito favorevole in donne e sopra i 55 anni, Sorrentino 2012), 25 (ICP refrattaria in RESCUEicp)
  var SPANS = [[0, 'Tutto'], [4320, '3 giorni'], [1440, '24 ore'], [720, '12 ore'], [360, '6 ore'], [60, '1 ora'], [15, '15 min']];   // finestre del grafico, in minuti
  var MINSPAN = 10, RAWSPAN = 360;                    // finestra più stretta; sotto le 6 ore si disegnano i campioni originali
  var LAXT = [3, 5, 10, 20, 30, 60, 90, 120];         // CPPopt dal LAx: finestre di correlazione in minuti (Depreitere 2014)
  var CPPH = [1, 2, 4, 6, 8, 12, 24], MWMIN = 6;      // CPPopt dal LAx: finestre di tempo in ore (Depreitere 2014); servono almeno un terzo delle curve valutate e non meno di MWMIN (tarato su rumore: scelta di progetto)
  var PRXWIN = (function () { var o = [], q; for (q = 130; q <= 480; q += 10) o.push(q); return o; })();   // CPPopt dal PRx: 36 finestre fino a 8 ore, passo 10 minuti (Liu 2017; Beqiri 2023)
  var MWDATA = 240, EWAW = 120, EWAA = 0.1;           // PRx: almeno 4 ore valide nelle ultime 8; media esponenziale sulle ultime 2 ore (Beqiri 2023)
  var MWFIT = { up: true, span: 0.2, region: [-0.3, 0.6] };   // criteri di accettazione di Beqiri 2023 (messi a punto per il PRx), su indice trasformato di Fisher
  var CXFIT = { up: false, span: 0.1, r2: 0.5 };      // curva CO2Rx–CPP: massimo; R² più alto perché su rumore compare facilmente (scelta di progetto)
  var BAND = 5, LIMIX = 0.3;                          // fascia ± 5 mmHg (COGiTATE, Tas 2021); limiti di reattività: soglia 0,3 sull'indice pressorio (Donnelly 2017), TH sul CO2Rx (Gritti 2026)
  var LASTN = 60, LASTMIN = 20;                       // indicatore «ultima ora»: minuti considerati e minuti validi minimi (scelta di progetto)
  var PWMIN = 3;                                      // tabella per finestra: curve accettate minime (oltre a un terzo di quelle valutate) perché compaia un valore (scelta di progetto)
  var CXMIN = 360, CXLOW = 720;                       // minuti di CO2Rx validi: minimo per tentare la curva, sotto i quali è dichiarata fragile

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
  /* riconosce le colonne dall'intestazione; per la pressione arteriosa preferisce la media (MAP) a sistolica e diastolica */
  function guess(head) {
    var g = { date: -1, time: -1, icp: -1, co2: -1, abp: -1, temp: -1 }, abpScore = 0;
    head.forEach(function (h, i) {
      var s = h.toLowerCase();
      if (g.date < 0 && /^(date|data|giorno)\b/.test(s)) g.date = i;
      else if (g.time < 0 && /^(time|ora\b|orario|timestamp|tempo|datetime)/.test(s)) g.time = i;
      if (g.icp < 0 && /icp|\bpic\b|intracran/.test(s)) g.icp = i;
      if (g.co2 < 0 && /co2|capno/.test(s)) g.co2 = i;
      if (g.temp < 0 && /temp|°c|celsius/.test(s)) g.temp = i;
      var sc = 0;                                                  // MAP o media = 3; ABP senza sistolica/diastolica = 2; altra ABP = 1
      if (/\bmap\b|\bpam\b|abp[ _\-]?m\b|mean|media/.test(s) && /abp|art|map|pam|press|\bpa\b|ibp/.test(s)) sc = 3;
      else if (/abp|\bmap\b|\bpam\b|arter|\bpa\b|ibp/.test(s) && !/sys|sist|dias|\bdia\b|\bs\b|\bd\b/.test(s)) sc = 2;
      else if (/abp|arter/.test(s)) sc = 1;
      if (sc > abpScore) { abpScore = sc; g.abp = i; }
    });
    return g;
  }
  function toNum(s, comma) { s = String(s).trim(); if (s === '') return NaN; if (comma) s = s.replace(',', '.'); var x = Number(s); return isFinite(x) ? x : NaN; }
  function dateFmt(vals) {
    var iso = vals.some(function (s) { return /^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(s); });
    if (iso) return 'ymd';
    var a = 0, b = 0;
    vals.slice(0, 200).forEach(function (s) { var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s); if (m) { if (+m[1] > 12) a++; if (+m[2] > 12) b++; } });
    return b > a ? 'mdy' : 'dmy';
  }
  function parseDate(s, fmt) {
    var m;
    if (fmt === 'ymd') { m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s); return m ? [+m[1], +m[2], +m[3]] : null; }
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s); if (!m) return null;
    var y = +m[3]; if (y < 100) y += 2000;
    return fmt === 'mdy' ? [y, +m[1], +m[2]] : [y, +m[2], +m[1]];
  }
  /* per ogni segnale richiesto costruisce la serie (minuti dall'origine) a partire dalle colonne scelte */
  function buildFile(parsed, map) {
    var comma = parsed.delim !== ',' && parsed.rows.some(function (r) { return /\d,\d/.test(r.join('|')); });
    var dateCol = map.date >= 0 ? parsed.rows.map(function (r) { return r[map.date] || ''; }) : null;
    var fmt = dateCol ? dateFmt(dateCol) : null, out = { t: [], sig: {} }, names = ['icp', 'co2', 'abp', 'temp'];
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

  /* ---------- file delle centraline (Margherita3): UTF-16, righe «Timestamp;Parametro;Sottotipo;Valore» ---------- */
  function decodeBuf(buf) {
    var u = new Uint8Array(buf), enc = 'utf-8';
    if (u.length > 1 && u[0] === 0xFF && u[1] === 0xFE) enc = 'utf-16le';
    else if (u.length > 1 && u[0] === 0xFE && u[1] === 0xFF) enc = 'utf-16be';
    else if (u.length > 3 && u[0] !== 0 && u[1] === 0 && u[2] !== 0 && u[3] === 0) enc = 'utf-16le';   // UTF-16 senza BOM
    try { return new TextDecoder(enc).decode(u); } catch (e) { return new TextDecoder('utf-8').decode(u); }   // il BOM viene tolto da TextDecoder
  }
  function isM3(text) { return /^\s*"?timestamp"?\s*[;,\t]\s*"?parametro"?\s*[;,\t]\s*"?sottotipo"?\s*[;,\t]\s*"?valore/i.test(String(text).slice(0, 300).replace(/^﻿/, '')); }
  /* orario dell'orologio locale, nella stessa scala in minuti di buildFile (data e ora del file lette come se fossero UTC) */
  function localMin(ts) { var d = new Date(ts * 1000); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 60000; }
  function parseM3(text) {
    var lines = String(text).replace(/^﻿/, '').split('\n'), head = lines[0] || '', dl = head.indexOf(';') >= 0 ? ';' : head.indexOf('\t') >= 0 ? '\t' : ',';
    var by = {}, list = [], bad = 0, rows = 0, i;
    function uq(x) { return x.replace(/"/g, '').trim(); }
    for (i = 1; i < lines.length; i++) {
      var l = lines[i]; if (l.length < 6) continue;
      var c = l.replace(/\r$/, '').split(dl); if (c.length < 4) { bad++; continue; }
      var ts = Number(uq(c[0])), v = toNum(uq(c[3]), true);
      if (!isFinite(ts) || !isFinite(v)) { bad++; continue; }
      if (ts > 1e11) ts /= 1000;                                    // millisecondi → secondi
      var par = uq(c[1]), sub = uq(c[2]), key = par + '|' + sub, o = by[key];
      if (!o) { o = by[key] = { key: key, par: par, sub: sub, t: [], v: [] }; list.push(o); }
      o.t.push(ts); o.v.push(v); rows++;
    }
    list.forEach(function (o) {
      var sorted = true, j; for (j = 1; j < o.t.length; j++) if (o.t[j] < o.t[j - 1]) { sorted = false; break; }
      if (!sorted) { var ix = o.t.map(function (_, k) { return k; }).sort(function (a, b) { return o.t[a] - o.t[b]; }), t2 = ix.map(function (k) { return o.t[k]; }), v2 = ix.map(function (k) { return o.v[k]; }); o.t = t2; o.v = v2; }
      o.n = o.v.length; o.min = Math.min.apply(null, o.v); o.max = Math.max.apply(null, o.v);
    });
    mergeAbp(list);
    list.sort(function (a, b) { return b.n - a.n; });
    return { m3: true, series: list, rows: rows, bad: bad };
  }
  /* Pressione arteriosa media: il monitor la può registrare su più canali (pa_media, pa_media_2…) che si alternano nel tempo.
     Si uniscono in un'unica serie continua per non perdere dati: dove due canali hanno un valore quasi nello stesso istante
     (meno di 30 s) vale quello del canale con il numero più basso. Si uniscono solo canali dello stesso tipo (invasivi con invasivi,
     non invasivi con non invasivi); le serie originali restano nell'elenco. map_mbar (pressione delle vie aeree) non c'entra: il nome è diverso. */
  var ABP_PAR = /^(pa_?media|pam|abp_?m(ean)?|ibp_?m(ean)?|map)(_?(\d+))?$/i;
  function abpClass(q) { var u = (q.par + ' ' + q.sub).toLowerCase(); return /non[ _-]?invasiv|nibp/.test(u) ? 'non invasiva' : /invasiv|ibp|arter/.test(u) ? 'invasiva' : ''; }
  function mergeAbp(list) {
    var groups = {};
    list.forEach(function (q) { var m = ABP_PAR.exec(q.par); if (m) { var c = abpClass(q); (groups[c] = groups[c] || []).push({ q: q, ord: m[5] ? +m[5] : 1 }); } });
    Object.keys(groups).forEach(function (c) {
      var g = groups[c].sort(function (a, b) { return a.ord - b.ord; }); if (g.length < 2) return;
      var pts = [];
      g.forEach(function (x, ci) { for (var i = 0; i < x.q.t.length; i++) pts.push({ t: x.q.t[i], v: x.q.v[i], ci: ci }); });
      pts.sort(function (a, b) { return a.t - b.t || a.ci - b.ci; });
      var t = [], v = [], last = null, from = g.map(function () { return 0; });
      pts.forEach(function (p) {
        if (last && p.ci !== last.ci && p.t - last.t < 30) return;     // stesso istante su un altro canale: resta il primo
        t.push(p.t); v.push(p.v); last = p; from[p.ci]++;
      });
      list.push({ key: 'pa_media|' + c + ', canali uniti', par: 'pa_media', sub: c + ', canali uniti', t: t, v: v, n: v.length, min: Math.min.apply(null, v), max: Math.max.apply(null, v),
        merged: g.map(function (x, i) { return { par: x.q.par, sub: x.q.sub, n: from[i] }; }) });
    });
  }
  /* sceglie i parametri utili: MAP invasiva, EtCO2, temperatura centrale, ICP del monitor (questo solo per allineare l'orario) */
  function pickM3(series) {
    function best(score) { var bi = -1, bs = 0; series.forEach(function (s, i) { var q = score(s); if (q > 0) { q += Math.min(s.n, 1e6) / 1e7; if (q > bs) { bs = q; bi = i; } } }); return bi; }
    function both(s) { return (s.par + ' ' + s.sub).toLowerCase(); }
    return {
      abp: best(function (s) { var p = s.par.toLowerCase(), u = both(s); if (!ABP_PAR.test(p)) return 0; return /non[ _-]?invasiv|nibp/.test(u) ? 1 : /invasiv|ibp|arter/.test(u) ? 3 : 2; }),
      co2: best(function (s) { var p = s.par.toLowerCase(); return /^(etco2|et_?co2|co2_?et)$/.test(p) ? 3 : /etco2|capno/.test(p) ? 2 : 0; }),
      temp: best(function (s) { var u = both(s); if (!/^temp/.test(s.par.toLowerCase())) return 0; return /vescic|central|esofag|rett|timp|bladder|core/.test(u) ? 3 : /cutane|skin|ascell/.test(u) ? 1 : 2; }),
      pic: best(function (s) { var p = s.par.toLowerCase(); return /^(pic|icp)$/.test(p) ? 3 : /^(pic|icp)/.test(p) ? 2 : 0; })
    };
  }

  /* ---------- funzioni di base ---------- */
  function median(a) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quant(a, q) { if (!a.length) return NaN; var s = a.slice().sort(function (x, y) { return x - y; }), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }
  function fin(x) { return x !== null && x !== undefined && isFinite(x); }
  function finite(a) { return a.filter(fin); }
  function mean(a) { var v = finite(a); return v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : NaN; }
  function extent(list) { var lo = Infinity, hi = -Infinity; list.forEach(function (a) { for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } }); return [lo, hi]; }
  function medDt(t) { var d = []; for (var i = 1; i < t.length; i++) if (t[i] > t[i - 1]) d.push(t[i] - t[i - 1]); return d.length ? median(d) : NaN; }   // passo di campionamento, in minuti
  function clean(s, lo, hi) { return { t: s.t, v: s.v.map(function (x) { return (fin(x) && x >= lo && x <= hi) ? x : NaN; }) }; }
  /* ---------- filtro dei valori non plausibili (scelte di progetto: non vengono da una linea guida) ----------
     1) intervallo fisiologicamente possibile; 2) salto improvviso rispetto all'ultimo valore accettato: tolleranza «jump» più «creep» per ogni
     minuto senza dati oltre il primo (al massimo 10). Un valore isolato viene scartato; un nuovo livello che dura almeno JUMPRUN punti
     consecutivi e coerenti tra loro viene invece accettato. Senza filtro restano solo limiti larghi (wlo, whi). */
  var FILT = {
    icp: { name: 'ICP del monitor', lo: -10, hi: 100, jump: 20, creep: 2, wlo: -10, whi: 120 },
    abp: { name: 'pressione arteriosa', lo: 30, hi: 200, jump: 40, creep: 5, wlo: 20, whi: 250 },
    co2: { name: 'EtCO2', lo: 10, hi: 80, jump: 10, creep: 1, wlo: 10, whi: 80 },
    temp: { name: 'temperatura', lo: 30, hi: 42, jump: 1, creep: 0.2, wlo: 25, whi: 45 }
  };
  var JUMPRUN = 5;
  function filtSig(s, kind, on) {
    var f = FILT[kind], v = s.v.slice(), q = { n: 0, range: 0, jump: 0 }, i, lo = on ? f.lo : f.wlo, hi = on ? f.hi : f.whi;
    for (i = 0; i < v.length; i++) if (fin(v[i])) { q.n++; if (v[i] < lo || v[i] > hi) { v[i] = NaN; q.range++; } }
    if (on) {
      var ref = NaN, tref = 0, run = [];
      for (i = 0; i < v.length; i++) {
        var x = v[i]; if (!fin(x)) continue;
        if (!fin(ref)) { ref = x; tref = s.t[i]; continue; }
        var gap = Math.min(10, Math.max(0, s.t[i] - tref - 1));
        if (Math.abs(x - ref) <= f.jump + f.creep * gap) {
          for (var k0 = run.length - 1; k0 >= 0 && Math.abs(s.v[run[k0]] - x) <= f.jump; k0--) { v[run[k0]] = s.v[run[k0]]; q.jump--; }   // i valori scartati poco prima e coerenti con questo erano un cambio di livello
          ref = x; tref = s.t[i]; run = []; continue;
        }
        run.push(i); v[i] = NaN; q.jump++;
        if (run.length >= JUMPRUN) {
          var a = Infinity, b = -Infinity;
          run.slice(-JUMPRUN).forEach(function (j) { a = Math.min(a, s.v[j]); b = Math.max(b, s.v[j]); });
          if (b - a <= f.jump) {                                   // nuovo livello stabile: riaccetto i punti coerenti con l'ultimo
            for (var k = run.length - 1; k >= 0 && Math.abs(s.v[run[k]] - x) <= f.jump; k--) { v[run[k]] = s.v[run[k]]; q.jump--; }
            ref = x; tref = s.t[i]; run = [];
          }
        }
      }
    }
    return { s: { t: s.t, v: v }, stat: q };
  }
  /* medie su intervalli di 1/per minuto: per=6 → 10 secondi, per=1 → 1 minuto. b0 è l'indice del primo intervallo */
  function binMean(t, v, per) {
    var sum = {}, cnt = {}, lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < t.length; i++) if (fin(v[i])) { var b = Math.floor(t[i] * per); sum[b] = (sum[b] || 0) + v[i]; cnt[b] = (cnt[b] || 0) + 1; if (b < lo) lo = b; if (b > hi) hi = b; }
    if (lo === Infinity) return { b0: 0, v: [] };
    var out = new Array(hi - lo + 1); for (i = 0; i < out.length; i++) out[i] = NaN;
    Object.keys(sum).forEach(function (k) { out[k - lo] = sum[k] / cnt[k]; });
    return { b0: lo, v: out };
  }
  /* medie su intervalli di 5 minuti (se i dati sono più fitti) per riprodurre il passo dell'articolo del CO2Rx */
  function bin5(t, v) {
    var d = medDt(t);
    if (!(d < 4.5)) return { t: t, v: v };
    var b = binMean(t, v, 1 / BIN), tt = [], vv = [];
    b.v.forEach(function (x, i) { if (fin(x)) { tt.push((b.b0 + i) * BIN + BIN / 2); vv.push(x); } });
    return { t: tt, v: vv };
  }
  /* interpolazione lineare sulla griglia al minuto, solo tra due punti validi distanti al massimo MAXGAP minuti */
  function toGrid(t, v, t0, n) {
    var g = new Array(n), i;
    for (i = 0; i < n; i++) g[i] = NaN;
    var P = []; for (i = 0; i < t.length; i++) if (fin(v[i])) P.push([t[i], v[i]]);
    for (i = 0; i + 1 < P.length; i++) {
      var a = P[i], b = P[i + 1]; if (b[0] - a[0] > MAXGAP) continue;
      for (var m = Math.max(0, Math.ceil(a[0] - t0)); m < n && t0 + m <= b[0]; m++) if (t0 + m >= a[0]) g[m] = a[1] + (b[1] - a[1]) * ((t0 + m - a[0]) / (b[0] - a[0] || 1));
    }
    return g;
  }
  /* serie al minuto per i grafici: media del minuto se i dati sono fitti, altrimenti interpolazione */
  function grid1(s, t0, n) {
    var g = new Array(n), i;
    if (!(medDt(s.t) > 1.5)) { var b = binMean(s.t, s.v, 1); for (i = 0; i < n; i++) { var x = b.v[t0 + i - b.b0]; g[i] = fin(x) ? x : NaN; } return g; }
    var f = bin5(s.t, s.v); return toGrid(f.t, f.v, t0, n);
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

  /* scarto (minuti) da aggiungere agli orari di «mon» perché il suo ICP combaci con quello di «ref»: correlazione sulle medie al minuto,
     da −12 a +12 ore, con almeno 240 minuti sovrapposti. Restituisce {lag, r, n} oppure null */
  var LAGMAX = 720, LAGMINN = 240, LAGR = 0.8;   // correlazione minima perché l'orario si corregga da solo (con ICP veri gli abbinamenti giusti stanno sopra 0,9, quelli casuali sotto 0,75)
  function estimateLag(ref, mon) {
    var a = binMean(ref.t, ref.v, 1), b = binMean(mon.t, mon.v, 1), best = { r: -2, lag: 0, n: 0 }, lag, j;
    for (lag = -LAGMAX; lag <= LAGMAX; lag++) {
      var n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (j = 0; j < b.v.length; j++) {
        var y = b.v[j]; if (!fin(y)) continue;
        var x = a.v[b.b0 + j + lag - a.b0]; if (!fin(x)) continue;
        n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      }
      if (n < LAGMINN) continue;
      var vx = sxx - sx * sx / n, vy = syy - sy * sy / n; if (vx < 1e-9 || vy < 1e-9) continue;
      var r = (sxy - sx * sy / n) / Math.sqrt(vx * vy);
      if (r > best.r) best = { r: r, lag: lag, n: n };
    }
    return best.r > -2 ? best : null;
  }

  /* ---------- PRx: 30 medie consecutive di 10 s di MAP e ICP, correlazione di Pearson, una volta al minuto ---------- */
  function prxCalc(icp, abp, t0, n) {
    var a = binMean(icp.t, icp.v, 6), b = binMean(abp.t, abp.v, 6), out = new Array(n);
    for (var m = 0; m < n; m++) {
      var e = (t0 + m) * 6 + 5, xs = [], ys = [];                // finestra «all'indietro»: l'ultimo intervallo da 10 s è la fine del minuto m
      for (var j = e - PRXW + 1; j <= e; j++) { var x = a.v[j - a.b0], y = b.v[j - b.b0]; if (fin(x) && fin(y)) { xs.push(x); ys.push(y); } }
      out[m] = xs.length >= PRXMIN ? pearson(ys, xs) : NaN;
    }
    return out;
  }
  /* ---------- CPPopt: parabola sui valori medi di PRx per classi di CPP della finestra di 4 ore ---------- */
  function det3(m) { return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); }
  function fitParabola(xs, ys, ws) {                             // minimi quadrati pesati: y = a·z² + b·z + c, con z = x − media pesata di x
    var sw = 0, sx = 0, i; for (i = 0; i < xs.length; i++) { sw += ws[i]; sx += ws[i] * xs[i]; }
    var mx = sx / sw, s = [0, 0, 0, 0, 0], t = [0, 0, 0];
    for (i = 0; i < xs.length; i++) { var z = xs[i] - mx, w = ws[i]; s[0] += w; s[1] += w * z; s[2] += w * z * z; s[3] += w * z * z * z; s[4] += w * z * z * z * z; t[0] += w * ys[i]; t[1] += w * z * ys[i]; t[2] += w * z * z * ys[i]; }
    var A = [[s[4], s[3], s[2]], [s[3], s[2], s[1]], [s[2], s[1], s[0]]], rhs = [t[2], t[1], t[0]], D = det3(A);   // equazioni normali: Σw·z²·y, Σw·z·y, Σw·y
    if (Math.abs(D) < 1e-9) return null;
    function rep(k) { return det3(A.map(function (r, i) { var c = r.slice(); c[k] = rhs[i]; return c; })) / D; }
    return { a: rep(0), b: rep(1), c: rep(2), mx: mx };
  }
  function cppoptAt(cpp, prx, m1) {
    var bins = {}, i, lo = Math.max(0, m1 - CPPW + 1);
    for (i = lo; i <= m1; i++) if (fin(cpp[i]) && fin(prx[i])) { var k = Math.round(cpp[i] / CPPBIN) * CPPBIN; (bins[k] = bins[k] || { s: 0, n: 0 }); bins[k].s += prx[i]; bins[k].n++; }
    var pts = Object.keys(bins).map(Number).sort(function (a, b) { return a - b; }).filter(function (k) { return bins[k].n >= 5; }).map(function (k) { return { x: k, y: bins[k].s / bins[k].n, n: bins[k].n }; });
    var r = { ok: false, pts: pts, why: '' };
    if (pts.length < 4 || pts[pts.length - 1].x - pts[0].x < 15) { r.why = 'variazione di CPP insufficiente nella finestra (servono almeno 4 classi da 5 mmHg e 15 mmHg di escursione)'; return r; }
    var f = fitParabola(pts.map(function (p) { return p.x; }), pts.map(function (p) { return p.y; }), pts.map(function (p) { return p.n; }));
    r.fit = f;
    if (!f || !(f.a > 1e-5)) { r.why = 'la curva non ha forma a U'; return r; }
    var xv = f.mx - f.b / (2 * f.a);
    if (xv < pts[0].x || xv > pts[pts.length - 1].x) { r.why = 'il minimo cade fuori dall\'intervallo di CPP osservato'; return r; }
    function at(x) { var z = x - f.mx; return f.a * z * z + f.b * z + f.c; }
    if (Math.max(at(pts[0].x), at(pts[pts.length - 1].x)) - at(xv) < 0.05) { r.why = 'la curva è troppo piatta (il minimo è meno di 0,05 sotto i bordi)'; return r; }
    r.ok = true; r.v = xv; return r;
  }
  /* ---------- curve per classi di CPP: CPPopt dal LAx su più finestre, CPP al massimo CO2Rx, fasce e limiti ---------- */
  function fisher(r) { r = Math.max(-0.99, Math.min(0.99, r)); return 0.5 * Math.log((1 + r) / (1 - r)); }
  function median5(a) {                                          // CPP: mediana degli ultimi 5 minuti, almeno 3 valori
    return a.map(function (_, i) { var w = finite(a.slice(Math.max(0, i - 4), i + 1)); return w.length >= 3 ? median(w) : NaN; });
  }
  function addBin(B, c, y) { if (!(c >= 37.5 && c < 122.5)) return false; var k = Math.round(c / CPPBIN) * CPPBIN, q = B[k] || (B[k] = { s: 0, n: 0 }); q.s += y; q.n++; return true; }
  function par(f, x) { var z = x - f.mx; return f.a * z * z + f.b * z + f.c; }
  /* parabola sulle medie per classe di CPP (da 40 a 120 mmHg) con i criteri di accettazione; o.up: a U (minimo), altrimenti rovesciata (massimo) */
  function binFit(B, nv, o) {
    var all = Object.keys(B).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return { x: k, y: B[k].s / B[k].n, n: B[k].n }; });
    var pts = all.filter(function (p) { return p.n >= Math.max(3, 0.03 * nv); }), r = { ok: false, pts: pts, why: '' };
    if (pts.length < 4) { r.why = 'variazione di CPP insufficiente (servono almeno 4 classi da 5 mmHg)'; return r; }
    if (pts.reduce(function (s, p) { return s + p.n; }, 0) < 0.5 * nv) { r.why = 'meno di metà dei dati cade in classi di CPP utilizzabili'; return r; }
    var f = fitParabola(pts.map(function (p) { return p.x; }), pts.map(function (p) { return p.y; }), pts.map(function (p) { return p.n; }));
    if (!f || !(o.up ? f.a > 1e-5 : f.a < -1e-5)) { r.why = o.up ? 'la curva non ha forma a U' : 'la curva non ha un massimo: il CO2Rx non è più alto a CPP intermedi che ai due estremi (andamento piatto, sempre in crescita o in calo, oppure a conca)'; return r; }
    var v = f.mx - f.b / (2 * f.a), x0 = pts[0].x, x1 = pts[pts.length - 1].x;
    if (v < x0 || v > x1) { r.why = 'l\'ottimo cade fuori dall\'intervallo di CPP osservato'; return r; }
    var top = par(f, v), far = o.up ? Math.max(par(f, x0), par(f, x1)) : Math.min(par(f, x0), par(f, x1));
    if (Math.abs(far - top) < o.span) { r.why = 'la curva è troppo piatta'; return r; }
    if (o.region && (Math.max(top, far) < o.region[0] || Math.min(top, far) > o.region[1])) { r.why = 'indice sempre molto alto o sempre molto basso'; return r; }
    var N = 0, mu = 0, ssr = 0, sst = 0; all.forEach(function (p) { N += p.n; mu += p.n * p.y; }); mu /= N;
    all.forEach(function (p) { ssr += p.n * Math.pow(p.y - par(f, p.x), 2); sst += p.n * Math.pow(p.y - mu, 2); });
    var r2 = sst > 0 ? 1 - ssr / sst : 0;                        // calcolato su tutte le classi, anche quelle escluse dal fit
    var need = o.r2 || 0.2; if (!(r2 >= need)) { r.why = 'la parabola spiega meno del ' + Math.round(need * 100) + '% della variazione'; return r; }
    r.ok = true; r.v = v; r.f = f; r.x0 = x0; r.x1 = x1; r.r2 = r2; return r;
  }
  /* CPPopt al minuto m: una curva per ogni finestra di correlazione del LAx e per ogni finestra di tempo; media dei minimi con un peso che cresce
     con la bontà della curva a U e con un LAx basso sul fondo (i due criteri di Depreitere 2014, che non ne scrive la formula: qui R² × (1 − LAx al fondo) / 2) */
  function cppoptMW(cppm, zs, m) {
    var acc = [], tot = 0, by = {};                              // by: per ogni finestra di tempo, curve valutate (tot) e accettate (n)
    zs.forEach(function (z, ti) {
      var B = {}, nv = 0, j = m;
      CPPH.forEach(function (h) {
        for (var from = Math.max(0, m - h * 60 + 1); j >= from; j--) if (fin(cppm[j]) && fin(z[j]) && addBin(B, cppm[j], z[j])) nv++;
        if (nv < h * 30) return;                                 // almeno metà della finestra con dati validi
        tot++; var bh = by[h] || (by[h] = { tot: 0, n: 0 }); bh.tot++;
        var r = binFit(B, nv, MWFIT); if (r.ok) { bh.n++; r.h = h; r.lax = LAXT[ti]; r.w = r.r2 * (1 - Math.tanh(par(r.f, r.v))) / 2; acc.push(r); }
      });
    });
    var need = Math.max(MWMIN, Math.ceil(tot / 3));
    if (acc.length < need) return { ok: false, m: m, n: acc.length, tot: tot, by: by, why: tot ? 'solo ' + acc.length + ' curve su ' + tot + ' superano i criteri (ne servono ' + need + ')' : 'dati insufficienti' };
    var sw = 0, sv = 0; acc.forEach(function (q) { sw += q.w; sv += q.w * q.v; });
    return { ok: true, m: m, v: sv / sw, n: acc.length, tot: tot, fits: acc, sw: sw, by: by };
  }
  function mwSeries(cppm, zs, n) {
    var out = new Array(n), m, k, last = null; for (m = 0; m < n; m++) out[m] = NaN;
    for (m = 29; m < n; m += CPPSTEP) { var r = cppoptMW(cppm, zs, m); if (r.ok) { last = r; for (k = m; k < Math.min(n, m + CPPSTEP); k++) out[k] = r.v; } }
    var now = cppoptMW(cppm, zs, n - 1);
    return { series: out, curve: now.ok || !last ? now : last };   // se ora non è determinabile, l'ultima curva valida (con il suo orario)
  }
  /* CPPopt dal PRx su più finestre (algoritmo di Cambridge: Liu 2017, versione rivista di Beqiri 2023): peso = R² delle sole curve a U */
  function cppoptPRxMW(cppm, z, m) {
    var B = {}, nv = 0, j = m, acc = [], tot = 0, have = 0, i;
    for (i = Math.max(0, m - PRXWIN[PRXWIN.length - 1] + 1); i <= m; i++) if (fin(cppm[i]) && fin(z[i])) have++;
    if (have < MWDATA) return { ok: false, m: m, n: 0, tot: 0, why: 'servono almeno ' + (MWDATA / 60) + ' ore di dati validi nelle ultime 8' };
    PRXWIN.forEach(function (len) {
      for (var from = Math.max(0, m - len + 1); j >= from; j--) if (fin(cppm[j]) && fin(z[j]) && addBin(B, cppm[j], z[j])) nv++;
      if (nv < len / 2) return;
      tot++; var r = binFit(B, nv, MWFIT); if (r.ok) { r.len = len; r.w = r.r2; acc.push(r); }
    });
    var need = Math.max(MWMIN, Math.ceil(tot / 3));              // come per il LAx: scelta di progetto, senza la quale il metodo dà valori anche su puro rumore
    if (acc.length < need) return { ok: false, m: m, n: acc.length, tot: tot, why: tot ? 'solo ' + acc.length + ' curve su ' + tot + ' superano i criteri (ne servono ' + need + ')' : 'dati insufficienti' };
    var sw = 0, sv = 0; acc.forEach(function (q) { sw += q.w; sv += q.w * q.v; });
    return { ok: true, m: m, v: sv / sw, n: acc.length, tot: tot, fits: acc, sw: sw };
  }
  /* un valore al minuto, poi media esponenziale delle ultime 2 ore (peso (1 − 0,1)^k); si regge su buchi solo se almeno metà delle 2 ore è valida */
  function prxSeries(cppm, z, n) {
    var raw = new Array(n), out = new Array(n), last = null, m, k;
    for (m = 0; m < n; m++) { raw[m] = NaN; if (m >= MWDATA - 1) { var r = cppoptPRxMW(cppm, z, m); if (r.ok) { raw[m] = r.v; last = r; } } }
    for (m = 0; m < n; m++) {
      var s = 0, w = 0, c = 0;
      for (k = 0; k < EWAW && k <= m; k++) if (fin(raw[m - k])) { var p = Math.pow(1 - EWAA, k); s += p * raw[m - k]; w += p; c++; }
      out[m] = w > 0 && (fin(raw[m]) || c >= EWAW / 2) ? s / w : NaN;
    }
    if (last) last.v = out[last.m];                              // il valore mostrato è quello lisciato, riferito all'ultima curva calcolabile
    return { series: out, curve: last || cppoptPRxMW(cppm, z, n - 1) };
  }
  /* curva media pesata delle parabole accettate, dove le copre almeno metà del peso */
  function composite(c) {
    var lo = Infinity, hi = -Infinity, out = [], x;
    c.fits.forEach(function (q) { lo = Math.min(lo, q.x0); hi = Math.max(hi, q.x1); });
    for (x = lo; x <= hi; x++) {
      var s = 0, w = 0; c.fits.forEach(function (q) { if (x >= q.x0 && x <= q.x1) { s += q.w * Math.tanh(par(q.f, x)); w += q.w; } });
      if (w >= 0.5 * c.sw) out.push({ x: x, y: s / w });
    }
    return out;
  }
  function sample(f, x0, x1, g) { var out = []; for (var x = x0; x <= x1; x++) out.push({ x: x, y: g(par(f, x)) }); return out; }
  /* limiti di reattività (metodo di Donnelly 2017): CPP a cui la curva, partendo dall'ottimo, passa la soglia; mai oltre il CPP osservato */
  function limitsOf(comp, v, good) {
    if (!comp.length) return null;
    var i = 0, k; for (k = 1; k < comp.length; k++) if (Math.abs(comp[k].x - v) < Math.abs(comp[i].x - v)) i = k;
    if (!good(comp[i].y)) return null;
    var a = i, b = i; while (a > 0 && good(comp[a - 1].y)) a--; while (b < comp.length - 1 && good(comp[b + 1].y)) b++;
    return { lo: comp[a].x, hi: comp[b].x, loOpen: a === 0, hiOpen: b === comp.length - 1 };
  }
  /* ottimo poco definito: da un lato la curva si scosta meno di 0,05 dal suo valore ottimale */
  function flatSide(comp, v) {
    if (!comp.length) return false; var t = comp.reduce(function (b, q) { return Math.abs(q.x - v) < Math.abs(b.x - v) ? q : b; }, comp[0]).y;
    return Math.min(Math.abs(comp[0].y - t), Math.abs(comp[comp.length - 1].y - t)) < 0.05;
  }
  function goodIx(y) { return y <= LIMIX; }
  function goodCx(y) { return y >= TH; }
  /* curva dell'indice pressorio a più finestre (LAx o PRx): media pesata delle parabole accettate */
  function idxCurve(res, c) {
    c = c || res.curve; if (!res.hasPrx || !c) return null;
    if (!c.ok) return { ok: false, why: c.why, pts: [], raw: c };
    var comp = composite(c);
    return { ok: true, v: c.v, comp: comp, pts: [], mw: c, raw: c, lim: limitsOf(comp, c.v, goodIx), flat: flatSide(comp, c.v) };
  }
  /* con il PRx, in più, la sola finestra delle ultime 4 ore (Aries 2012) */
  function win4Curve(res, c) {
    c = c || res.curve4; if (!c) return null;
    if (!c.ok) return { ok: false, why: c.why, pts: c.pts || [] };
    var comp = sample(c.fit, c.pts[0].x, c.pts[c.pts.length - 1].x, function (y) { return y; });
    return { ok: true, v: c.v, comp: comp, pts: c.pts, lim: limitsOf(comp, c.v, goodIx), flat: flatSide(comp, c.v) };
  }
  /* curva CO2Rx–CPP sulle ultime «hours» ore (0 = tutta la registrazione): CPP al massimo CO2Rx */
  function co2Curve(res, hours) { return co2Range(res, hours ? Math.max(0, res.n - hours * 60) : 0, res.n, hours); }
  function co2Range(res, i0, i1, hours) {
    if (!res.hasRx || !res.hasAbp) return null;
    var B = {}, nv = 0, m;
    for (m = i0; m < i1; m++) if (fin(res.cppm[m]) && fin(res.rx[m]) && addBin(B, res.cppm[m], fisher(res.rx[m]))) nv++;
    if (nv < CXMIN) return { ok: false, nv: nv, hours: hours, pts: [], why: 'servono almeno ' + (CXMIN / 60) + ' ore di CO2Rx e CPP validi (qui ' + nf(nv / 60, 1) + ')' };
    var r = binFit(B, nv, CXFIT);
    r.nv = nv; r.hours = hours;
    if (r.ok) { r.comp = sample(r.f, r.x0, r.x1, Math.tanh); r.lim = limitsOf(r.comp, r.v, goodCx); r.flat = flatSide(r.comp, r.v); }
    r.pts = r.pts.map(function (p) { return { x: p.x, y: Math.tanh(p.y), n: p.n }; });
    return r;
  }
  /* i due strumenti al minuto m, calcolati con i soli dati precedenti: quello che si sarebbe visto al letto in quel momento */
  function optAt(res, m, cwin) {
    var o = { m: m, ixc: null, ix4: null, co2c: null, last: null }, c, k;
    if (res.hasPrx) {
      if (res.ix === 'lax') {
        var me = m < CPPSTEP * 6 - 1 ? -1 : CPPSTEP * 6 - 1 + Math.floor((m - CPPSTEP * 6 + 1) / CPPSTEP) * CPPSTEP;   // stessi istanti di ricalcolo della linea del CPPopt
        c = me < 0 ? { ok: false, why: 'servono almeno 30 minuti di dati prima di quel momento' } : cppoptMW(res.cppm, res.zs, me);
      } else {
        c = null;
        if (fin(res.cppopt[m])) for (k = m; k >= 0 && k > m - EWAW; k--) { c = cppoptPRxMW(res.cppm, res.zp, k); if (c.ok) break; }
        if (c && c.ok) c.v = res.cppopt[m]; else c = cppoptPRxMW(res.cppm, res.zp, m);   // valore lisciato come nella linea, curve dell'ultimo istante calcolabile
        o.ix4 = win4Curve(res, cppoptAt(res.cpp, res.prx, m));
      }
      o.ixc = idxCurve(res, c);
      if (!o.ixc.ok) for (k = m; k >= 0; k--) if (fin(res.cppopt[k])) { o.last = { i: k, v: res.cppopt[k] }; break; }
    }
    o.co2c = co2Range(res, cwin ? Math.max(0, m + 1 - cwin * 60) : 0, m + 1, cwin);
    o.agree = agree(o.ixc, o.co2c);
    return o;
  }
  /* confronto dei due strumenti: concordanti se le fasce ottimo ± 5 si toccano */
  function agree(a, b) {
    if (!(a && a.ok && b && b.ok)) return null;
    var va = Math.round(a.v), vb = Math.round(b.v), d = Math.abs(va - vb), o = { d: d, ok: d <= 2 * BAND, band: null, lim: null };
    if (o.ok) o.band = { lo: Math.max(va, vb) - BAND, hi: Math.min(va, vb) + BAND };
    if (a.lim && b.lim) {
      var lo = Math.max(a.lim.lo, b.lim.lo), hi = Math.min(a.lim.hi, b.lim.hi);
      if (lo <= hi) o.lim = { lo: lo, hi: hi, loOpen: a.lim.loOpen && b.lim.loOpen, hiOpen: a.lim.hiOpen && b.lim.hiOpen };
    }
    return o;
  }

  /* ---------- dose di ICP per blocchi di 6 ore allineati all'orologio (startMin = minuto del giorno dell'inizio) ---------- */
  function doseBlocks(icp, startMin, thr, size) {
    var out = [], n = icp.length, i = 0; size = size || 360;     // 6 ore; più corti quando il grafico è ingrandito
    while (i < n) {
      var abs = startMin + i, b = Math.floor(abs / size), j = Math.min(n, i + ((b + 1) * size - abs)), nv = 0, na = 0, dose = 0;
      for (var k = i; k < j; k++) if (fin(icp[k])) { nv++; if (icp[k] > thr) { na++; dose += (icp[k] - thr) / 60; } }
      out.push({ i0: i, i1: j, span: j - i, nv: nv, na: na, dose: dose, pct: nv ? 100 * na / nv : NaN, full: (j - i) === size && nv >= 0.8 * size });
      i = j;
    }
    return out;
  }

  /* ---------- analisi completa ---------- */
  /* sig: { icp: {t:[min], v:[]}, abp?: {...}, co2?: {...} }; restituisce le serie al minuto e gli indici */
  function analyze(sig, opt) {
    if (!sig.icp) return { err: 'Serve una colonna ICP.' };
    var on = !(opt && opt.filter === false), fl = {}, icp;
    if (opt && opt.icpMon) { var fi = filtSig(sig.icp, 'icp', on); fl.icp = fi.stat; icp = fi.s; }   // ICP del monitor delle centraline (un valore al minuto, artefatti): stesso filtro degli altri segnali
    else icp = clean(sig.icp, -10, 120);
    function sg(k) { if (!sig[k]) return null; var r = filtSig(sig[k], k, on); fl[k] = r.stat; return r.s; }   // pressione, EtCO2 e temperatura: intervallo e salti improvvisi
    var abp = sg('abp'), co2 = sg('co2'), tmp = sg('temp');
    var ex = extent([icp.t].concat(abp ? [abp.t] : []).concat(co2 ? [co2.t] : []));   // la temperatura non allunga l'intervallo
    if (!isFinite(ex[0])) return null;
    var t0 = Math.ceil(ex[0]), n = Math.floor(ex[1]) - t0 + 1;
    if (n < 30) return { err: 'Registrazione troppo breve: servono almeno 30 minuti di dati.' };
    var res = { t0: t0, n: n, hasAbp: !!abp, hasCo2: !!co2, hasPrx: false, hasRx: false, hasTemp: false, notes: [], filt: fl, filterOn: on, icpMon: !!(opt && opt.icpMon) };
    if (tmp) { var tp = { t: [], v: [] }; tmp.t.forEach(function (x, i) { if (fin(tmp.v[i]) && x - t0 >= -30 && x - t0 <= n + 30) { tp.t.push(x - t0); tp.v.push(tmp.v[i]); } }); if (tp.t.length) { res.hasTemp = true; res.tempPts = tp; } }
    res.icp = grid1(icp, t0, n);
    res.raw = {};                                                // campioni originali, se più fitti di 30 secondi: si mostrano ingrandendo il grafico
    function rel(s) { return { t: s.t.map(function (x) { return x - t0; }), v: s.v }; }
    if (medDt(icp.t) < 0.5) res.raw.icp = rel(icp);
    if (abp) {
      res.map = grid1(abp, t0, n);
      res.cpp = res.map.map(function (x, i) { return fin(x) && fin(res.icp[i]) ? x - res.icp[i] : NaN; });
      res.cppm = median5(res.cpp);
      if (medDt(abp.t) < 0.5) res.raw.map = rel(abp);
      var sI = medDt(icp.t) * 60, sA = medDt(abp.t) * 60;
      if (sI <= 15 && sA <= 15) {                                  // medie a 10 secondi o più fitte: PRx
        res.hasPrx = true; res.ix = 'prx'; res.prx = prxCalc(icp, abp, t0, n); res.prxS = movmean(res.prx, 10);
        res.zp = res.prx.map(function (x) { return fin(x) ? fisher(x) : NaN; });
        var pmw = prxSeries(res.cppm, res.zp, n); res.cppopt = pmw.series; res.curve = pmw.curve;
        res.curve4 = cppoptAt(res.cpp, res.prx, n - 1);
        if (n < CPPW) res.notes.push('CPPopt non calcolato: servono almeno 4 ore di registrazione.');
      } else if (sI <= LAXMAXDT && sA <= LAXMAXDT) {               // un valore al minuto: LAx al posto del PRx
        res.hasPrx = true; res.ix = 'lax'; res.prx = movcorr(res.map, res.icp, LAXW, LAXMIN); res.prxS = res.prx;
        var zs = LAXT.map(function (w) { return (w === LAXW ? res.prx : movcorr(res.map, res.icp, w, Math.ceil(w * 0.8))).map(function (x) { return fin(x) ? fisher(x) : NaN; }); });
        res.zs = zs; var mw = mwSeries(res.cppm, zs, n); res.cppopt = mw.series; res.curve = mw.curve;
        res.notes.push('Con ICP o pressione arteriosa a un valore al minuto il PRx non si calcola: al suo posto il LAx, correlazione tra medie di 1 minuto su 20 minuti. Il CPPopt è la media di curve su più finestre. Ha limiti precisi, elencati sotto.');
      } else res.notes.push('PRx e LAx non calcolati: servono medie a 10 secondi o più fitte (PRx) oppure un valore al minuto (LAx); nel file ICP un campione ogni ' + nf(sI, 0) + ' s, nella pressione arteriosa ogni ' + nf(sA, 0) + ' s. Restano CPP, dose di ICP' + (co2 ? ', CO2Rx' : '') + (tmp ? ' e temperatura' : '') + '.');
    }
    if (co2) {
      if (n < WIN + 5) res.notes.push('CO2Rx non calcolato: servono almeno ' + (WIN + 5) + ' minuti di dati.');
      else {
        var I = bin5(icp.t, icp.v), C = bin5(co2.t, co2.v), gi = toGrid(I.t, I.v, t0, n), gc = toGrid(C.t, C.v, t0, n);
        res.icpC = gi; res.co2 = gc; res.hasRx = true; res.rx = movcorr(movmean(gi, SMOOTH), movmean(gc, SMOOTH), WIN, MINVALID);
      }
    }
    if (!res.hasPrx && !res.hasRx && !res.hasAbp && !co2) res.notes.push('Solo ICP: si calcolano la dose e il tempo sopra soglia. Per PRx o LAx servono anche la pressione arteriosa, per CO2Rx l\'EtCO2.');
    return res;
  }

  var ROIS = [
    { id: 'fav', t: 'ICP ≤ 20 e EtCO2 30–40', ok: function (i, c) { return i <= 20 && c >= 30 && c <= 40; }, ref: 'mediana 0,27 (IQR 0,20–0,37)', read: 'Favorevole' },
    { id: 'a', t: 'ICP > 20 e EtCO2 30–40', ok: function (i, c) { return i > 20 && c >= 30 && c <= 40; }, ref: 'mediana 0,15 (IQR 0,11–0,23)', read: 'Prevalentemente sfavorevole' },
    { id: 'b', t: 'ICP > 20 e EtCO2 20–30', ok: function (i, c) { return i > 20 && c >= 20 && c < 30; }, ref: 'mediana 0,09 (IQR −0,02–0,15)', read: 'Sfavorevole' },
    { id: 'c', t: 'ICP ≤ 20 e EtCO2 > 45', ok: function (i, c) { return i <= 20 && c > 45; }, ref: 'valori verso 0', read: 'Potenzialmente favorevole, con possibile sovradistensione' },
    { id: 'd', t: 'ICP > 30 e EtCO2 > 45', ok: function (i, c) { return i > 30 && c > 45; }, ref: 'valori verso 0', read: 'Potenzialmente sfavorevole, quadro incerto' }
  ];
  /* soglie di PRx, ICP, CPP e CPPopt dalla letteratura (studi osservazionali sul trauma cranico), con i minuti della registrazione in ciascuna zona */
  var PRXROWS = [
    { t: 'PRx > 0,05', f: function (p) { return p > 0.05; }, ref: 'soglia per l\'esito sfavorevole a 6 mesi (coorti miste)', src: ['sorr2012'] },
    { t: 'PRx > 0,25', f: function (p) { return p > 0.25; }, ref: 'soglia per la mortalità (coorti miste)', src: ['sorr2012'] },
    { t: 'PRx > 0,30', f: function (p) { return p > 0.3; }, ref: 'autoregolazione alterata: con questa soglia l\'ICP elevata era peggio tollerata', src: ['akerlund2020'] },
    { t: 'PRx > 0,35', f: function (p) { return p > 0.35; }, ref: 'soglia per la sopravvivenza (0,35) nei non craniectomizzati e nella coorte multicentrica canadese; 0,325 per l\'esito favorevole', src: ['zeiler2018', 'stein2024'] },
    { t: 'ICP > 20 e PRx > 0', f2: function (p, i) { return i > 20 && p > 0; }, ref: 'zona associata a esito sfavorevole nelle mappe di calore', src: ['svedung2024'] },
    { t: 'CPP < 70 e PRx > 0,2', f3: function (p, i, c) { return c < 70 && p > 0.2; }, ref: 'zona associata a esito sfavorevole (con PRx 0,2–0,4)', src: ['svedung2024'] },
    { t: 'CPP < CPPopt − 5', fd: function (d) { return d < -5; }, ref: 'per episodi di 30 minuti associato a esito sfavorevole; sotto il CPPopt gli esiti peggiorano, sopra in genere no', src: ['svedung2024', 'bogli2025', 'aries2012'] }
  ];

  function summarize(res, opt) {
    var s = { n: res.n, thr: opt.thr, icpMean: mean(res.icp) }, i;
    s.blocks = doseBlocks(res.icp, opt.startMin, opt.thr);
    var nv = 0, na = 0, dose = 0; s.blocks.forEach(function (b) { nv += b.nv; na += b.na; dose += b.dose; });
    s.dose = dose; s.pctI = nv ? 100 * na / nv : NaN;
    if (res.hasAbp) s.cppMean = mean(res.cpp);
    if (res.hasTemp) {                                   // temperatura: media per ora dell'orologio (tendenza a media densità)
      var by = {}, tp = res.tempPts; tp.t.forEach(function (x, k) { var hh = Math.floor((opt.startMin + x) / 60); (by[hh] = by[hh] || []).push(tp.v[k]); });
      s.tempH = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (hh) { return { h: hh, x0: Math.max(0, hh * 60 - opt.startMin), x1: Math.min(res.n - 1, (hh + 1) * 60 - opt.startMin), v: mean(by[hh]), n: by[hh].length }; });
      s.tempMean = mean(s.tempH.map(function (q) { return q.v; })); s.tempMax = Math.max.apply(null, s.tempH.map(function (q) { return q.v; })); s.nT38 = s.tempH.filter(function (q) { return q.v > 38; }).length;
    }
    if (res.hasPrx) {
      var v = finite(res.prx);
      s.px = { nvalid: v.length, pctValid: 100 * v.length / res.n };
      if (v.length) { s.px.med = median(v); s.px.q1 = quant(v, 0.25); s.px.q3 = quant(v, 0.75); }
      s.px.rows = PRXROWS.map(function (r) {
        var cnt = 0, den = 0;
        for (i = 0; i < res.n; i++) {
          var p = res.prx[i], ic = res.icp[i], cp = res.cpp[i], co = res.cppopt[i];
          if (r.fd) { if (fin(co) && fin(cp)) { den++; if (r.fd(cp - co)) cnt++; } continue; }
          if (!fin(p)) continue;
          if (r.f) { den++; if (r.f(p)) cnt++; } else if (r.f2) { if (fin(ic)) { den++; if (r.f2(p, ic)) cnt++; } } else if (r.f3) { if (fin(cp)) { den++; if (r.f3(p, ic, cp)) cnt++; } }
        }
        return { r: r, n: cnt, den: den, pct: den ? 100 * cnt / den : NaN };
      });
      s.px.p25 = s.px.rows[1].pct;
      var ok = finite(res.cppopt); s.cppoptPct = 100 * ok.length / res.n; s.cppoptLast = ok.length ? ok[ok.length - 1] : NaN;
    }
    s.ixc = idxCurve(res); s.ix4 = res.ix === 'prx' ? win4Curve(res) : null; s.co2c = co2Curve(res, opt.cwin === undefined ? 24 : opt.cwin); s.agree = agree(s.ixc, s.co2c);
    if (res.hasRx) {
      var w = finite(res.rx);
      s.cx = { nvalid: w.length, pctValid: 100 * w.length / res.n };
      if (w.length) {
        s.cx.med = median(w); s.cx.q1 = quant(w, 0.25); s.cx.q3 = quant(w, 0.75);
        s.cx.p25 = 100 * w.filter(function (x) { return x >= TH; }).length / w.length; s.cx.p28 = 100 * w.filter(function (x) { return x >= TH2; }).length / w.length;
        s.cx.meanCo2 = mean(res.co2);
        s.cx.rois = ROIS.map(function (r) {
          var vals = []; res.rx.forEach(function (x, k) { if (fin(x) && fin(res.icpC[k]) && fin(res.co2[k]) && r.ok(res.icpC[k], res.co2[k])) vals.push(x); });
          return { r: r, n: vals.length, med: median(vals), q1: quant(vals, 0.25), q3: quant(vals, 0.75) };
        });
      }
    }
    return s;
  }
  function verdictCx(med) {
    if (!fin(med)) return { cls: 'stale', t: 'CO2Rx non valutabile: dati insufficienti o EtCO2 quasi costante nelle finestre.' };
    if (med >= TH2) return { cls: 'ok', t: 'CO2Rx sopra la soglia di 0,28 (Gritti 2025): reattività alla CO2 conservata nel periodo.' };
    if (med >= TH) return { cls: 'ok', t: 'CO2Rx vicino alla soglia di reattività conservata (≈ 0,25–0,28).' };
    if (med > 0) return { cls: 'warn', t: 'CO2Rx sotto la soglia di ≈ 0,25: reattività alla CO2 ridotta.' };
    return { cls: 'crit', t: 'CO2Rx zero o negativo: reattività alterata o indice non interpretabile. Controlla artefatti e quanta variabilità di EtCO2 c\'è nelle finestre.' };
  }
  function verdictPx(med) {
    if (!fin(med)) return { cls: 'stale', t: 'PRx non valutabile: dati insufficienti.' };
    if (med > 0.25) return { cls: 'crit', t: 'PRx mediano sopra 0,25: autoregolazione alterata (soglia associata alla mortalità nelle coorti di trauma cranico).' };
    if (med > 0.05) return { cls: 'warn', t: 'PRx mediano tra 0,05 e 0,25: zona intermedia, autoregolazione possibilmente imperfetta (0,05 è la soglia associata all\'esito sfavorevole).' };
    return { cls: 'ok', t: 'PRx mediano fino a 0,05: valori associati a esito favorevole nelle coorti di trauma cranico.' };
  }

  /* il LAx non ha soglie validate: le zone del PRx sono solo un riferimento, e il giudizio resta neutro */
  function verdictLx(med) {
    if (!fin(med)) return { cls: 'stale', t: 'LAx non valutabile: dati insufficienti.' };
    var z = med > 0.25 ? 'LAx mediano sopra 0,25' : med > 0.05 ? 'LAx mediano tra 0,05 e 0,25' : 'LAx mediano fino a 0,05';
    return { cls: med > 0.25 ? 'warn' : 'stale', t: z + ': lettura solo indicativa. Per il LAx non ci sono soglie validate (0,05–0,35 sono soglie del PRx) e discrimina l\'esito meno del PRx (Riemann 2020).' };
  }
  function ixn() { return st.res && st.res.ix === 'lax' ? 'LAx' : 'PRx'; }
  function laxLimits() {
    return '<div class="cx-lim"><h4>Limiti del LAx ' + BT.evBtn('lax') + '</h4><ul>' +
      '<li>Per il LAx non esistono soglie validate: le zone 0,05–0,35 sono state ricavate per il PRx e qui servono solo da confronto.</li>' +
      '<li>Discrimina l\'esito meno del PRx e il CPPopt che ne deriva è meno preciso (CENTER-TBI).</li>' +
      '<li>La finestra non è standardizzata: da 3 a 120 minuti in Depreitere 2014, 20 minuti in Riemann 2020. Il LAx mostrato è quello a 20 minuti; il CPPopt media le curve di LAx da 3 a 120 minuti su finestre da 1 a 24 ore, come in Depreitere 2014.</li>' +
      '<li>Depreitere 2014 dà più peso alle curve con una U migliore e un LAx più basso sul fondo, ma non scrive la formula: quella dell\'app è una sua versione semplice. I criteri per accettare una curva sono quelli pubblicati per il PRx (Beqiri 2023).</li>' +
      '<li>Non è noto se il valore al minuto del monitor sia una media o un campione istantaneo.</li>' +
      '<li>Studi sul trauma cranico: indice esplorativo, non un obiettivo di terapia validato.</li></ul>' +
      '<p class="lr">' + ['depreitere2014', 'depreitere2016', 'riemann2020', 'beqiri2023'].map(function (id) { return BT.ui.refA(id); }).join('') + '</p></div>';
  }

  /* serie simulata per la dimostrazione: 12 ore a 10 secondi. CPPopt ≈ 80 mmHg; EtCO2 con ICP reattiva solo nelle prime 4 ore;
     ICP con un'onda lenta che supera 22 mmHg a tratti */
  function demo(seed) {
    var t = [], icp = [], abp = [], co2 = [], r = seed || 1, x = 35, target = 35, nm = 0, ni = 0;
    function rnd() { r = (r * 16807) % 2147483647; return r / 2147483647; }
    for (var m = 0; m < 12 * 360; m++) {
      var min = m / 6; if (m % 240 === 0) target = 29 + rnd() * 12;
      x += (target - x) * 0.01 + (rnd() - 0.5) * 0.15;
      var slow = 92 + 16 * Math.sin(min / 90); nm = 0.9 * nm + (rnd() - 0.5) * 3;
      var mp = slow + nm + 5 * Math.sin(min * 2 * Math.PI / 3.1) + 3 * Math.sin(min * 2 * Math.PI / 1.3);
      var cppS = slow - 14, k = Math.max(0, 0.45 * Math.pow((cppS - 80) / 18, 2) - 0.02);   // accoppiamento passivo minimo a CPP 80
      ni = 0.5 * ni + (rnd() - 0.5) * 4;
      var ic = 11 + 13 * Math.pow(Math.sin(min / 110 + 0.5), 2) + (min < 240 ? 0.9 : 0) * (x - 35) + k * (mp - slow) + ni;
      t.push(min); co2.push(x); abp.push(mp); icp.push(ic);
    }
    var tt = [], tv = []; for (var q = 0; q < 12 * 6; q++) { var mn = q * 10; tt.push(mn); tv.push(36.9 + 0.3 * Math.sin(mn / 200) + (mn > 420 && mn < 560 ? 1.5 * Math.sin(Math.PI * (mn - 420) / 140) : 0)); }
    return { icp: { t: t, v: icp }, abp: { t: t, v: abp }, co2: { t: t, v: co2 }, temp: { t: tt, v: tv } };
  }

  /* ---------- scheda nel Cruscotto ---------- */
  var st = { files: [], res: null, sum: null, start: null, thr: 22, cwin: 24, view: null, at: null, msg: '', err: '', filter: true };
  var own = S.perCase(st);   // file e risultati restano legati al paziente con cui sono stati caricati
  function lastDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }
  function startMin() { var h = st.start ? st.start.hm : '00:00'; return (+h.slice(0, 2)) * 60 + (+h.slice(3)); }
  function opts() { return { thr: st.thr, startMin: startMin(), cwin: st.cwin }; }

  function selOpts(head, sel, withNone) {
    return (withNone ? '<option value="-1">non presente</option>' : '') + head.map(function (h, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(h || ('colonna ' + (i + 1))) + '</option>'; }).join('');
  }
  function m3Opts(series, sel) {
    return '<option value="-1">non usare</option>' + series.map(function (q, i) {
      return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(q.par + (q.sub ? ' · ' + q.sub : '') + ' (' + q.n + ' valori, ' + nf(q.min, 0) + '…' + nf(q.max, 0) + ')') + '</option>';
    }).join('');
  }
  function m3Block(f, i) {
    var Q = f.m.series;
    function sel(k, label) { return '<label class="f-lab"><span class="f-name">' + label + '</span><select data-k="' + k + '">' + m3Opts(Q, f.sel[k]) + '</select></label>'; }
    return '<div class="cx-file" data-f="' + i + '"><div class="cx-fh"><b>' + esc(f.name) + '</b><span class="small">centraline · ' + Q.length + ' parametri · ' + f.m.rows + ' valori, circa uno al minuto</span><button class="lnk del" data-rm="' + i + '">Rimuovi</button></div>' +
      '<p class="small" style="max-width:74ch">L\'app ha scelto da sola i parametri utili tra quelli del file; puoi cambiarli. Pressione arteriosa: la media <b>invasiva</b>; se è su più canali (PA e PA2) l\'app li unisce in una sola serie. Temperatura: quella <b>centrale</b> (vescicale), non la cutanea.</p>' +
      '<div class="f-grid">' + sel('abp', 'Pressione arteriosa media (MAP)') + sel('co2', 'EtCO2') + sel('temp', 'Temperatura (media oraria)') + sel('pic', 'ICP del monitor (nei grafici solo senza il file del Codman; altrimenti allinea l\'orario)') +
      '<label class="f-lab"><span class="f-name">Scarto orario in minuti (vuoto = automatico)</span><input type="number" step="1" data-k="off" placeholder="automatico" value="' + (f.off === null || f.off === undefined ? '' : f.off) + '"></label></div></div>';
  }
  function filtMsg(r) {
    var ks = ['icp', 'abp', 'co2', 'temp'].filter(function (k) { return r.filt && r.filt[k]; });
    if (!ks.length) return '';
    if (!r.filterOn) return '<p class="small">Filtro dei valori non plausibili disattivato: restano solo limiti molto larghi.</p>';
    return '<p class="small">Valori scartati perché non plausibili: ' + ks.map(function (k) {
      var q = r.filt[k], d = q.range + q.jump;
      return FILT[k].name + ' ' + d + ' su ' + q.n + (d ? ' (' + q.range + ' fuori intervallo, ' + q.jump + ' salti improvvisi)' : '');
    }).join('; ') + '.</p>';
  }
  function lagMsg(e) {
    var a = Math.abs(e.lag), c = 'correlazione dell\'ICP ' + nf(e.r, 2) + ' su ' + e.n + ' minuti';
    if (a <= 1) return 'Orario delle centraline controllato con l\'ICP del Codman: gli orologi coincidono (' + c + ').';
    return 'Orario delle centraline allineato all\'ICP del Codman: i due orologi differiscono di ' + a + ' minuti (' + (e.lag > 0 ? 'Codman avanti' : 'Codman indietro') + '; ' + c + '). Se non è corretto, indica lo scarto a mano.';
  }
  function spanTxt(h) { h = Math.abs(h); return h >= 48 ? Math.round(h / 24) + ' giorni' : Math.max(1, Math.round(h)) + ' ore'; }
  /* perché l'orario delle centraline non è stato corretto da solo (serve una correlazione ≥ LAGR) */
  function lagFail(e, cod, mon) {
    var tail = ' Se sai di quanti minuti differiscono gli orologi, indicalo nel campo «Scarto orario» del file delle centraline.';
    if (!e) {
      var a0 = cod.t[0], a1 = cod.t[cod.t.length - 1], b0 = mon.t[0], b1 = mon.t[mon.t.length - 1];
      if (b1 < a0 - LAGMAX || b0 > a1 + LAGMAX) return 'Orario delle centraline non allineato: i due file non coprono lo stesso periodo (' + spanTxt(Math.max(b0 - a1, a0 - b1) / 60) + ' di distanza). Controlla che siano dello stesso paziente.';
      return 'Orario delle centraline non allineato: meno di 4 ore di ICP in comune con il Codman, oppure ICP troppo uniforme per il confronto.' + tail;
    }
    return 'Orario delle centraline non allineato: il miglior abbinamento tra gli ICP (scarto di ' + (e.lag >= 0 ? '+' : '−') + Math.abs(e.lag) + ' minuti, correlazione ' + nf(e.r, 2) + ') non è abbastanza sicuro: l\'orario si corregge da solo da ' + nf(LAGR, 1) + ' in su.' + tail;
  }
  function fileBlock(f, i) {
    if (f.m3) return m3Block(f, i);
    var m = f.map;
    return '<div class="cx-file" data-f="' + i + '"><div class="cx-fh"><b>' + esc(f.name) + '</b><span class="small">' + f.parsed.rows.length + ' righe · separatore «' + (f.parsed.delim === '\t' ? 'tab' : f.parsed.delim) + '»</span><button class="lnk del" data-rm="' + i + '">Rimuovi</button></div>' +
      '<div class="f-grid">' +
      '<label class="f-lab"><span class="f-name">Data (facoltativa)</span><select data-k="date">' + selOpts(f.parsed.head, m.date, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">Ora o data-ora</span><select data-k="time">' + selOpts(f.parsed.head, m.time, false) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">ICP</span><select data-k="icp">' + selOpts(f.parsed.head, m.icp, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">Pressione arteriosa media (MAP)</span><select data-k="abp">' + selOpts(f.parsed.head, m.abp, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">EtCO2 (facoltativa)</span><select data-k="co2">' + selOpts(f.parsed.head, m.co2, true) + '</select></label>' +
      '<label class="f-lab"><span class="f-name">Temperatura (facoltativa, media oraria)</span><select data-k="temp">' + selOpts(f.parsed.head, m.temp, true) + '</select></label></div></div>';
  }
  function legend() {
    function k(c, t, dash) { return '<span><i style="' + (dash ? 'background:none;border-top:2px dashed ' + c : 'background:' + c) + '"></i>' + t + '</span>'; }
    var r = st.res, h = k('var(--s-icp)', 'ICP');
    if (r.hasAbp) h += k('var(--s-map)', 'MAP') + k('var(--s-cpp)', 'CPP') + (r.hasPrx ? k('var(--s-cpp)', 'CPPopt', true) : '');
    if (r.hasPrx) h += k('var(--s-prx)', r.ix === 'lax' ? 'LAx (correlazione su 20 min)' : 'PRx (media mobile 10 min)');
    if (r.hasRx) h += k('var(--warn)', 'CO2Rx') + k('var(--accent)', 'EtCO2');
    if (r.hasTemp) h += k('#E39A4A', 'Temperatura (media oraria)');
    return '<div class="hd-leg">' + h + '</div>';
  }
  function heatBlock(id, title, ev, note) { return '<div class="cx-heat"><h4>' + title + ' ' + BT.evBtn(ev) + '</h4><div id="' + id + '"></div><p class="small">' + note + '</p></div>'; }

  function render() {
    var host = $('#hd-card'); if (!host) return;
    own();
    if (/[?&]cxdemo/.test(location.search) && !st.res && !st.demoDone) { st.demoDone = true; st.start = { d: lastDay(), hm: '08:00' }; run(demo()); return; }   // ?cxdemo: apre già calcolato con dati simulati
    var h = '<div class="cx-head"><div><p class="eyebrow">Monitoraggio ad alta densità</p><h3>ICP, pressione arteriosa, PRx o LAx, CO2Rx e dose di ICP ' + BT.evBtn('prx') + '</h3>' +
      '<p class="small" style="max-width:74ch">Carica i file dei monitor (trend ICP del Codman e, se vuoi, il file delle centraline; senza il Codman l\'ICP si prende dal monitor delle centraline, un valore al minuto): l\'app calcola CPP, PRx (finestra di 5 minuti su medie a 10 secondi) oppure, con un valore al minuto, LAx (finestra di 20 minuti), CPPopt (pesato su più finestre; con il PRx anche sulle sole ultime 4 ore), CPP al massimo CO2Rx, dose di ICP (con sotto il TIL di ogni giornata); il grafico parte da tutta la registrazione e si può ingrandire fino a pochi minuti per blocchi di 6 ore e, se c\'è l\'EtCO2, il CO2Rx (finestra di 60 minuti). Una colonna di temperatura, se c\'è, diventa una tendenza a media oraria. Dal file delle centraline l\'app sceglie da sola la pressione arteriosa media invasiva, l\'EtCO2 e la temperatura vescicale, scarta i valori impossibili e allinea gli orari all\'ICP del Codman. Gli indici sono esplorativi e le soglie vengono da studi osservazionali.</p></div></div>';
    h += '<div class="f-act"><label class="btn primary file">Carica file ICP / pressione / EtCO2<input type="file" id="hd-file" accept=".csv,.tsv,.txt,text/csv,text/plain" multiple hidden></label><button class="btn" id="hd-demo">Prova con dati simulati</button></div>' +
      '<p class="small">Si possono caricare più file (per esempio ICP da Cerelink e pressione arteriosa dal monitor). Il PRx richiede medie a 10 secondi o più fitte; il file delle centraline ha un valore al minuto, quindi con quello l\'app usa il LAx al posto del PRx, con soglie non validate e un potere discriminante inferiore: i limiti compaiono nei risultati. Le date presenti nei file servono solo a ordinare i dati: non vengono salvate, resta la giornata di ricovero.</p>';
    if (st.err) h += '<p class="f-msg bad">' + esc(st.err) + '</p>';
    if (st.files.length) {
      h += st.files.map(fileBlock).join('');
      h += '<label class="f-lab chk" style="margin-top:12px"><input type="checkbox" id="hd-filt"' + (st.filter !== false ? ' checked' : '') + '> Scarta i valori non plausibili (consigliato)</label>' +
        '<p class="small" style="max-width:74ch">Pressione arteriosa fuori da 30–200 mmHg, EtCO2 fuori da 10–80 mmHg (come nella pipeline del CO2Rx), temperatura fuori da 30–42 °C e, se l\'ICP è quello del monitor delle centraline, ICP fuori da −10…100 mmHg, e valori isolati che saltano di colpo (più di 40 mmHg per la pressione, 20 per l\'ICP, 10 per l\'EtCO2 e 1 °C per la temperatura da un minuto al successivo) e poi tornano indietro. Sono soglie scelte per questo progetto, non da una linea guida: dopo il calcolo trovi quanti valori sono stati scartati.</p>';
      h += '<div class="f-top" style="margin-top:12px"><label class="f-lab">Giornata di ricovero dell\'inizio registrazione<input type="number" id="hd-day" min="1" max="99" value="' + (st.start ? st.start.d : lastDay()) + '"></label><label class="f-lab">Ora di inizio<input type="time" id="hd-hm" value="' + (st.start ? st.start.hm : '08:00') + '"></label></div>' +
        '<div class="f-act"><button class="btn primary" id="hd-go">Calcola</button></div>';
    }
    if (st.res && st.sum) {
      var s = st.sum, r = st.res, vp = r.hasPrx && s.px ? (r.ix === 'lax' ? verdictLx(s.px.med) : verdictPx(s.px.med)) : null, vc = r.hasRx && s.cx ? verdictCx(s.cx.med) : null;
      h += '<div class="cx-res"><div class="cx-kpis">';
      if (r.hasPrx && s.px) h += '<div class="kpi"><span class="eyebrow">' + ixn() + ' mediano</span><span class="kv" style="color:var(--s-prx)">' + nf(s.px.med, 2) + '</span><span class="pill ' + vp.cls + '">' + (r.ix === 'lax' ? 'indicativo' : s.px.med > 0.25 ? 'alterato' : s.px.med > 0.05 ? 'intermedio' : 'conservato') + '</span><span class="small">IQR ' + nf(s.px.q1, 2) + '–' + nf(s.px.q3, 2) + ' · tempo > 0,25: ' + nf(s.px.p25, 0) + '%</span></div>';
      if (r.hasAbp) h += '<div class="kpi"><span class="eyebrow">CPP medio</span><span class="kv" style="color:var(--s-cpp)">' + nf(s.cppMean, 0) + '<small>mmHg</small></span>' + (r.hasPrx ? '<span class="small">CPPopt ' + (fin(s.cppoptLast) ? nf(s.cppoptLast, 0) + ' (ultimo valido) · disponibile ' + nf(s.cppoptPct, 0) + '% del tempo' : 'non determinabile') + '</span>' : '') + '</div>';
      if (r.hasRx && s.cx) h += '<div class="kpi"><span class="eyebrow">CO2Rx mediano</span><span class="kv" style="color:var(--warn)">' + nf(s.cx.med, 2) + '</span><span class="pill ' + vc.cls + '">' + (s.cx.med >= TH2 ? 'conservato' : s.cx.med >= TH ? 'vicino alla soglia' : s.cx.med > 0 ? 'ridotto' : 'alterato') + '</span><span class="small">IQR ' + nf(s.cx.q1, 2) + '–' + nf(s.cx.q3, 2) + ' · tempo ≥ 0,25: ' + nf(s.cx.p25, 0) + '%' + (s.co2c && s.co2c.ok ? ' · CPP al massimo CO2Rx ' + nf(s.co2c.v, 0) : '') + '</span></div>';
      h += '<div class="kpi"><span class="eyebrow">ICP sopra ' + s.thr + '</span><span class="kv">' + nf(s.pctI, 0) + '<small>% del tempo</small></span><span class="small">dose ' + nf(s.dose, 1) + ' mmHg·h · ICP medio ' + nf(s.icpMean, 1) + '</span></div>' +
        (r.hasTemp && s.tempH ? '<div class="kpi"><span class="eyebrow">Temperatura</span><span class="kv" style="color:#E39A4A">' + nf(s.tempMean, 1) + '<small>°C medi</small></span><span class="pill ' + (s.nT38 ? 'warn' : 'ok') + '">' + (s.nT38 ? s.nT38 + ' ore sopra 38,0' : 'sempre ≤ 38,0') + '</span><span class="small">massima ' + nf(s.tempMax, 1) + ' · ' + s.tempH.length + ' medie orarie</span></div>' : '') +
        '<div class="kpi"><span class="eyebrow">Analizzato</span><span class="kv">' + nf(r.n / 60, 1) + '<small>h</small></span>' + (s.px ? '<span class="small">' + ixn() + ' valido ' + nf(s.px.pctValid, 0) + '%</span>' : '') + (s.cx ? '<span class="small">CO2Rx valido ' + nf(s.cx.pctValid, 0) + '%</span>' : '') + '</div></div>';
      if (vp) h += '<p class="cx-verdict ' + vp.cls + '">' + esc(vp.t) + ' <span class="small">Soglie da studi osservazionali sul trauma cranico, non validate come obiettivo di terapia.</span></p>';
      if (vc) h += '<p class="cx-verdict ' + vc.cls + '">' + esc(vc.t) + ' <span class="small">Soglie: 0,28 (Gritti 2025), ≈ 0,25 (Gritti 2026). Mediana del CO2Rx medio per paziente nell\'articolo: 0,27 con esito non fatale, 0,17 fatale.</span></p>';
      r.notes.forEach(function (n) { h += '<p class="small">' + esc(n) + '</p>'; });
      h += filtMsg(r);
      if (r.ix === 'lax') h += laxLimits();
      h += '<div class="f-act" style="margin:6px 0 2px"><label class="f-lab" style="flex-direction:row;gap:8px;align-items:center">Soglia di ICP per la dose <select id="hd-thr">' + THRS.map(function (x) { return '<option' + (x === st.thr ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select> mmHg ' + BT.evBtn('dose') + '</label></div>' +
        zoomHtml() + '<div class="cx-charts"><div id="hd-ts"></div><p class="tp-t" id="hd-ro" style="min-height:20px"></p>' + legend() + '</div>' +
        '<p class="small">Il TIL si inserisce nella <button type="button" class="lnk" data-tab="til">scheda TIL</button> ' + BT.evBtn('til') + ' e qui è solo mostrato, giornata per giornata: le giornate si allineano con quella indicata come inizio della registrazione.</p>' +
        '<p class="small">' + (r.ix === 'lax' ? 'LAx: valori più alti indicano un ICP che segue di più la pressione, ma per il LAx non ci sono soglie validate (la fascia e la riga a 0,25 sono quelle del PRx, solo per confronto)' : 'PRx: sopra 0,25 l\'autoregolazione è alterata, quindi peggio verso l\'alto') + '. CO2Rx: sopra 0,25–0,28 la reattività alla CO2 è conservata, quindi meglio verso l\'alto. La fascia tra 0,05 e 0,25 è la zona intermedia del PRx. Se in una finestra due segnali hanno solo andamenti lenti e quasi lineari, la correlazione può risultare alta per coincidenza: guarda sempre il grafico.</p>';
      h += '<div class="hd-heats">';
      if (r.hasRx && s.cx) h += heatBlock('hd-heat-c', 'Mappa ICP × EtCO2 · CO2Rx', 'co2rx', 'Ogni cella è la mediana del CO2Rx nei minuti con quei valori di ICP ed EtCO2 (celle da almeno 10 minuti). Linee tratteggiate: ICP 20 mmHg ed EtCO2 30 e 40 mmHg, come nelle zone dell\'articolo.');
      if (r.hasPrx && s.px) h += heatBlock('hd-heat-p', 'Mappa CPP × ICP · ' + ixn(), 'prx', 'Ogni cella è la mediana del ' + ixn() + ' nei minuti con quei valori di CPP e di ICP (celle da almeno 10 minuti): più rosso = più alterato. Linee: ICP 20 mmHg e CPP 60 e 70 mmHg. Scelta di progetto, modellata sulla mappa del CO2Rx: la letteratura usa mappe di durata e intensità.');
      h += '</div>';
      if (r.hasPrx && s.px) {
        h += '<h4 style="margin-top:18px">' + (r.ix === 'lax' ? 'Zone del PRx applicate al LAx (non validate per il LAx) e CPPopt' : 'Soglie di PRx e CPPopt in questa registrazione') + ' ' + BT.evBtn('prx') + (r.ix === 'lax' ? BT.evBtn('lax') : '') + '</h4><div class="reg-w"><table class="reg"><thead><tr><th>Zona</th><th>Cosa indica nelle coorti</th><th>Fonti</th><th>Minuti</th><th>% del tempo</th></tr></thead><tbody>' +
          s.px.rows.map(function (q) { return '<tr><td>' + q.r.t + '</td><td class="small">' + q.r.ref + '</td><td class="lr">' + q.r.src.map(function (id) { return BT.ui.refA(id); }).join('') + '</td><td class="mono">' + q.n + '</td><td class="mono">' + (q.den ? nf(q.pct, 0) + '%' : '<span class="small">non calcolabile</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
          '<p class="small">Le percentuali sono sui minuti in cui servono entrambi i valori. Tutte le soglie vengono da studi osservazionali sul trauma cranico: nessuna è validata per guidare la terapia, e con altre patologie l\'evidenza è limitata. L\'ultima riga richiede un CPPopt calcolabile.' + (r.ix === 'lax' ? ' Sono soglie del PRx: per il LAx non sono state validate.' : '') + '</p>';
      }
      optCur = optNow();
      if (s.ixc || s.co2c) h += '<div id="hd-optwrap">' + optBlock(r, optCur) + '</div>';
      if (r.hasRx && s.cx) h += '<h4 style="margin-top:18px">Per zona ICP–EtCO2 ' + BT.evBtn('co2rx') + '</h4><div class="reg-w"><table class="reg"><thead><tr><th>Zona</th><th>Minuti</th><th>CO2Rx qui</th><th>Nell\'articolo</th><th>Lettura dell\'articolo</th></tr></thead><tbody>' +
        s.cx.rois.map(function (q) { return '<tr><td>' + q.r.t + '</td><td class="mono">' + q.n + '</td><td class="mono">' + (q.n >= 30 ? nf(q.med, 2) + ' <span class="small">(' + nf(q.q1, 2) + '–' + nf(q.q3, 2) + ')</span>' : '<span class="small">meno di 30 minuti</span>') + '</td><td class="small">' + q.r.ref + '</td><td class="small">' + q.r.read + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="small">Le letture dell\'articolo descrivono la coorte, non un singolo paziente. Con ICP elevata valori molto alti possono indicare iper-reattività con ridotta capacità compensatoria. Le mediane nelle zone con pochi dati sono poco affidabili.</p>';
      var sd = tilDays().filter(function (q) { return q.nv; });
      h += '<div class="f-act"><button class="btn primary" id="hd-save"' + (S.cur() ? '' : ' disabled') + '>' + (sd.length > 1 ? 'Salva nel caso una sintesi per giornata (G' + sd[0].d + '–G' + sd[sd.length - 1].d + ')' : 'Salva nel caso la sintesi della giornata' + (sd.length ? ' G' + sd[0].d : '')) + '</button><span class="f-msg" id="hd-msg" role="status">' + esc(st.msg) + '</span></div></div>';
    }
    host.innerHTML = h; bind(); if (st.res && st.sum) drawAll();
  }
  function drawAll() { drawTS(); zoomInfo(); drawHeats(); drawCurve(); }
  /* ---------- CPPopt: i due strumenti, con fasce, limiti e confronto ---------- */
  function limTxt(l) { return (l.loOpen ? '≤ ' : '') + nf(l.lo, 0) + ' – ' + (l.hiOpen ? '≥ ' : '') + nf(l.hi, 0); }
  function optRow(name, c, none, basis) {
    if (!c.ok) return '<tr data-opt="' + name.split(' ')[0] + '"><td>' + name + '</td><td colspan="3" class="small">non determinabile: ' + esc(c.why) + '</td><td class="small">' + basis + '</td></tr>';
    var v = Math.round(c.v);
    return '<tr data-opt="' + name.split(' ')[0] + '"><td>' + name + '</td><td class="mono"><b>' + v + '</b></td><td class="mono">' + (v - BAND) + ' – ' + (v + BAND) + '</td><td class="mono">' + (c.lim ? limTxt(c.lim) : '<span class="small">' + none + '</span>') + '</td><td class="small">' + basis + (c.flat ? ' · <b>ottimo poco definito</b> (curva quasi piatta da un lato)' : '') + '</td></tr>';
  }
  /* il momento di cui si mostra il CPPopt: quello cliccato sul grafico, altrimenti la fine della finestra; null = fine della registrazione */
  var optCur = null;
  function momentNow() {
    var n = st.res.n, m = st.at !== null && st.at !== undefined ? st.at : st.view ? st.view.b : null;
    return m === null || m >= n - 1 ? null : m;
  }
  function optNow() {
    var m = momentNow(), s = st.sum;
    return m === null ? { m: null, ixc: s.ixc, ix4: s.ix4, co2c: s.co2c, agree: s.agree, last: null } : optAt(st.res, m, st.cwin);
  }
  function updateOpt() {
    if (!st.res) return; optCur = optNow(); var w = $('#hd-optwrap'); if (!w) return;
    w.innerHTML = optBlock(st.res, optCur); bindOpt(); drawCurve();
  }
  function setMoment(i) { st.at = i; updateOpt(); drawTS(); zoomInfo(); }
  function bindOpt() {
    var cw = $('#hd-cwin'); if (cw) cw.onchange = function () { if (own()) { render(); return; } st.cwin = +this.value; st.sum = summarize(st.res, opts()); st.msg = ''; render(); };
    var back = $('#hd-atend'); if (back) back.onclick = function () { setMoment(st.res.n - 1); };
  }
  /* indice (LAx o PRx) negli ultimi LASTN minuti fino al minuto m: mediana dei valori validi (se almeno LASTMIN) e ultimo valore valido */
  function lastHour(res, m) {
    var a = Math.max(0, m - LASTN + 1), v = finite(res.prx.slice(a, m + 1)), o = { n: v.length, span: m - a + 1, last: null }, i;
    for (i = m; i >= 0; i--) if (fin(res.prx[i])) { o.last = { i: i, v: res.prx[i], ago: m - i }; break; }
    if (v.length >= LASTMIN) { o.med = median(v); o.q1 = quant(v, 0.25); o.q3 = quant(v, 0.75); o.p25 = 100 * v.filter(function (x) { return x > 0.25; }).length / v.length; }
    return o;
  }
  /* CPP ottimo di ogni finestra di tempo: media pesata delle sole curve accettate con quella finestra, se sono almeno un terzo di quelle valutate (e non meno di PWMIN) */
  function perWin(c) {
    return CPPH.map(function (h) {
      var b = c.by && c.by[h]; if (!b) return { h: h, tot: 0, n: 0 };
      var f = c.fits ? c.fits.filter(function (q) { return q.h === h; }) : [], o = { h: h, tot: b.tot, n: b.n };
      if (f.length >= Math.max(PWMIN, Math.ceil(b.tot / 3))) { var sw = 0, sv = 0; f.forEach(function (q) { sw += q.w; sv += q.w * q.v; }); o.v = sv / sw; }
      return o;
    });
  }
  function sgn(d) { return (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d); }
  /* riquadro «adesso»: dove sta il CPP rispetto al CPPopt e come va l'indice nell'ultima ora (al momento scelto, o alla fine della registrazione) */
  function nowHtml(r, s) {
    if (!r.hasPrx || !s.ixc) return '';
    var m = s.m !== null ? s.m : r.n - 1, nm = ixn(), h = '<div class="note" id="hd-now"><b>' + (s.m !== null ? 'Alle ' + xlab(m) : 'Alla fine della registrazione, ' + xlab(m)) + '</b>', ci = -1, i;
    for (i = m; i >= Math.max(0, m - 30); i--) if (fin(r.cppm[i])) { ci = i; break; }
    if (ci >= 0) {
      h += '<br>CPP <b>' + nf(r.cppm[ci], 0) + '</b> mmHg' + (ci < m ? ' (alle ' + xlab(ci) + ')' : '') + ', mediana degli ultimi 5 minuti';
      if (s.ixc.ok) { var d = Math.round(r.cppm[ci]) - Math.round(s.ixc.v); h += ' · CPPopt <b>' + nf(s.ixc.v, 0) + '</b> · scarto ' + sgn(d) + ' mmHg: ' + (Math.abs(d) <= BAND ? 'dentro' : d < 0 ? 'sotto' : 'sopra') + ' la fascia ± ' + BAND; }
      else h += ' · CPPopt non determinabile in questo momento';
    } else h += '<br>CPP: nessun valore negli ultimi 30 minuti.';
    var q = lastHour(r, m);
    if (fin(q.med)) h += '<br>' + nm + ' ultima ora: mediana <b>' + nf(q.med, 2) + '</b> (IQR ' + nf(q.q1, 2) + '–' + nf(q.q3, 2) + ') con ' + q.n + ' minuti validi su ' + q.span + ' · tempo > 0,25: ' + nf(q.p25, 0) + '% · ' + (q.med > 0.25 ? 'sopra 0,25' : q.med > 0.05 ? 'tra 0,05 e 0,25' : 'fino a 0,05') + (r.ix === 'lax' ? ' (zone del PRx, solo come confronto: per il LAx non ci sono soglie validate)' : ' (zone del PRx)');
    else h += '<br>' + nm + ' ultima ora non valutabile: ' + q.n + ' minuti validi su ' + q.span + ' (ne servono ' + LASTMIN + ').' + (q.last ? ' Ultimo valore valido: ' + nf(q.last.v, 2) + ' alle ' + xlab(q.last.i) + (q.last.ago ? ' (' + q.last.ago + ' minuti prima)' : '') + '.' : '');
    return h + '</div>';
  }
  /* tabella: il CPP ottimo che darebbe ciascuna finestra di tempo da sola (solo con il LAx) */
  function perWinHtml(r, x) {
    var c = x && x.raw; if (r.ix !== 'lax' || !c || !c.by) return '';
    var body = perWin(c).map(function (o) {
      var lab = o.h === 1 ? 'ultima ora' : 'ultime ' + o.h + ' ore';
      if (!o.tot) return '<tr><td>' + lab + '</td><td colspan="3" class="small">dati insufficienti in questa finestra</td></tr>';
      var d = fin(o.v) && x.ok ? Math.round(o.v) - Math.round(x.v) : null;
      return '<tr><td>' + lab + '</td><td class="mono">' + (fin(o.v) ? '<b>' + nf(o.v, 0) + '</b>' : '<span class="small">non determinabile</span>') + '</td><td class="mono">' + o.n + ' su ' + o.tot + '</td><td class="mono">' + (d === null ? '–' : sgn(d)) + '</td></tr>';
    }).join('');
    return '<h4 style="margin-top:18px">CPP ottimale finestra per finestra (curve calcolate alle ' + xlab(c.m) + ')</h4><div class="reg-w"><table class="reg" id="hd-perwin"><thead><tr><th>Dati usati</th><th>CPP ottimale</th><th>Curve accettate</th><th>Scarto dal complessivo</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<p class="small">Ogni riga usa solo i dati delle ultime ore indicate, con le correlazioni del LAx da ' + LAXT[0] + ' a ' + LAXT[LAXT.length - 1] + ' minuti; il valore compare se almeno un terzo delle sue curve, e non meno di ' + PWMIN + ', supera i criteri (scelta di progetto). Il CPPopt complessivo è la media pesata di tutte le curve. Una finestra recente che indica un ottimo diverso da quelle lunghe può segnalare un cambiamento o solo rumore: le finestre corte sono le meno affidabili (su dati simulati, con sole finestre da 1–2 ore il metodo dà un valore anche senza un vero ottimo nel 16% dei momenti e ritrova quello vero nel 9%, contro il 7% e l\'84% con tutte le finestre). Nessuno di questi valori è un obiettivo di terapia validato.</p>';
  }
  function optBlock(r, s) {
    var x = s.ixc, c = s.co2c, a = s.agree, nm = r.ix === 'lax' ? 'LAx' : 'PRx', at = s.m !== null;
    var h = '<h4 style="margin-top:18px" id="hd-opt-h">CPPopt' + (at ? ' alle ' + xlab(s.m) : '') + ': ' + (x ? nm + ' su più finestre' : '') + (s.ix4 ? ', ultime 4 ore' : '') + (x && c ? ' e ' : '') + (c ? 'CO2Rx' : '') + ' sullo stesso asse del CPP ' + BT.evBtn('prx') + (r.ix === 'lax' ? BT.evBtn('lax') : '') + (c ? BT.evBtn('co2rx') : '') + '</h4>';
    if (at) h += '<p class="note" id="hd-atnote"><b>Valori al momento scelto, ' + xlab(s.m) + '.</b> Sono calcolati con i soli dati precedenti' + (x ? ' (fino a ' + (r.ix === 'lax' ? '24' : '8') + ' ore per il ' + nm + ')' : '') + ', come si sarebbero visti al letto in quell\'istante, non con i soli minuti della finestra: in pochi minuti il CPP non varia abbastanza per una curva.' +
      (s.last ? ' Ultimo CPPopt valido prima di quel momento: <b>' + nf(s.last.v, 0) + '</b>, alle ' + xlab(s.last.i) + '.' : '') + ' <button type="button" class="lnk" id="hd-atend">Torna alla fine della registrazione</button></p>';
    h += nowHtml(r, s);
    if (c) h += '<div class="f-act" style="margin:4px 0"><label class="f-lab" style="flex-direction:row;gap:8px;align-items:center">Curva del CO2Rx calcolata su <select id="hd-cwin">' + [[12, 'le ultime 12 ore'], [24, 'le ultime 24 ore'], [0, 'tutta la registrazione']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === st.cwin ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>';
    h += '<div class="cx-charts"><div id="hd-curve"></div></div><div class="reg-w"><table class="reg" id="hd-opt"><thead><tr><th>Strumento</th><th>CPP ottimale</th><th>Fascia ± ' + BAND + '</th><th>Limiti di reattività</th><th>Calcolato su</th></tr></thead><tbody>';
    if (x) h += optRow(nm + ' (pressione), più finestre', x, 'nessun CPP con ' + nm + ' ≤ ' + nf(LIMIX, 1), x.mw ? x.mw.n + ' curve su ' + x.mw.tot + ', fino a ' + xlab(x.mw.m) : '');
    if (s.ix4) h += optRow('PRx (pressione), solo ultime 4 ore', s.ix4, 'nessun CPP con PRx ≤ ' + nf(LIMIX, 1), (at ? '4 ore fino a quel momento' : 'ultime 4 ore') + ', parabola singola');
    if (c) h += optRow('CO2Rx (CO2), esplorativo', c, 'nessun CPP con CO2Rx ≥ ' + nf(TH, 2), (at ? (c.hours ? c.hours + ' ore fino a quel momento' : 'dall\'inizio fino a quel momento') : c.hours ? 'ultime ' + c.hours + ' ore' : 'tutta la registrazione') + ', ' + nf(c.nv / 60, 0) + ' ore valide' + (c.nv < CXLOW ? ' (meno di 12: curva fragile)' : ''));
    if (a) h += '<tr data-opt="comune"><td>In comune tra ' + nm + ' a più finestre e CO2Rx</td><td></td><td class="mono">' + (a.band ? a.band.lo + ' – ' + a.band.hi : '<span class="small">nessuna</span>') + '</td><td class="mono">' + (a.lim ? limTxt(a.lim) : '<span class="small">nessuno</span>') + '</td><td></td></tr>';
    h += '</tbody></table></div>';
    if (a) h += '<p class="cx-verdict ' + (a.ok ? 'ok' : 'warn') + '" id="hd-agree">' + (a.ok ? 'Concordanti: i due ottimi distano ' + a.d + ' mmHg e le fasce si sovrappongono.' : 'Discordanti: i due ottimi distano ' + a.d + ' mmHg e le fasce non si sovrappongono. Misurano reattività diverse e non c\'è una regola di letteratura per scegliere: guarda quale curva è meglio definita e il quadro clinico.') + '</p>';
    else if (!c) h += '<p class="small">Con l\'EtCO2 comparirebbe anche la curva del CO2Rx.</p>';
    h += perWinHtml(r, x);
    h += '<p class="small"><b>Fascia ± 5 mmHg:</b> la banda attorno al valore ottimale usata nello studio COGiTATE con il PRx. <b>Limiti di reattività:</b> i CPP a cui la curva, partendo dall\'ottimo, passa la soglia (metodo descritto per il PRx con soglia 0,3' + (r.ix === 'lax' ? ', qui applicato al LAx' : '') + '; per il CO2Rx soglia 0,25). «≤» o «≥»: la soglia non viene raggiunta entro il CPP osservato.' +
      (r.ix === 'prx' && x ? ' <b>CPPopt da PRx a più finestre:</b> media dei minimi delle curve accettate su ' + PRXWIN.length + ' finestre fino a 8 ore, pesata per quanto la parabola spiega i dati, calcolata ogni minuto e lisciata sulle ultime 2 ore (algoritmo di Cambridge); compare dopo almeno 4 ore di dati validi. Nel grafico le curve sottili sono le singole finestre, quella spessa la loro media; punti e linea tratteggiata sono la sola finestra di 4 ore.' : '') +
      (r.ix === 'lax' && x ? ' <b>CPPopt da LAx:</b> media dei minimi di tutte le curve accettate (LAx a ' + LAXT.join(', ') + ' minuti, finestre di ' + CPPH.join(', ') + ' ore), con più peso a quelle in cui la parabola spiega meglio i dati e il LAx sul fondo è più basso; compare solo se supera i criteri almeno un terzo delle curve; nel grafico le curve sottili sono le singole finestre, quella spessa la loro media.' : '') +
      (c ? ' <b>CO2Rx:</b> la relazione con il CPP è stata descritta mettendo insieme più pazienti, non come curva del singolo: è un uso esplorativo.' : '') +
      ' Nessuno di questi valori è un obiettivo di terapia validato.</p><p class="lr">' + (r.ix === 'lax' ? ['depreitere2014', 'beqiri2023', 'tas2021', 'donnelly2017'] : ['liu2017', 'beqiri2023', 'aries2012', 'tas2021', 'donnelly2017']).concat(c ? ['gritti2026'] : []).map(function (id) { return BT.ui.refA(id); }).join('') + '</p>';
    return h;
  }

  function bind() {
    var f = $('#hd-file'); if (f) f.onchange = function () { loadFiles(this.files); this.value = ''; };
    var d = $('#hd-demo'); if (d) d.onclick = function () { own(); st.err = ''; st.files = []; st.start = { d: lastDay(), hm: '08:00' }; run(demo()); };
    var g = $('#hd-go'); if (g) g.onclick = go;
    var sv = $('#hd-save'); if (sv) sv.onclick = save;
    bindZoom();
    bindOpt();
    var th = $('#hd-thr'); if (th) th.onchange = function () { if (own()) { render(); return; } st.thr = +this.value; st.sum = summarize(st.res, opts()); st.msg = ''; render(); };
    var host = $('#hd-card');
    host.querySelectorAll('.cx-file select').forEach(function (sel) { sel.onchange = function () { var f = st.files[+sel.closest('.cx-file').dataset.f]; (f.m3 ? f.sel : f.map)[sel.dataset.k] = +sel.value; }; });
    host.querySelectorAll('.cx-file input[data-k="off"]').forEach(function (inp) { inp.onchange = function () { var f = st.files[+inp.closest('.cx-file').dataset.f], x = inp.value.trim() === '' ? null : Math.round(Number(inp.value)); f.off = (x !== null && isFinite(x)) ? x : null; }; });
    var ft = $('#hd-filt'); if (ft) ft.onchange = function () { st.filter = this.checked; };
    host.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { st.files.splice(+b.dataset.rm, 1); st.res = null; render(); }; });
  }
  function readBuf(file) { return new Promise(function (ok, ko) { var rd = new FileReader(); rd.onload = function () { ok(rd.result); }; rd.onerror = function () { ko(new Error('lettura non riuscita')); }; rd.readAsArrayBuffer(file); }); }
  function todOf(min) { var t = ((min % 1440) + 1440) % 1440; return pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60)); }
  function addM3(name, m) {
    var sel = pickM3(m.series), first = Infinity;
    ['abp', 'co2', 'temp', 'pic'].forEach(function (k) { if (sel[k] >= 0) first = Math.min(first, m.series[sel[k]].t[0]); });
    if (sel.pic >= 0) first = m.series[sel.pic].t[0];            // se serve, l'ICP del monitor è il primo segnale: da lì parte la registrazione
    if (isFinite(first) && !st.start) st.start = { d: lastDay(), hm: todOf(localMin(first)), weak: true };   // ora proposta, poi sostituita da quella del file con l'ICP
    st.files.push({ name: name, m3: true, m: m, sel: sel, off: null });
  }
  function addCsv(name, p) {
    var g = guess(p.head); if (g.time < 0) g.time = g.date >= 0 ? g.date : 0;
    var tm = /(\d{1,2}):(\d{2})/.exec(p.rows[0][g.time] || '');
    if (tm && (!st.start || (st.start.weak && g.icp >= 0))) st.start = { d: lastDay(), hm: pad(+tm[1]) + ':' + tm[2], weak: g.icp < 0 };   // primo orario del file con l'ICP come ora di inizio proposta
    st.files.push({ name: name, parsed: p, map: g });
  }
  /* legge i file uno alla volta: i file delle centraline (UTF-16) sono riconosciuti dall'intestazione, gli altri come tabelle con colonne */
  function loadFiles(list) {
    var arr = Array.prototype.slice.call(list); own(); st.err = '';
    var who = S.state().current;
    return arr.reduce(function (p, file) {
      return p.then(function () { return readBuf(file); }).then(function (buf) {
        if (S.state().current !== who) return;   // nel frattempo è cambiato paziente
        var text = decodeBuf(buf);
        if (isM3(text)) { var m = parseM3(text); if (m.series.length) addM3(file.name, m); else st.err = file.name + ': nessun valore numerico leggibile.'; return; }
        var pr = parseText(text);
        if (pr.err) st.err = file.name + ': ' + pr.err; else addCsv(file.name, pr);
      }).catch(function () { st.err = file.name + ': lettura non riuscita'; });
    }, Promise.resolve()).then(render);
  }
  function go() {
    if (own()) { render(); return; }
    var dd = Math.round(Number($('#hd-day').value)), hm = $('#hd-hm').value;
    if (!(dd >= 1 && dd <= 99) || !/^\d\d:\d\d$/.test(hm)) { st.err = 'Indica giornata di ricovero (1–99) e ora di inizio.'; render(); return; }
    st.start = { d: dd, hm: hm }; st.err = ''; var ft = $('#hd-filt'); if (ft) st.filter = ft.checked;
    var abs = {}, notes = [], m3s = [];
    st.files.forEach(function (f) {
      if (f.m3) { m3s.push(f); return; }
      var b = buildFile(f.parsed, f.map);
      if (b.t.length < 3) { st.err = f.name + ': nessuna riga con un orario leggibile (controlla la colonna Ora).'; return; }
      ['icp', 'abp', 'co2', 'temp'].forEach(function (k) { if (b.sig[k] && !abs[k]) abs[k] = { t: b.t, v: b.sig[k] }; });
    });
    if (st.err) { render(); return; }
    var hasCod = !!abs.icp, icpMon = false;                      // ICP da una tabella (Codman): se c'è, l'ICP del monitor delle centraline serve solo ad allineare l'orario
    if (!hasCod && !m3s.some(function (f) { return f.sel.pic >= 0; })) { st.err = 'Serve un ICP: il file dei trend del Codman oppure il file delle centraline con l\'ICP del monitor.'; render(); return; }
    var noDate = hasCod && abs.icp.t.length && abs.icp.t[abs.icp.t.length - 1] < 1e6;   // senza data i minuti restano vicini a zero, le centraline sono nel 2020…
    m3s.forEach(function (f) {                                   // file delle centraline: parametri scelti, orario locale, scarto rispetto all'ICP del Codman
      if (noDate) { notes.push('Le misure delle centraline non sono state usate: il file del Codman non ha una data leggibile (solo l\'ora), quindi non si può accoppiare alle centraline, che hanno data e ora. Controlla la colonna «Data» del file; se non c\'è, esporta il trend con la data.'); return; }
      var pic = f.sel.pic >= 0 ? f.m.series[f.sel.pic] : null, off = 0;
      function loc(q) { return { t: q.t.map(localMin), v: q.v }; }
      if (f.off !== null && f.off !== undefined && isFinite(f.off)) { off = f.off; notes.push('Orario delle centraline spostato di ' + (off >= 0 ? '+' : '−') + Math.abs(off) + ' minuti, come hai indicato.'); }
      else if (hasCod && pic) {
        var e = estimateLag(abs.icp, loc(pic));
        if (e && e.r >= LAGR) { off = e.lag; notes.push(lagMsg(e)); }
        else notes.push(lagFail(e, abs.icp, loc(pic)));
      } else if (hasCod) notes.push('Orario delle centraline non allineato: manca l\'ICP del monitor da confrontare con il Codman. Se gli orologi differiscono, indica lo scarto.');
      if (!hasCod && !abs.icp && pic) {                          // nessun file del Codman: l'ICP delle centraline è l'unico ICP
        abs.icp = { t: loc(pic).t.map(function (x) { return x + off; }), v: pic.v }; icpMon = true;
        notes.push('ICP preso dal monitor delle centraline (un valore al minuto, a numeri interi) perché non c\'è il file del Codman: si calcolano CPP, LAx e dose di ICP, non il PRx, che richiede le medie a 10 secondi. Se carichi anche il file del Codman, si usa quello.');
      }
      var qa = f.sel.abp >= 0 ? f.m.series[f.sel.abp] : null;
      if (qa && qa.merged) notes.push('Pressione arteriosa: unite in una serie continua le registrazioni dei canali ' + qa.merged.map(function (x) { return x.par + ' (' + x.n + ' valori)'; }).join(' e ') + '.');
      ['abp', 'co2', 'temp'].forEach(function (k) { if (f.sel[k] >= 0 && !abs[k]) { var q = loc(f.m.series[f.sel[k]]); abs[k] = { t: q.t.map(function (x) { return x + off; }), v: q.v }; } });
    });
    var t0 = abs.icp.t[0], tEnd = abs.icp.t[abs.icp.t.length - 1], over = 0;   // origine: primo istante dell'ICP, a cui si riferisce l'ora di inizio; le misure dopo l'ultimo ICP non servono a CPP né a indici
    Object.keys(abs).forEach(function (k) {
      var a = abs[k], t = [], v = [];
      for (var i = 0; i < a.t.length; i++) { if (a.t[i] < t0) continue; if (a.t[i] > tEnd) { over = Math.max(over, a.t[i] - tEnd); continue; } t.push(a.t[i] - t0); v.push(a.v[i]); }
      if (t.length) abs[k] = { t: t, v: v }; else { delete abs[k]; notes.push('Nessun valore di ' + FILT[k].name + ' nel periodo dell\'ICP: non usato.'); }
    });
    if (over >= 60) notes.push('Dopo l\'ultimo valore di ICP le misure delle centraline continuano per altre ' + spanTxt(over / 60) + ': non considerate.');
    run(abs, notes, icpMon);
  }
  function run(sig, notes, icpMon) {
    var res = analyze(sig, { filter: st.filter !== false, icpMon: !!icpMon });
    if (!res) { st.err = 'Nessun dato utilizzabile.'; st.res = null; render(); return; }
    if (res.err) { st.err = res.err; st.res = null; render(); return; }
    if (notes && notes.length) res.notes = notes.concat(res.notes);
    st.res = res; st.sum = summarize(res, opts()); st.view = null; st.at = null; st.msg = ''; st.err = ''; render();   // si parte sempre da tutta la registrazione
  }
  /* ---------- salvataggio nel caso: una sintesi per ogni giornata ---------- */
  var DAYMIN = 60;                                              // minuti validi di un indice perché entri nella sintesi della giornata
  function rd(x, d) { var k = Math.pow(10, d); return Math.round(x * k) / k; }
  /* tratto coperto da una sintesi già salvata, in minuti dall'inizio della giornata 1 (quelle più vecchie partono dalla loro ora) */
  function segOf(e) { var hm = S.hmOf(e.t), ini = e.v.ini !== undefined ? e.v.ini : (+hm.slice(0, 2)) * 60 + (+hm.slice(3)), a = (S.dayOf(e.t) - 1) * 1440 + ini; return { a: a, b: a + (e.v.dur || 60) }; }
  /* valori di una sola giornata (q viene da tilDays); come ora della sintesi si usa la metà del tratto coperto */
  function daySummary(q) {
    var res = st.res, i0 = q.i0, i1 = q.i1, ini = (startMin() + i0) % 1440, mid = ini + Math.floor((i1 - i0) / 2);
    function cut(a) { return a ? finite(a.slice(i0, i1)) : []; }
    function share(a, f) { return Math.round(100 * a.filter(f).length / a.length); }
    var icp = cut(res.icp); if (!icp.length) return null;
    var o = { d: q.d, a: (q.d - 1) * 1440 + ini, t: S.mk(q.d, pad(Math.floor(mid / 60)) + ':' + pad(mid % 60)), add: {} };
    o.b = o.a + (i1 - i0);
    var v = { ini: ini, dur: i1 - i0, thr: st.sum.thr, pcti: Math.round(q.pct), dose: rd(q.dose, 1), icp: rd(mean(icp), 1) };
    var ix = res.hasPrx ? cut(res.prx) : [];
    if (ix.length >= DAYMIN) { var lx = res.ix === 'lax'; v[lx ? 'lax' : 'prx'] = rd(median(ix), 2); v[lx ? 'laxp' : 'prxp'] = share(ix, function (x) { return x > 0.25; }); }
    var cpp = cut(res.cpp); if (cpp.length) v.cpp = Math.round(mean(cpp));
    var opt = res.hasPrx ? cut(res.cppopt) : []; if (opt.length) v.cppopt = Math.round(median(opt));
    if (res.hasTemp && st.sum.tempH) { var tp = st.sum.tempH.filter(function (h) { return h.x0 >= i0 && h.x0 < i1; }).map(function (h) { return h.v; }); if (tp.length) v.temp = rd(mean(tp), 1); }
    var rx = res.hasRx ? cut(res.rx) : [];
    if (rx.length >= DAYMIN) {
      var c = { ini: ini, dur: i1 - i0, cox: rd(median(rx), 2), coxp: share(rx, function (x) { return x >= TH; }), icp: v.icp };
      var co2 = cut(res.co2); if (co2.length) c.etco2 = rd(mean(co2), 1);
      o.add.co2rx = c;
      var cx = co2Range(res, i0, i1, 24); if (cx && cx.ok) v.cppco2 = Math.round(cx.v);
    }
    o.add.hd = v; return o;
  }
  function gList(ds) { return ds.map(function (d) { return 'G' + d; }).join(', '); }
  /* una sintesi già salvata viene sostituita solo se i file caricati ricoprono tutto il suo tratto (tolleranza di un'ora) e non hanno meno
     informazioni (indice pressorio, CPP): così ricaricare un trend più lungo non conta due volte la dose e non si perde ciò che c'era */
  function poorer(old, v) { return ((old.prx !== undefined || old.lax !== undefined) && v.prx === undefined && v.lax === undefined) || (old.cpp !== undefined && v.cpp === undefined); }
  function save() {
    if (own()) { render(); return; }
    var c = S.cur(); if (!c || !st.sum) return;
    var A = (st.start.d - 1) * 1440 + startMin(), B = A + st.res.n, drop = {}, add = [], saved = [], skipped = [], less = [], bad = '';
    tilDays().map(daySummary).filter(Boolean).forEach(function (q) {
      Object.keys(q.add).forEach(function (k) {
        var over = c.entries.filter(function (e) { if (e.k !== k) return false; var g = segOf(e); return g.a < q.b && g.b > q.a; });
        if (over.some(function (e) { var g = segOf(e); return g.a < A - 60 || g.b > B + 60; })) { if (skipped.indexOf(q.d) < 0) skipped.push(q.d); return; }
        if (k === 'hd' && over.some(function (e) { return poorer(e.v, q.add[k]); })) { less.push(q.d); return; }
        var r = S.validate(k, q.t, q.add[k]); if (!r.ok) { bad = 'G' + q.d + ': ' + r.err; return; }
        over.forEach(function (e) { drop[e.id] = 1; }); add.push({ t: q.t, k: k, v: r.v }); if (saved.indexOf(q.d) < 0) saved.push(q.d);
      });
    });
    if (bad) { st.msg = bad; render(); return; }
    var gone = Object.keys(drop);
    if (add.length && !S.replaceEntries(gone, add)) { st.msg = 'Salvataggio non riuscito: il browser blocca l\'archivio locale.'; render(); return; }
    st.msg = (saved.length ? 'Salvat' + (saved.length === 1 ? 'a la sintesi della giornata G' + saved[0] : 'e le sintesi di ' + saved.length + ' giornate (G' + saved[0] + '–G' + saved[saved.length - 1] + ')') + ' nel caso ' + c.id + (gone.length ? ', al posto di quelle già presenti per le stesse ore' : '') + '. Compaiono nei trend e nel confronto con il TIL.' : 'Nessuna giornata salvata.') +
      (skipped.length ? ' Non salvate: ' + gList(skipped) + ', perché si sovrappongono a sintesi che coprono ore non presenti in questi file.' : '') +
      (less.length ? ' Lasciata com\'era la sintesi dell\'ICP di ' + gList(less) + ': quella già salvata contiene pressione o indice che questi file non hanno.' : '') +
      (skipped.length || less.length ? ' Per sostituirle comunque, eliminale prima dal registro del Trend.' : '');
    render(); if (BT.trend) BT.trend.render();
  }

  /* ---------- disegno ---------- */
  function xlab(min) { var tot = startMin() + min, day = (st.start ? st.start.d : 1) + Math.floor(tot / 1440), m = tot % 1440; return 'G' + day + ' ' + pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function path(arr, sx, sy, lo, hi, from, to) {
    var d = '', pen = false;
    for (var i = from; i <= to; i++) { var v = arr[i]; if (!fin(v)) { pen = false; continue; } d += (pen ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(Math.min(hi, Math.max(lo, v))).toFixed(1); pen = true; }
    return d;
  }
  /* campioni originali (tempo in minuti dall'inizio): si interrompe la linea sui buchi di più di un minuto */
  function firstAt(t, x) { var a = 0, b = t.length; while (a < b) { var m = (a + b) >> 1; if (t[m] < x) a = m + 1; else b = m; } return a; }
  function rawPath(r, sx, sy, lo, hi, v0, v1) {
    var d = '', last = -Infinity;
    for (var i = Math.max(0, firstAt(r.t, v0) - 1); i < r.t.length && r.t[i] <= v1 + 1; i++) { var v = r.v[i]; if (!fin(v)) { last = -Infinity; continue; } d += (r.t[i] - last <= 1 ? 'L' : 'M') + sx(r.t[i]).toFixed(1) + ' ' + sy(Math.min(hi, Math.max(lo, v))).toFixed(1); last = r.t[i]; }
    return d;
  }
  function rawIn(r, v0, v1) { var o = []; for (var i = firstAt(r.t, v0); i < r.t.length && r.t[i] <= v1; i++) if (fin(r.v[i])) o.push(r.v[i]); return o; }
  function niceStep(r) { return r <= 12 ? 2 : r <= 30 ? 5 : r <= 70 ? 10 : 20; }
  function xStep(span) { var t = [[4320, 1440], [1440, 720], [720, 180], [360, 120], [180, 60], [90, 30], [45, 15], [20, 5]]; for (var i = 0; i < t.length; i++) if (span > t[i][0]) return t[i][1]; return 2; }
  function ticks(lo, hi, step) { var o = []; for (var v = lo; v <= hi + 1e-9; v += step) o.push(v); return o; }
  function tl(v, d) { return nf(v, d).replace(/,0+$/, '').replace(/(,\d)0$/, '$1'); }
  /* giornate coperte dalla registrazione, con il TIL del caso (inserito nella scheda TIL, qui solo mostrato) e il carico di ICP della stessa giornata */
  function tilDays() {
    var res = st.res, out = [], m0 = startMin(), d0 = st.start ? st.start.d : 1, k;
    for (k = 0; k * 1440 - m0 < res.n; k++) {
      var i0 = Math.max(0, k * 1440 - m0), i1 = Math.min(res.n, (k + 1) * 1440 - m0), nv = 0, na = 0, dose = 0;
      st.sum.blocks.forEach(function (b) { if (b.i0 >= i0 && b.i0 < i1) { nv += b.nv; na += b.na; dose += b.dose; } });   // i blocchi di 6 ore non scavalcano la mezzanotte
      var e = S.cur() ? BT.til.dayEntry(d0 + k) : null;
      out.push({ d: d0 + k, i0: i0, i1: i1, nv: nv, pct: nv ? 100 * na / nv : NaN, dose: dose, til: e ? e.v.tilb : null, part: nv < 0.8 * 1440 });
    }
    return out;
  }
  /* grafico complessivo: pannelli impilati con lo stesso asse del tempo e un'unica lettura al passaggio del mouse; st.view = finestra visibile (null = tutto) */
  function drawTS() {
    var host = $('#hd-ts'); if (!host || !st.res) return;
    var res = st.res, sum = st.sum, n = res.n, z = st.view, W = Math.max(320, host.clientWidth), L = 46, R = 10, P = [];
    var v0 = z ? z.a : 0, v1 = z ? z.b : Math.max(1, n - 1), span = v1 - v0, i0 = Math.max(0, Math.floor(v0)), i1 = Math.min(n - 1, Math.ceil(v1));
    var raw = z && span <= RAWSPAN ? res.raw || {} : {};
    function seen(a, r) { return r ? rawIn(r, v0, v1) : finite(a.slice(i0, i1 + 1)); }
    /* ingrandendo, le scale di ICP, pressione ed EtCO2 si adattano a ciò che si vede */
    function scale(lists, lo, hi, tk, minSpan) {
      var mn = Infinity, mx = -Infinity;
      if (z) lists.forEach(function (l) { for (var i = 0; i < l.length; i++) { if (l[i] < mn) mn = l[i]; if (l[i] > mx) mx = l[i]; } });
      if (!isFinite(mn)) return { lo: lo, hi: hi, tk: tk };
      var s = niceStep(Math.max(minSpan, mx - mn)); mn = Math.floor((mn - 1) / s) * s; mx = Math.ceil((mx + 1) / s) * s;
      while (mx - mn < minSpan) { mx += s; if (mx - mn < minSpan) mn -= s; }
      return { lo: mn, hi: mx, tk: ticks(mn, mx, s) };
    }
    function panel(sc, o) { o.lo = sc.lo; o.hi = sc.hi; o.tk = sc.tk; P.push(o); }
    var top = Math.ceil(quant(finite(res.icp), 0.995) / 10) * 10; top = Math.max(40, Math.min(100, isFinite(top) ? top : 40));
    panel(scale([seen(res.icp, raw.icp)], 0, top, ticks(0, top, top > 60 ? 20 : 10), 10), { t: 'ICP · mmHg' + (raw.icp ? ' · campioni originali' : '') + ' · tratteggio = soglia', ln: [{ a: res.icp, r: raw.icp, c: 'var(--s-icp)', w: 1.4 }], h: 110, hl: [{ y: sum.thr, k: 'warn' }] });
    if (res.hasAbp) panel(scale([seen(res.map, raw.map), seen(res.cpp), res.hasPrx ? seen(res.cppopt) : []], 20, 140, ticks(20, 140, 20), 20), { t: 'MAP e CPP · mmHg · fascia verde = CPP 60–70', ln: [{ a: res.map, r: raw.map, c: 'var(--s-map)', w: 1.1 }, { a: res.cpp, c: 'var(--s-cpp)', w: 1.6 }].concat(res.hasPrx ? [{ a: res.cppopt, c: 'var(--s-cpp)', w: 1.8, dash: '5 3' }] : []), h: 120, band: [60, 70], bk: 'bd-ok' });
    if (res.hasPrx || res.hasRx) P.push({ t: (res.hasPrx ? ixn() : '') + (res.hasPrx && res.hasRx ? ' e ' : '') + (res.hasRx ? 'CO2Rx' : '') + (res.ix === 'lax' ? ' · tratteggio = soglia 0,25 del PRx, solo per confronto' : ' · fascia = PRx 0,05–0,25'), ln: (res.hasPrx ? [{ a: res.prxS, c: 'var(--s-prx)', w: 1.5 }] : []).concat(res.hasRx ? [{ a: res.rx, c: 'var(--warn)', w: 1.5 }] : []), lo: -1, hi: 1, tk: [-1, -0.5, 0, 0.5, 1], h: 140, band: res.hasPrx ? (res.ix === 'lax' ? null : [0.05, 0.25]) : [TH, TH2], bk: res.hasPrx ? 'bd-warn' : 'bd-gray', hl: [{ y: 0.25, k: 'crit' }, { y: 0, k: 'ok0' }] });
    if (res.hasRx) panel(scale([seen(res.co2)], 20, 50, [20, 30, 40, 50], 8), { t: 'EtCO2 · mmHg · fascia verde 30–40', ln: [{ a: res.co2, c: 'var(--accent)', w: 1.4 }], h: 80, band: [30, 40], bk: 'bd-ok' });
    if (res.hasTemp && sum.tempH) P.push({ t: 'Temperatura · °C · media oraria · tratteggio = 38,0', steps: sum.tempH, lo: 34, hi: 41, tk: [34, 36, 38, 40], h: 80, band: [36, 38], bk: 'bd-ok', hl: [{ y: 38, k: 'warn' }] });
    var blk = !z || span > 720 ? 360 : span > 120 ? 60 : 10;
    var blocks = (blk === 360 ? sum.blocks : doseBlocks(res.icp, startMin(), sum.thr, blk)).filter(function (b) { return b.i1 > v0 && b.i0 < v1; });
    var mxd = 0; blocks.forEach(function (b) { mxd = Math.max(mxd, b.dose); });
    var dtop = mxd <= 0.35 ? 0.5 : mxd <= 0.7 ? 1 : mxd <= 1.4 ? 2 : mxd <= 3.5 ? 5 : mxd <= 7 ? 10 : Math.ceil(mxd * 1.35 / 10) * 10;   // spazio sopra le barre per le percentuali
    P.push({ dose: true, t: 'Dose di ICP per blocco di ' + (blk >= 60 ? blk / 60 + ' h' : blk + ' min') + ' (area sopra ' + sum.thr + ' mmHg, mmHg·h) · etichetta = % del tempo sopra soglia · grigio = blocco incompleto', lo: 0, hi: dtop, tk: ticks(0, dtop, dtop > 20 ? 10 : dtop / (dtop === 2 ? 4 : 5)), h: 110 });
    P.push({ til: true, t: 'TIL per giornata · sotto: % di tempo ICP > ' + sum.thr, lo: 0, hi: 1, tk: [], h: 62 });
    var days = tilDays();
    var y = 6; P.forEach(function (p) { p.y0 = y; y += p.h + 18; });
    var H = y + 12, sx = function (i) { return L + (W - L - R) * (i - v0) / Math.max(1, span); };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="ICP, pressione arteriosa, PRx, CO2Rx, dose di ICP e TIL nel tempo"><defs><clipPath id="hd-clip"><rect x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '"/></clipPath></defs>';
    var step = xStep(span), m0 = startMin();
    for (var m = Math.ceil((m0 + v0) / step) * step - m0, free = -99; m <= v1; m += step) {       // linee ai multipli dell'orologio
      var gx = sx(m), an = gx > W - 34 ? 'end' : gx < L + 28 ? 'start' : 'middle', left = an === 'end' ? gx - 56 : an === 'start' ? gx : gx - 28;
      s += '<line class="g-grid" x1="' + gx.toFixed(1) + '" x2="' + gx.toFixed(1) + '" y1="6" y2="' + (H - 16) + '"/>';
      if (left >= free) { free = left + 64; s += '<text class="g-txt hd-xt" x="' + gx.toFixed(1) + '" y="' + (H - 3) + '" text-anchor="' + an + '">' + xlab(m) + '</text>'; }   // niente etichette sovrapposte sugli schermi stretti
    }
    P.forEach(function (p) {
      var sy = function (v) { return p.y0 + p.h * (1 - (v - p.lo) / (p.hi - p.lo)); };
      if (p.band) { var b0 = Math.max(p.lo, p.band[0]), b1 = Math.min(p.hi, p.band[1]); if (b1 > b0) s += '<rect class="bd ' + p.bk + '" x="' + L + '" y="' + sy(b1).toFixed(1) + '" width="' + (W - L - R) + '" height="' + (sy(b0) - sy(b1)).toFixed(1) + '"/>'; }
      p.tk.forEach(function (v) { var yy = sy(v).toFixed(1); s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (+yy + 3.5) + '" text-anchor="end">' + tl(v, p.lo < 0 ? 1 : (p.tk[1] - p.tk[0] < 1 ? (p.tk[1] - p.tk[0] < 0.1 ? 2 : 1) : 0)) + '</text>'; });
      (p.hl || []).forEach(function (l) { if (l.y >= p.lo && l.y <= p.hi) s += '<line class="ln ln-' + l.k + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(l.y).toFixed(1) + '" y2="' + sy(l.y).toFixed(1) + '"/>'; });
      s += '<text class="g-ttl" x="' + (L + 6) + '" y="' + (p.y0 + 12) + '">' + esc(p.t) + '</text><g clip-path="url(#hd-clip)">';
      if (p.til) {
        days.forEach(function (q) {
          if (q.i1 <= v0 || q.i0 >= v1) return;
          var x0 = sx(Math.max(q.i0, v0)), w = Math.max(1, sx(Math.min(v1, q.i1)) - x0 - 2), cx = (x0 + 1 + w / 2).toFixed(1), yy = p.y0 + 18, hh = p.h - 18, has = q.til !== null;
          var info = 'G' + q.d + ' · ' + (has ? 'TIL Basic ' + q.til + ' (' + BT.til.LV[q.til] + ')' : 'TIL non registrato') + (q.nv ? ' · ICP sopra ' + sum.thr + ' nel ' + nf(q.pct, 0) + '% del tempo · dose ' + nf(q.dose, 1) + ' mmHg·h' : ' · nessun dato di ICP') + (q.part ? ' · giornata parziale (' + nf(q.nv / 60, 0) + ' h di dati)' : '');
          s += '<g class="hd-til" data-day="' + q.d + '"><title>' + info + '</title><rect x="' + (x0 + 1).toFixed(1) + '" y="' + yy + '" width="' + w.toFixed(1) + '" height="' + hh + '" rx="4" style="' + (has ? 'fill:' + BT.til.COL[q.til] + ';fill-opacity:.28;stroke:' + BT.til.COL[q.til] : 'fill:none;stroke:var(--line-2);stroke-dasharray:3 3') + '"/>';
          if (w >= 14) s += '<text class="g-ttl hd-til-v" x="' + cx + '" y="' + (yy + 18) + '" text-anchor="middle">' + (w >= 56 ? 'TIL ' : '') + (has ? q.til : '–') + '</text>';
          if (w >= 30 && q.nv) s += '<text class="g-txt hd-til-p" x="' + cx + '" y="' + (yy + 36) + '" text-anchor="middle">' + nf(q.pct, 0) + '%' + (q.part && w >= 110 ? ' · parziale' : '') + '</text>';
          s += '</g>';
        });
      } else if (p.dose) {
        blocks.forEach(function (b) {
          var x0 = sx(Math.max(b.i0, v0)), x1 = sx(Math.min(v1, Math.max(b.i0, z ? b.i1 : b.i1 - 1))), w = Math.max(2, x1 - x0 - 1.5), hh = p.h * Math.min(1, b.dose / p.hi), yy = p.y0 + p.h - hh;
          s += '<rect class="hd-bar' + (b.full ? '' : ' part') + '" x="' + (x0 + 0.5).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(0.5, hh).toFixed(1) + '"><title>' + xlab(b.i0) + ' · dose ' + nf(b.dose, blk < 360 ? 2 : 1) + ' mmHg·h · ' + (b.nv ? nf(b.pct, 0) + '% del tempo sopra soglia' : 'nessun dato') + ' · ' + (b.span < 120 ? b.span + ' min' : nf(b.span / 60, 1) + ' h') + (b.full ? '' : ' (incompleto)') + '</title></rect>';
          if (b.nv && w > 24) s += '<text class="g-txt" x="' + (x0 + 0.5 + w / 2).toFixed(1) + '" y="' + Math.max(p.y0 + 24, yy - 3).toFixed(1) + '" text-anchor="middle">' + nf(b.pct, 0) + '%</text>';
        });
      } else if (p.steps) {
        var pth = '';
        p.steps.forEach(function (q) { if (q.x1 < v0 || q.x0 > v1) return; var yy = sy(Math.min(p.hi, Math.max(p.lo, q.v))).toFixed(1); pth += (pth ? 'L' : 'M') + sx(q.x0).toFixed(1) + ' ' + yy + 'L' + sx(q.x1).toFixed(1) + ' ' + yy; s += '<circle cx="' + sx((Math.max(v0, q.x0) + Math.min(v1, q.x1)) / 2).toFixed(1) + '" cy="' + yy + '" r="3.2" style="fill:#E39A4A"><title>' + xlab(q.x0) + ' · media oraria ' + nf(q.v, 1) + ' °C (' + q.n + ' valori)</title></circle>'; });
        s += '<path class="sl" style="stroke:#E39A4A;stroke-width:1.4;opacity:.8" d="' + pth + '"/>';
      } else (p.ln || []).forEach(function (l) { s += '<path class="sl" style="stroke:' + l.c + ';stroke-width:' + l.w + (l.dash ? ';stroke-dasharray:' + l.dash : '') + '" d="' + (l.r ? rawPath(l.r, sx, sy, p.lo, p.hi, v0, v1) : path(l.a, sx, sy, p.lo, p.hi, i0, i1)) + '"/>'; });
      s += '</g>';
    });
    var mm = momentNow(); if (mm !== null && mm >= v0 && mm <= v1) s += '<line class="hd-at" x1="' + sx(mm).toFixed(1) + '" x2="' + sx(mm).toFixed(1) + '" y1="6" y2="' + (H - 16) + '"><title>CPPopt mostrato: ' + xlab(mm) + '</title></line>';
    s += '<rect class="hd-sel" id="hd-sel" x="0" y="6" width="0" height="' + (H - 22) + '" visibility="hidden"/><line class="cur-l" id="hd-cur" x1="0" x2="0" y1="6" y2="' + (H - 16) + '" visibility="hidden"/><rect class="hit" id="hd-hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (P[P.length - 1].y0 + 16) + '"/></svg>';
    host.innerHTML = s;
    var svg = host.firstChild, hit = $('#hd-hit'), cur = $('#hd-cur'), sel = $('#hd-sel'), drag = null;
    function at(e) { var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width); return v0 + (Math.min(W - R, Math.max(L, x)) - L) / (W - L - R) * span; }
    function noSel() { drag = null; sel.setAttribute('visibility', 'hidden'); }
    hit.addEventListener('pointerdown', function (e) { if (e.button) return; drag = { i: at(e), x: e.clientX }; try { hit.setPointerCapture(e.pointerId); } catch (x) { /* non tutti i browser */ } });
    hit.addEventListener('pointermove', function (e) {
      var f = at(e), i = Math.max(0, Math.min(n - 1, Math.round(f)));
      cur.setAttribute('x1', sx(i)); cur.setAttribute('x2', sx(i)); cur.setAttribute('visibility', 'visible');
      var o = ['<b>' + xlab(i) + '</b>', 'ICP ' + nf(res.icp[i], 1)];
      if (raw.icp) { var k = firstAt(raw.icp.t, f); if (k >= raw.icp.t.length || (k > 0 && f - raw.icp.t[k - 1] < raw.icp.t[k] - f)) k--; if (k >= 0 && Math.abs(raw.icp.t[k] - f) < 0.5) o.push('ICP del campione ' + nf(raw.icp.v[k], 1)); }
      if (res.hasAbp) o.push('MAP ' + nf(res.map[i], 0), 'CPP ' + nf(res.cpp[i], 0)); if (res.hasPrx) o.push('CPPopt ' + nf(res.cppopt[i], 0), ixn() + ' ' + nf(res.prx[i], 2));
      if (res.hasRx) o.push('EtCO2 ' + nf(res.co2[i], 1), 'CO2Rx ' + nf(res.rx[i], 2));
      if (res.hasTemp && sum.tempH) { var tq = sum.tempH.filter(function (q) { return i >= q.x0 && i <= q.x1; })[0]; if (tq) o.push('Temp ' + nf(tq.v, 1)); }
      var dq = days.filter(function (q) { return i >= q.i0 && i < q.i1; })[0]; if (dq) o.push('TIL ' + (dq.til === null ? '–' : dq.til));
      $('#hd-ro').innerHTML = o.join(' · ');
      if (drag) { var x0 = sx(drag.i), x1 = sx(f); sel.setAttribute('x', Math.min(x0, x1)); sel.setAttribute('width', Math.abs(x1 - x0)); sel.setAttribute('visibility', 'visible'); }
    });
    hit.addEventListener('pointerup', function (e) { if (!drag) return; var d = drag, f = at(e); noSel(); if (Math.abs(e.clientX - d.x) > 8) setView(d.i, f); else if (res.hasAbp && (res.hasPrx || res.hasRx)) setMoment(Math.max(0, Math.min(n - 1, Math.round(d.i)))); });   // clic: CPPopt in quel momento
    hit.addEventListener('pointercancel', noSel);
    hit.addEventListener('pointerleave', function () { cur.setAttribute('visibility', 'hidden'); });
    hit.addEventListener('dblclick', function () { setView(null); });
  }

  /* ---------- finestra del grafico: da tutta la registrazione fino a pochi minuti ---------- */
  /* a e b: estremi in minuti dall'inizio (null = tutto). La finestra non scende sotto MINSPAN e resta dentro la registrazione */
  function setView(a, b) {
    if (!st.res) return; var n = st.res.n;
    st.at = null;                                              // cambiando finestra il CPPopt segue la sua fine
    if (a === null) st.view = null;
    else {
      var span = Math.max(MINSPAN, Math.round(Math.abs(b - a)));
      if (span >= n - 1) st.view = null;
      else { var lo = Math.max(0, Math.min(n - 1 - span, Math.round((a + b) / 2 - span / 2))); st.view = { a: lo, b: lo + span }; }
    }
    updateOpt(); drawTS(); zoomInfo();
  }
  function durTxt(m) { m = Math.round(m); if (m < 120) return m + ' min'; if (m < 2880) return nf(m / 60, m % 60 ? 1 : 0) + ' h'; return nf(m / 1440, m % 1440 ? 1 : 0) + ' giorni'; }
  /* riepilogo dei soli minuti visibili */
  function winText() {
    var res = st.res, z = st.view, a = z ? z.a : 0, b = z ? z.b : res.n;
    function cut(x) { return x ? finite(x.slice(a, b)) : []; }
    function low(x) { return x.reduce(function (m, v) { return Math.min(m, v); }, Infinity); }
    function high(x) { return x.reduce(function (m, v) { return Math.max(m, v); }, -Infinity); }
    var o = ['<b>' + (z ? 'Finestra ' + xlab(a) + ' – ' + xlab(b) : 'Tutta la registrazione, ' + xlab(0) + ' – ' + xlab(res.n - 1)) + '</b> (' + durTxt(b - a) + ')'], icp = cut(res.icp), thr = st.sum.thr;
    if (!icp.length) return o[0] + ' · nessun dato di ICP';
    o.push('ICP medio ' + nf(mean(icp), 1) + ' (' + nf(low(icp), 0) + '–' + nf(high(icp), 0) + ')');
    var mp = cut(res.map), cp = cut(res.cpp), ix = res.hasPrx ? cut(res.prx) : [], co = res.hasRx ? cut(res.co2) : [], rx = res.hasRx ? cut(res.rx) : [];
    if (mp.length) o.push('MAP ' + nf(mean(mp), 0)); if (cp.length) o.push('CPP medio ' + nf(mean(cp), 0) + ' (minimo ' + nf(low(cp), 0) + ')');
    if (ix.length) o.push(ixn() + ' mediano ' + nf(median(ix), 2)); if (co.length) o.push('EtCO2 ' + nf(mean(co), 0)); if (rx.length) o.push('CO2Rx mediano ' + nf(median(rx), 2));
    var above = icp.filter(function (v) { return v > thr; }), dose = above.reduce(function (s, v) { return s + (v - thr) / 60; }, 0);
    o.push('ICP > ' + thr + ': ' + nf(100 * above.length / icp.length, 0) + '% del tempo · dose ' + nf(dose, dose < 10 ? 2 : 1) + ' mmHg·h');
    return o.join(' · ') + winOpt(a, b);
  }
  /* il CPPopt nella finestra: andamento della linea, posizione del CPP e valori al momento scelto */
  function winOpt(a, b) {
    var res = st.res; if (!res.hasAbp || !(res.hasPrx || res.hasRx)) return '';
    var o = [], opt = res.hasPrx ? finite(res.cppopt.slice(a, b)) : [], below = 0, within = 0, over = 0, i;
    if (st.view && res.hasPrx) {
      for (i = a; i < b; i++) if (fin(res.cppopt[i]) && fin(res.cpp[i])) { var d = res.cpp[i] - res.cppopt[i]; if (d < -BAND) below++; else if (d > BAND) over++; else within++; }
      var tot = below + within + over;
      o.push(opt.length ? 'CPPopt mediano nella finestra <b>' + nf(median(opt), 0) + '</b>' + (tot ? ' · minuti con il CPP sotto la fascia ± ' + BAND + ': ' + nf(100 * below / tot, 0) + '%, dentro: ' + nf(100 * within / tot, 0) + '%, sopra: ' + nf(100 * over / tot, 0) + '%' : '') : 'CPPopt non determinabile in questa finestra');
    }
    var c = optCur, p = [];
    if (c) {
      function one(name, q) { if (q) p.push(name + ' ' + (q.ok ? '<b>' + nf(q.v, 0) + '</b> (fascia ' + (Math.round(q.v) - BAND) + '–' + (Math.round(q.v) + BAND) + ')' : 'non determinabile')); }
      one(ixn(), c.ixc); one('CO2Rx', c.co2c);
      if (p.length) o.push('CPPopt ' + (c.m === null ? 'alla fine della registrazione' : 'alle ' + xlab(c.m)) + ': ' + p.join(', ') + (c.agree ? (c.agree.ok ? ', concordanti' : ', discordanti') : '') + ' <button type="button" class="lnk" id="hd-tocurve">vedi le curve ↓</button>');
    }
    return o.length ? '<br>' + o.join('<br>') : '';
  }
  function zoomHtml() {
    var n = st.res.n;
    return '<div class="hd-zoom" id="hd-zoom"><span class="eyebrow">Finestra</span><div class="toggles" id="hd-spans">' + SPANS.filter(function (s) { return !s[0] || s[0] < n - 1; }).map(function (s) { return '<button type="button" class="tg" data-span="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      '<div class="hd-pan"><button type="button" class="btn" id="hd-back" aria-label="Sposta la finestra indietro">◀</button><input type="range" id="hd-pos" min="0" step="1" aria-label="Posizione della finestra"><button type="button" class="btn" id="hd-fwd" aria-label="Sposta la finestra avanti">▶</button></div>' +
      '<div class="hd-pan"><label class="f-lab">Vai al giorno<input type="number" id="hd-gd" min="1" max="99" step="1"></label><label class="f-lab">ore<input type="time" id="hd-gh"></label><button type="button" class="btn" id="hd-gt">Mostra</button><span class="f-msg bad" id="hd-gm" role="status"></span></div></div>' +
      '<p class="small">Trascina sul grafico per ingrandire un tratto; doppio clic per tornare a tutta la registrazione. Un clic su un punto mostra il CPPopt in quel momento (senza clic: alla fine della finestra). Finestra e momento cambiano grafico, riepilogo e CPPopt; mappe, tabelle delle zone e salvataggio restano sull\'intera registrazione.</p><p class="hd-win" id="hd-win" aria-live="polite"></p>';
  }
  /* aggiorna i comandi senza ricostruirli (il cursore può essere in trascinamento) */
  function zoomInfo() {
    var bar = $('#hd-zoom'); if (!bar || !st.res) return;
    var n = st.res.n, z = st.view, a = z ? z.a : 0, b = z ? z.b : n - 1, pos = $('#hd-pos');
    Array.prototype.forEach.call(bar.querySelectorAll('[data-span]'), function (x) { x.setAttribute('aria-pressed', z ? +x.dataset.span === z.b - z.a : x.dataset.span === '0'); });
    pos.disabled = !z; pos.max = z ? n - 1 - (b - a) : 0; pos.value = a;
    $('#hd-back').disabled = !z || a <= 0; $('#hd-fwd').disabled = !z || b >= n - 1;
    var gd = $('#hd-gd'), gh = $('#hd-gh'), tot = startMin() + a;
    if (document.activeElement !== gd) gd.value = (st.start ? st.start.d : 1) + Math.floor(tot / 1440);
    if (document.activeElement !== gh) gh.value = todOf(tot);
    $('#hd-win').innerHTML = winText();
    var tc = $('#hd-tocurve'); if (tc) tc.onclick = function () { var w = $('#hd-optwrap'); if (w) w.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  }
  function bindZoom() {
    var sp = $('#hd-spans'); if (!sp) return;
    sp.onclick = function (e) {
      var x = e.target.closest('[data-span]'); if (!x) return; var s = +x.dataset.span;
      if (!s) { setView(null); return; }
      var c = st.view ? (st.view.a + st.view.b) / 2 : st.res.n - 1 - s / 2;   // dalla vista intera si parte dalla fine, cioè dai dati più recenti
      setView(c - s / 2, c + s / 2);
    };
    function pan(k) { var z = st.view; if (!z) return; var d = k * Math.max(1, Math.round((z.b - z.a) / 2)); setView(z.a + d, z.b + d); }
    $('#hd-back').onclick = function () { pan(-1); }; $('#hd-fwd').onclick = function () { pan(1); };
    $('#hd-pos').oninput = function () { var z = st.view; if (!z) return; var v = +this.value; setView(v, v + (z.b - z.a)); };
    $('#hd-gt').onclick = function () {
      var d = Math.round(Number($('#hd-gd').value)), hm = $('#hd-gh').value, m = $('#hd-gm'), n = st.res.n;
      var i = (d - (st.start ? st.start.d : 1)) * 1440 + (+hm.slice(0, 2)) * 60 + (+hm.slice(3)) - startMin();
      if (!/^\d\d:\d\d$/.test(hm) || !(i >= 0 && i < n - 1)) { m.textContent = 'La registrazione va da ' + xlab(0) + ' a ' + xlab(n - 1) + '.'; return; }
      m.textContent = ''; var span = st.view ? st.view.b - st.view.a : 60; setView(i, i + span);
    };
  }

  /* colore dei valori: rosso (basso) → giallo → verde (alto); per il PRx la scala è invertita (alto = alterato) */
  function colorFor(v) {
    var t = Math.max(0, Math.min(1, (v + 0.3) / 0.8)), r, g, b;
    if (t < 0.5) { var u = t / 0.5; r = 214; g = Math.round(80 + 120 * u); b = 80; } else { var w = (t - 0.5) / 0.5; r = Math.round(214 - 150 * w); g = Math.round(200 - 10 * w); b = Math.round(80 + 40 * w); }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function colorPrx(v) { return colorFor(0.2 - v); }
  /* mappa di calore generica: ogni cella è la mediana del valore nei minuti con quelle coordinate (almeno 10 minuti per cella) */
  function heat(host, c) {
    var cells = {}, i, minX = Infinity, maxX = -Infinity, maxY = 0;
    c.pts.forEach(function (p) {
      var cx = Math.floor(p[0] / c.xw) * c.xw, cy = Math.floor(p[1] / c.yw) * c.yw, key = cx + '_' + cy;
      (cells[key] = cells[key] || { x: cx, y: cy, v: [] }).v.push(p[2]);
    });
    var keys = Object.keys(cells).filter(function (k) { return cells[k].v.length >= 10; });
    if (!keys.length) { host.innerHTML = '<p class="small">Poche osservazioni: nessuna cella ha almeno 10 minuti di dati.</p>'; return; }
    keys.forEach(function (k) { minX = Math.min(minX, cells[k].x); maxX = Math.max(maxX, cells[k].x); maxY = Math.max(maxY, cells[k].y); });
    var xs = Math.min(c.xmin, minX), xe = Math.max(c.xmax, maxX + c.xw), ye = Math.max(c.ymax, maxY + c.yw), W = Math.max(280, host.clientWidth), L = 40, B = 38, T = 8, R = 10, H = 290;
    var cw = (W - L - R) / ((xe - xs) / c.xw), ch = (H - T - B) / (ye / c.yw);
    function gx(v) { return L + (v - xs) / c.xw * cw; } function gy(v) { return T + (ye / c.yw - v / c.yw) * ch; }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(c.aria) + '">';
    keys.forEach(function (k) {
      var q = cells[k], m = median(q.v);
      s += '<rect x="' + gx(q.x).toFixed(1) + '" y="' + (gy(q.y) - ch).toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + ch.toFixed(1) + '" style="fill:' + c.color(m) + '"><title>' + c.xn + ' ' + q.x + '–' + (q.x + c.xw) + ' · ' + c.yn + ' ' + q.y + '–' + (q.y + c.yw) + ' · ' + c.vn + ' mediano ' + nf(m, 2) + ' · ' + q.v.length + ' min</title></rect>';
    });
    for (var v = Math.ceil(xs / 10) * 10; v <= xe; v += 10) s += '<text class="g-txt" x="' + gx(v) + '" y="' + (H - 22) + '" text-anchor="middle">' + v + '</text>';
    for (v = 0; v <= ye; v += 10) s += '<text class="g-txt" x="' + (L - 6) + '" y="' + (gy(v) + 3.5) + '" text-anchor="end">' + v + '</text>';
    (c.hl || []).forEach(function (y) { s += '<line class="ln ln-warn" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy(y) + '" y2="' + gy(y) + '"/>'; });
    (c.vl || []).forEach(function (x) { s += '<line class="ln ln-ok" x1="' + gx(x) + '" x2="' + gx(x) + '" y1="' + T + '" y2="' + (H - B) + '"/>'; });
    s += '<text class="g-ttl" x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end">' + c.xn + ' · mmHg</text><text class="g-ttl" x="' + L + '" y="' + (T + 10) + '" dx="6">' + c.yn + ' · mmHg</text></svg>' +
      '<div class="cx-leg"><span>' + c.lo + '</span><i style="background:linear-gradient(90deg,' + c.color(c.glo) + ',' + c.color((c.glo + c.ghi) / 2) + ',' + c.color(c.ghi) + ')"></i><span>' + c.hi + ' ' + c.vn + '</span></div>';
    host.innerHTML = s;
  }
  function drawHeats() {
    var res = st.res; if (!res) return; var c = $('#hd-heat-c'), p = $('#hd-heat-p'), pts, i;
    if (c && res.hasRx) {
      pts = []; for (i = 0; i < res.n; i++) if (fin(res.rx[i]) && fin(res.icpC[i]) && fin(res.co2[i])) pts.push([res.co2[i], res.icpC[i], res.rx[i]]);
      heat(c, { pts: pts, xw: 2, yw: 2, xmin: 20, xmax: 50, ymax: 30, vl: [30, 40], hl: [20], xn: 'EtCO2', yn: 'ICP', vn: 'CO2Rx', color: colorFor, glo: -0.3, ghi: 0.5, lo: '−0,3', hi: '+0,5', aria: 'Mappa ICP per EtCO2 colorata per CO2Rx mediano' });
    }
    if (p && res.hasPrx) {
      pts = []; for (i = 0; i < res.n; i++) if (fin(res.prx[i]) && fin(res.icp[i]) && fin(res.cpp[i])) pts.push([res.cpp[i], res.icp[i], res.prx[i]]);
      heat(p, { pts: pts, xw: 5, yw: 2, xmin: 40, xmax: 100, ymax: 30, vl: [60, 70], hl: [20], xn: 'CPP', yn: 'ICP', vn: ixn(), color: colorPrx, glo: -0.3, ghi: 0.5, lo: '−0,3 (conservato)', hi: '+0,5 (alterato)', aria: 'Mappa ICP per CPP colorata per ' + ixn() + ' mediano' });
    }
  }
  /* curve per classi di CPP: indice pressorio sopra, CO2Rx sotto, stesso asse del CPP; fascia ottimo ± 5 e limiti di reattività */
  function drawCurve() {
    var host = $('#hd-curve'), sum = optCur, res = st.res; if (!host || !sum || !res) return;
    var panels = [];
    if (sum.ixc) panels.push({ c: sum.ixc, c4: sum.ix4, t: ixn() + ' (più basso = meglio)', col: 'var(--s-prx)', thr: LIMIX, opt: 'CPPopt' });
    if (sum.co2c) panels.push({ c: sum.co2c, t: 'CO2Rx (più alto = meglio)', col: 'var(--warn)', thr: TH, opt: 'massimo' });
    if (!panels.length) { host.innerHTML = ''; return; }
    var xs = Infinity, xe = -Infinity;
    function all(p) { return (p.c.pts || []).concat(p.c.comp || [], p.c4 ? (p.c4.pts || []).concat(p.c4.comp || []) : []); }
    panels.forEach(function (p) { all(p).forEach(function (q) { xs = Math.min(xs, q.x); xe = Math.max(xe, q.x); }); });
    if (!isFinite(xs)) { xs = 55; xe = 95; }
    xs = Math.max(35, Math.floor((xs - 5) / 10) * 10); xe = Math.min(125, Math.ceil((xe + 5) / 10) * 10);
    var W = Math.max(280, host.clientWidth), L = 46, R = 12, PH = 160, GAP = 14, TT = 18, H = panels.length * (TT + PH + GAP) + 24;
    function gx(v) { return L + (v - xs) / (xe - xs) * (W - L - R); }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Curve per classi di CPP: ' + panels.map(function (p) { return p.t.split(' ')[0]; }).join(' e ') + '">';
    panels.forEach(function (p, k) {
      var c = p.c, T = TT + k * (TT + PH + GAP), vals = all(p).map(function (q) { return q.y; });
      var lo = Math.max(-1, Math.floor((Math.min.apply(null, vals.concat([-0.2])) - 0.1) * 5) / 5), hi = Math.min(1, Math.ceil((Math.max.apply(null, vals.concat([0.5])) + 0.1) * 5) / 5);
      function gy(v) { return T + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * PH; }
      function line(list, g) { return list.map(function (q, i) { return (i ? 'L' : 'M') + gx(q.x).toFixed(1) + ' ' + gy(g ? g(q) : q.y).toFixed(1); }).join(''); }
      if (c.ok) s += '<rect class="cx-band" data-band="' + k + '" x="' + gx(Math.round(c.v) - BAND).toFixed(1) + '" y="' + T + '" width="' + (gx(2 * BAND + xs) - gx(xs)).toFixed(1) + '" height="' + PH + '" style="fill:' + p.col + ';opacity:.14"/>';
      for (var v = Math.ceil(lo * 5 - 1e-9) / 5; v <= hi + 1e-9; v += 0.2) s += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy(v) + '" y2="' + gy(v) + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (gy(v) + 3.5) + '" text-anchor="end">' + tl(Math.abs(v) < 1e-9 ? 0 : v, 1) + '</text>';
      for (v = Math.ceil(xs / 10) * 10; v <= xe; v += 10) s += '<line class="g-grid" x1="' + gx(v) + '" x2="' + gx(v) + '" y1="' + T + '" y2="' + (T + PH) + '"/>';
      s += '<line class="ln ln-crit" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy(p.thr) + '" y2="' + gy(p.thr) + '"/><line class="ln ln-ok0" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy(0) + '" y2="' + gy(0) + '"/>';
      if (c.mw) c.mw.fits.forEach(function (q) { s += '<path class="sl cx-fit" style="stroke:' + p.col + ';stroke-width:.8;opacity:' + (0.12 + 0.5 * Math.min(1, q.w)).toFixed(2) + '" d="' + line(sample(q.f, q.x0, q.x1, Math.tanh)) + '"><title>LAx ' + q.lax + ' min, finestra ' + q.h + ' h: minimo ' + nf(q.v, 0) + ' mmHg, R² ' + nf(q.r2, 2) + ', peso ' + nf(q.w, 2) + '</title></path>'; });
      if (c.ok) s += '<path class="sl" style="stroke:' + p.col + ';stroke-width:2.4" d="' + line(c.comp) + '"/>';
      if (p.c4 && p.c4.ok) s += '<path class="sl cx-fit4" style="stroke:var(--ink-2);stroke-width:1.4;stroke-dasharray:6 4" d="' + line(p.c4.comp) + '"><title>sola finestra di 4 ore: minimo ' + nf(p.c4.v, 0) + ' mmHg</title></path>';
      (c.pts || []).concat(p.c4 ? p.c4.pts || [] : []).forEach(function (q) { s += '<circle cx="' + gx(q.x).toFixed(1) + '" cy="' + gy(q.y).toFixed(1) + '" r="' + (3 + Math.min(5, Math.sqrt(q.n) / 4)).toFixed(1) + '" style="fill:' + p.col + '" opacity=".7"><title>CPP ' + q.x + ' · media ' + nf(q.y, 2) + ' · ' + q.n + ' min</title></circle>'; });
      if (c.ok) {
        if (c.lim) s += '<line x1="' + gx(c.lim.lo) + '" x2="' + gx(c.lim.hi) + '" y1="' + (T + PH - 5) + '" y2="' + (T + PH - 5) + '" style="stroke:var(--ok);stroke-width:5;stroke-linecap:round"><title>limiti di reattività ' + limTxt(c.lim) + ' mmHg</title></line>';
        s += '<line class="ln ln-ok" x1="' + gx(c.v) + '" x2="' + gx(c.v) + '" y1="' + T + '" y2="' + (T + PH) + '"/><text class="g-ttl" x="' + (gx(c.v) + 5) + '" y="' + (T + 12) + '">' + p.opt + ' ' + nf(c.v, 0) + '</text>';
      } else s += '<text class="g-txt" x="' + (L + 8) + '" y="' + (T + 16) + '">non determinabile: ' + esc(c.why.length > 70 && W < 600 ? c.why.slice(0, 68) + '…' : c.why) + '</text>';
      s += '<text class="g-ttl" x="' + L + '" y="' + (T - 6) + '">' + p.t + '</text>';
    });
    for (var x = Math.ceil(xs / 10) * 10; x <= xe; x += 10) s += '<text class="g-txt" x="' + gx(x) + '" y="' + (H - 8) + '" text-anchor="middle">' + x + '</text>';
    s += '<text class="g-ttl" x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end" dy="-14">CPP · mmHg</text></svg>' +
      '<div class="hd-leg"><span><i style="background:var(--line-2);opacity:.8"></i>fascia colorata = ottimo ± ' + BAND + ' mmHg</span><span><i style="background:var(--ok)"></i>barra = limiti di reattività</span><span><i style="background:none;border-top:2px dashed var(--crit)"></i>soglia dei limiti</span></div>';
    host.innerHTML = s;
  }
  window.addEventListener('resize', function () { if (st.res) drawAll(); });
  if (window.ResizeObserver) { var ro = new ResizeObserver(function () { var c = $('#hd-card'); if (c && st.res && c.offsetParent !== null) drawAll(); }); document.addEventListener('DOMContentLoaded', function () { var c = $('#hd-card'); if (c) ro.observe(c); }); }

  BT.hd = { render: render, parseText: parseText, guess: guess, buildFile: buildFile, analyze: analyze, summarize: summarize, pearson: pearson, movcorr: movcorr, doseBlocks: doseBlocks, cppoptAt: cppoptAt, prxCalc: prxCalc,
    verdictCx: verdictCx, verdictPx: verdictPx, verdictLx: verdictLx, demo: demo, state: st, TH: TH, TH2: TH2, run: run, ROIS: ROIS,
    tilDays: tilDays, daySummary: daySummary, save: save, setView: setView, setMoment: setMoment, optAt: optAt, THRS: THRS, cppoptMW: cppoptMW, cppoptPRxMW: cppoptPRxMW, PRXWIN: PRXWIN, win4Curve: win4Curve, binFit: binFit, composite: composite, limitsOf: limitsOf, co2Curve: co2Curve, idxCurve: idxCurve, agree: agree, fisher: fisher, median5: median5, LAXT: LAXT, CPPH: CPPH,
    decodeBuf: decodeBuf, isM3: isM3, parseM3: parseM3, pickM3: pickM3, localMin: localMin, filtSig: filtSig, estimateLag: estimateLag, loadFiles: loadFiles, go: go, FILT: FILT, lastHour: lastHour, perWin: perWin };
  BT.hooks = BT.hooks || {};
  var prev = BT.hooks.cruscotto;
  BT.hooks.cruscotto = function () { if (prev) prev(); render(); };
})();
