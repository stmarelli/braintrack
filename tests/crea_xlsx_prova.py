#!/usr/bin/env python3
"""Crea tests/cartella-esempio.xlsx: un export INVENTATO nello stesso formato di Margherita3 (prefisso XML «x:», date come numeri
seriali, testi condivisi, due ricoveri), per provare l'importazione dalla cartella clinica senza dati di pazienti veri.
Le scritte «MARKER» servono ai test per verificare che nomi, codici e operatori non finiscano nell'app.
Uso: python3 tests/crea_xlsx_prova.py"""
import zipfile, os
from datetime import datetime
from xml.sax.saxutils import escape

NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
def D(s): return datetime.strptime(s, '%Y-%m-%d %H:%M')
def serial(d): return (d - datetime(1899, 12, 30)).total_seconds() / 86400

# ---------- contenuto inventato ----------
conf = [['Risultati export', None], ['Nome export', 'BrainTrack_parametri'], ['Totale ricoveri individuati', 2]]

par = [  # (parametro, valore ricovero 1, ora, valore ricovero 2)
    ('ACM dx vel media', 120, '2031-05-12 10:00'), ('ACM dx vel diastolica', 80, '2031-05-12 10:00'), ('ACM dx vel sistolica', 180, '2031-05-12 10:00'),
    ('ACM sin vel diastolica', 70, '2031-05-12 10:05'), ('ACM sin vel media', 100, '2031-05-12 10:05'), ('ACM sin vel sistolica', 150, '2031-05-12 10:05'),
    ('GCS M', 'Localizza', '2031-05-12 10:30'), ('GCS O', 'Alla voce', '2031-05-12 10:30'), ('GCS V', 'Parole inappropriate', '2031-05-12 10:30'),
    ('SpO2', 97, '2031-05-12 10:30'), ('NPi dx', 4.2, '2031-05-12 10:00'), ('NPi sx', 3.9, '2031-05-12 10:00'),
    ('RASS valutazione della sedazione', 'Sedazione profonda', '2031-05-12 10:30'), ('BIS', None, None),
    ('DVE progressiva totale giornaliera', 150, '2031-05-12 11:00'), ('Frequenza cardiaca', 70, '2031-05-12 10:30'),
]
head1 = ['#', 'Identificativo M3 - Ricovero', 'Identificativo M3 - Anagrafica', 'Codice cartella', 'Codice anagrafica', 'Sesso', 'Data di nascita', 'Età',
         'Data ingresso ospedale', 'Data ingresso reparto', 'Data dimissione', 'Durata ricovero (in ore)', 'Nome diagnosi principale']
for p, _, _ in par: head1 += ['Data e ora del ultimo parametro ' + p, 'Ultimo parametro ' + p]
def row1(n, cart, birth, ingresso, ore, diag, vals):
    r = [n, 'MARKER-UUID-%d' % n, 'MARKER-ANAG-%d' % n, cart, 'MARKER-COD-%d' % n, 'F', birth, 40, None, ingresso, None, ore, diag]
    for p, v, t in par:
        x = vals.get(p)
        r += [D(x[1]) if x else None, x[0] if x else None]
    return r
vA = {p: (v, t) for p, v, t in par if v is not None}
vB = {'SpO2': (95, '2031-06-01 01:00')}
sint = [head1,
        row1(1, 'MARKER-CARTELLA-1', D('1990-01-01 00:00'), D('2031-05-10 06:00'), 72, 'Emorragia subaracnoidea', vA),
        row1(2, 'MARKER-CARTELLA-2', D('1985-03-03 00:00'), D('2031-06-01 00:00'), 24, 'Trauma cranico', vB)]

labh = ['Identificativo ricovero', 'Codice richiesta', 'Codice esame', 'Esame', 'Tipologia esame', 'Materiale', 'Codice esito', 'Esito', 'Tipologia esito', 'Data e ora', 'Valore numerico', 'Unità di misura', 'Esito microbiologia', 'Valore alternativo']
labs = [labh]
def lab(i, esame, cod, esito, when, val, tip='Numeric'): labs.append([i, 'MARKER-RICH', '50', esame, None, 'Sangue', cod, esito, tip, D(when), val, None, None, None])
GAS = 'aSg-Emogasanalisi (Arteriosa)'
for when, na, glu, hb, po2, pco2 in [('2031-05-10 08:00', 140, 120, 12.1, 95, 38), ('2031-05-10 16:00', 142, 130, 11.8, 100, 33), ('2031-05-10 20:00', 141, 125, 11.7, 98, 32),
                                      ('2031-05-11 08:00', 150, 1100, 11.0, 90, 41), ('2031-05-12 09:00', 147, 110, 10.9, 88, 28)]:
    for cod, nome, v in [('pH', 'Idrogeno (pH)', 7.4), ('Na-Gas', 'Na', na), ('GLUC', 'Glucosio', glu), ('Hb', 'Hb', hb), ('pO2', 'Ossigeno (pO2)', po2), ('pCO2', 'Diossido di carbonio (pCO2)', pco2)]:
        lab(1, GAS, cod, nome, when, v)
