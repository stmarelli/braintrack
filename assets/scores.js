/* BrainTrack: punteggi guidati (RASS, CPOT, GCS, Hunt-Hess, WFNS, Fisher modificato, Marshall, Rotterdam, ICH score, ASPECTS).
   Per ogni scala: definizioni riassunte dalle fonti, scelta a un clic, totale calcolato e pulsante per riportare il valore nel campo.
   I link a immagini ed esempi sono indirizzi individuati con una ricerca web e si aprono nel browser: non sono verificati in automatico. */
(function () {
  var BT = window.BT;
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function R(id, label, opts) { return { id: id, label: label, kind: 'radio', opts: opts }; }
  function K(id, label, desc) { return { id: id, label: label, kind: 'check', desc: desc || '' }; }
  var plus = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v); };
  var DEF = {};

  DEF.rass = { name: 'RASS · Richmond Agitation-Sedation Scale', refs: ['sessler2002', 'devlin2018'],
    how: 'Osserva il paziente. Se non è vigile e calmo, chiamalo per nome e digli di aprire gli occhi e guardarti. Se non risponde, stimolalo fisicamente (scuoti la spalla, sfrega lo sterno). Scegli il livello che descrive la risposta migliore. Procedura riassunta: per il testo originale vedi i riferimenti.',
    fields: [R('v', 'Livello', [[4, '+4 · Combattivo', 'Apertamente combattivo o violento: pericolo immediato per il personale'], [3, '+3 · Molto agitato', 'Tira o rimuove tubi o cateteri; aggressivo verso il personale'], [2, '+2 · Agitato', 'Movimenti frequenti senza scopo; asincronia con il ventilatore'], [1, '+1 · Irrequieto', 'Ansioso o apprensivo, senza movimenti aggressivi o vigorosi'], [0, '0 · Vigile e calmo', ''],
      [-1, '−1 · Assonnato', 'Non del tutto vigile, ma si sveglia alla voce con contatto visivo per più di 10 secondi'], [-2, '−2 · Sedazione leggera', 'Si sveglia brevemente alla voce con contatto visivo, per meno di 10 secondi'], [-3, '−3 · Sedazione moderata', 'Movimento o apertura degli occhi alla voce, ma senza contatto visivo'], [-4, '−4 · Sedazione profonda', 'Nessuna risposta alla voce, ma movimento o apertura degli occhi alla stimolazione fisica'], [-5, '−5 · Non risvegliabile', 'Nessuna risposta né alla voce né alla stimolazione fisica']])],
    calc: function (s) { if (s.v === undefined) return null; return { score: plus(s.v), note: 'RASS ' + plus(s.v) + '. L\'obiettivo di sedazione dipende dal protocollo di reparto.', apply: { 'f-rass': s.v } }; },
    links: [['Scala originale (Virginia Commonwealth University)', 'https://techtransfer.research.vcu.edu/technologies/biomedical/richmond-agitation-sedation-scale-rass.html']] };

  DEF.cpot = { name: 'CPOT · Critical-Care Pain Observation Tool', refs: ['gelinas2006', 'gelinas2009', 'marques2022', 'devlin2018'],
    how: 'Osserva il paziente a riposo e durante una manovra. Valuta il comportamento: viso, movimenti, tensione muscolare (con flessione-estensione passiva del braccio), adattamento al ventilatore se intubato oppure vocalizzazione se estubato.',
    fields: [R('f', 'Espressione del viso', [[0, '0 · Rilassato, neutro', 'Nessuna tensione visibile'], [1, '1 · Teso', 'Sopracciglia abbassate, occhi serrati, contrazione dei muscoli del viso'], [2, '2 · Smorfia', 'Tutti i segni precedenti con palpebre chiuse con forza']]),
      R('m', 'Movimenti del corpo', [[0, '0 · Assenti o posizione normale', 'Non si muove, oppure posizione normale'], [1, '1 · Protezione', 'Movimenti lenti e cauti, tocca o sfrega la sede del dolore, cerca attenzione'], [2, '2 · Irrequietezza o agitazione', 'Tira il tubo, cerca di alzarsi, colpisce il personale, scende dal letto']]),
      R('t', 'Tensione muscolare', [[0, '0 · Rilassato', 'Nessuna resistenza ai movimenti passivi'], [1, '1 · Teso, rigido', 'Resistenza ai movimenti passivi'], [2, '2 · Molto teso o rigido', 'Forte resistenza, impossibile completare il movimento']]),
      R('r', 'Ventilatore (intubato) o voce (estubato)', [[0, '0 · Tollera / parla normalmente', 'Intubato: tollera il ventilatore o i movimenti · Estubato: parla con tono normale o non emette suoni'], [1, '1 · Tossisce ma tollera / sospira, geme', 'Intubato: tossisce ma tollera · Estubato: sospira o geme'], [2, '2 · Lotta con il ventilatore / grida, singhiozza', 'Intubato: lotta con il ventilatore · Estubato: grida o singhiozza']])],
    calc: function (s) { if (['f', 'm', 't', 'r'].some(function (k) { return s[k] === undefined; })) return null; var t = s.f + s.m + s.t + s.r; return { score: t, note: 'CPOT ' + t + ' su 8. ' + (t > 2 ? 'Sopra il cut-off di 2: indica dolore.' : 'Fino a 2: dolore improbabile secondo il cut-off > 2.'), apply: { 'f-cpot': t } }; },
    links: [['Calcolatore e descrittori (MDCalc)', 'https://www.mdcalc.com/calc/2144/critical-care-pain-observation-tool-cpot']] };

  DEF.gcs = { name: 'GCS · Glasgow Coma Scale', refs: ['teasdale1974', 'teasdale2014', 'brennan2018'],
    how: 'Registra la migliore risposta in ciascuna delle tre componenti. Se il paziente è intubato la risposta verbale non è valutabile: si scrive V = 1T. Il GCS-P si ottiene togliendo al totale il numero di pupille non reattive.',
    fields: [R('e', 'Apertura degli occhi (E)', [[4, '4 · Spontanea', ''], [3, '3 · Al comando verbale', ''], [2, '2 · Al dolore', ''], [1, '1 · Nessuna', '']]),
      K('tube', 'Intubato o verbale non valutabile (V = 1T)'),
      R('v', 'Risposta verbale (V)', [[5, '5 · Orientato', ''], [4, '4 · Confuso', ''], [3, '3 · Parole inappropriate', ''], [2, '2 · Suoni incomprensibili', ''], [1, '1 · Nessuna', '']]),
      R('m', 'Risposta motoria (M)', [[6, '6 · Obbedisce ai comandi', ''], [5, '5 · Localizza il dolore', ''], [4, '4 · Retrae (flessione normale)', ''], [3, '3 · Flessione anomala (decorticazione)', ''], [2, '2 · Estensione (decerebrazione)', ''], [1, '1 · Nessuna', '']])],
    calc: function (s) {
      var v = s.tube ? 1 : s.v; if (s.e === undefined || s.m === undefined || v === undefined) return null;
      var t = s.e + v + s.m, cls = t <= 8 ? 'grave (3–8)' : t <= 12 ? 'moderato (9–12)' : 'lieve (13–15)';
      return { score: s.tube ? t + 'T' : t, note: 'E' + s.e + ' V' + (s.tube ? 'T' : v) + ' M' + s.m + ' = ' + t + (s.tube ? 'T' : '') + ': ' + cls + ' (classi convenzionali).', apply: { 'f-e': s.e, 'f-v': v, 'f-m': s.m, 'f-tube': !!s.tube, 'a-e': s.e, 'a-v': v, 'a-m': s.m, 'a-tube': !!s.tube } };
    },
    links: [['Sito ufficiale del Glasgow Coma Scale', 'https://www.glasgowcomascale.org'], ['Calcolatore (MDCalc)', 'https://www.mdcalc.com/calc/64/glasgow-coma-scale-score-gcs']] };

  DEF.hh = { name: 'Hunt-Hess · emorragia subaracnoidea', refs: ['hunt1968', 'hoh2023'],
    how: 'Grado clinico alla presentazione. Scegli la descrizione che meglio corrisponde.',
    fields: [R('v', 'Grado', [[1, 'Grado 1', 'Asintomatico, oppure cefalea lieve con lieve rigidità nucale'], [2, 'Grado 2', 'Cefalea moderata o severa, rigidità nucale, nessun deficit tranne la paralisi dei nervi cranici'], [3, 'Grado 3', 'Sonnolenza, confusione o lieve deficit focale'], [4, 'Grado 4', 'Stupor, emiparesi moderata o severa, eventuale rigidità decerebrata precoce'], [5, 'Grado 5', 'Coma profondo, rigidità decerebrata, moribondo']])],
    calc: function (s) { return s.v === undefined ? null : { score: s.v, note: 'Hunt-Hess ' + s.v + ' su 5.', apply: { 'a-hh': s.v } }; },
    links: [['Descrizione e immagini (Radiopaedia)', 'https://radiopaedia.org/articles/hunt-and-hess-grading-system'], ['Descrizione (LITFL)', 'https://litfl.com/hunt-hess-scale/']] };

  DEF.wfns = { name: 'WFNS · emorragia subaracnoidea', refs: ['wfns1988', 'hoh2023'],
    how: 'Si basa sul GCS e, per GCS 13–14, sulla presenza di un deficit motorio focale.',
    fields: [R('g', 'GCS', [['15', 'GCS 15', ''], ['13', 'GCS 13–14', ''], ['7', 'GCS 7–12', ''], ['3', 'GCS 3–6', '']]), R('d', 'Deficit focale (solo con GCS 13–14)', [['no', 'Assente', ''], ['si', 'Presente', '']])],
    calc: function (s) {
      if (s.g === undefined) return null; var g = { '15': 1, '7': 4, '3': 5 }[s.g];
      if (s.g === '13') { if (s.d === undefined) return null; g = s.d === 'si' ? 3 : 2; }
      return { score: g, note: 'WFNS ' + g + ' su 5.', apply: { 'a-wfns': g } };
    },
    links: [['Descrizione e immagini (Radiopaedia)', 'https://radiopaedia.org/articles/wfns-grading-system']] };

  DEF.mfisher = { name: 'Scala di Fisher modificata · TC', refs: ['frontera2006', 'fisher1980', 'hoh2023'],
    how: 'Alla TC senza mezzo di contrasto valuta lo spessore del sangue subaracnoideo e la presenza di sangue intraventricolare. Il rischio di vasospasmo sintomatico cresce con il grado.',
    fields: [R('s', 'Sangue subaracnoideo', [['n', 'Assente', ''], ['t', 'Sottile', 'Meno di 1 mm di spessore'], ['k', 'Spesso', '1 mm o più: riempie completamente almeno una cisterna o una scissura']]),
      R('i', 'Sangue intraventricolare (IVH)', [['no', 'Assente', ''], ['si', 'Presente', 'Nello studio originale: in entrambi i ventricoli laterali. Alcune fonti contano qualsiasi IVH: segui la convenzione del reparto']])],
    calc: function (s) {
      if (s.s === undefined || s.i === undefined) return null;
      if (s.s === 'n') return s.i === 'no' ? { score: 0, note: 'Fisher modificato 0: nessun sangue subaracnoideo né intraventricolare.', apply: { 'a-mfisher': 0 } } : { score: '–', note: 'Sangue intraventricolare senza sangue subaracnoideo: combinazione non prevista dalla scala.', apply: null };
      var g = { t: { no: 1, si: 2 }, k: { no: 3, si: 4 } }[s.s][s.i];
      return { score: g, note: 'Fisher modificato ' + g + ' su 4.', apply: { 'a-mfisher': g } };
    },
    links: [['Calcolatore (MDCalc)', 'https://www.mdcalc.com/calc/3837'], ['Descrizione e immagini TC (Radiopaedia)', 'https://radiopaedia.org/articles/modified-fisher-scale'], ['Scala di Fisher originale (Radiopaedia)', 'https://radiopaedia.org/articles/fisher-scale']] };

  DEF.marshall = { name: 'Classificazione di Marshall · TC nel trauma cranico', refs: ['marshall1992', 'maas2005'],
    how: 'Alla prima TC valuta cisterne basali, spostamento della linea mediana e lesioni espansive. Scegli la categoria.',
    fields: [R('v', 'Categoria', [[1, 'I · Nessuna patologia visibile', 'TC senza patologia intracranica visibile'], [2, 'II', 'Cisterne presenti, spostamento 0–5 mm e/o lesioni presenti ma nessuna lesione ad alta o mista densità > 25 mL; possono esserci frammenti ossei o corpi estranei'], [3, 'III · Swelling', 'Cisterne compresse o assenti, spostamento 0–5 mm, nessuna lesione > 25 mL'], [4, 'IV · Shift', 'Spostamento della linea mediana > 5 mm, nessuna lesione > 25 mL'], [5, 'V · Lesione evacuata', 'Qualsiasi lesione espansiva evacuata chirurgicamente'], [6, 'VI · Lesione non evacuata', 'Lesione ad alta o mista densità > 25 mL non evacuata chirurgicamente']])],
    calc: function (s) { return s.v === undefined ? null : { score: ['I', 'II', 'III', 'IV', 'V', 'VI'][s.v - 1], note: 'Marshall ' + ['I', 'II', 'III', 'IV', 'V', 'VI'][s.v - 1] + '. Da sola discrimina in modo modesto: vedi anche il Rotterdam CT score.', apply: { 'a-marshall': s.v } }; },
    links: [['Descrizione e immagini TC (Radiopaedia)', 'https://radiopaedia.org/articles/marshall-classification-of-traumatic-brain-injury']] };

  DEF.rotterdam = { name: 'Rotterdam CT score · trauma cranico', refs: ['maas2005', 'marshall1992'],
    how: 'Quattro elementi alla TC, più 1 al totale: cisterne basali, spostamento della linea mediana, lesione epidurale, sangue intraventricolare o SAH traumatica. Il punteggio va da 1 a 6.',
    fields: [R('c', 'Cisterne basali', [[0, 'Normali', '0 punti'], [1, 'Compresse', '1 punto'], [2, 'Assenti', '2 punti']]), K('s', 'Spostamento della linea mediana > 5 mm', '1 punto'), K('e', 'Lesione epidurale presente', 'Se presente vale 0 punti, se assente 1 punto'), K('i', 'Sangue intraventricolare o SAH traumatica', '1 punto')],
    calc: function (s) { if (s.c === undefined) return null; var t = s.c + (s.s ? 1 : 0) + (s.e ? 0 : 1) + (s.i ? 1 : 0) + 1; return { score: t, note: 'Rotterdam ' + t + ' su 6 (cisterne ' + s.c + ', shift ' + (s.s ? 1 : 0) + ', epidurale ' + (s.e ? 0 : 1) + ', IVH/tSAH ' + (s.i ? 1 : 0) + ', più 1).', apply: { 'a-cist': s.c, 'a-shift': !!s.s, 'a-epi': !!s.e, 'a-ivh': !!s.i } }; },
    links: [['Descrizione e immagini TC (Radiopaedia)', 'https://radiopaedia.org/articles/rotterdam-ct-score-of-traumatic-brain-injury']] };

  DEF.ich = { name: 'ICH score · emorragia intracerebrale', refs: ['hemphill2001', 'kothari1996', 'greenberg2022'],
    how: 'Cinque elementi alla presentazione. Il volume si stima con il metodo ABC/2 (A × B × C / 2, in cm³).',
    fields: [R('g', 'GCS', [[2, 'GCS 3–4', '2 punti'], [1, 'GCS 5–12', '1 punto'], [0, 'GCS 13–15', '0 punti']]), K('a', 'Età ≥ 80 anni', '1 punto'), K('v', 'Volume ≥ 30 cm³', '1 punto'), K('i', 'Emorragia intraventricolare', '1 punto'), K('f', 'Sede sottotentoriale', '1 punto')],
    calc: function (s) { if (s.g === undefined) return null; var t = s.g + (s.a ? 1 : 0) + (s.v ? 1 : 0) + (s.i ? 1 : 0) + (s.f ? 1 : 0); return { score: t, note: 'ICH score ' + t + ' su 6. Nello studio originale la mortalità a 30 giorni cresce con il punteggio: tutti i 26 pazienti con 0 sono sopravvissuti, tutti i 6 con 5 sono morti.', apply: { 'a-ichIvh': !!s.i, 'a-ichInfra': !!s.f } }; } };

  var ASP = [['C', 'Nucleo caudato'], ['L', 'Nucleo lenticolare'], ['IC', 'Capsula interna'], ['I', 'Ribbon insulare'], ['M1', 'Corteccia ACM anteriore'], ['M2', 'Corteccia ACM laterale al ribbon insulare'], ['M3', 'Corteccia ACM posteriore'], ['M4', 'ACM anteriore, sopra M1'], ['M5', 'ACM laterale, sopra M2'], ['M6', 'ACM posteriore, sopra M3']];
  DEF.aspects = { name: 'ASPECTS · ictus ischemico', refs: ['barber2000'],
    how: 'Alla TC senza mezzo di contrasto parti da 10 e togli 1 punto per ogni regione del territorio dell\'arteria cerebrale media con alterazione ischemica precoce. Conta solo il danno acuto, non gli esiti vecchi.',
    fields: ASP.map(function (r) { return K(r[0], r[0] + ' · ' + r[1]); }),
    calc: function (s) { var n = ASP.filter(function (r) { return s[r[0]]; }).length; return { score: 10 - n, note: 'ASPECTS ' + (10 - n) + ' su 10 (' + n + ' regioni coinvolte).', apply: { 'a-aspects': 10 - n } }; },
    links: [['Calcolatore (MDCalc)', 'https://www.mdcalc.com/alberta-stroke-program-early-ct-score-aspects']] };

  DEF.nihss = { name: 'NIHSS · National Institutes of Health Stroke Scale', refs: ['brott1989'], info: true,
    how: 'La NIHSS ha 11 voci (15 punteggi con le sotto-voci) e va somministrata nell\'ordine previsto. Usa la scheda ufficiale e poi inserisci il totale nel campo NIHSS.',
    fields: [], links: [['Scheda ufficiale NIHSS (NINDS, PDF)', 'https://www.ninds.nih.gov/sites/default/files/2024-05/KnowStroke_NIHStrokeScale_May2024_508c.pdf']] };

  /* ---------- pannello ---------- */
  var cur = null, sel = {};
  function ensureDom() {
    if ($('#scdrawer')) return;
    var o = document.createElement('div'); o.id = 'sc-over'; o.className = 'ev-over'; o.hidden = true;
    var d = document.createElement('aside'); d.id = 'scdrawer'; d.className = 'drawer'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-labelledby', 'sc-title');
    d.innerHTML = '<div class="dh"><div><p class="eyebrow">Come si calcola</p><h3 id="sc-title"></h3></div><button type="button" class="btn" id="sc-close">Chiudi</button></div><div class="db" id="sc-body"></div>';
    document.body.appendChild(o); document.body.appendChild(d);
    o.addEventListener('click', close); $('#sc-close').addEventListener('click', close);
    d.addEventListener('click', onClick); d.addEventListener('change', onChange);
  }
  function result() { var D = DEF[cur]; return (D && D.calc) ? D.calc(sel) : null; }
  function body() {
    var D = DEF[cur], h = '<p class="small" style="margin:12px 0">' + esc(D.how) + '</p>';
    D.fields.forEach(function (f) {
      if (f.kind === 'radio') {
        h += '<div class="sc-f"><p class="sc-fl">' + esc(f.label) + '</p>' + f.opts.map(function (o, i) { return '<button type="button" class="sc-o" data-f="' + f.id + '" data-i="' + i + '" aria-pressed="' + (sel[f.id] !== undefined && String(sel[f.id]) === String(o[0])) + '"><b>' + esc(o[1]) + '</b>' + (o[2] ? '<span>' + esc(o[2]) + '</span>' : '') + '</button>'; }).join('') + '</div>';
      } else {
        h += '<label class="sc-c"><input type="checkbox" data-c="' + f.id + '"' + (sel[f.id] ? ' checked' : '') + '><span><b>' + esc(f.label) + '</b>' + (f.desc ? '<em>' + esc(f.desc) + '</em>' : '') + '</span></label>';
      }
    });
    var r = result();
    if (!D.info) h += '<div class="sc-res' + (r ? ' on' : '') + '" id="sc-res">' + (r ? '<span class="sc-sc">' + esc(r.score) + '</span><span>' + esc(r.note) + '</span>' : '<span>Completa le voci per vedere il punteggio.</span>') + '</div>' +
      '<div class="f-act"><button type="button" class="btn primary" id="sc-apply"' + (r && r.apply ? '' : ' disabled') + '>Usa questo valore</button><span class="small" id="sc-msg"></span></div>';
    if (D.links && D.links.length) h += '<div class="dsec" style="margin-top:16px"><h4>Immagini ed esempi</h4><ul class="ul">' + D.links.map(function (l) { return '<li><a href="' + l[1] + '" target="_blank" rel="noopener">' + esc(l[0]) + '</a></li>'; }).join('') + '</ul><p class="small">Indirizzi individuati con una ricerca web, da aprire nel browser: non sono verificati in automatico. Se uno non si carica, cerca il nome della scala.</p></div>';
    h += '<div class="dsec" style="margin-top:14px"><h4>Fonti</h4><p class="lr">' + D.refs.map(function (id) { return BT.ui.refA(id); }).join('') + '</p><p class="small">Le definizioni sono riassunte dalle fonti: per il testo originale apri il riferimento.</p></div>';
    return h;
  }
  function paint() { $('#sc-body').innerHTML = body(); }
  function onClick(e) {
    var b = e.target.closest('.sc-o');
    if (b) { var f = DEF[cur].fields.filter(function (x) { return x.id === b.dataset.f; })[0]; sel[f.id] = f.opts[+b.dataset.i][0]; paint(); return; }
    if (e.target.id === 'sc-apply') {
      var r = result(); if (!r || !r.apply) return; var n = 0;
      Object.keys(r.apply).forEach(function (id) {
        var el = document.getElementById(id); if (!el) return; n++;
        if (el.type === 'checkbox') el.checked = !!r.apply[id]; else el.value = r.apply[id];
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      if (n) { close(); } else { $('#sc-msg').textContent = 'Apri prima il modulo in cui inserire il valore (Trend o Ammissione).'; }
    }
  }
  function onChange(e) { var c = e.target.closest('[data-c]'); if (c) { sel[c.dataset.c] = c.checked; paint(); } }
  function open(key) {
    if (!DEF[key]) return; ensureDom(); cur = key; sel = {};
    $('#sc-title').textContent = DEF[key].name; paint();
    $('#scdrawer').hidden = false; $('#sc-over').hidden = false; requestAnimationFrame(function () { $('#scdrawer').classList.add('on'); }); $('#sc-close').focus();
  }
  function close() { var d = $('#scdrawer'); if (!d || d.hidden) return; d.classList.remove('on'); setTimeout(function () { d.hidden = true; $('#sc-over').hidden = true; }, 180); }
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-score]'); if (b) { e.preventDefault(); open(b.dataset.score); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  function btn(key) { return '<button type="button" class="sc-btn" data-score="' + key + '" aria-label="Come si calcola: ' + esc(DEF[key] ? DEF[key].name : key) + '">come si fa</button>'; }

  BT.scores = { DEF: DEF, open: open, close: close, btn: btn, calc: function (key, s) { return DEF[key].calc ? DEF[key].calc(s) : null; } };
})();
