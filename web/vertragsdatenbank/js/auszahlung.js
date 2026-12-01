// ASK Mannersdorf – Vertragsportal: Zusatz-Reiter "Statistik" und "Bestätigung"
// (Browser-Version von StatistikScreen.kt / BestaetigungenScreen.kt der Auszahlung-App).
//
// Dieses Modul klinkt sich in das bestehende Portal ein, ohne app.js zu ändern:
// Für angemeldete Vereins-Benutzer (alle Rollen außer SPIELER) wird über dem
// Inhalt eine Reiterleiste "Verträge | Statistik | Bestätigung" eingeblendet.
// Gleiche Firestore-Sammlung ("auszahlungen") und gleiche Felder wie die App.
import * as daten from './daten.js?v=2026-11-23b';
import {
  getFirestore, collection, doc, getDocs, setDoc, query, where
} from '../vendor/firebase.js';

const SESSION_KEY = 'askVertragsportalSitzung';
const $inhalt = document.getElementById('inhalt');
const $dialoge = document.getElementById('dialoge');

// Gleiche Saison-Monate wie SAISON_MONATE / VERFUEGBARE_SAISONEN in MainViewModel.kt
const SAISON_MONATE = [
  'Jänner2026', 'Februar2026', 'März2026', 'April2026', 'Mai2026',
  'Juni2026', 'Juli2026', 'August2026', 'September2026', 'Oktober2026', 'November2026'
];
const SAISONEN = ['2026-27', 'TEST'];

let db = null;
function firestore() {
  // daten.js hat die Standard-App bereits initialisiert – dieselbe Instanz nutzen.
  if (!db) db = getFirestore();
  return db;
}

