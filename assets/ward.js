/* BrainTrack: reparto. Sei posti letto disegnati (numeri 4–9): ogni letto occupato è un caso anonimo.
   A monitoraggio finito il caso si toglie dal letto e passa tra i pazienti archiviati, con tutti i suoi dati. */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  var WHY = { fine: 'Fine del monitoraggio', trasf: 'Trasferimento', dec: 'Decesso', altro: 'Altro motivo' };
  var view = 'beds', pick = 'TBI', note = '';

  function nf(v, d) { return v.toFixed(d).replace('.', ',').replace('-', '−'); }
  function all() { return S.list().map(function (id) { return S.state().cases[id]; }); }
  function isOut(c) { return !!(c.stay && c.stay.out); }
  /* letto del caso (0 se non ne ha uno): se due casi risultano nello stesso letto vale l'assegnazione più recente */
  function bedOf(id) { var c = S.state().cases[id], s = c && c.stay; return s && !s.out && s.bed && S.occupant(s.bed) === id ? s.bed : 0; }
  function where(id) { var c = S.state().cases[id]; if (!c) return ''; var b = bedOf(id); return b ? 'Letto ' + b : isOut(c) ? 'Archiviato' : ''; }
  function freeBeds() { return S.BEDS.filter(function (b) { return !S.occupant(b); }); }
  function pname(p) { return (BT.flow.PATHS.filter(function (x) { return x[0] === p; })[0] || [0, 'Altro'])[1]; }
  function lastT(c) { return c.entries.length ? c.entries[c.entries.length - 1].t : null; }
  function when(t) { return 'G' + S.dayOf(t) + ' ' + S.hmOf(t); }
  function lastVal(c, fn) {
    for (var i = c.entries.length - 1; i >= 0; i--) { var v = fn(c.entries[i]); if (v !== null && v !== undefined && isFinite(v)) return { v: v, e: c.entries[i] }; }
    return null;
  }

  /* ---------- disegni ---------- */
  function art(occ, sev) {
    var s = '<svg viewBox="0 0 200 126" aria-hidden="true"><rect class="w-floor" x="0" y="108" width="200" height="18"/>' +
      '<rect class="w-rail" x="112" y="55" width="80" height="4" rx="2"/><line class="w-rail-l" x1="157" y1="44" x2="157" y2="56"/>' +
      '<rect class="w-mon' + (sev ? ' ' + sev : '') + '" x="122" y="3" width="70" height="42" rx="5"/>';
    if (occ) s += '<g transform="translate(0 -4)"><path class="w-ecg" d="M128 18h7l2-2 2 2h4l2 3 3-10 3 12 2-5h8l3-3 3 3h4l2 3 3-10 3 12 2-5h7"/>' +
      '<path class="w-abp" d="M128 31c3 0 3-6 6-6s3 4 5 3 3 3 6 3c3 0 3-6 6-6s3 4 5 3 3 3 6 3c3 0 3-6 6-6s3 4 5 3 3 3 6 3h3"/>' +
      '<path class="w-icp" d="M128 43c2 0 3-6 5-6s2 4 4 3 2-3 4-2 2 4 7 5c2 0 3-6 5-6s2 4 4 3 2-3 4-2 2 4 7 5c2 0 3-6 5-6s2 4 4 3 2-3 4-2l4 5"/></g>';
    else s += '<circle class="w-led" cx="157" cy="24" r="2.5"/>';
    s += '<g class="w-pole"><path d="M18 12V112M11 13h15M10 114h16"/><rect x="22" y="15" width="10" height="17" rx="3"/><rect x="10" y="54" width="17" height="8" rx="2"/><rect x="10" y="65" width="17" height="8" rx="2"/></g>' +
      '<g transform="translate(0 14)"><g class="w-frame"><path d="M44 88v10M166 88v10"/><circle cx="44" cy="100" r="3.5"/><circle cx="166" cy="100" r="3.5"/><rect x="38" y="81" width="136" height="7" rx="3"/></g>' +
      '<path class="w-mat" d="M40 70H122L167 48q5-2 7 3t-3 8L129 81H40z"/><rect class="w-pil" x="146" y="45" width="25" height="9" rx="4.5" transform="rotate(-26 158 50)"/>';
    if (occ) s += '<circle class="w-head" cx="151" cy="43" r="9.5"/><path class="w-blk" d="M42 70q6-10 26-8 24-9 46-1l26-13q10 1 8 12l-24 14q-4 3-10 3H42z"/>';
    else s += '<rect class="w-fold" x="46" y="64" width="26" height="6" rx="2"/>';
    s += '<path class="w-side" d="M62 72v-8h48v8M78 64v8M94 64v8"/></g>';
    if (occ) s += '<path class="w-iv" d="M27 32C30 76 58 66 80 82"/><path class="w-cath" d="M153 48c-5-10-18 10-27-3"/><circle class="w-bolt" cx="153" cy="48" r="2.4"/>';
    else s += '<circle class="w-plus-b" cx="82" cy="38" r="15"/><path class="w-plus" d="M82 31v14M75 38h14"/>';
    return s + '</svg>';
  }
  function station() {
    var s = '<svg viewBox="0 0 220 46" aria-hidden="true">';
    [8, 78, 148].forEach(function (x, i) {
      s += '<rect class="w-mon" x="' + x + '" y="3" width="64" height="27" rx="4"/><path class="' + ['w-ecg', 'w-icp', 'w-abp'][i] + '" d="M' + (x + 6) + ' 18h9l3-8 4 13 3-5h8l3-8 4 13 3-5h15"/>';
    });
    return s + '<rect class="w-rail" x="0" y="35" width="220" height="7" rx="3"/></svg>';
  }

  /* ---------- letti ---------- */
  function status(c) {
    if (!c.entries.length) return { cls: '', txt: 'nessuna misura' };
    var a = BT.trend.alerts(c), n = function (s) { return a.filter(function (x) { return x.sev === s; }).length; };
    if (n('crit')) return { cls: 'crit', txt: n('crit') + ' attenzione' };
    if (n('warn')) return { cls: 'warn', txt: n('warn') + ' da controllare' };
    return { cls: 'ok', txt: 'nessun avviso' };
  }
  function values(c) {
    var icp = lastVal(c, function (e) { return e.k === 'ghost' || e.k === 'hd' ? e.v.icp : null; });
    var cpp = lastVal(c, function (e) { return e.k === 'ghost' ? BT.trend.cpp(e.v) : e.k === 'hd' ? e.v.cpp : null; });
    var ix = lastVal(c, function (e) { return e.k !== 'hd' ? null : e.v.prx !== undefined ? e.v.prx : e.v.lax; });
    var gcs = lastVal(c, function (e) { return e.k === 'gcs' ? BT.trend.gcsTotal(e.v) : null; });
    return [['ICP', icp, 0], ['CPP', cpp, 0], [ix && ix.e.v.prx === undefined ? 'LAx' : 'PRx', ix, 2], ['GCS', gcs, 0]].map(function (r) {
      var x = r[1];
      return '<div' + (x ? ' title="' + r[0] + ' del ' + when(x.e.t) + '"' : '') + '><dt>' + r[0] + '</dt><dd>' + (x ? nf(x.v, r[2]) + (r[0] === 'GCS' && x.e.v.tube ? 'T' : '') : '–') + '</dd></div>';
    }).join('');
  }
  function bedHtml(n) {
    var id = S.occupant(n), c = id && S.state().cases[id];
    if (!c) return '<article class="bed free" data-bed="' + n + '"><button type="button" class="bed-art" data-w="add" data-bed="' + n + '" aria-label="Letto ' + n + ' libero: inserisci un paziente">' + art(false, '') + '</button>' +
      '<div class="bed-info"><div class="bed-n"><span>Letto ' + n + '</span><span class="pill">libero</span></div><div class="f-act"><button type="button" class="btn" data-w="add" data-bed="' + n + '">＋ Inserisci paziente</button></div></div></article>';
    var st = status(c), tg = BT.adm.tags(c).filter(function (x) { return !/anni$/.test(x); }).slice(0, 3), t = lastT(c);
    return '<article class="bed occ' + (st.cls ? ' sev-' + st.cls : '') + '" data-bed="' + n + '"><button type="button" class="bed-art" data-w="open" data-id="' + id + '" aria-label="Letto ' + n + ': apri ' + id + '">' + art(true, st.cls) + '</button>' +
      '<div class="bed-info"><div class="bed-n"><span>Letto ' + n + '</span><span class="pill ' + st.cls + '">' + st.txt + '</span></div><h3>' + id + (c.sample ? ' <small>simulato</small>' : '') + '</h3>' +
      '<div class="tags">' + tg.map(function (x) { return '<span class="tag">' + x + '</span>'; }).join('') + '</div><dl class="bed-v">' + values(c) + '</dl>' +
      '<p class="small">' + (t ? 'Ultima misura ' + when(t) : 'Nessuna misura ancora') + '</p>' +
      '<div class="f-act"><button type="button" class="btn primary" data-w="open" data-id="' + id + '">Apri</button><button type="button" class="btn" data-w="out" data-id="' + id + '">Togli dal letto</button></div></div></article>';
  }

  /* ---------- elenchi: casi senza letto e pazienti archiviati ---------- */
  function table(list, arch) {
    return '<div class="reg-w"><table class="reg wd-t"><thead><tr><th>Caso</th><th>Patologia</th>' + (arch ? '<th>Motivo</th>' : '') + '<th>Giornate</th><th>Misure</th><th></th></tr></thead><tbody>' +
      list.map(function (c) {
        var t = lastT(c);
        return '<tr data-case="' + c.id + '"><td class="mono"><b>' + c.id + '</b>' + (c.sample ? ' <span class="small">simulato</span>' : '') + '</td><td>' + pname(c.pathology) + '</td>' + (arch ? '<td>' + (WHY[c.stay.why] || '–') + '</td>' : '') +
          '<td class="mono">' + (t ? S.dayOf(t) : '–') + '</td><td class="mono">' + c.entries.length + '</td><td class="act"><button type="button" class="lnk" data-w="open" data-id="' + c.id + '">Vedi dati</button>' +
          '<button type="button" class="lnk" data-w="place" data-id="' + c.id + '">' + (arch ? 'Rimetti a letto' : 'Metti a letto') + '</button>' +
          (arch ? '<button type="button" class="lnk del" data-w="del" data-id="' + c.id + '">Elimina</button>' : '<button type="button" class="lnk" data-w="out" data-id="' + c.id + '">Archivia</button>') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function render() {
    var host = $('#ward-root'); if (!host) return;
    var cs = all(), arch = cs.filter(isOut).sort(function (a, b) { return b.stay.ts - a.stay.ts; });
    var loose = cs.filter(function (c) { return !isOut(c) && !bedOf(c.id); }), occ = S.BEDS.length - freeBeds().length;
    function sw(v, t) { return '<button type="button" class="tg" data-w="view" data-v="' + v + '" aria-pressed="' + (view === v) + '">' + t + '</button>'; }
    var h = '<div class="wd-sync" id="wd-sync">' + BT.sync.badge() + '</div>' + BT.sync.conflictsHtml() + '<div class="wd-top"><div class="toggles">' + sw('beds', 'Letti · ' + occ + ' su ' + S.BEDS.length + ' occupati') + sw('arch', 'Pazienti archiviati · ' + arch.length) + '</div>' +
      (cs.length ? '' : '<button type="button" class="btn" data-w="sample">Prova con un paziente simulato</button>') + '</div>' + (note ? '<p class="f-msg wd-note" role="status">' + note + '</p>' : '');
    if (view === 'beds') {
      h += '<div class="wd-room"><div class="wd-row">' + S.BEDS.slice(0, 3).map(bedHtml).join('') + '</div><div class="wd-station">' + station() + '<span class="eyebrow">Postazione di monitoraggio</span></div><div class="wd-row">' + S.BEDS.slice(3).map(bedHtml).join('') + '</div></div>' +
        '<p class="small" style="margin-top:8px">I valori sono gli ultimi inseriti o salvati in ogni caso, non un collegamento in tempo reale ai monitor.</p>';
      if (loose.length) h += '<div class="card" id="wd-loose" style="margin-top:16px"><h3>Casi senza letto (' + loose.length + ')</h3>' + table(loose, false) + '</div>';
    } else {
      h += '<div class="card" id="wd-arch"><h3>Pazienti archiviati (' + arch.length + ')</h3>' + (arch.length ? table(arch, true) +
        '<p class="small">In ogni caso restano il quadro d\'ingresso, le misure e le sintesi salvate. I file dei monitor e le curve ad alta densità non vengono conservati: per rivederle vanno ricaricati.</p>'
        : '<p class="small">Qui compaiono i pazienti tolti dal letto, con tutti i dati inseriti.</p>') + '</div>';
    }
    host.innerHTML = h;
  }

  /* ---------- finestra delle azioni ---------- */
  function dlg(h) { var d = $('#wd-dlg'); d.innerHTML = h; if (!d.open) d.showModal(); }
  function close() { var d = $('#wd-dlg'); if (d.open) d.close(); }
  var cancel = '<button type="button" class="btn" data-w="close">Annulla</button>';
  function askAdd(bed) {
    var others = all().filter(function (c) { return !bedOf(c.id); });
    function group(label, list) { return list.length ? '<optgroup label="' + label + '">' + list.map(function (c) { return '<option value="' + c.id + '">' + c.id + ' · ' + pname(c.pathology) + '</option>'; }).join('') + '</optgroup>' : ''; }
    dlg('<p class="eyebrow">Letto ' + bed + '</p><h3>Inserisci un paziente</h3>' +
      '<label class="f-lab"><span class="f-name">Codice anonimo del caso</span><input type="text" id="wd-id" value="' + BT.flow.nextId() + '" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' +
      '<p class="small">Fittizio: niente nomi, iniziali, date, SDO o numeri di cartella, perché identificano il paziente. Puoi tenere quello proposto; la corrispondenza codice–paziente resta nei registri del reparto, fuori dall\'app.</p>' +
      '<div class="path-pick" id="wd-path" role="group" aria-label="Patologia">' + BT.flow.PATHS.map(function (p) { return '<button type="button" data-w="path" data-p="' + p[0] + '" aria-pressed="' + (pick === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="f-act"><button type="button" class="btn primary" data-w="create" data-bed="' + bed + '">Crea il caso nel letto ' + bed + ' →</button>' + cancel + '</div><p class="f-msg bad" id="wd-msg" role="status"></p>' +
      (others.length ? '<div class="wd-or"><label class="f-lab"><span class="f-name">Oppure un caso già presente</span><select id="wd-ex">' +
        group('Senza letto', others.filter(function (c) { return !isOut(c); })) + group('Archiviati', others.filter(isOut)) + '</select></label><button type="button" class="btn" data-w="assign" data-bed="' + bed + '">Metti nel letto ' + bed + '</button></div>' : ''));
  }
  /* il codice scelto c'è già: si usa la scheda esistente, la si sovrascrive (con conferma) o si cambia codice */
  function askExisting(id, bed) {
    var c = S.state().cases[id], w = where(id);
    dlg('<p class="eyebrow">Letto ' + bed + '</p><h3>Il codice ' + id + ' esiste già</h3><p class="small">' + pname(c.pathology) + ' · ' + c.entries.length + (c.entries.length === 1 ? ' misura' : ' misure') + (w ? ' · ' + w.toLowerCase() : '') + '. Vuoi sovrascriverlo?</p>' +
      '<div class="f-act wd-ex-act"><button type="button" class="btn primary" data-w="assign-id" data-id="' + id + '" data-bed="' + bed + '">No: metti quello esistente nel letto ' + bed + '</button>' +
      '<button type="button" class="btn" data-w="add" data-bed="' + bed + '">No: scelgo un altro codice</button>' +
      '<button type="button" class="btn" data-w="over" data-id="' + id + '" data-bed="' + bed + '">Sì, sovrascrivi con un paziente nuovo</button>' + cancel + '</div>');
  }
  function askOut(id) {
    var b = bedOf(id);
    dlg('<p class="eyebrow">' + (b ? 'Letto ' + b : 'Senza letto') + '</p><h3>' + (b ? 'Togliere ' + id + ' dal letto?' : 'Archiviare ' + id + '?') + '</h3>' +
      '<p class="small">Il caso passa tra i pazienti archiviati con tutti i dati inseriti: non si cancella nulla e puoi rimetterlo a letto. Le curve dei file caricati non si conservano: se ti servono nei trend, salva prima la sintesi.</p>' +
      '<label class="f-lab"><span class="f-name">Motivo</span><select id="wd-why">' + Object.keys(WHY).map(function (k) { return '<option value="' + k + '">' + WHY[k] + '</option>'; }).join('') + '</select></label>' +
      '<div class="f-act"><button type="button" class="btn primary" data-w="doout" data-id="' + id + '">' + (b ? 'Togli e archivia' : 'Archivia') + '</button>' + cancel + '</div>');
  }
  function askDel(id) {
    var c = S.state().cases[id]; if (!c) return;
    var t = lastT(c), on = BT.sync && BT.sync.enabled();
    dlg('<p class="eyebrow">Pazienti archiviati</p><h3>Eliminare ' + id + '?</h3>' +
      '<p class="small">Si cancellano per sempre il quadro d\'ingresso, ' + (c.entries.length === 1 ? 'la misura' : 'le ' + c.entries.length + ' misure') + ' e le sintesi salvate di questo paziente' + (t ? ' (fino alla giornata ' + S.dayOf(t) + ')' : '') + '. ' +
      (on ? '<b>Sparisce anche dall\'archivio online e da tutti i dispositivi collegati.</b>' : 'Restano solo le copie già salvate in un file o su altri dispositivi.') + ' Non si può annullare.</p>' +
      '<div class="f-act"><button type="button" class="btn" data-w="savecopy" data-id="' + id + '">Salva prima una copia in un file</button><button type="button" class="btn" data-w="dodel" data-id="' + id + '">Elimina definitivamente</button>' + cancel + '</div>');
  }
  function askPlace(id) {
    var free = freeBeds(), h = '';
    S.BEDS.forEach(function (b) { h += '<button type="button" class="btn" data-w="setbed" data-id="' + id + '" data-bed="' + b + '"' + (free.indexOf(b) < 0 ? ' disabled' : '') + '>Letto ' + b + (free.indexOf(b) < 0 ? ' · ' + S.occupant(b) : '') + '</button>'; });
    dlg('<p class="eyebrow">' + id + '</p><h3>In quale letto?</h3>' + (free.length ? '' : '<p class="small">Tutti i letti sono occupati: togli prima un paziente.</p>') + '<div class="wd-beds">' + h + '</div><div class="f-act">' + cancel + '</div>');
  }

  /* ---------- azioni ---------- */
  function refresh() { render(); BT.flow.refresh(); BT.trend.render(); }
  function open(id) { S.setCurrent(id); refresh(); BT.showTab('cruscotto'); }
  function put(id, bed) {
    if (!S.setBed(id, bed)) return;
    S.setCurrent(id); close(); view = 'beds'; note = id + ' è nel letto ' + bed + '.'; refresh();
  }
  var ACT = {
    view: function (b) { view = b.dataset.v; note = ''; render(); },
    add: function (b) { askAdd(+b.dataset.bed); },
    open: function (b) { note = ''; open(b.dataset.id); },
    out: function (b) { askOut(b.dataset.id); },
    place: function (b) { askPlace(b.dataset.id); },
    del: function (b) { askDel(b.dataset.id); },
    savecopy: function (b) { BT.files.saveFile('braintrack-' + b.dataset.id + '.json', S.exportJSON(b.dataset.id), 'application/json').then(function (r) { if (r === 'share' || r === 'download') { b.textContent = 'Copia salvata'; b.disabled = true; } }); },
    dodel: function (b) {
      var id = b.dataset.id;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Conferma: elimina ' + id + (BT.sync.enabled() ? ' su tutti i dispositivi' : ''); b.classList.add('danger'); return; }
      S.deleteCase(id); close(); note = id + ' eliminato.'; refresh();
    },
    close: close,
    path: function (b) { pick = b.dataset.p; Array.prototype.forEach.call(document.querySelectorAll('#wd-path [data-p]'), function (x) { x.setAttribute('aria-pressed', x.dataset.p === pick); }); },
    create: function (b) {
      var id = $('#wd-id').value.trim();
      if (S.state().cases[id]) { askExisting(id, +b.dataset.bed); return; }
      var r = S.createCase(id, pick);
      if (!r.ok) { $('#wd-msg').textContent = r.err; return; }
      put(id, +b.dataset.bed); BT.showTab('ammissione');
    },
    over: function (b) {
      var id = b.dataset.id;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Conferma: cancella tutti i dati di ' + id; b.classList.add('danger'); return; }
      S.deleteCase(id); S.createCase(id, pick); put(id, +b.dataset.bed); BT.showTab('ammissione');
    },
    assign: function (b) { put($('#wd-ex').value, +b.dataset.bed); },
    'assign-id': function (b) { put(b.dataset.id, +b.dataset.bed); },
    setbed: function (b) { put(b.dataset.id, +b.dataset.bed); },
    doout: function (b) {
      var id = b.dataset.id, bed = bedOf(id);
      S.discharge(id, $('#wd-why').value); close(); note = id + (bed ? ' tolto dal letto ' + bed : '') + ': ora è tra i pazienti archiviati.'; refresh();
    },
    sample: function () { put(S.makeSample(), S.BEDS[0]); }
  };
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-w]'); if (b && ACT[b.dataset.w] && !b.disabled) ACT[b.dataset.w](b); });

  /* apre il reparto con la finestra di inserimento sul primo letto libero */
  function openNew() {
    view = 'beds'; note = ''; var f = freeBeds()[0];
    if (!f) note = 'Tutti i letti sono occupati: togli un paziente per inserirne un altro.';
    BT.showTab('reparto'); if (f) askAdd(f);
  }
  S.onChange(render);
  BT.ward = { render: render, where: where, bedOf: bedOf, freeBeds: freeBeds, openNew: openNew, WHY: WHY };
  BT.hooks = BT.hooks || {}; BT.hooks.reparto = function () { render(); BT.sync.soft(); };
})();
