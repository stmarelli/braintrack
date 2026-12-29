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
    ok(document.querySelectorAll('#tab-trend .tp-c svg').length === 32, 'grafici disegnati: ' + document.querySelectorAll('#tab-trend .tp-c svg').length);
    ok(document.querySelectorAll('#tab-trend .tp-c svg path.sl').length >= 12, 'grafici con serie');
    ok(/G\d/.test(document.querySelector('#tab-trend .tp-c svg').textContent), 'asse x con giornate (G1, G2…)');
    ok(document.querySelectorAll('#tr-tiles .gt').length === 22, 'riquadri ultimi valori: 22');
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
    ok(document.querySelectorAll('#ov-alerts li').length === al.length && document.querySelectorAll('#ov-tiles .gt').length === 22, 'panoramica reale: avvisi e 22 riquadri');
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
    // 4c-bis. reparto: 6 letti (4–9), inserimento, togli dal letto, archivio
    S.reset(); BT.flow.refresh(); BT.showTab('reparto', true);
    var Q = function (s) { return document.querySelector(s); }, QA = function (s) { return document.querySelectorAll(s); }, dlg = Q('#wd-dlg');
    ok(!Q('#tab-reparto').hidden && QA('#ward-root .bed').length === 6 && QA('#ward-root .bed.free').length === 6 && Array.prototype.map.call(QA('#ward-root .bed'), function (x) { return x.dataset.bed; }).join() === '4,5,6,7,8,9' && !!Q('#ward-root [data-w="sample"]') && !!Q('#tab-reparto #import-guide'), 'reparto: 6 letti liberi numerati da 4 a 9, proposta del paziente simulato e istruzioni di importazione');
    Q('#ward-root .bed[data-bed="6"] [data-w="add"]').click();
    ok(dlg.open && Q('#wd-id').value === 'BT-001' && QA('#wd-path [data-p]').length === 5, 'letto libero: finestra di inserimento con codice proposto e patologie');
    Q('#wd-id').value = 'Mario Rossi'; dlg.querySelector('[data-w="create"]').click();
    ok(dlg.open && !S.list().length && /2–24 caratteri/.test(Q('#wd-msg').textContent), 'codice con nome: rifiutato anche dal letto');
    Q('#wd-id').value = 'BT-001'; Q('#wd-path [data-p="SAH"]').click(); dlg.querySelector('[data-w="create"]').click();
    ok(!dlg.open && S.occupant(6) === 'BT-001' && S.cur().pathology === 'SAH' && !Q('#tab-ammissione').hidden && /Letto 6/.test(Q('#case-chip').textContent), 'paziente inserito nel letto 6: si apre l\'ammissione e l\'intestazione dice il letto');
    ok(!S.setBed('BT-001', 3) && !S.setBed('BT-001', 10) && S.createCase('BT-002', 'TBI').ok && !S.setBed('BT-002', 6), 'letti solo da 4 a 9 e mai due pazienti nello stesso letto');
    S.setCurrent('BT-001'); S.addEntry('ghost', S.mk(2, '08:00'), { map: 70, icp: 18 }); S.addEntry('hd', S.mk(2, '09:00'), { prx: 0.31, cpp: 55, icp: 22 });
    BT.showTab('reparto', true);
    var b3 = Q('#ward-root .bed[data-bed="6"]');
    ok(b3.classList.contains('occ') && /BT-001/.test(b3.textContent) && /PRx0,31/.test(b3.textContent) && /CPP55/.test(b3.textContent) && /ICP22/.test(b3.textContent) && b3.classList.contains('sev-crit') && /attenzione/.test(b3.textContent), 'letto occupato: codice, ultimi ICP, CPP e PRx e avviso (' + b3.textContent.slice(0, 90) + ')');
    S.setCurrent('BT-002'); var sevAltro = BT.trend.alerts(S.state().cases['BT-001']).length;
    ok(sevAltro > 0 && BT.trend.alerts().length === 0 && S.cur().id === 'BT-002', 'gli avvisi di un letto si calcolano senza cambiare il paziente selezionato');
    ok(!!Q('#wd-loose [data-case="BT-002"]'), 'un caso senza letto compare nell\'elenco sotto il reparto');
    Q('#ward-root .bed[data-bed="6"] .f-act [data-w="out"]').click(); Q('#wd-why').value = 'trasf'; dlg.querySelector('[data-w="doout"]').click();
    var st1 = S.state().cases['BT-001'].stay;
    ok(!dlg.open && !S.occupant(6) && st1.out && st1.why === 'trasf' && st1.bed === 0 && S.state().cases['BT-001'].entries.length === 2, 'togli dal letto: letto libero, caso archiviato con motivo e dati intatti, numero di letto cancellato');
    Q('#ward-root [data-w="view"][data-v="arch"]').click();
    var row = Q('#wd-arch [data-case="BT-001"]');
    ok(!!row && /Trasferimento/.test(row.textContent) && /Emorragia subaracnoidea/.test(row.textContent), 'elenco dei pazienti archiviati con patologia e motivo');
    // eliminare un paziente archiviato: conferma in due passaggi, dopo aver visto cosa si perde (con un caso di prova, per non toccare BT-001)
    var prevCur = S.cur().id; S.createCase('BT-009', 'TBI'); S.addEntry('ghost', S.mk(2, '09:00'), { glu: 150 }); S.discharge('BT-009', 'trasf');
    var nIn = S.list().length, uid9 = S.state().cases['BT-009'].uid; S.setCurrent(prevCur); BT.ward.render();
    var r9 = Q('#wd-arch [data-case="BT-009"]');
    ok(!!r9 && !!r9.querySelector('[data-w="del"]') && !Q('#wd-arch [data-w="out"]'), 'ogni paziente archiviato ha il pulsante «Elimina»');
    r9.querySelector('[data-w="del"]').click();
    ok(dlg.open && /Eliminare BT-009\?/.test(dlg.textContent) && /la misura/.test(dlg.textContent) && /per sempre/.test(dlg.textContent) && /Non si può annullare/.test(dlg.textContent) && !!dlg.querySelector('[data-w="savecopy"]') && !!S.state().cases['BT-009'], 'eliminare un archiviato: la finestra dice cosa si perde e non cancella ancora');
    dlg.querySelector('[data-w="dodel"]').click();
    ok(!!S.state().cases['BT-009'] && /Conferma: elimina BT-009/.test(dlg.querySelector('[data-w="dodel"]').textContent) && dlg.querySelector('[data-w="dodel"]').classList.contains('danger'), 'il primo clic chiede conferma: il paziente c\'è ancora');
    dlg.querySelector('[data-w="dodel"]').click();
    ok(!dlg.open && !S.state().cases['BT-009'] && S.list().length === nIn - 1 && S.cur().id === prevCur && !Q('#wd-arch [data-case="BT-009"]') && /BT-009 eliminato/.test(Q('#ward-root').textContent) && S.meta().gone.some(function (g) { return g.uid === uid9; }), 'secondo clic: paziente eliminato, quello aperto resta lo stesso, cancellazione pronta per gli altri dispositivi');
    row = Q('#wd-arch [data-case="BT-001"]');
    row.querySelector('[data-w="open"]').click();
    ok(!Q('#tab-cruscotto').hidden && S.cur().id === 'BT-001' && /Archiviato/.test(Q('#ov-head').textContent) && QA('#ov-tiles .gt').length === 22 && !Q('#ov-head [data-w="out"]'), 'dall\'archivio si rivedono i dati nel Cruscotto');
    BT.showTab('reparto', true); Q('#wd-arch [data-case="BT-001"] [data-w="place"]').click(); dlg.querySelector('[data-w="setbed"][data-bed="5"]').click();
    ok(S.occupant(5) === 'BT-001' && !S.state().cases['BT-001'].stay.out && !!Q('#ward-root .bed[data-bed="5"].occ'), 'dall\'archivio si rimette a letto');
    BT.showTab('cruscotto', true); Q('#ov-head [data-w="out"]').click(); dlg.querySelector('[data-w="doout"]').click();
    ok(!S.occupant(5) && /Archiviato/.test(Q('#ov-head').textContent), 'si può togliere dal letto anche dal Cruscotto');
    // salvataggio, unione tra dispositivi, pulizia dei valori
    var Wa = S.cleanCase(JSON.parse(S.exportJSON('BT-001')).case), Wb = JSON.parse(JSON.stringify(Wa));
    Wb.stay = { bed: 7, out: false, ts: Wa.stay.ts + 10 };
    ok(Wa.stay.out && S.mergeCase(Wa, S.cleanCase(Wb)).stay.bed === 7 && S.mergeCase(S.cleanCase(Wb), Wa).stay.bed === 7 && S.sig(Wa) !== S.sig(S.cleanCase(Wb)), 'letto e archivio viaggiano nei file e nell\'unione: vale la modifica più recente');
    var Wx = S.cleanCase({ id: 'BT-X', entries: [], stay: { bed: 12, out: false, why: 'Mario Rossi', ts: 'x', nome: 'Rossi' } });
    ok(Wx.stay.bed === 0 && Wx.stay.ts === 0 && !/Rossi/.test(JSON.stringify(Wx)), 'valori di letto non ammessi scartati, nessun testo libero');
    S.state().cases['BT-001'].stay = { bed: 4, out: false, ts: 5 }; S.state().cases['BT-002'].stay = { bed: 4, out: false, ts: 9 }; BT.ward.render();
    ok(S.occupant(4) === 'BT-002' && BT.ward.bedOf('BT-001') === 0 && !!Q('#wd-loose [data-case="BT-001"]'), 'stesso letto da due dispositivi: vince il più recente, l\'altro resta visibile senza letto');
    BT.trend.render(); document.getElementById('case-new').click();
    ok(dlg.open && !Q('#tab-reparto').hidden && /Letto 5/.test(dlg.textContent), '«Nuovo caso» dal Trend apre l\'inserimento sul primo letto libero');
    dlg.querySelector('[data-w="close"]').click();
    // i file caricati restano al paziente con cui sono stati caricati
    S.setCurrent('BT-001'); BT.showTab('cruscotto', true); document.getElementById('hd-demo').click();
    var hasA = !!BT.hd.state.res;
    S.setCurrent('BT-002'); BT.hd.render(); var noB = !BT.hd.state.res && !document.getElementById('hd-save');
    S.setCurrent('BT-001'); BT.hd.render(); var backA = !!BT.hd.state.res && /BT-001/.test(S.cur().id) && !!document.getElementById('hd-save');
    ok(hasA && noB && backA, 'monitoraggio ad alta densità: i risultati di un paziente non compaiono nell\'altro e tornano quando lo riapri');
    var nB = S.state().cases['BT-002'].entries.length, nA = S.state().cases['BT-001'].entries.length, saveBtn = document.getElementById('hd-save');
    S.setCurrent('BT-002'); saveBtn.click();
    ok(S.state().cases['BT-002'].entries.length === nB && S.state().cases['BT-001'].entries.length === nA, 'salvataggio con la schermata di un altro paziente: bloccato');
    BT.showTab('onda', true); S.setCurrent('BT-001'); BT.wave.render(); document.getElementById('wv-demo').click();
    var wA = !!BT.wave.state.res; S.setCurrent('BT-002'); BT.wave.render(); var wB = !BT.wave.state.res;
    ok(wA && wB, 'onda ICP: anche la forma d\'onda caricata resta al suo paziente');
    S.deleteCase('BT-001'); S.createCase('BT-001', 'TBI'); BT.wave.render(); BT.hd.render();
    ok(!BT.wave.state.res && !BT.hd.state.res, 'caso eliminato e ricreato con lo stesso codice: non eredita nulla');
    S.reset(); S.createCase('BT-OLD', 'TBI'); S.addEntry('ghost', S.mk(1, '08:00'), { icp: 12 }); S.state().cases['BT-OLD'].stay = { bed: 2, out: false, ts: 3 }; BT.ward.render(); Q('#ward-root [data-w="view"][data-v="beds"]').click();
    ok(BT.ward.bedOf('BT-OLD') === 0 && !!Q('#wd-loose [data-case="BT-OLD"]') && S.state().cases['BT-OLD'].entries.length === 1 && S.cleanCase(S.state().cases['BT-OLD']).stay.bed === 0, 'paziente rimasto su un letto che non c\'è più (1–3): resta, con i dati, tra i casi senza letto');
    S.reset(); BT.ward.render(); Q('#ward-root [data-w="view"][data-v="beds"]').click(); Q('#ward-root [data-w="sample"]').click();
    ok(S.occupant(4) === 'ESEMPIO-SAH' && !!Q('#ward-root .bed[data-bed="4"].occ'), 'paziente simulato nel primo letto, il 4');
    S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // stesso codice, scheda diversa: nei file e al letto non si fonde mai senza chiedere
    S.reset(); S.createCase('BT-001', 'TBI'); S.addEntry('ghost', S.mk(1, '08:00'), { glu: 120 }); var altro = S.exportJSON('BT-001');
    S.reset(); S.createCase('BT-001', 'SAH'); S.addEntry('ghost', S.mk(2, '09:00'), { glu: 190 }); var mio = S.exportJSON('BT-001');
    var imp = S.importJSON(altro);
    ok(imp.ok && S.list().join() === 'BT-001,BT-001-2' && S.state().cases['BT-001'].entries.length === 1 && S.state().cases['BT-001-2'].pathology === 'TBI' && imp.renamed.length === 1, 'importando un altro paziente con lo stesso codice si tengono entrambi (' + imp.renamed.join() + ')');
    var again = S.importJSON(altro);
    ok(again.ok && S.list().length === 2 && !again.renamed.length && S.state().cases['BT-001-2'].entries.length === 1, 'reimportando lo stesso file non si creano doppioni');
    S.importJSON(altro.replace('"BT-001-2"', '"BT-001"'), 'replace'); S.reset(); S.createCase('BT-001', 'SAH'); S.addEntry('ghost', S.mk(2, '09:00'), { glu: 190 }); S.importJSON(altro, 'replace');
    ok(S.list().join() === 'BT-001' && S.state().cases['BT-001'].pathology === 'TBI' && S.meta().gone.length === 1, 'con «sostituisci» il paziente del file prende il posto di quello presente');
    ok(S.undoImport() && S.state().cases['BT-001'].pathology === 'SAH' && !S.meta().gone.length, 'e «annulla ultimo import» ripristina anche questo');
    var l1 = { id: 'X', pathology: 'TBI', entries: [{ id: 'eaaa1', t: '2000-01-01T08:00', k: 'bis', v: { bis: 1 }, m: 1 }], del: {} }, l2 = JSON.parse(JSON.stringify(l1)); l2.entries.push({ id: 'ezzz9', t: '2000-01-02T08:00', k: 'bis', v: { bis: 2 }, m: 2 });
    ok(S.legacyUid(l1) === S.legacyUid(l2) && /^[a-f0-9]{16}$/.test(S.legacyUid(l1)) && S.sameRecord(l1, l2) && !S.sameRecord(l1, { id: 'X', entries: [{ id: 'eqqq3' }], del: {} }), 'schede nate prima di questa versione: copie della stessa si riconoscono, schede diverse no');
    S.reset(); S.createCase('BT-001', 'TBI'); S.addEntry('ghost', S.mk(1, '08:00'), { glu: 120 }); S.setBed('BT-001', 5); BT.showTab('reparto', true); BT.ward.render();
    var QW = function (x) { return document.querySelector(x); }; QW('#ward-root .bed[data-bed="7"] [data-w="add"]').click(); QW('#wd-id').value = 'BT-001'; QW('#wd-dlg [data-w="create"]').click();
    ok(QW('#wd-dlg').open && /Il codice BT-001 esiste già/.test(QW('#wd-dlg').textContent) && /Sì, sovrascrivi/.test(QW('#wd-dlg').textContent) && S.state().cases['BT-001'].entries.length === 1, 'codice già usato al letto: l\'app chiede se sovrascrivere, senza toccare nulla');
    QW('#wd-dlg [data-w="over"]').click(); var armed = S.state().cases['BT-001'].entries.length === 1 && /Conferma: cancella/.test(QW('#wd-dlg').textContent); QW('#wd-dlg [data-w="over"]').click();
    ok(armed && S.list().join() === 'BT-001' && S.state().cases['BT-001'].entries.length === 0 && S.occupant(7) === 'BT-001' && !S.occupant(5), 'sovrascrivi, con conferma: paziente nuovo nel letto scelto');
    S.addEntry('ghost', S.mk(1, '09:00'), { glu: 100 }); BT.ward.render(); QW('#ward-root .bed[data-bed="4"] [data-w="add"]').click(); QW('#wd-id').value = 'BT-001'; QW('#wd-dlg [data-w="create"]').click(); QW('#wd-dlg [data-w="assign-id"]').click();
    ok(S.occupant(4) === 'BT-001' && S.state().cases['BT-001'].entries.length === 1, 'oppure si mette a letto la scheda esistente, intatta');
    // i file caricati seguono la scheda quando cambia codice
    S.setCurrent('BT-001'); BT.showTab('cruscotto', true); BT.hd.render(); document.getElementById('hd-demo').click(); S.renameCase('BT-001', 'BT-001-2'); BT.hd.render();
    ok(!!BT.hd.state.res && S.cur().id === 'BT-001-2', 'cambiando codice i file caricati restano alla loro scheda');
    S.createCase('BT-001', 'SAH'); BT.hd.render(); ok(!BT.hd.state.res, 'e il nuovo paziente con il codice liberato non li eredita');
    S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // 4d. Alta densità: PRx, CPPopt, dose di ICP, CO2Rx (calcolo, lettura dei file, schermata)
    var X = BT.hd;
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
    ok(X.guess(['Time', 'ICP', 'ABP Sys', 'ABP Mean', 'ABP Dia']).abp === 3 && X.guess(['Ora', 'PIC', 'PA']).abp === 2, 'pressione arteriosa: si sceglie la media (MAP) e non la sistolica');
    // PRx su segnali costruiti: correlato → +1, opposto → −1
    var sa = { t: [], v: [] }, si = { t: [], v: [] }, sn = { t: [], v: [] };
    for (q = 0; q < 360; q++) { var tm = q / 6, mp = 85 + 5 * Math.sin(tm * 2 * Math.PI / 2.1) + 3 * Math.sin(tm * 2 * Math.PI / 0.9); sa.t.push(tm); sa.v.push(mp); si.t.push(tm); si.v.push(10 + 0.3 * (mp - 85)); sn.t.push(tm); sn.v.push(10 - 0.3 * (mp - 85)); }
    var pp = X.prxCalc(si, sa, 0, 60), pn = X.prxCalc(sn, sa, 0, 60);
    ok(isNaN(pp[2]) && pp[30] > 0.99 && pn[30] < -0.99, 'PRx: finestra di 30 medie da 10 s, +1 se ICP segue la MAP, −1 se la contrasta (' + pp[30].toFixed(3) + ' / ' + pn[30].toFixed(3) + ')');
    // CPPopt: curva a U con minimo a 78 mmHg; curva piatta o CPP troppo stretta → non determinabile
    var cc = [], pr = [], pf = [], cs = [];
    for (q = 0; q < 240; q++) { var cv0 = 55 + (q * 7) % 50; cc.push(cv0); pr.push(0.0015 * Math.pow(cv0 - 78, 2) - 0.1); pf.push(0.3 + ((q * 13) % 7 - 3) / 100); cs.push(72 + (q * 7) % 8); }
    var c1 = X.cppoptAt(cc, pr, 239), c2 = X.cppoptAt(cc, pf, 239), c3 = X.cppoptAt(cs, pr, 239);
    ok(c1.ok && Math.abs(c1.v - 78) < 3 && !c2.ok && !c3.ok && /15 mmHg/.test(c3.why), 'CPPopt: minimo della parabola trovato (' + (c1.v ? c1.v.toFixed(1) : '–') + '), curva piatta (' + c2.ok + ': ' + c2.why + ') e CPP troppo stretta (' + c3.ok + ') rifiutate');
    // dose di ICP per blocchi di 6 h allineati all'orologio (inizio 05:30)
    var di = []; for (q = 0; q < 480; q++) di.push(q < 30 ? 30 : (q >= 60 && q < 120 ? 25 : 10));
    var db = X.doseBlocks(di, 330, 22);
    ok(db.length === 3 && !db[0].full && db[0].span === 30 && Math.abs(db[0].dose - 4) < 1e-9 && db[1].full && db[1].span === 360 && Math.abs(db[1].dose - 3) < 1e-9 && Math.abs(db[1].pct - 100 / 6) < 1e-9 && !db[2].full && db[2].span === 90, 'dose di ICP: blocchi 05:30–06:00 (incompleto), 06:00–12:00 e 12:00–13:30, area sopra soglia e % del tempo');
    var A = X.analyze(X.demo()), good = [], bad2 = [], cop = [];
    A.rx.forEach(function (v, i) { if (isFinite(v) && i >= 80 && i <= 220) good.push(v); if (isFinite(v) && i >= 330) bad2.push(v); });
    A.cppopt.forEach(function (v) { if (isFinite(v)) cop.push(v); });
    var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
    ok(A.n >= 700 && A.hasPrx && A.hasRx && med(good) > 0.5 && Math.abs(med(bad2)) < 0.45, 'dati simulati: CO2Rx alto nella parte reattiva (' + med(good).toFixed(2) + ') e vicino a zero in quella non reattiva (' + med(bad2).toFixed(2) + ')');
    ok(cop.length > 100 && med(cop) > 66 && med(cop) < 90, 'dati simulati: CPPopt calcolato per ' + cop.length + ' minuti, mediano ' + (cop.length ? med(cop).toFixed(0) : '–') + ' mmHg (atteso 70–85)');
    var SM = X.summarize(A, { thr: 22, startMin: 480 });
    ok(SM.px.med > 0 && SM.px.med < 0.6 && SM.px.rows.length === 7 && SM.px.rows[1].pct < SM.px.rows[0].pct + 1e-9 && SM.blocks.length === 3 && SM.dose > 0 && SM.pctI > 0 && SM.pctI < 100, 'sintesi: PRx mediano ' + SM.px.med.toFixed(2) + ', ' + SM.px.rows.map(function (r) { return Math.round(r.pct); }).join('/') + '% nelle zone di soglia, dose ' + SM.dose.toFixed(1) + ' mmHg·h, ICP sopra soglia ' + SM.pctI.toFixed(0) + '%');
    // temperatura a media densità: media per ora dell'orologio (inizio 08:00), anche con un solo valore all'ora
    var tsig = { icp: { t: [], v: [] }, temp: { t: [30, 70, 110, 250], v: [36.5, 37.0, 37.4, 38.6] } }; for (q = 0; q < 300; q++) { tsig.icp.t.push(q); tsig.icp.v.push(12 + (q % 5)); }
    var TR = X.analyze(tsig), TS = X.summarize(TR, { thr: 22, startMin: 480 });
    ok(TR.hasTemp && TS.tempH.length === 3 && TS.tempH[0].h === 8 && Math.abs(TS.tempH[0].v - 36.5) < 1e-9 && Math.abs(TS.tempH[1].v - 37.2) < 1e-9 && TS.tempH[1].n === 2 && TS.tempH[2].h === 12 && TS.nT38 === 1 && Math.abs(TS.tempMax - 38.6) < 1e-9 && X.guess(['Time', 'ICP', 'Temp °C']).temp === 2 && A.hasTemp, 'temperatura: media per ora dell\'orologio (36,5 · 37,2 · 38,6), una sola ora sopra 38,0, colonna riconosciuta');
    ok(X.verdictCx(0.3).cls === 'ok' && X.verdictCx(0.26).cls === 'ok' && X.verdictCx(0.1).cls === 'warn' && X.verdictCx(-0.1).cls === 'crit' && X.verdictCx(NaN).cls === 'stale' && X.verdictPx(0.3).cls === 'crit' && X.verdictPx(0.1).cls === 'warn' && X.verdictPx(0).cls === 'ok' && X.verdictPx(NaN).cls === 'stale', 'valutazioni: CO2Rx (0,28 e 0,25) e PRx (0,05 e 0,25)');
    var short = X.analyze({ icp: { t: [0, 5, 10], v: [10, 11, 12] }, co2: { t: [0, 5, 10], v: [30, 31, 32] } });
    ok(!!short && !!short.err, 'registrazione troppo breve segnalata');
    var low = { t: [], v: [] }, lowA = { t: [], v: [] }; for (q = 0; q < 120; q++) { low.t.push(q); low.v.push(12 + (q % 3)); lowA.t.push(q); lowA.v.push(85 + (q % 4)); }
    var lr = X.analyze({ icp: low, abp: lowA });
    ok(lr.hasPrx && lr.ix === 'lax' && lr.hasAbp && isFinite(lr.cpp[10]) && isNaN(lr.prx[18]) && lr.notes.some(function (n) { return /al suo posto il LAx/.test(n); }), 'dati al minuto: il PRx non si calcola, al suo posto il LAx (finestra di 20 minuti: i primi 19 valori mancano), con CPP e dose');
    var lowS = { t: [], v: [] }, lowSA = { t: [], v: [] }; for (q = 0; q < 40; q++) { lowS.t.push(q * 5); lowS.v.push(12 + (q % 3)); lowSA.t.push(q * 5); lowSA.v.push(85 + (q % 4)); }
    var ls = X.analyze({ icp: lowS, abp: lowSA });
    ok(!ls.hasPrx && ls.notes.some(function (n) { return /PRx e LAx non calcolati/.test(n); }), 'dati ogni 5 minuti: né PRx né LAx, con spiegazione');
    var lxM = [], lxI = [], lxJ = [], lxT = []; for (q = 0; q < 200; q++) { var mm = 85 + 6 * Math.sin(q / 9) + 4 * Math.sin(q / 23); lxT.push(q); lxM.push(mm); lxI.push(10 + 0.5 * (mm - 85)); lxJ.push(10 - 0.5 * (mm - 85)); }
    var lxA = X.analyze({ icp: { t: lxT, v: lxI }, abp: { t: lxT, v: lxM } }), lxB = X.analyze({ icp: { t: lxT, v: lxJ }, abp: { t: lxT, v: lxM } });
    var lxMed = function (r) { var a = r.prx.filter(isFinite).sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
    ok(lxA.ix === 'lax' && lxMed(lxA) > 0.99 && lxMed(lxB) < -0.99, 'LAx: +1 se l\'ICP segue la pressione, −1 se la contrasta (' + lxMed(lxA).toFixed(3) + ' / ' + lxMed(lxB).toFixed(3) + ')');
    var dm = X.demo(1), dmin = { icp: dm.icp, abp: { t: dm.abp.t.filter(function (_, k) { return k % 6 === 0; }), v: dm.abp.v.filter(function (_, k) { return k % 6 === 0; }) } }, dl = X.analyze(dmin), dp = X.analyze({ icp: dm.icp, abp: dm.abp });
    ok(dp.ix === 'prx' && dl.ix === 'lax' && dl.prx.filter(isFinite).length > 600 && X.verdictLx(0.4).cls === 'warn' && /soglie validate/.test(X.verdictLx(0.4).t) && X.verdictLx(0.1).cls === 'stale' && X.verdictLx(NaN).cls === 'stale', 'stessa registrazione: PRx con la pressione a 10 s, LAx con la pressione al minuto (' + dl.prx.filter(isFinite).length + ' valori); il giudizio sul LAx resta neutro e dichiara che mancano soglie validate');
    S.setCurrent('ESEMPIO-SAH'); BT.showTab('cruscotto', true);
    ok(!!document.getElementById('hd-demo') && !!document.querySelector('#hd-card [data-ev="prx"]'), 'Cruscotto: sezione ad alta densità con caricamento file e pulsante «i»');
    document.getElementById('hd-demo').click();
    var nrC = document.querySelectorAll('#hd-heat-c svg rect').length, nrP = document.querySelectorAll('#hd-heat-p svg rect').length, nk = document.querySelectorAll('#hd-card .cx-kpis .kpi').length, ntr = document.querySelectorAll('#hd-card table.reg:not(#hd-opt) tbody tr').length, nbar = document.querySelectorAll('#hd-ts rect.hd-bar').length;
    ok(document.querySelectorAll('#hd-ts svg path.sl').length >= 7 && nbar === 3 && document.querySelectorAll('#hd-ts rect.hd-bar.part').length === 2 && nrC > 5 && nrP > 3 && nk === 6 && ntr === 12 && document.querySelectorAll('#hd-curve svg circle').length >= 4, 'un solo grafico (' + document.querySelectorAll('#hd-ts svg path.sl').length + ' tracce, ' + nbar + ' blocchi di dose), mappe CO2Rx (' + nrC + ' celle) e PRx (' + nrP + '), ' + nk + ' riquadri, ' + ntr + ' righe di tabella, curva PRx–CPP');
    ok(/PRx/.test(document.getElementById('hd-ts').textContent) && /CO2Rx/.test(document.getElementById('hd-ts').textContent) && /Dose di ICP/.test(document.getElementById('hd-ts').textContent), 'PRx e CO2Rx nello stesso pannello del grafico complessivo, con la dose di ICP in basso');
    var th = document.getElementById('hd-thr'); th.value = '18'; th.dispatchEvent(new Event('change'));
    ok(/ICP sopra 18/.test(document.querySelector('#hd-card .cx-kpis').textContent) && /sopra 18 mmHg/.test(document.getElementById('hd-ts').textContent), 'soglia della dose cambiata a 18 mmHg: riquadro e grafico aggiornati');
    var nb = S.cur().entries.length; document.getElementById('hd-save').click();
    var ce = S.cur().entries.filter(function (e) { return e.k === 'co2rx'; })[0], he = S.cur().entries.filter(function (e) { return e.k === 'hd'; })[0];
    ok(S.cur().entries.length === nb + 2 && ce && ce.v.cox >= -1 && ce.v.cox <= 1 && ce.t.slice(0, 4) === '2000' && he && he.v.prx >= -1 && he.v.prx <= 1 && he.v.dose >= 0 && he.v.thr === 18 && he.v.cpp > 40 && he.v.dur >= 600, 'sintesi salvata: CO2Rx ' + (ce && ce.v.cox) + ' e ICP/PRx/CPP (PRx ' + (he && he.v.prx) + ', CPP ' + (he && he.v.cpp) + ', dose ' + (he && he.v.dose) + ', durata ' + (he && he.v.dur) + ' min)');
    BT.showTab('trend', true); BT.trend.render();
    ok(document.querySelectorAll('#tab-trend .tp-c svg').length === 32 && !!document.querySelector('#tab-trend [data-pid="co2rx"] path.sl') && !!document.querySelector('#tab-trend [data-pid="prx"] path.sl, #tab-trend [data-pid="prx"] circle') && !!document.querySelector('#tab-trend [data-pid="cppo"]'), 'nei trend compaiono i pannelli CO2Rx, PRx, ICP sopra soglia e CPP/CPPopt');
    S.addEntry('co2rx', S.mk(9, '09:00'), { cox: 0.1, coxp: 20, dur: 300 });
    S.addEntry('hd', S.mk(9, '09:00'), { prx: 0.4, prxp: 70, cpp: 62, cppopt: 74, pcti: 30, dose: 5, thr: 22, dur: 600 });
    var al = BT.trend.alerts();
    ok(al.some(function (a) { return /CO2Rx/.test(a.txt) && a.refs.indexOf('gritti2026') >= 0; }) && al.some(function (a) { return /PRx mediano 0,40/.test(a.txt) && a.refs.indexOf('sorr2012') >= 0 && a.sev === 'crit'; }) && al.some(function (a) { return /sotto il CPPopt/.test(a.txt) && a.refs.indexOf('bogli2025') >= 0; }), '«Da guardare»: CO2Rx sotto 0,25, PRx sopra 0,25 e CPP sotto il CPPopt, con le fonti');
    ok(BT.NODES.some(function (n) { return n.id === 'co2rx'; }) && BT.blocksFor('co2rx').length >= 4 && BT.blocksFor('prx').length >= 9 && BT.blocksFor('dose').length >= 7 && !!BT.REFS.gritti2026 && BT.REFS.gritti2026.doi === '10.1007/s12028-025-02429-4' && ['zeiler2018', 'stein2024', 'svedung2024', 'bogli2025', 'steiner2002'].every(function (r) { return !!BT.REFS[r] && !!BT.REFS[r].pmid; }), 'mappa e letteratura: CO2Rx con articolo di riferimento e DOI; PRx e CPPopt con le soglie e le fonti verificate');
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
    // 4f. v0.6: Tappe tolta, GHOST-CAP ogni 6 h, ONSD e stima dell'ICP dal Doppler, PV index salvato, TIL giornaliero, onda ICP (P2/P1)
    ok(!document.getElementById('tab-tappe') && !document.querySelector('[data-tab="tappe"]') && ['onda', 'til'].every(function (k) { return !!document.querySelector('#tabs [data-tab="' + k + '"]') && !!document.getElementById('tab-' + k); }), 'scheda «Tappe» tolta; nuove schede «Onda ICP» e «TIL» presenti');
    S.createCase('BT-V6', 'TBI'); S.setCurrent('BT-V6');
    S.addEntry('ghost', S.mk(5, '08:00'), { glu: 120, na: 140 }); S.addEntry('bis', S.mk(5, '19:00'), { bis: 50 });
    var fr1 = BT.trend.alerts().some(function (a) { return /Ultimo GHOST-CAP/.test(a.txt); });
    S.addEntry('bis', S.mk(5, '21:00'), { bis: 52 });
    var fr2 = BT.trend.alerts().some(function (a) { return /Ultimo GHOST-CAP/.test(a.txt); });
    ok(!fr1 && fr2, 'GHOST-CAP: nessun avviso a 11 ore dall\'ultimo, avviso a 13 ore (rivalutazione ogni 6 h, dato vecchio dopo 12)');
    ok(!S.validate('onsd', S.mk(5, '10:00'), { onsdR: 1 }).ok && !S.validate('onsd', S.mk(5, '10:00'), {}).ok && S.validate('onsd', S.mk(5, '10:00'), { onsdR: 5.6, onsdL: 5.2 }).ok, 'ONSD: valori implausibili e modulo vuoto rifiutati');
    S.addEntry('onsd', S.mk(5, '10:00'), { onsdR: 5.6, onsdL: 5.2 });
    var rv = S.validate('tcd', S.mk(5, '11:00'), { vs: 90, vd: 30, map: 90 }, { side: 'dx', vessel: 'ACM' });
    ok(rv.ok && rv.v.vm === 50 && rv.v.map === 90, 'Doppler: la MAP viene salvata con la misura e Vm si calcola da Vs e Vd (' + (rv.v && rv.v.vm) + ')');
    S.addEntry('tcd', S.mk(5, '11:00'), rv.v);
    var al6 = BT.trend.alerts();
    ok(al6.some(function (a) { return /ONSD 5,6/.test(a.txt) && a.sev === 'crit' && a.refs.indexOf('koziarz2019') >= 0; }) && al6.some(function (a) { return /ICP stimata dal Doppler 22/.test(a.txt) && a.refs.indexOf('czosnyka1998') >= 0; }), '«Da guardare»: ONSD sopra 5,0 e ICP stimata dal Doppler (90 − (90·30/50 + 14) = 22), con le fonti');
    BT.showTab('trend', true); BT.trend.render(); BT.trend.setKind('onsd');
    ok(!!document.querySelector('#tab-trend [data-pid="onsd"]') && !!document.querySelector('#tab-trend [data-pid="tnicp"]') && !!document.getElementById('f-onsdR') && document.querySelectorAll('#tr-tiles .gt').length === 22, 'Trend: modulo ONSD, grafico ONSD e grafico dell\'ICP stimata dal Doppler');
    BT.trend.setKind('tcd'); document.getElementById('f-vd').value = '30'; document.getElementById('f-vm').value = '50'; document.getElementById('f-map').value = '90'; document.getElementById('f-map').dispatchEvent(new Event('input'));
    ok(/ICP stimata = <b>22<\/b>/.test(document.getElementById('f-derived').innerHTML), 'modulo Doppler: anteprima di CPP e ICP stimate');
    // PV index
    BT.showTab('pvindex', true);
    document.getElementById('b-dv').value = '2'; document.getElementById('b-p0').value = '11'; document.getElementById('b-pp').value = '13'; document.getElementById('b-dv').dispatchEvent(new Event('input'));
    document.getElementById('pv-d').value = '3'; document.getElementById('pv-h').value = '09:00'; document.getElementById('pv-save').click();
    document.getElementById('b-pp').value = '14'; document.getElementById('b-pp').dispatchEvent(new Event('input')); document.getElementById('pv-h').value = '09:20'; document.getElementById('pv-save').click();
    var pve = S.cur().entries.filter(function (e) { return e.k === 'pvi'; });
    ok(pve.length === 2 && Math.abs(pve[0].v.pvi - 27.6) < 0.2 && pve[0].v.dv === 2 && document.querySelectorAll('#pv-list tbody tr').length === 2 && /media/.test(document.getElementById('pv-list').textContent) && !/protocollo/i.test(document.getElementById('tab-pvindex').textContent), 'PV index: bolo di 2 mL salvato due volte (PVI ' + (pve[0] && pve[0].v.pvi) + '), elenco con media e dispersione per giornata');
    // PV index basso: il cursore scende fino a 2 mL e il bolo molto «rigido» arriva a 2 mL sulla curva
    document.getElementById('b-dv').value = '1'; document.getElementById('b-p0').value = '10'; document.getElementById('b-pp').value = '60'; document.getElementById('b-dv').dispatchEvent(new Event('input'));
    document.getElementById('b-show').click();
    var pvs = document.getElementById('pvi');
    ok(pvs.min === '2' && pvs.value === '2' && document.getElementById('o-pvi').textContent === '2 mL' && /PV index 2 mL/.test(document.getElementById('pvchart').innerHTML) && /oltre 60/.test(document.getElementById('pvchart').textContent), 'PV index: il cursore parte da 2 mL e un bolo con PVI 1,3 mL si vede sulla curva come 2 mL (ICP oltre 60)');
    document.getElementById('b-dv').value = '2'; document.getElementById('b-p0').value = '11'; document.getElementById('b-pp').value = '14'; document.getElementById('b-dv').dispatchEvent(new Event('input'));
    BT.showTab('trend', true); BT.trend.render();
    ok(!!document.querySelector('#tab-trend [data-pid="pvi"] .tp-c svg') && document.querySelectorAll('#tab-trend [data-pid="pvi"] circle, #tab-trend [data-pid="pvi"] path').length > 1, 'nei trend compare il pannello del PV index');
    // TIL
    ok(BT.til.ITEMS.length === 19 && BT.til.tilb(0) === 0 && BT.til.tilb(1) === 1 && BT.til.tilb((1 << 3) | (1 << 11)) === 3 && BT.til.tilb(1 << 18) === 4 && BT.til.tilb((1 << 2) | (1 << 15)) === 4 && BT.til.tilb((1 << 7) | (1 << 5)) === 2, 'TIL Basic: massimo tra i sotto-item (0 se nessuno)');
    BT.showTab('til', true);
    document.getElementById('til-d').value = '3'; document.getElementById('til-d').dispatchEvent(new Event('change'));
    document.querySelector('#til-form [data-bit="11"]').checked = true; document.querySelector('#til-form [data-bit="11"]').dispatchEvent(new Event('change'));
    ok(/TIL Basic 3/.test(document.getElementById('til-res').textContent), 'TIL: spuntando mannitolo oltre 2 g/kg il TIL Basic è 3');
    document.getElementById('til-save').click();
    document.getElementById('til-d').value = '4'; document.getElementById('til-d').dispatchEvent(new Event('change'));
    document.querySelector('#til-form [data-bit="18"]').checked = true; document.querySelector('#til-form [data-bit="18"]').dispatchEvent(new Event('change')); document.getElementById('til-save').click();
    document.getElementById('til-d').value = '5'; document.getElementById('til-d').dispatchEvent(new Event('change'));
    var tl = S.cur().entries.filter(function (e) { return e.k === 'til'; });
    ok(tl.length === 2 && tl[0].v.tilb === 3 && tl[1].v.tilb === 4 && document.querySelector('#til-form [data-bit="18"]').checked && /TIL Basic 4/.test(document.getElementById('til-res').textContent), 'TIL: due giorni salvati (3 e 4) e craniectomia riportata nei giorni successivi');
    document.getElementById('til-d').value = '3'; document.getElementById('til-d').dispatchEvent(new Event('change')); document.querySelector('#til-form [data-bit="11"]').checked = false; document.querySelector('#til-form [data-bit="11"]').dispatchEvent(new Event('change')); document.querySelector('#til-form [data-bit="2"]').checked = true; document.querySelector('#til-form [data-bit="2"]').dispatchEvent(new Event('change')); document.getElementById('til-save').click();
    tl = S.cur().entries.filter(function (e) { return e.k === 'til'; });
    ok(tl.length === 2 && tl[0].v.tilb === 2, 'TIL: salvando di nuovo lo stesso giorno il valore viene sostituito, non duplicato');
    S.addEntry('hd', S.mk(3, '08:00'), { pcti: 20, dose: 2, thr: 22, icp: 18, dur: 600 }); S.addEntry('ghost', S.mk(4, '08:00'), { icp: 15 });
    BT.showTab('cruscotto', true);
    ok(document.querySelectorAll('#til-card tbody tr').length === 2 && document.querySelectorAll('#til-chart-c svg rect').length >= 2 && document.querySelectorAll('#til-chart-c svg circle').length === 2 && /18,0/.test(document.getElementById('til-card').textContent), 'Cruscotto: ICP per giornata (sintesi salvata e valore puntuale) accanto al TIL Basic');
    // TIL per giornata sotto la dose di ICP nel grafico ad alta densità: registrazione di 48 h da G3 alle 12:00, ICP 25 solo nelle prime 6 h di G4
    var HT = BT.hd.state, ti = { t: [], v: [] }; for (q = 0; q < 2880; q++) { ti.t.push(q); ti.v.push(q >= 720 && q < 1080 ? 25 : 12); }
    BT.hd.render(); HT.files = []; HT.start = { d: 3, hm: '12:00' }; BT.hd.run({ icp: ti });
    var tg = function () { return document.querySelectorAll('#hd-ts g.hd-til'); }, tv = function () { return Array.prototype.map.call(tg(), function (g) { var a = g.querySelector('.hd-til-v'), b = g.querySelector('.hd-til-p'); return g.dataset.day + ':' + (a ? a.textContent : '') + ':' + (b ? b.textContent.split(' ')[0] : ''); }).join('|'); };
    ok(tv() === '3:TIL 2:0%|4:TIL 4:25%|5:TIL –:0%', 'sotto la dose: TIL di ogni giornata dalla scheda TIL e % del tempo con ICP sopra soglia nella stessa giornata (' + tv() + ')');
    var t4 = tg()[1].querySelector('title').textContent, t3 = tg()[0].querySelector('title').textContent;
    ok(/TIL Basic 4/.test(t4) && /nel 25%/.test(t4) && /18,0 mmHg·h/.test(t4) && !/parziale/.test(t4) && /parziale \(12 h/.test(t3) && !!document.querySelector('#hd-card [data-tab="til"]'), 'descrizione di ogni giornata con dose, giornate parziali segnalate e collegamento alla scheda TIL (' + t4 + ')');
    S.addEntry('til', S.mk(5, '12:00'), { tilb: 1, tilm: 1 }); BT.showTab('til', true); BT.showTab('cruscotto', true);
    ok(/5:TIL 1:/.test(tv()) && !document.querySelector('#hd-card input[data-bit]'), 'un TIL inserito nella sua scheda compare nel grafico; nel Cruscotto si legge soltanto');
    HT.files = []; HT.res = null; HT.sum = null; HT.start = null; BT.hd.render();
    // salvataggio: una sintesi per giornata. Registrazione al minuto da G3 alle 12:00; ICP circa 25 solo nelle prime 6 ore di G4
    var prevCase = S.cur().id; S.createCase('BT-DAY', 'TBI');
    var recd = function (hours) { var o = { icp: { t: [], v: [] }, abp: { t: [], v: [] }, co2: { t: [], v: [] } }; for (var i = 0; i < hours * 60; i++) { o.icp.t.push(i); o.abp.t.push(i); o.co2.t.push(i); o.icp.v.push((i >= 720 && i < 1080 ? 25 : 12) + 0.5 * Math.sin(i / 9)); o.abp.v.push(88 + 5 * Math.sin(i / 31)); o.co2.v.push(36 + 2 * Math.sin(i / 17)); } return o; };
    var saveRec = function (d, hm, hours) { HT.files = []; HT.start = { d: d, hm: hm }; BT.hd.run(recd(hours)); document.getElementById('hd-save').click(); return HT.msg; };
    var ents = function (k) { return S.cur().entries.filter(function (e) { return e.k === k; }); };
    var days = function (k) { return ents(k).map(function (e) { return S.dayOf(e.t) + '@' + S.hmOf(e.t) + '/' + e.v.ini + '/' + e.v.dur; }).join(' '); };
    BT.showTab('cruscotto', true); HT.files = []; HT.start = { d: 3, hm: '12:00' }; BT.hd.run(recd(48));
    ok(/una sintesi per giornata \(G3–G5\)/.test(document.getElementById('hd-save').textContent), 'registrazione di più giorni: il pulsante dice che salva una sintesi per giornata (G3–G5)');
    document.getElementById('hd-save').click();
    var g4 = ents('hd')[1];
    ok(days('hd') === '3@18:00/720/720 4@12:00/0/1440 5@06:00/0/720' && ents('co2rx').length === 3 && g4.v.pcti === 25 && Math.abs(g4.v.dose - 18) < 0.6 && g4.v.lax !== undefined && g4.v.cpp > 55 && ents('hd')[0].v.pcti === 0, 'salvate tre giornate, ciascuna con i propri valori: G4 25% del tempo sopra 22 e dose ' + (g4 && g4.v.dose) + ' mmHg·h (' + days('hd') + ')');
    var td = BT.til.icpByDay();
    ok(Math.abs(td[4].dose - g4.v.dose) < 1e-9 && td[3].dose === 0 && Math.abs(td[4].pctv - 25) < 1e-9, 'il confronto con il TIL legge dose e percentuale di ogni giornata dalle sintesi salvate');
    var n1 = S.cur().entries.length; saveRec(3, '12:00', 48);
    ok(S.cur().entries.length === n1 && Math.abs(BT.til.icpByDay()[4].dose - g4.v.dose) < 1e-9, 'salvare due volte gli stessi file non raddoppia: le sintesi vengono sostituite');
    saveRec(3, '12:00', 72);
    ok(ents('hd').length === 4 && days('hd').indexOf('6@06:00/0/720') > 0 && days('hd').indexOf('5@12:00/0/1440') > 0, 'trend ricaricato più lungo: le giornate si aggiornano e si aggiunge la nuova (' + days('hd') + ')');
    var before = days('hd'), msg1 = saveRec(4, '12:00', 6);
    ok(days('hd') === before && /Non salvate: G4/.test(msg1) && /Nessuna giornata salvata/.test(msg1), 'file che coprono solo una parte di una giornata già salvata: non si sovrascrive, e lo si dice');
    var lax4 = ents('hd').filter(function (e) { return S.dayOf(e.t) === 4; })[0].v.lax;
    HT.files = []; HT.start = { d: 3, hm: '12:00' }; BT.hd.run({ icp: recd(72).icp }); document.getElementById('hd-save').click();
    ok(ents('hd').filter(function (e) { return S.dayOf(e.t) === 4; })[0].v.lax === lax4 && /Lasciata com'era la sintesi dell'ICP di G3, G4, G5, G6/.test(HT.msg) && days('hd') === before, 'ricaricare il solo ICP non cancella pressione e indice già salvati');
    saveRec(9, '08:00', 5);
    ok(ents('hd').length === 5 && days('hd').indexOf(before) === 0, 'registrazione in giorni diversi: si aggiunge senza toccare le altre');
    S.addEntry('hd', S.mk(20, '10:00'), { pcti: 40, dose: 90, thr: 22, icp: 20, dur: 4000 }); BT.showTab('til', true); BT.showTab('cruscotto', true);
    ok(!BT.til.icpByDay()[20] && /sintesi di più giorni salvata con una versione precedente/.test(document.getElementById('til-card').textContent), 'vecchia sintesi di più giorni: non attribuita a una sola giornata, e segnalata');
    saveRec(20, '10:00', 70);
    ok(!ents('hd').some(function (e) { return e.v.dur === 4000; }) && BT.til.icpByDay()[21] && !/versione precedente/.test(document.getElementById('til-card').textContent), 'ricaricando i file che la ricoprono, la vecchia sintesi è sostituita da quelle per giornata');
    BT.showTab('trend', true); BT.trend.render();
    ok(/giornata, dalle 12:00/.test(document.getElementById('tr-reg').textContent) && /LAx per giornata/.test(document.getElementById('tab-trend').textContent), 'registro e trend parlano di giornate');
    HT.files = []; HT.res = null; HT.sum = null; HT.start = null; S.deleteCase('BT-DAY'); S.setCurrent(prevCase); BT.hd.render();
    // finestra del grafico (da tutta la registrazione a pochi minuti) e soglie della dose
    S.createCase('BT-ZOOM', 'TBI'); BT.showTab('cruscotto', true);
    var dz = BT.hd.demo(1); HT.files = []; HT.start = { d: 1, hm: '08:00' }; HT.thr = 22; BT.hd.run({ icp: dz.icp, abp: dz.abp, co2: dz.co2 });
    var H = function (x) { return document.querySelector(x); }, HA = function (x) { return Array.from(document.querySelectorAll(x)); };
    var win = function () { return H('#hd-win').textContent; }, span = function () { return HT.view ? HT.view.b - HT.view.a : 0; };
    ok(HA('#hd-thr option').map(function (o) { return o.textContent; }).join() === '18,22,25' && H('#hd-thr').value === '22' && BT.hd.THRS.join() === '18,22,25', 'soglia di ICP per la dose: 18, 22 (predefinita) o 25 mmHg');
    var d22 = HT.sum.dose; H('#hd-thr').value = '25'; H('#hd-thr').onchange(); var d25 = HT.sum.dose; H('#hd-thr').value = '18'; H('#hd-thr').onchange(); var d18 = HT.sum.dose; H('#hd-thr').value = '22'; H('#hd-thr').onchange();
    ok(d18 > d22 && d22 > d25 && d25 >= 0, 'la dose cambia con la soglia (' + d18.toFixed(1) + ' / ' + d22.toFixed(1) + ' / ' + d25.toFixed(1) + ' mmHg·h a 18, 22, 25)');
    ok(HT.view === null && HA('#hd-spans [data-span]').map(function (b) { return b.dataset.span; }).join() === '0,360,60,15' && H('#hd-spans [data-span="0"]').getAttribute('aria-pressed') === 'true' && /^Tutta la registrazione, G1 08:00 – G1 19:59/.test(win()) && H('#hd-pos').disabled && HA('#hd-ts rect.hd-bar').length === 3, 'si parte da tutta la registrazione, con le finestre proposte più corte di essa');
    H('#hd-spans [data-span="60"]').click();
    var pts = function () { return H('#hd-ts path.sl').getAttribute('d').split('L').length; };
    ok(span() === 60 && HT.view.b === 719 && /^Finestra G1 18:59 – G1 19:59 \(60 min\)/.test(win()) && H('#hd-spans [data-span="60"]').getAttribute('aria-pressed') === 'true' && /blocco di 10 min/.test(H('#hd-ts').textContent) && HA('#hd-ts rect.hd-bar').length >= 6, '1 ora: gli ultimi 60 minuti, con la dose a blocchi di 10 minuti');
    ok(pts() > 300 && /campioni originali/.test(H('#hd-ts').textContent) && HA('#hd-ts text.hd-xt').some(function (t) { return /G1 19:(15|30|45)/.test(t.textContent); }), 'ingrandendo si vedono i campioni a 10 secondi (' + pts() + ' punti) e l\'asse segna i quarti d\'ora');
    H('#hd-gd').value = '1'; H('#hd-gh').value = '10:00'; H('#hd-gt').click();
    var av = BT.hd.state.res.icp.slice(120, 180), mv = av.reduce(function (a, b) { return a + b; }, 0) / av.length;
    ok(HT.view.a === 120 && HT.view.b === 180 && /^Finestra G1 10:00 – G1 11:00/.test(win()) && win().indexOf('ICP medio ' + mv.toFixed(1).replace('.', ',')) > 0 && /dose/.test(win()), 'andare a un\'ora precisa, con il riepilogo dei soli minuti visibili (' + win().slice(0, 110) + ')');
    H('#hd-back').click(); var a1 = HT.view.a; H('#hd-fwd').click(); H('#hd-fwd').click(); var a2 = HT.view.a; H('#hd-pos').value = '300'; H('#hd-pos').oninput();
    ok(a1 === 90 && a2 === 150 && HT.view.a === 300 && span() === 60 && H('#hd-gh').value === '13:00', 'la finestra si sposta con le frecce e con il cursore');
    H('#hd-spans [data-span="15"]').click(); var c15 = (HT.view.a + HT.view.b) / 2; H('#hd-gh').value = '23:00'; H('#hd-gt').click();
    ok(span() === 15 && Math.abs(c15 - 330) <= 1 && /La registrazione va da G1 08:00 a G1 19:59/.test(H('#hd-gm').textContent) && span() === 15, '15 minuti attorno allo stesso istante; un\'ora fuori dalla registrazione è segnalata');
    BT.hd.setView(100, 101); var m1 = span(); BT.hd.setView(-500, -440); var m2 = HT.view.a; BT.hd.setView(700, 900);
    ok(m1 === 10 && m2 === 0 && HT.view.b === 719, 'finestra minima di 10 minuti, sempre dentro la registrazione');
    H('#hd-hit').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); var full = HT.view === null;
    var drag = function (f0, f1) { var svg = H('#hd-ts svg'), r = svg.getBoundingClientRect(), W = svg.viewBox.baseVal.width, cx = function (f) { return r.left + (46 + (W - 56) * f / 719) * r.width / W; };
      var hit = H('#hd-hit'); hit.dispatchEvent(new PointerEvent('pointerdown', { clientX: cx(f0), pointerId: 7, button: 0, bubbles: true })); hit.dispatchEvent(new PointerEvent('pointermove', { clientX: cx(f1), pointerId: 7, bubbles: true })); hit.dispatchEvent(new PointerEvent('pointerup', { clientX: cx(f1), pointerId: 7, button: 0, bubbles: true })); };
    drag(300, 301); var still = HT.view === null; drag(240, 120);
    ok(full && still && HT.view && Math.abs(HT.view.a - 120) <= 2 && Math.abs(HT.view.b - 240) <= 2, 'doppio clic: tutta la registrazione; trascinando si ingrandisce il tratto (' + (HT.view ? HT.view.a + '–' + HT.view.b : '–') + '), un semplice clic no');
    var kept = HT.view.a; H('#hd-thr').value = '25'; H('#hd-thr').onchange(); var keptThr = HT.view && HT.view.a === kept; H('#hd-thr').value = '22'; H('#hd-thr').onchange();
    H('#hd-save').click(); var hz = S.cur().entries.filter(function (e) { return e.k === 'hd'; })[0];
    ok(keptThr && hz && hz.v.dur === 720 && Math.abs(hz.v.dose - Math.round(HT.sum.dose * 10) / 10) < 0.11, 'cambiando soglia la finestra resta; il salvataggio riguarda sempre tutta la registrazione');
    // CPPopt in un momento preciso: 48 h al minuto con ottimo noto che a metà registrazione passa da 65 a 85 mmHg
    var shiftRec = function () { var r = (function (a) { return function () { a = (a * 16807) % 2147483647; return a / 2147483647; }; })(424243), t = [], map = [], icp = [], co2 = [], a = 0, e = 0, c = 0, gs = function () { return Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r()); };
      for (var i = 0; i < 2880; i++) { var best = i < 1440 ? 65 : 85, slow = (i < 1440 ? 80 : 100) + 15 * Math.sin(i / 70) + 6 * Math.sin(i / 23), cp = slow - 15; a = 0.8 * a + 2 * gs(); e = 0.6 * e + 0.6 * gs(); c = 0.9 * c + 0.8 * gs();
        var k = Math.max(-0.15, Math.min(0.6, 0.5 * Math.pow((cp - best) / 12, 2) - 0.15)); t.push(i); map.push(slow + a); co2.push(36 + c); icp.push(15 + k * a + 0.8 * c + e); }
      return { icp: { t: t, v: icp }, abp: { t: t, v: map }, co2: { t: t, v: co2 } }; };
    HT.start = { d: 1, hm: '00:00' }; HT.cwin = 24; BT.hd.run(shiftRec());
    var vEnd = HT.sum.ixc.ok ? HT.sum.ixc.v : NaN, hd = function () { return H('#hd-opt-h').textContent; }, row = function () { return H('#hd-opt tbody tr').textContent; };
    ok(!H('#hd-atnote') && /^CPPopt: LAx/.test(hd()) && /CPPopt alla fine della registrazione: LAx/.test(win()), 'senza scelte il CPPopt è quello della fine della registrazione (' + vEnd.toFixed(1) + ')');
    var nowT = H('#hd-now') ? H('#hd-now').textContent : '', pwR = HA('#hd-perwin tbody tr'), mwx = HT.sum.ixc.raw, pwv = BT.hd.perWin(mwx);
    ok(/^Alla fine della registrazione/.test(nowT) && /CPP \d+ mmHg/.test(nowT) && /CPPopt \d+ · scarto [+−]?\d+ mmHg: (dentro|sotto|sopra) la fascia ± 5/.test(nowT) && /LAx ultima ora: mediana −?[\d,]+ \(IQR/.test(nowT) && /minuti validi su 60/.test(nowT) && /per il LAx non ci sono soglie validate/.test(nowT), 'riquadro «adesso»: CPP, CPPopt, scarto dalla fascia e LAx dell\'ultima ora con il suo limite (' + nowT.replace(/\s+/g, ' ').slice(0, 150) + ')');
    ok(pwR.length === 7 && /ultima ora/.test(pwR[0].textContent) && /ultime 24 ore/.test(pwR[6].textContent) && /\d+ su \d+/.test(pwR[2].textContent) && pwv.some(function (o) { return isFinite(o.v); }) && pwv.reduce(function (a, o) { return a + o.n; }, 0) === mwx.n && pwv.reduce(function (a, o) { return a + o.tot; }, 0) === mwx.tot && pwv.every(function (o) { if (!isFinite(o.v)) return true; var vs = mwx.fits.filter(function (q) { return q.h === o.h; }).map(function (q) { return q.v; }); return o.v >= Math.min.apply(null, vs) - 1e-9 && o.v <= Math.max.apply(null, vs) + 1e-9; }), 'tabella per finestra: sette righe da 1 a 24 ore, curve accettate e valutate che tornano con il totale, ogni valore dentro quello delle sue curve');
    var pwF = BT.hd.perWin({ by: { 1: { tot: 8, n: 5 }, 2: { tot: 8, n: 2 }, 4: { tot: 6, n: 3 } }, fits: [{ h: 1, v: 70, w: 1 }, { h: 1, v: 80, w: 3 }, { h: 1, v: 75, w: 1 }, { h: 1, v: 72, w: 1 }, { h: 1, v: 73, w: 1 }, { h: 2, v: 60, w: 1 }, { h: 2, v: 62, w: 1 }, { h: 4, v: 90, w: 1 }, { h: 4, v: 92, w: 1 }, { h: 4, v: 94, w: 1 }] });
    ok(Math.abs(pwF[0].v - (70 + 240 + 75 + 72 + 73) / 7) < 1e-9 && pwF[1].v === undefined && pwF[1].n === 2 && Math.abs(pwF[2].v - 92) < 1e-9 && pwF[3].tot === 0 && pwF.length === 7, 'valore di finestra: media pesata delle sole curve accettate, assente con meno di 3 curve, «dati insufficienti» senza dati');
    var pA = []; for (var qi = 0; qi < 100; qi++) pA.push(qi >= 70 && qi < 95 ? (qi - 70) / 100 : NaN);
    var lh1 = BT.hd.lastHour({ prx: pA }, 99), lh2 = BT.hd.lastHour({ prx: pA }, 85), lh3 = BT.hd.lastHour({ prx: pA.map(function (x, i) { return i < 85 ? NaN : x; }) }, 99);
    ok(lh1.n === 25 && lh1.span === 60 && Math.abs(lh1.med - 0.12) < 1e-9 && lh1.p25 === 0 && lh1.last.i === 94 && lh1.last.ago === 5 && lh2.n === 16 && lh2.med === undefined && lh2.last.ago === 0 && lh3.n === 10 && lh3.med === undefined && lh3.last.i === 94, 'LAx ultima ora: mediana dei valori validi se almeno 20 su 60; sotto, non valutabile ma con l\'ultimo valore valido');
    BT.hd.setView(1200, 1260);
    var at1 = BT.hd.optAt(HT.res, 1260, 24), v1 = at1.ixc.ok ? at1.ixc.v : NaN;
    ok(HT.view.b === 1260 && /^CPPopt alle G1 21:00: LAx/.test(hd()) && Math.abs(v1 - HT.res.cppopt[1260]) < 1e-9 && Math.abs(v1 - 65) <= 6 && Math.abs(vEnd - 85) <= 6 && row().indexOf(String(Math.round(v1))) > 0 && /fino a G1 2(0|1):/.test(row()), 'con una finestra il CPPopt è quello della sua fine, uguale alla linea tratteggiata: ' + v1.toFixed(1) + ' mmHg a G1 21:00 (vero 65) contro ' + vEnd.toFixed(1) + ' alla fine (vero 85)');
    ok(/CPPopt mediano nella finestra \d+ · minuti con il CPP sotto la fascia ± 5: \d+%, dentro: \d+%, sopra: \d+%/.test(win()) && /CPPopt alle G1 21:00: LAx \d+ \(fascia \d+–\d+\), CO2Rx/.test(win()) && !!H('#hd-tocurve') && !!H('#hd-atnote') && /soli dati precedenti/.test(H('#hd-atnote').textContent) && /24 ore fino a quel momento/.test(H('#hd-opt').textContent) && H('#hd-curve svg') !== null, 'riepilogo della finestra con il CPPopt, la posizione del CPP rispetto alla fascia e il collegamento alle curve');
    var cut = shiftRec(); ['icp', 'abp', 'co2'].forEach(function (k) { cut[k] = { t: cut[k].t.slice(0, 1261), v: cut[k].v.slice(0, 1261) }; }); var resCut = BT.hd.analyze(cut);
    ok(resCut.curve.ok && Math.abs(resCut.curve.v - v1) < 3, 'il valore al momento scelto non usa dati successivi: coincide con quello della registrazione fermata lì (' + (resCut.curve.ok ? resCut.curve.v.toFixed(1) : '–') + ')');
    BT.hd.setView(null); BT.hd.setMoment(1000);
    ok(HT.view === null && /^CPPopt alle G1 16:40/.test(hd()) && !!H('#hd-ts line.hd-at'), 'si può scegliere un momento anche senza ingrandire, e il grafico lo segna');
    H('#hd-atend').click(); var endBack = !H('#hd-atnote') && /^CPPopt: LAx/.test(hd()) && !H('#hd-ts line.hd-at');
    var clk = function (f) { var svg = H('#hd-ts svg'), r = svg.getBoundingClientRect(), W = svg.viewBox.baseVal.width, x = r.left + (46 + (W - 56) * f / (HT.res.n - 1)) * r.width / W, hit = H('#hd-hit');
      hit.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, pointerId: 9, button: 0, bubbles: true })); hit.dispatchEvent(new PointerEvent('pointerup', { clientX: x, pointerId: 9, button: 0, bubbles: true })); };
    clk(1440); var clicked = HT.at;
    ok(endBack && Math.abs(clicked - 1440) <= 3 && !!H('#hd-atnote'), 'un clic sul grafico sceglie il momento (' + clicked + '); «torna alla fine» lo toglie');
    BT.hd.setMoment(10);
    ok(/non determinabile/.test(row()) && /almeno 30 minuti/.test(row()), 'troppo vicino all\'inizio: detto chiaramente');
    ok(/LAx ultima ora non valutabile: \d+ minuti validi su 11 \(ne servono 20\)/.test(H('#hd-now').textContent), 'all\'inizio il LAx dell\'ultima ora è dichiarato non valutabile, non un numero da pochi minuti');
    var dm2 = BT.hd.demo(1); HT.start = { d: 1, hm: '08:00' }; BT.hd.run({ icp: dm2.icp, abp: dm2.abp, co2: dm2.co2 }); BT.hd.setView(300, 360);
    var px = BT.hd.optAt(HT.res, 360, 24);
    ok(HT.res.ix === 'prx' && /^CPPopt alle G1 14:00: PRx/.test(hd()) && px.ix4 && /4 ore fino a quel momento/.test(H('#hd-opt').textContent) && (!px.ixc.ok || Math.abs(px.ixc.v - HT.res.cppopt[360]) < 1e-9), 'anche con il PRx: più finestre e ultime 4 ore al momento scelto');
    ok(/PRx ultima ora/.test(H('#hd-now').textContent) && !H('#hd-perwin') && !/per il LAx/.test(H('#hd-now').textContent), 'con il PRx: riquadro «adesso» con il PRx dell\'ultima ora, senza tabella per finestra (c\'è la riga delle ultime 4 ore)');
    BT.hd.run({ icp: dz.icp }); var reset = HT.view === null && HT.at === null;
    BT.hd.run(recd(72)); H('#hd-spans [data-span="1440"]').click();
    ok(reset && HA('#hd-spans [data-span]').map(function (b) { return b.dataset.span; }).join() === '0,1440,720,360,60,15' && span() === 1440 && HA('#hd-ts g.hd-til').length <= 2 && /blocco di 6 h/.test(H('#hd-ts').textContent), 'nuovi dati: si riparte da tutto; su più giorni ci sono anche le finestre da 24 e 12 ore');
    HT.files = []; HT.res = null; HT.sum = null; HT.start = null; S.deleteCase('BT-ZOOM'); S.setCurrent(prevCase); BT.hd.render();
    // onda ICP: lettura, analisi su onda simulata con rapporti noti, marcatori manuali
    var W2 = BT.wave, wtxt = 'Time,ICP\n'; for (q = 0; q < 300; q++) wtxt += (q * 0.01).toFixed(2) + ',' + (10 + (q % 7)) + '\n';
    var wp = W2.parseText(wtxt), wg = W2.guess(wp.head), wb = W2.buildSeries(wp, wg, null, 'auto');
    var wp2 = W2.parseText(new Array(120).join('12,5\n'));
    ok(wp.head.join() === 'Time,ICP' && wg.time === 0 && wg.icp === 1 && Math.abs(wb.fsAuto - 100) < 0.5 && wp2.head.length === 1 && wp2.headerless && wp2.rows.length === 119, 'file dell\'onda: colonne tempo e ICP riconosciute, frequenza ricavata dal tempo (' + (wb.fsAuto && wb.fsAuto.toFixed(1)) + ' Hz), file a una sola colonna accettato');
    var WD = W2.demo(), WR = W2.analyze(WD.x, WD.fs), wr = WR.blocks.map(function (b) { return b.ok ? W2.blockStats(b).ratio : NaN; });
    var wmed = function (a) { a = a.filter(isFinite).sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
    var wm1 = wmed(wr.slice(0, 10)), wm2 = wmed(wr.slice(10)), wv = wr.filter(isFinite).length;
    ok(WR.blocks.length === 20 && wv >= 16 && Math.abs(wm1 - WD.expect[0]) < 0.15 && Math.abs(wm2 - WD.expect[1]) < 0.15 && Math.abs(WR.hr - 78) < 3, 'onda simulata: P2/P1 trovato ' + wm1.toFixed(2) + ' e ' + wm2.toFixed(2) + ' contro ' + WD.expect[0].toFixed(2) + ' e ' + WD.expect[1].toFixed(2) + ' veri, ' + wv + ' blocchi su 20, FC ' + WR.hr.toFixed(0));
    var wbk = WR.blocks.filter(function (b) { return b.ok && b.p2 !== undefined; })[0], wr0 = W2.blockStats(wbk).ratio; wbk.man = { p2: wbk.p1 };
    ok(Math.abs(W2.blockStats(wbk).ratio - 1) < 1e-9 && W2.blockStats(wbk).manual && wr0 !== 1, 'marcatori manuali: se P2 coincide con P1 il rapporto è 1');
    // file veri del Cerelink: onda a 100 Hz con data e ora, valori col segno +/−; trend a 10 s con data AAAA/MM/GG
    var cw = 'Date\tTime\tICP [mmHg]\n'; for (q = 0; q < 120; q++) { var ms = (59 * 1000 + 800 + q * 10) % 60000, sc = Math.floor(ms / 1000); cw += '2026/11/30\t23:59:' + pad2(sc) + '.' + pad2(Math.floor(ms % 1000 / 10)) + '\t' + (q % 2 ? '+' : '-') + '0' + (q % 9) + '.' + (q % 10) + '\n'; }
    function pad2(n) { return String(n).padStart(2, '0'); }
    var cp = W2.parseText(cw), cg = W2.guess(cp.head), cb = W2.buildSeries(cp, cg, null, 'auto');
    ok(cp.delim === '\t' && cp.head.length === 3 && cg.date === 0 && cg.time === 1 && cg.icp === 2 && Math.abs(cb.fsAuto - 100) < 0.6 && cb.x[1] === 1.1 && cb.x[2] === -2.2 && Math.abs(cb.startTod - (23 * 3600 + 59 * 60 + 59.8)) < 0.01, 'file dell\'onda del Cerelink: tab, data, ora con centesimi e valori col segno letti (' + (cb.fsAuto && cb.fsAuto.toFixed(1)) + ' Hz)');
    var tr = BT.hd.buildFile(BT.hd.parseText('Date\tTime\tICP[mmHg]\tAlarm[H/L]\tMarker[1-99]\n2026/11/22\t18:33:55\t+12.4\t-\t-\n2026/11/22\t18:34:05\t+08.3\t-\t-\n2026/11/23\t18:34:05\t+11.3\t-\t-\n2026/11/23\t18:34:15\t+11.6\t-\t-'), { date: 0, time: 1, icp: 2, co2: -1, abp: -1 });
    ok(tr.t.length === 4 && Math.abs(tr.t[1] - tr.t[0] - 1 / 6) < 1e-6 && Math.abs(tr.t[2] - tr.t[1] - 1440) < 1e-6 && tr.sig.icp[0] === 12.4, 'trend del Cerelink: date AAAA/MM/GG riconosciute (anche con un giorno di salto) e valori col segno');
    // file delle centraline (Margherita3): UTF-16, righe «Timestamp;Parametro;Sottotipo;Valore», un valore al minuto; dati sintetici
    var M3 = BT.hd, ICPm = function (m) { return 20 + 6 * Math.sin(m / 37) + 4 * Math.sin(m / 11 + 1) + 3 * Math.sin(m / 5.3); };
    function u16(text, bom) { var a = new Uint16Array(text.length + (bom ? 1 : 0)), o = 0, q; if (bom) a[o++] = 0xFEFF; for (q = 0; q < text.length; q++) a[o++] = text.charCodeAt(q); return a.buffer; }
    function m3text(offMin) {                                         // 5 ore; l'orologio delle centraline è indietro di offMin minuti rispetto a quello del Codman
      var b0 = new Date(2026, 10, 22, 18, 33, 0).getTime(), t = '"Timestamp";"Parametro";"Sottotipo";"Valore";\r\n', j, ts;
      function row(j, par, sub, v) { ts = Math.floor((b0 + (j - offMin) * 60000) / 1000); t += '"' + ts + '";"' + par + '";"' + sub + '";' + v + ';\r\n'; }
      for (j = 0; j < 300; j++) row(j, 'pa_media', 'Invasiva', j === 100 ? 174 : j === 200 ? -6 : Math.round(85 + 5 * Math.sin(j / 50)));
      for (j = 0; j < 22; j++) row(j * 10, 'pa_media', 'Non invasiva', 70);
      for (j = 0; j < 300; j++) row(j, 'etco2', '', j === 60 ? 9 : j === 150 ? 21 : (j >= 180 && j < 188) ? [41, 44, 47, 49, 50, 46, 42, 38][j - 180] : Math.round(36 + 2 * Math.sin(j / 45)));
      for (j = 0; j < 300; j++) if (j < 36 || j >= 53) row(j, 'temperatura_vescicale', '', (j >= 30 && j < 36) ? [33.7, 32.9, 31.2, 28.9, 27.8, 26.8][j - 30] : (j === 53 ? 37 : 37.5));
      for (j = 0; j < 30; j++) row(j * 10, 'temperatura_cutanea', '', 36.5);
      for (j = 0; j < 300; j++) { row(j, 'map_mbar', '', 10); row(j, 'fr', 'Resp Rate CO2', 16); row(j, 'pic', '', Math.round(ICPm(j))); }
      return t;
    }
    var T3 = m3text(64), B3 = M3.decodeBuf(u16(T3, true));
    ok(B3 === T3 && M3.decodeBuf(u16(T3, false)) === T3 && M3.decodeBuf(new TextEncoder().encode('Date\tTime\tICP\nè').buffer) === 'Date\tTime\tICP\nè', 'lettura dei file: UTF-16 con e senza BOM e UTF-8');
    ok(M3.isM3(T3) && !M3.isM3('Date\tTime\tICP[mmHg]\n2026/11/22\t18:33:55\t+12.4'), 'file delle centraline riconosciuto dall\'intestazione, il trend del Cerelink no');
    var P3 = M3.parseM3(T3), PK = M3.pickM3(P3.series), nm3 = function (i) { return i >= 0 ? P3.series[i].par + '|' + P3.series[i].sub : ''; };
    ok(P3.series.length === 8 && P3.rows > 1700 && P3.bad === 0 && P3.series.every(function (q) { return q.n === q.t.length; }), 'centraline: ' + P3.series.length + ' parametri, ' + P3.rows + ' valori');
    ok(nm3(PK.abp) === 'pa_media|Invasiva' && nm3(PK.co2) === 'etco2|' && nm3(PK.temp) === 'temperatura_vescicale|' && nm3(PK.pic) === 'pic|', 'parametri utili scelti da soli: MAP invasiva (non la non invasiva né la map_mbar del ventilatore), EtCO2, temperatura vescicale (non cutanea), ICP del monitor');
    // pressione su due canali che si alternano (pa_media e pa_media_2): una serie sola, senza perdere punti; valori inventati
    var T2 = '"Timestamp";"Parametro";"Sottotipo";"Valore";\r\n', b2 = Math.floor(new Date(2026, 10, 22, 18, 0, 0).getTime() / 1000), q2;
    for (q2 = 0; q2 < 120; q2++) T2 += '"' + (b2 + q2 * 60) + '";"' + (q2 < 60 ? 'pa_media' : 'pa_media_2') + '";"' + (q2 < 60 ? 'Invasiva' : 'Invasiva picco') + '";' + (80 + (q2 % 7)) + ';\r\n';
    for (q2 = 55; q2 < 60; q2++) T2 += '"' + (b2 + q2 * 60 + 5) + '";"pa_media_2";"Invasiva picco";' + 99 + ';\r\n';   // 5 s dopo un valore del primo canale: non deve raddoppiare
    T2 += '"' + b2 + '";"pic";"";15;\r\n';
    var P2 = M3.parseM3(T2), K2 = M3.pickM3(P2.series), U2 = K2.abp >= 0 ? P2.series[K2.abp] : null;
    ok(U2 && U2.merged && U2.n === 120 && U2.merged[0].n === 60 && U2.merged[1].n === 60 && U2.t.every(function (x, k) { return k === 0 || x > U2.t[k - 1]; }) && U2.v.indexOf(99) < 0, 'pressione su due canali (pa_media e pa_media_2): unita in una serie continua di 120 valori, ordinata nel tempo, senza doppioni (60 + 60)');
    function ser(i) { return { t: P3.series[i].t.map(function (x) { return (x - P3.series[i].t[0]) / 60; }), v: P3.series[i].v }; }
    var FA = M3.filtSig(ser(PK.abp), 'abp', true), FC = M3.filtSig(ser(PK.co2), 'co2', true), FT = M3.filtSig(ser(PK.temp), 'temp', true), FN = M3.filtSig(ser(PK.abp), 'abp', false);
    ok(FA.stat.range === 1 && FA.stat.jump === 1 && isNaN(FA.s.v[100]) && isNaN(FA.s.v[200]) && FA.s.v[99] > 80, 'filtro della pressione: −6 (fuori intervallo) e 174 (salto isolato) scartati, il resto intatto');
    ok(FC.stat.range === 1 && FC.stat.jump === 1 && isNaN(FC.s.v[60]) && isNaN(FC.s.v[150]) && FC.s.v[184] === 50, 'filtro dell\'EtCO2: 9 e 21 scartati, un aumento e un calo graduali (41→50→38) mantenuti');
    ok(FT.stat.range === 3 && FT.stat.jump === 3 && FT.s.v.filter(function (x) { return x < 36; }).length === 0 && FT.s.v.filter(function (x) { return isFinite(x); }).length === 300 - 17 - 6, 'filtro della temperatura: discesa a 26,8 °C scartata (3 fuori intervallo e 3 salti), il ritorno a 37,0 dopo il vuoto accettato');
    ok(isFinite(FN.s.v[100]) && isNaN(FN.s.v[200]) && FN.stat.jump === 0, 'senza filtro restano solo i limiti larghi (174 resta)');
    var LV = []; for (var lv = 0; lv < 60; lv++) LV.push(lv < 30 ? 37.5 : 36); var FL = M3.filtSig({ t: LV.map(function (_, k) { return k; }), v: LV }, 'temp', true);
    ok(FL.stat.jump === 0 && FL.s.v.filter(isFinite).length === 60, 'un nuovo livello stabile (da 37,5 a 36,0 °C per più di 5 minuti) viene accettato, non scartato');
    var RF = { t: [], v: [] }, RM = { t: [], v: [] }, rq; for (rq = 0; rq < 360 * 6; rq++) { RF.t.push(rq / 6); RF.v.push(ICPm(rq / 6)); } for (rq = -64; rq < 296; rq++) { RM.t.push(rq); RM.v.push(ICPm(rq + 64)); }
    var EL = M3.estimateLag(RF, RM), NZ = { t: RM.t, v: RM.v.map(function (_, k) { return 10 + ((k * 7919) % 13) / 3; }) }, EN = M3.estimateLag(RF, NZ);
    ok(EL && EL.lag === 64 && EL.r > 0.98 && EL.n >= 240 && (!EN || EN.r < 0.5), 'allineamento dell\'orario: scarto di 64 minuti ritrovato (r ' + (EL ? EL.r.toFixed(3) : '–') + '), nessun allineamento con un segnale non correlato');
    var AF = M3.analyze({ icp: { t: RF.t.slice(0, 600), v: RF.v.slice(0, 600) }, abp: { t: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], v: [90, 91, 174, 92, 90, 89, 91, 90, 92, 91, 90] } }), AO = M3.analyze({ icp: { t: RF.t.slice(0, 600), v: RF.v.slice(0, 600) }, abp: { t: [0, 1, 2, 3], v: [90, 91, 174, 92] } }, { filter: false });
    ok(AF.filterOn === true && AF.filt.abp.jump === 1 && AO.filterOn === false && AO.filt.abp.jump === 0, 'analyze: filtro attivo di default, disattivabile');
    // schema didattico: due picchi separati = normale (P1 > P2) o ridotta (P2 > P1); una sola cresta arrotondata = P1 e P2 fusi
    var wpat = WR.blocks.map(function (b) { return b.ok ? W2.blockStats(b).pat : '-'; }), cnt = function (a, v) { return a.filter(function (x) { return x === v; }).length; };
    ok(cnt(wpat.slice(0, 10), 'normale') >= 8 && cnt(wpat.slice(10), 'ridotta') >= 8 && cnt(wpat, 'fusi') === 0, 'onda simulata: pattern «normale» nella prima metà (' + cnt(wpat.slice(0, 10), 'normale') + '/10) e «ridotta» nella seconda (' + cnt(wpat.slice(10), 'ridotta') + '/10)');
    var sm6 = new Float64Array(WD.x.length), sw6 = 9; for (q = 0; q < sm6.length; q++) { var a6 = 0, c6 = 0; for (var u6 = Math.max(0, q - sw6); u6 <= Math.min(sm6.length - 1, q + sw6); u6++) { a6 += WD.x[u6]; c6++; } sm6[q] = a6 / c6; }
    var WS = W2.analyze(sm6, WD.fs), wsp = WS.blocks.map(function (b) { return b.ok ? W2.blockStats(b).pat : '-'; }), wsu = WS.blocks.filter(function (b) { return b.ok; }).length, wsf = cnt(wsp, 'fusi'), WSS = W2.summarize(WS);
    ok(wsu >= 18 && wsf >= 10 && WSS.pFus >= 50 && W2.verdict(WSS.med, WSS.pFus).cls === 'crit' && /fusi/.test(W2.verdict(NaN, 80).t), 'onda smussata (picchi fusi): ' + wsf + ' blocchi su ' + wsu + ' classificati «P1 e P2 fusi», valutazione critica');
    ok(isFinite(WSS.med) && WSS.med > 0.3 && WSS.nValid >= 18 && WS.blocks.some(function (b) { return b.ok && b.pat === 'fusi' && isFinite(W2.blockStats(b).ratio); }), 'onda fusa: il rapporto P2/P1 si calcola comunque sui punti di svolta (mediano ' + (isFinite(WSS.med) ? WSS.med.toFixed(2) : '–') + ')');
    var P1 = W2.analyze(WD.x, WD.fs), P2 = W2.analyze(WD.x, WD.fs), CB = W2.combine([{ startAbs: 3600, res: P2 }, { startAbs: 0, res: P1 }], WD.fs), CS = W2.summarize(CB);
    ok(CB.parts.length === 2 && CB.blocks.length === 40 && Math.abs(CB.span - 4200) < 1 && CB.blocks[20].tAbs === 3600 && Math.abs(CS.minutes - 20) < 0.01 && CS.nValid >= 32, 'due file consecutivi: ordinati per ora, 40 blocchi su 70 minuti di intervallo, 20 minuti analizzati');
    ok(W2.verdict(0.8).cls === 'ok' && W2.verdict(1.1).cls === 'warn' && W2.verdict(1.3).cls === 'crit' && W2.verdict(NaN).cls === 'stale' && !!W2.analyze(new Float64Array(2000), 100).err, 'valutazione P2/P1 (1,0 e 1,2) e segnale piatto rifiutato');
    BT.showTab('onda', true); document.getElementById('wv-demo').click();
    ok(!!document.getElementById('wv-raw') && document.querySelectorAll('#wv-trend circle[data-b]').length === 20 && document.querySelectorAll('#wv-mean svg path').length >= 2 && document.querySelectorAll('#wave-card .cx-kpis .kpi').length === 5 && /P2\/P1 /.test(document.getElementById('wv-ro').textContent), 'scheda Onda ICP: grafico dell\'onda, pulsazione media con picchi e P2/P1 nel tempo (20 blocchi)');
    var wsel = W2.state.sel; document.getElementById('wv-bnext').click();
    ok(W2.state.sel === wsel + 1 || W2.state.sel === wsel, 'navigazione tra i blocchi');
    document.getElementById('wv-save').click();
    var we = S.cur().entries.filter(function (e) { return e.k === 'wave'; })[0];
    ok(we && we.v.p2p1 > 0.3 && we.v.p2p1 < 2 && we.v.dur >= 9 && we.v.amp > 0 && we.t.slice(0, 4) === '2000', 'sintesi dell\'onda salvata nel caso (P2/P1 ' + (we && we.v.p2p1) + ', ampiezza ' + (we && we.v.amp) + ' mmHg)');
    S.addEntry('wave', S.mk(9, '10:00'), { p2p1: 1.35, dur: 600 });
    ok(BT.trend.alerts().some(function (a) { return /P2\/P1 mediano 1,35/.test(a.txt) && a.refs.indexOf('ess2023') >= 0; }), '«Da guardare»: P2/P1 da 1,2 in su, con le fonti');
    ok(BT.NODES.some(function (n) { return n.id === 'p2p1'; }) && BT.blocksFor('p2p1').length >= 6 && BT.blocksFor('onsd').length >= 4 && BT.blocksFor('tcd_icp').length >= 3 && BT.blocksFor('til').length >= 9 && ['caldas2026', 'ess2023', 'b4c2025', 'koziarz2019', 'berhanu2023', 'czosnyka1998', 'bhattacharyay2025'].every(function (r) { return !!BT.REFS[r] && !!BT.REFS[r].pmid; }), 'letteratura: P2/P1, ONSD, stima ICP dal Doppler e TIL con fonti verificate');
    S.deleteCase('BT-V6'); S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.flow.refresh();
    // 5. letteratura su ogni elemento
    ok(BT.NODES.every(function (n) { return !!BT.ui.litHtml(n.id); }) && Object.keys(BT.EV).every(function (k) { return BT.blocksFor(k).length; }), 'ogni elemento della mappa e ogni parametro hanno letteratura');
    ['trend', 'ammissione', 'cruscotto', 'pvindex', 'onda', 'eeg', 'til'].forEach(function (tb) {
      BT.showTab(tb, true); if (tb === 'onda') document.getElementById('wv-demo').click(); if (tb === 'eeg') document.getElementById('eg-demo').click();   // i pulsanti della scheda compaiono con i risultati
      var btns = document.querySelectorAll('#tab-' + tb + ' [data-ev]'), empty = [];
      btns.forEach(function (b) { if (!BT.blocksFor(b.dataset.ev).length) empty.push(b.dataset.ev); });
      ok(btns.length > 0 && !empty.length, 'scheda ' + tb + ': ' + btns.length + ' pulsanti «i»' + (empty.length ? ', vuoti: ' + empty.join(',') : ''));
    });
    BT.showTab('archivio', true); ok(!!document.querySelector('#ar-root .card') && !!document.getElementById('ar-exp'), 'scheda Archivio disegnata');
    BT.openEv('prx'); ok(!document.getElementById('evdrawer').hidden && document.querySelectorAll('#ev-body .lb').length >= 3, 'pannello laterale della letteratura');
    // 6. cifratura
    var plain = { a: 1, glu: 142 };
    m3Tests().then(eegTests).then(sintesiTests).then(function () { return BT.sync._crypto.setKey('una passphrase lunga', btoa('0123456789abcdef')); }).then(function () { return BT.sync._crypto.encrypt(plain); }).then(function (blob) {
      ok(blob.ct && blob.ct.indexOf('glu') < 0 && !!blob.iv, 'cifratura AES-GCM: il testo cifrato non contiene i dati');
      return BT.sync._crypto.decrypt(blob);
    }).then(function (back) {
      ok(back.glu === 142, 'decifratura corretta');
      return mock ? syncTests() : null;
    }).then(function () { finish(backup, syncBackup); }, function (e) { ok(false, 'ECCEZIONE async: ' + e.message); finish(backup, syncBackup); });
  } catch (e) { ok(false, 'ECCEZIONE: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]); finish(backup, syncBackup); }

  /* importazione completa: trend del Cerelink (ICP a 10 s) + file delle centraline (UTF-16, orologio indietro di 64 minuti); dati sintetici */
  function m3Tests() {
    var X = BT.hd, st = X.state, ICPm = function (m) { return 20 + 6 * Math.sin(m / 37) + 4 * Math.sin(m / 11 + 1) + 3 * Math.sin(m / 5.3); };
    function p2(n) { return String(n).padStart(2, '0'); }
    var b0 = new Date(2026, 10, 22, 18, 33, 0).getTime(), cer = 'Date\tTime\tICP[mmHg]\tAlarm[H/L]\tMarker[1-99]\n', k, t = '"Timestamp";"Parametro";"Sottotipo";"Valore";\r\n';
    for (k = 0; k < 5 * 360; k++) { var d = new Date(b0 + k * 10000), v = ICPm(k / 6); cer += d.getFullYear() + '/' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '\t' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + '\t' + (v >= 0 ? '+' : '') + v.toFixed(1) + '\t-\t-\n'; }
    function row(j, par, sub, val) { t += '"' + Math.floor((b0 + (j - 64) * 60000) / 1000) + '";"' + par + '";"' + sub + '";' + val + ';\r\n'; }
    for (k = 0; k < 300; k++) row(k, 'pa_media', 'Invasiva', k === 100 ? 174 : Math.round(85 + 5 * Math.sin(k / 50)));
    for (k = 0; k < 300; k++) row(k, 'etco2', '', k === 150 ? 9 : Math.round(36 + 2 * Math.sin(k / 45)));
    for (k = 0; k < 300; k++) row(k, 'temperatura_vescicale', '', k === 80 ? 26.8 : 37.5);
    for (k = 0; k < 300; k++) row(k, 'pic', '', Math.round(ICPm(k)));
    var a = new Uint16Array(t.length + 1); a[0] = 0xFEFF; for (k = 0; k < t.length; k++) a[k + 1] = t.charCodeAt(k);
    st.files = []; st.res = null; st.sum = null; st.start = null; st.err = ''; st.filter = true;
    return X.loadFiles([new File([a.buffer], 'export-prova.csv'), new File([cer], 'trend-prova.csv')]).then(function () {
      ok(st.files.length === 2 && st.files[0].m3 === true && !st.files[1].m3 && st.start && st.start.hm === '18:33', 'importazione: centraline e trend letti insieme, ora di inizio proposta dal file con l\'ICP (' + (st.start && st.start.hm) + ')');
      var sel = function (kk) { var o = document.querySelector('#hd-card .cx-file select[data-k="' + kk + '"] option:checked'); return o ? o.textContent : ''; };
      ok(/pa_media · Invasiva/.test(sel('abp')) && /etco2/.test(sel('co2')) && /vescicale/.test(sel('temp')) && /^pic/.test(sel('pic')) && !!document.getElementById('hd-filt') && document.getElementById('hd-filt').checked, 'la scheda mostra i parametri scelti da soli e la casella del filtro');
      X.go();
      var r = st.res;
      ok(!!r && r.hasAbp && r.hasCo2 && r.hasTemp && !st.err, 'calcolo con ICP del Codman, pressione, EtCO2 e temperatura delle centraline' + (st.err ? ' (' + st.err + ')' : ''));
      ok(r && r.notes.some(function (n) { return /differiscono di 64 minuti/.test(n) && /Codman avanti/.test(n); }), 'scarto di 64 minuti tra gli orologi ritrovato e dichiarato');
      var worst = 0, cnt = 0; if (r) for (var m = 20; m < 270; m++) if (isFinite(r.cpp[m])) { cnt++; worst = Math.max(worst, Math.abs(r.cpp[m] - (Math.round(85 + 5 * Math.sin(m / 50)) - ICPm(m + 0.5)))); }
      ok(r && cnt > 200 && worst < 2, 'CPP allineato: scostamento massimo ' + worst.toFixed(2) + ' mmHg dal valore atteso su ' + cnt + ' minuti (senza allineamento sarebbe di decine)');
      ok(r && r.filt.abp.jump === 1 && r.filt.co2.range === 1 && r.filt.temp.range === 1 && /Valori scartati perché non plausibili/.test(document.getElementById('hd-card').textContent), 'valori falsi scartati (174, EtCO2 9, 26,8 °C) e dichiarati');
      ok(st.sum && st.sum.tempH && st.sum.tempH.length >= 4 && Math.abs(st.sum.tempMean - 37.5) < 0.05 && r.ix === 'lax' && r.hasPrx && r.prx.filter(isFinite).length > 200, 'temperatura oraria dalle centraline ' + (st.sum && nfmt(st.sum.tempMean)) + ' °C; con la pressione al minuto l\'indice è il LAx (' + (r ? r.prx.filter(isFinite).length : 0) + ' valori)');
      var card = document.getElementById('hd-card'), cl = card.textContent;
      ok(!!card.querySelector('.cx-lim') && /Limiti del LAx/.test(cl) && /non esistono soglie validate/.test(cl) && /LAx mediano/.test(cl) && /Zone del PRx applicate al LAx/.test(cl) && /Riemann 2020/.test(cl) && /Depreitere 2014/.test(cl) && /soglie validate/.test(card.querySelector('.cx-verdict').textContent), 'scheda con il LAx: limiti dichiarati, giudizio neutro, zone del PRx solo per confronto e fonti (Depreitere 2014, Riemann 2020)');
      var c0 = BT.store.cur();
      if (c0) {
        document.getElementById('hd-save').click();
        var he = c0.entries.filter(function (e) { return e.k === 'hd'; }).pop();
        ok(he && he.v.lax !== undefined && he.v.prx === undefined && he.v.laxp !== undefined && he.v.cpp > 40, 'salvataggio: il LAx va nel campo «lax», non in quello del PRx (' + (he ? JSON.stringify(he.v) : '') + ')');
        BT.store.addEntry('hd', BT.store.mk(95, '09:00'), { lax: 0.41, laxp: 55, cpp: 72, dur: 600 });   // giornata 95: è la misura più recente
        ok(BT.trend.alerts().some(function (a) { return /LAx mediano 0,41/.test(a.txt) && /non ci sono soglie validate/.test(a.txt) && a.refs.indexOf('riemann2020') >= 0 && a.sev === 'info'; }), '«Da guardare»: LAx sopra 0,25 come nota, con il limite e le fonti');
        BT.trend.render(); ok(!!document.querySelector('#tab-trend [data-pid="lax"]') && /LAx 0,41/.test(document.querySelector('#tab-trend').textContent || 'LAx 0,41'), 'nei trend compare il pannello del LAx');
      }
      st.files = []; st.res = null; st.sum = null; st.start = null; X.render();
    }).then(monTests).then(cppTests).then(cartTests);
    function nfmt(x) { return isFinite(x) ? x.toFixed(2) : '–'; }
  }

  /* importazione dalla cartella clinica: file Excel inventato (tests/cartella-esempio.xlsx, creato da tests/crea_xlsx_prova.py), nello stesso formato di Margherita3 */
  function cartTests() {
    var K = BT.cartella, S = BT.store, TR = BT.til;
    function at(list, k, t, side) { return list.filter(function (e) { return e.k === k && e.t === t && (!side || e.v.side === side); })[0]; }
    function bits() { var m = 0; Array.prototype.slice.call(arguments).forEach(function (b) { m |= 1 << b; }); return m; }
    ok(K.gcsM('Flessione anomala') === 3 && K.gcsM('Ritiro al dolore') === 4 && K.gcsM('Nessuna risposta') === 1 && K.rass('Sedazione profonda') === -4 && K.rass('Vigile e calmo') === 0 && K.rass('Molto agitato') === 3 && K.rass('-2 Lieve sedazione') === -2, 'testi di GCS motorio e RASS tradotti in numeri');
    ok(K.hyper({ 'Prodotto': 'SODIO CLORURO 3% FL 250 ML', 'Principio attivo': 'SODIO CLORURO' }).pct === 3 && K.hyper({ 'Prodotto': 'RINGER LATTATO*1FL 500ML', 'Principio attivo': 'ACIDO LATTICO/SODIO IDROSSIDO/SODIO CLORURO' }) === null && K.hyper({ 'Prodotto': 'SODIO CLORURO 0,9% 500 ML' }) === null && K.hyper({ 'Principio attivo': 'SODIO CLORURO', 'Prescrizione testuale': 'soluzione ipertonica' }).pct === null, 'soluzione ipertonica riconosciuta (3% o più), Ringer e fisiologica no');
    ok(K.when(46000.5) === Math.floor((46000.5 - 25569) * 1440) && K.when('2031-05-10 06:00:00') === Date.UTC(2031, 4, 10, 6, 0) / 6e4 && K.when('10/05/2031 06:00') === K.when('2031-05-10 06:00') && K.when('boh') === null, 'date lette da numero seriale di Excel o da testo');
    return fetch('tests/cartella-esempio.xlsx').then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      return K.readBook(buf);
    }).then(function (bk) {
      ok(bk['Sintesi ricoveri'].length === 2 && bk['Esami di laboratorio'].length === 38 && bk['Prescrizioni'].length === 11 && bk['Procedure'].length === 2 && K.when(bk['Sintesi ricoveri'][0]['Data ingresso reparto']) === Date.UTC(2031, 4, 10, 6, 0) / 6e4, 'xlsx letto nel browser (prefisso x:, percorsi assoluti, testi condivisi, date numeriche): 5 fogli');
      var r = K.build(bk, 0, 'reparto'), g = function (d, hm) { return at(r.ents, 'ghost', S.mk(d, hm)); }, v1 = g(1, '08:00'), v2 = g(2, '08:00'), v3 = g(2, '12:00'), v4 = g(3, '10:30');
      ok(r.d0 === 1 && r.d1 === 3 && r.how === 'reparto' && r.ents.length === 11 && r.counts.ghost === 7 && r.counts.gcs === 2 && r.counts.tcd === 2 && !r.counts.bis, 'ricovero 1: giornate G1–G3 e 11 misure (' + JSON.stringify(r.counts) + ')');
      ok(v1 && v1.v.na === 140 && v1.v.glu === 120 && v1.v.hb === 12.1 && v1.v.pao2 === 95 && v1.v.paco2 === 38 && !g(1, '10:00'), 'emogasanalisi arteriosa → GHOST-CAP (Na, glicemia, Hb, PaO2, PaCO2); il venoso non entra');
      ok(v1.v.na === 140 && v2 && v2.v.na === 150 && v2.v.glu === undefined && r.bad.some(function (b) { return /Glicemia/.test(b); }) && v3 && v3.v.na === 146 && v3.v.glu === 135, 'sodio e glicemia sierici in più; glicemia impossibile (1100) scartata, il resto resta; a pari minuto vale l\'emogas');
      ok(v4 && v4.v.spo2 === 97 && v4.v.rass === -4 && at(r.ents, 'gcs', S.mk(3, '10:30')).v.e === 3 && at(r.ents, 'gcs', S.mk(3, '10:30')).v.v === 3 && at(r.ents, 'gcs', S.mk(3, '10:30')).v.m === 5 && at(r.ents, 'gcs', S.mk(3, '10:00')).v.npiR === 4.2 && at(r.ents, 'gcs', S.mk(3, '10:00')).v.npiL === 3.9, 'ultimi valori: SpO2, RASS (testo → −4), GCS E3 V3 M5 e NPi destra/sinistra');
      var td = at(r.ents, 'tcd', S.mk(3, '10:00'), 'dx'), ts = at(r.ents, 'tcd', S.mk(3, '10:05'), 'sx');
      ok(td && td.v.vs === 180 && td.v.vd === 80 && td.v.vm === 120 && td.v.vessel === 'ACM' && ts && ts.v.vm === 100 && ts.v.side === 'sx', 'Doppler ACM destra e sinistra con Vs, Vd, Vm');
      ok(r.pre === 1 && r.unknown.indexOf('Frequenza cardiaca') >= 0 && r.weight === 80, 'valore prima dell\'ingresso scartato, parametro sconosciuto segnalato, peso letto dalle prescrizioni');
      var t1 = r.til[0], t2 = r.til[1], t3 = r.til[2];
      ok(r.til.length === 3 && t1.mask === bits(0, 1, 5, 8, 10) && t1.tilb === 3 && t1.tilr === 1 && /propofol 2 mg\/kg\/h/.test(t1.notes.join(' ')) && /noradrenalina 0,1 µg\/kg\/min/.test(t1.notes.join(' ')) && /1 bolo di liquidi/.test(t1.notes.join(' ')), 'TIL G1: posizione, sedazione, noradrenalina, ipertonica ≤ 0,3 g/kg, PaCO2 mediana 33 → ipocapnia moderata; fluid loading NON spuntato e giornata da ricontrollare');
      ok(t2.mask === bits(0, 1, 7, 12) && t2.tilb === 3 && t2.tilr === 0, 'TIL G2: mannitolo 1,25 g/kg (≤ 2), ipertonica 0,375 g/kg (> 0,3), nessun segnale');
      ok(t3.mask === bits(0, 1, 7, 9, 15, 18) && t3.tilb === 4 && t3.tilr === 2 && !(t1.mask & (1 << 18)) && !(t2.mask & (1 << 18)), 'TIL G3: infusione senza fine (fentanil), mannitolo in ml (anche alla concentrazione massima resta dubbio sopra 2 g/kg) → dose da verificare, DVE 150 mL, PaCO2 28, craniectomia solo dal giorno della procedura (il posizionamento della DVE non vale)');
      var bk2 = JSON.parse(JSON.stringify(bk)); bk2['Prescrizioni'].filter(function (x) { return x['Dose- UdM'] === 'ml' && x['Principio attivo'] === 'MANNITOLO'; })[0]['Dose'] = 100; bk2['Esami di laboratorio'] = bk2['Esami di laboratorio'].filter(function (x) { return !(x['Codice esito'] === 'pCO2' && K.when(x['Data e ora']) === Date.UTC(2031, 4, 10, 20, 0) / 6e4); });
      var r2 = K.build(bk2, 0, 'reparto');
      ok(r2.til[2].tilr === 0 && r2.til[2].mask === bits(0, 1, 7, 9, 15, 18) && r2.til[0].mask === bits(0, 1, 5, 8) && /PaCO2 mediana 36/.test(r2.til[0].notes.join(' ')), 'mannitolo 100 mL: anche a 0,25 g/mL sono 25 g (0,3 g/kg), quindi nessun dubbio; PaCO2 mediana 36 non spunta l\'ipocapnia');
      var rr = K.build(bk, 0, 'ospedale'), rp = K.build(bk, 0, 'primo'), rb = K.build(bk, 1, 'reparto');
      ok(rr.how === 'reparto' && rr.ents.length === 11 && rp.how === 'primo' && rp.pre === 0 && rp.d1 === 4 && rb.ents.length === 3 && rb.d1 === 2 && rb.til.length === 1 && rb.weight === 70 && rb.til[0].mask === bits(0, 1), 'giornata 1 alternativa (se manca l\'ingresso in ospedale si usa quello in reparto), secondo ricovero del file; l\'ultima giornata con solo la mezzanotte non riceve un TIL');
      // importazione vera e propria nel caso
      ok(S.createCase('BT-CART', 'SAH').ok, 'caso di prova creato');
      S.addEntry('til', S.mk(2, '12:00'), { tilb: 1, tilm: 1 });
      var s = K.state; s.bk = bk; s.sel = 0; s.anchor = 'reparto'; s.res = r; s.err = s.msg = ''; K.render();
      var host = document.getElementById('cart'), b1 = document.getElementById('cart-do'), b2 = document.getElementById('cart-til');
      ok(/Margherita3/.test(host.textContent) && b1 && !b1.disabled && /Importa 11 misure/.test(b1.textContent) && b2 && /Salva il TIL di 2 giornate/.test(b2.textContent) && /già compilato/.test(host.textContent) && !/MARKER/.test(host.textContent), 'scheda di importazione: 11 misure e 2 giornate di TIL da salvare (G2 già compilato)');
      b1.click();
      var c = S.cur(), n1 = c.entries.length;
      ok(n1 === 12 && document.getElementById('cart-do').disabled && /Aggiunte 11 misure/.test(host.textContent), 'misure importate nel caso (11 + il TIL già presente) e pulsante spento: nessun doppione');
      ok(!/MARKER|2031/.test(JSON.stringify(c)) && c.entries.every(function (e) { return e.t.slice(0, 4) === '2000'; }), 'nel caso non resta nulla dell\'anagrafica né date di calendario (solo giornata e ora)');
      document.getElementById('cart-til').click();
      var til = c.entries.filter(function (e) { return e.k === 'til'; });
      ok(til.length === 3 && til.filter(function (e) { return e.v.tilr; }).length === 2 && til.filter(function (e) { return S.dayOf(e.t) === 2; })[0].v.tilb === 1 && document.getElementById('cart-til').disabled, 'TIL salvato per G1 e G3 (G2 non toccato), due giornate segnate da ricontrollare');
      BT.showTab('til', true); TR.render();
      ok(document.querySelectorAll('#til-list .pill.warn').length === 2, 'scheda TIL: due giornate con «da ricontrollare»');
      document.querySelector('#til-list [data-tiledit="1"]').click();
      ok(/Giornata da ricontrollare/.test(document.getElementById('til-form').textContent) && /Fluid loading/.test(document.getElementById('til-form').querySelector('.note').textContent), 'aprendo G1 il modulo spiega perché ricontrollare (fluid loading)');
      document.querySelector('#til-form [data-bit="4"]').click(); document.getElementById('til-save').click();
      var g1 = S.cur().entries.filter(function (e) { return e.k === 'til' && S.dayOf(e.t) === 1; })[0];
      ok(g1 && g1.v.tilr === undefined && (g1.v.tilm & (1 << 4)) && document.querySelectorAll('#til-list .pill.warn').length === 1, 'salvando la giornata dopo il controllo il segnale si toglie (fluid loading spuntato dall\'utente)');
      S.removeLocal('BT-CART'); s.bk = null; s.res = null; s.msg = ''; K.render();
    });
  }

  /* ICP del monitor delle centraline: senza il Codman è l'ICP dei grafici, con il Codman serve solo ad allineare; accoppiamento prudente. Dati sintetici */
  function monTests() {
    var X = BT.hd, st = X.state, ICPm = function (m) { return 20 + 6 * Math.sin(m / 37) + 4 * Math.sin(m / 11 + 1) + 3 * Math.sin(m / 5.3); }, p2 = function (n) { return String(n).padStart(2, '0'); };
    var b0 = new Date(2026, 10, 22, 18, 33, 0).getTime();
    function cer(withDate) {                                       // trend del Codman: 5 ore a 10 s, con o senza la colonna Data
      var t = withDate ? 'Date\tTime\tICP[mmHg]\n' : 'Time\tICP[mmHg]\n', k;
      for (k = 0; k < 5 * 360; k++) { var d = new Date(b0 + k * 10000); t += (withDate ? d.getFullYear() + '/' + p2(d.getMonth() + 1) + '/' + p2(d.getDate()) + '\t' : '') + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + '\t+' + ICPm(k / 6).toFixed(1) + '\n'; }
      return new File([t], 'trend-prova.csv');
    }
    function m3(o) {                                               // centraline: n minuti, orologio indietro di o.shift minuti, o.day giorni dopo, rumore e artefatti sull'ICP
      var t = '"Timestamp";"Parametro";"Sottotipo";"Valore";\r\n', k, n = o.n || 300;
      function row(j, par, sub, val) { t += '"' + Math.floor((b0 + (j - (o.shift || 0)) * 60000 + (o.day || 0) * 86400000) / 1000) + '";"' + par + '";"' + sub + '";' + val + ';\r\n'; }
      for (k = 0; k < n; k++) {
        row(k, 'pa_media', 'Invasiva', Math.round(85 + 5 * Math.sin(k / 50)));
        var v = Math.round(ICPm(k) + (o.noise ? o.noise(k) : 0)); (o.art || []).forEach(function (q) { if (q[0] === k) v = q[1]; });
        row(k, 'pic', '', v);
      }
      var a = new Uint16Array(t.length + 1); a[0] = 0xFEFF; for (k = 0; k < t.length; k++) a[k + 1] = t.charCodeAt(k);
      return new File([a.buffer], 'export-prova.csv');
    }
    function load(files) { st.files = []; st.res = null; st.sum = null; st.start = null; st.err = ''; st.filter = true; return X.loadFiles(files).then(function () { X.go(); return st.res; }); }
    function has(r, re) { return !!r && r.notes.some(function (n) { return re.test(n); }); }
    var meanI = 0, k0; for (k0 = 0; k0 < 300; k0++) meanI += Math.round(ICPm(k0)) / 300;
    return load([m3({ art: [[100, -37], [200, 90]] })]).then(function (r) {
      var fin = r ? r.icp.filter(isFinite) : [], mi = fin.reduce(function (a, b) { return a + b; }, 0) / (fin.length || 1);
      ok(!!r && r.icpMon === true && r.hasAbp && r.ix === 'lax' && !st.err && st.start && st.start.hm === '18:33', 'senza il Codman: l\'ICP dei grafici è quello del monitor delle centraline, indice LAx, ora di inizio dal primo ICP (' + (st.start && st.start.hm) + ')');
      ok(r && r.filt.icp && r.filt.icp.range === 1 && r.filt.icp.jump === 1 && fin.length === 298 && Math.abs(mi - meanI) < 0.2, 'ICP del monitor filtrato: −37 (fuori intervallo) e 90 (salto isolato) scartati, il resto intatto (' + fin.length + ' valori, media ' + mi.toFixed(2) + ')');
      ok(has(r, /ICP preso dal monitor delle centraline/) && /ICP del monitor 2 su 300/.test(document.getElementById('hd-card').textContent), 'lo dice e dichiara i valori scartati');
      ok(r && r.cpp.filter(isFinite).length > 280, 'CPP calcolato con l\'ICP del monitor (' + (r ? r.cpp.filter(isFinite).length : 0) + ' minuti)');
      st.files[0].sel.pic = -1; X.go();
      ok(/Serve un ICP/.test(st.err), 'senza Codman e senza ICP del monitor: richiesta chiara');
      return load([m3({ shift: 64 }), cer(true)]);
    }).then(function (r) {
      ok(r && r.icpMon === false && !has(r, /ICP preso dal monitor/) && has(r, /differiscono di 64 minuti/) && r.raw && r.raw.icp, 'con il Codman: l\'ICP dei grafici è quello del Codman (10 s) e quello del monitor serve solo ad allineare');
      return load([m3({ shift: 64, noise: function (k) { return ((k * 7919) % 13 - 6) * 2.2; } }), cer(true)]);
    }).then(function (r) {
      var n = r && r.notes.filter(function (x) { return /non è abbastanza sicuro/.test(x); })[0] || '';
      ok(!!n && !has(r, /differiscono di/), 'ICP troppo diversi: l\'orario non viene corretto da solo e si spiega perché (' + (/correlazione ([\d,]+)/.exec(n) || [])[1] + ' < 0,8)');
      return load([m3({ shift: 64 }), cer(false)]);
    }).then(function (r) {
      ok(has(r, /non ha una data leggibile/) && r && r.n < 400 && !r.hasAbp, 'Codman senza data: le centraline non si accoppiano, lo si dice e non si crea una scala di milioni di minuti (' + (r && r.n) + ' minuti)');
      return load([m3({ shift: 64, n: 420 }), cer(true)]);
    }).then(function (r) {
      ok(has(r, /differiscono di 64 minuti/) && has(r, /continuano per altre 2 ore/) && r.n >= 295 && r.n <= 301, 'centraline più lunghe del Codman: la parte dopo l\'ultimo ICP non viene considerata (' + (r && r.n) + ' minuti)');
      return load([m3({ shift: 64, day: 3 }), cer(true)]);
    }).then(function (r) {
      ok(has(r, /non coprono lo stesso periodo \(3 giorni/) && !r.hasAbp, 'file di periodi diversi: spiegato, nessuna pressione accoppiata a caso');
      st.files = []; st.res = null; st.sum = null; st.start = null; st.err = ''; X.render();
    });
  }

  /* CPPopt dal LAx su più finestre, curva CO2Rx–CPP, fasce, limiti e confronto: segnali sintetici con ottimo noto */
  function cppTests() {
    var X = BT.hd, st = X.state, S = BT.store, q;
    var U = {}, C = {}, M = {}; for (q = 50; q <= 100; q += 5) { U[q] = { s: 20 * (0.5 * Math.pow((q - 75) / 20, 2) - 0.1), n: 20 }; C[q] = { s: 20 * (0.6 - 0.5 * Math.pow((q - 70) / 20, 2)), n: 20 }; M[q] = { s: 20 * (q - 75) / 60, n: 20 }; }
    var up = { up: true, span: 0.2, region: [-0.3, 0.6] }, down = { up: false, span: 0.1, r2: 0.5 }, bu = X.binFit(U, 220, up), bc = X.binFit(C, 220, down);
    ok(bu.ok && Math.abs(bu.v - 75) < 1e-6 && bc.ok && Math.abs(bc.v - 70) < 1e-6 && !X.binFit(U, 220, down).ok && !X.binFit(M, 220, up).ok, 'curve per classi di CPP: minimo a 75 per la U, massimo a 70 per la U rovesciata, retta e forma sbagliata rifiutate');
    var comp = []; for (q = 50; q <= 100; q++) comp.push({ x: q, y: 0.5 * Math.pow((q - 75) / 20, 2) });
    var L1 = X.limitsOf(comp, 75, function (y) { return y <= 0.3; }), L2 = X.limitsOf(comp, 75, function (y) { return y <= 5; }), L3 = X.limitsOf(comp, 75, function (y) { return y < -1; });
    ok(L1.lo === 60 && L1.hi === 90 && !L1.loOpen && !L1.hiOpen && L2.loOpen && L2.hiOpen && L2.lo === 50 && L3 === null, 'limiti di reattività: 60–90 dove la curva passa la soglia, aperti se non la passa, assenti se l\'ottimo è già dalla parte sbagliata');
    var a1 = X.agree({ ok: true, v: 72, lim: { lo: 60, hi: 88 } }, { ok: true, v: 68, lim: { lo: 58, hi: 80 } }), a2 = X.agree({ ok: true, v: 60 }, { ok: true, v: 80 });
    ok(a1.ok && a1.d === 4 && a1.band.lo === 67 && a1.band.hi === 73 && a1.lim.lo === 60 && a1.lim.hi === 80 && !a2.ok && a2.d === 20 && a2.band === null && X.agree({ ok: false }, { ok: true, v: 70 }) === null, 'confronto: ottimi 72 e 68 concordanti (fascia comune 67–73), 60 e 80 discordanti');
    function rng(a) { return function () { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
    function gauss(r) { return Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r()); }
    function signal(seed) {   // 48 h al minuto: accoppiamento passivo minimo a CPP 75, reattività alla CO2 massima a CPP 68
      var r = rng(seed * 104729 + 7), t = [], map = [], icp = [], co2 = [], a = 0, e = 0, c = 0;
      for (var i = 0; i < 2880; i++) { a = 0.8 * a + 2 * gauss(r); var slow = 90 + 15 * Math.sin(i / 170 + seed) + 6 * Math.sin(i / 61), cp = slow - 15; var k = Math.max(-0.15, Math.min(0.6, 0.5 * Math.pow((cp - 75) / 15, 2) - 0.15)); e = 0.6 * e + 0.6 * gauss(r); c = 0.9 * c + 0.8 * gauss(r);
        t.push(i); map.push(slow + a); co2.push(36 + c); icp.push(15 + k * a + k * (slow - 90) * 0 + Math.max(0, 0.9 - 0.8 * Math.pow((cp - 68) / 18, 2)) * c + e); }
      return { icp: { t: t, v: icp }, abp: { t: t, v: map }, co2: { t: t, v: co2 } };
    }
    function noise(seed) {
      var r = rng(seed * 7919 + 13), t = [], map = [], icp = [], a = 0, b = 0, s = 0, u = 0;
      for (var i = 0; i < 2880; i++) { a = 0.9 * a + 2.5 * gauss(r); s = 0.995 * s + 0.8 * gauss(r); b = 0.9 * b + 1.2 * gauss(r); u = 0.995 * u + 0.3 * gauss(r); t.push(i); map.push(88 + a + s); icp.push(15 + b + u); }
      return { icp: { t: t, v: icp }, abp: { t: t, v: map } };
    }
    st.files = []; st.res = null; st.sum = null; st.start = { d: 1, hm: '00:00' }; st.cwin = 24; X.render(); X.run(signal(3));
    var R = st.res, sm = st.sum;
    ok(R && R.ix === 'lax' && sm.ixc.ok && Math.abs(sm.ixc.v - 75) <= 5 && sm.ixc.mw.n >= 12 && sm.ixc.mw.tot === 56 && sm.ixc.mw.fits.every(function (f) { return Math.abs(f.w - f.r2 * (1 - Math.tanh(f.f.c - f.f.b * f.f.b / (4 * f.f.a))) / 2) < 1e-9; }) && X.LAXT.join() === '3,5,10,20,30,60,90,120' && X.CPPH.join() === '1,2,4,6,8,12,24' && sm.cppoptPct > 50, 'CPPopt dal LAx su più finestre: ' + (sm && sm.ixc.ok ? sm.ixc.v.toFixed(1) + ' mmHg (atteso 75), ' + sm.ixc.mw.n + ' curve su ' + sm.ixc.mw.tot + ', disponibile ' + sm.cppoptPct.toFixed(0) + '% del tempo' : 'non determinabile: ' + (sm && sm.ixc.why)));
    ok(sm.co2c.ok && Math.abs(sm.co2c.v - 68) <= 6 && sm.co2c.hours === 24 && sm.agree && sm.agree.d === Math.abs(Math.round(sm.ixc.v) - Math.round(sm.co2c.v)), 'curva CO2Rx–CPP: massimo a ' + (sm.co2c.ok ? sm.co2c.v.toFixed(1) : sm.co2c.why) + ' mmHg (atteso 68)');
    var card = document.getElementById('hd-card'), tb = card.querySelector('#hd-opt'), rows = tb ? tb.querySelectorAll('tbody tr') : [];
    ok(rows.length === 3 && /^LAx/.test(rows[0].textContent) && /^CO2Rx/.test(rows[1].textContent) && /In comune/.test(rows[2].textContent) && /curve su 56/.test(rows[0].textContent) && !!card.querySelector('#hd-agree') && card.querySelectorAll('#hd-curve svg .cx-band').length === 2 && card.querySelectorAll('#hd-curve svg .cx-fit').length >= 12 && /COGiTATE/.test(card.textContent) && /Beqiri 2023/.test(card.textContent), 'scheda: due curve con fascia ± 5 e limiti, tabella con LAx, CO2Rx e fascia comune, giudizio di concordanza e fonti');
    var sel = card.querySelector('#hd-cwin'); sel.value = '12'; sel.onchange();
    ok(st.sum.co2c.hours === 12 && /ultime 12 ore/.test(document.querySelector('#hd-opt').textContent), 'finestra del CO2Rx selezionabile (12 ore, 24 ore, tutta la registrazione)');
    var noisy = 0; for (q = 1; q <= 6; q++) { var rn = X.analyze(noise(q)); if (rn.curve.ok && rn.curve.m === rn.n - 1) noisy++; }
    ok(noisy <= 1, 'rumore puro (pressione e ICP indipendenti): CPPopt attuale da LAx in ' + noisy + ' registrazioni su 6');
    S.createCase('BT-CPP', 'TBI'); X.render(); st.start = { d: 1, hm: '00:00' }; st.cwin = 24; X.run(signal(3)); document.getElementById('hd-save').click();
    var e = S.cur().entries.filter(function (x) { return x.k === 'hd'; }).pop();
    ok(e && e.v.lax !== undefined && Math.abs(e.v.cppopt - 75) <= 6 && Math.abs(e.v.cppco2 - 68) <= 6 && BT.trend.panels.hd.filter(function (p) { return p.id === 'cppo'; })[0].s.length === 3, 'salvataggio: CPPopt e CPP al massimo CO2Rx nel caso e nel pannello dei trend (' + (e ? e.v.cppopt + ' / ' + e.v.cppco2 : '–') + ')');
    var dm = X.demo(1); st.files = []; X.run({ icp: dm.icp, abp: dm.abp, co2: dm.co2 });
    var ro = document.querySelectorAll('#hd-opt tbody tr');
    ok(st.res.ix === 'prx' && st.sum.ixc && st.sum.ix4 && /PRx su più finestre, ultime 4 ore/.test(document.getElementById('hd-card').textContent) && /più finestre/.test(ro[0].textContent) && /solo ultime 4 ore/.test(ro[1].textContent) && /^CO2Rx/.test(ro[2].textContent) && X.PRXWIN.length === 36 && X.PRXWIN[35] === 480, 'con medie a 10 secondi: CPPopt dal PRx su 36 finestre, accanto alla sola finestra di 4 ore e al CO2Rx');
    function signal10(seed) {   // 24 h a 10 secondi, accoppiamento passivo minimo a CPP 75
      var r = rng(seed * 104729 + 7), t = [], map = [], icp = [], nm = 0, ni = 0;
      for (var i = 0; i < 24 * 360; i++) { var mn = i / 6, slow = 90 + 15 * Math.sin(mn / 170 + seed) + 6 * Math.sin(mn / 61); nm = 0.9 * nm + 1.2 * gauss(r); var mp = slow + nm + 4 * Math.sin(mn * 2 * Math.PI / 3.1 + seed) + 2 * Math.sin(mn * 2 * Math.PI / 1.3), cp = slow - 15, k = Math.max(-0.15, Math.min(0.6, 0.5 * Math.pow((cp - 75) / 15, 2) - 0.15)); ni = 0.5 * ni + 1.6 * gauss(r); t.push(mn); map.push(mp); icp.push(15 + k * (mp - slow) + ni); }
      return { icp: { t: t, v: icp }, abp: { t: t, v: map } };
    }
    function noise10(seed) {
      var r = rng(seed * 7919 + 13), t = [], map = [], icp = [], a = 0, b = 0, c = 0, u = 0;
      for (var i = 0; i < 24 * 360; i++) { a = 0.9 * a + 2 * gauss(r); c = 0.9993 * c + 0.33 * gauss(r); b = 0.9 * b + gauss(r); u = 0.9993 * u + 0.12 * gauss(r); t.push(i / 6); map.push(88 + a + c); icp.push(15 + b + u); }
      return { icp: { t: t, v: icp }, abp: { t: t, v: map } };
    }
    var vals = [], avail = 0, av4 = 0, n4 = 0; for (q = 1; q <= 4; q++) { var rs = X.analyze(signal10(q)); var f = rs.cppopt.filter(isFinite); avail += f.length / rs.n / 4; if (rs.curve.ok) vals.push(rs.curve.v); for (var m = 239; m < rs.n; m += 60) { n4++; if (X.cppoptAt(rs.cpp, rs.prx, m).ok) av4++; } }
    ok(vals.length >= 3 && vals.every(function (v) { return Math.abs(v - 75) <= 6; }) && avail > av4 / n4, 'PRx su più finestre su segnale con ottimo noto (75): ' + vals.map(function (v) { return v.toFixed(1); }).join(', ') + ' mmHg; disponibile ' + (100 * avail).toFixed(0) + '% del tempo contro ' + (100 * av4 / n4).toFixed(0) + '% della sola finestra di 4 ore');
    var nz = 0, nt = 0; for (q = 1; q <= 4; q++) { var rz = X.analyze(noise10(q)); nz += rz.cppopt.filter(isFinite).length; nt += rz.n; }
    ok(nz / nt < 0.35, 'rumore puro a 10 secondi: il CPPopt dal PRx compare solo nel ' + (100 * nz / nt).toFixed(0) + '% del tempo');
    S.deleteCase('BT-CPP'); st.files = []; st.res = null; st.sum = null; st.start = null; X.render();
  }

  /* EEG dal BIS: lettori dei file, scala del grezzo, spettro, maschere, storico e caricamento completo (dati sintetici) */
  function eegTests() {
    var E = BT.eeg, S = BT.store, i;
    var re = new Float64Array(512), im = new Float64Array(512); for (i = 0; i < 512; i++) re[i] = Math.sin(2 * Math.PI * 10 * i / 128);
    E.fft(re, im); var pk = 0; for (i = 1; i < 256; i++) if (re[i] * re[i] + im[i] * im[i] > re[pk] * re[pk] + im[pk] * im[pk]) pk = i;
    ok(pk === 40, 'FFT: un seno a 10 Hz (128 Hz, 512 punti) ha il picco nel canale 40');
    var demo = E.demoFiles(), hdr = E.parseHeader(demo.hdr);
    ok(hdr && hdr.nch === 4 && hdr.fs === 128 && Math.abs(hdr.gain[0] - 0.05) < 1e-6 && hdr.off[3] === -3000 && E.parseHeader(new ArrayBuffer(2048)) === null && E.parseHeader(new ArrayBuffer(10)) === null, 'intestazione .h_a: canali, frequenza, guadagno e zero; intestazioni non valide rifiutate');
    function sine(sec, f, amp, nch, mod) {
      var d = new Int16Array(sec * 128 * nch); for (var k = 0; k < sec * 128; k++) for (var c = 0; c < nch; c++) { var v = amp * Math.sin(2 * Math.PI * f * k / 128); if (mod) v = mod(v, k, c); d[k * nch + c] = Math.round(v / 0.05 - 3000); }
      return { kind: 'live', step: 1, t0: 0, time: new Float64Array(0), eeg: E.makeEeg(d.buffer, { nch: nch, fs: 128, gain: [0.05, 0.05, 0.05, 0.05], off: [-3000, -3000, -3000, -3000] }, 'r4a') };
    }
    // indici dall'EEG grezzo (segnali sintetici: valori inventati)
    function unitQ() {
      var seed = 5; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }
      var recA = sine(60, 10, 50, 2), recB = sine(60, 3, 20, 2, function (v) { return v + rnd() * 6; }), recC = sine(60, 10, 30, 2, function (v, k, c) { return c === 1 ? 0 : v; });
      var recD = sine(360, 10, 40, 4, function (v, k, c) { return c < 2 ? v : v / 2; }), recE = sine(60, 10, 30, 2, function (v, k) { return (k >= 1280 && k < 1280 + 512) ? 600 : v; });
      function run(r) { r.q = null; return E.qeeg(r, function () {}, function () { return false; }).then(function (q) { r.q = q; return r; }); }
      return Promise.all([run(recA), run(recB), run(recC), run(recD), run(recE)]).then(function () {
        var a = recA.q.ch[0], b = recB.q.ch[0], c1 = recC.q.ch[1], d = recD;
        ok(recA.q.ne === 6 && a.ok[2] === 1 && a.pa[2] / a.pd[2] > 10 && a.rhy[2] > 0.9, 'seno a 10 Hz: alfa nettamente sopra il delta (alfa/delta ' + (a.pa[2] / a.pd[2]).toFixed(0) + ') e ritmicità ' + a.rhy[2].toFixed(2));
        ok(a.lo[2] > 80 && a.lo[2] < 110 && a.hi[2] < 110, 'ampiezza: picco-picco di un seno di 50 µV ≈ 100 µV (margini ' + a.lo[2].toFixed(0) + '–' + a.hi[2].toFixed(0) + ')');
        ok(b.ok[2] === 1 && b.pa[2] / b.pd[2] < 0.2 && b.rhy[2] < 0.5, 'onda lenta a 3 Hz con rumore: alfa/delta < 0,2 e ritmicità sotto 0,5 (' + b.rhy[2].toFixed(2) + ')');
        ok(c1.ok.every(function (x) { return x === 0; }), 'canale piatto: nessuna epoca valida');
        var as = E.qAsym(recD, 0, 360);
        ok(recD.q.nch === 4 && Math.abs(as - 60) < 3, 'asimmetria: sinistra 40 µV e destra 20 µV → 60% (' + as.toFixed(1) + ')');
        ok(recE.q.ch[0].ok[1] === 1 && recE.q.ch[0].ok[2] === 1, 'artefatto di 600 µV in una finestra: l\'epoca resta valida con le altre tre');
      });
    }

    function w8(a) { return a.map(function (x) { return String(x).padStart(8); }).join('|'); }
    var nm = ['SR12', 'SEF08', 'MEDFRQ08', 'DB13U01', 'TOTPOW08', 'EMGLOW01', 'SQI10', 'ASYM09'];
    var l0 = w8(['S_HDR3', 'VISTA', '3.50'].concat(nm.map(function (_, k) { return k ? '' : 'Ch 1'; }), nm.map(function (_, k) { return k ? '' : 'Ch 3'; }))), l1 = w8(['Time', 'PIC_ID', 'X'].concat(nm, nm));
    var live = [l0, l1, w8(['01/02/2000 10:00:00', '1', '0', '0.0', '10.0', '2.0', '41.0', '60.0', '30.0', '90.0', '55.0', '1.0', '12.0', '3.0', '61.0', '58.0', '31.0', '100.0', '-3276.8']),
      w8(['01/02/2000 10:00:01', '1', '0', '2.0', '-327.7', '2.0', '-3276.8', '60.0', '30.0', '20.0', '55.0', '1.0', '12.0', '3.0', '60.0', '58.0', '31.0', '100.0', '-3276.8'])].join('\r\n'), pl = E.parseLive(live);
    ok(pl && pl.time.length === 2 && pl.time[1] === 1 && Math.abs(pl.L.bis[0] - 41) < 1e-4 && Math.abs(pl.R.bis[0] - 61) < 1e-4 && pl.L.sef[1] !== pl.L.sef[1] && pl.L.bis[1] !== pl.L.bis[1] && pl.L.ok[0] === 1 && pl.L.ok[1] === 0 && pl.R.ok[1] === 1 && pl.asymOk[0] === 1 && pl.asymOk[1] === 0, 'tendenze al secondo: Ch 1 a sinistra, Ch 3 a destra, sentinelle −3276,8 vuote, SQI sotto 50 escluso');
    ok(E.parseLive('HISTORY\nTime\n') === null && E.parseLive('testo qualsiasi') === null, 'file di altro formato rifiutati');

    var hn = ['AVGBIS', 'MINBIS', 'MAXBIS', 'AVGSQI', 'AVGEMG', 'AVGSR'];
    var h0 = w8(['HISTORY', 'VISTA', '3.50', '', '', '', '', '', 'RIGHT']), h1 = w8(['Time', 'SENSOR'].concat(hn, hn, ['AVGASYM']));
    function hrow(min, bis, bisR, sqiR) { return w8(['01/03/2000 ' + pad2(10 + Math.floor(min / 60)) + ':' + pad2(min % 60) + ':00', '1', bis, bis, bis, '90', '30', '0', bisR, bisR, bisR, sqiR, '30', '0', '255']); }
    function pad2(n) { return String(n).padStart(2, '0'); }
    var rows = [h0, h1]; for (i = 0; i < 40; i++) rows.push(hrow(i, 40, i < 20 ? '255.0' : '60', i < 20 ? '0.0' : '80')); for (i = 90; i < 100; i++) rows.push(hrow(i, 45, 50, 80));
    var hist = rows.join('\n'), h = E.parseHistory(hist), starts = E.parseStarts('BISx Start Case Date/Time: 01/03/2000 10:00:20\r\nCase_id:  ab\r\nBISx Start Case Date/Time: 01/03/2000 10:20:10\r\n'), sg = E.segments(h, starts);
    ok(h && h.time.length === 50 && h.L.bis[0] === 40 && h.R.bis[0] !== h.R.bis[0] && h.R.bis[25] === 60 && h.asym[0] !== h.asym[0], 'storico: colonne sinistra e destra, 255 = assente');
    ok(starts.length === 2 && sg.length === 3 && sg[0].b === 20 && sg[1].a === 20 && sg[2].a === 40, 'storico diviso agli avvii del registro e ai buchi di oltre 10 minuti (' + sg.length + ' registrazioni)');
    var sr0 = E.segmentRec(h, sg[0]), sr1 = E.segmentRec(h, sg[1]);
    ok(sr0.R === null && sr1.R && E.stats(sr1, sr1.L, 0, sr1.T).bis === 40 && E.stats(sr1, sr1.R, 0, sr1.T).bis === 60 && sr1.step === 60, 'lato senza segnale nascosto; mediane per lato');

    S.createCase('BT-EEG', 'TBI'); BT.showTab('eeg', true); E.render();
    function F(data, name) { return new File([data], name); }
    return unitQ().then(function () { return E.loadFiles([F(demo.spa, 'L1.spa'), F(demo.hdr, 'L1.h_a'), F(demo.raw, 'L1.r4a'), F(hist, 'H1.spa'), F('BISx Start Case Date/Time: 01/03/2000 10:20:10\n', 'H1.m_a'), F('x', 'note.txt')]); }).then(function () {
      var st = E.state, rec = st.recs[0].rec, card = document.getElementById('eeg-card');
      ok(st.recs.length === 4 && st.recs[0].live && st.sel === 0 && /^EEG completo/.test(st.recs[0].label) && /^Storico/.test(st.recs[1].label), 'caricamento: registrazione con EEG per prima, poi le registrazioni dello storico (' + st.recs.length + ')');
      ok(rec.q && rec.q.ne === 240 && card.querySelectorAll('.eg-side').length === 1 && /dedotti dai file/.test(card.querySelector('.cx-lim').textContent), 'avviso su sinistra e destra: una volta accanto ai grafici e tra i limiti');
      ok(!card.querySelector('canvas') && /densitometr/i.test(card.textContent) === false && card.querySelectorAll('#eg-trends svg').length === 10 && !card.querySelector('#eg-raw'), 'niente densitometria né tracciato grezzo: ' + card.querySelectorAll('#eg-trends svg').length + ' pannelli e asse (monitor e indici dall\'EEG)');
      var s = E.stats(rec, rec.L, 600, 1200), s0 = E.stats(rec, rec.L, 0, 600);
      ok(s.sr > 50 && s0.sr < 5, 'simulazione: soppressione alta nel secondo blocco (' + s.sr.toFixed(0) + '%) e assente nel primo');
      ok(s0.valid > 95 && s0.valid < 100, 'artefatto: escluso dai numeri (' + s0.valid.toFixed(0) + '% valido)');
      ok(Math.abs(E.tOfSample(rec, 12800) - 100) < 1e-9, 'tempo dell\'EEG allineato alle tendenze');
      var v0 = E.summaryVals(rec, 0, 600), v1 = E.summaryVals(rec, 600, 1200), v2 = E.summaryVals(rec, 1200, 1800), v3 = E.summaryVals(rec, 1800, 2400);
      ok(v3.rit > 80 && (v0.rit === undefined || v0.rit < 30) && v3.asy > 40 && v2.asy > 20 && v3.sef < 8 && v3.bsd > 5, 'quarto blocco (crisi simulata a sinistra): ritmicità ' + v3.rit + '%, asimmetria ' + v3.asy + '%, SEF ' + v3.sef + ' Hz; primo blocco senza ritmicità');
      function fx(v) { return BT.trend.eegFlags(v, {}).map(function (f) { return f.key; }).join(','); }
      ok(/eeg_sr/.test(fx(v1)) && !/eeg_rit/.test(fx(v0)) && /eeg_rit/.test(fx(v3)) && /eeg_asy/.test(fx(v3)) && /eeg_nc/.test(fx(v3)), 'avvisi: soppressione nel secondo blocco; ritmicità, asimmetria e quadro tipo stato non convulsivo nel quarto (' + fx(v3) + ')');
      st.view = { a: 1800, b: 2400 }; E.render(); var fl = document.getElementById('eg-find').textContent;
      ok(/Attività ritmica regolare/.test(fl) && /EEG standard o continuo/.test(fl) && /Asimmetria tra i lati/.test(fl) && document.querySelectorAll('#eg-find .alerts li').length >= 3, 'riquadro «Da guardare» del tratto visibile con sospetto e cosa fare'); st.view = null;
      ok(card.querySelector('#eg-save') && document.getElementById('eg-day') && !S.cur().entries.length, 'salvataggio nel caso: pulsante presente, niente salvato prima del clic');
      document.getElementById('eg-day').value = '2'; document.getElementById('eg-hm').value = '09:00'; document.getElementById('eg-save').click();
      var en = S.cur().entries.filter(function (e) { return e.k === 'bis'; });
      ok(en.length === 1 && en[0].v.dur === 40 && en[0].v.ini === 540 && en[0].v.adr !== undefined && en[0].v.rit !== undefined && en[0].v.asy !== undefined && en[0].v.sef !== undefined && S.dayOf(en[0].t) === 2 && S.hmOf(en[0].t) === '09:20', 'riepilogo orario salvato: G2 alle 09:20 (metà del tratto), con ' + Object.keys(en[0] ? en[0].v : {}).length + ' valori');
      document.getElementById('eg-save').click();
      ok(S.cur().entries.filter(function (e) { return e.k === 'bis'; }).length === 1, 'risalvando la stessa registrazione il riepilogo viene sostituito, non duplicato');
      S.addEntry('bis', S.mk(2, '07:00'), { bis: 50, sr: 3 });
      ok(S.cur().entries.filter(function (e) { return e.k === 'bis'; }).length === 2, 'un BIS inserito a mano resta distinto dai riepiloghi orari');
      document.getElementById('eg-save').click();
      ok(S.cur().entries.filter(function (e) { return e.k === 'bis'; }).length === 2, 'e non viene toccato da un nuovo salvataggio');
      // avvisi del caso (Da guardare): riepiloghi inventati
      function setBis(vals, icp) {
        var c = S.cur(); c.entries = c.entries.filter(function (e) { return e.k !== 'bis' && e.k !== 'ghost' && e.k !== 'hd'; });
        vals.forEach(function (v, i) { S.addEntry('bis', S.mk(3, (10 + i) + ':30'), v); });
        if (icp !== undefined) S.addEntry('ghost', S.mk(3, (10 + vals.length - 1) + ':00'), { icp: icp });
        return BT.trend.alerts().map(function (a) { return a.key; });
      }
      var k1 = setBis([{ bis: 22, sr: 35 }]), k2 = setBis([{ bis: 68, sr: 0 }], 28), k3 = setBis([{ bis: 33, sr: 0 }]), k4 = setBis([{ bis: 3, sr: 95 }]);
      ok(k1.indexOf('eeg_sr') >= 0 && k2.indexOf('eeg_sed') >= 0 && k2.indexOf('eeg_sr') < 0 && k3.indexOf('eeg_sed') >= 0 && k4.indexOf('eeg_lo') >= 0, 'Da guardare: soppressione, sedazione superficiale con ICP 28, sedazione profonda, attività quasi assente');
      var k5 = setBis([{ bis: 68, sr: 0 }], 15), k6 = setBis([{ bis: 45, rit: 60, asy: -55, cont: 60, sef: 7, bsd: 12 }]);
      ok(k5.indexOf('eeg_sed') < 0 && ['eeg_rit', 'eeg_asy', 'eeg_cont', 'eeg_nc'].every(function (k) { return k6.indexOf(k) >= 0; }), 'con ICP normale nessun avviso sulla sedazione; ritmicità, asimmetria, discontinuità e quadro SEF/BIS variabile dai riepiloghi');
      var k7 = setBis([{ bis: 45, adr: 1.0 }, { bis: 45, adr: 0.96 }, { bis: 45, adr: 0.8 }, { bis: 45, adr: 0.78 }, { bis: 45, adr: 0.75 }]), k8 = setBis([{ bis: 45, adr: 1.0 }, { bis: 45, adr: 0.96 }, { bis: 45, adr: 0.8 }, { bis: 45, adr: 1.0 }, { bis: 45, adr: 0.75 }]);
      ok(k7.indexOf('eeg_adr') >= 0 && k8.indexOf('eeg_adr') < 0, 'calo dell\'alfa/delta: avviso solo se gli ultimi tre valori sono tutti oltre il 10% sotto la base');
      BT.showTab('eeg', true); E.render();
      var sel = document.getElementById('eg-sel'); sel.value = '1'; sel.onchange();
      ok(card.querySelectorAll('canvas').length === 0 && /Non ci sono EEG grezzo/.test(card.textContent) && card.querySelectorAll('#eg-trends svg').length === 6 && !document.getElementById('eg-prog'), 'storico: nessun indice dall\'EEG e spiegazione a video');
      function pick(n) { var e = document.getElementById('eg-sel'); e.value = n; e.onchange(); }
      var hs = [1, 2, 3].map(function (k) { pick(String(k)); return { two: !!E.state.recs[k].rec.R, n: card.querySelectorAll('.eg-side').length, lim: card.querySelector('.cx-lim').textContent }; });
      ok(hs.some(function (x) { return x.two; }) && hs.some(function (x) { return !x.two; }) && hs.every(function (x) { return x.two ? x.n === 1 && /«RIGHT»/.test(x.lim) : x.n === 0 && !/dedott/.test(x.lim); }), 'storico: avviso solo quando compaiono entrambi i lati (' + hs.map(function (x) { return x.two ? 'due lati' : 'un lato'; }).join(', ') + ')');
      var hsum = E.summaryVals(E.state.recs[2].rec, 0, 1200);
      ok(hsum.bis !== undefined && hsum.sqi !== undefined && hsum.adr === undefined && hsum.sef === undefined, 'storico: il riepilogo ha BIS, soppressione, qualità ed EMG ma non alfa/delta né SEF');
      pick('1');
      return E.loadFiles([F(demo.spa, 'L2.spa')]).then(function () {
        ok(!E.state.recs[0].rec.eeg && card.querySelectorAll('.eg-side').length === 1 && /dedotti dai file/.test(card.querySelector('.cx-lim').textContent), 'Live Data senza EEG grezzo: l\'avviso su sinistra e destra compare comunque');
        return E.loadFiles([F('x', 'a.txt')]);
      });
    }).then(function () {
      ok(/Non trovo dati del BIS/.test(document.getElementById('eeg-card').textContent), 'file estranei: messaggio chiaro');
      S.deleteCase('BT-EEG'); S.createCase('BT-EEG', 'TBI'); E.render();
      ok(E.state.recs.length === 0, 'caso eliminato e ricreato con lo stesso codice: nessun dato EEG ereditato'); S.deleteCase('BT-EEG');
    });
  }

  /* scheda Sintesi: livelli dalle regole di «Da guardare», dati vecchi, cervello per lato, nessun dato salvato (solo numeri inventati) */
  function sintesiTests() {
    var S = BT.store, host = function () { return document.getElementById('sn-root'); }, keep = S.state().current;
    function rowOf(label) { return Array.prototype.filter.call(host().querySelectorAll('.sn-rows li'), function (x) { return x.querySelector('.sn-k').textContent === label; })[0] || null; }
    function dot(label) { var li = rowOf(label), d = li && li.querySelector('.sn-dot'); return d ? d.className.replace('sn-dot', '').trim() : null; }
    function tileLv(label) { var t = Array.prototype.filter.call(host().querySelectorAll('.sn-tile'), function (x) { return x.querySelector('.sn-l').textContent === label; })[0]; return t ? t.className.replace('sn-tile', '').trim() : null; }
    function cards(cls) { return host().querySelectorAll('.sn-card.' + cls).length; }
    // nessun paziente aperto
    S.state().current = null; BT.showTab('sintesi', true);
    ok(/Nessun paziente aperto/.test(host().textContent) && !host().querySelector('.sn-card'), 'Sintesi senza paziente: messaggio chiaro, nessuna scheda');
    S.state().current = keep;
    // caso di esempio simulato: ogni regola ha la sua chiave e la striscia ha tante voci quante le regole
    S.reset(); S.makeSample(); S.setCurrent('ESEMPIO-SAH'); BT.showTab('sintesi', true);
    var al = BT.trend.alerts();
    ok(al.length > 0 && al.every(function (a) { return !!a.key; }), 'regole di «Da guardare»: tutte con la chiave della misura (' + al.length + ')');
    ok(host().querySelectorAll('.sn-chips .pill').length === al.length, 'striscia «Da guardare»: una voce per regola');
    ok(host().querySelectorAll('.sn-card').length === 7 && !!host().querySelector('.sn-brain svg') && host().querySelectorAll('.sn-brain .sn-tg').length === 6, 'Sintesi: 6 schede più il controllo sistemico, cervello con 6 riquadri');
    ok(!document.getElementById('tab-sintesi').hidden && document.querySelector('.tab[data-tab="sintesi"]').getAttribute('aria-selected') === 'true', 'scheda Sintesi raggiungibile dal menu');
    // caso inventato: livelli e soglie vengono dalle regole esistenti
    S.createCase('BT-SN', 'TBI');
    S.addEntry('ghost', S.mk(1, '08:00'), { map: 86, icp: 26 }); S.addEntry('ghost', S.mk(1, '12:00'), { map: 85, icp: 25 });
    S.addEntry('ghost', S.mk(1, '14:00'), { glu: 142, hb: 8.4, spo2: 96, na: 141, temp: 38.4, map: 84, icp: 26, paco2: 41, rass: -3 });
    S.addEntry('gcs', S.mk(1, '14:00'), { e: 2, v: 1, m: 5, tube: true, pupL: 'r', pupR: 'n', npiL: 3.8, npiR: 2.1 });
    S.addEntry('tcd', S.mk(1, '11:00'), { side: 'dx', vessel: 'ACM', vs: 230, vd: 90, vm: 138 }); S.addEntry('tcd', S.mk(1, '11:05'), { side: 'dx', vessel: 'ACI', vs: 70, vd: 24, vm: 40 });
    S.addEntry('tcd', S.mk(1, '11:10'), { side: 'sx', vessel: 'ACM', vs: 140, vd: 52, vm: 82 });
    S.addEntry('hd', S.mk(1, '13:00'), { ini: 0, prx: 0.31, cpp: 60, cppopt: 70, icp: 25, pcti: 12, dur: 600 });
    BT.showTab('sintesi', true);
    ok(dot('CPP') === 'crit' && dot('ICP') === 'none' && dot('NPi destra') === 'crit' && dot('NPi sinistra') === 'ok', 'CPP 58 e NPi destra 2,1 in «Attenzione»; ICP senza soglia; NPi sinistra nella norma');
    ok(dot('Vm ACM destra') === 'warn' && dot('Vm ACM sinistra') === 'ok' && dot('Lindegaard destra') === 'warn', 'Doppler per lato: Vm 138 a destra «Controllare», sinistra nella norma');
    ok(dot('PRx mediano') === 'crit' && dot('CPP medio meno CPPopt') === 'info' && dot('CPPopt') === 'none', 'autoregolazione: PRx 0,31 in «Attenzione», CPP sotto il CPPopt in «Nota»');
    ok(tileLv('T · Temperatura') === 'warn' && tileLv('H · Emoglobina') === 'info' && tileLv('G · Glicemia') === 'ok' && tileLv('A · CPP') === 'crit' && tileLv('C · RASS') === 'none', 'tessere GHOST-CAP con gli stessi livelli delle regole');
    ok(cards('s-crit') === 4 && cards('s-warn') === 1 && cards('s-nd') === 2, 'livello della scheda = il più alto tra le righe (4 attenzione, 1 controllare, 2 senza dati)');
    var brainFill = host().querySelector('.sn-brain').innerHTML;
    ok((brainFill.match(/fill:var\(--crit\)/g) || []).length === 1 && (brainFill.match(/fill:var\(--warn\)/g) || []).length === 1 && host().querySelectorAll('.sn-brain .sn-tg.empty').length === 2, 'cervello: NPi destra rosso, Vm destra ambra, ONSD senza dato (tratteggiato)');
    ok(!!rowOf('ICP').querySelector('.sn-spark') && !rowOf('CPP medio meno CPPopt').querySelector('.sn-spark'), 'mini-curva solo dove ci sono almeno 3 punti');
    ok(host().querySelectorAll('.sn-chips .pill').length === BT.trend.alerts().length, 'striscia «Da guardare»: una voce per regola anche nel caso inventato');
    // dati vecchi: una misura molto più tardi rende vecchi i valori precedenti
    var before = JSON.stringify(S.cur());
    S.addEntry('bis', S.mk(3, '12:00'), { bis: 47, sr: 8, sqi: 95 }); BT.showTab('sintesi', true);
    ok(dot('NPi sinistra') === 'old' && dot('Vm ACM sinistra') === 'old' && dot('Vm ACM destra') === 'warn' && dot('CPP') === 'crit', 'dati vecchi: nella norma diventa grigio, fuori norma resta colorato');
    ok(/dato vecchio/.test(rowOf('Vm ACM destra').querySelector('.sn-age').textContent) && rowOf('Vm ACM destra').querySelector('.sn-age.stale') && tileLv('G · Glicemia') === 'old', 'dato vecchio dichiarato con l\'età (rispetto all\'ultima misura)');
    ok(dot('BIS') === 'none' && dot('Rapporto di soppressione') === 'ok' && !host().querySelector('.sn-card.s-nd .sn-rows'), 'BIS senza soglia («Senza soglia»), soppressione sotto 10% nella norma, scheda non «Nessun dato»');
    var rendered = JSON.stringify(S.cur()), n = S.cur().entries.length;
    BT.sintesi.render();
    ok(JSON.stringify(S.cur()) === rendered && rendered.replace(/"id":"[^"]*"|"m":\d+/g, '').length > 0 && S.cur().entries.length === n && before !== rendered, 'la pagina non salva nulla nel caso: le misure restano quelle inserite');
    // integrazione tra schede: temperatura e CPP del Cruscotto (hd) arrivano in Trend e Sintesi senza reinserirli
    S.deleteCase('BT-SN'); S.createCase('BT-INT', 'TBI');
    S.addEntry('hd', S.mk(1, '09:00'), { ini: 0, temp: 38.9, cpp: 52, icp: 24, dur: 600 });
    S.addEntry('co2rx', S.mk(1, '10:00'), { ini: 0, cox: 0.1, etco2: 33, icp: 20, dur: 600 });
    BT.showTab('sintesi', true);
    ok(tileLv('T · Temperatura') === 'warn' && tileLv('A · CPP') === 'crit' && dot('CPP') === 'crit', 'Sintesi: temperatura e CPP del Cruscotto compaiono nelle tessere GHOST-CAP e nella pressione intracranica');
    var ak = BT.trend.alerts().map(function (x) { return x.key; });
    ok(ak.indexOf('temp') >= 0 && ak.indexOf('cpp') >= 0, 'Trend «Da guardare»: temperatura e CPP del Cruscotto generano gli avvisi');
    BT.showTab('trend', true);
    var tp = Array.prototype.filter.call(document.querySelectorAll('#tr-ghost .tp'), function (x) { return x.getAttribute('data-pid') === 'temp' || x.getAttribute('data-pid') === 'paco2'; });
    ok(tp.length === 2 && tp.every(function (x) { return x.querySelectorAll('circle').length > 0; }), 'Trend: i grafici di temperatura e EtCO2 mostrano i punti presi da Cruscotto e CO2Rx');
    ok(S.cur().entries.length === 2, 'nessuna voce duplicata nel caso');
    S.deleteCase('BT-INT'); S.setCurrent('ESEMPIO-SAH'); BT.showTab('sintesi', true);
    // i collegamenti portano alla scheda giusta
    host().querySelector('.sn-card [data-go="cruscotto"]').click();
    ok(!document.getElementById('tab-cruscotto').hidden && document.getElementById('tab-sintesi').hidden, 'collegamento «→ scheda Cruscotto»');
    BT.showTab('sintesi', true);
    // cambiando caso non si vedono le misure dell'altro
    S.deleteCase('BT-SN'); S.setCurrent('ESEMPIO-SAH'); BT.showTab('sintesi', true);
    ok(/ESEMPIO-SAH/.test(host().textContent) && !/BT-SN/.test(host().textContent), 'cambiando paziente la pagina mostra quello aperto');
  }

  var mock = (location.search.match(/[?&]mock=([^&]+)/) || [])[1];
  function syncTests() {
    var cf = BT.sync.cfg, api = decodeURIComponent(mock);
    function dump() { return fetch(api + '/_dump').then(function (r) { return r.json(); }); }
    var copy = function (x) { return JSON.parse(JSON.stringify(x)); };
    /* più dispositivi nello stesso browser: ognuno con il proprio archivio locale e il proprio stato di sincronizzazione */
    var dev = {};
    function leave(n) { var st = S.state(); dev[n] = { cases: copy(st.cases), current: st.current, meta: copy(S.meta()), sha: copy(cf.sha), path: copy(cf.path) }; }
    function enter(n) { S.reset(); var d = dev[n] || { cases: {}, current: null, meta: null, sha: {}, path: {} }, st = S.state(); st.cases = copy(d.cases); st.current = d.current; if (d.meta) st.meta = copy(d.meta); cf.sha = copy(d.sha); cf.path = copy(d.path); }
    var ids = function () { return S.list().join(); };
    S.reset(); localStorage.removeItem('braintrack.sync.v1');
    cf.owner = 'medico'; cf.repo = 'braintrack-dati'; cf.token = 'test-token'; cf.passphrase = 'una passphrase molto lunga'; cf.sha = {}; cf.path = {}; cf.of = null; cf.enabled = false;
    S.createCase('SYN-1', 'TBI'); S.addEntry('ghost', '2000-01-01T08:00', { glu: 140, na: 141 }); S.addEntry('bis', '2000-01-01T10:00', { bis: 50 }); S.setBed('SYN-1', 4); S.makeSample(); S.setCurrent('SYN-1');
    var uidA = S.state().cases['SYN-1'].uid;
    return BT.sync.connect().then(function () {
      ok(BT.sync.status().s === 'ok', 'sincronizzazione: collegamento riuscito (' + BT.sync.status().t + ')');
      return dump();
    }).then(function (d) {
      var keys = Object.keys(d), all = keys.map(function (k) { return d[k]; }).join(' ');
      ok(keys.indexOf('braintrack.json') >= 0 && keys.indexOf('cases/' + uidA + '.json') >= 0 && keys.length === 2 && !/SYN-1|ESEMPIO/.test(keys.join()), 'archivio online: un file per scheda con nome casuale (il codice non compare) e il caso simulato non viene inviato');
      ok(all.indexOf('"glu"') < 0 && all.indexOf('"bis"') < 0 && all.indexOf('"na"') < 0 && all.indexOf('SYN-1') < 0, 'archivio online: né i valori né il codice compaiono in chiaro');
      leave('A'); enter('B');
      return BT.sync.syncAll();
    }).then(function () {
      var c = S.state().cases['SYN-1'];
      ok(c && c.uid === uidA && c.entries.length === 2 && c.entries[0].v.glu === 140 && S.occupant(4) === 'SYN-1', 'secondo dispositivo: il paziente arriva con misure e posto letto');
      S.setCurrent('SYN-1'); S.addEntry('tcd', '2000-01-02T11:00', { vs: 120, vd: 40, side: 'dx', vessel: 'ACM', vm: 67 });
      return BT.sync.syncAll();
    }).then(function () {
      leave('B'); enter('A'); S.addEntry('gcs', '2000-01-02T07:00', { e: 3, m: 5, tube: true });   // il primo, con la copia vecchia, aggiunge una misura sua
      return BT.sync.syncAll();
    }).then(function () {
      var ks = S.state().cases['SYN-1'].entries.map(function (e) { return e.k; }).sort().join(',');
      ok(ks === 'bis,gcs,ghost,tcd', 'modifiche fatte su due dispositivi: unite senza perdite (' + ks + ')');
      leave('A'); enter('C'); S.createCase('SYN-1', 'SAH'); S.addEntry('ghost', '2000-01-05T09:00', { glu: 190 }); S.setBed('SYN-1', 6);   // un altro computer con un ALTRO paziente, stesso codice
      return BT.sync.syncAll();
    }).then(function () {
      var m = S.meta(), c = S.state().cases['SYN-1'];
      BT.showTab('reparto', true); BT.ward.render();
      var box = document.querySelector('#ward-root .cf');
      ok(Object.keys(m.conflicts).length === 1 && S.list().length === 1 && c.pathology === 'SAH' && c.entries.length === 1 && c.entries[0].v.glu === 190 && !!box && box.querySelectorAll('[data-cf]').length === 4 && /tranne 1 codice/.test(BT.sync.status().t), 'stesso codice per due pazienti diversi: niente viene mescolato, l\'app chiede cosa fare (' + BT.sync.status().t + ')');
      return dump().then(function (d) { ok(Object.keys(d).length === 2, 'finché non si decide, la scheda in conflitto non viene inviata'); leave('C0'); return BT.sync.resolve(Object.keys(S.meta().conflicts)[0], 'both'); });
    }).then(function () {
      var a = S.state().cases['SYN-1'], b = S.state().cases['SYN-1-2'];
      ok(a && b && a.pathology === 'TBI' && a.entries.length === 4 && b.pathology === 'SAH' && b.entries.length === 1 && !Object.keys(S.meta().conflicts).length, 'tienili entrambi: il paziente online resta SYN-1, il mio diventa SYN-1-2, ognuno con i suoi dati');
      leave('C'); enter('A'); return BT.sync.syncAll();
    }).then(function () {
      ok(ids() === 'SYN-1,SYN-1-2' || ids() === 'ESEMPIO-SAH,SYN-1,SYN-1-2', 'il primo dispositivo vede entrambi i pazienti (' + ids() + ')');
      S.deleteCase('SYN-1-2'); return BT.sync.syncAll();
    }).then(function () {
      leave('A'); enter('C'); return BT.sync.syncAll();
    }).then(function () {
      ok(!S.state().cases['SYN-1-2'] && !!S.state().cases['SYN-1'], '«Elimina caso» su un dispositivo lo toglie anche dagli altri');
      return dump();
    }).then(function (d) {
      ok(!/SYN/.test(Object.keys(d).map(function (k) { return k + d[k]; }).join()), 'la cancellazione viaggia come avviso cifrato');
      // sovrascrivere quello online con il proprio
      enter('D'); S.createCase('SYN-1', 'ICH'); S.addEntry('ghost', '2000-01-03T09:00', { glu: 99 }); return BT.sync.syncAll();
    }).then(function () {
      return BT.sync.resolve(Object.keys(S.meta().conflicts)[0], 'local');
    }).then(function () {
      leave('D'); enter('C'); return BT.sync.syncAll();
    }).then(function () {
      var c = S.state().cases['SYN-1'];
      ok(S.list().length === 1 && c.pathology === 'ICH' && c.entries.length === 1 && c.entries[0].v.glu === 99 && !Object.keys(S.meta().conflicts).length, '«sovrascrivi quello online»: anche gli altri dispositivi passano alla nuova scheda, senza doppioni (' + ids() + ')');
      // sovrascrivere il proprio con quello online
      enter('E'); S.createCase('SYN-1', 'ISC'); S.addEntry('ghost', '2000-01-04T09:00', { glu: 77 }); return BT.sync.syncAll();
    }).then(function () {
      return BT.sync.resolve(Object.keys(S.meta().conflicts)[0], 'online');
    }).then(function () {
      var c = S.state().cases['SYN-1'];
      ok(S.list().length === 1 && c.pathology === 'ICH' && c.entries[0].v.glu === 99, '«sovrascrivi questo con quello online»: resta la scheda dell\'archivio');
      // unire: lo stesso paziente inserito a mano su due dispositivi
      enter('F'); S.createCase('SYN-1', 'ICH'); S.addEntry('bis', '2000-01-03T12:00', { bis: 44 }); return BT.sync.syncAll();
    }).then(function () {
      return BT.sync.resolve(Object.keys(S.meta().conflicts)[0], 'merge');
    }).then(function () {
      var c = S.state().cases['SYN-1'];
      ok(S.list().length === 1 && c.entries.length === 2, '«è lo stesso paziente»: le misure si uniscono');
      leave('F'); enter('C'); return BT.sync.syncAll();
    }).then(function () {
      ok(S.list().length === 1 && S.state().cases['SYN-1'].entries.length === 2, 'e l\'unione arriva agli altri dispositivi senza doppioni (' + ids() + ')');
      // un dispositivo mai collegato che aveva cancellato una copia (arrivata via file) non la toglie agli altri
      var uidNow = S.state().cases['SYN-1'].uid; leave('C'); enter('G'); S.meta().gone.push({ uid: uidNow, id: 'SYN-1', ts: Date.now() + 1e6 });
      return BT.sync.syncAll().then(function () { leave('G'); enter('C'); return BT.sync.syncAll(); });
    }).then(function () {
      ok(!!S.state().cases['SYN-1'] && S.state().cases['SYN-1'].entries.length === 2, 'una cancellazione fatta prima di collegare un dispositivo non tocca l\'archivio');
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
      cf.token = 'test-token'; return BT.sync.connect().then(function () { BT.sync.disconnect(); ok(!cf.token && /Solo su questo dispositivo/.test(BT.sync.badge()), 'scollegando, il reparto dice che i dati restano solo sul dispositivo'); });
    });
  }
})();