// ── Hilfen (gleicher Stil wie app.js) ─────────────────────────────────────
function h(tag, attrs = {}, ...kinder) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kind of kinder.flat(Infinity)) {
    if (kind === null || kind === undefined || kind === false) continue;
    el.append(kind instanceof Node ? kind : document.createTextNode(String(kind)));
  }
  return el;
}
const fehlerText = (e) => (e && e.message) ? e.message : String(e);
let meldungTimer = null;
function meldung(text, fehler = false) {
  const el = document.getElementById('meldung');
  el.textContent = text;
  el.classList.toggle('fehler-meldung', fehler);
  el.classList.add('sichtbar');
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => el.classList.remove('sichtbar'), fehler ? 6000 : 3000);
}
function dialog(titel, inhalt, knoepfe = [], { breit = false } = {}) {
  const hg = h('div', { class: 'dialog-hg' });
  const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', style: breit ? 'max-width:640px' : null },
    h('h3', {}, titel), inhalt, h('div', { class: 'knopfreihe' }, knoepfe));
  hg.append(box);
  hg.addEventListener('click', (e) => { if (e.target === hg) schliessen(); });
  function schliessen() { hg.remove(); }
  $dialoge.append(hg);
  return { schliessen, box };
}
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Zahlen wie ZahlenFormat.kt ("1.000,50" <-> 1000.5)
function parseZahl(t) {
  if (t === null || t === undefined) return null;
  const s = String(t).trim().replace(/€/g, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
function formatZahl(n) {
  const neg = n < 0;
  const cents = Math.round(Math.abs(n) * 100);
  const ganz = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}${ganz},${String(cents % 100).padStart(2, '0')}`;
}
const euro = (n) => `€ ${formatZahl(n)}`;
const jahrAusMonat = (m) => (/(20\d{2})/.exec(m || '') || [])[1] || '';
const monatOhneJahr = (m) => (String(m || '').replace(/20\d{2}/g, '').trim() || m);

// ── Sitzung / Reiter ──────────────────────────────────────────────────────
function sitzung() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { return null; }
}
const istVerein = () => { const b = sitzung(); return !!b && b.rolle !== 'SPIELER'; };

let eigeneAnsicht = null; // 'statistik' | 'bestaetigung' | null (= Verträge aus app.js)

function reiterLeiste() {
  const aktiv = eigeneAnsicht || 'vertraege';
  const r = (key, label, fn) => h('button', {
    type: 'button', class: `reiter${aktiv === key ? ' aktiv' : ''}`, 'aria-current': aktiv === key ? 'page' : null, onclick: fn
  }, label);
  return h('nav', { class: 'reiterleiste', 'data-auszahlung': '1' },
    r('vertraege', 'Verträge', () => { eigeneAnsicht = null; location.reload(); }),
    r('statistik', 'Statistik', zeigeStatistik),
    r('bestaetigung', 'Bestätigung', zeigeBestaetigungen));
}

function zeige(...kinder) {
  $inhalt.replaceChildren(reiterLeiste(), h('div', { 'data-auszahlung-ansicht': '1' },
    ...kinder.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false)));
  window.scrollTo(0, 0);
}
const laden = () => zeige(h('div', { class: 'laden' }, 'Wird geladen …'));

// Fügt die Reiterleiste ein, sobald app.js etwas in #inhalt rendert.
function leisteSicherstellen() {
  if (!istVerein()) { eigeneAnsicht = null; return; }
  const ersteKind = $inhalt.firstElementChild;
  if (ersteKind && ersteKind.dataset && ersteKind.dataset.auszahlung) return;
  if (ersteKind && ersteKind.classList.contains('laden')) return; // Ladeanzeige: abwarten
  if (!$inhalt.querySelector('[data-auszahlung-ansicht]')) eigeneAnsicht = null;
  $inhalt.prepend(reiterLeiste());
}
new MutationObserver(leisteSicherstellen).observe($inhalt, { childList: true });

// ── Daten ─────────────────────────────────────────────────────────────────
const zuBestaetigung = (d) => ({
  id: d.id,
  monat: d.get('monat') || '',
  saison: d.get('saison') || '',
  spielerName: d.get('spielerName') || '',
  fixum: d.get('fixum') || '',
  punkte: d.get('punkte') || '',
  abzugSonstiges: d.get('abzugSonstiges') || '',
  abzugMasseur: d.get('abzugMasseur') || '',
  korrektur: d.get('korrektur') || '0',
  bemerkung: d.get('bemerkung') || '',
  betragErhalten: d.get('betragErhalten') || '',
  unterschriftUrl: d.get('unterschriftUrl') || '',
  erstelltAm: d.get('erstelltAm') || '',
  serverZeitstempel: Number(d.get('serverZeitstempel')) || 0,
  geloeschtAm: d.get('geloeschtAm') ?? null
});

async function alleBestaetigungen() {
  await daten.stelleSicherAngemeldet();
  const erg = await getDocs(collection(firestore(), 'auszahlungen'));
  return erg.docs.map(zuBestaetigung)
    .filter((b) => b.geloeschtAm === null || b.geloeschtAm === undefined)
    .sort((a, b) => b.serverZeitstempel - a.serverZeitstempel);
}

async function bestaetigungenFuer(name) {
  await daten.stelleSicherAngemeldet();
  const erg = await getDocs(query(collection(firestore(), 'auszahlungen'), where('spielerName', '==', name)));
  return erg.docs.map(zuBestaetigung).filter((b) => b.geloeschtAm === null || b.geloeschtAm === undefined);
}

/** Wie loescheBestaetigung() in der App: nur in den Papierkorb (40 Tage). */
async function inPapierkorb(id) {
  await daten.stelleSicherAngemeldet();
  await setDoc(doc(firestore(), 'auszahlungen', id), { geloeschtAm: Date.now() }, { merge: true });
}

const gehoertZurSaison = (b, saison) => b.saison === saison || (!b.saison && SAISON_MONATE.includes(b.monat));
const monatsSumme = (liste, monat) => {
  const treffer = liste.filter((b) => b.monat.trim().toLowerCase() === monat.toLowerCase());
  return treffer.length ? treffer.reduce((s, b) => s + (parseZahl(b.betragErhalten) || 0), 0) : null;
};

// ══════════════════════════════════════════════════════════════════════════
// STATISTIK
// ══════════════════════════════════════════════════════════════════════════
const statistikZustand = { name: '', saison: SAISONEN[0], monate: new Set(SAISON_MONATE) };

async function zeigeStatistik() {
  if (!istVerein()) return;
  eigeneAnsicht = 'statistik';
  laden();
  let alle;
  try { alle = await alleBestaetigungen(); } catch (e) {
    zeige(h('div', { class: 'hinweis gesperrt' }, `Daten konnten nicht geladen werden: ${fehlerText(e)}`));
    return;
  }
  const namen = [...new Set(alle.map((b) => b.spielerName.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  const z = statistikZustand;

  const nameWahl = h('select', { id: 'st-name' },
    h('option', { value: '' }, '– Alle Personen (Übersicht) –'),
    namen.map((n) => h('option', { value: n, selected: z.name === n }, n)));
  const saisonWahl = h('select', { id: 'st-saison' }, SAISONEN.map((s) => h('option', { value: s, selected: z.saison === s }, s)));
  const chips = h('div', { class: 'chips' });
  const ergebnis = h('div');

  function zeichneChips() {
    const alleAn = z.monate.size === SAISON_MONATE.length;
    chips.replaceChildren(
      h('button', { type: 'button', class: `chip${alleAn ? ' aktiv' : ''}`, onclick: () => { z.monate = new Set(alleAn ? [] : SAISON_MONATE); neu(); } }, alleAn ? 'Keinen Monat' : 'Alle Monate'),
      ...SAISON_MONATE.map((m) => h('button', {
        type: 'button', class: `chip${z.monate.has(m) ? ' aktiv' : ''}`,
        onclick: () => { z.monate.has(m) ? z.monate.delete(m) : z.monate.add(m); neu(); }
      }, monatOhneJahr(m))));
  }

  function zeichneErgebnis() {
    const monate = SAISON_MONATE.filter((m) => z.monate.has(m));
    const inSaison = alle.filter((b) => gehoertZurSaison(b, z.saison));
    if (!monate.length) { ergebnis.replaceChildren(h('p', { class: 'leer' }, 'Bitte mindestens einen Monat wählen.')); return; }

    if (z.name) {
      const liste = inSaison.filter((b) => b.spielerName.trim() === z.name);
      let gesamt = 0;
      const zeilen = monate.map((m) => {
        const s = monatsSumme(liste, m);
        if (s !== null) gesamt += s;
        return h('tr', {}, h('td', {}, monatOhneJahr(m)), h('td', { class: `betrag${s === null ? ' leer-wert' : ''}` }, s === null ? '–' : euro(s)));
      });
      ergebnis.replaceChildren(h('div', { class: 'karte' },
        h('div', { class: 'titel', style: 'margin-bottom:.5rem' }, z.name),
        h('table', { class: 'tabelle' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Monat'), h('th', { class: 'betrag' }, 'Betrag'))),
          h('tbody', {}, zeilen),
          h('tfoot', {}, h('tr', {}, h('td', {}, 'Gesamt'), h('td', { class: 'betrag' }, euro(gesamt)))))));
      return;
    }

    // Übersicht: alle Personen, Summe über die gewählten Monate
    const proPerson = new Map();
    for (const b of inSaison) {
      if (!monate.some((m) => b.monat.trim().toLowerCase() === m.toLowerCase())) continue;
      const n = b.spielerName.trim();
      const e = proPerson.get(n) || { summe: 0, anzahl: 0 };
      e.summe += parseZahl(b.betragErhalten) || 0;
      e.anzahl++;
      proPerson.set(n, e);
    }
    const reihen = [...proPerson.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de'));
    const gesamt = reihen.reduce((s, [, e]) => s + e.summe, 0);
    ergebnis.replaceChildren(reihen.length ? h('div', { class: 'karte' },
      h('table', { class: 'tabelle' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', { class: 'zahl' }, 'Bestät.'), h('th', { class: 'betrag' }, 'Summe'))),
        h('tbody', {}, reihen.map(([n, e]) => h('tr', { class: 'klickbar', onclick: () => { z.name = n; nameWahl.value = n; neu(); } },
          h('td', {}, n), h('td', { class: 'zahl' }, e.anzahl), h('td', { class: 'betrag' }, euro(e.summe))))),
        h('tfoot', {}, h('tr', {}, h('td', {}, 'Gesamt'), h('td', { class: 'zahl' }, reihen.reduce((s, [, e]) => s + e.anzahl, 0)), h('td', { class: 'betrag' }, euro(gesamt))))))
      : h('p', { class: 'leer' }, 'Keine Bestätigungen für diese Auswahl.'));
  }

  function neu() { zeichneChips(); zeichneErgebnis(); }
  nameWahl.addEventListener('change', () => { z.name = nameWahl.value; neu(); });
  saisonWahl.addEventListener('change', () => { z.saison = saisonWahl.value; neu(); });
  neu();

  zeige(
    h('div', { class: 'titelzeile' }, h('h1', {}, 'Statistik'),
      h('button', { class: 'knopf klein hell', type: 'button', onclick: zeigeStatistik }, 'Aktualisieren')),
    h('div', { class: 'zwei' },
      h('div', { class: 'feld' }, h('label', { for: 'st-name' }, 'Name'), nameWahl),
      h('div', { class: 'feld' }, h('label', { for: 'st-saison' }, 'Saison'), saisonWahl)),
    h('div', { class: 'feld' }, h('label', {}, 'Monate')),
    chips,
    ergebnis
  );
}

// ══════════════════════════════════════════════════════════════════════════
// BESTÄTIGUNGEN
// ══════════════════════════════════════════════════════════════════════════
const filterZustand = { name: '', jahr: '', monat: '' };

async function zeigeBestaetigungen() {
  if (!istVerein()) return;
  eigeneAnsicht = 'bestaetigung';
  laden();
  let alle;
  try { alle = await alleBestaetigungen(); } catch (e) {
    zeige(h('div', { class: 'hinweis gesperrt' }, `Bestätigungen konnten nicht geladen werden: ${fehlerText(e)}`));
    return;
  }
  const f = filterZustand;
  const jahre = [...new Set(alle.map((b) => jahrAusMonat(b.monat)).filter(Boolean))].sort();
  const monate = [...new Set(alle.map((b) => monatOhneJahr(b.monat)).filter(Boolean))]
    .sort((a, b) => {
      const ia = SAISON_MONATE.findIndex((m) => monatOhneJahr(m) === a);
      const ib = SAISON_MONATE.findIndex((m) => monatOhneJahr(m) === b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'de');
    });

  const suche = h('input', { type: 'search', placeholder: 'Nach Name filtern …', 'aria-label': 'Nach Name filtern', value: f.name });
  const jahrWahl = h('select', { id: 'b-jahr' }, h('option', { value: '' }, 'Alle'), jahre.map((j) => h('option', { value: j, selected: f.jahr === j }, j)));
  const monatWahl = h('select', { id: 'b-monat' }, h('option', { value: '' }, 'Alle'), monate.map((m) => h('option', { value: m, selected: f.monat === m }, m)));
  const info = h('div', { class: 'unter', style: 'color:var(--grau);margin:.25rem 0 .5rem' });
  const liste = h('div');
  let gefiltert = [];

  function fuelle() {
    f.name = suche.value; f.jahr = jahrWahl.value; f.monat = monatWahl.value;
    const q = f.name.trim().toLowerCase();
    gefiltert = alle.filter((b) => (!q || b.spielerName.toLowerCase().includes(q)) &&
      (!f.jahr || jahrAusMonat(b.monat) === f.jahr) &&
      (!f.monat || monatOhneJahr(b.monat) === f.monat));
    const summe = gefiltert.reduce((s, b) => s + (parseZahl(b.betragErhalten) || 0), 0);
    info.textContent = `${gefiltert.length} Bestätigung${gefiltert.length === 1 ? '' : 'en'} · Summe ${euro(summe)}`;
    liste.replaceChildren(...(gefiltert.length ? gefiltert.map((b) => h('div', {
      class: 'karte klickbar', role: 'button', tabindex: '0', onclick: () => detailDialog(b),
      onkeydown: (e) => { if (e.key === 'Enter') detailDialog(b); }
    },
    h('span', { class: 'symbol' }, '🧾'),
    h('div', { class: 'haupt' },
      h('div', { class: 'titel' }, b.spielerName),
      h('div', { class: 'unter' }, `Monat: ${b.monat}  ·  Betrag: € ${b.betragErhalten}`),
      h('div', { class: 'unter' }, b.erstelltAm)),
    h('span', { 'aria-hidden': 'true' }, '›'))) : [h('p', { class: 'leer' }, alle.length ? 'Keine Bestätigungen für diesen Filter gefunden.' : 'Noch keine gespeicherten Bestätigungen.')]));
  }
  suche.addEventListener('input', fuelle);
  jahrWahl.addEventListener('change', fuelle);
  monatWahl.addEventListener('change', fuelle);
  fuelle();

  zeige(
    h('div', { class: 'titelzeile' }, h('h1', {}, 'Bestätigungen'),
      h('div', { class: 'knopfreihe', style: 'margin:0' },
        h('button', { class: 'knopf klein hell', type: 'button', onclick: () => csvExport(gefiltert) }, 'Excel/CSV'),
        h('button', { class: 'knopf klein hell', type: 'button', onclick: zeigeBestaetigungen }, 'Aktualisieren'))),
    h('div', { class: 'feld' }, suche),
    h('div', { class: 'zwei' },
      h('div', { class: 'feld' }, h('label', { for: 'b-jahr' }, 'Jahr'), jahrWahl),
      h('div', { class: 'feld' }, h('label', { for: 'b-monat' }, 'Monat'), monatWahl)),
    info,
    liste
  );
}

const DETAIL_FELDER = [
  ['Monat', (b) => b.monat],
  ['Fixum', (b) => b.fixum],
  ['Punkte', (b) => b.punkte],
  ['Abzug Masseur', (b) => b.abzugMasseur],
  ['Abzug Sonstiges', (b) => b.abzugSonstiges],
  ['Korrektur', (b) => b.korrektur],
  ['Ausbezahlter Betrag', (b) => `€ ${b.betragErhalten}`],
  ['Bemerkung', (b) => b.bemerkung || '-'],
  ['Erstellt am', (b) => b.erstelltAm]
];

function detailDialog(b) {
  const d = dialog(b.spielerName, h('div', {},
    h('table', { class: 'tabelle detail' }, h('tbody', {},
      DETAIL_FELDER.filter(([l, fn]) => l !== 'Bemerkung' || b.bemerkung).map(([l, fn]) => h('tr', {}, h('td', {}, l), h('td', {}, fn(b)))))),
    h('div', { class: 'titel', style: 'margin:.75rem 0 .25rem;font-weight:700' }, 'Unterschrift:'),
    b.unterschriftUrl
      ? h('img', { class: 'unterschrift-bild', src: b.unterschriftUrl, alt: 'Unterschrift' })
      : h('p', { class: 'leer' }, '(keine Unterschrift gespeichert)')
  ), [
    h('button', { class: 'knopf rot', type: 'button', style: 'margin-right:auto', onclick: () => { d.schliessen(); loeschen(b); } }, 'Löschen'),
    h('button', { class: 'knopf hell', type: 'button', onclick: () => d.schliessen() }, 'Schließen'),
    h('button', { class: 'knopf', type: 'button', onclick: () => drucken(b) }, 'Drucken / PDF')
  ], { breit: true });
}

/** Druckansicht im Layout von PdfErsteller.kt – im Druckdialog "Als PDF speichern" wählen. */
function drucken(b) {
  const zeilen = DETAIL_FELDER.map(([l, fn]) => `<tr><th>${esc(l)}:</th><td>${esc(fn(b))}</td></tr>`).join('');
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8">
<title>Auszahlung_${esc(b.spielerName)}_${esc(b.monat)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; }
  h1 { font-size: 20pt; margin: 0 0 18pt; }
  table { border-collapse: collapse; font-size: 13pt; }
  th { text-align: left; padding: 4pt 24pt 4pt 0; white-space: nowrap; }
  td { padding: 4pt 0; }
  .u { margin-top: 24pt; font-weight: bold; font-size: 13pt; }
  img { width: 260pt; margin-top: 6pt; }
</style></head><body>
<h1>ASK Mannersdorf – Auszahlungsbestätigung</h1>
<table><tr><th>Spieler:</th><td>${esc(b.spielerName)}</td></tr>${zeilen}</table>
<div class="u">Unterschrift (Betrag erhalten):</div>
${b.unterschriftUrl ? `<img src="${esc(b.unterschriftUrl)}" alt="">` : '<p>(keine Unterschrift geladen)</p>'}
<script>
  const los = () => setTimeout(() => window.print(), 150);
  const img = document.querySelector('img');
  if (img && !img.complete) { img.onload = los; img.onerror = los; } else los();
<\/script></body></html>`;
  const fenster = window.open('', '_blank');
  if (!fenster) { meldung('Bitte Popups für diese Seite erlauben.', true); return; }
  fenster.document.open();
  fenster.document.write(html);
  fenster.document.close();
}

function loeschen(b) {
  const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: 'PIN zum Bestätigen' });
  const los = h('button', { class: 'knopf rot', type: 'button', disabled: true }, 'Löschen');
  pin.addEventListener('input', async () => { los.disabled = !(await daten.pinKorrekt(pin.value)); });
  const d = dialog('Bestätigung löschen?', h('div', {},
    h('p', {}, `${b.spielerName} – ${b.monat} wirklich löschen?`),
    h('p', { class: 'klein-text' }, 'Liegt danach noch 40 Tage im Papierkorb, bevor sie endgültig entfernt wird.'),
    h('div', { class: 'feld' }, pin)
  ), [h('button', { class: 'knopf hell', type: 'button', onclick: () => d.schliessen() }, 'Abbrechen'), los]);
  los.addEventListener('click', async () => {
    los.disabled = true;
    try { await inPapierkorb(b.id); d.schliessen(); meldung('Bestätigung gelöscht'); zeigeBestaetigungen(); } catch (e) { meldung(fehlerText(e), true); los.disabled = false; }
  });
  setTimeout(() => pin.focus(), 50);
}

function csvExport(liste) {
  if (!liste.length) { meldung('Keine Einträge zum Exportieren.', true); return; }
  const kopf = ['Name', 'Monat', 'Fixum', 'Punkte', 'Abzug Masseur', 'Abzug Sonstiges', 'Korrektur', 'Ausbezahlt', 'Bemerkung', 'Erstellt am'];
  const feld = (t) => `"${String(t ?? '').replace(/"/g, '""')}"`;
  const zeilen = liste.map((b) => [b.spielerName, b.monat, b.fixum, b.punkte, b.abzugMasseur, b.abzugSonstiges, b.korrektur, b.betragErhalten, b.bemerkung, b.erstelltAm].map(feld).join(';'));
  const blob = new Blob(['﻿' + [kopf.map(feld).join(';'), ...zeilen].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `Bestaetigungen_${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
}

// Erste Darstellung (falls app.js schon gerendert hat)
leisteSicherstellen();
