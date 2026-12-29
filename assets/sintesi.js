/* BrainTrack: scheda Sintesi.
   Una pagina sola con le misure principali del paziente aperto, raggruppate per ambito (pressione intracranica, autoregolazione,
   ossigenazione, attività elettrica, clinica e pupille, Doppler, controllo sistemico GHOST-CAP) e, al centro, un cervello
   schematico dove compaiono solo le misure che hanno un lato (NPi, Vm dell'ACM, ONSD).
   Non ha soglie proprie: il livello (Attenzione, Controllare, Nota) di ogni misura viene dalle regole di «Da guardare»
   (trend.js, BT.trend.alerts), che dichiarano a quale misura si riferiscono con il campo «key».
   Nessun punteggio complessivo e nessun dato salvato nel caso: la pagina si ricalcola ogni volta dalle misure già inserite.
   Le etichette di evidenza vengono da Godoy et al., J Crit Care Med 2026;12(4), Figura 4 e Tabella 3 (non ancora su PubMed al 21/12/2026). */
(function () {
  var BT = window.BT, S = BT.store, T = BT.trend;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 0 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtT(t) { var iso = new Date(t).toISOString(); return 'G' + S.dayOf(iso.slice(0, 16)) + ' ' + iso.slice(11, 16); }

  var RANK = { crit: 5, warn: 4, info: 3, ok: 2, none: 1, old: 0, nd: -1 };                       // per scegliere il livello più alto
  var PILL = { crit: 'crit', warn: 'warn', info: 'new', ok: 'ok', none: 'stale', old: 'stale', nd: 'stale' };
  var LVT = { crit: 'Attenzione', warn: 'Controllare', info: 'Nota', ok: 'Nella norma', none: 'Senza soglia', old: 'Dato vecchio', nd: 'Nessun dato' };
  var EVT = { st: 'stabilito', os: 'osservazionale', no: 'non trattato' };

  /* ---------- lettura delle misure del caso ---------- */
  // ultimo valore (numero) di una misura: kinds = tipi di inserimento in cui cercarla, fn = come ricavare il numero
  function last(X, kinds, fn, filter) {
    var es = X.c.entries;
    for (var i = es.length - 1; i >= 0; i--) {
      var e = es[i]; if (kinds.indexOf(e.k) < 0 || (filter && !filter(e))) continue;
      var v = fn(e.v); if (v !== null && v !== undefined && isFinite(v)) return { v: v, t: S.parseT(e.t), e: e };
    }
    return null;
  }
  // ultimi punti di una misura, per la mini-curva (solo se almeno 3)
  function ser(X, kinds, fn, filter) {
    var out = [];
    X.c.entries.forEach(function (e) {
      if (kinds.indexOf(e.k) < 0 || (filter && !filter(e))) return;
      var v = fn(e.v); if (v !== null && v !== undefined && isFinite(v)) out.push({ t: S.parseT(e.t), v: v });
    });
    return out.length >= 3 ? out.slice(-14) : null;
  }
  function maxOf(a) { a = a.filter(function (x) { return x !== undefined; }); return a.length ? Math.max.apply(null, a) : null; }
  function minOf(a) { a = a.filter(function (x) { return x !== undefined; }); return a.length ? Math.min.apply(null, a) : null; }

  /* ---------- una riga = una misura, con livello, età e se è vecchia ---------- */
  function context(c) {
    var ref = S.BASE, A = {};
    c.entries.forEach(function (e) { ref = Math.max(ref, S.parseT(e.t)); });                      // le età sono rispetto all'ultima misura del caso (l'app non salva date)
    T.alerts().forEach(function (a) { if (a.key && !A[a.key]) A[a.key] = a; });                    // già ordinate dalla più grave
    return { c: c, ref: ref, A: A };
  }
  function row(X, o) {
    var g = o.got, r = { label: o.label, unit: o.unit || '', dec: o.dec, ref: o.ref || '', opt: !!o.opt, spark: o.spark || null, key: o.key };
    if (!g) { r.lv = 'none'; r.empty = true; return r; }
    r.v = o.txt !== undefined ? o.txt : g.v; r.num = g.v; r.t = g.t; r.age = X.ref - g.t;
    r.stale = r.age > (T.fresh[o.kind || g.e.k] || Infinity);                                      // soglia di «dato vecchio» dell'app (trend.js)
    var lv = 'none', a = o.key ? X.A[o.key] : null;
    if (o.key) lv = a && (!o.only || o.only(g.v)) ? a.sev : (o.soft ? 'none' : 'ok');   // soft: senza avviso resta «senza soglia», non «nella norma»
    r.lv = (r.stale && lv === 'ok') ? 'old' : lv;                                                  // un valore nella norma ma vecchio non è «verde»
    if (a && r.lv !== 'ok' && r.lv !== 'old' && r.lv !== 'none') r.why = a.txt;
    return r;
  }
  function valText(r) { return typeof r.v === 'string' ? esc(r.v) : nf(r.v, r.dec); }
  function ageText(r) {
    var a = T.ago(r.age); return a === 'ultima misura' ? a : a + (r.stale ? ' · dato vecchio' : '');
  }
  function worst(rows) {   // livello della scheda: il più alto tra le righe; se tutti i dati sono vecchi e nessuno ha una soglia, «dato vecchio»
    var w = 'nd', live = false;
    rows.forEach(function (r) { if (r.empty) return; if (!r.stale) live = true; if (RANK[r.lv] > RANK[w]) w = r.lv; });
    if (!live && w !== 'nd' && RANK[w] <= RANK.none) w = 'old';
    return w;
  }

  /* ---------- costruzione degli ambiti ---------- */
  function build(X) {
    var R = function (o) { return row(X, o); }, B = {};

    // pressione intracranica
    var icp = last(X, ['ghost', 'hd'], function (v) { return v.icp; });
    var cG = last(X, ['ghost', 'hd'], function (v) { return T.cpp(v); }), cH = null;      // CPP da MAP − ICP (GHOST-CAP) oppure già calcolato dal Cruscotto: vale l'ultimo
    var onMax = last(X, ['onsd'], function (v) { return maxOf([v.onsdR, v.onsdL]); });
    B.pres = { title: 'Pressione intracranica', go: ['cruscotto', 'Cruscotto'], ev: [['st', 'ICP e CPP'], ['os', 'P2/P1 e ONSD']], rows: [
      R({ label: 'ICP', got: icp, unit: 'mmHg', dec: 0, spark: ser(X, ['ghost', 'hd'], function (v) { return v.icp; }) }),
      R({ label: 'CPP', got: cG || cH, unit: 'mmHg', dec: 0, key: cG ? 'cpp' : undefined, spark: ser(X, ['ghost', 'hd'], function (v) { return T.cpp(v); }) }),
      R({ label: 'ICP sopra soglia, quota del tempo', got: last(X, ['hd'], function (v) { return v.pcti; }), unit: '%', dec: 0, opt: true }),
      R({ label: 'P2/P1 (onda ICP)', got: last(X, ['wave'], function (v) { return v.p2p1; }), dec: 2, key: 'p2p1', opt: true }),
      R({ label: 'ONSD, il maggiore dei due occhi', got: onMax, unit: 'mm', dec: 1, key: 'onsd', opt: true })] };

    // autoregolazione
    var prx = last(X, ['hd'], function (v) { return v.prx; }), lax = last(X, ['hd'], function (v) { return v.lax; });
    var gap = last(X, ['hd'], function (v) { return (v.cpp !== undefined && v.cppopt !== undefined) ? v.cpp - v.cppopt : null; });
    B.aut = { title: 'Autoregolazione', go: ['cruscotto', 'Cruscotto'], ev: [['os', 'PRx e CPPopt'], ['no', 'CO2Rx e LAx']],
      nd: 'Nessun dato: servono i file del monitor nel Cruscotto (PRx, CPPopt) o il CO2Rx.', rows: [
      R({ label: 'PRx mediano', got: prx, dec: 2, key: 'prx', opt: !prx && !!lax, spark: ser(X, ['hd'], function (v) { return v.prx; }) }),
      R({ label: 'LAx mediano (dati al minuto)', got: lax, dec: 2, key: 'lax', opt: true }),
      R({ label: 'CPPopt', got: last(X, ['hd'], function (v) { return v.cppopt; }), unit: 'mmHg', dec: 0 }),
      R({ label: 'CPP medio meno CPPopt', got: gap, unit: 'mmHg', dec: 0, key: 'gap', opt: true }),
      R({ label: 'CO2Rx mediano', got: last(X, ['co2rx'], function (v) { return v.cox; }), dec: 2, key: 'co2rx' })] };

    // ossigenazione cerebrale: l'app non la registra
    B.oss = { title: 'Ossigenazione cerebrale', go: ['trend', 'Trend'], ev: [['os', 'PbtO₂ e NIRS']], nd: 'Nessun dato: l\'app non registra PbtO₂ né NIRS.', rows: [] };

    // attività elettrica: BIS inserito a mano nel Trend o riepiloghi orari salvati dalla scheda EEG (BIS)
    var eg = function (k) { return function (v) { return v[k]; }; };
    B.eeg = { title: 'Attività elettrica', go: ['eeg', 'EEG (BIS)'], ev: [['os', 'EEG continuo'], ['no', 'BIS']],
      nd: 'Nessun dato BIS: carica l\'esportazione del monitor nella scheda EEG (BIS) e salva il riepilogo, oppure inserisci il BIS nel Trend.',
      note: 'Per il BIS non c\'è un cut-off in letteratura per il cerebroleso. Gli indici dall\'EEG (alfa/delta, ritmicità, asimmetria, continuità) vengono dal riepilogo orario salvato dalla scheda EEG (BIS): sono segnali per fare un EEG, non una diagnosi.', rows: [
      R({ label: 'BIS', got: last(X, ['bis'], eg('bis')), dec: 0, key: 'eeg_sed', soft: true, spark: ser(X, ['bis'], eg('bis')) }),
      R({ label: 'Rapporto di soppressione', got: last(X, ['bis'], eg('sr')), unit: '%', dec: 0, key: 'eeg_sr' }),
      R({ label: 'SEF95', got: last(X, ['bis'], eg('sef')), unit: 'Hz', dec: 1, key: 'eeg_nc', soft: true, opt: true }),
      R({ label: 'Rapporto alfa/delta', got: last(X, ['bis'], eg('adr')), dec: 2, key: 'eeg_adr', soft: true, opt: true, spark: ser(X, ['bis'], eg('adr')) }),
      R({ label: 'Variabilità dell\'alfa relativa', got: last(X, ['bis'], eg('rav')), unit: 'punti %', dec: 1, opt: true }),
      R({ label: 'Ritmicità (epoche regolari)', got: last(X, ['bis'], eg('rit')), unit: '%', dec: 0, key: 'eeg_rit', opt: true }),
      R({ label: 'Asimmetria tra i lati', got: last(X, ['bis'], eg('asy')), unit: '%', dec: 0, key: 'eeg_asy', opt: true }),
      R({ label: 'Continuità del tracciato', got: last(X, ['bis'], eg('cont')), unit: '%', dec: 0, key: 'eeg_cont', opt: true }),
      R({ label: 'Qualità del segnale (SQI)', got: last(X, ['bis'], eg('sqi')), unit: '%', dec: 0 })] };

    // clinica e pupille
    var gl = last(X, ['gcs'], function (v) { return T.gcsTotal(v); }), gv = gl && gl.e.v;
    var gtxt = gl ? 'E' + gv.e + ' V' + (gv.tube ? 'T' : (gv.v === undefined ? 1 : gv.v)) + ' M' + gv.m + ' = ' + gl.v + (gv.tube ? 'T' : '') : undefined;
    var npiMin = last(X, ['gcs'], function (v) { return minOf([v.npiL, v.npiR]); }), onlyMin = function (v) { return !!npiMin && v === npiMin.v; };
    var pup = last(X, ['gcs'], function (v) { return ((v.pupL && v.pupL !== 'u') || (v.pupR && v.pupR !== 'u')) ? 1 : null; });
    var PN = { r: 'reattiva', n: 'non reattiva', u: '?' };
    B.clin = { title: 'Clinica e pupille', go: ['trend', 'Trend'], ev: [['os', 'GCS-Pupille e pupillometria']], nd: 'Nessun dato: inserisci GCS e pupille nel Trend.', rows: [
      R({ label: 'GCS', got: gl, txt: gtxt }),
      R({ label: 'GCS-Pupille', got: last(X, ['gcs'], function (v) { return T.gcsP(v); }), dec: 0, opt: true }),
      R({ label: 'NPi sinistra', got: last(X, ['gcs'], function (v) { return v.npiL; }), dec: 1, key: 'npi', only: onlyMin }),
      R({ label: 'NPi destra', got: last(X, ['gcs'], function (v) { return v.npiR; }), dec: 1, key: 'npi', only: onlyMin }),
      R({ label: 'Pupille', got: pup, txt: pup ? 'sx ' + PN[pup.e.v.pupL || 'u'] + ' · dx ' + PN[pup.e.v.pupR || 'u'] : undefined, key: 'pupil', opt: true })] };

    // Doppler transcranico
    function acm(side, fn) { return last(X, ['tcd'], fn, function (e) { return e.v.vessel === 'ACM' && e.v.side === side; }); }
    function lrOf(side) { var p = T.lrPoints(side).slice(-1)[0]; return p ? { v: p.v, t: p.t, e: p.e } : null; }
    var side = [['sx', 'sinistra'], ['dx', 'destra']], dopRows = [];
    side.forEach(function (s) { dopRows.push(R({ label: 'Vm ACM ' + s[1], got: acm(s[0], function (v) { return v.vm; }), unit: 'cm/s', dec: 0, key: 'vm_' + s[0] })); });
    side.forEach(function (s) { dopRows.push(R({ label: 'Indice di pulsatilità ' + s[1], got: acm(s[0], function (v) { return T.pi(v); }), dec: 2, opt: true })); });
    side.forEach(function (s) { dopRows.push(R({ label: 'Lindegaard ' + s[1], got: lrOf(s[0]), dec: 1, key: 'lr_' + s[0], opt: true })); });
    B.dop = { title: 'Flusso (Doppler transcranico)', go: ['trend', 'Trend'], ev: [['os', 'Doppler transcranico']], nd: 'Nessun dato: inserisci il Doppler nel Trend.', rows: dopRows };

    // controllo sistemico: stesse tessere e stessi riferimenti del Trend
    function g(k) { return function (v) { return v[k]; }; }
    var gh = function (k, fn) { return last(X, ['ghost', 'hd', 'co2rx'], fn || g(k)); };   // anche temperatura e CPP dal Cruscotto, EtCO2 dal CO2Rx
    var TILES = [['G · Glicemia', 'glu', 'mg/dL', 0, 'glu', '80–180'], ['H · Emoglobina', 'hb', 'g/dL', 1, 'hb', '7–9 incerto'], ['O · SpO2', 'spo2', '%', 0, 'spo2', '94–97'],
      ['S · Sodio', 'na', 'mEq/L', 0, 'na', '135–155'], ['T · Temperatura', 'temp', '°C', 1, 'temp', '< 38,0'], ['C · RASS', 'rass', '', 0, undefined, 'da protocollo'],
      ['A · MAP', 'map', 'mmHg', 0, 'map', '≥ 80'], ['A · CPP', 'cpp', 'mmHg', 0, 'cpp', '≥ 60'], ['P · PaCO2', 'paco2', 'mmHg', 0, 'paco2', '35–45']];
    var tiles = TILES.map(function (t) {
      return R({ label: t[0], got: t[1] === 'cpp' ? gh('cpp', function (v) { return T.cpp(v); }) : gh(t[1]), unit: t[2], dec: t[3], key: t[4], ref: t[5] });
    });
    var lastG = last(X, ['ghost'], function (v) { return 1; });
    B.sis = { title: 'Controllo sistemico (GHOST-CAP)', go: ['trend', 'Trend'], ev: [['st', 'evitare ipossia e ipotensione'], ['no', 'gli altri bersagli del GHOST-CAP']],
      nd: 'Nessun dato: inserisci il modulo GHOST-CAP nel Trend.', rows: tiles, when: !lastG ? '' : T.ago(X.ref - lastG.t) === 'ultima misura' ? 'è l\'ultima misura del caso' : T.ago(X.ref - lastG.t) + ' rispetto all\'ultima misura' };

    // misure per lato per il cervello: stesse righe delle schede (NPi, Vm ACM) più l'ONSD dei due occhi
    var onL = last(X, ['onsd'], function (v) { return v.onsdL; }), onR = last(X, ['onsd'], function (v) { return v.onsdR; });
    var onlyMax = function (v) { return !!onMax && v === onMax.v; };
    B.brain = [['NPi', B.clin.rows[2], B.clin.rows[3]], ['Vm ACM', dopRows[0], dopRows[1]],
      ['ONSD', R({ label: 'ONSD sx', got: onL, key: 'onsd', only: onlyMax, dec: 1 }), R({ label: 'ONSD dx', got: onR, key: 'onsd', only: onlyMax, dec: 1 })]];

    Object.keys(B).forEach(function (k) {
      var s = B[k]; if (!s.rows) return;
      s.has = s.rows.some(function (r) { return !r.empty; });
      s.lv = (k === 'oss' || !s.has) ? 'nd' : worst(s.rows);
    });
    return B;
  }

  /* ---------- disegno ---------- */
  function spark(pts) {
    if (!pts) return '<span></span>';
    var w = 72, h = 24, p = 3, t0 = pts[0].t, t1 = pts[pts.length - 1].t, lo = Infinity, hi = -Infinity;
    pts.forEach(function (q) { lo = Math.min(lo, q.v); hi = Math.max(hi, q.v); });
    var x = function (t) { return t1 === t0 ? w / 2 : (t - t0) / (t1 - t0) * w; }, y = function (v) { return h - p - (v - lo) / ((hi - lo) || 1) * (h - 2 * p); };
    return '<svg class="sn-spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + pts.map(function (q, i) { return (i ? 'L' : 'M') + x(q.t).toFixed(1) + ' ' + y(q.v).toFixed(1); }).join('') + '"/></svg>';
  }
  function evidence(s) {
    return '<footer class="sn-ev">' + s.ev.map(function (e) { return '<span class="sn-e ' + e[0] + '">' + EVT[e[0]] + '</span> ' + esc(e[1]); }).join(' · ') +
      '<button type="button" class="sn-go" data-go="' + s.go[0] + '">→ scheda ' + esc(s.go[1]) + '</button></footer>';
  }
  function rowHtml(r) {
    var tip = r.why ? ' title="' + esc(r.why) + '"' : '';
    if (r.empty) return '<li' + tip + '><span class="sn-dot none"></span><span class="sn-k">' + esc(r.label) + '</span><span></span><span class="sn-v mono">–</span><span class="sn-age">nessun dato</span></li>';
    return '<li' + tip + '><span class="sn-dot ' + r.lv + '"></span><span class="sn-k">' + esc(r.label) + '</span>' + spark(r.spark) +
      '<span class="sn-v' + (typeof r.v === 'string' ? ' txt' : ' mono') + '">' + valText(r) + (r.unit ? ' <small>' + esc(r.unit) + '</small>' : '') + '</span>' +
      '<span class="sn-age' + (r.stale ? ' stale' : '') + '">' + esc(ageText(r)) + '</span></li>';
  }
  function card(s) {
    var rows = (s.rows || []).filter(function (r) { return !(r.opt && r.empty); });
    var body = s.lv === 'nd' ? '<p class="sn-nd">' + esc(s.nd) + '</p>' : '<ul class="sn-rows">' + rows.map(rowHtml).join('') + '</ul>' + (s.note ? '<p class="sn-note">' + esc(s.note) + '</p>' : '');
    return '<article class="card sn-card s-' + s.lv + '"><header><h3>' + esc(s.title) + '</h3><span class="pill ' + PILL[s.lv] + '">' + LVT[s.lv] + '</span></header>' + body + evidence(s) + '</article>';
  }
  function tiles(s) {
    if (s.lv === 'nd') return '<p class="sn-nd">' + esc(s.nd) + '</p>';
    return '<div class="sn-tiles">' + s.rows.map(function (r) {
      return '<div class="sn-tile ' + r.lv + '"' + (r.why ? ' title="' + esc(r.why) + '"' : '') + '><div class="sn-l">' + esc(r.label) + '</div><div class="sn-n mono">' + (r.empty ? '–' : valText(r)) +
        (r.unit && !r.empty ? ' <small>' + esc(r.unit) + '</small>' : '') + '</div><div class="sn-r">' + (r.ref ? 'rif. ' + esc(r.ref) : '&nbsp;') + '</div></div>';
    }).join('') + '</div><p class="sn-note">Ultimo modulo: ' + esc(s.when) + '. Il GHOST-CAP si rivaluta ogni 6 ore (impostazione del reparto).</p>';
  }

  /* cervello visto dall'alto, fronte in alto: SX a sinistra, DX a destra; solo misure che hanno un lato */
  var COL = { crit: 'var(--crit)', warn: 'var(--warn)', info: 'var(--accent)', ok: 'var(--ok)', none: 'var(--line-2)', old: 'var(--line-2)' };
  var HEMI = 'M194 34 C140 18 74 44 52 108 C34 162 38 240 60 300 C80 356 132 404 194 408 C190 300 198 150 194 34 Z';
  var GYRI = ['M66 132 C92 112 118 144 148 122 S182 104 190 120', 'M56 192 C88 172 110 208 140 188 S176 172 190 192', 'M58 252 C90 234 112 268 144 250 S178 238 190 258',
    'M70 314 C98 298 120 328 150 312 S178 306 188 324', 'M96 66 C118 82 140 60 172 74', 'M92 372 C122 354 152 382 186 366'];
  function hemi(flip) {
    return '<g' + (flip ? ' transform="translate(400,0) scale(-1,1)"' : '') + '><path class="sn-hemi" d="' + HEMI + '"/>' + GYRI.map(function (d) { return '<path class="sn-gyri" d="' + d + '"/>'; }).join('') + '</g>';
  }
  function tag(x, y, label, r) {
    if (!r || r.empty) return '<g transform="translate(' + x + ',' + y + ')"><rect class="sn-tg empty" width="118" height="46" rx="10"/><text class="sn-tl" x="16" y="17">' + esc(label) + '</text><text class="sn-tv" x="16" y="37">–</text></g>';
    return '<g transform="translate(' + x + ',' + y + ')"><rect class="sn-tg" width="118" height="46" rx="10"/><rect width="6" height="46" rx="3" style="fill:' + COL[r.lv] + '"/>' +
      '<text class="sn-tl" x="16" y="17">' + esc(label) + '</text><text class="sn-tv" x="16" y="37">' + nf(r.num, r.dec) + '</text>' +
      (r.stale ? '<text class="sn-tn" x="110" y="37" text-anchor="end">⏱ ' + esc(T.ago(r.age).replace(' prima', '')) + '</text>' : '') + '</g>';
  }
  function brain(B) {
    var ys = [104, 204, 304];
    return '<svg viewBox="0 0 400 446" role="img" aria-label="Schema del cervello visto dall\'alto con NPi, velocità Doppler dell\'ACM e ONSD per lato">' + hemi(false) + hemi(true) +
      '<line class="sn-mid" x1="200" y1="26" x2="200" y2="416"/><text class="sn-front" x="200" y="14" text-anchor="middle">FRONTALE</text>' +
      B.brain.map(function (b, i) { return tag(68, ys[i], b[0], b[1]) + tag(214, ys[i], b[0], b[2]); }).join('') +
      '<text class="sn-side" x="120" y="438" text-anchor="middle">SX</text><text class="sn-side" x="280" y="438" text-anchor="middle">DX</text></svg>';
  }

  function strip(c) {
    var L = T.alerts();
    if (!L.length) return '<p class="small">Nessun valore fuori dagli intervalli di riferimento nell\'ultima misura di ciascun parametro.</p>';
    return '<div class="sn-chips">' + L.map(function (a) {
      var short = a.txt.split(/ \(|: /)[0];
      return '<span class="pill ' + (a.sev === 'info' ? 'new' : a.sev) + '" title="' + esc(a.txt) + '">' + esc(short) + '</span>';
    }).join('') + '</div><p class="small" style="margin-top:8px">Testo completo e fonti di ogni voce nel <button type="button" class="sn-go inl" data-go="cruscotto">Cruscotto</button>.</p>';
  }

  function render() {
    var host = $('#sn-root'); if (!host) return;
    var c = S.cur();
    if (!c || !c.entries.length) {
      host.innerHTML = '<div class="card"><p>' + (c ? 'Il caso ' + esc(c.id) + ' non ha ancora misure.' : 'Nessun paziente aperto.') + ' Apri un letto dal <button type="button" class="sn-go inl" data-go="reparto">Reparto</button> o inserisci le prime misure nel <button type="button" class="sn-go inl" data-go="trend">Trend</button>: qui compariranno le misure principali, per ambito.</p></div>';
      return;
    }
    var X = context(c), B = build(X), tg = BT.adm ? BT.adm.tags(c) : [], wh = BT.ward ? BT.ward.where(c.id) : '';
    host.innerHTML =
      '<div class="card patient"><div><p class="eyebrow">' + esc(wh || 'Caso') + (c.sample ? ' · esempio simulato' : '') + '</p><h2>' + esc(c.id) + '</h2></div><div class="tags">' +
      tg.map(function (x) { return '<span class="tag sev">' + esc(x) + '</span>'; }).join('') + '<span class="tag">ultima misura ' + esc(fmtT(X.ref)) + '</span></div></div>' +
      '<section class="card sn-watch"><p class="eyebrow">Da guardare · regole del Cruscotto</p>' + strip(c) + '</section>' +
      '<p class="small sn-when">Le età dei dati sono rispetto all\'ultima misura inserita nel caso: l\'app non salva date di calendario.</p>' +
      '<div class="sn-layout"><div class="sn-col">' + card(B.pres) + card(B.aut) + card(B.oss) + '</div>' +
      '<section class="card sn-brain"><h2>Brain Overview</h2>' + brain(B) +
      '<p class="small sn-cap">Schema visto dall\'alto, non anatomico. Sul cervello compaiono solo le misure che hanno un lato. Pressioni, autoregolazione, BIS ed ematochimica sono globali o di un solo punto e stanno nelle schede.</p></section>' +
      '<div class="sn-col">' + card(B.eeg) + card(B.clin) + card(B.dop) + '</div></div>' +
      '<section class="card sn-card sn-sys s-' + B.sis.lv + '"><header><h3>' + esc(B.sis.title) + '</h3><span class="pill ' + PILL[B.sis.lv] + '">' + LVT[B.sis.lv] + '</span></header>' + tiles(B.sis) + evidence(B.sis) + '</section>' +
      '<details class="sn-how small"><summary>Come leggere questa pagina</summary>' +
      '<p><b>Livelli.</b> Attenzione, Controllare e Nota sono quelli di «Da guardare»: la pagina non ha soglie proprie e usa l\'ultimo valore di ogni misura. Il livello di una scheda è il più alto tra le sue righe. «Senza soglia» indica una misura per cui l\'app non ha una regola.</p>' +
      '<p><b>Dati vecchi.</b> Un dato è vecchio quando precede l\'ultima misura del caso di più del tempo impostato per quel tipo di misura (12 ore per GHOST-CAP e per GCS e pupille, 6 per il BIS, 24 per Doppler, ONSD e dati del monitor): è un\'impostazione dell\'app, non una soglia di letteratura. Un valore nella norma ma vecchio è grigio, non verde; uno fuori norma resta colorato e porta l\'età.</p>' +
      '<p><b>Evidenza.</b> Le etichette vengono dalla rassegna di Godoy e coll. (J Crit Care Med 2026;12(4), Figura 4 e Tabella 3; <a href="https://doi.org/10.62838/jccm-2026-0073" target="_blank" rel="noopener">DOI</a>, citazione presa dal PDF: al 21/12/2026 non è ancora su PubMed). <i>Stabilito</i>: RCT o linee guida; <i>osservazionale</i>: studi osservazionali o consenso; <i>non trattato</i>: la rassegna non lo discute (BIS, CO2Rx, LAx, GHOST-CAP). L\'etichetta riguarda l\'uso della misura per guidare la terapia, non la sua accuratezza.</p>' +
      '<p><b>Cosa non fa.</b> Non somma né pesa i parametri: un punteggio complessivo darebbe un\'apparenza di validità che le evidenze non hanno. Il cervello è uno schema: compaiono solo misure con un lato, e il BIS non è sul disegno perché nel caso si salva un solo valore.</p></details>';
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('#tab-sintesi [data-go]'); if (b) BT.showTab(b.dataset.go);
  });
  S.onChange(function () { var p = $('#tab-sintesi'); if (p && !p.hidden) render(); });
  var prev = BT.hooks && BT.hooks.sintesi;
  BT.hooks = BT.hooks || {};
  BT.hooks.sintesi = function () { if (prev) prev(); render(); };
  BT.sintesi = { render: render, build: build, context: context };
})();
