/* BrainTrack: PV index da bolo. Calcola PVI = ΔV / log10(Pp / P0) (Marmarou; Shapiro 1980), salva ogni misura nel caso,
   mostra l'elenco e, per ogni giornata, media e dispersione. Il bolo abituale è di 2 mL dalla derivazione ventricolare esterna (DVE). */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s) { return document.querySelector(s); }
  function nf(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toFixed(d === undefined ? 1 : d).replace('.', ',').replace('-', '−'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function msg(t, bad) { var m = $('#pv-msg'); if (m) { m.textContent = t; m.className = 'f-msg' + (bad ? ' bad' : ''); } }
  function pvi(dv, p0, pp) { return (dv > 0 && p0 > 0 && pp > p0) ? dv / Math.log10(pp / p0) : null; }
  function lastDay() { var c = S.cur(); return c && c.entries.length ? S.dayOf(c.entries[c.entries.length - 1].t) : 1; }
  function sd(a) { if (a.length < 2) return null; var m = a.reduce(function (x, y) { return x + y; }, 0) / a.length; return Math.sqrt(a.reduce(function (x, y) { return x + (y - m) * (y - m); }, 0) / (a.length - 1)); }

  function save() {
    var c = S.cur(); if (!c) { msg('Crea prima un caso (scheda Mappa).', true); return; }
    var dv = +$('#b-dv').value, p0 = +$('#b-p0').value, pp = +$('#b-pp').value, v = pvi(dv, p0, pp);
    if (v === null) { msg('Servono ΔV maggiore di 0 e un picco più alto della pressione basale.', true); return; }
    var dd = Math.round(Number($('#pv-d').value)), hm = $('#pv-h').value;
    if (!(dd >= 1 && dd <= 99) || !/^\d\d:\d\d$/.test(hm)) { msg('Indica la giornata di ricovero (1–99) e l\'ora.', true); return; }
    var r = S.validate('pvi', S.mk(dd, hm), { dv: dv, p0: p0, pp: pp, pvi: Math.round(v * 10) / 10 });
    if (!r.ok) { msg(r.err, true); return; }
    S.addEntry('pvi', S.mk(dd, hm), r.v); msg('Misura salvata nel caso ' + c.id + '.');
    if (BT.trend) BT.trend.render();
  }
  function render() {
    var host = $('#pv-list'); if (!host) return;
    var c = S.cur(), es = c ? c.entries.filter(function (e) { return e.k === 'pvi'; }) : [];
    if (!es.length) { host.innerHTML = '<h3>Misure salvate</h3><p class="small">' + (c ? 'Nessuna misura ancora: calcola il PVI da un bolo e premi «Salva la misura nel caso».' : 'Crea un caso per salvare le misure.') + '</p>'; return; }
    var byDay = {}; es.forEach(function (e) { (byDay[S.dayOf(e.t)] = byDay[S.dayOf(e.t)] || []).push(e.v.pvi); });
    host.innerHTML = '<h3>Misure salvate (' + es.length + ') ' + BT.evBtn('pvi') + '</h3><div class="reg-w"><table class="reg"><thead><tr><th>Giornata e ora</th><th>ΔV</th><th>P0</th><th>Pp</th><th>PVI</th><th></th></tr></thead><tbody>' +
      es.slice().reverse().map(function (e) { return '<tr><td class="mono">G' + S.dayOf(e.t) + ' ' + S.hmOf(e.t) + '</td><td class="mono">' + nf(e.v.dv, 1) + ' mL</td><td class="mono">' + nf(e.v.p0, 0) + '</td><td class="mono">' + nf(e.v.pp, 0) + '</td><td class="mono"><b>' + nf(e.v.pvi, 1) + ' mL</b></td><td class="act"><button class="lnk del" data-pvdel="' + e.id + '">Elimina</button></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small" style="margin-top:8px">' + Object.keys(byDay).sort(function (a, b) { return a - b; }).map(function (d) { var a = byDay[d], m = a.reduce(function (x, y) { return x + y; }, 0) / a.length, s = sd(a); return 'G' + d + ': ' + a.length + (a.length > 1 ? ' misure, media ' + nf(m, 1) + ' ± ' + nf(s, 1) + ' mL' : ' misura, ' + nf(m, 1) + ' mL'); }).join(' · ') + '. Riferimento adulto senza masse 25,9 ± 3,7 mL: si legge come tendenza, non ci sono cut-off clinici validati.</p>';
    host.querySelectorAll('[data-pvdel]').forEach(function (b) { b.onclick = function () { S.deleteEntry(b.dataset.pvdel); if (BT.trend) BT.trend.render(); }; });
  }
  function fillDefaults() { if ($('#pv-d') && !$('#pv-d').value) $('#pv-d').value = lastDay(); if ($('#pv-h') && !$('#pv-h').value) { var n = new Date(); $('#pv-h').value = pad(n.getHours()) + ':' + pad(n.getMinutes()); } }
  var sv = $('#pv-save'); if (sv) sv.onclick = save;
  S.onChange(render);
  BT.hooks = BT.hooks || {}; var prev = BT.hooks.pvindex;
  BT.hooks.pvindex = function () { if (prev) prev(); fillDefaults(); render(); };
  BT.pv = { pvi: pvi, render: render, save: save };
})();
