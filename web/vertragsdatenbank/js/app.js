// ASK Mannersdorf – Vertragsportal (Browser-Version des Vertragsteils der Auszahlung-App)
import * as daten from './daten.js?v=2026-12-18b';
import { erstellePdf } from './pdf.js?v=2026-12-18b';

const SESSION_KEY = 'askVertragsportalSitzung';
const VERSION = '2026-12-18b';
const $inhalt = document.getElementById('inhalt');
const $dialoge = document.getElementById('dialoge');

let benutzer = null; // { id, benutzername, rolle }
const istVerein = () => benutzer && benutzer.rolle !== 'SPIELER';
const istAdmin = () => benutzer && benutzer.rolle === 'ADMINS';

// ── kleine DOM-Hilfe ──────────────────────────────────────────────────────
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
function zeige(...kinder) {
  $inhalt.replaceChildren(...kinder.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  window.scrollTo(0, 0);
}
function laden(text = 'Wird geladen …') {
  zeige(h('div', { class: 'laden' }, text));
}

let meldungTimer = null;
function meldung(text, fehler = false) {
  const el = document.getElementById('meldung');
  el.textContent = text;
  el.classList.toggle('fehler-meldung', fehler);
  el.classList.add('sichtbar');
  clearTimeout(meldungTimer);
  meldungTimer = setTimeout(() => el.classList.remove('sichtbar'), fehler ? 6000 : 3000);
}
const fehlerText = (e) => (e && e.message) ? e.message : String(e);

function jetzt(mitZeit = true) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const datum = `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
  return mitZeit ? `${datum} ${p(d.getHours())}:${p(d.getMinutes())}` : datum;
}
const deZuIso = (t) => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const isoZuDe = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
function formatiereZeitstempel(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return ms || '';
  const d = new Date(n); const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ── Browser-Verlauf (Zurück-Taste blättert eine Seite zurück) ─────────────
// Jede Seite merkt sich ihren Zustand im Verlauf. Die Zurück-Taste von Handy
// oder Browser schließt zuerst einen offenen Dialog, sonst geht sie eine Seite zurück.
let ausVerlauf = false;      // gerade durch Zurück/Vor ausgelöst -> nichts eintragen
let naechsteErsetzen = false; // nächste Seite ersetzt die aktuelle (z. B. nach Login)
let hatUngespeicherteAenderungen = () => false;
function merke(zustand) {
  hatUngespeicherteAenderungen = () => false;
  if (ausVerlauf) return;
  const akt = history.state;
  const gleich = akt && akt.s === zustand.s && akt.name === zustand.name && akt.id === zustand.id && akt.typ === zustand.typ;
  if (gleich) { naechsteErsetzen = false; return; }
  if (!akt || naechsteErsetzen) history.replaceState({ ...zustand, tiefe: akt ? (akt.tiefe || 0) : 0 }, '');
  else history.pushState({ ...zustand, tiefe: (akt.tiefe || 0) + 1 }, '');
  naechsteErsetzen = false;
  aktuellerZustand = history.state;
}
let aktuellerZustand = null;
/** In-App-Zurück-Knopf: nutzt den Browser-Verlauf, falls die Zielseite davor liegt. */
function zurueckZu(zielS, ersatz) {
  const vorher = history.state;
  if (vorher && vorher.tiefe > 0 && vorher.zurueck === zielS) history.back();
  else { naechsteErsetzen = true; ersatz(); }
}
window.addEventListener('popstate', (e) => {
  const offen = $dialoge.querySelectorAll('.dialog-hg');
  if (offen.length && aktuellerZustand) {
    // Zurück-Taste bei offenem Dialog: nur den Dialog schließen und auf der Seite bleiben
    offen.forEach((d) => (d._schliessen ? d._schliessen() : d.remove()));
    history.pushState(aktuellerZustand, '');
    return;
  }
  if (hatUngespeicherteAenderungen() && aktuellerZustand && !confirm('Ungespeicherte Änderungen verwerfen?')) {
    history.pushState(aktuellerZustand, '');
    return;
  }
  const z = e.state;
  aktuellerZustand = z;
  ausVerlauf = true;
  try {
    if (!benutzer || !z || z.s === 'login') start();
    else if (z.s === 'liste' && istVerein()) zeigeSpielerListe();
    else if (z.s === 'benutzer' && istAdmin()) zeigeBenutzerverwaltung();
    else if (z.s === 'spieler' && (istVerein() || z.name === benutzer.benutzername)) zeigeSpieler(z.name);
    else if (z.s === 'formular') zeigeFormular(z.name, z.typ, z.id);
    else start();
  } finally {
    ausVerlauf = false;
  }
});

// ── Sitzung ──────────────────────────────────────────────────────────────
function speichereSitzung(b) {
  try { b ? localStorage.setItem(SESSION_KEY, JSON.stringify(b)) : localStorage.removeItem(SESSION_KEY); } catch (_) { /* privat-Modus */ }
}
function ladeSitzung() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { return null; }
}

function kopfAktualisieren() {
  const kopf = document.getElementById('kopf');
  kopf.hidden = !benutzer;
  document.getElementById('kopf-benutzer').textContent = benutzer ? benutzer.benutzername : '';
}
document.getElementById('abmelden').addEventListener('click', () => {
  benutzer = null;
  speichereSitzung(null);
  kopfAktualisieren();
  naechsteErsetzen = true;
  zeigeLogin();
});

// ── Dialoge ──────────────────────────────────────────────────────────────
function dialog(titel, inhalt, knoepfe = [], { breit = false } = {}) {
  const hg = h('div', { class: 'dialog-hg' });
  const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', style: breit ? 'max-width:640px' : null },
    h('h3', {}, titel), inhalt, h('div', { class: 'knopfreihe' }, knoepfe));
  hg.append(box);
  hg.addEventListener('click', (e) => { if (e.target === hg) schliessen(); });
  function schliessen() { hg.remove(); }
  hg._schliessen = schliessen;
  $dialoge.append(hg);
  return { schliessen, box };
}

function bestaetigeMitPin({ titel, text, knopf = 'Bestätigen', rot = false, mitHaken = false }) {
  return new Promise((ok) => {
    const pin = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'off', placeholder: 'PIN' });
    const haken = h('input', { type: 'checkbox', id: 'pin-haken' });
    const los = h('button', { class: `knopf${rot ? ' rot' : ''}`, type: 'button', disabled: true }, knopf);
    const pruefen = async () => {
      los.disabled = !((await daten.pinKorrekt(pin.value)) && (!mitHaken || haken.checked));
    };
    pin.addEventListener('input', pruefen);
    haken.addEventListener('change', pruefen);
    const d = dialog(titel, h('div', {},
      text instanceof Node ? text : h('p', {}, text),
      h('div', { class: 'feld' }, pin),
      mitHaken ? h('label', { class: 'lesebestaetigung', for: 'pin-haken' }, haken, 'Ja, wirklich löschen') : null
    ), [
      h('button', { class: 'knopf hell', type: 'button', onclick: () => { d.schliessen(); ok(false); } }, 'Abbrechen'),
      los
    ]);
    los.addEventListener('click', () => { d.schliessen(); ok(true); });
    setTimeout(() => pin.focus(), 50);
  });
}

// Unterschriften-Pad (wie SignaturePad.kt: weißer Hintergrund, schwarzer Strich, PNG)
function unterschriftsPad(label) {
  return new Promise((ok) => {
    const canvas = h('canvas');
    const rahmen = h('div', { class: 'pad-rahmen' }, canvas, h('div', { class: 'pad-linie' }));
    let striche = [];
    let aktiv = null;
    const uebernehmen = h('button', { class: 'knopf', type: 'button', disabled: true }, 'Übernehmen');
    const d = dialog(`Unterschrift – ${label}`, h('div', {},
      h('p', {}, 'Bitte mit Finger, Stift oder Maus unterschreiben:'),
      rahmen,
      h('div', { style: 'text-align:right' },
        h('button', { class: 'knopf-text', type: 'button', onclick: () => { striche = []; zeichne(); uebernehmen.disabled = true; } }, 'Löschen'))
    ), [
      h('button', { class: 'knopf hell', type: 'button', onclick: () => { d.schliessen(); ok(null); } }, 'Abbrechen'),
      uebernehmen
    ], { breit: true });

    const ctx = canvas.getContext('2d');
    let dpr = 1;
    function groesse() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      zeichne();
    }
    function zeichne() {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2.5 * dpr;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const s of striche) {
        if (s.length < 2) { if (s.length === 1) { ctx.beginPath(); ctx.arc(s[0][0] * dpr, s[0][1] * dpr, 1.3 * dpr, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill(); ctx.fillStyle = '#fff'; } continue; }
        ctx.beginPath();
        ctx.moveTo(s[0][0] * dpr, s[0][1] * dpr);
        for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0] * dpr, s[i][1] * dpr);
        ctx.stroke();
      }
    }
    const punkt = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      aktiv = [punkt(e)];
      striche.push(aktiv);
      uebernehmen.disabled = false;
      zeichne();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!aktiv) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs) aktiv.push(punkt(ev));
      zeichne();
    });
    const ende = () => { aktiv = null; };
    canvas.addEventListener('pointerup', ende);
    canvas.addEventListener('pointercancel', ende);
    const beiGroesse = () => groesse();
    window.addEventListener('resize', beiGroesse);
    requestAnimationFrame(groesse);

    uebernehmen.addEventListener('click', () => {
      window.removeEventListener('resize', beiGroesse);
      const url = canvas.toDataURL('image/png');
      d.schliessen();
      ok(url);
    });
  });
}

function zeigeQr(url, titel = 'QR-Code zum PDF', hinweis = 'Spieler scannt diesen Code mit der Handy-Kamera und öffnet das PDF direkt.') {
  let svg = '';
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    svg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  } catch (e) {
    svg = '<p class="fehler">QR-Code konnte nicht erstellt werden.</p>';
  }
  const d = dialog(titel, h('div', {},
    h('p', { style: 'text-align:center' }, hinweis),
    h('div', { class: 'qr', html: svg }),
    h('p', { class: 'klein-text' }, url)
  ), [
    h('button', { class: 'knopf hell', type: 'button', onclick: () => kopiere(url) }, 'Link kopieren'),
    h('button', { class: 'knopf', type: 'button', onclick: () => d.schliessen() }, 'Schließen')
  ]);
}

async function kopiere(t) {
  try {
    await navigator.clipboard.writeText(t);
    meldung('Link kopiert');
  } catch (_) {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' }, t);
    document.body.append(ta); ta.select();
    try { document.execCommand('copy'); meldung('Link kopiert'); } catch (_) { meldung('Kopieren nicht möglich', true); }
    ta.remove();
  }
}

// ── Bilder & PDF ──────────────────────────────────────────────────────────
function dataUrlZuBild(dataUrl) {
  return new Promise((ok, fehler) => {
    const img = new Image();
    img.onload = () => ok({ data: dataUrl, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => fehler(new Error('Bild konnte nicht gelesen werden'));
    img.src = dataUrl;
  });
}
async function assetAlsBild(pfad) {
  const r = await fetch(pfad);
  if (!r.ok) throw new Error(`${pfad} fehlt`);
  const blob = await r.blob();
  const dataUrl = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
  return dataUrlZuBild(dataUrl);
}
let vereinsBilder = null;
async function ladeVereinsBilder() {
  if (!vereinsBilder) {
    const [wappen, stempel] = await Promise.all([assetAlsBild('assets/ask_wappen_vertrag.png'), assetAlsBild('assets/ask_stempel.jpg')]);
    vereinsBilder = { wappen, stempel };
  }
  return vereinsBilder;
}

const FELDER_TYP = {
  VEREINBARUNG: ['obmann', 'spieler', 'sportlicherLeiter', 'kassier'],
  ZUSATZ: ['sportlicherLeiter', 'obmann', 'spieler']
};
const FELD_LABEL = { obmann: 'Obmann', spieler: 'Spieler', sportlicherLeiter: 'Sportlicher Leiter', kassier: 'Kassier' };

/** Lädt alle vorhandenen Unterschriften eines Formulars als Bilder für das PDF. */
async function ladeUnterschriftenFuerPdf(f, lokale = {}) {
  const erg = {};
  const fehlend = [];
  for (const feld of FELDER_TYP[f.typ]) {
    try {
      let dataUrl = lokale[feld] || null;
      if (!dataUrl && f[daten.URL_FELD[feld]]) dataUrl = await daten.ladeUnterschriftDaten(f.id, feld, f[daten.URL_FELD[feld]]);
      erg[feld] = dataUrl ? await dataUrlZuBild(dataUrl) : null;
    } catch (e) {
      erg[feld] = null;
      if (f[daten.URL_FELD[feld]]) fehlend.push(FELD_LABEL[feld]);
    }
  }
  return { bilder: erg, nichtLadbar: fehlend };
}

async function pdfBlob(f, { entwurf = false, lokale = {} } = {}) {
  if (!window.jspdf) throw new Error('PDF-Bibliothek nicht geladen');
  const [bilder, u] = await Promise.all([ladeVereinsBilder(), ladeUnterschriftenFuerPdf(f, lokale)]);
  if (!entwurf && u.nichtLadbar.length) {
    throw new Error(`Unterschrift(en) konnten nicht geladen werden: ${u.nichtLadbar.join(', ')}. Bitte erneut unterschreiben.`);
  }
  const doc = erstellePdf(window.jspdf.jsPDF, f, u.bilder, bilder, { entwurf });
  return doc.output('blob');
}

/** Öffnet ein PDF in neuem Tab – Fenster wird sofort geöffnet, damit kein Popup-Blocker greift. */
async function oeffnePdf(erzeuger, dateiName) {
  const fenster = window.open('', '_blank');
  if (fenster) fenster.document.write('<p style="font-family:sans-serif;padding:2rem">PDF wird erstellt …</p>');
  try {
    const blob = await erzeuger();
    const url = URL.createObjectURL(blob);
    if (fenster) fenster.location.href = url;
    else {
      const a = h('a', { href: url, download: dateiName });
      document.body.append(a); a.click(); a.remove();
    }
  } catch (e) {
    if (fenster) fenster.close();
    meldung(fehlerText(e), true);
  }
}

const dateiName = (f) => `${f.typ === 'ZUSATZ' ? 'Zusatz' : 'Vereinbarung'}_${f.spielerName}_${f.nummer || ''}`.replace(/[^A-Za-z0-9äöüÄÖÜß._-]/g, '_') + '.pdf';
const bezeichnung = (f) => (f.typ === 'VEREINBARUNG' ? `Vereinbarung ${f.nummer}` : 'Zusatz zur Vereinbarung');

// ══════════════════════════════════════════════════════════════════════════
// LOGIN
// ══════════════════════════════════════════════════════════════════════════
function zeigeLogin() {
  merke({ s: 'login' });
  const name = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'off', id: 'login-name' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', id: 'login-pw' });
  const fehler = h('p', { class: 'fehler', hidden: true });
  const knopf = h('button', { class: 'knopf breit', type: 'submit' }, 'Anmelden');
  const form = h('form', { class: 'karte' },
    h('div', { class: 'feld' }, h('label', { for: 'login-name' }, 'Benutzer'), name),
    h('div', { class: 'feld' }, h('label', { for: 'login-pw' }, 'Passwort'), pw),
    fehler,
    h('div', { style: 'margin-top:1rem' }, knopf)
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fehler.hidden = true;
    knopf.disabled = true;
    knopf.textContent = 'Anmelden …';
    try {
      const b = await daten.login(name.value, pw.value);
      if (!b) {
        fehler.textContent = 'Benutzer oder Passwort falsch.';
        fehler.hidden = false;
      } else {
        benutzer = b;
        speichereSitzung(b);
        kopfAktualisieren();
        naechsteErsetzen = true;
        start();
        return;
      }
    } catch (err) {
      fehler.textContent = `Anmeldung nicht möglich: ${fehlerText(err)}`;
      fehler.hidden = false;
    }
    knopf.disabled = false;
    knopf.textContent = 'Anmelden';
  });
  zeige(h('div', { class: 'login' },
    h('img', { src: 'assets/ask_wappen.png', alt: 'ASK Mannersdorf' }),
    h('h1', { class: 'login-titel' }, 'ASK Mannersdorf'),
    h('div', { style: 'color:var(--grau)' }, 'Spielerverträge'),
    form,
    h('p', { class: 'klein-text', style: 'text-align:center;margin-top:1rem' }, 'Version ' + VERSION)
  ));
  setTimeout(() => name.focus(), 50);
}

// ══════════════════════════════════════════════════════════════════════════
// VEREIN: SPIELERLISTE
// ══════════════════════════════════════════════════════════════════════════
async function zeigeSpielerListe() {
  merke({ s: 'liste' });
  laden();
  let alleB = [], formulare = [], dateien = [];
  try {
    [alleB, formulare, dateien] = await Promise.all([daten.alleBenutzer(), daten.alleFormulare(), daten.alleDateien()]);
  } catch (e) {
    zeige(h('div', { class: 'hinweis gesperrt' }, `Daten konnten nicht geladen werden: ${fehlerText(e)}`));
    return;
  }
  const namen = [...new Set([
    ...alleB.filter((b) => b.rolle === 'SPIELER').map((b) => b.benutzername.trim()),
    ...formulare.map((f) => f.spielerName.trim()),
    ...dateien.map((d) => d.spielerName.trim())
  ])].filter((n) => n && !/freie Zeile/i.test(n) && !n.startsWith('*')).sort((a, b) => a.localeCompare(b, 'de'));

  const status = {};
  const st = (n) => status[n] || (status[n] = { fertig: 0, offen: 0, VERTRAG: 0, MELDESCHEIN: 0, SONSTIGES: 0, ohne: 0 });
  for (const f of formulare) {
    if (f.archiviert) continue;
    if (f.gestempelt) st(f.spielerName).fertig++; else st(f.spielerName).offen++;
  }
  for (const d of dateien) {
    if (d.archiviert) continue;
    if (d.kategorie) st(d.spielerName)[d.kategorie]++; else st(d.spielerName).ohne++;
  }
  // Ein Spieler "hat einen Vertrag", wenn ein gestempeltes Formular oder ein
  // hochgeladenes Dokument der Kategorie Vertrag (oder noch ohne Kategorie) da ist.
  const hatVertrag = (s) => !!s && (s.fertig + s.VERTRAG + s.ohne) > 0;

  const FILTER = {
    alle: ['Alle', () => true],
    ohneVertrag: ['Ohne Vertrag', (n) => !hatVertrag(status[n])],
    offen: ['Offen', (n) => status[n] && status[n].offen > 0],
    ohneMelde: ['Ohne Meldeschein', (n) => !(status[n] && status[n].MELDESCHEIN > 0)],
    ohneKat: ['Ohne Kategorie', (n) => status[n] && status[n].ohne > 0]
  };
  let filter = 'alle';
  const chips = h('div', { class: 'chips' });
  const liste = h('div');
  const suche = h('input', { type: 'search', placeholder: 'Spieler suchen …', 'aria-label': 'Spieler suchen' });
  const fuelle = () => {
    chips.replaceChildren(...Object.entries(FILTER).map(([k, [label, fn]]) =>
      h('button', { type: 'button', class: `chip${filter === k ? ' aktiv' : ''}`, onclick: () => { filter = k; fuelle(); } },
        `${label} (${namen.filter(fn).length})`)));
    const q = suche.value.trim().toLowerCase();
    const treffer = namen.filter((n) => n.toLowerCase().includes(q) && FILTER[filter][1](n));
    liste.replaceChildren(...(treffer.length ? treffer.map((n) => {
      const s = status[n];
      return h('div', { class: 'karte klickbar', onclick: () => zeigeSpieler(n), role: 'button', tabindex: '0',
        onkeydown: (e) => { if (e.key === 'Enter') zeigeSpieler(n); } },
        h('span', { class: 'symbol' }, '👤'),
        h('div', { class: 'haupt' },
          h('div', { class: 'titel' }, n),
          h('div', { class: 'unter' },
            hatVertrag(s) ? h('span', { class: 'abzeichen ok' }, '✓ Vertrag') : h('span', { class: 'abzeichen fehlt' }, 'Kein Vertrag'),
            s && s.MELDESCHEIN ? h('span', { class: 'abzeichen ok' }, '✓ Meldeschein') : null,
            s && s.offen ? h('span', { class: 'abzeichen offen' }, `${s.offen} offen`) : null,
            s && s.ohne && istVerein() ? h('span', { class: 'abzeichen offen' }, `${s.ohne} ohne Kategorie`) : null)),
        h('span', { 'aria-hidden': 'true' }, '›'));
    }) : [h('p', { class: 'leer' }, namen.length ? 'Kein Spieler gefunden.' : 'Noch keine Spieler angelegt.')]));
  };
  suche.addEventListener('input', fuelle);
  fuelle();

  zeige(
    h('div', { class: 'titelzeile' },
      h('h1', {}, 'Verträge'),
      istAdmin() ? h('button', { class: 'knopf hell', type: 'button', onclick: zeigeBenutzerverwaltung }, 'Benutzer verwalten') : null),
    h('div', { class: 'feld' }, suche),
    chips,
    liste
  );
}

// ══════════════════════════════════════════════════════════════════════════
// SPIELER: Vertragsformulare + hochgeladene/gescannte Dokumente + Archiv
// ══════════════════════════════════════════════════════════════════════════
const KAT_SYMBOL = { VERTRAG: '📄', MELDESCHEIN: '🪪', SONSTIGES: '📎', '': '❔' };
const KAT_REIHENFOLGE = ['VERTRAG', 'MELDESCHEIN', 'SONSTIGES', ''];
const katLabel = (k) => daten.KATEGORIEN[k] || 'Ohne Kategorie';

async function zeigeSpieler(spielerName) {
  merke({ s: 'spieler', name: spielerName, zurueck: istVerein() ? 'liste' : null });
  laden();
  let formulare = [], dateien = [];
  const fehler = [];
  try { formulare = await daten.formulareFuerSpieler(spielerName); } catch (e) { fehler.push(`Formulare konnten nicht geladen werden: ${fehlerText(e)}`); }
  try { dateien = await daten.dateienFuerSpieler(spielerName); } catch (e) { fehler.push(`Dokumente konnten nicht geladen werden: ${fehlerText(e)}`); }

  const verein = istVerein();
  const neuLaden = () => zeigeSpieler(spielerName);
  const kopf = h('div', {},
    verein ? h('button', { class: 'knopf-text zurueck', type: 'button', onclick: () => zurueckZu('liste', zeigeSpielerListe) }, '‹ Alle Spieler') : null,
    h('div', { class: 'titelzeile' },
      h('h1', {}, verein ? spielerName : 'Meine Verträge'),
      verein ? h('div', { class: 'knopfreihe', style: 'margin:0' },
        h('button', { class: 'knopf hell', type: 'button', onclick: () => hochladenDialog(spielerName) }, 'Dokument hochladen'),
        h('button', { class: 'knopf', type: 'button', onclick: () => neuerVertragDialog(spielerName) }, 'Neuer Vertrag')) : null));

  async function archivieren(art, obj, wert) {
    try {
      if (art === 'formular') await daten.setzeFormularArchiviert(obj.id, wert);
      else await daten.aendereDokument(obj.id, { archiviert: wert });
      meldung(wert ? 'Ins Archiv verschoben' : 'Aus dem Archiv geholt');
    } catch (e) { meldung(fehlerText(e), true); }
    neuLaden();
  }

  const formularKarte = (f) => {
    const wartet = !f.gestempelt && !f.unterschriftSpielerUrl;
    const unter = f.gestempelt
      ? `Abgeschlossen (gestempelt)${f.gestempeltAm ? ' am ' + f.gestempeltAm : ''}`
      : (verein ? 'Entwurf - noch nicht abgeschlossen' : (wartet ? 'Bitte lesen und unterschreiben' : 'Unterschrieben – wartet auf den Verein'));
    const aktionen = f.gestempelt && f.fertigesPdfUrl ? h('div', { class: 'knopfreihe', style: 'margin:.75rem 0 0' },
      h('a', { class: 'knopf klein', href: f.fertigesPdfUrl, target: '_blank', rel: 'noopener' }, 'PDF herunterladen'),
      h('button', { class: 'knopf klein hell', type: 'button', onclick: () => zeigeQr(f.fertigesPdfUrl) }, 'QR-Code'),
      h('button', { class: 'knopf klein hell', type: 'button', onclick: () => teilen(f) }, 'Link teilen'),
      verein ? h('button', { class: 'knopf klein hell', type: 'button', onclick: () => zeigeFormular(spielerName, f.typ, f.id) }, 'Ansehen') : null,
      verein ? h('button', { class: 'knopf klein hell', type: 'button', onclick: () => archivieren('formular', f, !f.archiviert) }, f.archiviert ? 'Wiederherstellen' : 'Archivieren') : null
    ) : null;
    return h('div', { class: `karte${f.archiviert ? ' archiv' : ''}` },
      h('div', { class: 'benutzer-zeile', style: f.gestempelt ? '' : 'cursor:pointer',
        onclick: f.gestempelt ? null : () => zeigeFormular(spielerName, f.typ, f.id) },
        h('span', { class: 'symbol' }, f.gestempelt ? '✅' : '📝'),
        h('div', { class: 'haupt' },
          h('div', { class: 'titel' }, bezeichnung(f), !f.gestempelt && !verein && wartet ? h('span', { class: 'abzeichen offen' }, 'Unterschrift fehlt') : null),
          h('div', { class: 'unter' }, unter)),
        verein ? h('button', { class: 'knopf-text', type: 'button', title: 'Löschen', 'aria-label': 'Vertrag löschen',
          onclick: async (e) => { e.stopPropagation(); await loescheFormularMitPin(f, spielerName); } }, '🗑') : (f.gestempelt ? null : h('span', {}, '›'))),
      aktionen);
  };

  const dokumentKarte = (d) => h('div', { class: `karte${d.archiviert ? ' archiv' : ''}` },
    h('div', { class: 'benutzer-zeile' },
      h('span', { class: 'symbol' }, KAT_SYMBOL[d.kategorie]),
      h('a', { class: 'haupt', href: d.downloadUrl, target: '_blank', rel: 'noopener', style: 'color:inherit;text-decoration:none' },
        h('div', { class: 'titel' }, d.dateiName,
          h('span', { class: `abzeichen ${d.kategorie ? 'ok' : 'offen'}` }, katLabel(d.kategorie))),
        h('div', { class: 'unter' }, formatiereZeitstempel(d.hochgeladenAm))),
      verein ? h('button', { class: 'knopf-text', type: 'button', 'aria-label': 'Dokument löschen', onclick: async () => {
        if (await bestaetigeMitPin({ titel: 'Dokument löschen?', text: `„${d.dateiName}“ wirklich löschen? Tipp: Alte Dokumente besser archivieren.`, knopf: 'Löschen', rot: true, mitHaken: true })) {
          try { await daten.loescheVertragsdatei(d.id); meldung('Dokument gelöscht'); } catch (e) { meldung(fehlerText(e), true); }
          neuLaden();
        }
      } }, '🗑') : null),
    verein ? h('div', { class: 'knopfreihe', style: 'margin:.6rem 0 0' },
      h('button', { class: 'knopf klein hell', type: 'button', onclick: () => kategorieDialog(d, neuLaden) }, 'Kategorie ändern'),
      h('button', { class: 'knopf klein hell', type: 'button', onclick: () => archivieren('datei', d, !d.archiviert) }, d.archiviert ? 'Wiederherstellen' : 'Archivieren')) : null);

  const aktFormulare = formulare.filter((f) => !f.archiviert);
  const aktDateien = dateien.filter((d) => !d.archiviert);
  const archivFormulare = formulare.filter((f) => f.archiviert);
  const archivDateien = dateien.filter((d) => d.archiviert);

  const dokumentGruppen = (liste) => KAT_REIHENFOLGE
    .map((k) => [k, liste.filter((d) => d.kategorie === k)])
    .filter(([, l]) => l.length)
    .map(([k, l]) => [h('h3', { class: 'gruppe' }, `${katLabel(k)} (${l.length})`), l.map(dokumentKarte)]);

  const archivAnzahl = archivFormulare.length + archivDateien.length;

  zeige(
    kopf,
    fehler.map((t) => h('div', { class: 'hinweis gesperrt' }, t)),
    !verein && aktFormulare.some((f) => !f.gestempelt && !f.unterschriftSpielerUrl)
      ? h('div', { class: 'hinweis info' }, 'Ein Vertrag wartet auf deine Unterschrift. Tippe darauf, lies ihn durch und unterschreibe direkt hier im Browser.') : null,
    h('h2', {}, 'Vertragsformulare'),
    aktFormulare.length ? aktFormulare.map(formularKarte) : h('p', { class: 'leer' }, 'Keine offenen oder aktuellen Vertragsformulare.'),
    h('h2', {}, `Dokumente (${aktDateien.length})`),
    aktDateien.length ? dokumentGruppen(aktDateien) : h('p', { class: 'leer' }, verein ? 'Noch keine Dokumente hochgeladen.' : 'Keine Dokumente vorhanden.'),
    archivAnzahl ? h('details', { class: 'archiv-bereich' },
      h('summary', {}, `Archiv (${archivAnzahl})`),
      archivFormulare.map(formularKarte),
      dokumentGruppen(archivDateien)) : null
  );
}

function hochladenDialog(spielerName) {
  const kategorie = h('select', { id: 'u-kat' },
    h('option', { value: '' }, '– bitte wählen –'),
    Object.entries(daten.KATEGORIEN).map(([k, v]) => h('option', { value: k }, v)));
  const datei = h('input', { type: 'file', id: 'u-datei', multiple: true, accept: 'application/pdf,image/*' });
  const fehler = h('p', { class: 'fehler', hidden: true });
  const los = h('button', { class: 'knopf', type: 'button' }, 'Hochladen');
  const d = dialog(`Dokument hochladen – ${spielerName}`, h('div', {},
    h('div', { class: 'feld' }, h('label', { for: 'u-kat' }, 'Art des Dokuments'), kategorie),
    h('div', { class: 'feld' }, h('label', { for: 'u-datei' }, 'Datei(en) – PDF oder Foto/Scan'), datei),
    fehler
  ), [h('button', { class: 'knopf hell', type: 'button', onclick: () => d.schliessen() }, 'Abbrechen'), los]);
  los.addEventListener('click', async () => {
    fehler.hidden = true;
    if (!kategorie.value) { fehler.textContent = 'Bitte die Art des Dokuments wählen.'; fehler.hidden = false; return; }
    const dateien = [...datei.files];
    if (!dateien.length) { fehler.textContent = 'Bitte mindestens eine Datei auswählen.'; fehler.hidden = false; return; }
    los.disabled = true;
    let ok = 0;
    for (const [i, f] of dateien.entries()) {
      los.textContent = `Lade hoch … ${i + 1}/${dateien.length}`;
      try { await daten.ladeDokumentHoch(spielerName, f, kategorie.value); ok++; } catch (e) {
        fehler.textContent = `${f.name}: ${fehlerText(e)}`; fehler.hidden = false;
      }
    }
    if (ok === dateien.length) { d.schliessen(); meldung(ok === 1 ? 'Dokument hochgeladen' : `${ok} Dokumente hochgeladen`); zeigeSpieler(spielerName); }
    else { los.disabled = false; los.textContent = 'Hochladen'; }
  });
}

function kategorieDialog(dok, danach) {
  const auswahl = h('div', { class: 'kat-auswahl' },
    Object.entries(daten.KATEGORIEN).map(([k, v]) => h('button', {
      type: 'button', class: `knopf${dok.kategorie === k ? '' : ' hell'}`,
      onclick: async () => {
        try { await daten.aendereDokument(dok.id, { kategorie: k }); d.schliessen(); meldung(`Als ${v} gekennzeichnet`); danach(); } catch (e) { meldung(fehlerText(e), true); }
      }
    }, `${KAT_SYMBOL[k]} ${v}`)));
  const d = dialog('Kategorie wählen', h('div', {}, h('p', { class: 'klein-text' }, dok.dateiName), auswahl),
    [h('button', { class: 'knopf hell', type: 'button', onclick: () => d.schliessen() }, 'Abbrechen')]);
}

async function teilen(f) {
  const titel = f.typ === 'VEREINBARUNG' ? `Vereinbarung ${f.spielerName} ${f.nummer}` : `Zusatz zur Vereinbarung ${f.spielerName}`;
  if (navigator.share) {
    try { await navigator.share({ title: titel, text: titel, url: f.fertigesPdfUrl }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  kopiere(f.fertigesPdfUrl);
}

async function loescheFormularMitPin(f, spielerName) {
  const ok = await bestaetigeMitPin({
    titel: 'Vertrag löschen?',
    text: f.gestempelt ? 'Diesen ABGESCHLOSSENEN Vertrag wirklich löschen?' : 'Diesen Vertragsentwurf wirklich löschen?',
    knopf: 'Löschen', rot: true, mitHaken: true
  });
  if (!ok) return;
  try { await daten.loescheFormular(f.id); meldung('Vertrag gelöscht'); } catch (e) { meldung(fehlerText(e), true); }
  zeigeSpieler(spielerName);
}

function neuerVertragDialog(spielerName) {
  const d = dialog('Neuer Vertrag', h('p', {}, 'Welche Vorlage soll ausgefüllt werden?'), [
    h('button', { class: 'knopf hell', type: 'button', onclick: () => { d.schliessen(); zeigeFormular(spielerName, 'ZUSATZ', null); } }, 'Zusatz zur Vereinbarung'),
    h('button', { class: 'knopf', type: 'button', onclick: () => { d.schliessen(); zeigeFormular(spielerName, 'VEREINBARUNG', null); } }, 'Vereinbarung')
  ]);
}

// ══════════════════════════════════════════════════════════════════════════
// FORMULAR (Vereinbarung / Zusatz)
// ══════════════════════════════════════════════════════════════════════════
async function zeigeFormular(spielerName, typ, formularId) {
  merke({ s: 'formular', name: spielerName, typ, id: formularId || null, zurueck: 'spieler' });
  laden();
  let f;
  try {
    if (formularId) {
      f = await daten.ladeFormular(formularId);
      if (!f) throw new Error('Formular konnte nicht geladen werden.');
    } else {
      if (!istVerein()) throw new Error('Keine Berechtigung.');
      const jahr = new Date().getFullYear();
      let nummer = '';
      if (typ === 'VEREINBARUNG') {
        try { nummer = await daten.naechsteVereinbarungsNummer(jahr); } catch (_) { nummer = `${jahr}#001`; }
      }
      f = daten.leeresFormular({ typ, spielerName, nummer, name: spielerName, datum: jetzt(false), erstelltAm: jetzt(true) });
    }
  } catch (e) {
    zeige(h('button', { class: 'knopf-text', type: 'button', onclick: () => zurueckZu('spieler', () => zeigeSpieler(spielerName)) }, '‹ Zurück'),
      h('div', { class: 'hinweis gesperrt' }, fehlerText(e)));
    return;
  }
  // Spieler darf nur seine eigenen Verträge sehen
  if (!istVerein() && f.spielerName !== benutzer.benutzername) {
    zeige(h('div', { class: 'hinweis gesperrt' }, 'Keine Berechtigung.'));
    return;
  }
  renderFormular(f);
}

