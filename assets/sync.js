/* BrainTrack: archivio dei dati, file e installazione.
   - File: esporta e importa casi (anche da telefono, con il menu «Condividi»).
   - Archivio online opzionale: un repository GitHub PRIVATO dove i dati arrivano già cifrati (AES-256 nel browser,
     la passphrase non lascia mai il dispositivo). GitHub vede solo file illeggibili.
   - Installazione come app su telefono e computer (PWA). */
(function () {
  var BT = window.BT, S = BT.store;
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function ago(iso) {
    if (!iso) return 'mai'; var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return 'adesso'; if (m < 90) return m + ' min fa'; var h = Math.round(m / 60); if (h < 36) return h + ' h fa'; return Math.round(h / 24) + ' g fa';
  }

  /* ================= file ================= */
  function download(name, text, type) {
    try {
      var b = new Blob([text], { type: type }), a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800); return 'download';
    } catch (e) { return 'fail'; }
  }
  /* Su telefono apre il menu «Condividi» (Salva su File, Drive, e-mail); altrove scarica il file. Va chiamata da un clic. */
  function saveFile(name, text, type) {
    var file = null; try { file = new File([text], name, { type: type }); } catch (e) { /* browser senza File() */ }
    var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      return navigator.share({ files: [file], title: name }).then(function () { return 'share'; }, function (e) { return (e && e.name === 'AbortError') ? 'abort' : download(name, text, type); });
    }
    return Promise.resolve(download(name, text, type));
  }
  function readFiles(list, mode, done) {
    var files = Array.prototype.slice.call(list || []), res = { ok: 0, err: [], ids: [] };
    if (!files.length) return done(res);
    var i = 0;
    (function next() {
      if (i >= files.length) return done(res);
      var f = files[i++], rd = new FileReader();
      rd.onload = function () { var r = S.importJSON(String(rd.result), mode); if (r.ok) { res.ok += r.ids.length; res.ids = res.ids.concat(r.ids); } else res.err.push(f.name + ': ' + r.err); next(); };
      rd.onerror = function () { res.err.push(f.name + ': lettura non riuscita'); next(); };
      rd.readAsText(f);
    })();
  }
  BT.files = { saveFile: saveFile, readFiles: readFiles, download: download };

  /* ================= cifratura e GitHub ================= */
  var SK = 'braintrack.sync.v1';
  var cfg = { enabled: false, owner: '', repo: '', branch: 'main', token: '', rememberToken: true, rememberPass: false, passphrase: '', salt: null, it: 310000, sha: {} };
  var mock = (location.search.match(/[?&]mock=([^&]+)/) || [])[1];
  var API = mock ? decodeURIComponent(mock) : 'https://api.github.com';
  var key = null, status = { s: 'off', t: 'Archivio online non collegato' }, busy = false, timer = null, lastOk = null;
  var enc = new TextEncoder(), dec = new TextDecoder();

  function loadCfg() {
    try { var r = JSON.parse(localStorage.getItem(SK) || 'null'); if (r) Object.keys(r).forEach(function (k) { cfg[k] = r[k]; }); } catch (e) { /* impostazioni non leggibili */ }
    try { var t = sessionStorage.getItem(SK + '.t'), p = sessionStorage.getItem(SK + '.p'); if (t) cfg.token = t; if (p) cfg.passphrase = p; } catch (e) { /* sessione non disponibile */ }
  }
  function persist() {
    var c = {}; Object.keys(cfg).forEach(function (k) { c[k] = cfg[k]; });
    if (!cfg.rememberToken) c.token = ''; if (!cfg.rememberPass) c.passphrase = '';
    try {
      localStorage.setItem(SK, JSON.stringify(c));
      if (!cfg.rememberToken) sessionStorage.setItem(SK + '.t', cfg.token); else sessionStorage.removeItem(SK + '.t');
      if (!cfg.rememberPass) sessionStorage.setItem(SK + '.p', cfg.passphrase); else sessionStorage.removeItem(SK + '.p');
    } catch (e) { /* archivio del browser bloccato */ }
  }
  function b64(buf) { var u = new Uint8Array(buf), s = '', i; for (i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { var bin = atob(s), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function deriveKey(pass, saltB64, it) {
    return crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (km) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(saltB64), iterations: it, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function encrypt(obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify(obj))).then(function (ct) { return { bt: 1, iv: b64(iv), ct: b64(ct) }; });
  }
  function decrypt(f) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, key, unb64(f.ct)).then(function (pt) { return JSON.parse(dec.decode(pt)); }); }

  function gh(method, path, body) {
    var init = { method: method, headers: { 'Authorization': 'Bearer ' + cfg.token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
    if (body) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
    return fetch(API + path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (j === null || typeof j !== 'object') j = {}; j.status = r.status; return j; });
    });
  }
  function rp(p) { return '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + p; }
  function getFile(path) { return gh('GET', rp('/contents/' + path + '?ref=' + encodeURIComponent(cfg.branch))); }
  function putFile(path, obj, sha, msg) {
    var body = { message: msg, content: b64(enc.encode(JSON.stringify(obj))), branch: cfg.branch }; if (sha) body.sha = sha;
    return gh('PUT', rp('/contents/' + path), body);
  }
  function fileJson(j) { return JSON.parse(dec.decode(unb64(String(j.content || '').replace(/\s/g, '')))); }

  function setStatus(s, t) { status = { s: s, t: t }; renderStatus(); }
  function fail(msg) { setStatus('err', msg); return Promise.resolve(false); }

  function createMeta() {
    var salt = b64(crypto.getRandomValues(new Uint8Array(16))), it = mock ? 2000 : 310000;   // con il finto server dei test, meno iterazioni per velocità
    cfg.salt = salt; cfg.it = it;
    return deriveKey(cfg.passphrase, salt, it).then(function (k) { key = k; return encrypt({ ok: 'braintrack' }); }).then(function (check) {
      return putFile('braintrack.json', { bt: 1, kdf: 'PBKDF2-SHA256', it: it, salt: salt, check: check }, null, 'inizializza archivio');
    }).then(function (r) { if (r.status !== 201 && r.status !== 200) throw new Error('Impossibile creare l\'archivio (errore ' + r.status + '). Controlla che il token abbia il permesso «Contents: Read and write».'); });
  }
  function connect() {
    if (!cfg.owner || !cfg.repo || !cfg.token || !cfg.passphrase) return fail('Compila proprietario, repository, token e passphrase.');
    if (!window.crypto || !crypto.subtle) return fail('Questo browser non supporta la cifratura: serve una connessione sicura (https).');
    if (cfg.passphrase.length < 10) return fail('La passphrase deve avere almeno 10 caratteri.');
    setStatus('busy', 'Collegamento in corso…');
    return gh('GET', rp('')).then(function (r) {
      if (r.status === 401) throw new Error('Token non valido o scaduto.');
      if (r.status === 404) throw new Error('Repository non trovato, oppure il token non ha accesso a quel repository.');
      if (r.status !== 200) throw new Error('GitHub ha risposto con errore ' + r.status + '.');
      if (r.private !== true) throw new Error('Il repository è pubblico: anche cifrati, i dati sarebbero visibili a tutti. Usa un repository privato.');
      return getFile('braintrack.json');
    }).then(function (m) {
      if (m.status === 404) return createMeta();
      if (m.status !== 200) throw new Error('Archivio non leggibile (errore ' + m.status + ').');
      var meta = fileJson(m); cfg.salt = meta.salt; cfg.it = meta.it || 310000;
      return deriveKey(cfg.passphrase, meta.salt, cfg.it).then(function (k) { key = k; return decrypt(meta.check); })
        .then(null, function () { key = null; throw new Error('Passphrase errata per questo archivio.'); });
    }).then(function () { cfg.enabled = true; persist(); return syncAll(); }, function (e) { key = null; cfg.enabled = false; return fail(e.message); });
  }
  /* riapertura dell'app: ricostruisce la chiave dalla passphrase (se ricordata) senza richiedere la rete */
  function resume() {
    if (!cfg.enabled || !cfg.token || !cfg.salt) return Promise.resolve(false);
    if (!cfg.passphrase) { setStatus('lock', 'Inserisci la passphrase per riprendere la sincronizzazione'); return Promise.resolve(false); }
    return deriveKey(cfg.passphrase, cfg.salt, cfg.it).then(function (k) { key = k; return syncAll(); });
  }

  function pullOne(id, path, remoteSha) {
    return getFile(path).then(function (f) {
      if (f.status !== 200) throw new Error('Lettura di ' + id + ' non riuscita (errore ' + f.status + ').');
      return decrypt(fileJson(f)).then(function (obj) {
        var remote = S.cleanCase(obj); if (!remote) throw new Error('Caso ' + id + ' non valido nell\'archivio.');
        var local = S.state().cases[id], merged = local ? S.mergeCase(local, remote) : remote;
        S.putCase(merged, S.sig(merged) !== S.sig(remote));   // se l'unione contiene qualcosa che l'archivio non ha, va rimandata
        cfg.sha[id] = f.sha;
      }, function () { throw new Error('Impossibile decifrare ' + id + ': passphrase diversa o file alterato.'); });
    });
  }
  function pushOne(id, retry) {
    var c = S.state().cases[id]; if (!c) return Promise.resolve();
    return encrypt(c).then(function (blob) { return putFile('cases/' + id + '.json', blob, cfg.sha[id], 'aggiornamento caso'); }).then(function (r) {
      if (r.status === 200 || r.status === 201) { cfg.sha[id] = r.content && r.content.sha; delete S.meta().dirty[id]; return; }
      if ((r.status === 409 || r.status === 422) && !retry) {   // qualcun altro ha scritto nel frattempo: unisci e riprova
        return getFile('cases/' + id + '.json').then(function (f) { if (f.status === 200) return pullOne(id, 'cases/' + id + '.json', f.sha); delete cfg.sha[id]; }).then(function () { return pushOne(id, true); });
      }
      throw new Error('Salvataggio di ' + id + ' non riuscito (errore ' + r.status + ').');
    });
  }
  function syncAll() {
    if (busy || !key) return Promise.resolve(false);
    busy = true; setStatus('busy', 'Sincronizzazione in corso…');
    return gh('GET', rp('/contents/cases?ref=' + encodeURIComponent(cfg.branch))).then(function (l) {
      var files = l.status === 404 ? [] : Array.isArray(l) ? l : null;
      if (!files) throw new Error('Elenco dell\'archivio non leggibile (errore ' + l.status + ').');
      return files.reduce(function (p, f) {
        return p.then(function () {
          var id = String(f.name).replace(/\.json$/, '');
          if (!S.ID_RE.test(id) || (cfg.sha[id] === f.sha && !S.meta().dirty[id])) return;
          return pullOne(id, f.path, f.sha);
        });
      }, Promise.resolve());
    }).then(function () {
      var ids = S.list().filter(function (id) { return S.meta().dirty[id] || cfg.sha[id] === undefined; });
      return ids.reduce(function (p, id) { return p.then(function () { return pushOne(id); }); }, Promise.resolve());
    }).then(function () { persist(); S.markExported = S.markExported; lastOk = new Date().toISOString(); setStatus('ok', 'Sincronizzato'); busy = false; if (BT.trend) BT.trend.render(); if (BT.ward) BT.ward.render(); return true; },
      function (e) { busy = false; persist(); return fail(/Failed to fetch|NetworkError/i.test(e.message) ? 'Nessuna connessione: le modifiche restano su questo dispositivo e si sincronizzano appena torna la rete.' : e.message); });
  }
  function removeRemote(id) {
    if (!cfg.enabled || !key) return Promise.resolve();
    return getFile('cases/' + id + '.json').then(function (f) {
      if (f.status !== 200) return; delete cfg.sha[id];
      return gh('DELETE', rp('/contents/cases/' + id + '.json'), { message: 'rimuovi caso', sha: f.sha, branch: cfg.branch });
    }).then(function () { persist(); }, function () { /* offline: resta nell'archivio, si può eliminare da GitHub */ });
  }
  function disconnect() { cfg.enabled = false; cfg.token = ''; cfg.passphrase = ''; cfg.sha = {}; key = null; persist(); try { sessionStorage.removeItem(SK + '.t'); sessionStorage.removeItem(SK + '.p'); } catch (e) { /* niente */ } setStatus('off', 'Archivio online non collegato'); renderArchivio(); }

  S.onChange(function () { if (cfg.enabled && key) { clearTimeout(timer); timer = setTimeout(syncAll, 2500); } });
  window.addEventListener('online', function () { if (cfg.enabled && key) syncAll(); });
  BT.sync = { status: function () { return status; }, connect: connect, syncAll: syncAll, removeRemote: removeRemote, disconnect: disconnect, resume: resume, cfg: cfg, enabled: function () { return cfg.enabled && !!key; },
    _crypto: { encrypt: function (o) { return encrypt(o); }, decrypt: function (f) { return decrypt(f); }, setKey: function (p, s) { return deriveKey(p, s, 1000).then(function (k) { key = k; }); } } };

  /* ================= installazione ================= */
  var installEvt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; renderArchivio(); });
  window.addEventListener('appinstalled', function () { installEvt = null; renderArchivio(); });

  /* ================= scheda Archivio ================= */
  function renderStatus() {
    var el = $('#ar-status'); if (el) { el.className = 'pill ' + ({ ok: 'ok', busy: 'new', err: 'crit', lock: 'warn', off: '' })[status.s]; el.textContent = status.t + (status.s === 'ok' && lastOk ? ' · ' + ago(lastOk) : ''); }
    var ln = $('#sync-line'); if (ln) { ln.innerHTML = cfg.enabled ? '<span class="pill ' + ({ ok: 'ok', busy: 'new', err: 'crit', lock: 'warn', off: '' })[status.s] + '">' + esc(status.t) + '</span>' : ''; }
  }
  function backupNote() {
    var m = S.meta(), n = m.changes || 0;
    if (!S.list().length) return 'Nessun caso salvato su questo dispositivo.';
    return 'Ultimo file di backup: ' + ago(m.lastExport) + (n ? ' · <b>' + n + (n === 1 ? ' modifica non ancora salvata' : ' modifiche non ancora salvate') + ' in un file</b>' : ' · nessuna modifica successiva');
  }
  function renderArchivio() {
    var host = $('#ar-root'); if (!host) return;
    var on = cfg.enabled, ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    host.innerHTML =
      '<div class="ar-grid">' +
      '<div class="card"><h3>Dove stanno i dati</h3><ul class="ul"><li><b>Su questo dispositivo:</b> sempre, nel browser. Funziona anche senza rete.</li><li><b>In un file:</b> esporti un file e lo importi su un altro PC o sul telefono. Nessun account, nessuna rete.</li><li><b>Archivio online cifrato (opzionale):</b> i dati si sincronizzano tra tutti i tuoi dispositivi tramite un repository GitHub privato. Arrivano già cifrati: GitHub non può leggerli.</li></ul>' +
      '<p class="small" style="margin-top:10px">Inserisci solo dati anonimizzati. Evita date che permettano di risalire al paziente: la cifratura protegge i file, non sostituisce l\'anonimizzazione.</p></div>' +

      '<div class="card"><h3>Archivio online cifrato</h3><p class="small">Stato: <span id="ar-status" class="pill">…</span></p>' +
      (on ? '<p class="small">Collegato a <b>' + esc(cfg.owner) + '/' + esc(cfg.repo) + '</b>. Le modifiche partono da sole pochi secondi dopo ogni salvataggio.</p>' +
        (key ? '' : '<div class="f-grid" style="margin-top:8px"><label class="f-lab"><span class="f-name">Passphrase</span><input type="password" id="ar-pass" autocomplete="off"></label></div><button class="btn primary" id="ar-unlock" style="margin-top:8px">Riprendi</button>') +
        '<div class="f-act"><button class="btn primary" id="ar-sync">Sincronizza ora</button><button class="btn" id="ar-disc">Scollega questo dispositivo</button></div>'
        : '<div class="f-grid">' +
          '<label class="f-lab"><span class="f-name">Proprietario GitHub</span><input type="text" id="ar-owner" value="' + esc(cfg.owner) + '" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
          '<label class="f-lab"><span class="f-name">Repository privato</span><input type="text" id="ar-repo" value="' + esc(cfg.repo) + '" placeholder="braintrack-dati" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
          '<label class="f-lab"><span class="f-name">Token di accesso</span><input type="password" id="ar-token" value="' + esc(cfg.token) + '" autocomplete="off" placeholder="github_pat_…"></label>' +
          '<label class="f-lab"><span class="f-name">Passphrase di cifratura (min. 10 caratteri)</span><input type="password" id="ar-pass" value="' + esc(cfg.passphrase) + '" autocomplete="off"></label></div>' +
          '<label class="f-lab chk" style="margin-top:10px"><input type="checkbox" id="ar-rt"' + (cfg.rememberToken ? ' checked' : '') + '> Ricorda il token su questo dispositivo</label>' +
          '<label class="f-lab chk"><input type="checkbox" id="ar-rp"' + (cfg.rememberPass ? ' checked' : '') + '> Ricorda anche la passphrase (più comodo, meno sicuro se il dispositivo è condiviso)</label>' +
          '<div class="f-act"><button class="btn primary" id="ar-conn">Collega e sincronizza</button></div>') +
      '<details class="full" style="margin-top:12px"><summary>Come si prepara (una volta sola)</summary><ol class="ul" style="padding-left:20px"><li>Su GitHub crea un repository <b>privato</b> vuoto, per esempio «braintrack-dati».</li><li>In GitHub: Settings → Developer settings → Fine-grained tokens → Generate new token. Scegli quel solo repository e il permesso <b>Contents: Read and write</b>. Scegli la scadenza che preferisci.</li><li>Incolla qui proprietario, nome del repository e token. Scegli una passphrase lunga e <b>annotala in un posto sicuro</b>: senza di lei i dati cifrati non si recuperano.</li><li>Su ogni altro dispositivo ripeti il collegamento con gli stessi dati e la stessa passphrase.</li></ol>' +
      '<p class="small">I dati vengono cifrati nel browser con AES-256 (chiave derivata dalla passphrase con PBKDF2). Se il repository è pubblico, l\'app si rifiuta di collegarsi. Il token dà accesso solo a quel repository.</p></details></div>' +

      '<div class="card"><h3>File</h3><p class="small">' + backupNote() + '</p>' +
      '<div class="f-act"><button class="btn primary" id="ar-exp">Salva tutti i casi (JSON)</button><label class="btn file">Importa file<input type="file" id="ar-imp" accept=".json,application/json,text/plain" multiple hidden></label></div>' +
      '<label class="f-lab chk" style="margin-top:8px"><input type="checkbox" id="ar-replace"> Sostituisci i casi già presenti (altrimenti si uniscono senza duplicati)</label>' +
      '<div class="drop" id="ar-drop">Trascina qui i file BrainTrack (.json)</div><p class="small" id="ar-msg" role="status"></p>' +
      '<details class="full"><summary>Se il download o l\'importazione non funzionano</summary><p class="small">Alcuni browser integrati (per esempio dentro altre app) bloccano i file. Qui puoi copiare e incollare il contenuto.</p><div class="f-act"><button class="btn" id="ar-show">Mostra il testo da copiare</button><button class="btn" id="ar-paste">Importa dal testo incollato</button></div><textarea id="ar-text" rows="5" spellcheck="false" placeholder="Il contenuto JSON compare o si incolla qui"></textarea></details></div>' +

      '<div class="card"><h3>Installare come app</h3><p class="small">Funziona da qualsiasi PC o telefono con un browser aggiornato, anche offline dopo la prima apertura. Per averla come icona:</p>' +
      (installEvt ? '<div class="f-act"><button class="btn primary" id="ar-inst">Installa BrainTrack</button></div>' : '') +
      '<ul class="ul"><li><b>iPhone e iPad (Safari):</b> tasto Condividi, poi «Aggiungi alla schermata Home».</li><li><b>Android (Chrome):</b> menu ⋮, poi «Installa app».</li><li><b>PC (Chrome o Edge):</b> icona di installazione nella barra dell\'indirizzo.</li></ul>' +
      (ios ? '<p class="note" style="margin-top:8px">Su iPhone l\'app installata e Safari hanno archivi dati separati: scegli quale usare, oppure sincronizza con l\'archivio online o con un file.</p>' : '<p class="small">Su iPhone l\'app installata e Safari hanno archivi dati separati: scegli quale usare, oppure sincronizza.</p>') + '</div></div>';
    renderStatus(); bindArchivio();
  }
  function msg(t, bad) { var m = $('#ar-msg'); if (m) { m.textContent = t; m.className = 'small ' + (bad ? 'bad' : ''); } }
  function importDone(res) {
    msg(res.ok ? 'Importati ' + res.ok + ' casi.' + (res.err.length ? ' Problemi: ' + res.err.join(' · ') : '') : (res.err.join(' · ') || 'Nessun file selezionato.'), !res.ok);
    if (res.ok) { if (BT.trend) BT.trend.render(); if (BT.flow) BT.flow.refresh(); renderArchivio(); }
  }
  function bindArchivio() {
    var on_ = function (id, fn) { var e = $(id); if (e) e.onclick = fn; };
    on_('#ar-conn', function () {
      cfg.owner = $('#ar-owner').value.trim(); cfg.repo = $('#ar-repo').value.trim(); cfg.token = $('#ar-token').value.trim(); cfg.passphrase = $('#ar-pass').value;
      cfg.rememberToken = $('#ar-rt').checked; cfg.rememberPass = $('#ar-rp').checked; persist(); connect().then(renderArchivio);
    });
    on_('#ar-unlock', function () { cfg.passphrase = $('#ar-pass').value; persist(); resume().then(renderArchivio); });
    on_('#ar-sync', function () { syncAll().then(renderStatus); });
    on_('#ar-disc', disconnect);
    on_('#ar-inst', function () { if (installEvt) { installEvt.prompt(); installEvt = null; } });
    on_('#ar-exp', function () {
      if (!S.list().length) { msg('Non ci sono casi da salvare.', true); return; }
      saveFile('braintrack-tutti-i-casi.json', S.exportAll(), 'application/json').then(function (r) { if (r !== 'abort' && r !== 'fail') { S.markExported(); renderArchivio(); } else if (r === 'fail') msg('Download non riuscito: usa il testo da copiare qui sotto.', true); });
    });
    var imp = $('#ar-imp'); if (imp) imp.onchange = function () { readFiles(this.files, $('#ar-replace').checked ? 'replace' : 'merge', importDone); this.value = ''; };
    var drop = $('#ar-drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('on'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('on'); }); });
      drop.addEventListener('drop', function (e) { readFiles(e.dataTransfer.files, $('#ar-replace').checked ? 'replace' : 'merge', importDone); });
    }
    on_('#ar-show', function () { $('#ar-text').value = S.exportAll(); $('#ar-text').select(); try { if (navigator.clipboard) navigator.clipboard.writeText($('#ar-text').value); } catch (e) { /* si può copiare a mano */ } S.markExported(); });
    on_('#ar-paste', function () { var r = S.importJSON($('#ar-text').value, $('#ar-replace').checked ? 'replace' : 'merge'); importDone(r.ok ? { ok: r.ids.length, err: [] } : { ok: 0, err: [r.err] }); });
  }

  loadCfg();
  BT.initArchivio = function () {
    renderArchivio();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* facoltativo */ }
    if (cfg.enabled) resume().then(renderArchivio);
  };
  BT.hooks = BT.hooks || {}; BT.hooks.archivio = function () { renderArchivio(); };
})();
