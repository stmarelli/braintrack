/* BrainTrack: archivio dati locale.
   Tutto resta nel browser (localStorage di questo dispositivo): nulla viene inviato a un server.
   Nessun campo di testo libero: solo codice anonimo e valori numerici, per non far entrare identificativi per errore. */
(function () {
  window.BT = window.BT || {};
  var KEY = 'braintrack.v1';
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$/;

  /* Intervalli di plausibilità: servono solo a intercettare errori di battitura, non sono cut-off clinici. */
  var LIMITS = {
    glu: [10, 1000, 'mg/dL'], hb: [2, 25, 'g/dL'], spo2: [50, 100, '%'], pao2: [20, 700, 'mmHg'],
    na: [100, 190, 'mEq/L'], temp: [28, 43, '°C'], rass: [-5, 4, ''], cpot: [0, 8, ''],
    map: [20, 200, 'mmHg'], icp: [-10, 120, 'mmHg'], paco2: [10, 120, 'mmHg'], etco2: [5, 100, 'mmHg'],
    e: [1, 4, ''], v: [1, 5, ''], m: [1, 6, ''], npiL: [0, 5, ''], npiR: [0, 5, ''],
    bis: [0, 100, ''], sr: [0, 100, '%'], sqi: [0, 100, '%'], sef: [0, 30, 'Hz'], emg: [0, 100, 'dB'], bsd: [0, 50, ''], adr: [0, 100, ''], rav: [0, 100, '%'], rit: [0, 100, '%'], asy: [-100, 100, '%'], cont: [0, 100, '%'], cox: [-1, 1, ''], coxp: [0, 100, '%'], dur: [1, 20000, 'min'],
    onsdR: [2, 12, 'mm'], onsdL: [2, 12, 'mm'], dv: [0.1, 30, 'mL'], p0: [0, 100, 'mmHg'], pp: [0, 200, 'mmHg'], pvi: [1, 200, 'mL'], tilb: [0, 4, ''], tilm: [0, 1048575, ''], tilr: [1, 3, ''], p2p1: [0, 5, ''], ttp: [0, 2, 's'], amp: [0, 100, 'mmHg'], fus: [0, 100, '%'],
    prx: [-1, 1, ''], prxp: [0, 100, '%'], lax: [-1, 1, ''], laxp: [0, 100, '%'], cpp: [0, 200, 'mmHg'], cppopt: [20, 150, 'mmHg'], cppco2: [20, 150, 'mmHg'], ini: [0, 1439, 'min'], dose: [0, 100000, 'mmHg·h'], pcti: [0, 100, '%'], thr: [10, 40, 'mmHg'],
    vs: [10, 400, 'cm/s'], vd: [0, 300, 'cm/s'], vm: [10, 300, 'cm/s']
  };
  var KINDS = {
    ghost: ['glu', 'hb', 'spo2', 'pao2', 'na', 'temp', 'rass', 'cpot', 'map', 'icp', 'paco2', 'etco2'],
    gcs: ['e', 'v', 'm', 'npiL', 'npiR'],
    bis: ['bis', 'sr', 'sqi', 'sef', 'emg', 'bsd', 'adr', 'rav', 'rit', 'asy', 'cont', 'ini', 'dur'],
    tcd: ['vs', 'vd', 'vm', 'map'],
    onsd: ['onsdR', 'onsdL'],
    pvi: ['dv', 'p0', 'pp', 'pvi'],
    til: ['tilb', 'tilm', 'tilr'],
    wave: ['p2p1', 'ttp', 'amp', 'icp', 'dur', 'fus'],
    co2rx: ['cox', 'coxp', 'icp', 'etco2', 'dur', 'ini'],
    hd: ['ini', 'prx', 'prxp', 'lax', 'laxp', 'cpp', 'cppopt', 'cppco2', 'dose', 'pcti', 'thr', 'icp', 'temp', 'dur']
  };
  var NAMES = { glu: 'Glicemia', hb: 'Emoglobina', spo2: 'SpO2', pao2: 'PaO2', na: 'Sodio', temp: 'Temperatura', rass: 'RASS',
    cpot: 'CPOT', map: 'MAP', icp: 'ICP', paco2: 'PaCO2', etco2: 'EtCO2', e: 'GCS E', v: 'GCS V', m: 'GCS M', npiL: 'NPi sinistra',
    npiR: 'NPi destra', bis: 'BIS', sr: 'Rapporto di soppressione', sqi: 'SQI', sef: 'SEF95', emg: 'EMG', bsd: 'Variabilità del BIS (DS)', adr: 'Rapporto alfa/delta', rav: 'Variabilità dell\'alfa relativa', rit: 'Ritmicità (% epoche)', asy: 'Asimmetria (% potenza, sinistra − destra)', cont: 'Continuità (% epoche)', cox: 'CO2Rx mediano', coxp: '% tempo CO2Rx ≥ 0,25', dur: 'Durata (min)', ini: 'Inizio (minuto del giorno)', onsdR: 'ONSD destro', onsdL: 'ONSD sinistro', dv: 'Volume del bolo', p0: 'ICP basale (P0)', pp: 'ICP di picco (Pp)', pvi: 'PV index', tilb: 'TIL Basic', tilm: 'Terapie registrate (codice)', tilr: 'TIL da ricontrollare (codice)', p2p1: 'P2/P1', ttp: 'Tempo a P1', amp: 'Ampiezza del polso', fus: '% blocchi con P1 e P2 fusi', prx: 'PRx mediano', prxp: '% tempo PRx > 0,25', lax: 'LAx mediano', laxp: '% tempo LAx > 0,25', cpp: 'CPP medio', cppopt: 'CPPopt', cppco2: 'CPP al massimo CO2Rx', dose: 'Dose di ICP', pcti: '% tempo ICP sopra soglia', thr: 'Soglia di ICP', vs: 'Vs', vd: 'Vd', vm: 'Vm' };

  var state = { version: 1, current: null, cases: {} };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && s.cases) state = s; }
    } catch (e) { /* archivio non disponibile: l'app parte vuota */ }
    if (!state.current || !state.cases[state.current]) state.current = Object.keys(state.cases)[0] || null;
    var old = Object.keys(state.cases).filter(function (k) { return !state.cases[k].uid; });
    if (old.length) { old.forEach(function (k) { state.cases[k].uid = legacyUid(state.cases[k]); }); save(); }
  }

  /* ---- identificativo nascosto di ogni scheda: distingue due pazienti che per caso hanno lo stesso codice (è un numero casuale, non dice nulla del paziente) ---- */
  var UID_RE = /^[a-f0-9]{16}$/;
  function hex8(n) { return ('0000000' + (n >>> 0).toString(16)).slice(-8); }
  function newUid() {
    var a = [0, 0];
    if (window.crypto && crypto.getRandomValues) { var u = new Uint32Array(2); crypto.getRandomValues(u); a = [u[0], u[1]]; }
    else a = [Math.random() * 4294967296, Math.random() * 4294967296];
    return hex8(a[0]) + hex8(a[1]);
  }
  /* schede nate prima di questa versione: l'identificativo si ricava dalla misura più antica, così le copie della stessa scheda su due dispositivi coincidono */
  function legacyUid(c) {
    var ids = (c.entries || []).map(function (e) { return e.id; }).concat(Object.keys(c.del || {})).sort();
    var seed = ids[0] || (c.adm && c.adm.ts ? c.id + '@' + c.adm.ts : '');
    if (!seed) return newUid();
    function fnv(t, h) { for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h; }
    return hex8(fnv(seed, 2166136261)) + hex8(fnv(seed + '#', 84696351));
  }
  /* due versioni sono la stessa scheda se hanno lo stesso identificativo o almeno una misura in comune */
  function sameRecord(a, b) {
    if (a.sample || b.sample) return !!(a.sample && b.sample);
    if (a.uid && a.uid === b.uid) return true;
    var ids = {}; (a.entries || []).forEach(function (e) { ids[e.id] = 1; }); Object.keys(a.del || {}).forEach(function (k) { ids[k] = 1; });
    return (b.entries || []).some(function (e) { return ids[e.id]; }) || Object.keys(b.del || {}).some(function (k) { return ids[k]; });
  }
  function findUid(uid) { return uid ? Object.keys(state.cases).filter(function (k) { return state.cases[k].uid === uid; })[0] || null : null; }
  function freeCode(base) { base = String(base).slice(0, 20); var i = 2; while (state.cases[base + '-' + i]) i++; return base + '-' + i; }
  function lastMod(c) { return (c.entries || []).reduce(function (m, e) { return Math.max(m, e.m || 0); }, Math.max((c.adm && c.adm.ts) || 0, (c.stay && c.stay.ts) || 0, c.idts || 0)); }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  /* Nessuna data di calendario: il tempo è «giornata di ricovero + ora», salvato come data fittizia a partire dal 1/1/2000 (UTC). */
  var BASE = Date.UTC(2000, 0, 1);
  function parseT(t) { return Date.parse(String(t) + 'Z'); }
  function mk(d, hm) { var p = String(hm || '00:00').split(':'); return new Date(BASE + (d - 1) * 864e5 + (+p[0]) * 36e5 + (+p[1] || 0) * 6e4).toISOString().slice(0, 16); }
  function dayOf(t) { return Math.floor((parseT(t) - BASE) / 864e5) + 1; }
  function hmOf(t) { return String(t).slice(11, 16); }
  function uid() { return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function cur() { return state.cases[state.current] || null; }
  function list() { return Object.keys(state.cases).sort(); }

  /* ---- posto letto e archivio: solo numeri e scelte da elenco; quando il caso va in archivio il numero del letto si cancella ---- */
  var BEDS = [4, 5, 6, 7, 8, 9], WHY = ['fine', 'trasf', 'dec', 'altro'];   // numeri dei posti letto del reparto
  function cleanStay(s) {
    if (!s || typeof s !== 'object') return undefined;
    var o = { bed: 0, out: !!s.out, ts: (typeof s.ts === 'number' && isFinite(s.ts)) ? s.ts : 0 };
    if (!o.out && BEDS.indexOf(s.bed) >= 0) o.bed = s.bed;
    if (o.out && WHY.indexOf(s.why) >= 0) o.why = s.why;
    return o;
  }
  /* chi occupa un letto: se due dispositivi lo hanno dato a due casi diversi, vale l'assegnazione più recente */
  function occupant(bed) {
    var best = null; if (BEDS.indexOf(bed) < 0) return null;
    list().forEach(function (id) { var s = state.cases[id].stay; if (s && !s.out && s.bed === bed && (!best || s.ts > state.cases[best].stay.ts)) best = id; });
    return best;
  }
  function setBed(id, bed) {
    var c = state.cases[id]; if (!c || BEDS.indexOf(bed) < 0) return false;
    var o = occupant(bed); if (o && o !== id) return false;
    c.stay = { bed: bed, out: false, ts: Date.now() }; changed(id); return true;
  }
  function discharge(id, why) {
    var c = state.cases[id]; if (!c) return false;
    c.stay = { bed: 0, out: true, why: WHY.indexOf(why) >= 0 ? why : 'fine', ts: Date.now() }; changed(id); return true;
  }
  /* stato di lavoro di una scheda (file caricati, risultati calcolati): resta legato al caso con cui è nato, solo in memoria,
     così passando da un letto all'altro non si vedono né si salvano i tracciati di un altro paziente */
  var drops = [], moves = [];
  function perCase(st) {
    var blank = JSON.stringify(st), bag = {}, owner = '';
    function fill(x) { Object.keys(st).forEach(function (k) { delete st[k]; }); Object.keys(x).forEach(function (k) { st[k] = x[k]; }); }
    drops.push(function (id) { if (id === null) bag = {}; else delete bag[id]; if (id === null || id === owner) { fill(JSON.parse(blank)); owner = null; } });
    moves.push(function (from, to) { if (bag[from]) { bag[to] = bag[from]; delete bag[from]; } if (owner === from) owner = to; });   // cambio di codice: i file seguono la scheda
    return function () {   // da chiamare prima di leggere o scrivere lo stato; vero se è cambiato paziente
      var id = state.current || '';
      if (id === owner) return false;
      if (owner === '') { owner = id; return false; }   // file caricati prima di creare un caso: restano al primo
      if (owner) { var keep = {}; Object.keys(st).forEach(function (k) { keep[k] = st[k]; }); bag[owner] = keep; }
      fill(bag[id] || JSON.parse(blank)); owner = id; return true;
    };
  }

  function createCase(id, pathology) {
    id = String(id || '').trim();
    if (!ID_RE.test(id)) return { ok: false, err: 'Il codice deve avere 2–24 caratteri (lettere, numeri, trattino) e non può contenere nomi o date di nascita.' };
    if (state.cases[id]) return { ok: false, err: 'Esiste già un caso con questo codice.' };
    state.cases[id] = { id: id, uid: newUid(), pathology: pathology || 'ALT', created: '', entries: [], del: {} };
    state.current = id; changed(id);
    return { ok: true };
  }
  /* toglie una scheda da questo dispositivo senza chiedere agli altri di cancellarla */
  function removeLocal(id) { delete state.cases[id]; delete meta().dirty[id]; if (state.current === id || !state.cases[state.current]) state.current = Object.keys(state.cases)[0] || null; drops.forEach(function (f) { f(id); }); return save(); }
  /* richiesta di cancellazione da propagare agli altri dispositivi tramite l'archivio online */
  function markGone(uid, id) { if (uid) meta().gone.push({ uid: uid, id: id, ts: Date.now() }); }
  function deleteCase(id) { var c = state.cases[id]; if (c && !c.sample) markGone(c.uid, id); removeLocal(id); changed(null); }
  function renameCase(from, to) {
    var c = state.cases[from]; if (!c || !ID_RE.test(to) || state.cases[to]) return false;
    delete state.cases[from]; delete meta().dirty[from]; c.id = to; c.idts = Date.now(); state.cases[to] = c; if (state.current === from) state.current = to;
    moves.forEach(function (f) { f(from, to); }); changed(to); return true;
  }
  function setCurrent(id) { if (state.cases[id]) { state.current = id; save(); } }

  /* Convalida una misura: restituisce {ok, err, v} con i valori numerici puliti. */
  function validate(kind, t, raw, ex) {
    if (!t || isNaN(parseT(t))) return { ok: false, err: 'Indica data e ora della misura.' };
    var v = {}, any = false, keys = KINDS[kind];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], x = raw[k];
      if (x === '' || x === null || x === undefined) continue;
      x = Number(x);
      if (!isFinite(x)) return { ok: false, err: NAMES[k] + ': valore non numerico.' };
      var L = LIMITS[k];
      if (x < L[0] || x > L[1]) return { ok: false, err: NAMES[k] + ' fuori dall\'intervallo plausibile (' + L[0] + ' a ' + L[1] + '): controlla il valore.' };
      v[k] = x; any = true;
    }
    if (kind === 'gcs') {
      v.tube = !!raw.tube; v.pupL = raw.pupL || 'u'; v.pupR = raw.pupR || 'u';
      if (raw.tube && v.v === undefined) { v.v = 1; }
      any = any || v.pupL !== 'u' || v.pupR !== 'u';
    }
    if (kind === 'tcd') {
      var s = ex.side, ves = ex.vessel;
      if (!s || !ves) return { ok: false, err: 'Scegli lato e vaso.' };
      if (v.vs !== undefined && v.vd !== undefined && v.vd > v.vs) return { ok: false, err: 'Vd non può superare Vs.' };
      if (v.vm === undefined && v.vs !== undefined && v.vd !== undefined) v.vm = Math.round((v.vs + 2 * v.vd) / 3);
      v.side = s; v.vessel = ves;
      any = any && (v.vm !== undefined);
      if (!any) return { ok: false, err: 'Servono Vm oppure Vs e Vd.' };
    }
    if (!any) return { ok: false, err: 'Inserisci almeno un valore.' };
    return { ok: true, v: v };
  }

  /* ---- modifiche: ogni misura ha id stabile e istante di modifica (m); le cancellazioni lasciano una traccia (del),
         così i dati di più dispositivi si possono unire senza duplicati e senza far riapparire misure eliminate ---- */
  var listeners = [];
  function onChange(fn) { listeners.push(fn); }
  function meta() { if (!state.meta) state.meta = { lastExport: null, changes: 0, dirty: {} }; if (!state.meta.dirty) state.meta.dirty = {}; if (!state.meta.gone) state.meta.gone = []; if (!state.meta.conflicts) state.meta.conflicts = {}; return state.meta; }
  function changed(id, quiet) {
    if (quiet) return save();
    var m = meta(); m.changes++; if (id) m.dirty[id] = true;
    var ok = save(); listeners.forEach(function (f) { try { f(id); } catch (e) { /* un ascoltatore non deve bloccare il salvataggio */ } });
    return ok;
  }
  function stampO(e) { var o = meta().operator; if (o) e.o = o; return e; }
  function sortE(c) { c.entries.sort(function (a, b) { return parseT(a.t) - parseT(b.t); }); }
  function addEntry(kind, t, v) {
    var c = cur(); if (!c) return false;
    c.entries.push(stampO({ id: uid(), t: t, k: kind, v: v, m: Date.now() })); sortE(c); return changed(c.id);
  }
  function updateEntry(id, kind, t, v) {
    var c = cur(); if (!c) return false;
    for (var i = 0; i < c.entries.length; i++) if (c.entries[i].id === id) c.entries[i] = stampO({ id: id, t: t, k: kind, v: v, m: Date.now() });
    sortE(c); return changed(c.id);
  }
  /* toglie e aggiunge più misure in un colpo solo (sintesi per giornata) */
  function replaceEntries(drop, add) {
    var c = cur(); if (!c) return false; var now = Date.now();
    c.del = c.del || {}; drop.forEach(function (id) { c.del[id] = now; });
    c.entries = c.entries.filter(function (e) { return drop.indexOf(e.id) < 0; });
    add.forEach(function (a) { c.entries.push(stampO({ id: uid(), t: a.t, k: a.k, v: a.v, m: now })); });
    sortE(c); return changed(c.id);
  }
  function deleteEntry(id) {
    var c = cur(); if (!c) return false;
    c.entries = c.entries.filter(function (e) { return e.id !== id; });
    c.del = c.del || {}; c.del[id] = Date.now(); return changed(c.id);
  }

  /* quadro d'ingresso: solo numeri, vero/falso e scelte da elenco */
  var ADM_NUM = ['age', 'e', 'v', 'm', 'cist', 'marshall', 'hh', 'wfns', 'mfisher', 'ichVol', 'nihss', 'aspects', 'sbpmin', 'spo2min'];
  var ADM_BOOL = ['tube', 'shift', 'epi', 'ivh', 'ichIvh', 'ichInfra', 'anticoag', 'hypot', 'hypox'];
  function cleanAdm(a) {
    if (!a || typeof a !== 'object') return undefined;
    var o = {};
    ADM_NUM.forEach(function (k) { if (typeof a[k] === 'number' && isFinite(a[k])) o[k] = a[k]; });
    ADM_BOOL.forEach(function (k) { if (typeof a[k] === 'boolean') o[k] = a[k]; });
    if (/^[rnu]$/.test(a.pupL)) o.pupL = a.pupL; if (/^[rnu]$/.test(a.pupR)) o.pupR = a.pupR; if (/^[MF]$/.test(a.sex)) o.sex = a.sex;
    o.ts = (typeof a.ts === 'number' && isFinite(a.ts)) ? a.ts : 0;   // istante dell'ultima modifica (non confondere con m = GCS motorio)
    return o;
  }
  function setAdm(path, a) {
    var c = cur(); if (!c) return false;
    if (/^(TBI|SAH|ICH|ISC|ALT)$/.test(path)) c.pathology = path;
    c.adm = cleanAdm(a); c.adm.ts = Date.now(); return changed(c.id);
  }

  /* ---- unione di due versioni dello stesso caso: vince la modifica più recente di ciascuna misura ---- */
  function mergeCase(a, b) {
    var del = {}, ents = {};
    [a.del || {}, b.del || {}].forEach(function (d) { Object.keys(d).forEach(function (k) { del[k] = Math.max(del[k] || 0, d[k]); }); });
    [a.entries, b.entries].forEach(function (list) { list.forEach(function (e) { var p = ents[e.id]; if (!p || (e.m || 0) > (p.m || 0)) ents[e.id] = e; }); });
    var entries = Object.keys(ents).map(function (k) { return ents[k]; }).filter(function (e) { return !(del[e.id] && del[e.id] >= (e.m || 0)); });
    var newer = ((a.adm && a.adm.ts) || 0) >= ((b.adm && b.adm.ts) || 0) ? a : b;
    var o = { id: a.id, pathology: newer.pathology || a.pathology || b.pathology, created: '', entries: entries, del: del, sample: !!(a.sample && b.sample) };
    var uid = a.uid && b.uid ? (a.uid < b.uid ? a.uid : b.uid) : a.uid || b.uid; if (uid) o.uid = uid;
    var idts = Math.max(a.idts || 0, b.idts || 0); if (idts) o.idts = idts;
    if (newer.adm) o.adm = newer.adm;
    var stay = ((a.stay && a.stay.ts) || 0) >= ((b.stay && b.stay.ts) || 0) ? (a.stay || b.stay) : b.stay;
    if (stay) o.stay = stay;
    sortE(o); return o;
  }
  function sig(c) {   // impronta del contenuto: serve a capire se due versioni sono uguali
    return c.entries.map(function (e) { return e.id + ':' + (e.m || 0); }).sort().join('|') + '@' + ((c.adm && c.adm.ts) || 0) + '~' + ((c.stay && c.stay.ts) || 0) + '#' + Object.keys(c.del || {}).sort().map(function (k) { return k + ':' + c.del[k]; }).join('|');
  }

  /* ---- pulizia di un caso proveniente da file o da archivio online: solo numeri e valori ammessi, mai testo libero ---- */
  var ENT_ID = /^[A-Za-z0-9_-]{4,40}$/;
  function cleanCase(c) {
    if (!c || !ID_RE.test(String(c.id || '')) || !Array.isArray(c.entries)) return null;
    var clean = [], del = {};
    for (var i = 0; i < c.entries.length; i++) {
      var e = c.entries[i];
      if (!e || !KINDS[e.k] || isNaN(parseT(e.t)) || !e.v || typeof e.v !== 'object') continue;
      var vv = {};
      Object.keys(e.v).forEach(function (k) {
        var x = e.v[k];
        if (typeof x === 'number' && isFinite(x)) vv[k] = x;
        else if (k === 'tube') vv[k] = !!x;
        else if ((k === 'pupL' || k === 'pupR') && /^[rnu]$/.test(x)) vv[k] = x;
        else if (k === 'side' && /^(dx|sx)$/.test(x)) vv[k] = x;
        else if (k === 'vessel' && /^(ACM|ACA|ACP|BA|ACI)$/.test(x)) vv[k] = x;
      });
      var ce = { id: ENT_ID.test(String(e.id || '')) ? e.id : uid(), t: String(e.t).slice(0, 16), k: e.k, v: vv, m: (typeof e.m === 'number' && isFinite(e.m)) ? e.m : Date.now() };
      if (/^[A-Za-z0-9]{1,4}$/.test(String(e.o || ''))) ce.o = e.o;
      clean.push(ce);
    }
    if (c.del && typeof c.del === 'object') Object.keys(c.del).forEach(function (k) { if (ENT_ID.test(k) && typeof c.del[k] === 'number') del[k] = c.del[k]; });
    // se il file contiene date vere (non la scala fittizia del 2000) le trasforma in giornate: la prima misura diventa la giornata 1
    var real = clean.some(function (e) { return e.t.slice(0, 4) !== '2000'; });
    if (real && clean.length) {
      var t0r = Math.min.apply(null, clean.map(function (e) { return parseT(e.t); })), shift = Math.floor((t0r - BASE) / 864e5) * 864e5;
      clean.forEach(function (e) { e.t = new Date(parseT(e.t) - shift).toISOString().slice(0, 16); });
    }
    var o = { id: c.id, pathology: /^(TBI|SAH|ICH|ISC|ALT)$/.test(c.pathology) ? c.pathology : 'ALT', created: '', entries: clean, del: del, sample: !!c.sample };
    var adm = cleanAdm(c.adm); if (adm) o.adm = adm;
    var stay = cleanStay(c.stay); if (stay) o.stay = stay;
    if (UID_RE.test(String(c.uid || ''))) o.uid = c.uid;
    if (typeof c.idts === 'number' && isFinite(c.idts)) o.idts = c.idts;
    sortE(o); return o;
  }
  /* mette un caso nell'archivio locale (usato dall'unione e dalla sincronizzazione) */
  function putCase(c, dirty) {
    if (!c.uid) c.uid = legacyUid(c);
    state.cases[c.id] = c; if (!state.current) state.current = c.id;
    if (dirty) meta().dirty[c.id] = true; return save();
  }

  /* ---- export / import ---- */
  function exportJSON(id) {
    var c = state.cases[id || state.current]; if (!c) return '';
    return JSON.stringify({ braintrack: 1, case: c }, null, 1);
  }
  function exportAll() {
    return JSON.stringify({ braintrack: 1, cases: list().map(function (k) { return state.cases[k]; }) }, null, 1);
  }
  function undoImport() { var m = meta(); if (!m.undo) return false; var u = JSON.parse(m.undo); state.cases = u.cases; state.current = u.current; m.gone = u.gone || []; m.undo = null; m.dirty = {}; Object.keys(state.cases).forEach(function (k) { m.dirty[k] = true; }); return save(); }
  function setOperator(o) { meta().operator = /^[A-Za-z0-9]{1,4}$/.test(o || '') ? o.toUpperCase() : ''; save(); }
  function markExported() { var m = meta(); m.lastExport = new Date().toISOString(); m.changes = 0; save(); }
  function exportCSV(id) {
    var c = state.cases[id || state.current]; if (!c) return '';
    var rows = ['caso;data_ora;tipo;vaso;lato;parametro;valore'];
    c.entries.forEach(function (e) {
      Object.keys(e.v).forEach(function (k) {
        if (['side', 'vessel'].indexOf(k) >= 0) return;
        var val = e.v[k] === true ? 1 : e.v[k] === false ? 0 : e.v[k];
        rows.push([c.id, e.t, e.k, e.v.vessel || '', e.v.side || '', k, String(val).replace('.', ',')].join(';'));
      });
    });
    return rows.join('\n');
  }
  /* mode: 'merge' (default, unisce con il caso già presente) oppure 'replace' */
  function importJSON(text, mode) {
    var d;
    try { d = JSON.parse(text); } catch (e) { return { ok: false, err: 'File non valido (JSON non leggibile).' }; }
    var raw = d && d.braintrack === 1 ? (d.cases || (d.case ? [d.case] : null)) : null;
    if (!raw) return { ok: false, err: 'Il file non sembra un caso BrainTrack.' };
    var ids = [], n = 0, renamed = [];
    meta().undo = JSON.stringify({ cases: state.cases, current: state.current, gone: meta().gone });   // per «Annulla ultimo import»
    raw.forEach(function (rc) {
      var c = cleanCase(rc); if (!c) return;
      var known = findUid(c.uid); if (known) c.id = known;                 // stessa scheda, nel frattempo rinominata
      var old = state.cases[c.id];
      if (old && !sameRecord(old, c)) {                                     // stesso codice, scheda diversa: non si fondono mai
        if (mode === 'replace') { if (!old.sample) markGone(old.uid, c.id); removeLocal(c.id); }
        else { var nid = freeCode(c.id); renamed.push(c.id + ' → ' + nid); c.id = nid; c.idts = Date.now(); }
        old = null;
      }
      var out = (old && mode !== 'replace') ? mergeCase(old, c) : c;
      if (old) out.uid = old.uid;
      putCase(out, true); ids.push(out.id); n += out.entries.length;
    });
    if (!ids.length) return { ok: false, err: 'Nel file non ci sono casi validi.' };
    state.current = ids[0]; changed(ids[0]);
    return { ok: true, id: ids[0], ids: ids, n: n, renamed: renamed };
  }

  /* ---- caso di esempio (simulato, dichiarato come tale) ---- */
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function fmt(ms) { return new Date(ms).toISOString().slice(0, 16); }
  function makeSample() {
    var id = 'ESEMPIO-SAH', r = rng(5), t0 = BASE + 8 * 36e5, H = 3600000, es = [];
    function add(k, h, v) { es.push({ id: uid(), t: fmt(t0 + h * H), k: k, v: v, m: Date.now() }); }
    function rd(x, d) { var m = Math.pow(10, d || 0); return Math.round(x * m) / m; }
    for (var d = 0; d < 7; d++) {
      for (var s = 0; s < 3; s++) {                         // GHOST-CAP ogni circa 8 ore
        var h = d * 24 + s * 8 + (r() * 1.2), day = d + s / 3;
        var glu = 128 + 26 * Math.sin(day * 1.6) + (d === 1 ? 52 : 0) + r() * 16;
        var hb = 10.6 - 0.35 * day + r() * 0.35;
        var na = 140 + (d >= 2 && d <= 4 ? 8 + 2 * (d - 2) : 0) + r() * 2.2;
        var temp = 37.1 + (d === 2 || d === 3 ? 1.0 : 0.1) + r() * 0.5;
        var map = 84 + 6 * Math.sin(day * 2.1) + r() * 5;
        var icp = 10 + (d >= 4 && d <= 5 ? 5 : 0) + r() * 3;
        add('ghost', h, { glu: rd(glu), hb: rd(hb, 1), spo2: rd(96 + r() * 2), pao2: rd(100 + r() * 40), na: rd(na), temp: rd(temp, 1),
          rass: -3 + Math.round(r() * 2) - (d > 3 ? 1 : 0), map: rd(map), icp: rd(icp), paco2: rd(37 + r() * 5), etco2: rd(33 + r() * 3) });
      }
      for (var g = 0; g < 3; g++) {                         // GCS e pupille
        var hg = d * 24 + 7 + g * 8, tot = Math.min(14, 6 + Math.floor(d * 1.2) + (g === 0 ? 0 : 0));
        var e = Math.min(4, 2 + Math.floor(d / 3)), m = Math.min(6, 4 + Math.floor(d / 2)), vv = Math.max(1, Math.min(5, tot - e - m));
        add('gcs', hg, { e: e, v: d < 4 ? 1 : vv, m: m, tube: d < 4, pupL: 'r', pupR: d === 1 && g === 2 ? 'n' : 'r', npiL: rd(4.2 - (d === 1 ? 0.2 : 0) + r() * 0.3, 1), npiR: rd((d === 1 && g === 2 ? 2.4 : 4.3) + r() * 0.3, 1) });
      }
      for (var b = 0; b < 5; b++) {                         // BIS ogni 4-5 ore
        var hb2 = d * 24 + 2 + b * 4.6;
        add('bis', hb2, { bis: rd(44 + 10 * Math.sin(d + b) + (d > 3 ? 12 : 0) + r() * 6), sr: rd(Math.max(0, 6 - d + r() * 3)), sqi: rd(88 + r() * 10) });
      }
      var base = 58 + (d >= 4 ? (d - 3) * 34 : 0) + (d >= 7 ? 0 : 0), ht = d * 24 + 11;   // Doppler giornaliero: vasospasmo dal giorno 5
      ['dx', 'sx'].forEach(function (side, si) {
        var vm = base + (si ? -6 : 8) + r() * 6, vd = vm * 0.62, vs = vm * 1.55;
        add('tcd', ht, { side: side, vessel: 'ACM', vs: rd(vs), vd: rd(vd), vm: rd(vm) });
        var ic = 36 + r() * 6;
        add('tcd', ht + 0.2, { side: side, vessel: 'ACI', vs: rd(ic * 1.4), vd: rd(ic * 0.8), vm: rd(ic) });
      });
      add('tcd', ht + 0.4, { side: 'dx', vessel: 'BA', vs: rd(60 + d * 4 + r() * 6), vd: rd(32 + d * 2 + r() * 4), vm: rd(44 + d * 3 + r() * 5) });
    }
    es.sort(function (a, b) { return parseT(a.t) - parseT(b.t); });
    state.cases[id] = { id: id, uid: newUid(), pathology: 'SAH', created: '', entries: es, del: {}, sample: true };
    state.current = id; changed(id);
    return id;
  }

  load();
  BT.store = { KEY: KEY, LIMITS: LIMITS, KINDS: KINDS, NAMES: NAMES, ID_RE: ID_RE, parseT: parseT, cur: cur, list: list, state: function () { return state; }, meta: meta,
    createCase: createCase, deleteCase: deleteCase, setCurrent: setCurrent, validate: validate, addEntry: addEntry, updateEntry: updateEntry,
    deleteEntry: deleteEntry, replaceEntries: replaceEntries, exportJSON: exportJSON, exportAll: exportAll, exportCSV: exportCSV, importJSON: importJSON, markExported: markExported,
    setAdm: setAdm, undoImport: undoImport, setOperator: setOperator, mk: mk, dayOf: dayOf, hmOf: hmOf, BASE: BASE, mergeCase: mergeCase, cleanCase: cleanCase, putCase: putCase, sig: sig, onChange: onChange, makeSample: makeSample,
    sameRecord: sameRecord, findUid: findUid, freeCode: freeCode, lastMod: lastMod, removeLocal: removeLocal, markGone: markGone, renameCase: renameCase, legacyUid: legacyUid, touch: changed,
    BEDS: BEDS, occupant: occupant, setBed: setBed, discharge: discharge, perCase: perCase,
    reset: function () { state = { version: 1, current: null, cases: {} }; drops.forEach(function (f) { f(null); }); save(); } };
})();