function renderFormular(f) {
  const verein = istVerein();
  const gesperrt = f.gestempelt;
  const bearbeitbar = verein && !gesperrt;
  // Spieler darf Adresse, Mail und Anmerkungen ausfüllen – bis er unterschrieben hat.
  // Beträge, Name, Nummer und Datum bleiben für ihn gesperrt.
  const SPIELER_FELDER = ['adresse', 'mail', 'anmerkungen'];
  const spielerDarf = () => !verein && !gesperrt && !f.unterschriftSpielerUrl;
  const feldOffen = (name) => (verein ? bearbeitbar : spielerDarf() && SPIELER_FELDER.includes(name));
  // Stand beim Öffnen – damit beim Speichern nur echte eigene Änderungen
  // geschrieben und Eingaben der anderen Seite (Verein/Spieler) übernommen werden.
  let geladen = { ...f };
  let geaendert = false;
  let arbeitet = false;
  const lokaleUnterschriften = {}; // feld -> dataUrl (gerade frisch hochgeladen)

  const eingaben = {};
  function feld(name, label, { art = 'text', mehrzeilig = false, liste = null } = {}) {
    let el;
    const zu = !feldOffen(name);
    if (mehrzeilig) el = h('textarea', { id: `f-${name}`, disabled: zu }, f[name]);
    else if (art === 'date') el = h('input', { id: `f-${name}`, type: 'date', value: deZuIso(f[name]), disabled: zu });
    else el = h('input', { id: `f-${name}`, type: art === 'betrag' ? 'text' : art, inputmode: art === 'betrag' ? 'decimal' : null,
      value: f[name], disabled: zu, list: liste ? `${name}-liste` : null,
      autocomplete: name === 'mail' ? 'email' : (name === 'adresse' ? 'street-address' : null) });
    el.addEventListener('input', () => {
      f[name] = art === 'date' ? isoZuDe(el.value) : el.value;
      geaendert = true;
    });
    eingaben[name] = el;
    return h('div', { class: 'feld' }, h('label', { for: `f-${name}` }, label), el, liste);
  }
  function feldAnzeigen(name) {
    const el = eingaben[name];
    if (!el) return;
    el.value = el.type === 'date' ? deZuIso(f[name]) : (f[name] || '');
  }
  function sperreSpielerFelder() {
    for (const k of SPIELER_FELDER) if (eingaben[k]) eingaben[k].disabled = !feldOffen(k);
    if (!spielerDarf()) document.querySelector('[data-spieler-speichern]')?.remove();
  }

  /**
   * Verein: holt den aktuellen Stand aus der Datenbank. Felder, die hier seit dem
   * Öffnen NICHT geändert wurden, werden durch den neueren Stand ersetzt
   * (z. B. Adresse/Anmerkungen/Unterschrift, die der Spieler inzwischen eingetragen hat).
   */
  async function mitDatenbankZusammenfuehren() {
    if (!f.id) return;
    const frisch = await daten.ladeFormular(f.id);
    if (!frisch) throw new Error('Formular nicht mehr vorhanden.');
    if (frisch.gestempelt) throw new Error('Dieses Dokument wurde inzwischen gestempelt und kann nicht mehr geändert werden.');
    for (const k of daten.FORMULAR_FELDER) {
      if (f[k] === geladen[k] && frisch[k] !== f[k]) { f[k] = frisch[k]; feldAnzeigen(k); }
    }
  }

  /** Spieler: speichert nur seine eigenen Felder auf dem aktuellen Stand. */
  async function speichereSpielerAngaben(extra = {}) {
    const frisch = await daten.ladeFormular(f.id);
    if (!frisch) throw new Error('Vertrag nicht mehr vorhanden.');
    if (frisch.gestempelt) throw new Error('Dieser Vertrag ist bereits abgeschlossen.');
    for (const k of SPIELER_FELDER) frisch[k] = f[k];
    Object.assign(frisch, extra);
    await daten.speichereFormular(frisch);
    Object.assign(f, frisch);
    geladen = { ...f };
    geaendert = false;
  }

  const felder = f.typ === 'VEREINBARUNG' ? [
    feld('name', 'Name'),
    feld('adresse', 'Adresse'),
    feld('mail', 'Mail', { art: 'email' }),
    feld('fixum', 'Fixum (€)', { art: 'betrag' }),
    feld('anmerkungen', 'Anmerkungen', { mehrzeilig: true }),
    feld('datum', 'Datum', { art: 'date' })
  ] : [
    feld('nummer', 'Nr. / Referenz zur Vereinbarung', { liste: h('datalist', { id: 'nummer-liste' }) }),
    feld('name', 'Spieler'),
    h('div', { class: 'zwei' }, feld('bonus', 'Bonus (€)', { art: 'betrag' }), feld('siegProPunkt', 'Sieg pro Punkt (€)', { art: 'betrag' })),
    feld('unentschieden', 'Unentschieden (€)', { art: 'betrag' }),
    feld('anmerkungen', 'Anmerkungen', { mehrzeilig: true }),
    feld('datum', 'Datum', { art: 'date' })
  ];
  if (f.typ === 'ZUSATZ' && bearbeitbar) {
    // Vorschläge: Nummern der Vereinbarungen dieses Spielers
    daten.formulareFuerSpieler(f.spielerName).then((liste) => {
      const dl = document.getElementById('nummer-liste');
      if (dl) dl.replaceChildren(...liste.filter((x) => x.typ === 'VEREINBARUNG' && x.nummer).map((x) => h('option', { value: x.nummer })));
    }).catch(() => {});
  }

  // Unterschriften-Knöpfe
  const uBereich = h('div', { class: 'unterschriften' });
  function uKnoepfe() {
    uBereich.replaceChildren(...FELDER_TYP[f.typ].map((feldName) => {
      const label = FELD_LABEL[feldName];
      const erledigt = !!(f[daten.URL_FELD[feldName]] || lokaleUnterschriften[feldName]);
      const darf = !gesperrt && (verein || feldName === 'spieler');
      const vorschau = lokaleUnterschriften[feldName] ? h('img', { src: lokaleUnterschriften[feldName], alt: '' }) : null;
      return h('button', {
        class: `u-knopf${erledigt ? ' erledigt' : ''}`, type: 'button', disabled: !darf || arbeitet,
        onclick: () => unterschreiben(feldName)
      },
      h('span', { class: 'u-name' }, `${label}${erledigt ? ' ✓' : ''}`),
      vorschau,
      h('span', { style: 'font-size:.8rem' }, gesperrt ? (erledigt ? 'unterschrieben' : '—') : (darf ? (erledigt ? 'neu unterschreiben' : 'unterschreiben') : (erledigt ? 'unterschrieben' : 'ausständig'))));
    }));
  }

  // Lesebestätigung für Spieler
  const gelesen = h('input', { type: 'checkbox', id: 'gelesen' });
  gelesen.addEventListener('change', uKnoepfe);

  async function unterschreiben(feldName) {
    if (!verein && !gelesen.checked) {
      meldung('Bitte zuerst den Vertrag ansehen und bestätigen, dass du ihn gelesen hast.', true);
      gelesen.closest('label')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const dataUrl = await unterschriftsPad(FELD_LABEL[feldName]);
    if (!dataUrl) return;
    setzeArbeitet(true, 'Unterschrift wird gespeichert …');
    try {
      if (verein) {
        if (!f.id) {
          f.id = await daten.speichereFormular(f);
          if (history.state && history.state.s === 'formular' && !history.state.id) { history.replaceState({ ...history.state, id: f.id }, ''); aktuellerZustand = history.state; }
        }
        await mitDatenbankZusammenfuehren();
        const url = await daten.ladeUnterschriftHoch(f.id, feldName, dataUrl);
        f[daten.URL_FELD[feldName]] = url;
        await daten.speichereFormular(f);
        geladen = { ...f };
        geaendert = false;
      } else {
        // Spieler: seine Angaben + Unterschrift auf den aktuellen Stand schreiben
        const vorher = await daten.ladeFormular(f.id);
        if (!vorher || vorher.gestempelt) throw new Error('Dieser Vertrag ist bereits abgeschlossen.');
        const url = await daten.ladeUnterschriftHoch(f.id, 'spieler', dataUrl);
        await speichereSpielerAngaben({ unterschriftSpielerUrl: url });
        sperreSpielerFelder();
      }
      lokaleUnterschriften[feldName] = dataUrl;
      meldung(`Unterschrift ${FELD_LABEL[feldName]} gespeichert`);
    } catch (e) {
      meldung(`Unterschrift konnte nicht gespeichert werden: ${fehlerText(e)}`, true);
    }
    setzeArbeitet(false);
    statusAktualisieren();
  }

  async function speichern() {
    setzeArbeitet(true, 'Wird gespeichert …');
    try {
      await mitDatenbankZusammenfuehren();
      const id = await daten.speichereFormular(f);
      f.id = id;
      geladen = { ...f };
      geaendert = false;
      if (history.state && history.state.s === 'formular' && !history.state.id) { history.replaceState({ ...history.state, id }, ''); aktuellerZustand = history.state; }
      meldung('Gespeichert');
    } catch (e) {
      meldung(`Speichern fehlgeschlagen: ${fehlerText(e)}`, true);
    }
    setzeArbeitet(false);
  }

  async function stempeln() {
    const fehlend = FELDER_TYP[f.typ].filter((x) => !f[daten.URL_FELD[x]] && !lokaleUnterschriften[x]).map((x) => FELD_LABEL[x]);
    const ok = await bestaetigeMitPin({
      titel: 'Vertrag stempeln',
      text: h('div', {},
        h('p', {}, 'Nach dem Stempeln kann dieses Dokument nicht mehr geändert werden. PIN eingeben, um fortzufahren.'),
        fehlend.length ? h('p', { class: 'fehler' }, `Noch nicht unterschrieben: ${fehlend.join(', ')}`) : null),
      knopf: 'Stempeln'
    });
    if (!ok) return;
    setzeArbeitet(true, 'Vertrag wird gestempelt …');
    try {
      await mitDatenbankZusammenfuehren();
      f.id = await daten.speichereFormular(f);
      geladen = { ...f };
      if (f.typ === 'VEREINBARUNG') {
        const vergeben = await daten.nummerVergebenAn(f.nummer);
        if (vergeben && vergeben !== f.spielerName) {
          const neu = await daten.naechsteVereinbarungsNummer(new Date().getFullYear());
          meldung(`Nummer ${f.nummer} war schon vergeben – neue Nummer ${neu}`);
          f.nummer = neu;
        }
      }
      const fertig = { ...f, gestempelt: true, gestempeltAm: jetzt(true) };
      const blob = await pdfBlob(fertig, { lokale: lokaleUnterschriften });
      fertig.fertigesPdfUrl = await daten.ladePdfHoch(f.id, blob);
      fertig._stempelVorgang = true;
      await daten.speichereFormular(fertig);
      if (f.typ === 'VEREINBARUNG') await daten.speichereVereinbarungsNummer(fertig.nummer, new Date().getFullYear(), f.spielerName);
      delete fertig._stempelVorgang;
      meldung('Vertrag gestempelt und abgeschlossen');
      zurueckZu('spieler', () => zeigeSpieler(f.spielerName));
      return;
    } catch (e) {
      meldung(`Stempeln fehlgeschlagen: ${fehlerText(e)}`, true);
    }
    setzeArbeitet(false);
  }

  const status = h('div');
  const knopfReihe = h('div', { class: 'knopfreihe' });
  function setzeArbeitet(wert, text) {
    arbeitet = wert;
    status.replaceChildren(wert ? h('div', { class: 'hinweis info' }, text || 'Bitte warten …') : '');
    uKnoepfe();
    knopfReihe.querySelectorAll('button').forEach((b) => { b.disabled = wert || b.dataset.immerAus === '1'; });
  }
  function statusAktualisieren() {
    uKnoepfe();
  }

  const vorschauKnopf = h('button', { class: 'knopf hell', type: 'button', onclick: () => {
    oeffnePdf(() => pdfBlob(f, { entwurf: !gesperrt, lokale: lokaleUnterschriften }), dateiName(f));
  } }, gesperrt ? 'PDF ansehen' : 'Vertrag ansehen (PDF)');

  if (gesperrt && f.fertigesPdfUrl) {
    knopfReihe.append(
      h('a', { class: 'knopf', href: f.fertigesPdfUrl, target: '_blank', rel: 'noopener' }, 'PDF herunterladen'),
      h('button', { class: 'knopf hell', type: 'button', onclick: () => zeigeQr(f.fertigesPdfUrl) }, 'QR-Code'),
      h('button', { class: 'knopf hell', type: 'button', onclick: () => teilen(f) }, 'Link teilen'));
  } else {
    knopfReihe.append(vorschauKnopf);
    if (!verein && spielerDarf()) {
      knopfReihe.append(h('button', { class: 'knopf hell', type: 'button', 'data-spieler-speichern': '1', onclick: async () => {
        if (f.mail && !/^\S+@\S+\.\S+$/.test(f.mail.trim())) { meldung('Bitte eine gültige E-Mail-Adresse eingeben.', true); return; }
        setzeArbeitet(true, 'Wird gespeichert …');
        try { await speichereSpielerAngaben(); meldung('Angaben gespeichert'); } catch (e) { meldung(`Speichern fehlgeschlagen: ${fehlerText(e)}`, true); }
        setzeArbeitet(false);
      } }, 'Angaben speichern'));
    }
    if (verein) {
      knopfReihe.append(
        h('button', { class: 'knopf hell', type: 'button', onclick: speichern }, 'Speichern'),
        h('button', { class: 'knopf', type: 'button', onclick: stempeln }, 'Stempeln'));
    }
  }

  hatUngespeicherteAenderungen = () => geaendert && (bearbeitbar || spielerDarf());
  const zurueck = async () => {
    if (hatUngespeicherteAenderungen() && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    geaendert = false;
    zurueckZu('spieler', () => zeigeSpieler(f.spielerName));
  };

  uKnoepfe();
  zeige(
    h('button', { class: 'knopf-text zurueck', type: 'button', onclick: zurueck }, '‹ Zurück'),
    h('h1', {}, f.typ === 'VEREINBARUNG' ? 'Vereinbarung' : 'Zusatz zur Vereinbarung'),
    verein ? null : h('div', { class: 'unter', style: 'color:var(--grau)' }, f.spielerName),
    gesperrt ? h('div', { class: 'hinweis gesperrt' }, 'Dieses Dokument ist abgeschlossen (gestempelt) und kann nicht mehr geändert werden.') : null,
    f.typ === 'VEREINBARUNG' ? h('div', { style: 'margin:.75rem 0' }, h('span', { class: 'nummer' }, `Nr. ${f.nummer}`)) : null,
    !verein && !gesperrt ? h('div', { class: 'hinweis info' },
      f.unterschriftSpielerUrl
        ? 'Du hast bereits unterschrieben. Sobald der Obmann unterschrieben und gestempelt hat, kannst du hier das fertige PDF herunterladen.'
        : 'Bitte trage deine Adresse und E-Mail ein (Anmerkungen optional), öffne den Vertrag, lies ihn vollständig durch und unterschreibe anschließend unten im Feld „Spieler“. Deine Angaben werden beim Unterschreiben mitgespeichert.') : null,
    h('div', { class: 'karte' }, felder),
    h('h2', {}, 'Unterschriften'),
    !verein && !gesperrt ? h('label', { class: 'lesebestaetigung', for: 'gelesen' }, gelesen,
      h('span', {}, 'Ich habe den Vertrag (PDF) gelesen und bin mit dem Inhalt einverstanden.')) : null,
    uBereich,
    status,
    knopfReihe
  );
}

// ══════════════════════════════════════════════════════════════════════════
// BENUTZERVERWALTUNG (nur Admin)
// ══════════════════════════════════════════════════════════════════════════
const ROLLEN = ['SPIELER', 'TRAINER', 'VORSTAND', 'ADMINS'];

async function zeigeBenutzerverwaltung() {
  if (!istAdmin()) return zeigeSpielerListe();
  merke({ s: 'benutzer', zurueck: 'liste' });
  laden();
  let liste = [];
  try { liste = await daten.alleBenutzer(); } catch (e) {
    zeige(h('div', { class: 'hinweis gesperrt' }, `Benutzer konnten nicht geladen werden: ${fehlerText(e)}`));
    return;
  }
  const portalUrl = location.origin + location.pathname;
  zeige(
    h('button', { class: 'knopf-text zurueck', type: 'button', onclick: () => zurueckZu('liste', zeigeSpielerListe) }, '‹ Verträge'),
    h('div', { class: 'titelzeile' },
      h('h1', {}, 'Benutzer'),
      h('button', { class: 'knopf', type: 'button', onclick: () => bearbeiteBenutzer(null) }, 'Neuer Benutzer')),
    h('div', { class: 'hinweis info' },
      'Spieler melden sich mit Benutzer und Passwort an. Der Benutzername muss genau dem Spielernamen der Verträge entsprechen (z. B. „Fuchs Marco“).',
      h('div', { class: 'knopfreihe', style: 'margin-bottom:0' },
        h('button', { class: 'knopf klein hell', type: 'button', onclick: () => zeigeQr(portalUrl, 'Link zum Vertragsportal', 'Diesen Code bekommen die Spieler – damit öffnen sie das Portal im Browser.') }, 'Portal-Link / QR-Code'))),
    ...liste.map((b) => h('div', { class: 'karte klickbar', onclick: () => bearbeiteBenutzer(b), role: 'button', tabindex: '0' },
      h('span', { class: 'symbol' }, b.rolle === 'SPIELER' ? '👤' : '🛡'),
      h('div', { class: 'haupt' },
        h('div', { class: 'titel' }, b.benutzername),
        h('div', { class: 'unter' }, h('span', { class: 'rolle' }, b.rolle), ' · Passwort: ', '•'.repeat(Math.max(4, b.pin.length)))),
      h('span', {}, '›'))),
    liste.length ? null : h('p', { class: 'leer' }, 'Noch keine Benutzer angelegt.')
  );
}

function bearbeiteBenutzer(b) {
  const neu = !b;
  const name = h('input', { type: 'text', id: 'b-name', value: b ? b.benutzername : '', autocapitalize: 'words' });
  const pw = h('input', { type: 'text', id: 'b-pw', value: b ? b.pin : '', autocomplete: 'off' });
  const rolle = h('select', { id: 'b-rolle' }, ROLLEN.map((r) => h('option', { value: r, selected: (b ? b.rolle : 'SPIELER') === r }, r)));
  const fehler = h('p', { class: 'fehler', hidden: true });
  const speichernKnopf = h('button', { class: 'knopf', type: 'button' }, 'Speichern');
  const knoepfe = [
    neu ? null : h('button', { class: 'knopf rot', type: 'button', style: 'margin-right:auto', onclick: async () => {
      if (!confirm(`${b.benutzername} (${b.rolle}) wirklich löschen?`)) return;
      try { await daten.loescheBenutzer(b.id); d.schliessen(); meldung('Benutzer gelöscht'); zeigeBenutzerverwaltung(); } catch (e) { meldung(fehlerText(e), true); }
    } }, 'Löschen'),
    h('button', { class: 'knopf hell', type: 'button', onclick: () => d.schliessen() }, 'Abbrechen'),
    speichernKnopf
  ].filter(Boolean);
  const d = dialog(neu ? 'Neuer Benutzer' : 'Benutzer bearbeiten', h('div', {},
    h('div', { class: 'feld' }, h('label', { for: 'b-name' }, 'Benutzer (= Spielername)'), name),
    h('div', { class: 'feld' }, h('label', { for: 'b-pw' }, 'Passwort'), pw),
    h('div', { class: 'feld' }, h('label', { for: 'b-rolle' }, 'Rolle'), rolle),
    fehler
  ), knoepfe);
  speichernKnopf.addEventListener('click', async () => {
    const n = name.value.trim();
    const p = pw.value.trim();
    if (!n || !p) { fehler.textContent = 'Benutzer und Passwort ausfüllen.'; fehler.hidden = false; return; }
    if (n.toLowerCase() === daten.ADMIN_NAME) { fehler.textContent = '„admin“ ist reserviert.'; fehler.hidden = false; return; }
    speichernKnopf.disabled = true;
    try {
      const alle = await daten.alleBenutzer();
      if (alle.some((x) => x.benutzername.toLowerCase() === n.toLowerCase() && x.id !== (b && b.id))) {
        throw new Error('Diesen Benutzer gibt es bereits.');
      }
      await daten.speichereBenutzer({ id: b ? b.id : '', benutzername: n, pin: p, rolle: rolle.value });
      d.schliessen();
      meldung('Benutzer gespeichert');
      zeigeBenutzerverwaltung();
    } catch (e) {
      fehler.textContent = fehlerText(e);
      fehler.hidden = false;
      speichernKnopf.disabled = false;
    }
  });
}

// ══════════════════════════════════════════════════════════════════════════
// START
// ══════════════════════════════════════════════════════════════════════════
function start() {
  if (!benutzer) return zeigeLogin();
  if (istVerein()) zeigeSpielerListe();
  else zeigeSpieler(benutzer.benutzername);
}

benutzer = ladeSitzung();
kopfAktualisieren();
start();
