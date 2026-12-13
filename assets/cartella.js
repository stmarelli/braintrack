/* BrainTrack: importazione dall'export della cartella clinica (Margherita3, file Excel «BrainTrack_parametri»).
   Il file si legge nel browser, non viene inviato da nessuna parte. Dall'anagrafica non resta nulla: nel caso entrano solo
   giornata di ricovero e ora (nessuna data di calendario, nessun codice di cartella, nessun nome di operatore).
   1. Trend: emogasanalisi arteriosa e sodio/glicemia sierici → GHOST-CAP; ultimi valori di GCS, NPi, SpO2, RASS, BIS e Doppler.
   2. TIL: proposta per giornata da prescrizioni, PaCO2, drenaggio liquorale e procedure; si salva solo premendo il pulsante.
      Il fluid loading non si decide: se nel file ci sono boli di liquidi la giornata resta «da ricontrollare». */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function nf(v, d) { return Number(v).toFixed(d === undefined ? 1 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- lettura del file xlsx: è un archivio zip con file XML; niente librerie ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function unzip(buf) {
    var b = new Uint8Array(buf), e = -1, i, td = new TextDecoder('utf-8'), out = {};
    for (i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Il file non è un Excel (.xlsx).');
    var n = u16(b, e + 10), p = u32(b, e + 16);
    for (i = 0; i < n && u32(b, p) === 0x02014b50; i++) {                       // elenco centrale: nome, metodo, dimensione, posizione
      var nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42), cs = u32(b, p + 20);
      var ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28);
      out[td.decode(b.subarray(p + 46, p + 46 + nl))] = { m: u16(b, p + 10), d: b.subarray(ds, ds + cs) };
      p += 46 + nl + el + cl;
    }
    return out;
  }
  function inflate(ent) {
    if (ent.m === 0) return Promise.resolve(ent.d);
    if (ent.m !== 8) return Promise.reject(new Error('Compressione del file non supportata.'));
    if (!window.DecompressionStream) return Promise.reject(new Error('Questo browser non sa aprire i file Excel: aggiornalo oppure usa un altro browser.'));
    return new Response(new Blob([ent.d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().then(function (a) { return new Uint8Array(a); });
  }
  function xml(u8) {
    var d = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(u8), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('Il file Excel non è leggibile.');
    return d;
  }
  function tags(n, name) { return Array.prototype.slice.call(n.getElementsByTagNameNS('*', name)); }   // qualunque prefisso (il file di Margherita3 usa «x:»)
  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref)[1], n = 0, i; for (i = 0; i < m.length; i++) n = n * 26 + m.charCodeAt(i) - 64; return n - 1; }
  function sheetRows(doc, sst) {
    return tags(doc, 'row').map(function (r) {
      var row = [];
      tags(r, 'c').forEach(function (c) {
        var t = c.getAttribute('t'), vn = tags(c, 'v')[0], v = vn ? vn.textContent : null, x;
        if (t === 's') x = v === null ? null : sst[+v];
        else if (t === 'inlineStr') x = tags(c, 't').map(function (q) { return q.textContent; }).join('');
        else if (t === 'str') x = v;
        else if (t === 'b') x = v === '1';
        else if (t === 'e') x = null;
        else x = v === null || v === '' ? null : Number(v);
        row[colIdx(c.getAttribute('r'))] = x === undefined ? null : x;
      });
      return row;
    });
  }
  function table(rows) {                                                         // prima riga = intestazioni → un oggetto per riga
    var hd = rows[0] || [], out = [], i;
    for (i = 1; i < rows.length; i++) {
      var o = {}, any = false;
      hd.forEach(function (h, j) { if (h !== null && h !== undefined) { var x = rows[i][j]; o[String(h)] = x === undefined ? null : x; if (x !== null && x !== undefined) any = true; } });
      if (any) out.push(o);
    }
    return out;
  }
  function readBook(buf) {
    var z = unzip(buf), NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    function need(n) { if (!z[n]) throw new Error('Il file Excel è incompleto (manca ' + n + ').'); return inflate(z[n]).then(xml); }
    return Promise.all([need('xl/workbook.xml'), need('xl/_rels/workbook.xml.rels'), z['xl/sharedStrings.xml'] ? need('xl/sharedStrings.xml') : Promise.resolve(null)]).then(function (a) {
      var rel = {}, sst = a[2] ? tags(a[2], 'si').map(function (si) { return tags(si, 't').map(function (q) { return q.textContent; }).join(''); }) : [];
      tags(a[1], 'Relationship').forEach(function (r) { var tg = r.getAttribute('Target'); rel[r.getAttribute('Id')] = tg.charAt(0) === '/' ? tg.slice(1) : 'xl/' + tg; });
      var sheets = tags(a[0], 'sheet').map(function (s) { return { name: s.getAttribute('name'), path: rel[s.getAttributeNS(NS_R, 'id')] }; });
      return Promise.all(sheets.map(function (s) { return need(s.path).then(function (d) { return table(sheetRows(d, sst)); }); })).then(function (tabs) {
        var bk = {}; sheets.forEach(function (s, i) { bk[s.name] = tabs[i]; }); return bk;
      });
    });
  }

  /* ---------- tempo: tutto in minuti «da orologio»; la giornata 1 è il giorno dell'ingresso in reparto ---------- */
  function when(v) {                                                             // numero seriale di Excel, oppure testo AAAA-MM-GG hh:mm o GG/MM/AAAA hh:mm
    if (v === null || v === undefined || v === '') return null;
    var m;
    if (typeof v === 'number') return v > 20000 && v < 90000 ? Math.floor(Math.round((v - 25569) * 86400) / 60) : null;   // 25569 = 1/1/1970 per Excel
    if ((m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/.exec(v))) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 6e4;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]+(\d{1,2}):(\d{2})/.exec(v))) return Date.UTC(+m[3], m[2] - 1, +m[1], +m[4], +m[5]) / 6e4;
    return null;
  }
  function num(x) { if (typeof x === 'number') return isFinite(x) ? x : null; if (x === null || x === undefined) return null; var s = String(x).trim().replace(',', '.'); return s !== '' && isFinite(+s) ? +s : null; }
  function lead(x) { var m = /^\s*([-+−]?\d+)(?![\d.,])/.exec(String(x)); return m ? +m[1].replace('−', '-') : null; }

  /* testi di GCS e RASS → numeri (la cartella scrive le descrizioni; se un testo non si riconosce il valore non viene importato) */
  function gcsE(x) { var l = lead(x), t = String(x).toLowerCase(); if (l !== null) return l; return /nessuna|assent/.test(t) ? 1 : /dolor/.test(t) ? 2 : /voce|verbal|chiamat|comand/.test(t) ? 3 : /spontane/.test(t) ? 4 : null; }
  function gcsV(x) { var l = lead(x), t = String(x).toLowerCase(); if (l !== null) return l; return /nessuna|assent|intubat/.test(t) ? 1 : /incomprensib|suoni|lament/.test(t) ? 2 : /inappropriat|parole|inadegua/.test(t) ? 3 : /confus|disorient/.test(t) ? 4 : /orientat|appropriat|normale/.test(t) ? 5 : null; }
  function gcsM(x) { var l = lead(x), t = String(x).toLowerCase(); if (l !== null) return l; return /nessuna|assent/.test(t) ? 1 : /estens|decerebr/.test(t) ? 2 : /anomal|decortic/.test(t) ? 3 : /ritiro|retrazion|flession/.test(t) ? 4 : /localizz/.test(t) ? 5 : /obbed|ubbid|comand|esegue/.test(t) ? 6 : null; }
  function rass(x) {
    var l = lead(x), t = String(x).toLowerCase(); if (l !== null) return l;
    return /non risvegl|non rispond/.test(t) ? -5 : /profond/.test(t) ? -4 : /moderat/.test(t) ? -3 : /lieve|leggera/.test(t) ? -2 : /sonnolent/.test(t) ? -1 : /vigile|calm|sveglio/.test(t) ? 0 :
      /irrequiet/.test(t) ? 1 : /molto agitat/.test(t) ? 3 : /agitat/.test(t) ? 2 : /combattiv/.test(t) ? 4 : null;
  }
  /* parametri dell'ultimo valore nel foglio «Sintesi ricoveri»: [tipo di misura, campo, lato, conversione] */
  var PARAM = {
    'ACM dx vel sistolica': ['tcd', 'vs', 'dx'], 'ACM dx vel diastolica': ['tcd', 'vd', 'dx'], 'ACM dx vel media': ['tcd', 'vm', 'dx'],
    'ACM sin vel sistolica': ['tcd', 'vs', 'sx'], 'ACM sin vel diastolica': ['tcd', 'vd', 'sx'], 'ACM sin vel media': ['tcd', 'vm', 'sx'],
    'GCS O': ['gcs', 'e', null, gcsE], 'GCS V': ['gcs', 'v', null, gcsV], 'GCS M': ['gcs', 'm', null, gcsM], 'NPi dx': ['gcs', 'npiR'], 'NPi sx': ['gcs', 'npiL'],
    'SpO2': ['ghost', 'spo2'], 'RASS valutazione della sedazione': ['ghost', 'rass', null, rass], 'BIS': ['bis', 'bis']
  };
  var DVE = 'DVE progressiva totale giornaliera';
  var KN = { ghost: 'GHOST-CAP', gcs: 'GCS e pupille', bis: 'BIS', tcd: 'Doppler' };

  /* ---------- farmaci → voci del TIL ---------- */
  var SED = /PROPOFOL|MIDAZOLAM|DEXMEDETOMIDINA|REMIFENTANIL|FENTANIL|SUFENTANIL|KETAMINA/, BARB = /TIOPENTALE|PENTOBARBITAL/, VASO = /ADRENALINA|VASOPRESSINA|FENILEFRINA|DOPAMINA|EFEDRINA/;
  var FLUID = /RINGER|REID|ELETT|FISIOLOGIC|POLIGELINA|EMAGEL|ALBUMIN|GELOFUSIN|VOLUVEN|AMIDO|PLASMA-?LYTE|ISOLYTE|0[.,]9 ?%/;
  function hyper(r) {                                                            // soluzione salina al 3% o più, oppure scritta «ipertonica»
    var t = (String(r['Prodotto'] || '') + ' ' + String(r['Principio attivo'] || '') + ' ' + String(r['Prescrizione testuale'] || '')).toUpperCase(), m;
    if (!/SODIO CLORURO|NACL|IPERTONIC/.test(t)) return null;
    m = /(?:SODIO CLORURO|NACL)\D{0,20}(\d+(?:[.,]\d+)?)\s*%/.exec(t) || /(\d+(?:[.,]\d+)?)\s*%\s*(?:DI\s*)?(?:SODIO CLORURO|NACL)/.exec(t);
    var p = m ? +m[1].replace(',', '.') : null;
    return (p !== null ? p >= 3 : /IPERTONIC/.test(t)) ? { pct: p } : null;
  }
  function med(a) { var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function uTxt(u) { return String(u || '').replace('mcg', 'µg').replace('Kg', 'kg'); }
  var BIT = { pos: 0, sedL: 1, sedH: 2, drL: 3, flu: 4, vaso: 5, hcL: 6, manL: 7, hypL: 8, drH: 9, hcM: 10, manH: 11, hypH: 12, barb: 14, hcS: 15, dc: 18 };

  /* ---------- da file a misure e proposta di TIL ---------- */
  function build(bk, sel, anchor) {
    var A = bk['Sintesi ricoveri'] || [], row = A[sel];
    if (!row) return { err: 'Nel file non c\'è nessun ricovero.' };
    var id = String(row['#'] !== null && row['#'] !== undefined ? row['#'] : sel + 1);
    function mine(n) { return (bk[n] || []).filter(function (r) { return String(r['Identificativo ricovero']) === id; }); }
    var labs = mine('Esami di laboratorio'), rx = mine('Prescrizioni'), proc = mine('Procedure');
    var P = {}, all = [];
    Object.keys(row).forEach(function (h) { var m = /^Ultimo parametro (.+)$/.exec(h); if (m) { P[m[1]] = { x: row[h], mn: when(row['Data e ora del ultimo parametro ' + m[1]]) }; if (P[m[1]].mn !== null && P[m[1]].x !== null && P[m[1]].x !== '') all.push(P[m[1]].mn); } });
    labs.forEach(function (r) { var m = when(r['Data e ora']); if (m !== null) all.push(m); });
    rx.forEach(function (r) { var a = when(r['Data inizio prescrizione']), b = when(r['Data fine prescrizione']); if (a !== null) all.push(a); if (b !== null) all.push(b); });
    proc.forEach(function (r) { var m = when(r['Data e ora esecuzione']); if (m !== null) all.push(m); });
    if (!all.length) return { err: 'Nel file non ci sono misure con data e ora per questo ricovero.' };
    var tFirst = Math.min.apply(null, all), tEnd = Math.max.apply(null, all);
    var cand = { reparto: [['reparto', when(row['Data ingresso reparto'])], ['ospedale', when(row['Data ingresso ospedale'])]], ospedale: [['ospedale', when(row['Data ingresso ospedale'])], ['reparto', when(row['Data ingresso reparto'])]], primo: [] }[anchor] || [];
    cand.push(['primo', tFirst]);
    var used = cand.filter(function (c) { return c[1] !== null; })[0], a0 = Math.floor(used[1] / 1440) * 1440;
    function dayN(mn) { return Math.floor((mn - a0) / 1440) + 1; }
    function hm(mn) { var m = ((mn - a0) % 1440 + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
    function T(mn) { var d = dayN(mn); return d >= 1 && d <= 99 ? { d: d, t: S.mk(d, hm(mn)) } : null; }

    var E = {}, pre = 0, unknown = [], bad = [], pc = {};   // pc: PaCO2 dell'emogas arteriosa per giornata
    function put(kind, tm, f, x, side) { var k = kind + '|' + (side || '') + '|' + tm.t, e = E[k] || (E[k] = { k: kind, t: tm.t, side: side, v: {} }); if (e.v[f] === undefined) e.v[f] = x; }
    var LAB = { 'Na-Gas': 'na', 'GLUC': 'glu', 'Hb': 'hb', 'pO2': 'pao2', 'pCO2': 'paco2' }, SER = { 'S-Sodio': 'na', 'S-Glucosio': 'glu' };
    [0, 1].forEach(function (pass) {                                             // prima l'emogasanalisi arteriosa, poi il sierico (se coincidono vale l'emogas)
      labs.forEach(function (r) {
        var f = pass === 0 ? (/^aSg-Emogasanalisi/.test(r['Esame']) ? LAB[String(r['Codice esito'])] : null) : SER[String(r['Esame'])];
        if (!f) return;
        var x = num(r['Valore numerico']), mn = when(r['Data e ora']); if (x === null || mn === null) return;
        var tm = T(mn); if (!tm) { pre++; return; }
        if (f === 'paco2' && pass === 0 && x >= 10 && x <= 120) (pc[tm.d] = pc[tm.d] || []).push(x);
        put('ghost', tm, f, x);
      });
    });
    Object.keys(P).forEach(function (name) {
      var d = P[name], def = PARAM[name];
      if (name === DVE || d.x === null || d.x === undefined || d.x === '') return;
      if (!def) { unknown.push(name); return; }
      var x = def[3] ? def[3](d.x) : num(d.x);
      if (x === null) { bad.push(name + ': «' + String(d.x).slice(0, 40) + '» non riconosciuto'); return; }
      var tm = d.mn === null ? null : T(d.mn); if (!tm) { pre++; return; }
      put(def[0], tm, def[1], x, def[2]);
    });
    var ents = [];
    Object.keys(E).sort().forEach(function (k) {
      var e = E[k], okv = {}, r;
      if (e.k === 'tcd') { r = S.validate('tcd', e.t, e.v, { side: e.side, vessel: 'ACM' }); if (r.ok) ents.push({ t: e.t, k: 'tcd', v: r.v }); else bad.push(r.err); return; }
      Object.keys(e.v).forEach(function (f) { var one = {}; one[f] = e.v[f]; r = S.validate(e.k, e.t, one); if (r.ok) okv[f] = e.v[f]; else bad.push(r.err); });
      if (Object.keys(okv).length) { r = S.validate(e.k, e.t, okv); if (r.ok) ents.push({ t: e.t, k: e.k, v: r.v }); }
    });
    var counts = {}; ents.forEach(function (e) { counts[e.k] = (counts[e.k] || 0) + 1; });

    /* TIL: per giornata, da prescrizioni (peso letto dalle prescrizioni), PaCO2, drenaggio liquorale e procedure */
    var weight = null; rx.forEach(function (r) { var w = num(r['Peso paziente in kg']); if (weight === null && w !== null && w > 20) weight = w; });
    var D = {};
    function day(d) { return D[d] || (D[d] = { sed: false, barb: false, vaso: false, mann: false, mannG: 0, mannMax: 0, mannUnk: false, hyp: false, hypG: 0, hypUnk: false, fl: 0, dose: {} }); }
    rx.forEach(function (r) {
      var nm = String(r['Principio attivo'] || r['Prodotto'] || '').toUpperCase(), via = String(r['Via di somministrazione'] || ''), du = String(r['Dose- UdM'] || '').toLowerCase(), dose = num(r['Dose']);
      var s = when(r['Data inizio prescrizione']), e = when(r['Data fine prescrizione']); if (s === null) return;
      if (e === null) e = tEnd; if (e < s) e = s;
      var infus = /infusion/i.test(via), d, d0 = dayN(s), d1 = dayN(e > s ? e - 1 : e), hy = hyper(r);
      if (infus && (SED.test(nm) || BARB.test(nm) || VASO.test(nm))) {
        for (d = Math.max(1, d0); d <= Math.min(99, d1); d++) {
          var o = day(d); if (SED.test(nm)) o.sed = true; if (BARB.test(nm)) o.barb = true; if (VASO.test(nm)) o.vaso = true;
          var dg = num(r['Dosaggio']); if (dg !== null) { var q = o.dose[nm.toLowerCase()] || (o.dose[nm.toLowerCase()] = { x: 0, u: r['Dosaggio - UdM'] }); if (dg > q.x) { q.x = dg; q.u = r['Dosaggio - UdM']; } }
        }
        return;
      }
      if (d0 < 1 || d0 > 99) return;
      if (/MANNITOLO/.test(nm)) { var m = day(d0); m.mann = true; var g = du === 'g' ? dose : du === 'mg' ? (dose === null ? null : dose / 1000) : null; if (g !== null) m.mannG += g; else if (du === 'ml' && dose !== null) m.mannMax += dose * 0.25; else m.mannUnk = true; }   // in ml: al massimo 0,25 g/mL
      else if (hy) { var h = day(d0); h.hyp = true; var gh = du === 'ml' && hy.pct !== null && dose !== null ? dose * hy.pct / 100 : du === 'g' ? dose : null; if (gh === null) h.hypUnk = true; else h.hypG += gh; }
      else if (/bolo/i.test(via) && du === 'ml' && dose !== null && dose >= 200 && FLUID.test(String(r['Prodotto'] || '') + ' ' + nm)) day(d0).fl++;
    });
    var dve = P[DVE], dveV = dve ? num(dve.x) : null, dveDay = dve && dve.mn !== null ? dayN(dve.mn) : null;
    var dc = null, other = [];
    proc.forEach(function (r) {
      var t = (String(r['Procedura'] || '') + ' ' + String(r['Procedure aggiuntive'] || '')).toUpperCase(), mn = when(r['Data e ora esecuzione']);
      if (/CRANIECTOMI/.test(t)) { var d = mn === null ? 1 : Math.max(1, dayN(mn)); if (dc === null || d < dc) dc = d; }
      else if (r['Procedura'] && other.indexOf(String(r['Procedura']).slice(0, 60)) < 0) other.push(String(r['Procedura']).slice(0, 60));
    });
    var d0 = Math.max(1, dayN(tFirst)), d1 = Math.min(99, dayN(tEnd)), dT = d1, til = [];
    if (dT > d0 && tEnd - (a0 + (dT - 1) * 1440) < 60) dT--;                     // l'ultima giornata ha solo qualche minuto di dati: niente proposta
    for (var d = d0; d <= dT; d++) {
      var o = D[d] || day(d), mask = 1 << BIT.pos, r = 0, notes = [], names = [];
      if (o.sed) mask |= 1 << BIT.sedL; if (o.barb) { mask |= 1 << BIT.barb; notes.push('barbiturico in infusione: confermare la soppressione metabolica'); }
      if (o.vaso) mask |= 1 << BIT.vaso;
      Object.keys(o.dose).forEach(function (n) { names.push(n.toLowerCase() + ' ' + nf(o.dose[n].x, o.dose[n].x < 1 ? 2 : 1).replace(/,?0+$/, '') + ' ' + uTxt(o.dose[n].u)); });
      if (names.length) notes.push('dosi massime: ' + names.join(' · ') + ' (se la sedazione è più alta per controllare l\'ICP, spuntala tu)');
      if (o.mann) {
        if (o.mannUnk || weight === null) { mask |= 1 << BIT.manL; r |= 2; }
        else if (o.mannG / weight > 2) mask |= 1 << BIT.manH;
        else { mask |= 1 << BIT.manL; if ((o.mannG + o.mannMax) / weight > 2) r |= 2; }     // sotto 2 g/kg anche con la concentrazione più alta: nessun dubbio
      }
      if (o.hyp) { if (!o.hypUnk && weight !== null) mask |= 1 << (o.hypG / weight > 0.3 ? BIT.hypH : BIT.hypL); else { mask |= 1 << BIT.hypL; r |= 2; } }
      if (o.fl) { r |= 1; notes.push(o.fl + (o.fl === 1 ? ' bolo di liquidi' : ' boli di liquidi') + ' nel file: fluid loading lasciato non spuntato'); }
      if (dveDay === d && dveV !== null && dveV > 0) { mask |= 1 << (dveV >= 120 ? BIT.drH : BIT.drL); notes.push('drenaggio liquorale ' + nf(dveV, 0) + ' mL (ultimo valore del file' + (dve.mn !== null ? ' alle ' + hm(dve.mn) : '') + ')'); }
      if (pc[d]) {                                                             // mediana del giorno: un solo valore basso non basta
        var pm = med(pc[d]);
        if (pm < 30) { mask |= 1 << BIT.hcS; notes.push('PaCO2 mediana ' + nf(pm, 0) + ': ipocapnia intensa (da confermare che sia voluta)'); }
        else if (pm < 35) { mask |= 1 << BIT.hcM; notes.push('PaCO2 mediana ' + nf(pm, 0) + ': ipocapnia moderata (da confermare che sia voluta)'); }
        else if (pm < 40) notes.push('PaCO2 mediana ' + nf(pm, 0) + ': ipocapnia lieve non spuntata (35–40 è anche l\'obiettivo abituale)');
      }
      if (dc !== null && d >= dc) { mask |= 1 << BIT.dc; if (d === dc) notes.push('craniectomia decompressiva tra le procedure'); }
      til.push({ day: d, mask: mask, tilb: BT.til.tilb(mask), tilr: r, notes: notes, have: false });
    }
    return { id: id, anchor: anchor, how: used[0], ents: ents, counts: counts, pre: pre, unknown: unknown, bad: bad, til: til, weight: weight, other: other,
      d0: d0, d1: d1, adm: A.map(function (a, i) { return 'Ricovero ' + (a['#'] !== null && a['#'] !== undefined ? a['#'] : i + 1) + (a['Nome diagnosi principale'] ? ' · ' + String(a['Nome diagnosi principale']).slice(0, 40) : '') + (num(a['Durata ricovero (in ore)']) !== null ? ' · ' + nf(num(a['Durata ricovero (in ore)']) / 24, 1) + ' giorni' : ''); }) };
  }

  /* ---------- scheda nella pagina Trend ---------- */
  var st = { bk: null, sel: 0, anchor: 'reparto', res: null, msg: '', err: '' };
  function key(e) { return e.k + '|' + e.t + '|' + (e.v.side || ''); }
  function fresh(res) {
    var c = S.cur(), have = {}; if (!c || !res) return { add: [], old: 0, tilAdd: 0, tilOld: 0 };
    c.entries.forEach(function (e) { have[key(e)] = 1; });
    var add = res.ents.filter(function (e) { return !have[key(e)]; });
    res.til.forEach(function (d) { d.have = !!BT.til.dayEntry(d.day); });
    return { add: add, old: res.ents.length - add.length, tilAdd: res.til.filter(function (d) { return !d.have; }).length, tilOld: res.til.filter(function (d) { return d.have; }).length };
  }
  function itemsOf(mask) { return BT.til.ITEMS.filter(function (it, i) { return mask & (1 << i); }).map(function (it) { return it.t.split(' (')[0].split(':')[0]; }); }
  function render() {
    var host = $('#cart'); if (!host) return;
    var c = S.cur(), res = st.res, f = res && !res.err ? fresh(res) : null;
    var h = '<h3>Importa dalla cartella clinica (Margherita3)</h3>' +
      '<p class="small">Carica il file Excel esportato da Margherita3 («BrainTrack_parametri»). Si legge in questo browser e non viene inviato da nessuna parte. Dall\'anagrafica non resta nulla: né nomi, né date di calendario, né codici di cartella, né nomi di operatori. Nel caso entrano solo giornata di ricovero e ora.</p>' +
      '<div class="f-act"><label class="btn file">Scegli il file .xlsx<input type="file" id="cart-f" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>' +
      (c ? '<span class="small">I dati vanno nel caso <b>' + esc(c.id) + '</b>.</span>' : '<span class="small">Crea o scegli prima un caso: i dati vanno nel caso aperto.</span>') + '</div>';
    if (st.err) h += '<p class="f-msg bad" role="status">' + esc(st.err) + '</p>';
    if (res && res.err) h += '<p class="f-msg bad" role="status">' + esc(res.err) + '</p>';
    if (res && !res.err) {
      var adm = st.bk['Sintesi ricoveri'];
      h += '<div class="f-top">' + (adm.length > 1 ? '<label class="f-lab">Ricovero nel file<select id="cart-sel">' + res.adm.map(function (n, i) { return '<option value="' + i + '"' + (i === st.sel ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' : '') +
        '<label class="f-lab">Giornata 1 =<select id="cart-anc">' + [['reparto', 'giorno di ingresso in reparto'], ['ospedale', 'giorno di ingresso in ospedale'], ['primo', 'giorno del primo dato del file']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === st.anchor ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>';
      if (res.how !== st.anchor) h += '<p class="small">Nel file manca la data scelta: la giornata 1 è il ' + (res.how === 'reparto' ? 'giorno di ingresso in reparto' : res.how === 'ospedale' ? 'giorno di ingresso in ospedale' : 'giorno del primo dato del file') + '.</p>';
      var parts = Object.keys(res.counts).map(function (k) { return KN[k] + ' ' + res.counts[k]; });
      h += '<p class="small"><b>Il file copre le giornate G' + res.d0 + '–G' + res.d1 + '.</b> Trend: ' + (res.ents.length ? res.ents.length + ' misure (' + parts.join(' · ') + ')' : 'nessuna misura riconosciuta') +
        (f && f.old ? ', di cui ' + f.old + ' già presenti nel caso (non si duplicano)' : '') + '. Emogasanalisi arteriose e sodio/glicemia sierici vanno in GHOST-CAP; di GCS, NPi, SpO2, RASS, BIS e Doppler il file ha solo l\'ultimo valore.</p>';
      if (res.pre) h += '<p class="small">Scartati ' + res.pre + ' valori precedenti al giorno 1.</p>';
      if (res.unknown.length) h += '<p class="small">Parametri del file che l\'app non usa: ' + esc(res.unknown.join(', ')) + '.</p>';
      if (res.bad.length) h += '<p class="note">Valori non importati: ' + res.bad.slice(0, 6).map(esc).join(' · ') + (res.bad.length > 6 ? ' · …' : '') + '</p>';
      h += '<div class="f-act"><button class="btn primary" id="cart-do"' + (c && f.add.length ? '' : ' disabled') + '>Importa ' + (f ? f.add.length : 0) + ' misure nei trend</button></div>';
      h += '<h4 style="margin-top:14px">TIL proposto per giornata ' + BT.evBtn('til') + '</h4>';
      if (!res.til.length) h += '<p class="small">Nessuna giornata da proporre.</p>';
      else {
        h += '<div class="reg-w"><table class="reg"><thead><tr><th>Giornata</th><th>TIL Basic</th><th>Terapie</th><th>Note</th></tr></thead><tbody>' + res.til.map(function (d) {
          return '<tr><td class="mono">G' + d.day + '</td><td class="mono"><b>' + d.tilb + '</b></td><td class="small">' + esc(itemsOf(d.mask).join(' · ')) + '</td><td class="small">' +
            (d.have ? '<b>già compilato: non viene toccato</b>' : (d.tilr ? '<span class="pill warn">da ricontrollare</span> ' + BT.til.rWhy(d.tilr).map(esc).join(' ') + '<br>' : '') + d.notes.map(function (n) { return esc(n.charAt(0).toUpperCase() + n.slice(1)); }).join('<br>')) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
        h += '<p class="small">La posizione è sempre spuntata. Dal file non si deducono: sedazione ad alta dose, fluid loading, raffreddamento o ipotermia, intervento intracranico urgente. ' + (res.weight !== null ? 'Peso letto dalle prescrizioni: ' + nf(res.weight, 0) + ' kg.' : 'Il peso non è nelle prescrizioni: le dosi di mannitolo e ipertonica per kg non si calcolano.') +
          (res.other.length ? ' Altre procedure nel file (non usate): ' + esc(res.other.slice(0, 5).join(', ')) + '.' : '') + '</p>';
        h += '<div class="f-act"><button class="btn primary" id="cart-til"' + (c && f.tilAdd ? '' : ' disabled') + '>Salva il TIL di ' + (f ? f.tilAdd : 0) + (f && f.tilAdd === 1 ? ' giornata' : ' giornate') + '</button><span class="small">Salva solo i giorni senza TIL; le giornate «da ricontrollare» restano segnalate nella scheda TIL finché non le salvi tu.</span></div>';
      }
    }
    if (st.msg) h += '<p class="f-msg" role="status">' + esc(st.msg) + '</p>';
    host.innerHTML = h;
    var fi = $('#cart-f'); if (fi) fi.onchange = function () { read(this.files[0]); this.value = ''; };
    var s1 = $('#cart-sel'); if (s1) s1.onchange = function () { st.sel = +this.value; st.msg = ''; compute(); render(); };
    var s2 = $('#cart-anc'); if (s2) s2.onchange = function () { st.anchor = this.value; st.msg = ''; compute(); render(); };
    var b1 = $('#cart-do'); if (b1) b1.onclick = importMeasures;
    var b2 = $('#cart-til'); if (b2) b2.onclick = saveTil;
  }
  function compute() { try { st.res = build(st.bk, st.sel, st.anchor); } catch (e) { st.res = { err: 'Non riesco a leggere il file: ' + e.message }; } }
  function read(file) {
    st.err = st.msg = ''; st.res = null; st.bk = null; if (!file) { render(); return Promise.resolve(); }
    return file.arrayBuffer().then(readBook).then(function (bk) {
      if (!bk['Sintesi ricoveri']) throw new Error('Questo file non sembra l\'export di Margherita3: manca il foglio «Sintesi ricoveri».');
      st.bk = bk; st.sel = 0; compute();
    }).catch(function (e) { st.bk = null; st.res = null; st.err = e.message; }).then(render);
  }
  function importMeasures() {
    var c = S.cur(), res = st.res; if (!c || !res || res.err) return 0;
    var f = fresh(res); if (!f.add.length) { st.msg = 'Le misure del file erano già tutte nel caso: non è stato aggiunto nulla.'; render(); return 0; }
    S.replaceEntries([], f.add);
    st.msg = 'Aggiunte ' + f.add.length + ' misure al caso ' + c.id + '.';
    if (BT.trend) BT.trend.render(); render(); return f.add.length;
  }
  function saveTil() {
    var c = S.cur(), res = st.res; if (!c || !res || res.err) return 0;
    var add = [], n = 0; fresh(res);
    res.til.forEach(function (d) {
      if (d.have) return;
      var t = S.mk(d.day, '12:00'), raw = { tilb: d.tilb, tilm: d.mask }; if (d.tilr) raw.tilr = d.tilr;
      var r = S.validate('til', t, raw); if (r.ok) add.push({ t: t, k: 'til', v: r.v });
    });
    if (!add.length) { st.msg = 'Tutte le giornate avevano già un TIL: non è stato salvato nulla.'; render(); return 0; }
    S.replaceEntries([], add);
    var fl = add.filter(function (a) { return a.v.tilr; }).length;
    st.msg = 'Salvato il TIL di ' + add.length + ' giornate' + (fl ? '; ' + fl + ' da ricontrollare nella scheda TIL' : '') + '.';
    if (BT.til) BT.til.render(); if (BT.trend) BT.trend.render(); render(); return add.length;
  }
  S.onChange(function () { if (!$('#tab-trend').hidden) render(); });
  render();
  BT.cartella = { readBook: readBook, build: build, when: when, state: st, read: read, importMeasures: importMeasures, saveTil: saveTil, render: render, hyper: hyper, gcsM: gcsM, rass: rass };
})();