lab(1, 'S-Sodio', '21', 'S-Sodio', '2031-05-10 08:00', 144)       # stesso minuto dell'emogas: vale l'emogas
lab(1, 'S-Sodio', '21', 'S-Sodio', '2031-05-11 12:00', 146)
lab(1, 'S-Glucosio', '10', 'S-Glucosio', '2031-05-11 12:00', 135)
lab(1, 'vSg-Emogasanalisi (Venosa)', 'Na-Gas', 'Na', '2031-05-10 10:00', 139)   # venoso: ignorato
lab(1, GAS, 'pCO2', 'Diossido di carbonio (pCO2)', '2031-05-09 23:00', 40)      # prima dell'ingresso: scartato
labs.append([1, 'MARKER-RICH', 'COL', 'Ricerca microrganismi colonizzanti', None, 'tampone', 'COL', 'Colonizzanti', 'Micro', D('2031-05-10 09:00'), None, None, None, None])
lab(2, GAS, 'Na-Gas', 'Na', '2031-06-01 03:00', 138)
lab(2, GAS, 'Na-Gas', 'Na', '2031-06-02 00:00', 139)   # mezzanotte del giorno dopo: l'ultima giornata non si propone per il TIL

rxh = ['Identificativo ricovero', 'Prodotto', 'Principio attivo', 'Antimicrobico', 'Allergia', 'Tipologia', 'Via di somministrazione', 'Data inizio prescrizione', 'Data fine prescrizione',
       'Prescrizione testuale', 'Dose', 'Dose- UdM', 'Totale soluzione (ml)', 'Durata sacca/siringa (s)', 'Durata sacca/siringa (h:m)', 'Velocità', 'Velocità - UdM', 'Velocità in ml/s',
       'Dosaggio', 'Dosaggio - UdM', 'Peso paziente in kg']
rx = [rxh]
def p(i, prod, att, via, a, b, dose, du, dos=None, dosu=None, kg=None, testo='MARKER-TESTO'):
    rx.append([i, prod, att, 'False', 'False', 'Farmacologiche', via, D(a), D(b) if b else None, testo, dose, du, None, None, None, None, None, None, dos, dosu, kg])
INF, BOL = 'Infusione E.V. continua', 'E.V. Bolo'
p(1, None, 'PROPOFOL', INF, '2031-05-10 06:30', '2031-05-11 12:00', 1000, 'mg', 2, 'mg/kg/h', 80)
p(1, None, 'NORADRENALINA', INF, '2031-05-10 07:00', '2031-05-10 22:00', 5, 'mg', 0.1, 'mcg/Kg/min', 80)
p(1, None, 'MANNITOLO', BOL, '2031-05-11 10:00', '2031-05-11 10:00', 100, 'g')
p(1, None, 'MANNITOLO', BOL, '2031-05-12 11:00', '2031-05-12 11:00', 800, 'ml')
p(1, 'SODIO CLORURO 3% FL 250 ML', 'SODIO CLORURO', BOL, '2031-05-10 12:00', '2031-05-10 12:00', 250, 'ml')
p(1, 'SODIO CLORURO 3% FL 500 ML', 'SODIO CLORURO', BOL, '2031-05-11 09:00', '2031-05-11 09:00', 500, 'ml')
p(1, 'SODIO CLORURO 3% FL 500 ML', 'SODIO CLORURO', BOL, '2031-05-11 15:00', '2031-05-11 15:00', 500, 'ml')
p(1, 'RINGER LATTATO*1FL 500ML', 'ACIDO LATTICO/SODIO IDROSSIDO/SODIO CLORURO', BOL, '2031-05-10 14:00', '2031-05-10 14:00', 500, 'ml')
p(1, None, 'FENTANIL', INF, '2031-05-11 12:00', None, 2500, 'mcg', 100, 'mcg/h')
p(1, None, 'UROCHINASI', 'Intratecale', '2031-05-10 17:00', '2031-05-10 17:00', 25000, 'UI')
p(2, None, 'PROPOFOL', INF, '2031-06-01 01:00', '2031-06-01 08:00', 1000, 'mg', 3, 'mg/kg/h', 70)

