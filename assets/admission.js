/* BrainTrack: quadro d'ingresso del paziente (parametri veri) e scale di gravità calcolate.
   Solo numeri e scelte da elenco, nessun testo libero. I dati restano nel caso selezionato. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function ev(k) { return BT.evBtn(k); }
  var ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  var SB = { e: 'gcs', v: 'gcs', m: 'gcs', marshall: 'marshall', cist: 'rotterdam', hh: 'hh', wfns: 'wfns', mfisher: 'mfisher', ichVol: 'ich', nihss: 'nihss', aspects: 'aspects' };

  /* ---------- scale ---------- */
  function gcsT(a) { return (a.e && a.m) ? a.e + (a.v || 1) + a.m : null; }
  function gcsP(a) {
    var t = gcsT(a); if (t === null || !a.pupL || !a.pupR || a.pupL === 'u' || a.pupR === 'u') return null;
    return t - ((a.pupL === 'n' ? 1 : 0) + (a.pupR === 'n' ? 1 : 0));
  }
  /* Rotterdam CT score (Maas 2005): cisterne basali 0/1/2, shift > 5 mm 1, lesione epidurale presente 0 (assente 1), sangue intraventricolare o SAH traumatica 1, più 1 */
  function rotterdam(a) { if (a.cist === undefined) return null; return a.cist + (a.shift ? 1 : 0) + (a.epi ? 0 : 1) + (a.ivh ? 1 : 0) + 1; }
  /* ICH score (Hemphill 2001): GCS 3–4 = 2, 5–12 = 1, 13–15 = 0; età ≥ 80, volume ≥ 30 cm³, emorragia intraventricolare, sede sottotentoriale = 1 ciascuno */
  function ichScore(a) {
    var g = gcsT(a); if (g === null || a.age === undefined || a.ichVol === undefined) return null;
    return (g <= 4 ? 2 : g <= 12 ? 1 : 0) + (a.age >= 80 ? 1 : 0) + (a.ichVol >= 30 ? 1 : 0) + (a.ichIvh ? 1 : 0) + (a.ichInfra ? 1 : 0);
  }
  function tags(c) {
    var a = (c && c.adm) || {}, o = [], g = gcsT(a), gp = gcsP(a), r = rotterdam(a), ih = ichScore(a);
    var P = { TBI: 'Trauma cranico', SAH: 'Emorragia subaracnoidea', ICH: 'Emorragia intracerebrale', ISC: 'Ictus ischemico', ALT: 'Altro' };
    if (c) o.push(P[c.pathology] || '');
    if (g !== null) o.push('GCS territorio ' + g + (a.tube ? 'T' : ''));
    if (gp !== null) o.push('GCS-P ' + gp);
    if (c && c.pathology === 'TBI') { if (a.marshall) o.push('Marshall ' + ROM[a.marshall - 1]); if (r !== null) o.push('Rotterdam ' + r); }
    if (c && c.pathology === 'SAH') { if (a.hh) o.push('Hunt-Hess ' + a.hh); if (a.wfns) o.push('WFNS ' + a.wfns); if (a.mfisher !== undefined) o.push('Fisher mod. ' + a.mfisher); }
    if (c && c.pathology === 'ICH' && ih !== null) o.push('ICH score ' + ih);
    if (c && c.pathology === 'ISC') { if (a.nihss !== undefined) o.push('NIHSS ' + a.nihss); if (a.aspects !== undefined) o.push('ASPECTS ' + a.aspects); }
    if (a.age !== undefined) o.push(a.age + ' anni');
    return o.filter(Boolean);
  }

  /* ---------- modulo ---------- */
  var NUM = ['age', 'e', 'v', 'm', 'cist', 'marshall', 'hh', 'wfns', 'mfisher', 'ichVol', 'nihss', 'aspects', 'sbpmin', 'spo2min'];
  var BOOL = ['tube', 'shift', 'epi', 'ivh', 'ichIvh', 'ichInfra', 'anticoag', 'hypot', 'hypox'];
  function sel(id, label, evk, opts, v) {
    return '<label class="f-lab"><span class="f-name">' + label + ' ' + ev(evk) + (SB[id] ? BT.scores.btn(SB[id]) : '') + '</span><select id="a-' + id + '"><option value="">non indicato</option>' +
      opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
  }
  function num(id, label, evk, unit, v, min, max) {
    return '<label class="f-lab"><span class="f-name">' + label + ' ' + ev(evk) + (SB[id] ? BT.scores.btn(SB[id]) : '') + '</span><span class="f-in"><input type="number" inputmode="decimal" id="a-' + id + '" min="' + min + '" max="' + max + '" value="' + (v === undefined ? '' : v) + '"><em>' + unit + '</em></span></label>';
  }
  function chk(id, label, v) { return '<label class="f-lab chk"><input type="checkbox" id="a-' + id + '"' + (v ? ' checked' : '') + '> ' + label + '</label>'; }
  function range(a, b) { var o = [], i; for (i = a; i <= b; i++) o.push([i, String(i)]); return o; }

  function render() {
    var host = $('#amm-form'); if (!host) return;
    var c = S.cur();
    if (!c) { host.innerHTML = '<div class="card"><h3>Quadro d\'ingresso del paziente</h3><p class="small">Crea o seleziona un caso nella scheda Trend per inserire i dati d\'ingresso.</p></div>'; return; }
    var a = c.adm || {}, p = c.pathology, h = '';
    h += '<div class="card"><h3>Quadro d\'ingresso · caso ' + c.id + ' ' + ev('sc:ALL') + '</h3><p class="small">Parametri veri del paziente, anonimizzati. I dati si salvano nel caso e compaiono nella Panoramica.</p>';
    h += '<div class="f-grid"><label class="f-lab"><span class="f-name">Patologia</span><select id="a-path">' + [['TBI', 'Trauma cranico'], ['SAH', 'Emorragia subaracnoidea'], ['ICH', 'Emorragia intracerebrale'], ['ISC', 'Ictus ischemico'], ['ALT', 'Altro']].map(function (o) { return '<option value="' + o[0] + '"' + (p === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
      num('age', 'Età', 'design:ident', 'anni', a.age, 0, 110) + sel('sex', 'Sesso', 'design:ident', [['M', 'Maschio'], ['F', 'Femmina']], a.sex) + '</div>';
    h += '<h4 class="sub" style="margin:16px 0 8px">Territorio e ingresso ' + ev('sc:ALL') + '</h4><div class="f-grid">' + sel('e', 'GCS · Occhi (E)', 'gcs', range(1, 4), a.e) + sel('v', 'GCS · Verbale (V)', 'gcs', range(1, 5), a.v) + sel('m', 'GCS · Motoria (M)', 'gcs', range(1, 6), a.m) +
      sel('pupL', 'Pupilla sinistra', 'npi', [['r', 'reattiva'], ['n', 'non reattiva'], ['u', 'non valutata']], a.pupL) + sel('pupR', 'Pupilla destra', 'npi', [['r', 'reattiva'], ['n', 'non reattiva'], ['u', 'non valutata']], a.pupR) +
      num('sbpmin', 'Pressione sistolica minima', 'sc:ALL', 'mmHg', a.sbpmin, 20, 250) + num('spo2min', 'SpO2 minima', 'sc:ALL', '%', a.spo2min, 40, 100) + '</div>' +
      '<div class="f-grid" style="margin-top:10px">' + chk('tube', 'Intubato o sedato (verbale non valutabile: V = 1T)', a.tube) + chk('anticoag', 'Anticoagulanti o antiaggreganti', a.anticoag) + '</div>';
    if (p === 'TBI') h += '<h4 class="sub" style="margin:16px 0 8px">TC e gravità · trauma cranico ' + ev('sc:TBI') + BT.scores.btn('rotterdam') + '</h4><div class="f-grid">' +
      sel('marshall', 'Classificazione di Marshall', 'sc:TBI', ROM.map(function (r, i) { return [i + 1, r]; }), a.marshall) + sel('cist', 'Cisterne basali', 'sc:TBI', [[0, 'normali'], [1, 'compresse'], [2, 'assenti']], a.cist) + '</div><div class="f-grid" style="margin-top:8px">' +
      chk('shift', 'Spostamento della linea mediana > 5 mm', a.shift) + chk('epi', 'Lesione epidurale presente', a.epi) + chk('ivh', 'Sangue intraventricolare o SAH traumatica', a.ivh) + '</div>';
    if (p === 'SAH') h += '<h4 class="sub" style="margin:16px 0 8px">Gravità · emorragia subaracnoidea ' + ev('sc:SAH') + '</h4><div class="f-grid">' + sel('hh', 'Hunt-Hess', 'sc:SAH', range(1, 5), a.hh) + sel('wfns', 'WFNS', 'sc:SAH', range(1, 5), a.wfns) + sel('mfisher', 'Fisher modificato', 'sc:SAH', range(0, 4), a.mfisher) + '</div>';
    if (p === 'ICH') h += '<h4 class="sub" style="margin:16px 0 8px">ICH score · emorragia intracerebrale ' + ev('sc:ICH') + BT.scores.btn('ich') + '</h4><div class="f-grid">' + num('ichVol', 'Volume (ABC/2)', 'sc:ICH', 'cm³', a.ichVol, 0, 400) + '</div><div class="f-grid" style="margin-top:8px">' + chk('ichIvh', 'Emorragia intraventricolare', a.ichIvh) + chk('ichInfra', 'Sede sottotentoriale', a.ichInfra) + '</div>';
    if (p === 'ISC') h += '<h4 class="sub" style="margin:16px 0 8px">Gravità · ictus ischemico ' + ev('sc:ISC') + '</h4><div class="f-grid">' + num('nihss', 'NIHSS', 'sc:ISC', '0–42', a.nihss, 0, 42) + num('aspects', 'ASPECTS', 'sc:ISC', '0–10', a.aspects, 0, 10) + '</div>';
    h += '<div class="f-derived" id="a-derived"></div><div class="f-act"><button class="btn primary" id="a-save">Salva quadro d\'ingresso</button><span class="f-msg" id="a-msg" role="status"></span></div></div>';
    host.innerHTML = h;
    host.querySelectorAll('input,select').forEach(function (i) { i.addEventListener('input', derived); i.addEventListener('change', derived); });
    $('#a-save').onclick = save; derived();
  }
  function read() {
    var a = {};
    NUM.forEach(function (k) { var el = document.getElementById('a-' + k); if (el && el.value !== '') { var x = Number(el.value); if (isFinite(x)) a[k] = x; } });
    BOOL.forEach(function (k) { var el = document.getElementById('a-' + k); if (el && el.type === 'checkbox') a[k] = el.checked; });
    ['pupL', 'pupR', 'sex'].forEach(function (k) { var el = document.getElementById('a-' + k); if (el && el.value) a[k] = el.value; });
    a.tube = !!a.tube; if (a.tube && a.v === undefined) a.v = 1;
    return a;
  }
  function derived() {
    var a = read(), c = S.cur(), pseudo = { pathology: ($('#a-path') || {}).value || (c && c.pathology), adm: a };
    $('#a-derived').innerHTML = tags(pseudo).length ? 'Calcolato: <b>' + tags(pseudo).join(' · ') + '</b>' : '';
  }
  function save() {
    var c = S.cur(); if (!c) return;
    var a = read(), path = $('#a-path').value;
    var lim = { age: [0, 110], e: [1, 4], v: [1, 5], m: [1, 6], sbpmin: [20, 250], spo2min: [40, 100], ichVol: [0, 400], nihss: [0, 42], aspects: [0, 10] };
    for (var k in lim) if (a[k] !== undefined && (a[k] < lim[k][0] || a[k] > lim[k][1])) { $('#a-msg').textContent = k + ': valore fuori dall\'intervallo plausibile.'; $('#a-msg').className = 'f-msg bad'; return; }
    S.setAdm(path, a);
    $('#a-msg').textContent = 'Quadro d\'ingresso salvato.'; $('#a-msg').className = 'f-msg';
    if (BT.trend) BT.trend.render();
    render(); var m = $('#a-msg'); if (m) m.innerHTML = 'Quadro d\'ingresso salvato. <button class="btn primary" data-tab="trend" data-kind="ghost" style="margin-left:8px">Continua: inserisci le prime misure →</button>';
  }
  BT.adm = { tags: tags, gcsT: gcsT, gcsP: gcsP, rotterdam: rotterdam, ichScore: ichScore, render: render, NUM: NUM, BOOL: BOOL };
  BT.hooks = BT.hooks || {}; BT.hooks.ammissione = render;
})();
