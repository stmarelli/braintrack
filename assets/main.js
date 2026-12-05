/* BrainTrack: avvio. Collega il modulo Trend alla navigazione e inizializza l'app. */
(function () {
  var BT = window.BT;
  BT.hooks = BT.hooks || {};
  BT.hooks.trend = function () { if (BT.trend) BT.trend.render(); };
  var prevC = BT.hooks.cruscotto;
  BT.hooks.cruscotto = function () { if (BT.trend) BT.trend.overview(); if (prevC) prevC(); };
  if (/[?&]demo/.test(location.search) && !BT.store.cur()) BT.store.setBed(BT.store.makeSample(), BT.store.BEDS[0]);   // link «?demo»: apre con il caso simulato nel primo letto
  BT.initTrend();
  BT.initArchivio();
  var sig = document.getElementById('op-sigla'); if (sig) { sig.value = BT.store.meta().operator || ''; sig.oninput = function () { BT.store.setOperator(this.value); }; }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () { /* l'app funziona anche senza offline */ });
  BT.init();
  BT.flow.refresh();
  var op = location.search.match(/[?&]open=([\w:-]+)/); if (op) BT.openEv(op[1]);   // link diretto a una scheda di letteratura, per esempio ?open=prx
  var sp = location.search.match(/[?&]score=(\w+)/); if (sp && BT.scores) BT.scores.open(sp[1]);   // link diretto a un punteggio guidato, per esempio ?score=mfisher
  if (/[?&]selftest/.test(location.search)) {
    var s = document.createElement('script'); s.src = 'assets/selftest.js'; document.body.appendChild(s);
  }
})();