prh = ['Identificativo ricovero', 'Procedura', 'Tipologia procedura', 'Codice procedura', 'Classificazione codice', 'Procedure aggiuntive', 'Data e ora esecuzione', 'Utente', 'Refertato da']
proc = [prh,
        [1, 'Posizionamento derivazione ventricolare esterna', 'surgical', '02.2', 'ICD9', None, D('2031-05-10 09:00'), 'MARKER-UTENTE', None],
        [1, 'Craniectomia decompressiva', 'surgical', '01.25', 'ICD9', None, D('2031-05-12 14:00'), 'MARKER-UTENTE', None]]

# ---------- scrittura xlsx come fa Margherita3: prefisso x:, percorsi assoluti, BOM nelle relazioni ----------
SHEETS = [('Configurazione', conf), ('Sintesi ricoveri', sint), ('Esami di laboratorio', labs), ('Prescrizioni', rx), ('Procedure', proc)]
sst, idx = [], {}
def si(t):
    if t not in idx: idx[t] = len(sst); sst.append(t)
    return idx[t]
def col(n):
    s = ''
    n += 1
    while n: n, r = divmod(n - 1, 26); s = chr(65 + r) + s
    return s
def sheet_xml(rows):
    out = ['<?xml version="1.0" encoding="utf-8"?><x:worksheet xmlns:x="%s"><x:sheetData>' % NS]
    for i, row in enumerate(rows, 1):
        out.append('<x:row r="%d">' % i)
        for j, v in enumerate(row):
            if v is None: continue
            ref = '%s%d' % (col(j), i)
            if isinstance(v, datetime): out.append('<x:c r="%s" s="2"><x:v>%r</x:v></x:c>' % (ref, serial(v)))
            elif isinstance(v, (int, float)): out.append('<x:c r="%s" s="0"><x:v>%r</x:v></x:c>' % (ref, v))
            else: out.append('<x:c r="%s" s="0" t="s"><x:v>%d</x:v></x:c>' % (ref, si(str(v))))
        out.append('</x:row>')
    out.append('</x:sheetData></x:worksheet>')
    return ''.join(out)
sheets_xml = [sheet_xml(r) for _, r in SHEETS]
wb = ('<?xml version="1.0" encoding="utf-8"?><x:workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:x="%s"><x:sheets>' % NS +
      ''.join('<x:sheet name="%s" sheetId="%d" r:id="rId%d" />' % (escape(n), i + 1, i + 2) for i, (n, _) in enumerate(SHEETS)) + '</x:sheets></x:workbook>')
rels = ('﻿<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        ''.join('<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet%d.xml" Id="rId%d" />' % (i + 1, i + 2) for i in range(len(SHEETS))) +
        '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="/xl/sharedStrings.xml" Id="rId20" />'
        '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="/xl/styles.xml" Id="rId21" /></Relationships>')
styles = ('<?xml version="1.0" encoding="utf-8"?><x:styleSheet xmlns:x="%s"><x:fonts count="1"><x:font /></x:fonts><x:fills count="1"><x:fill><x:patternFill patternType="none" /></x:fill></x:fills><x:borders count="1"><x:border /></x:borders>'
          '<x:cellStyleXfs count="1"><x:xf /></x:cellStyleXfs><x:cellXfs count="3"><x:xf numFmtId="0" /><x:xf numFmtId="0" /><x:xf numFmtId="22" applyNumberFormat="1" /></x:cellXfs></x:styleSheet>' % NS)
sst_xml = '<?xml version="1.0" encoding="utf-8"?><x:sst xmlns:x="%s">' % NS + ''.join('<x:si><x:t>%s</x:t></x:si>' % escape(t) for t in sst) + '</x:sst>'
CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
ctypes = ('<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml" />'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />'
          '<Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml" /><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml" /><Override PartName="/xl/sharedStrings.xml" ContentType="' + CT + 'sharedStrings+xml" />' +
          ''.join('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="%sworksheet+xml" />' % (i + 1, CT) for i in range(len(SHEETS))) + '</Types>')
root_rels = ('<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
             '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/xl/workbook.xml" Id="rId1" /></Relationships>')
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cartella-esempio.xlsx')
with zipfile.ZipFile(out, 'w') as z:
    z.writestr('xl/workbook.xml', wb, zipfile.ZIP_DEFLATED)
    z.writestr('xl/sharedStrings.xml', sst_xml, zipfile.ZIP_DEFLATED)
    z.writestr('xl/styles.xml', styles, zipfile.ZIP_DEFLATED)
    for i, x in enumerate(sheets_xml): z.writestr('xl/worksheets/sheet%d.xml' % (i + 1), x, zipfile.ZIP_DEFLATED)
    z.writestr('_rels/.rels', root_rels, zipfile.ZIP_STORED)
    z.writestr('xl/_rels/workbook.xml.rels', rels, zipfile.ZIP_DEFLATED)
    z.writestr('[Content_Types].xml', ctypes, zipfile.ZIP_DEFLATED)
print('creato', out, os.path.getsize(out), 'byte')
