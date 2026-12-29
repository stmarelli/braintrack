/* BrainTrack: trend multi-giorno di GHOST-CAP, GCS e pupille, BIS e Doppler transcranico.
   Inserimento manuale (salvato solo in questo browser), grafici con fasce di riferimento dalla letteratura. */
(function () {
  var BT = window.BT, S = BT.store, CH = BT.charts;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var HR = 3600000;
  var range = 'all', kind = 'ghost', editing = null, charts = [], cursorT = null, vessel = 'ACM', delArmed = false;
  function ev(k) { return BT.evBtn(k); }
  function nf(v, d) { if (v === undefined || v === null || isNaN(v)) return '–'; var s = (d === undefined ? String(Math.round(v * 100) / 100) : Number(v).toFixed(d)); return s.replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function nowHM() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  var focus = null, shown = null;   // focus: caso su cui calcolare gli avvisi (il reparto valuta anche i casi non selezionati)
  function curCase() { return focus || S.cur(); }
  function refT() { var c = curCase(); if (!c || !c.entries.length) return S.BASE; return Math.max.apply(null, c.entries.map(function (e) { return S.parseT(e.t); })); }
  function defDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }
  function ago(ms) {   // rispetto all'ultima misura inserita nel caso
    var m = Math.round(ms / 60000);
    if (m < 2) return 'ultima misura'; if (m < 90) return m + ' min prima';
    var h = Math.round(m / 60); if (h < 36) return h + ' h prima';
    return Math.round(h / 24) + ' g prima';
  }
  function fmtT(t) { var iso = new Date(t).toISOString(); return 'G' + S.dayOf(iso.slice(0, 16)) + ' ' + iso.slice(11, 16); }

  /* freschezza del dato: scelta di progetto (impostabile), non soglia di letteratura */
  var FRESH = { ghost: 12 * HR, gcs: 12 * HR, bis: 6 * HR, tcd: 24 * HR, co2rx: 24 * HR, hd: 24 * HR, onsd: 24 * HR, pvi: 72 * HR, wave: 24 * HR, til: 30 * HR };   // GHOST-CAP: rivalutazione ogni 6 ore, «dato vecchio» dopo 12 (due giri saltati)

  /* ---------- calcoli derivati ---------- */
  function gcsTotal(v) { if (v.e === undefined || v.m === undefined) return null; return v.e + (v.v === undefined ? 1 : v.v) + v.m; }
  function gcsP(v) {
    var t = gcsTotal(v); if (t === null) return null;
    if (v.pupL === 'u' || v.pupR === 'u' || v.pupL === undefined || v.pupR === undefined) return null;
    return t - ((v.pupL === 'n' ? 1 : 0) + (v.pupR === 'n' ? 1 : 0));
  }
  function cpp(v) { return (v.map !== undefined && v.icp !== undefined) ? v.map - v.icp : (v.map === undefined && v.cpp !== undefined ? v.cpp : null); }   // senza MAP si usa il CPP già calcolato dal Cruscotto
  function pi(v) { return (v.vs !== undefined && v.vd !== undefined && v.vm) ? (v.vs - v.vd) / v.vm : null; }
  /* stima non invasiva di CPP e ICP dal Doppler dell'ACM (Czosnyka 1998): CPPe = MAP × Vd / Vm + 14; ICPe = MAP − CPPe. È una stima, non una misura */
  function ncpp(v) { return (v.map !== undefined && v.vd !== undefined && v.vm) ? v.map * v.vd / v.vm + 14 : null; }
  function nicp(v) { var c = ncpp(v); return c === null ? null : v.map - c; }

  /* ---------- definizione dei pannelli ---------- */
  var C = { a: 'var(--s-icp)', b: 'var(--s-map)', c: 'var(--s-cpp)', d: 'var(--s-prx)', m: 'var(--muted)' };
  function fl(lo, hi, crLo, crHi) { return function (v) { if (crLo !== undefined && v < crLo) return 'crit'; if (crHi !== undefined && v > crHi) return 'crit'; if ((lo !== undefined && v < lo) || (hi !== undefined && v > hi)) return 'warn'; return null; }; }
  var PANELS = {
    ghost: [
      { id: 'glu', t: 'G · Glicemia', ev: 'glu', u: 'mg/dL', y: [40, 300], tk: [50, 100, 150, 200, 250, 300], bands: [{ lo: 80, hi: 180, kind: 'ok' }], ref: '80–180', s: [{ n: 'Glicemia', c: C.a, f: function (e) { return e.v.glu; }, flag: fl(80, 180, 70, undefined) }] },
      { id: 'hb', t: 'H · Emoglobina', ev: 'hb', u: 'g/dL', dec: 1, y: [4, 16], tk: [4, 7, 9, 12, 16], bands: [{ lo: 7, hi: 9, kind: 'gray' }], ref: '7–9 area incerta', s: [{ n: 'Emoglobina', c: C.b, f: function (e) { return e.v.hb; }, flag: function (v) { return v < 7 ? 'crit' : null; } }] },
      { id: 'spo2', t: 'O · SpO2', ev: 'o2', u: '%', y: [80, 100], tk: [80, 90, 94, 97, 100], bands: [{ lo: 94, hi: 97, kind: 'ok' }], ref: '94–97', s: [{ n: 'SpO2', c: C.a, f: function (e) { return e.v.spo2; }, flag: fl(94, 97, 90, undefined) }] },
      { id: 'pao2', t: 'O · PaO2', ev: 'o2', u: 'mmHg', y: [40, 250], tk: [50, 80, 120, 160, 200, 250], bands: [{ lo: 80, hi: 120, kind: 'ok' }], ref: '80–120 se ICP elevata', s: [{ n: 'PaO2', c: C.c, f: function (e) { return e.v.pao2; }, flag: fl(80, 120, 60, undefined) }] },
      { id: 'na', t: 'S · Sodio', ev: 'na', u: 'mEq/L', y: [120, 170], tk: [125, 135, 145, 155, 165], bands: [{ lo: 135, hi: 155, kind: 'ok' }], ref: '135–155', s: [{ n: 'Sodio', c: C.d, f: function (e) { return e.v.na; }, flag: function (v) { return (v < 135 || v > 155) ? 'crit' : null; } }] },
      { id: 'temp', t: 'T · Temperatura', ev: 'temp', u: '°C', y: [34, 41], tk: [35, 36, 37, 38, 39, 40], lines: [{ y: 38, label: '38,0', kind: 'warn' }], ref: 'evitare > 38,0', dec: 1, s: [{ n: 'Temperatura', c: C.b, f: function (e) { return e.v.temp; }, flag: function (v) { return v > 38 ? 'warn' : null; } }] },
      { id: 'rass', t: 'C · Comfort (RASS)', ev: 'comfort', u: '', y: [-5, 4], tk: [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4], ref: 'da protocollo', s: [{ n: 'RASS', c: C.a, f: function (e) { return e.v.rass; } }] },
      { id: 'map', t: 'A · MAP e CPP', ev: 'map', u: 'mmHg', y: [30, 140], tk: [40, 60, 80, 100, 120, 140], lines: [{ y: 80, label: 'MAP 80', kind: 'ok' }, { y: 60, label: 'CPP 60', kind: 'ok' }], ref: 'MAP ≥ 80 · CPP ≥ 60',
        s: [{ n: 'MAP', c: C.b, f: function (e) { return e.v.map; }, flag: function (v) { return v < 80 ? 'warn' : null; } },
            { n: 'CPP', c: C.c, f: function (e) { return cpp(e.v); }, flag: function (v) { return v < 60 ? 'crit' : null; } }] },
      { id: 'paco2', t: 'P · PaCO2 (EtCO2)', ev: 'paco2', u: 'mmHg', y: [15, 65], tk: [20, 30, 35, 45, 55, 65], bands: [{ lo: 35, hi: 45, kind: 'ok' }], ref: '35–45',
        s: [{ n: 'PaCO2', c: C.d, f: function (e) { return e.v.paco2; }, flag: fl(35, 45, undefined, undefined) },
            { n: 'EtCO2', c: C.m, dash: true, f: function (e) { return e.v.etco2; } }] }
    ],
    gcs: [
      { id: 'gcs', t: 'GCS totale e GCS-P', ev: 'gcs', u: '', y: [1, 15], tk: [3, 6, 8, 9, 12, 15], bands: [{ lo: 3, hi: 8, kind: 'crit' }, { lo: 9, hi: 12, kind: 'warn' }, { lo: 13, hi: 15, kind: 'ok' }], ref: 'bande: grave 3–8 · moderato 9–12 · lieve 13–15',
        s: [{ n: 'GCS', c: C.a, f: function (e) { return gcsTotal(e.v); } }, { n: 'GCS-P', c: C.d, dash: true, f: function (e) { return gcsP(e.v); } }] },
      { id: 'npi', t: 'NPi destra e sinistra', ev: 'npi', u: '', y: [0, 5], tk: [0, 1, 2, 3, 4, 5], lines: [{ y: 3, label: 'NPi 3', kind: 'warn' }], ref: 'anomalo < 3', dec: 1,
        s: [{ n: 'NPi sx', c: C.a, f: function (e) { return e.v.npiL; }, flag: function (v) { return v < 3 ? 'crit' : null; } },
            { n: 'NPi dx', c: C.b, f: function (e) { return e.v.npiR; }, flag: function (v) { return v < 3 ? 'crit' : null; } }] }
    ],
    co2rx: [
      { id: 'co2rx', t: 'CO2Rx per giornata', ev: 'co2rx', u: '', y: [-0.4, 0.8], tk: [-0.4, 0, 0.25, 0.5, 0.8], tdec: 2, dec: 2, bands: [{ lo: 0.25, hi: 0.8, kind: 'ok' }], lines: [{ y: 0.28, label: '0,28', kind: 'ok' }], ref: 'conservato ≥ 0,25–0,28 (CO2Rx mediano di ogni giornata salvata dal Cruscotto)',
        s: [{ n: 'CO2Rx mediano', c: C.c, f: function (e) { return e.v.cox; }, flag: function (v) { return v < 0.25 ? 'warn' : null; } }] }
    ],
    hd: [
      { id: 'prx', t: 'PRx per giornata', ev: 'prx', u: '', y: [-0.4, 0.8], tk: [-0.4, 0, 0.05, 0.25, 0.5, 0.8], tdec: 2, dec: 2, bands: [{ lo: 0.05, hi: 0.25, kind: 'gray' }, { lo: 0.25, hi: 0.8, kind: 'warn' }], lines: [{ y: 0.25, label: '0,25', kind: 'crit' }], ref: 'sopra 0,25 alterato · 0,05–0,25 zona intermedia (PRx mediano di ogni giornata salvata dal Cruscotto)',
        s: [{ n: 'PRx mediano', c: C.d, f: function (e) { return e.v.prx; }, flag: function (v) { return v > 0.25 ? 'crit' : v > 0.05 ? 'warn' : null; } }] },
      { id: 'lax', t: 'LAx per giornata (dati al minuto)', ev: 'lax', u: '', y: [-0.4, 0.8], tk: [-0.4, 0, 0.25, 0.5, 0.8], tdec: 2, dec: 2, lines: [{ y: 0.25, label: '0,25 PRx', kind: 'warn' }], ref: 'indice a bassa risoluzione: nessuna soglia validata, la riga è quella del PRx solo per confronto; discrimina l\'esito meno del PRx (LAx mediano di ogni giornata salvata dal Cruscotto)',
        s: [{ n: 'LAx mediano', c: C.d, f: function (e) { return e.v.lax; } }] },
      { id: 'icpt', t: 'ICP · % del tempo sopra soglia', ev: 'dose', u: '%', y: [0, 100], tk: [0, 25, 50, 75, 100], ref: 'soglia usata per la dose (di solito 22 mmHg), registrata con ogni sintesi',
        s: [{ n: '% tempo ICP sopra soglia', c: C.a, f: function (e) { return e.v.pcti; } }] },
      { id: 'cppo', t: 'CPP medio, CPPopt e CPP al massimo CO2Rx', ev: 'prx', u: 'mmHg', y: [40, 110], tk: [40, 60, 70, 80, 100], bands: [{ lo: 60, hi: 70, kind: 'ok' }], ref: 'fascia verde = CPP 60–70 · CPPopt a più finestre (dal PRx o dal LAx) · CPP al massimo CO2Rx: esplorativo',
        s: [{ n: 'CPP medio', c: C.c, f: function (e) { return e.v.cpp; }, flag: function (v) { return v < 60 ? 'crit' : null; } }, { n: 'CPPopt', c: C.c, dash: true, f: function (e) { return e.v.cppopt; } }, { n: 'CPP al massimo CO2Rx', c: C.m, dash: true, f: function (e) { return e.v.cppco2; } }] }
    ],
    onsd: [
      { id: 'onsd', t: 'ONSD · diametro della guaina del nervo ottico', ev: 'onsd', u: 'mm', y: [3, 8], tk: [3, 4, 5, 6, 7, 8], dec: 1, bands: [{ lo: 5, hi: 8, kind: 'warn' }], lines: [{ y: 5, label: '5,0', kind: 'warn' }], ref: 'cut-off classico > 5,0 mm, 3 mm dietro il globo (le soglie proposte vanno da 4,1 a 7,2); test di screening',
        s: [{ n: 'destro', c: C.a, f: function (e) { return e.v.onsdR; }, flag: function (v) { return v > 5 ? 'crit' : null; } }, { n: 'sinistro', c: C.b, f: function (e) { return e.v.onsdL; }, flag: function (v) { return v > 5 ? 'crit' : null; } }] }
    ],
    pvi: [
      { id: 'pvi', t: 'PV index per misura', ev: 'pvi', u: 'mL', y: [0, 50], tk: [0, 10, 20, 26, 30, 40, 50], bands: [{ lo: 22.2, hi: 29.6, kind: 'gray' }], ref: 'adulto senza masse 25,9 ± 3,7 mL (fascia grigia); nessun cut-off clinico validato: si legge come tendenza',
        s: [{ n: 'PV index', c: C.a, f: function (e) { return e.v.pvi; } }] }
    ],
    wave: [
      { id: 'p2p1', t: 'P2/P1 per registrazione', ev: 'p2p1', u: '', y: [0.4, 1.8], tk: [0.5, 0.8, 1, 1.2, 1.5, 1.8], dec: 2, tdec: 1, bands: [{ lo: 1, hi: 1.2, kind: 'warn' }, { lo: 1.2, hi: 1.8, kind: 'crit' }], lines: [{ y: 1, label: '1,0', kind: 'ok' }], ref: '< 1 normale · 1,0–1,19 compliance alterata · ≥ 1,2 ipertensione (soglie da studi con sensore non invasivo)',
        s: [{ n: 'P2/P1 mediano', c: C.d, f: function (e) { return e.v.p2p1; }, flag: function (v) { return v >= 1.2 ? 'crit' : v >= 1 ? 'warn' : null; } }] },
      { id: 'fus', t: 'Onda ICP arrotondata · P1 e P2 fusi', ev: 'p2p1', u: '%', y: [0, 100], tk: [0, 25, 50, 75, 100], ref: 'quota di blocchi in cui P1 e P2 si uniscono in un\'unica cresta (nello schema didattico: perdita critica di compliance)',
        s: [{ n: '% blocchi fusi', c: C.b, f: function (e) { return e.v.fus; }, flag: function (v) { return v >= 50 ? 'crit' : null; } }] }
    ],
    bis: [
      { id: 'bis', t: 'BIS', ev: 'bis', u: '', y: [0, 100], tk: [0, 20, 40, 60, 80, 100], lines: [{ y: 70, label: '70', kind: 'warn' }, { y: 56, label: '56', kind: 'ok' }], ref: '70 = soglia adeguata/inadeguata · 56 = mediana con RASS 0/−3 (studio su pazienti ventilati)',
        s: [{ n: 'BIS', c: C.a, f: function (e) { return e.v.bis; } }] },
      { id: 'sr', t: 'Rapporto di soppressione', ev: 'eeg_sr', u: '%', y: [0, 100], tk: [0, 10, 50, 100], lines: [{ y: 10, label: '10', kind: 'warn' }], ref: 'dal monitor; sopra 10% = burst suppression nel tratto (soglia di progetto)',
        s: [{ n: 'SR', c: C.b, f: function (e) { return e.v.sr; }, flag: function (v) { return v >= 10 ? 'warn' : null; } }] },
      { id: 'sef', t: 'SEF95', ev: 'eeg_sef', u: 'Hz', y: [0, 30], tk: [0, 10, 20, 30], ref: 'frequenza sotto cui sta il 95% della potenza (monitor); sotto 8 Hz = delta-theta',
        s: [{ n: 'SEF95', c: C.c, f: function (e) { return e.v.sef; } }] },
      { id: 'adr', t: 'Rapporto alfa/delta', ev: 'eeg_qeeg', u: '', y: [0, 5], tk: [0, 1, 2, 3, 4, 5], dec: 2, tdec: 1, ref: 'dall\'EEG grezzo; si legge come variazione rispetto alla base del paziente: un calo oltre il 10% mantenuto è il segnale studiato per l\'ischemia tardiva dopo emorragia subaracnoidea',
        s: [{ n: 'alfa/delta', c: C.d, f: function (e) { return e.v.adr; } }] },
      { id: 'rav', t: 'Variabilità dell\'alfa relativa', ev: 'eeg_qeeg', u: 'punti %', y: [0, 20], tk: [0, 5, 10, 15, 20], ref: 'deviazione standard dell\'alfa relativa tra minuti; maggiore variabilità si associa a esito migliore nel trauma cranico (revisione sistematica)',
        s: [{ n: 'variabilità', c: C.a, f: function (e) { return e.v.rav; } }] },
      { id: 'rit', t: 'Ritmicità (epoche con attività regolare)', ev: 'eeg_find', u: '%', y: [0, 100], tk: [0, 25, 50, 75, 100], lines: [{ y: 30, label: '30', kind: 'warn' }], ref: 'sopra 30%: possibili crisi, ma anche alfa o fusi da sedativi e artefatti (soglia di progetto)',
        s: [{ n: '% epoche ritmiche', c: C.b, f: function (e) { return e.v.rit; }, flag: function (v) { return v >= 30 ? 'warn' : null; } }] },
      { id: 'asy', t: 'Asimmetria tra i lati', ev: 'eeg_asym', u: '%', y: [-100, 100], tk: [-100, -50, 0, 50, 100], lines: [{ y: 40, label: '40', kind: 'warn' }, { y: -40, label: '−40', kind: 'warn' }], ref: 'differenza di potenza sinistra − destra in % della somma (soglia di progetto)',
        s: [{ n: 'asimmetria', c: C.c, f: function (e) { return e.v.asy; }, flag: function (v) { return Math.abs(v) >= 40 ? 'warn' : null; } }] },
      { id: 'cont', t: 'Continuità del tracciato', ev: 'eeg_qeeg', u: '%', y: [0, 100], tk: [0, 25, 50, 75, 100], lines: [{ y: 80, label: '80', kind: 'warn' }], ref: 'quota di epoche con ampiezza ≥ 5 µV (soglia di progetto); un tracciato più continuo si associa a esito migliore nel trauma cranico',
        s: [{ n: '% epoche continue', c: C.d, f: function (e) { return e.v.cont; }, flag: function (v) { return v < 80 ? 'warn' : null; } }] }
    ]
  };

  /* ---------- selezione dati ---------- */
  function entries(k) { var c = curCase(); return c ? c.entries.filter(function (e) { return e.k === k; }) : []; }
  /* Le misure di G-H-O-S-T-C-A-P-P arrivano anche da altre schede: temperatura, ICP e CPP dal Cruscotto (hd, riepiloghi), EtCO2 dal CO2Rx. Così compaiono nei grafici e nelle tessere senza doverle reinserire. */
  function entriesOf(k) {
    if (k !== 'ghost') return entries(k);
    var c = curCase(); if (!c) return [];
    return c.entries.filter(function (e) { return e.k === 'ghost' || e.k === 'hd' || e.k === 'co2rx'; }).map(function (e, i) { return { e: e, i: i, t: S.parseT(e.t) }; })
      .sort(function (a, b) { return a.t - b.t || a.i - b.i; }).map(function (x) { return x.e; });
  }
  function seriesPts(kindName, s, filter) {
    return entriesOf(kindName).filter(function (e) { return !filter || filter(e); }).map(function (e) { return { t: S.parseT(e.t), v: s.f(e), e: e }; }).filter(function (p) { return p.v !== null && p.v !== undefined && isFinite(p.v); });
  }
  function domain() {
    var c = S.cur(), ts = c ? c.entries.map(function (e) { return S.parseT(e.t); }) : [];
    if (!ts.length) { return [S.BASE, S.BASE + 24 * HR]; }
    var mx = Math.max.apply(null, ts), mn = Math.min.apply(null, ts);
    if (range === '7d') mn = Math.max(mn, mx - 7 * 24 * HR);
    if (range === '72h') mn = Math.max(mn, mx - 72 * HR);
    if (range === '24h') mn = Math.max(mn, mx - 24 * HR);
    var pad_ = Math.max(HR, (mx - mn) * 0.03);
    return [mn - pad_, mx + pad_];
  }

  /* ---------- Doppler: pannelli dipendenti dal vaso ---------- */
  function tcdPanels() {
    var side = [['dx', C.a, 'dx'], ['sx', C.b, 'sx']];
    function mk(fn) { return side.map(function (s) { return { n: s[2], c: s[1], side: s[0], f: fn }; }); }
    var vmBands = [], vmLines = [], vmFlag = null, ref = '';
    if (vessel === 'ACM') {
      vmBands = [{ lo: 120, hi: 150, kind: 'warn' }, { lo: 150, hi: 200, kind: 'warn2' }, { lo: 200, hi: 260, kind: 'crit' }];
      ref = '120–149 lieve · 150–199 moderato · > 200 grave';
      vmFlag = function (v) { return v >= 200 ? 'crit' : v >= 120 ? 'warn' : null; };
    } else if (vessel === 'BA') {
      vmLines = [{ y: 70, label: '> 70 vasospasmo', kind: 'warn' }, { y: 85, label: '> 85 moderato-grave', kind: 'crit' }];
      ref = '> 70 vasospasmo · > 85 moderato-grave';
      vmFlag = function (v) { return v > 85 ? 'crit' : v > 70 ? 'warn' : null; };
    } else { ref = 'nessun cut-off nelle fonti consultate'; }
    var out = [
      { id: 'tvm', t: 'Velocità media (Vm) · ' + vessel, ev: 'tcd_v', u: 'cm/s', y: [0, 260], tk: [0, 60, 120, 150, 200, 260], bands: vmBands, lines: vmLines, ref: ref, vessel: true,
        s: mk(function (e) { return e.v.vm; }).map(function (x) { x.flag = vmFlag; return x; }) },
      { id: 'tpi', t: 'Indice di pulsatilità (PI) · ' + vessel, ev: 'tcd_pi', u: '', y: [0, 3], tk: [0, 0.5, 1, 1.5, 2, 2.5, 3], ref: 'nessun cut-off decisionale nelle fonti consultate', dec: 2, vessel: true,
        s: mk(function (e) { return pi(e.v); }) }
    ];
    if (vessel === 'ACM') out.push({ id: 'tlr', t: 'Rapporto di Lindegaard (ACM / ACI)', ev: 'tcd_lr', u: '', y: [0, 8], tk: [0, 2, 3, 4, 6, 8], lines: [{ y: 3, label: '3', kind: 'warn' }, { y: 6, label: '6', kind: 'crit' }], ref: '3–6 e > 6', dec: 1, lr: true,
      s: mk(null).map(function (x) { x.flag = function (v) { return v > 6 ? 'crit' : v > 3 ? 'warn' : null; }; return x; }) });
    if (vessel === 'ACM') out.push({ id: 'tnicp', t: 'ICP stimata dal Doppler (Czosnyka) · ACM', ev: 'tcd_icp', u: 'mmHg', y: [0, 50], tk: [0, 10, 20, 30, 40, 50], lines: [{ y: 20, label: '20', kind: 'warn' }], ref: 'stima, non misura: serve soprattutto a escludere l\'ipertensione; errore tipico di ± 7–15 mmHg', vessel: true,
      s: mk(function (e) { return nicp(e.v); }) });
    return out;
  }
  function lrPoints(side) {
    var acm = entries('tcd').filter(function (e) { return e.v.vessel === 'ACM' && e.v.side === side && e.v.vm; });
    var aci = entries('tcd').filter(function (e) { return e.v.vessel === 'ACI' && e.v.side === side && e.v.vm; });
    var out = [];
    acm.forEach(function (a) {
      var ta = S.parseT(a.t), best = null;
      aci.forEach(function (b) { var d = Math.abs(S.parseT(b.t) - ta); if (d <= 3 * HR && (!best || d < best.d)) best = { d: d, e: b }; });
      if (best) out.push({ t: ta, v: a.v.vm / best.e.v.vm, e: a });
    });
    return out;
  }

  /* ---------- costruzione dei grafici ---------- */
  function seriesFor(panel, kindName) {
    return panel.s.map(function (s) {
      var pts;
      if (panel.lr) pts = lrPoints(s.side);
      else pts = seriesPts(kindName, s, panel.vessel ? function (e) { return e.v.vessel === vessel && e.v.side === s.side; } : null);
      return { id: s.n, label: s.n, color: s.c, dash: s.dash, pts: pts, flag: s.flag };
    });
  }
  function panelHtml(p) {
    return '<section class="tp" data-pid="' + p.id + '"><div class="tp-h"><h4>' + p.t + ' ' + ev(p.ev) + '</h4><span class="tp-ro" id="ro-' + p.id + '"></span></div>' +
      '<p class="tp-ref">Riferimento: ' + p.ref + (p.u ? ' <span class="u">' + p.u + '</span>' : '') + '</p><div class="tp-c" id="ch-' + p.id + '"></div>' +
      (p.s.length > 1 ? '<p class="tp-key">' + p.s.map(function (s) { return '<span><i style="background:' + s.c + '"></i>' + s.n + '</span>'; }).join('') + '</p>' : '') + '</section>';
  }
  function setCursor(t) {
    cursorT = t;
    charts.forEach(function (c) { c.ch.setCursor(t); updRo(c); });
  }
  function updRo(c) {
    var el = $('#ro-' + c.p.id); if (!el) return;
    var dec = c.p.dec === undefined ? 0 : c.p.dec, parts = [];
    var list = cursorT === null ? c.ch.cfg.series.map(function (s) { var pts = s.pts.filter(function (p) { return p.t >= c.ch.cfg.x[0] && p.t <= c.ch.cfg.x[1]; }); return pts.length ? { s: s, p: pts[pts.length - 1] } : null; }).filter(Boolean) : c.ch.nearest(cursorT);
    list.forEach(function (n) { parts.push((c.ch.cfg.series.length > 1 ? n.s.label + ' ' : '') + '<b>' + nf(n.p.v, dec) + '</b>'); });
    var tt = null;
    list.forEach(function (n) { if (tt === null || (cursorT === null ? n.p.t > tt : Math.abs(n.p.t - cursorT) < Math.abs(tt - cursorT))) tt = n.p.t; });
    el.innerHTML = list.length ? (cursorT === null ? 'ultimo ' : '') + parts.join(' · ') + (tt ? ' <span class="tp-t">' + fmtT(tt) + '</span>' : '') : '<span class="tp-t">nessun dato</span>';
  }
  function buildCharts() {
    var c = S.cur(); charts = [];
    if (!c) return;
    var x = domain();
    function mount(hostId, groups) {
      var host = $(hostId); if (!host) return;
      host.innerHTML = groups.map(function (g) { return g.p.map(panelHtml).join(''); }).join('');
      groups.forEach(function (g) {
        g.p.forEach(function (p) {
          var h = $('#ch-' + p.id); if (!h) return;
          var ch = CH.make(h, { h: p.id === 'gcs' || p.id === 'tvm' || p.id === 'map' ? 170 : 140, x: x, y: p.y, ticks: p.tk, bands: p.bands, lines: p.lines, label: p.t, series: seriesFor(p, g.kind),
            tf: function (v) { return nf(v, p.tdec !== undefined ? p.tdec : (p.dec && p.dec > 1 ? 1 : 0)); }, onMove: setCursor, onLeave: function () { setCursor(null); } });
          charts.push({ p: p, ch: ch });
        });
      });
    }
    mount('#tr-ghost', [{ p: PANELS.ghost, kind: 'ghost' }]);
    mount('#tr-neuro', [{ p: PANELS.gcs, kind: 'gcs' }, { p: PANELS.bis, kind: 'bis' }, { p: PANELS.co2rx, kind: 'co2rx' }, { p: PANELS.hd, kind: 'hd' }, { p: PANELS.pvi, kind: 'pvi' }, { p: PANELS.wave, kind: 'wave' }]);
    mount('#tr-tcd', [{ p: tcdPanels(), kind: 'tcd' }, { p: PANELS.onsd, kind: 'onsd' }]);
    drawAll();
  }
  function drawAll() { charts.forEach(function (c) { c.ch.draw(); updRo(c); }); }

  /* ---------- tessere "ultimi valori" ---------- */
  function lastOf(kindName, fn, filter) {
    var es = entriesOf(kindName).filter(filter || function () { return true; });
    for (var i = es.length - 1; i >= 0; i--) { var v = fn(es[i].v); if (v !== null && v !== undefined && isFinite(v)) return { v: v, t: S.parseT(es[i].t), e: es[i] }; }
    return null;
  }
  function tile(label, evk, last, unit, flagFn, refTxt, kindName, dec) {
    var stale = last && (refT() - last.t > FRESH[kindName]);
    var f = last && flagFn ? flagFn(last.v) : null;
    var pill = !last ? '<span class="pill">nessun dato</span>' : stale ? '<span class="pill stale">dato vecchio</span>' : f ? '<span class="pill ' + (f === 'gray' ? 'stale' : f) + '">fuori range</span>' : flagFn ? '<span class="pill ok">nel range</span>' : '<span class="pill" style="visibility:hidden">&nbsp;</span>';
    return '<div class="gt' + (!last ? ' empty' : stale ? ' stale' : f ? ' f-' + f : '') + '"><div class="gl">' + label + ' ' + ev(evk) + '</div><div class="gv">' + (last ? nf(last.v, dec) : '–') + '<small>' + unit + '</small></div>' +
      '<div class="gr">' + (refTxt || '') + (last ? ' · ' + ago(refT() - last.t) : '') + '</div>' + pill + '</div>';
  }
  function tilesHtml() {
    var g = function (k) { return function (v) { return v[k]; }; };
    var P = PANELS.ghost, byId = {}; P.forEach(function (p) { byId[p.id] = p; });
    function f(id, idx) { return byId[id].s[idx || 0].flag; }
    var h = '';
    h += tile('G · Glicemia', 'glu', lastOf('ghost', g('glu')), 'mg/dL', f('glu'), '80–180', 'ghost', 0);
    h += tile('H · Emoglobina', 'hb', lastOf('ghost', g('hb')), 'g/dL', f('hb'), '7–9 incerto', 'ghost', 1);
    h += tile('O · SpO2', 'o2', lastOf('ghost', g('spo2')), '%', f('spo2'), '94–97', 'ghost', 0);
    h += tile('S · Sodio', 'na', lastOf('ghost', g('na')), 'mEq/L', f('na'), '135–155', 'ghost', 0);
    h += tile('T · Temperatura', 'temp', lastOf('ghost', g('temp')), '°C', f('temp'), '< 38,0', 'ghost', 1);
    h += tile('C · RASS', 'comfort', lastOf('ghost', g('rass')), '', null, 'da protocollo', 'ghost', 0);
    h += tile('A · MAP', 'map', lastOf('ghost', g('map')), 'mmHg', f('map', 0), '≥ 80', 'ghost', 0);
    h += tile('A · CPP', 'map', lastOf('ghost', function (v) { return cpp(v); }), 'mmHg', f('map', 1), '≥ 60', 'ghost', 0);
    h += tile('P · PaCO2', 'paco2', lastOf('ghost', g('paco2')), 'mmHg', f('paco2'), '35–45', 'ghost', 0);
    h += tile('GCS', 'gcs', lastOf('gcs', function (v) { return gcsTotal(v); }), '', null, 'totale', 'gcs', 0);
    h += tile('GCS-P', 'gcs', lastOf('gcs', function (v) { return gcsP(v); }), '', null, 'con pupille', 'gcs', 0);
    h += tile('NPi (min)', 'npi', lastOf('gcs', function (v) { var a = [v.npiL, v.npiR].filter(function (x) { return x !== undefined; }); return a.length ? Math.min.apply(null, a) : null; }), '', function (v) { return v < 3 ? 'crit' : null; }, '≥ 3', 'gcs', 1);
    h += tile('BIS', 'bis', lastOf('bis', g('bis')), '', null, 'vedi nota', 'bis', 0);
    h += tile('CO2Rx', 'co2rx', lastOf('co2rx', g('cox')), '', function (v) { return v < 0.25 ? 'warn' : null; }, '≥ 0,25', 'co2rx', 2);
    h += tile('PRx', 'prx', lastOf('hd', g('prx')), '', function (v) { return v > 0.25 ? 'crit' : v > 0.05 ? 'warn' : null; }, '≤ 0,05', 'hd', 2);
    h += tile('LAx', 'lax', lastOf('hd', g('lax')), '', null, 'senza soglie validate', 'hd', 2);
    h += tile('ICP sopra soglia', 'dose', lastOf('hd', g('pcti')), '%', null, '% del tempo', 'hd', 0);
    h += tile('PV index', 'pvi', lastOf('pvi', g('pvi')), 'mL', null, '25,9 ± 3,7', 'pvi', 1);
    h += tile('P2/P1', 'p2p1', lastOf('wave', g('p2p1')), '', function (v) { return v >= 1.2 ? 'crit' : v >= 1 ? 'warn' : null; }, '< 1', 'wave', 2);
    h += tile('ONSD (max)', 'onsd', lastOf('onsd', function (v) { var a = [v.onsdR, v.onsdL].filter(function (x) { return x !== undefined; }); return a.length ? Math.max.apply(null, a) : null; }), 'mm', function (v) { return v > 5 ? 'crit' : null; }, '≤ 5,0', 'onsd', 1);
    h += tile('TIL Basic', 'til', lastOf('til', g('tilb')), '', null, '0–4 · giornaliero', 'til', 0);
    var vm = lastOf('tcd', g('vm'), function (e) { return e.v.vessel === 'ACM'; });
    h += tile('Vm ACM (ultima)', 'tcd_v', vm, 'cm/s', function (v) { return v >= 200 ? 'crit' : v >= 120 ? 'warn' : null; }, '< 120', 'tcd', 0);
    return h;
  }
  function renderTiles() { var h = tilesHtml(); $('#tr-tiles').innerHTML = h; var o = $('#ov-tiles'); if (o) o.innerHTML = h; }



  /* ---------- EEG dal BIS: segnali dai riepiloghi del tratto (scheda EEG e riepiloghi orari salvati nel caso) ----------
     v = riepilogo (bis, sr, sqi, sef, emg, bsd, adr, rav, rit, asy, cont); ctx.icp = ICP recente del caso, se c'è.
     Le soglie sono scelte di progetto, salvo dove il testo cita lo studio: non sono cut-off validati sul BIS del cerebroleso. */
  var EEGTH = { sr: 10, rit: 30, asy: 40, cont: 80, sef: 8, bsd: 10, deep: 40, light: 60, icp: 22 };
  function eegFlags(v, ctx) {
    var out = [], ic = ctx ? ctx.icp : null;
    function add(sev, txt, refs, key, evk) { out.push({ sev: sev, txt: txt, refs: refs, ev: evk, key: key }); }
    if (!v) return out;
    var has = function (k) { return v[k] !== undefined && v[k] !== null && isFinite(v[k]); };
    if (has('bis') && has('sr') && v.bis <= 5 && v.sr >= 90)
      add('crit', 'BIS ' + nf(v.bis) + ' con soppressione ' + nf(v.sr) + '%: attività elettrica quasi assente. Se non c\'è una sedazione molto profonda cercata, pensare a danno cerebrale gravissimo; nella morte encefalica il BIS scende a 0 (56 pazienti in coma), ma non è diagnostico: serve l\'EEG e l\'accertamento', ['vivien2002', 'hirsch2021'], 'eeg_lo', 'eeg_sr');
    else if (has('sr') && v.sr >= EEGTH.sr)
      add('warn', 'Soppressione (SR) ' + nf(v.sr) + '%: burst suppression nel tratto. Se è il bersaglio di una terapia per ICP refrattaria (barbiturico, propofol), confrontala con la dose e con l\'ICP (con pentobarbital in bambini un SR 65–85% corrispondeva a 3–5 burst al minuto); se non lo è, pensare a sedazione eccessiva, ipotermia, ipoperfusione o danno diffuso e rivalutare il sedativo', ['tobias2008', 'musialowicz2010', 'hirsch2021'], 'eeg_sr', 'eeg_sr');
    else if (has('bis') && v.bis < EEGTH.deep)
      add('info', 'BIS ' + nf(v.bis) + ', sedazione profonda (sotto ' + EEGTH.deep + ', senza soppressione): se non serve per l\'ICP, valutare di ridurre il sedativo per poter rivedere la clinica; nel cerebroleso un BIS basso può dipendere anche dal danno e non solo dal farmaco', [], 'eeg_sed', 'bis');
    else if (has('bis') && v.bis > EEGTH.light && ic !== null && ic !== undefined && ic > EEGTH.icp)
      add('warn', 'BIS ' + nf(v.bis) + ' (sedazione superficiale) con ICP ' + nf(ic, 0) + ' mmHg, sopra ' + EEGTH.icp + ': sedazione e analgesia adeguate sono tra i primi passi della terapia dell\'ICP; valutare di approfondirle (un\'EMG alta fa sovrastimare il BIS)', ['carney2017', 'sibicc2019'], 'eeg_sed', 'bis');
    if (has('rit') && v.rit >= EEGTH.rit)
      add('warn', 'Attività ritmica regolare nel ' + nf(v.rit) + '% delle epoche: possibili crisi, ma anche alfa o fusi da sedativi e artefatti. Con il tracciato frontale non si conferma: eseguire un EEG standard o continuo (negli studi con pannelli di indici quantitativi la sensibilità per le crisi era 85–87%, la specificità 61–90%)', ['kang2019', 'swisher2015', 'gimson2021'], 'eeg_rit', 'eeg_find');
    if (has('sef') && has('bsd') && v.sef <= EEGTH.sef && v.bsd >= EEGTH.bsd)
      add('warn', 'SEF95 ' + nf(v.sef, 1) + ' Hz (delta-theta) con BIS molto variabile (DS ' + nf(v.bsd, 1) + '): quadro descritto nello stato epilettico non convulsivo in 15 comatosi (studio retrospettivo), ma compatibile anche con la sedazione; EEG per distinguere', ['hernandez2016'], 'eeg_nc', 'eeg_find');
    if (has('asy') && Math.abs(v.asy) >= EEGTH.asy)
      add('warn', 'Asimmetria tra i lati ' + nf(v.asy) + '% (' + (v.asy > 0 ? 'più potenza a sinistra' : 'più potenza a destra') + '): possibile lesione focale o differenza di posizionamento e qualità del segnale; confrontare con esame clinico, pupille e TC, e ricontrollare gli elettrodi', [], 'eeg_asy', 'eeg_asym');
    if (has('cont') && v.cont < EEGTH.cont)
      add('info', 'Tracciato discontinuo: solo il ' + nf(v.cont) + '% delle epoche ha ampiezza ≥ 5 µV. Un tracciato più continuo si associa a esito migliore nel trauma cranico (revisione sistematica, rischio di bias moderato-alto): verificare l\'effetto dei sedativi prima di attribuirlo al danno', ['verboom2026', 'tolonen2018'], 'eeg_cont', 'eeg_qeeg');
    return out;
  }
  /* calo del rapporto alfa/delta: i valori più recenti (adr) sono tutti oltre il 10% sotto la base (mediana dei primi due).
     Studiato con il cEEG completo nell'emorragia subaracnoidea (6 registrazioni consecutive da 1 minuto, sensibilità 100%, specificità 76% in 34 pazienti): qui è un adattamento ai riepiloghi orari */
  function adrDrop(vals, n) {
    n = n || 3; if (vals.length < n + 2) return null;
    var base = (vals[0] + vals[1]) / 2, last = vals.slice(-n);
    if (!(base > 0) || !last.every(function (x) { return x < 0.9 * base; })) return null;
    return { base: base, now: last[last.length - 1], pct: 100 * (1 - last[last.length - 1] / base) };
  }
  function adrFlag(d) {
    return { sev: 'warn', ev: 'eeg_qeeg', key: 'eeg_adr', refs: ['claassen2004', 'rosenthal2018', 'baang2022'],
      txt: 'Rapporto alfa/delta calato del ' + nf(d.pct) + '% rispetto alla base (da ' + nf(d.base, 2) + ' a ' + nf(d.now, 2) + ') e mantenuto: è il segnale studiato per l\'ischemia cerebrale tardiva dopo emorragia subaracnoidea (giorni 3–14 circa). Sul frontale del BIS non è validato: valutare con esame clinico, Doppler transcranico e, se il dubbio resta, imaging di perfusione' };
  }

  /* ---------- «da guardare oggi»: regole con soglie e fonti dalla letteratura (nessuna decisione automatica) ---------- */
  function alerts(k) { focus = k || null; try { return rules(); } finally { focus = null; } }
  function rules() {
    var out = [], c = curCase(); if (!c || !c.entries.length) return out;
    function add(sev, txt, refs, evk, key) { out.push({ sev: sev, txt: txt, refs: refs, ev: evk, key: key }); }   // key: misura a cui si riferisce (la usa la scheda Sintesi)
    function g(k) { return lastOf('ghost', function (v) { return v[k]; }); }
    var cp = lastOf('ghost', function (v) { return cpp(v); }), mp = g('map'), glu = g('glu'), hb = g('hb'), na = g('na'), tp = g('temp'), pc = g('paco2'), sp = g('spo2');
    if (cp && cp.v < 60) add('crit', 'CPP ' + nf(cp.v, 0) + ' mmHg, sotto 60', ['taccone2020', 'sibicc2019'], 'map', 'cpp');
    if (mp && mp.v < 80) add('warn', 'MAP ' + nf(mp.v, 0) + ' mmHg, sotto 80', ['taccone2020'], 'map', 'map');
    if (glu && (glu.v < 80 || glu.v > 180)) add(glu.v < 70 ? 'crit' : 'warn', 'Glicemia ' + nf(glu.v, 0) + ' mg/dL, fuori da 80–180', ['taccone2020', 'fenger2026'], 'glu', 'glu');
    if (hb && hb.v < 7) add('crit', 'Emoglobina ' + nf(hb.v, 1) + ' g/dL, sotto 7', ['taccone2020', 'taccone2025tx'], 'hb', 'hb');
    else if (hb && hb.v < 9) add('info', 'Emoglobina ' + nf(hb.v, 1) + ' g/dL, area incerta 7–9: i trial recenti tendono a favorire soglie liberali', ['taccone2025tx', 'fu2026'], 'hb', 'hb');
    if (na && (na.v < 135 || na.v > 155)) add('crit', 'Sodio ' + nf(na.v, 0) + ' mEq/L, fuori da 135–155', ['taccone2020', 'raman2025'], 'na', 'na');
    if (tp && tp.v > 38) add('warn', 'Temperatura ' + nf(tp.v, 1) + ' °C, sopra 38,0', ['taccone2020', 'madden2017'], 'temp', 'temp');
    if (pc && (pc.v < 35 || pc.v > 45)) add('warn', 'PaCO2 ' + nf(pc.v, 0) + ' mmHg, fuori da 35–45', ['taccone2020', 'robba2020'], 'paco2', 'paco2');
    if (sp && sp.v < 90) add('crit', 'SpO2 ' + nf(sp.v, 0) + '%, sotto 90', ['taccone2020'], 'o2', 'spo2');
    else if (sp && (sp.v < 94 || sp.v > 97)) add('info', 'SpO2 ' + nf(sp.v, 0) + '%, fuori da 94–97', ['taccone2020'], 'o2', 'spo2');
    var npi = lastOf('gcs', function (v) { var a = [v.npiL, v.npiR].filter(function (x) { return x !== undefined; }); return a.length ? Math.min.apply(null, a) : null; });
    if (npi && npi.v < 3) add('crit', 'NPi ' + nf(npi.v, 1) + ', sotto 3', ['chen2011', 'jahns2019'], 'npi', 'npi');
    var lg = entries('gcs').slice(-1)[0];
    if (lg && (lg.v.pupL === 'n' || lg.v.pupR === 'n')) add('crit', 'Pupilla non reattiva nell\'ultimo esame', ['muehlschlegel2024'], 'npi', 'pupil');
    ['dx', 'sx'].forEach(function (side) {
      var vm = lastOf('tcd', function (v) { return v.vm; }, function (e) { return e.v.vessel === 'ACM' && e.v.side === side; });
      if (vm && vm.v >= 120) add(vm.v >= 200 ? 'crit' : 'warn', 'Vm ACM ' + side + ' ' + nf(vm.v, 0) + ' cm/s (120–149 lieve, 150–199 moderato, > 200 grave)', ['samagh2019', 'vora1999'], 'tcd_v', 'vm_' + side);
      var lr = lrPoints(side).slice(-1)[0];
      if (lr && lr.v > 3) add(lr.v > 6 ? 'crit' : 'warn', 'Lindegaard ' + side + ' ' + nf(lr.v, 1) + ' (3–6 e > 6)', ['lind1989', 'samagh2019'], 'tcd_lr', 'lr_' + side);
    });
    var ba = lastOf('tcd', function (v) { return v.vm; }, function (e) { return e.v.vessel === 'BA'; });
    if (ba && ba.v > 70) add(ba.v > 85 ? 'crit' : 'warn', 'Vm basilare ' + nf(ba.v, 0) + ' cm/s (> 70 vasospasmo, > 85 moderato-grave)', ['samagh2019'], 'tcd_v', 'ba');
    var lgh = lastOf('ghost', function (v) { return v.glu !== undefined || v.na !== undefined || v.map !== undefined ? 1 : null; });
    if (lgh && refT() - lgh.t > FRESH.ghost) add('info', 'Ultimo GHOST-CAP ' + ago(refT() - lgh.t) + ' rispetto all\'ultima misura: valori puntuali che possono essere cambiati', [], 'design:fresh', 'fresh');
    var cx = lastOf('co2rx', function (v) { return v.cox; });
    if (cx && cx.v < 0.25) add('info', 'CO2Rx mediano ' + nf(cx.v, 2) + ', sotto ≈ 0,25 (soglia di reattività alla CO2 conservata; indice esplorativo)', ['gritti2026', 'gritti2025'], 'co2rx', 'co2rx');
    var px = lastOf('hd', function (v) { return v.prx; });
    if (px && px.v > 0.25) add('crit', 'PRx mediano ' + nf(px.v, 2) + ', sopra 0,25 (autoregolazione alterata; soglia da coorti di trauma cranico)', ['sorr2012', 'zeiler2018', 'stein2024'], 'prx', 'prx');
    var lx = lastOf('hd', function (v) { return v.lax; });
    if (lx && lx.v > 0.25) add('info', 'LAx mediano ' + nf(lx.v, 2) + ' (indice a bassa risoluzione: per il LAx non ci sono soglie validate, la soglia 0,25 è del PRx, e il LAx discrimina l\'esito meno del PRx)', ['riemann2020', 'depreitere2014'], 'lax', 'lax');
    var dcp = lastOf('hd', function (v) { return (v.cpp !== undefined && v.cppopt !== undefined) ? v.cpp - v.cppopt : null; });
    if (dcp && dcp.v < -5) add('info', 'CPP medio ' + nf(-dcp.v, 0) + ' mmHg sotto il CPPopt (scendere sotto il CPPopt si associa a esito peggiore nelle coorti; uso come target non dimostrato)', ['bogli2025', 'aries2012', 'svedung2024'], 'prx', 'gap');
    var on = lastOf('onsd', function (v) { var a = [v.onsdR, v.onsdL].filter(function (x) { return x !== undefined; }); return a.length ? Math.max.apply(null, a) : null; });
    if (on && on.v > 5) add('crit', 'ONSD ' + nf(on.v, 1) + ' mm, sopra 5,0 (cut-off classico): possibile ICP elevata; test di screening, da confermare con la misura invasiva se possibile', ['koziarz2019', 'aletreby2022', 'agrawal2020'], 'onsd', 'onsd');
    var ne = lastOf('tcd', function (v) { return nicp(v); }, function (e) { return e.v.vessel === 'ACM'; });
    if (ne && ne.v >= 20) add('info', 'ICP stimata dal Doppler ' + nf(ne.v, 0) + ' mmHg (formula di Czosnyka): è una stima con errore di ± 7–15 mmHg, utile per escludere più che per misurare', ['czosnyka1998', 'rasulo2022'], 'tcd_icp', 'nicp');
    var w21 = lastOf('wave', function (v) { return v.p2p1; });
    if (w21 && w21.v >= 1.2) add('info', 'P2/P1 mediano ' + nf(w21.v, 2) + ', da 1,2 in su: compliance intracranica ridotta secondo le soglie di studi con sensore non invasivo (esteso qui alla forma d\'onda invasiva)', ['ess2023', 'b4c2025', 'caldas2026'], 'p2p1', 'p2p1');
    var wf = lastOf('wave', function (v) { return v.fus; });
    if (wf && wf.v >= 50) add('info', 'Onda ICP arrotondata: P1 e P2 fusi in un\'unica cresta nel ' + nf(wf.v, 0) + '% dei blocchi (schema didattico: perdita critica di compliance)', [], 'p2p1', 'fus');
    // EEG dal BIS: l'ultimo riepilogo (anche inserito a mano) e il calo del rapporto alfa/delta sui riepiloghi orari
    var be = entries('bis').slice(-1)[0];
    if (be) {
      var ig = lastOf('ghost', function (v) { return v.icp; }), ih = lastOf('hd', function (v) { return v.icp; }), ii = ig && ih ? (ih.t > ig.t ? ih : ig) : (ig || ih), bt = S.parseT(be.t);
      eegFlags(be.v, { icp: ii && Math.abs(ii.t - bt) <= 6 * HR ? ii.v : null }).forEach(function (f) { add(f.sev, f.txt, f.refs, f.ev, f.key); });
      var dv = entries('bis').filter(function (e) { return e.v.adr !== undefined; }).map(function (e) { return e.v.adr; }), dd = adrDrop(dv, 3);
      if (dd) { var af = adrFlag(dd); add(af.sev, af.txt, af.refs, af.ev, af.key); }
    }
    var rank = { crit: 0, warn: 1, info: 2 };
    return out.sort(function (a, b) { return rank[a.sev] - rank[b.sev]; });
  }
  function renderOverview() {
    var c = S.cur(), head = $('#ov-head'), al = $('#ov-alerts'); if (!head || !al) return;
    if (!c || !c.entries.length) {
      head.innerHTML = '<div><p class="eyebrow">Caso</p><h2>' + (c ? c.id : 'nessun caso selezionato') + '</h2></div><p class="small">Inserisci le prime misure nella scheda Trend e il quadro d\'ingresso nella scheda Ammissione: qui compariranno i valori, ciò che richiede attenzione e le scale.</p>';
      al.innerHTML = ''; var o = $('#ov-tiles'); if (o) o.innerHTML = ''; return;
    }
    var tg = BT.adm ? BT.adm.tags(c) : [], wh = BT.ward.where(c.id);
    head.innerHTML = '<div><p class="eyebrow">' + (wh || 'Caso') + (c.sample ? ' · esempio simulato' : '') + '</p><h2>' + c.id + '</h2></div><div class="tags">' +
      tg.map(function (x) { return '<span class="tag sev">' + x + '</span>'; }).join('') + '<span class="tag">ultima misura ' + fmtT(refT()) + '</span><span class="tag">' + c.entries.length + ' misure</span></div>' +
      (BT.ward.bedOf(c.id) ? '<button type="button" class="btn" data-w="out" data-id="' + c.id + '">Togli dal letto</button>' : '');
    var L = alerts();
    al.innerHTML = '<h3>Da guardare ' + ev('design:fresh') + '</h3>' + (L.length ? '<ul class="alerts">' + L.map(function (a) {
      return '<li class="al-' + a.sev + '"><span class="pill ' + (a.sev === 'info' ? 'new' : a.sev) + '">' + ({ crit: 'Attenzione', warn: 'Controllare', info: 'Nota' })[a.sev] + '</span><span class="al-t">' + a.txt + '</span><span class="lr">' + a.refs.map(BT.ui.refA).join('') + ev(a.ev) + '</span></li>';
    }).join('') + '</ul>' : '<p class="small">Nessun valore fuori dagli intervalli di riferimento nell\'ultima misura di ciascun parametro.</p>') +
      '<p class="small" style="margin-top:8px">Le soglie sono quelle della letteratura citata e non sostituiscono il giudizio clinico: ogni voce riporta le sue fonti.</p>';
    var o2 = $('#ov-tiles'); if (o2) o2.innerHTML = tilesHtml();
  }

  /* ---------- registro ---------- */
  var KN = { ghost: 'GHOST-CAP', gcs: 'GCS e pupille', bis: 'BIS', tcd: 'Doppler', co2rx: 'CO2Rx', hd: 'ICP, PRx o LAx e CPP', onsd: 'ONSD', pvi: 'PV index', wave: 'Onda ICP (P2/P1)', til: 'TIL giornaliero' };
  function summ(e) {
    var v = e.v, o = [];
    if (e.k === 'ghost') { ['glu', 'hb', 'spo2', 'pao2', 'na', 'temp', 'rass', 'cpot', 'map', 'icp', 'paco2', 'etco2'].forEach(function (k) { if (v[k] !== undefined) o.push(S.NAMES[k] + ' ' + nf(v[k])); }); var cp = cpp(v); if (cp !== null) o.push('CPP ' + nf(cp)); }
    if (e.k === 'gcs') { var t = gcsTotal(v); if (t !== null) o.push('GCS ' + t + (v.tube ? 'T' : '') + ' (E' + v.e + ' V' + (v.tube ? 'T' : v.v) + ' M' + v.m + ')'); var gp = gcsP(v); if (gp !== null) o.push('GCS-P ' + gp); if (v.pupL) o.push('pupille ' + ({ r: 'reattiva', n: 'non reattiva', u: '?' })[v.pupL] + ' / ' + ({ r: 'reattiva', n: 'non reattiva', u: '?' })[v.pupR] + ' (sx/dx)'); if (v.npiL !== undefined || v.npiR !== undefined) o.push('NPi ' + nf(v.npiL) + ' / ' + nf(v.npiR)); }
    if (e.k === 'bis') { ['bis', 'sr', 'sqi', 'sef', 'emg', 'bsd', 'adr', 'rav', 'rit', 'asy', 'cont'].forEach(function (k) { if (v[k] !== undefined) o.push(S.NAMES[k] + ' ' + nf(v[k], k === 'sef' || k === 'bsd' || k === 'rav' ? 1 : k === 'adr' ? 2 : 0)); }); if (v.dur !== undefined) o.push('riepilogo di ' + v.dur + ' min dalle ' + pad(Math.floor(v.ini / 60)) + ':' + pad(v.ini % 60)); }
    if (e.k === 'tcd') { o.push(v.vessel + ' ' + v.side); ['vs', 'vd', 'vm'].forEach(function (k) { if (v[k] !== undefined) o.push(S.NAMES[k] + ' ' + nf(v[k])); }); var p = pi(v); if (p !== null) o.push('PI ' + nf(p, 2)); if (v.map !== undefined) o.push('MAP ' + nf(v.map, 0)); var ni = nicp(v); if (ni !== null) o.push('ICP stimata ' + nf(ni, 0) + ' mmHg'); }
    if ((e.k === 'hd' || e.k === 'co2rx') && v.ini !== undefined) o.push('giornata, dalle ' + pad(Math.floor(v.ini / 60)) + ':' + pad(v.ini % 60));
    if (e.k === 'co2rx') { o.push('CO2Rx ' + nf(v.cox, 2)); if (v.coxp !== undefined) o.push('tempo ≥ 0,25: ' + nf(v.coxp, 0) + '%'); if (v.icp !== undefined) o.push('ICP medio ' + nf(v.icp, 1)); if (v.etco2 !== undefined) o.push('EtCO2 medio ' + nf(v.etco2, 1)); if (v.dur !== undefined) o.push(nf(v.dur / 60, 1) + ' h'); }
    if (e.k === 'onsd') { if (v.onsdR !== undefined) o.push('destro ' + nf(v.onsdR, 1) + ' mm'); if (v.onsdL !== undefined) o.push('sinistro ' + nf(v.onsdL, 1) + ' mm'); }
    if (e.k === 'pvi') { o.push('PVI ' + nf(v.pvi, 1) + ' mL'); if (v.dv !== undefined) o.push('ΔV ' + nf(v.dv, 1) + ' mL'); if (v.p0 !== undefined) o.push('P0 ' + nf(v.p0, 0)); if (v.pp !== undefined) o.push('Pp ' + nf(v.pp, 0)); }
    if (e.k === 'wave') { if (v.p2p1 !== undefined) o.push('P2/P1 ' + nf(v.p2p1, 2)); if (v.fus !== undefined) o.push('P1–P2 fusi nel ' + nf(v.fus, 0) + '% dei blocchi'); if (v.ttp !== undefined) o.push('tempo a P1 ' + nf(v.ttp, 2) + ' s'); if (v.amp !== undefined) o.push('ampiezza ' + nf(v.amp, 1) + ' mmHg'); if (v.icp !== undefined) o.push('ICP medio ' + nf(v.icp, 1)); if (v.dur !== undefined) o.push(nf(v.dur, 0) + ' min'); }
    if (e.k === 'til') { o.push('TIL Basic ' + v.tilb); }
    if (e.k === 'hd') { if (v.prx !== undefined) o.push('PRx ' + nf(v.prx, 2)); if (v.prxp !== undefined) o.push('tempo > 0,25: ' + nf(v.prxp, 0) + '%'); if (v.lax !== undefined) o.push('LAx ' + nf(v.lax, 2) + ' (a bassa risoluzione)'); if (v.laxp !== undefined) o.push('LAx > 0,25: ' + nf(v.laxp, 0) + '% del tempo'); if (v.cpp !== undefined) o.push('CPP medio ' + nf(v.cpp, 0)); if (v.cppopt !== undefined) o.push('CPPopt ' + nf(v.cppopt, 0)); if (v.cppco2 !== undefined) o.push('CPP al massimo CO2Rx ' + nf(v.cppco2, 0)); if (v.temp !== undefined) o.push('temperatura media ' + nf(v.temp, 1) + ' °C'); if (v.pcti !== undefined) o.push('ICP > ' + (v.thr !== undefined ? v.thr : '22') + ': ' + nf(v.pcti, 0) + '% del tempo'); if (v.dose !== undefined) o.push('dose ' + nf(v.dose, 1) + ' mmHg·h'); if (v.dur !== undefined) o.push(nf(v.dur / 60, 1) + ' h'); }
    return o.join(' · ');
  }
  var showAll = false;
  function renderRegistry() {
    var c = S.cur(), host = $('#tr-reg'); if (!c) { host.innerHTML = ''; return; }
    var es = c.entries.slice().reverse(), n = es.length;
    if (!showAll) es = es.slice(0, 40);
    host.innerHTML = '<div class="reg-h"><h4>Registro delle misure (' + n + ')</h4>' + (n > 40 ? '<button class="btn" id="reg-more">' + (showAll ? 'Mostra le ultime 40' : 'Mostra tutte') + '</button>' : '') + '</div>' +
      '<div class="reg-w"><table class="reg"><thead><tr><th>Giornata e ora</th><th>Tipo</th><th>Valori</th><th>Chi</th><th></th></tr></thead><tbody>' +
      es.map(function (e) { return '<tr><td class="mono">' + fmtT(S.parseT(e.t)) + '</td><td>' + KN[e.k] + '</td><td>' + summ(e) + '</td><td class="mono">' + (e.o || '') + '</td><td class="act">' + (FORMS[e.k] && !(e.k === 'bis' && e.v.dur !== undefined) ? '<button class="lnk" data-edit="' + e.id + '">Modifica</button>' : '') + '<button class="lnk del" data-del="' + e.id + '">Elimina</button></td></tr>'; }).join('') +
      '</tbody></table></div>';
    var m = $('#reg-more'); if (m) m.onclick = function () { showAll = !showAll; renderRegistry(); };
  }

  /* ---------- moduli di inserimento ---------- */
  var SCB = { rass: 'rass', cpot: 'cpot', e: 'gcs', v: 'gcs', m: 'gcs' };
  var FORMS = {
    ghost: [['glu', 'Glicemia', 'mg/dL', 'glu', 1], ['hb', 'Emoglobina', 'g/dL', 'hb', 0.1], ['spo2', 'SpO2', '%', 'o2', 1], ['pao2', 'PaO2', 'mmHg', 'o2', 1], ['na', 'Sodio', 'mEq/L', 'na', 1], ['temp', 'Temperatura', '°C', 'temp', 0.1],
      ['rass', 'RASS', '−5…+4', 'comfort', 1], ['cpot', 'CPOT', '0–8', 'comfort', 1], ['map', 'MAP', 'mmHg', 'map', 1], ['icp', 'ICP (per il CPP)', 'mmHg', 'map', 1], ['paco2', 'PaCO2', 'mmHg', 'paco2', 1], ['etco2', 'EtCO2', 'mmHg', 'paco2', 1]],
    gcs: [['e', 'GCS · Occhi (E)', '1–4', 'gcs', 1], ['v', 'GCS · Verbale (V)', '1–5', 'gcs', 1], ['m', 'GCS · Motoria (M)', '1–6', 'gcs', 1], ['npiL', 'NPi sinistra', '0–5', 'npi', 0.1], ['npiR', 'NPi destra', '0–5', 'npi', 0.1]],
    bis: [['bis', 'BIS', '0–100', 'bis', 1], ['sr', 'Rapporto di soppressione', '%', 'bis', 1], ['sqi', 'Qualità del segnale (SQI)', '%', 'bis', 1]],
    tcd: [['vs', 'Vs (sistolica)', 'cm/s', 'tcd_v', 1], ['vd', 'Vd (diastolica)', 'cm/s', 'tcd_v', 1], ['vm', 'Vm (media; si calcola da Vs e Vd)', 'cm/s', 'tcd_v', 1], ['map', 'MAP al momento (per stimare CPP e ICP)', 'mmHg', 'tcd_icp', 1]],
    onsd: [['onsdR', 'ONSD destro', 'mm', 'onsd', 0.1], ['onsdL', 'ONSD sinistro', 'mm', 'onsd', 0.1]]
  };
  function formHtml() {
    var h = '<div class="f-top"><label class="f-lab">Giornata di ricovero<input type="number" inputmode="numeric" id="f-d" min="1" max="99" step="1" value="' + defDay() + '"></label><label class="f-lab">Ora<input type="time" id="f-h" value="' + nowHM() + '"></label>' +
      (kind === 'tcd' ? '<label class="f-lab">Lato<select id="f-side"><option value="dx">Destro</option><option value="sx">Sinistro</option></select></label><label class="f-lab">Vaso<select id="f-vessel"><option value="ACM">Arteria cerebrale media</option><option value="ACI">Carotide interna extracranica</option><option value="ACA">Arteria cerebrale anteriore</option><option value="ACP">Arteria cerebrale posteriore</option><option value="BA">Basilare</option></select></label>' : '') + '</div><div class="f-grid">';
    FORMS[kind].forEach(function (f) { h += '<label class="f-lab"><span class="f-name">' + f[1] + ' ' + ev(f[3]) + (SCB[f[0]] ? BT.scores.btn(SCB[f[0]]) : '') + '</span><span class="f-in"><input type="number" inputmode="decimal" step="' + f[4] + '" data-k="' + f[0] + '" id="f-' + f[0] + '"><em>' + f[2] + '</em></span></label>'; });
    if (kind === 'gcs') {
      h += '<label class="f-lab chk"><input type="checkbox" id="f-tube"> Intubato (verbale non valutabile: V = 1T)</label>' +
        '<label class="f-lab"><span class="f-name">Pupilla sinistra ' + ev('npi') + '</span><select id="f-pupL"><option value="u">non valutata</option><option value="r">reattiva</option><option value="n">non reattiva</option></select></label>' +
        '<label class="f-lab"><span class="f-name">Pupilla destra ' + ev('npi') + '</span><select id="f-pupR"><option value="u">non valutata</option><option value="r">reattiva</option><option value="n">non reattiva</option></select></label>';
    }
    h += '</div><div class="f-derived" id="f-derived"></div><div class="f-act"><button class="btn primary" id="f-save">' + (editing ? 'Salva modifica' : 'Aggiungi misura') + '</button>' + (editing ? '<button class="btn" id="f-cancel">Annulla modifica</button>' : '') + '<span class="f-msg" id="f-msg" role="status"></span></div>';
    return h;
  }
  function readForm() {
    var raw = {};
    $$('#tr-form [data-k]').forEach(function (i) { raw[i.dataset.k] = i.value; });
    if (kind === 'gcs') { raw.tube = $('#f-tube').checked; raw.pupL = $('#f-pupL').value; raw.pupR = $('#f-pupR').value; }
    return raw;
  }
  function updDerived() {
    var raw = readForm(), v = {}, o = [];
    Object.keys(raw).forEach(function (k) { if (raw[k] !== '' && !isNaN(Number(raw[k])) && typeof raw[k] === 'string') v[k] = Number(raw[k]); });
    if (kind === 'ghost') { var c = cpp(v); if (c !== null) o.push('CPP = MAP − ICP = <b>' + nf(c) + '</b> mmHg'); if (v.paco2 !== undefined && v.etco2 !== undefined) o.push('Gradiente PaCO2 − EtCO2 = <b>' + nf(v.paco2 - v.etco2) + '</b> mmHg'); }
    if (kind === 'gcs') { v.tube = raw.tube; v.pupL = raw.pupL; v.pupR = raw.pupR; if (raw.tube && v.v === undefined) v.v = 1; var t = gcsTotal(v); if (t !== null) o.push('GCS totale = <b>' + t + (raw.tube ? 'T' : '') + '</b>'); var gp = gcsP(v); if (gp !== null) o.push('GCS-P = <b>' + gp + '</b>'); }
    if (kind === 'tcd') { var vm = v.vm !== undefined ? v.vm : (v.vs !== undefined && v.vd !== undefined ? (v.vs + 2 * v.vd) / 3 : null); if (vm !== null) o.push('Vm = <b>' + nf(vm, 0) + '</b> cm/s'); var p = (v.vs !== undefined && v.vd !== undefined && vm) ? (v.vs - v.vd) / vm : null; if (p !== null) o.push('PI = <b>' + nf(p, 2) + '</b>'); var nc = (v.map !== undefined && v.vd !== undefined && vm) ? v.map * v.vd / vm + 14 : null; if (nc !== null) o.push('CPP stimata = <b>' + nf(nc, 0) + '</b> · ICP stimata = <b>' + nf(v.map - nc, 0) + '</b> mmHg (stima, non misura)'); }
    $('#f-derived').innerHTML = o.length ? 'Calcolato: ' + o.join(' · ') : '';
  }
  function renderForm() {
    var c = S.cur();
    $('#tr-form').innerHTML = c ? formHtml() : '<p class="small">Crea un caso o carica l\'esempio per inserire misure.</p>';
    $$('#tr-kinds [data-kind]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.kind === kind); });
    if (!c) return;
    $$('#tr-form input,#tr-form select').forEach(function (i) { i.addEventListener('input', updDerived); i.addEventListener('change', updDerived); });
    $('#f-save').onclick = save;
    var cn = $('#f-cancel'); if (cn) cn.onclick = function () { editing = null; renderForm(); };
  }
  function msg(t, bad) { var m = $('#f-msg'); if (m) { m.textContent = t; m.className = 'f-msg' + (bad ? ' bad' : ''); } }
  function save() {
    var dd = Math.round(Number($('#f-d').value)), hm = $('#f-h').value, t = (dd >= 1 && dd <= 99 && /^\d\d:\d\d$/.test(hm)) ? S.mk(dd, hm) : '', raw = readForm(), ex = kind === 'tcd' ? { side: $('#f-side').value, vessel: $('#f-vessel').value } : {};
    var r = t ? S.validate(kind, t, raw, ex) : { ok: false, err: 'Indica la giornata di ricovero (1–99) e l\'ora.' };
    if (!r.ok) { msg(r.err, true); return; }
    var ok = editing ? S.updateEntry(editing, kind, t, r.v) : S.addEntry(kind, t, r.v);
    if (!ok) { msg('Salvataggio non riuscito: il browser blocca l\'archivio locale.', true); return; }
    var was = editing; editing = null; renderAll();
    var m = $('#f-msg'); if (m) m.textContent = was ? 'Modifica salvata.' : 'Misura aggiunta.';
  }
  function startEdit(id) {
    var c = S.cur(), e = c.entries.filter(function (x) { return x.id === id; })[0]; if (!e || !FORMS[e.k] || (e.k === 'bis' && e.v.dur !== undefined)) return;
    editing = id; kind = e.k; renderForm();
    $('#f-d').value = S.dayOf(e.t); $('#f-h').value = S.hmOf(e.t);
    Object.keys(e.v).forEach(function (k) {
      var el = $('#f-' + k); if (!el) return;
      if (el.type === 'checkbox') el.checked = !!e.v[k]; else el.value = e.v[k];
    });
    if (kind === 'tcd') { $('#f-side').value = e.v.side; $('#f-vessel').value = e.v.vessel; }
    updDerived(); $('#tr-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ---------- barra del caso ---------- */
  var PATHS = { TBI: 'Trauma cranico', SAH: 'Emorragia subaracnoidea', ICH: 'Emorragia intracerebrale', ISC: 'Ictus ischemico', ALT: 'Altro' };
  function renderBar() {
    var c = S.cur(), list = S.list();
    $('#case-sel').innerHTML = list.length ? list.map(function (id) { return '<option value="' + id + '"' + (c && c.id === id ? ' selected' : '') + '>' + id + (BT.ward.where(id) ? ' · ' + BT.ward.where(id).toLowerCase() : '') + (S.state().cases[id].sample ? ' (esempio simulato)' : '') + '</option>'; }).join('') : '<option value="">nessun caso</option>';
    $('#case-meta').innerHTML = c ? PATHS[c.pathology] + ' · ' + c.entries.length + ' misure' + (c.sample ? ' · <span class="pill warn">Dati simulati</span>' : '') : 'Nessun caso: creane uno o carica l\'esempio.';
    $('#case-del').textContent = delArmed ? (BT.sync && BT.sync.enabled() ? 'Conferma: elimina su tutti i dispositivi' : 'Conferma eliminazione') : 'Elimina caso';
    $('#case-del').className = 'btn' + (delArmed ? ' danger' : '');
    $('#case-del').disabled = !c;
    $$('#tr-range [data-r]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.r === range); });
  }
  function download(name, text, type) {
    try {
      var b = new Blob([text], { type: type }), a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } catch (e) { $('#bar-msg').textContent = 'Download non riuscito in questo browser.'; }
  }
  function barMsg(t, bad) { var m = $('#bar-msg'); m.textContent = t; m.className = 'f-msg' + (bad ? ' bad' : ''); }

  function bind() {
    $('#case-sel').onchange = function () { S.setCurrent(this.value); delArmed = false; editing = null; renderAll(); };
    $('#case-new').onclick = function () { BT.ward.openNew(); };
    $('#case-sample').onclick = function () { S.makeSample(); barMsg('Caricato un caso simulato: serve solo a vedere come funziona.'); renderAll(); };
    $('#case-del').onclick = function () {
      if (!delArmed) { delArmed = true; renderBar(); setTimeout(function () { delArmed = false; renderBar(); }, 4000); return; }
      var gone = S.cur().id; S.deleteCase(gone); delArmed = false; renderAll();
    };
    $('#exp-json').onclick = function () { if (S.cur()) BT.files.saveFile('braintrack-' + S.cur().id + '.json', S.exportJSON(), 'application/json').then(function (r) { if (r === 'share' || r === 'download') { S.markExported(); } else if (r === 'fail') barMsg('Download non riuscito: usa la scheda Archivio.', true); }); };
    $('#exp-csv').onclick = function () { if (S.cur()) BT.files.saveFile('braintrack-' + S.cur().id + '.csv', '\ufeff' + S.exportCSV(), 'text/csv'); };
    $('#imp-json').onchange = function () {
      BT.files.readFiles(this.files, 'merge', function (res) { barMsg(res.ok ? 'Importati ' + res.ok + ' casi (uniti senza duplicati).' : (res.err.join(' · ') || 'Nessun file selezionato.'), !res.ok); renderAll(); });
      this.value = '';
    };
    $('#tr-range').onclick = function (e) { var b = e.target.closest('[data-r]'); if (b) { range = b.dataset.r; renderBar(); buildCharts(); } };
    $('#tr-kinds').onclick = function (e) { var b = e.target.closest('[data-kind]'); if (b) { kind = b.dataset.kind; editing = null; renderForm(); } };
    $('#tr-reg').onclick = function (e) {
      var ed = e.target.closest('[data-edit]'), dl = e.target.closest('[data-del]');
      if (ed) startEdit(ed.dataset.edit);
      if (dl) { if (dl.dataset.armed) { S.deleteEntry(dl.dataset.del); renderAll(); } else { dl.dataset.armed = '1'; dl.textContent = 'Conferma'; setTimeout(function () { if (dl.isConnected) { dl.textContent = 'Elimina'; delete dl.dataset.armed; } }, 3000); } }
    };
    $('#tcd-vessel').onchange = function () { vessel = this.value; buildCharts(); };
    if (window.ResizeObserver) new ResizeObserver(function () { if ($('#tab-trend') && !$('#tab-trend').hidden) drawAll(); }).observe($('#tab-trend'));
  }

  function renderAll() { if (shown !== S.state().current) { shown = S.state().current; editing = null; delArmed = false; } renderBar(); renderTiles(); renderOverview(); renderForm(); buildCharts(); renderRegistry(); $('#tr-empty').hidden = !!(S.cur() && S.cur().entries.length); }
  BT.trend = { eegFlags: eegFlags, adrDrop: adrDrop, adrFlag: adrFlag, EEGTH: EEGTH, setKind: function (k) { if (FORMS[k]) { kind = k; editing = null; if (S.cur()) renderForm(); } }, alerts: alerts, fresh: FRESH, ago: ago, overview: renderOverview, render: renderAll, redraw: drawAll, gcsTotal: gcsTotal, gcsP: gcsP, cpp: cpp, pi: pi, lrPoints: lrPoints, panels: PANELS };
  BT.initTrend = function () {
    bind(); renderAll();
  };
})();
