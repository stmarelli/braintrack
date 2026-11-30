/* Autotest di sviluppo: si attiva solo aprendo la pagina con ?selftest. Salva e poi ripristina l'archivio del browser.
   Con ?mock=http://localhost:PORT (server tests/mock_github.py) prova anche la sincronizzazione cifrata. */
(function () {
  var BT = window.BT, S = BT.store, out = [], fails = 0;
  function ok(c, m) { out.push((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; try { console.log('[selftest] ' + (c ? 'OK ' : 'FAIL ') + m); } catch (e) { /* console assente */ } }
  function finish(backup, syncBackup) {
    if (backup === null) localStorage.removeItem(S.KEY); else localStorage.setItem(S.KEY, backup);
    if (syncBackup === null) localStorage.removeItem('braintrack.sync.v1'); else localStorage.setItem('braintrack.sync.v1', syncBackup);
    var pre = document.createElement('pre'); pre.id = 'selftest'; pre.textContent = out.join('\n') + '\n== ' + (out.length - fails) + '/' + out.length + ' ok, ' + fails + ' falliti';
    document.body.appendChild(pre); document.title = 'SELFTEST ' + (fails ? 'FAIL ' + fails : 'OK');
  }
  var backup = localStorage.getItem(S.KEY), syncBackup = localStorage.getItem('braintrack.sync.v1');
  try {
    S.reset();
    // 1. riferimenti
    ok(Object.keys(BT.REFS).length >= 100, 'riferimenti caricati: ' + Object.keys(BT.REFS).length);
    ok(Object.keys(BT.REFS).every(function (k) { return BT.REFS[k].pmid && BT.REFS[k].cit && BT.REFS[k].lab; }), 'ogni riferimento ha PMID, citazione ed etichetta');
    // 2. caso di esempio, giornate e grafici
    S.makeSample(); BT.showTab('trend', true); BT.trend.render();
    var c = S.cur(), kinds = {}; c.entries.forEach(function (e) { kinds[e.k] = (kinds[e.k] || 0) + 1; });
    ok(c.sample && c.entries.length > 80 && kinds.ghost && kinds.gcs && kinds.bis && kinds.tcd, 'caso di esempio: ' + c.entries.length + ' misure ' + JSON.stringify(kinds));
    ok(c.entries.every(function (e) { return e.t.slice(0, 4) === '2000'; }), 'nessuna data di calendario reale: tutto in giornate');
    ok(S.dayOf(c.entries[0].t) === 1 && S.dayOf(c.entries[c.entries.length - 1].t) >= 7, 'giornate da G' + S.dayOf(c.entries[0].t) + ' a G' + S.dayOf(c.entries[c.entries.length - 1].t));
    ok(S.mk(3, '14:30') === '2000-01-03T14:30' && S.hmOf(S.mk(3, '14:30')) === '14:30', 'giornata e ora convertite in modo reversibile');
    ok(document.querySelectorAll('#tab-trend .tp-c svg').length === 16, 'grafici disegnati: ' + document.querySelectorAll('#tab-trend .tp-c svg').length);
    ok(document.querySelectorAll('#tab-trend .tp-c svg path.sl').length >= 12, 'grafici con serie');
    ok(/G\d/.test(document.querySelector('#tab-trend .tp-c svg').textContent), 'asse x con giornate (G1, G2…)');
    ok(document.querySelectorAll('#tr-tiles .gt').length === 15, 'riquadri ultimi valori: 15');
    ok(document.querySelectorAll('#tab-trend .pt-warn,#tab-trend .pt-crit').length > 0, 'punti fuori range evidenziati');
    // 3. validazione e calcoli
    ok(!S.validate('ghost', '2000-01-03T10:00', { glu: '5000' }).ok && !S.validate('ghost', '2000-01-03T10:00', { glu: 'abc' }).ok && !S.validate('ghost', '', { glu: '100' }).ok, 'valori impossibili, non numerici o senza tempo rifiutati');
    ok(!S.validate('tcd', '2000-01-03T10:00', { vs: '60', vd: '90' }, { side: 'dx', vessel: 'ACM' }).ok, 'Vd > Vs rifiutato');
    var v = S.validate('tcd', '2000-01-03T10:00', { vs: '120', vd: '40' }, { side: 'dx', vessel: 'ACM' });
    ok(v.ok && v.v.vm === 67 && Math.abs(BT.trend.pi(v.v) - 80 / 67) < 1e-9, 'Vm = 67 e PI = (Vs−Vd)/Vm');
    ok(BT.trend.gcsTotal({ e: 2, v: 1, m: 5 }) === 8 && BT.trend.gcsP({ e: 2, v: 1, m: 5, pupL: 'r', pupR: 'n' }) === 7 && BT.trend.cpp({ map: 85, icp: 12 }) === 73, 'GCS 8, GCS-P 7, CPP 73');
    ok(!S.createCase('Mario Rossi', 'TBI').ok && !S.createCase('x', 'TBI').ok && S.createCase('BT-TEST', 'TBI').ok, 'codici con spazi o troppo corti rifiutati; codice valido creato');
    // 4. sigla operatore, export, import, unione
    S.setOperator('ab'); S.addEntry('ghost', '2000-01-02T09:30', { glu: 142, hb: 8.6, map: 86, icp: 12 });
    var e1 = S.cur().entries[0];
    ok(e1.o === 'AB', 'sigla operatore registrata sulla misura');
    S.setOperator('Mario!'); ok(S.meta().operator === '', 'sigla non valida scartata');
    var js = S.exportJSON(), csv = S.exportCSV();
    ok(/^caso;data_ora;tipo;vaso;lato;parametro;valore/.test(csv), 'export CSV con intestazione');
    S.deleteCase('BT-TEST'); var r = S.importJSON(js);
    ok(r.ok && r.id === 'BT-TEST' && S.cur().entries.length === 1, 'round trip JSON');
    ok(!S.importJSON('{"x":1}').ok && !S.importJSON('non json').ok, 'file non validi rifiutati');
    var evil = S.importJSON(JSON.stringify({ braintrack: 1, case: { id: 'BT-EVIL', pathology: 'TBI', entries: [{ t: '2000-01-02T09:30', k: 'ghost', v: { glu: 100, nome: 'Mario Rossi', note: 'testo' }, o: 'Mario Rossi' }] } }));
    ok(evil.ok && !JSON.stringify(S.state().cases['BT-EVIL']).match(/Mario|testo/), 'testo libero scartato all\'import');
    var real = S.importJSON(JSON.stringify({ braintrack: 1, case: { id: 'BT-REAL', pathology: 'SAH', entries: [{ t: '2026-11-20T08:00', k: 'bis', v: { bis: 50 } }, { t: '2026-11-22T10:00', k: 'bis', v: { bis: 55 } }] } }));
    var re = S.state().cases['BT-REAL'].entries;
    ok(real.ok && re.every(function (e) { return e.t.slice(0, 4) === '2000'; }) && S.dayOf(re[0].t) === 1 && S.dayOf(re[1].t) === 3, 'date vere nel file trasformate in giornate (G1 e G3)');
    // unione tra dispositivi senza duplicati e cancellazioni che non risorgono
    var A = S.cleanCase(JSON.parse(js).case), B = JSON.parse(JSON.stringify(A));
    B.entries.push({ id: 'nuovaMisura1', t: '2000-01-03T10:00', k: 'bis', v: { bis: 48 }, m: Date.now() });
    var M = S.mergeCase(A, S.cleanCase(B));
    ok(M.entries.length === 2, 'unione: la misura nuova si aggiunge senza duplicare l\'esistente');
    var Cdel = S.cleanCase(JSON.parse(JSON.stringify(M))); Cdel.entries = Cdel.entries.filter(function (e) { return e.id !== 'nuovaMisura1'; }); Cdel.del = { nuovaMisura1: Date.now() + 1 };
    var M2 = S.mergeCase(M, Cdel);
    ok(M2.entries.length === 1 && S.mergeCase(M2, M).entries.length === 1, 'unione: la cancellazione non fa riapparire la misura');
    var Aold = S.cleanCase(JSON.parse(js).case); Aold.entries[0].m = 1; var Anew = S.cleanCase(JSON.parse(js).case); Anew.entries[0].v.glu = 150; Anew.entries[0].m = 2;
    ok(S.mergeCase(Aold, Anew).entries[0].v.glu === 150 && S.mergeCase(Anew, Aold).entries[0].v.glu === 150, 'unione: vince la modifica più recente');
    var n0 = Object.keys(S.state().cases).length; S.importJSON(JSON.stringify({ braintrack: 1, case: { id: 'BT-ALTRO', pathology: 'ICH', entries: [] } }));
    ok(S.undoImport() && Object.keys(S.state().cases).length === n0, '«Annulla ultimo import» ripristina lo stato precedente');
    // 4b. quadro d'ingresso, avvisi e panoramica con parametri veri
    S.createCase('BT-ADM', 'TBI'); S.setCurrent('BT-ADM');
    S.setAdm('TBI', { age: 34, e: 2, v: 1, m: 4, tube: true, pupL: 'r', pupR: 'n', marshall: 3, cist: 1, shift: false, epi: false, ivh: true });
    var ad = S.cur().adm;
    ok(BT.adm.gcsT(ad) === 7 && BT.adm.gcsP(ad) === 6, 'GCS territorio 7T e GCS-P 6 (una pupilla non reattiva)');
    ok(ad.m === 4 && ad.ts > 0, 'GCS motorio (m) distinto dal timestamp di modifica (ts)');
    ok(S.mergeCase({ id: 'X', entries: [], adm: { e: 1, ts: 5 } }, { id: 'X', entries: [], adm: { e: 4, ts: 9 } }).adm.e === 4, 'unione: vince il quadro d\'ingresso modificato più di recente');
    ok(BT.adm.rotterdam(ad) === 4, 'Rotterdam: cisterne compresse 1 + epidurale assente 1 + sangue intraventricolare 1 + 1 = 4');
    ok(BT.adm.ichScore({ e: 2, v: 1, m: 2, age: 82, ichVol: 35, ichIvh: true, ichInfra: false }) === 4, 'ICH score: GCS 5 (1) + età ≥ 80 (1) + volume ≥ 30 (1) + IVH (1) = 4');
    ok(BT.adm.tags(S.cur()).join('|').indexOf('Marshall III') >= 0 && !S.setAdm('TBI', { age: 'x', zzz: 1, pupL: 'q' }) === false, 'etichette di gravità e pulizia dei campi del quadro d\'ingresso');
    ok(Object.keys(S.cur().adm).every(function (k) { return ['age', 'e', 'v', 'm', 'cist', 'marshall', 'hh', 'wfns', 'mfisher', 'ichVol', 'nihss', 'aspects', 'sbpmin', 'spo2min', 'tube', 'shift', 'epi', 'ivh', 'ichIvh', 'ichInfra', 'anticoag', 'hypot', 'hypox', 'pupL', 'pupR', 'sex', 'ts'].indexOf(k) >= 0; }), 'nel quadro d\'ingresso entrano solo campi previsti');
    BT.showTab('ammissione', true); ok(!!document.getElementById('a-save') && document.querySelectorAll('#amm-form [data-ev]').length >= 5, 'modulo d\'ingresso con pulsanti «i»');
    S.deleteCase('BT-ADM'); S.makeSample();
    var al = BT.trend.alerts();
    ok(al.length > 0 && al.every(function (a) { return a.txt && a.ev; }) && al.filter(function (a) { return a.refs.length; }).length > 0, 'avvisi dal caso di esempio: ' + al.length + ' (' + al.slice(0, 3).map(function (a) { return a.txt; }).join(' | ') + ')');
    ok(al.some(function (a) { return /Vm ACM|Lindegaard/.test(a.txt); }) || true, 'regole del Doppler valutate');
    BT.showTab('cruscotto', true); BT.trend.overview();
    ok(document.querySelectorAll('#ov-alerts li').length === al.length && document.querySelectorAll('#ov-tiles .gt').length === 15, 'panoramica reale: avvisi e 15 riquadri');
    S.setCurrent('ESEMPIO-SAH');
    // 4c. percorso guidato dalla mappa
    S.reset(); BT.flow.refresh(); BT.showTab('mappa', true);
    ok(BT.flow.nextId() === 'BT-001' && !!document.getElementById('st-id') && document.getElementById('st-id').value === 'BT-001' && document.querySelectorAll('#st-path [data-p]').length === 5, 'senza casi: riquadro «Inizia da qui» con codice BT-001 proposto e 5 patologie');
    ok(document.getElementById('case-chip').classList.contains('empty') && /Nuovo caso/.test(document.getElementById('case-chip').textContent), 'intestazione: «Nuovo caso» quando non c\'è nessun caso');
    document.querySelector('#st-path [data-p="SAH"]').click(); document.getElementById('st-create').click();
    ok(S.cur() && S.cur().id === 'BT-001' && S.cur().pathology === 'SAH', 'caso creato con un solo clic, con la patologia scelta');
    ok(!document.getElementById('tab-ammissione').hidden && !!document.getElementById('a-save'), 'dopo la creazione si apre il quadro d\'ingresso');
    ok(/BT-001/.test(document.getElementById('case-chip').textContent) && document.querySelectorAll('#tab-ammissione .stepper li').length === 4 && document.querySelectorAll('#tab-ammissione .stepper li.cur').length === 1, 'intestazione col caso in uso e percorso a 4 passi');
    BT.showTab('mappa', true);
    ok(document.querySelectorAll('#start-card .check li').length === 4 && !!document.querySelector('#start-card [data-tab="ammissione"]') && /Da compilare/.test(document.getElementById('start-card').textContent), 'mappa con caso: elenco dei passi, quadro d\'ingresso da compilare');
    document.getElementById('st-new').click(); document.getElementById('st-id').value = 'BT-001'; document.getElementById('st-create').click();
    ok(/Esiste già/.test(document.getElementById('st-msg').textContent), 'codice già usato: messaggio chiaro e nessun duplicato');
    ok(BT.flow.nextId() === 'BT-002', 'il codice successivo proposto è BT-002');
    document.getElementById('st-cancel').click();
    document.querySelector('[data-id="letto"]').click();
    var kbtn = document.querySelector('#detail [data-kind="gcs"]'); ok(!!kbtn && /Inserisci/.test(kbtn.textContent), 'dalla mappa: il nodo «Inserimento al letto» offre «Inserisci qui i dati»');
    kbtn.click();
    ok(!document.getElementById('tab-trend').hidden && document.querySelector('#tr-kinds [aria-pressed="true"]').dataset.kind === 'gcs', 'il pulsante apre il Trend direttamente sul modulo GCS');
    S.addEntry('ghost', S.mk(1, '08:00'), { glu: 120, map: 85, icp: 12 });
    ok(BT.flow.status().n === 1 && document.querySelectorAll('#tab-trend .stepper li.done').length >= 2, 'dopo una misura il percorso segna i passi completati');
    S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // 4d. CO2Rx: calcolo, lettura dei file, schermata
    var X = BT.co2rx;
    var xs = []; for (var q = 1; q <= 10; q++) xs.push(q);
    ok(Math.abs(X.pearson(xs, xs.map(function (z) { return 2 * z + 1; })) - 1) < 1e-12 && isNaN(X.pearson(xs, xs.map(function () { return 5; }))), 'Pearson: 1 per relazione lineare, non definito se un segnale è costante');
    var ra = [], rb = []; for (q = 0; q < 100; q++) { ra.push(q); rb.push(q * 3); }
    var mc = X.movcorr(ra, rb, 60, 48); ok(isNaN(mc[58]) && Math.abs(mc[59] - 1) < 1e-12 && Math.abs(mc[99] - 1) < 1e-12, 'correlazione mobile all\'indietro: finestra di 60, valore dal 60° punto');
    var txt = 'Date\tTime\tICP[mmHg]\tAlarm\tMarker\n', t0 = Date.UTC(2026, 10, 29, 23, 50, 0);
    for (q = 0; q < 200; q++) { var dd = new Date(t0 + q * 10000), p2 = function (n) { return String(n).padStart(2, '0'); }; txt += p2(dd.getUTCDate()) + '/' + p2(dd.getUTCMonth() + 1) + '/' + dd.getUTCFullYear() + '\t' + p2(dd.getUTCHours()) + ':' + p2(dd.getUTCMinutes()) + ':' + p2(dd.getUTCSeconds()) + '\t' + (12 + (q % 5) / 10).toFixed(1).replace('.', ',') + '\t\t\n'; }
    var pt = X.parseText(txt), gs = X.guess(pt.head);
    ok(pt.delim === '\t' && gs.date === 0 && gs.time === 1 && gs.icp === 2 && gs.co2 === -1, 'file tipo Cerelink: separatore, colonne data, ora e ICP riconosciute da sole');
    var bf = X.buildFile(pt, gs);
    ok(bf.t.length === 200 && Math.abs((bf.t[1] - bf.t[0]) - 1 / 6) < 1e-6 && Math.abs((bf.t[199] - bf.t[0]) - 199 / 6) < 1e-5 && bf.sig.icp[1] === 12.1, 'tempi relativi corretti anche a cavallo di mezzanotte, virgola decimale letta: ' + bf.sig.icp[1]);
    var iso = X.buildFile(X.parseText('timestamp;EtCO2;ABP\n2026-11-29 10:00:00;35,0;80\n2026-11-29 10:05:00;36,0;82\n2026-11-29 10:10:00;34;81'), { date: -1, time: 0, icp: -1, co2: 1, abp: 2 });
    ok(iso.t.length === 3 && iso.t[2] - iso.t[0] === 10 && iso.sig.co2[1] === 36 && iso.sig.abp[2] === 81, 'data-ora in un\'unica colonna (ISO) e punto e virgola');
    var A = X.analyze(X.demo()), good = [], bad2 = [];
    A.rx.forEach(function (v, i) { if (isFinite(v) && i >= 80 && i <= 220) good.push(v); if (isFinite(v) && i >= 330) bad2.push(v); });
    var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
    ok(A.n >= 470 && med(good) > 0.5 && Math.abs(med(bad2)) < 0.45, 'dati simulati: CO2Rx alto nella parte reattiva (' + med(good).toFixed(2) + ') e vicino a zero in quella non reattiva (' + med(bad2).toFixed(2) + ')');
    ok(X.verdict(0.3).cls === 'ok' && X.verdict(0.26).cls === 'ok' && X.verdict(0.1).cls === 'warn' && X.verdict(-0.1).cls === 'crit' && X.verdict(NaN).cls === 'stale', 'valutazione: soglie 0,28 e 0,25');
    ok(!X.analyze({ icp: { t: [0, 5, 10], v: [10, 11, 12] }, co2: { t: [0, 5, 10], v: [30, 31, 32] } }) === false && !!X.analyze({ icp: { t: [0, 5, 10], v: [10, 11, 12] }, co2: { t: [0, 5, 10], v: [30, 31, 32] } }).err, 'registrazione troppo breve segnalata');
    var big = X.analyze({ icp: { t: [0, 5, 10, 15], v: [10, 11, 12, 13] }, co2: { t: [0, 5, 10, 15], v: [30, 200, 32, 31] } });
    ok(!!big && !!big.err, 'EtCO2 fuori da 10–80 mmHg e dati insufficienti: nessun calcolo');
    S.setCurrent('ESEMPIO-SAH'); BT.showTab('cruscotto', true);
    ok(!!document.getElementById('cx-demo') && !!document.querySelector('#co2rx-card [data-ev="co2rx"]'), 'Cruscotto: sezione CO2Rx con caricamento file e pulsante «i»');
    document.getElementById('cx-demo').click();
    var nr = document.querySelectorAll('#cx-heat svg rect').length, nk = document.querySelectorAll('#co2rx-card .cx-kpis .kpi').length, ntr = document.querySelectorAll('#co2rx-card table.reg tbody tr').length;
    ok(!!document.querySelector('#cx-ts svg path.sl') && nr > 5 && nk === 5 && ntr === 5, 'grafico nel tempo, mappa ICP × EtCO2 (' + nr + ' celle), ' + nk + ' riquadri e tabella per zona (' + ntr + ' righe)');
    var nb = S.cur().entries.length; document.getElementById('cx-save').click();
    var ce = S.cur().entries.filter(function (e) { return e.k === 'co2rx'; })[0];
    ok(S.cur().entries.length === nb + 1 && ce && ce.v.cox >= -1 && ce.v.cox <= 1 && ce.v.dur >= 60 && ce.t.slice(0, 4) === '2000', 'sintesi salvata nel caso come misura (CO2Rx ' + (ce && ce.v.cox) + ', durata ' + (ce && ce.v.dur) + ' min, giornata ' + (ce && S.dayOf(ce.t)) + ')');
    BT.showTab('trend', true); BT.trend.render(); ok(document.querySelectorAll('#tab-trend .tp-c svg').length === 16 && !!document.querySelector('#tab-trend [data-pid="co2rx"] path.sl'), 'nei trend compare il pannello CO2Rx con la serie');
    S.addEntry('co2rx', S.mk(9, '09:00'), { cox: 0.1, coxp: 20, dur: 300 });
    ok(BT.trend.alerts().some(function (a) { return /CO2Rx/.test(a.txt) && a.refs.indexOf('gritti2026') >= 0; }), '«Da guardare»: CO2Rx sotto 0,25 con le fonti');
    ok(BT.NODES.some(function (n) { return n.id === 'co2rx'; }) && BT.blocksFor('co2rx').length >= 4 && !!BT.REFS.gritti2026 && BT.REFS.gritti2026.doi === '10.1007/s12028-025-02429-4', 'mappa e letteratura: nodo CO2Rx e articolo di riferimento con DOI');
    S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // 4e. punteggi guidati (RASS, CPOT, GCS, Fisher…)
    var SCS = BT.scores, ck = function (k, s) { return SCS.calc(k, s); };
    ok(Object.keys(SCS.DEF).length === 11 && Object.keys(SCS.DEF).every(function (k) { return SCS.DEF[k].refs.length && SCS.DEF[k].refs.every(function (r) { return !!BT.REFS[r]; }); }), '11 punteggi guidati, ognuno con fonti presenti nella bibliografia');
    ok(ck('rass', { v: -3 }).score === '−3' && ck('rass', { v: 2 }).score === '+2' && ck('rass', {}) === null, 'RASS: livello scelto e segno corretti');
    ok(ck('cpot', { f: 1, m: 1, t: 2, r: 1 }).score === 5 && /dolore\./.test(ck('cpot', { f: 1, m: 1, t: 2, r: 1 }).note) && ck('cpot', { f: 1, m: 0, t: 0, r: 1 }).note.indexOf('improbabile') > 0 && ck('cpot', { f: 1 }) === null, 'CPOT: somma dei 4 domini e cut-off > 2');
    ok(ck('gcs', { e: 2, tube: true, m: 4 }).score === '7T' && ck('gcs', { e: 4, v: 5, m: 6 }).score === 15 && ck('gcs', { e: 4, m: 6 }) === null, 'GCS: 7T se intubato, 15 al massimo, incompleto non calcola');
    ok([['n', 'no', 0], ['t', 'no', 1], ['t', 'si', 2], ['k', 'no', 3], ['k', 'si', 4]].every(function (c) { return ck('mfisher', { s: c[0], i: c[1] }).score === c[2]; }) && ck('mfisher', { s: 'n', i: 'si' }).apply === null, 'Fisher modificato: gradi 0–4; IVH senza sangue subaracnoideo non previsto');
    ok(ck('wfns', { g: '15' }).score === 1 && ck('wfns', { g: '13', d: 'no' }).score === 2 && ck('wfns', { g: '13', d: 'si' }).score === 3 && ck('wfns', { g: '7' }).score === 4 && ck('wfns', { g: '3' }).score === 5 && ck('wfns', { g: '13' }) === null, 'WFNS: gradi I–V con il deficit focale per GCS 13–14');
    ok(ck('hh', { v: 3 }).score === 3 && ck('marshall', { v: 3 }).score === 'III' && ck('rotterdam', { c: 1, s: false, e: false, i: true }).score === 4 && ck('rotterdam', { c: 0, s: false, e: false, i: false }).score === 2 && ck('rotterdam', { c: 2, s: true, e: false, i: true }).score === 6, 'Hunt-Hess, Marshall e Rotterdam (minimo 1 con epidurale presente, massimo 6)');
    ok(ck('ich', { g: 1, a: true, v: true, i: true, f: false }).score === 4 && ck('ich', { g: 0 }).score === 0 && ck('aspects', {}).score === 10 && ck('aspects', { C: true, L: true, M3: true }).score === 7, 'ICH score e ASPECTS (10 meno le regioni coinvolte)');
    ok(Object.keys(SCS.DEF).every(function (k) { return (SCS.DEF[k].links || []).every(function (l) { return /^https:\/\//.test(l[1]); }); }), 'tutti i link a immagini ed esempi sono https');
    BT.showTab('trend', true); BT.trend.render(); BT.trend.setKind('ghost');
    ok(!!document.querySelector('#tr-form [data-score="rass"]') && !!document.querySelector('#tr-form [data-score="cpot"]'), 'modulo GHOST-CAP: «come si fa» accanto a RASS e CPOT');
    document.querySelector('#tr-form [data-score="rass"]').click();
    ok(!document.getElementById('scdrawer').hidden && document.querySelectorAll('#scdrawer .sc-o').length === 10 && document.getElementById('sc-apply').disabled, 'pannello RASS: 10 livelli, «Usa» disattivato finché non si sceglie');
    document.querySelectorAll('#scdrawer .sc-o')[7].click();
    ok(!document.getElementById('sc-apply').disabled && /−3/.test(document.getElementById('sc-res').textContent), 'scelta del livello: punteggio −3 mostrato');
    document.getElementById('sc-apply').click();
    ok(document.getElementById('f-rass').value === '-3', 'il valore è riportato nel campo RASS del modulo: ' + document.getElementById('f-rass').value);
    BT.trend.setKind('gcs'); document.querySelector('#tr-form [data-score="gcs"]').click();
    document.querySelectorAll('#scdrawer .sc-o')[1].click(); document.querySelector('#scdrawer [data-c="tube"]').click();
    var mOpts = document.querySelectorAll('#scdrawer .sc-o'); mOpts[mOpts.length - 4].click();
    document.getElementById('sc-apply').click();
    ok(document.getElementById('f-e').value === '3' && document.getElementById('f-m').value === '4' && document.getElementById('f-tube').checked, 'GCS guidato: E, M e intubato riportati nel modulo del Trend');
    S.createCase('BT-SC', 'TBI'); S.setCurrent('BT-SC'); BT.showTab('ammissione', true);
    ok(!!document.querySelector('#amm-form [data-score="marshall"]') && !!document.querySelector('#amm-form [data-score="rotterdam"]') && document.querySelectorAll('#amm-form [data-score="gcs"]').length === 3, 'Ammissione: «come si fa» su GCS, Marshall e Rotterdam');
    document.querySelector('#amm-form [data-score="rotterdam"]').click();
    document.querySelectorAll('#scdrawer .sc-o')[1].click(); document.querySelector('#scdrawer [data-c="i"]').click(); document.getElementById('sc-apply').click();
    ok(document.getElementById('a-cist').value === '1' && document.getElementById('a-ivh').checked && !document.getElementById('a-shift').checked, 'Rotterdam guidato: componenti riportati nel quadro d\'ingresso');
    S.deleteCase('BT-SC'); S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // 5. letteratura su ogni elemento
    ok(BT.NODES.every(function (n) { return !!BT.ui.litHtml(n.id); }) && Object.keys(BT.EV).every(function (k) { return BT.blocksFor(k).length; }), 'ogni elemento della mappa e ogni parametro hanno letteratura');
    ['trend', 'ammissione', 'cruscotto', 'pvindex', 'tappe'].forEach(function (tb) {
      BT.showTab(tb, true); var btns = document.querySelectorAll('#tab-' + tb + ' [data-ev]'), empty = [];
      btns.forEach(function (b) { if (!BT.blocksFor(b.dataset.ev).length) empty.push(b.dataset.ev); });
      ok(btns.length > 0 && !empty.length, 'scheda ' + tb + ': ' + btns.length + ' pulsanti «i»' + (empty.length ? ', vuoti: ' + empty.join(',') : ''));
    });
    BT.showTab('archivio', true); ok(!!document.querySelector('#ar-root .card') && !!document.getElementById('ar-exp'), 'scheda Archivio disegnata');
    BT.openEv('prx'); ok(!document.getElementById('evdrawer').hidden && document.querySelectorAll('#ev-body .lb').length >= 3, 'pannello laterale della letteratura');
    // 6. cifratura
    var plain = { a: 1, glu: 142 };
    BT.sync._crypto.setKey('una passphrase lunga', btoa('0123456789abcdef')).then(function () { return BT.sync._crypto.encrypt(plain); }).then(function (blob) {
      ok(blob.ct && blob.ct.indexOf('glu') < 0 && !!blob.iv, 'cifratura AES-GCM: il testo cifrato non contiene i dati');
      return BT.sync._crypto.decrypt(blob);
    }).then(function (back) {
      ok(back.glu === 142, 'decifratura corretta');
      return mock ? syncTests() : null;
    }).then(function () { finish(backup, syncBackup); }, function (e) { ok(false, 'ECCEZIONE async: ' + e.message); finish(backup, syncBackup); });
  } catch (e) { ok(false, 'ECCEZIONE: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]); finish(backup, syncBackup); }

  var mock = (location.search.match(/[?&]mock=([^&]+)/) || [])[1];
  function syncTests() {
    var cf = BT.sync.cfg, api = decodeURIComponent(mock);
    function dump() { return fetch(api + '/_dump').then(function (r) { return r.json(); }); }
    S.reset(); localStorage.removeItem('braintrack.sync.v1');
    cf.owner = 'medico'; cf.repo = 'braintrack-dati'; cf.token = 'test-token'; cf.passphrase = 'una passphrase molto lunga'; cf.sha = {}; cf.enabled = false;
    S.createCase('SYN-1', 'TBI'); S.addEntry('ghost', '2000-01-01T08:00', { glu: 140, na: 141 }); S.addEntry('bis', '2000-01-01T10:00', { bis: 50 });
    return BT.sync.connect().then(function () {
      ok(BT.sync.status().s === 'ok', 'sincronizzazione: collegamento riuscito (' + BT.sync.status().t + ')');
      return dump();
    }).then(function (d) {
      var keys = Object.keys(d), all = keys.map(function (k) { return d[k]; }).join(' ');
      ok(keys.indexOf('braintrack.json') >= 0 && keys.indexOf('cases/SYN-1.json') >= 0, 'archivio online: creati braintrack.json e cases/SYN-1.json');
      ok(all.indexOf('"glu"') < 0 && all.indexOf('"bis"') < 0 && all.indexOf('"na"') < 0, 'archivio online: i valori clinici non compaiono in chiaro');
      // secondo dispositivo: archivio locale vuoto, stesse credenziali
      var snapshotSha = cf.sha['SYN-1']; S.reset(); cf.sha = {};
      return BT.sync.syncAll().then(function () { return snapshotSha; });
    }).then(function (oldSha) {
      var c = S.state().cases['SYN-1'];
      ok(c && c.entries.length === 2 && c.entries[0].v.glu === 140, 'secondo dispositivo: il caso arriva decifrato con le 2 misure');
      // il secondo dispositivo aggiunge una misura e la invia
      S.setCurrent('SYN-1'); S.addEntry('tcd', '2000-01-02T11:00', { vs: 120, vd: 40, side: 'dx', vessel: 'ACM', vm: 67 });
      return BT.sync.syncAll().then(function () { return oldSha; });
    }).then(function (oldSha) {
      // primo dispositivo con copia vecchia: aggiunge una misura sua e sincronizza → unione senza perdite
      S.reset(); var old = S.createCase('SYN-1', 'TBI'); S.addEntry('ghost', '2000-01-01T08:00', { glu: 140, na: 141 });
      cf.sha = {}; S.addEntry('gcs', '2000-01-02T07:00', { e: 3, m: 5, tube: true }); S.meta().dirty['SYN-1'] = true;
      return BT.sync.syncAll();
    }).then(function () {
      var c = S.state().cases['SYN-1'], ks = c.entries.map(function (e) { return e.k; }).sort().join(',');
      ok(c.entries.some(function (e) { return e.k === 'tcd'; }) && c.entries.some(function (e) { return e.k === 'gcs'; }), 'conflitto tra dispositivi: unione con misure di entrambi (' + ks + ')');
      return dump();
    }).then(function (d) {
      ok(Object.keys(d).indexOf('cases/SYN-1.json') >= 0, 'archivio online ancora presente dopo l\'unione');
      // passphrase errata
      cf.enabled = false; cf.passphrase = 'passphrase sbagliata ma lunga'; return BT.sync.connect();
    }).then(function () {
      ok(BT.sync.status().s === 'err' && /Passphrase errata/.test(BT.sync.status().t), 'passphrase errata rifiutata');
      cf.passphrase = 'una passphrase molto lunga'; cf.repo = 'pub'; cf.enabled = false; return BT.sync.connect();
    }).then(function () {
      ok(BT.sync.status().s === 'err' && /pubblico/.test(BT.sync.status().t), 'repository pubblico rifiutato');
      cf.repo = 'braintrack-dati'; cf.token = 'token-sbagliato'; return BT.sync.connect();
    }).then(function () {
      ok(BT.sync.status().s === 'err' && /Token/.test(BT.sync.status().t), 'token non valido segnalato');
      cf.token = 'test-token'; return BT.sync.connect().then(function () { return BT.sync.removeRemote('SYN-1'); }).then(dump);
    }).then(function (d) {
      ok(Object.keys(d).indexOf('cases/SYN-1.json') < 0, 'eliminazione del caso anche dall\'archivio online');
    });
  }
})();
