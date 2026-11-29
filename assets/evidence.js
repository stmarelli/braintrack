/* BrainTrack: letteratura collegata a ogni elemento dell'app.
   Il pulsante «i» apre un pannello con metodica di misurazione, cut-off ed evidenza, con i riferimenti (PubMed e DOI). */
(function () {
  window.BT = window.BT || {};
  var REFS = BT.REFS, LIT = BT.LIT, EV = BT.EV;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  function refA(id) {
    var r = REFS[id]; if (!r) return '';
    return '<a class="ref' + (r.lib ? ' ref-lib' : '') + '" href="https://pubmed.ncbi.nlm.nih.gov/' + r.pmid + '/" target="_blank" rel="noopener" title="' + esc(r.cit) + '">' + r.lab + '</a>';
  }
  function blockHtml(b) {
    return '<div class="lb"><span class="lk" data-k="' + (b.k === 'Scelta di progetto' ? 's' : 'l') + '">' + b.k + '</span><p>' + b.t + '</p>' +
      (b.r && b.r.length ? '<p class="lr">' + b.r.map(refA).join('') + '</p>' : '') + '</div>';
  }
  function citLi(id) {
    var r = REFS[id];
    return '<li>' + r.cit + ' <a href="https://pubmed.ncbi.nlm.nih.gov/' + r.pmid + '/" target="_blank" rel="noopener">PMID ' + r.pmid + '</a>' + (r.doi ? ' · <a href="https://doi.org/' + r.doi + '" target="_blank" rel="noopener">DOI</a>' : '') + '</li>';
  }
  function uniqRefs(blocks) {
    var ids = [];
    blocks.forEach(function (b) { (b.r || []).forEach(function (r) { if (ids.indexOf(r) < 0) ids.push(r); }); });
    return ids;
  }
  function fullCit(blocks) {
    var ids = uniqRefs(blocks);
    return ids.length ? '<details class="full"><summary>Citazioni complete (' + ids.length + ')</summary><ol>' + ids.map(citLi).join('') + '</ol></details>' : '';
  }

  /* scelte di progetto senza riferimento clinico, dichiarate come tali */
  function S_(t, r) { return { k: 'Scelta di progetto', t: t, r: r || [] }; }
  var DESIGN = {
    'design:ident': [S_('Codice interno al posto del nome, età in anni invece della data di nascita e nessun campo di testo libero: è una scelta di riservatezza dell\'app, non un dato di letteratura clinica.')],
    'design:tempi': [S_('Le marche temporali (evento, arrivo, TC, ingresso) ordinano i dati e permettono di calcolare il giorno di degenza. Non sono soglie cliniche: per i tempi di trattamento valgono le linee guida citate nella scheda della patologia.', ['carney2017', 'hoh2023', 'greenberg2022'])],
    'design:sensori': [{ k: 'Misurazione', t: 'I sensori attivi (ICP, ABP, EtCO2, NIRS, EEG, Doppler) decidono quali moduli compaiono. Consenso internazionale sul monitoraggio multimodale, rassegna su ICP e limiti dei metodi non invasivi.', r: ['leroux2014', 'hawryluk2022', 'kishna2026'] }],
    'design:alt': [S_('Le altre cause (anossico-ischemico dopo arresto cardiaco, encefalite, stato epilettico) non hanno qui una scala dedicata: i campi si definiscono caso per caso con il reparto.')],
    'design:fresh': [S_('La soglia di «dato vecchio» (12 ore per GHOST-CAP e GCS, 6 per il BIS, 24 per il Doppler) è un\'impostazione dell\'app, non un cut-off di letteratura: i valori puntuali perdono significato col tempo, ma il limite lo decide il reparto.')]
  };

  /* blocchi per chiave: elemento singolo, nodo della mappa, scala per patologia o scelta di progetto */
  function blocksFor(key) {
    if (key.indexOf('sc:') === 0) { var p = key.slice(3); return (LIT.gravita || []).filter(function (b) { return b.p === 'ALL' || b.p === p; }); }
    return EV[key] || LIT[key] || DESIGN[key] || [];
  }
  function titleFor(key) {
    if (key.indexOf('sc:') === 0) return 'Scale e misure d\'ingresso';
    if (BT.EVNAMES && BT.EVNAMES[key]) return BT.EVNAMES[key];
    if (BT.BY && BT.BY[key]) return BT.BY[key].t;
    var m = { 'design:ident': 'Identificazione', 'design:tempi': 'Tempi', 'design:sensori': 'Sensori attivi', 'design:fresh': 'Freschezza del dato' };
    return m[key] || 'Letteratura';
  }

  /* per gli elementi senza letteratura propria (schermate, sorgenti): quella dei calcoli collegati */
  function linked(id) {
    if (!BT.lineage || !BT.NODES) return [];
    var set = BT.lineage(id), out = [];
    BT.NODES.forEach(function (n) { if (n.id !== id && set.has(n.id) && LIT[n.id]) out.push({ t: n.t, refs: uniqRefs(LIT[n.id]) }); });
    return out;
  }
  function litHtml(id) {
    var L = LIT[id];
    if (L) return '<div class="dsec"><h4>Letteratura</h4>' + L.map(blockHtml).join('') + fullCit(L) + '</div>';
    var rel = linked(id);
    if (!rel.length) return '';
    return '<div class="dsec"><h4>Letteratura dei calcoli collegati</h4>' + rel.map(function (x) { return '<div class="lnk"><b>' + x.t + '</b><p class="lr">' + x.refs.map(refA).join('') + '</p></div>'; }).join('') + '</div>';
  }

  function evBtn(key) {
    return '<button type="button" class="evi" data-ev="' + key + '" aria-label="Letteratura e cut-off: ' + esc(titleFor(key)) + '" title="Letteratura e cut-off">i</button>';
  }

  /* ---- pannello laterale ---- */
  var lastFocus = null;
  function open(key) {
    var d = $('#evdrawer'); if (!d) return;
    var blocks = blocksFor(key);
    $('#ev-title').textContent = titleFor(key);
    $('#ev-body').innerHTML = blocks.length ? blocks.map(blockHtml).join('') + fullCit(blocks) : (litHtml(key) || '<p class="small">Nessun riferimento associato a questo elemento.</p>');
    d.hidden = false; $('#ev-over').hidden = false;
    requestAnimationFrame(function () { d.classList.add('on'); });
    lastFocus = document.activeElement; $('#ev-close').focus();
  }
  function close() {
    var d = $('#evdrawer'); if (!d || d.hidden) return;
    d.classList.remove('on'); setTimeout(function () { d.hidden = true; $('#ev-over').hidden = true; }, 180);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ev]'); if (b) { e.preventDefault(); open(b.dataset.ev); return; }
    if (e.target.id === 'ev-close' || e.target.id === 'ev-over') close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  BT.ui = { esc: esc, refA: refA, blockHtml: blockHtml, citLi: citLi, litHtml: litHtml, fullCit: fullCit };
  BT.evBtn = evBtn; BT.openEv = open; BT.blocksFor = blocksFor;
})();
