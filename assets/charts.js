/* BrainTrack: grafici di trend a punti sparsi (misure inserite a mano su più giorni).
   SVG puro, nessuna libreria: funziona anche su reti che bloccano i servizi esterni. */
(function () {
  window.BT = window.BT || {};
  var NS = 'http://www.w3.org/2000/svg';
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function dm(t) { return 'G' + (Math.floor((t - Date.UTC(2000, 0, 1)) / 864e5) + 1); }
  function hh(t) { var d = new Date(t); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function make(host, cfg) {
    var W = 0, H = cfg.h || 150, L = 42, R = 10, T = 8, B = 24, geo = null, cursorT = null;

    function sx(t) { return L + (W - L - R) * (t - cfg.x[0]) / Math.max(1, cfg.x[1] - cfg.x[0]); }
    function sy(v) { return T + (H - T - B) * (1 - (clamp(v, cfg.y[0], cfg.y[1]) - cfg.y[0]) / (cfg.y[1] - cfg.y[0])); }

    function visible(s) { return s.pts.filter(function (p) { return p.t >= cfg.x[0] && p.t <= cfg.x[1]; }); }

    function draw() {
      W = Math.max(260, host.clientWidth);
      if (!host.clientWidth) return;
      var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.label || 'Trend') + '">';
      // fasce di riferimento
      (cfg.bands || []).forEach(function (b) {
        var y1 = sy(b.hi), y2 = sy(b.lo);
        out += '<rect class="bd bd-' + (b.kind || 'ok') + '" x="' + L + '" y="' + y1.toFixed(1) + '" width="' + (W - L - R) + '" height="' + Math.max(0, y2 - y1).toFixed(1) + '"/>';
      });
      // griglia y
      (cfg.ticks || []).forEach(function (v) {
        var yy = sy(v).toFixed(1);
        out += '<line class="g-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/><text class="g-txt" x="' + (L - 6) + '" y="' + (+yy + 3.5) + '" text-anchor="end">' + (cfg.tf ? cfg.tf(v) : v) + '</text>';
      });
      // griglia x: mezzanotte (e ore se il periodo è breve)
      var span = cfg.x[1] - cfg.x[0], hour = 3600000, step = span <= 2 * 24 * hour ? 6 * hour : 24 * hour;
      var d0 = new Date(cfg.x[0]); d0.setUTCMinutes(0, 0, 0);
      if (step === 24 * hour) d0.setUTCHours(0); else d0.setUTCHours(Math.floor(d0.getUTCHours() / 6) * 6);
      var skip = span > 9 * 24 * hour ? 2 : 1, n = 0;
      for (var t = d0.getTime(); t <= cfg.x[1]; t += step, n++) {
        if (t < cfg.x[0]) continue;
        var isMid = new Date(t).getUTCHours() === 0;
        if (step === 24 * hour && n % skip) continue;
        var xx = sx(t).toFixed(1);
        out += '<line class="g-grid' + (isMid ? ' g-day' : '') + '" x1="' + xx + '" x2="' + xx + '" y1="' + T + '" y2="' + (H - B) + '"/>' +
          '<text class="g-txt" x="' + xx + '" y="' + (H - 8) + '" text-anchor="middle">' + (isMid ? dm(t) : pad(new Date(t).getUTCHours()) + ':00') + '</text>';
      }
      // linee di riferimento
      (cfg.lines || []).forEach(function (l) {
        var yy = sy(l.y).toFixed(1);
        out += '<line class="ln ln-' + (l.kind || 'warn') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/>';
        if (l.label) out += '<text class="g-txt lbl-' + (l.kind || 'warn') + '" x="' + (W - R - 3) + '" y="' + (+yy - 3.5) + '" text-anchor="end">' + esc(l.label) + '</text>';
      });
      // serie
      var any = false;
      cfg.series.forEach(function (s) {
        var pts = visible(s);
        if (!pts.length) return;
        any = true;
        var d = '', prev = null;
        pts.forEach(function (p, i) { d += (i ? 'L' : 'M') + sx(p.t).toFixed(1) + ' ' + sy(p.v).toFixed(1); });
        out += '<path class="sl' + (s.dash ? ' sl-dash' : '') + '" d="' + d + '" style="stroke:' + s.color + '"/>';
        pts.forEach(function (p) {
          var f = s.flag ? s.flag(p.v, p) : null;
          out += '<circle class="pt' + (f ? ' pt-' + f : '') + '" cx="' + sx(p.t).toFixed(1) + '" cy="' + sy(p.v).toFixed(1) + '" r="' + (f ? 4.4 : 3.2) + '" style="fill:' + s.color + '"/>';
        });
      });
      if (!any) out += '<text class="g-txt" x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle">Nessun dato nel periodo</text>';
      out += '<g id="cur"><line class="cur-l" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden"/></g>';
      out += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (H - B) + '"/></svg>';
      host.innerHTML = out;
      geo = { W: W };
      var svg = host.firstChild, hit = svg.querySelector('.hit');
      function tAt(e) { var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width); return cfg.x[0] + (clamp(x, L, W - R) - L) / (W - L - R) * (cfg.x[1] - cfg.x[0]); }
      hit.addEventListener('pointermove', function (e) { if (cfg.onMove) cfg.onMove(tAt(e)); });
      hit.addEventListener('pointerdown', function (e) { if (cfg.onMove) cfg.onMove(tAt(e)); });
      hit.addEventListener('pointerleave', function () { if (cfg.onLeave) cfg.onLeave(); });
      if (cursorT !== null) setCursor(cursorT);
    }

    function nearest(t) {
      var res = [];
      cfg.series.forEach(function (s) {
        var pts = visible(s), best = null;
        pts.forEach(function (p) { if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p; });
        if (best) res.push({ s: s, p: best });
      });
      return res;
    }

    function setCursor(t) {
      cursorT = t;
      var g = host.querySelector('#cur'); if (!g) return;
      g.querySelectorAll('circle').forEach(function (c) { c.remove(); });
      var line = g.querySelector('line');
      if (t === null || t < cfg.x[0] || t > cfg.x[1]) { line.setAttribute('visibility', 'hidden'); return; }
      line.setAttribute('visibility', 'visible');
      line.setAttribute('x1', sx(t)); line.setAttribute('x2', sx(t));
      nearest(t).forEach(function (n) {
        var c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', sx(n.p.t)); c.setAttribute('cy', sy(n.p.v)); c.setAttribute('r', 5.5);
        c.setAttribute('class', 'cur-pt'); c.setAttribute('style', 'stroke:' + n.s.color);
        g.appendChild(c);
      });
    }

    return { draw: draw, setCursor: setCursor, nearest: nearest, cfg: cfg, host: host };
  }

  BT.charts = { make: make, hhmm: hh, dm: dm };
})();
