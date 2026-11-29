/* BrainTrack: percorso guidato dalla mappa. Crea il caso in un passo, poi accompagna a quadro d'ingresso, misure e panoramica. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  var PATHS = [['TBI', 'Trauma cranico'], ['SAH', 'Emorragia subaracnoidea'], ['ICH', 'Emorragia intracerebrale'], ['ISC', 'Ictus ischemico'], ['ALT', 'Altro']];
  var PN = {}; PATHS.forEach(function (p) { PN[p[0]] = p[1]; });
  var newOpen = false, pick = 'TBI', startMsg = '';

  /* primo codice libero della serie BT-001, BT-002… */
  function nextId() {
    var max = 0; S.list().forEach(function (id) { var m = /^BT-(\d+)$/.exec(id); if (m) max = Math.max(max, +m[1]); });
    return 'BT-' + String(max + 1).padStart(3, '0');
  }
  function status() {
    var c = S.cur(), last = null;
    if (c && c.entries.length) last = c.entries[c.entries.length - 1].t;
    return { c: c, adm: !!(c && c.adm && Object.keys(c.adm).length > 1), n: c ? c.entries.length : 0, last: last };
  }
  function lastTxt(t) { return t ? 'G' + S.dayOf(t) + ' ' + S.hmOf(t) : ''; }

  /* ---------- indicatore a passi, in cima alle schede ---------- */
  function stepperHtml(cur) {
    var st = status(), steps = [['mappa', 'Caso', !!st.c], ['ammissione', 'Ammissione', st.adm], ['trend', 'Misure', st.n > 0], ['cruscotto', 'Panoramica', st.n > 0]];
    return '<ol class="stepper" aria-label="Percorso: caso, ammissione, misure, panoramica">' + steps.map(function (s, i) {
      var cls = s[0] === cur ? 'cur' : s[2] ? 'done' : 'todo', dis = !st.c && i > 0;
      return '<li class="' + cls + '"><button type="button" ' + (dis ? 'disabled ' : '') + 'data-tab="' + s[0] + '"' + (s[0] === 'mappa' ? ' data-start="1"' : '') + '><span class="sn">' + (s[2] && s[0] !== cur ? '✓' : (i + 1)) + '</span>' + s[1] + '</button></li>';
    }).join('') + '</ol>';
  }

  /* ---------- riquadro «Inizia da qui» nella mappa ---------- */
  function startHtml() {
    var st = status(), c = st.c;
    if (!c || newOpen) {
      return '<p class="eyebrow">' + (c ? 'Nuovo caso' : 'Passo 1 di 4') + '</p><h2>' + (c ? 'Crea un nuovo caso' : 'Inizia da qui: crea il caso') + '</h2>' +
        '<p class="lead" style="margin-top:6px">Servono solo un codice anonimo e la patologia. Poi ti accompagno: quadro d\'ingresso, prime misure, panoramica.</p>' +
        '<div class="start-row"><label class="f-lab"><span class="f-name">Codice anonimo del caso</span><input type="text" id="st-id" value="' + nextId() + '" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' +
        '<span class="small">Fittizio: niente nomi, iniziali, date, numeri di cartella o di letto. Puoi tenere quello proposto.</span></div>' +
        '<p class="f-name" style="margin:14px 0 8px;font-size:12.5px;color:var(--ink-2)">Patologia</p><div class="path-pick" id="st-path" role="group" aria-label="Patologia">' +
        PATHS.map(function (p) { return '<button type="button" data-p="' + p[0] + '" aria-pressed="' + (pick === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<div class="f-act" style="margin-top:16px"><button class="btn primary big" id="st-create">Crea caso e inizia →</button>' +
        (c ? '<button class="btn" id="st-cancel">Annulla</button>' : '<button class="btn" id="st-sample">Provare con un caso simulato</button><label class="btn file">Importa un backup<input type="file" id="st-imp" accept=".json,application/json,text/plain" multiple hidden></label>') +
        '<span class="f-msg bad" id="st-msg" role="status">' + esc(startMsg) + '</span></div>';
    }
    var opts = S.list().map(function (id) { return '<option value="' + id + '"' + (id === c.id ? ' selected' : '') + '>' + id + (S.state().cases[id].sample ? ' (esempio)' : '') + '</option>'; }).join('');
    var tg = BT.adm ? BT.adm.tags(c) : [PN[c.pathology]];
    var kinds = [['ghost', 'GHOST-CAP'], ['gcs', 'GCS e pupille'], ['bis', 'BIS'], ['tcd', 'Doppler']];
    return '<div class="start-head"><div><p class="eyebrow">Caso in uso' + (c.sample ? ' · esempio simulato' : '') + '</p><h2>' + c.id + '</h2><div class="tags" style="margin-top:6px">' + tg.map(function (x) { return '<span class="tag sev">' + x + '</span>'; }).join('') + '</div></div>' +
      '<div class="f-act"><select id="st-sel" aria-label="Cambia caso">' + opts + '</select><button class="btn" id="st-new">＋ Nuovo caso</button></div></div>' +
      '<ol class="check">' +
      '<li class="done"><span class="ck">✓</span><div><b>Caso creato</b><span>' + c.id + ' · ' + PN[c.pathology] + '</span></div></li>' +
      '<li class="' + (st.adm ? 'done' : 'next') + '"><span class="ck">' + (st.adm ? '✓' : '2') + '</span><div><b>Quadro d\'ingresso</b><span>' + (st.adm ? 'Compilato' : 'Da compilare: GCS e pupille sul territorio, scale della patologia') + '</span></div><button class="btn' + (st.adm ? '' : ' primary') + '" data-tab="ammissione">' + (st.adm ? 'Modifica' : 'Compila') + '</button></li>' +
      '<li class="' + (st.n ? 'done' : st.adm ? 'next' : 'todo') + '"><span class="ck">' + (st.n ? '✓' : '3') + '</span><div><b>Misure</b><span>' + (st.n ? st.n + ' misure, ultima ' + lastTxt(st.last) : 'Nessuna: inserisci le prime quando le hai') + '</span><span class="qk">' + kinds.map(function (k) { return '<button class="chip" data-tab="trend" data-kind="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</span></div></li>' +
      '<li class="' + (st.n ? 'next' : 'todo') + '"><span class="ck">4</span><div><b>Panoramica e trend</b><span>Valori, «da guardare» con le fonti e grafici su più giorni</span></div><button class="btn' + (st.n ? ' primary' : '') + '" data-tab="cruscotto"' + (st.n ? '' : ' disabled') + '>Apri</button></li></ol>';
  }
  function chip() {
    var el = $('#case-chip'); if (!el) return;
    var c = S.cur();
    el.innerHTML = c ? '<span class="cc-l">Caso</span> <b>' + c.id + '</b>' : '＋ Nuovo caso';
    el.className = 'case-chip' + (c ? '' : ' empty');
    el.title = c ? 'Cambia caso o creane uno nuovo' : 'Crea il primo caso';
  }
  function bindStart() {
    var on = function (id, fn) { var e = $(id); if (e) e.onclick = fn; };
    var p = $('#st-path'); if (p) p.onclick = function (e) { var b = e.target.closest('[data-p]'); if (b) { pick = b.dataset.p; $$('#st-path [data-p]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.p === pick); }); } };
    on('#st-create', function () {
      var r = S.createCase($('#st-id').value, pick);
      if (!r.ok) { startMsg = r.err; var m = $('#st-msg'); if (m) m.textContent = r.err; return; }
      startMsg = ''; newOpen = false; BT.showTab('ammissione');
    });
    on('#st-cancel', function () { newOpen = false; startMsg = ''; refresh(); });
    on('#st-new', function () { newOpen = true; refresh(); var i = $('#st-id'); if (i) i.select(); });
    on('#st-sample', function () { S.makeSample(); BT.showTab('cruscotto'); });
    var sel = $('#st-sel'); if (sel) sel.onchange = function () { S.setCurrent(this.value); refresh(); if (BT.trend) BT.trend.render(); };
    var imp = $('#st-imp'); if (imp) imp.onchange = function () {
      BT.files.readFiles(this.files, 'merge', function (res) { if (res.ok) { startMsg = ''; BT.showTab('cruscotto'); } else { startMsg = res.err.join(' · ') || 'Nessun file selezionato.'; refresh(); } }); this.value = '';
    };
  }
  function refresh() {
    var sc = $('#start-card'); if (sc) { sc.innerHTML = startHtml(); bindStart(); }
    $$('.flow-host').forEach(function (h) { h.innerHTML = stepperHtml(h.dataset.cur); });
    chip();
  }
  /* il pulsante in intestazione porta al riquadro di creazione */
  document.addEventListener('click', function (e) {
    if (e.target.closest('#case-chip')) { if (!S.cur()) newOpen = true; BT.showTab('mappa'); refresh(); var sc = $('#start-card'); if (sc) sc.scrollIntoView({ block: 'start', behavior: 'smooth' }); var i = $('#st-id'); if (i && !S.cur()) i.select(); return; }
    var d = e.target.closest('[data-kind]'); if (d && d.dataset.tab === 'trend' && BT.trend) BT.trend.setKind(d.dataset.kind);
  }, true);
  S.onChange(refresh);
  BT.flow = { refresh: refresh, nextId: nextId, status: status, openNew: function () { newOpen = true; BT.showTab('mappa'); refresh(); var sc = $('#start-card'); if (sc) sc.scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
  BT.hooks = BT.hooks || {}; BT.hooks.mappa = refresh;
})();
