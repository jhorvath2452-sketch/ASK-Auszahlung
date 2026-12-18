// Datenzugriff auf Firebase – identische Sammlungen, Felder und Speicherpfade
// wie in FirebaseRepository.kt / UserStore.kt der ASK-Auszahlung-App.
import {
  initializeApp, getAuth, signInAnonymously,
  getFirestore, collection, doc, getDoc, getDocs, setDoc, addDoc, deleteDoc, query, where,
  getStorage, ref, uploadBytes, uploadString, getDownloadURL, getBlob
} from '../vendor/firebase.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

// Admin-Konto und Sicherheits-PIN wie in der App (UserStore.ADMIN_NAME / SICHERHEITS_PIN).
// Hier nur als SHA-256-Hash hinterlegt, damit die PIN nicht im Klartext im Quelltext steht.
export const ADMIN_NAME = 'admin';
const SICHERHEITS_PIN_HASH = '60d29a4fdb83dea7b12b56eca2ec55b3b59b1f5f74538ba03e5cebdd5d9e7f66';

const WEB_UNTERSCHRIFTEN = 'vertragsunterschriften_web';

export async function sha256(t) {
  const bytes = new TextEncoder().encode(t);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function pinKorrekt(pin) {
  return (await sha256(String(pin || ''))) === SICHERHEITS_PIN_HASH;
}

let anmeldung = null;
export function stelleSicherAngemeldet() {
  if (auth.currentUser) return Promise.resolve();
  if (!anmeldung) anmeldung = signInAnonymously(auth).catch((e) => { anmeldung = null; throw e; });
  return anmeldung;
}

// ── Benutzer ──────────────────────────────────────────────────────────────
const zuBenutzer = (d) => ({
  id: d.id,
  benutzername: d.get('benutzername') || '',
  pin: d.get('pin') || '',
  rolle: ['ADMINS', 'SPIELER', 'TRAINER', 'VORSTAND'].includes(d.get('rolle')) ? d.get('rolle') : 'SPIELER'
});

export async function login(benutzername, passwort) {
  await stelleSicherAngemeldet();
  const name = benutzername.trim();
  if (name.toLowerCase() === ADMIN_NAME && (await pinKorrekt(passwort))) {
    return { id: 'admin', benutzername: ADMIN_NAME, rolle: 'ADMINS' };
  }
  const q = query(collection(db, 'benutzer'), where('benutzername', '==', name), where('pin', '==', passwort));
  const erg = await getDocs(q);
  if (erg.empty) return null;
  const b = zuBenutzer(erg.docs[0]);
  return { id: b.id, benutzername: b.benutzername, rolle: b.rolle };
}

export async function alleBenutzer() {
  await stelleSicherAngemeldet();
  const erg = await getDocs(collection(db, 'benutzer'));
  return erg.docs.map(zuBenutzer).sort((a, b) => a.benutzername.localeCompare(b.benutzername, 'de'));
}

export async function speichereBenutzer(b) {
  await stelleSicherAngemeldet();
  const daten = { benutzername: b.benutzername, pin: b.pin, rolle: b.rolle };
  if (!b.id) await addDoc(collection(db, 'benutzer'), daten);
  else await setDoc(doc(db, 'benutzer', b.id), daten);
}

export async function loescheBenutzer(id) {
  await stelleSicherAngemeldet();
  await deleteDoc(doc(db, 'benutzer', id));
}

// ── Vertragsformulare ─────────────────────────────────────────────────────
export const FORMULAR_FELDER = [
  'typ', 'nummer', 'spielerName', 'name', 'adresse', 'mail', 'fixum', 'bonus', 'siegProPunkt',
  'unentschieden', 'anmerkungen', 'datum', 'unterschriftObmannUrl', 'unterschriftSpielerUrl',
  'unterschriftKassierUrl', 'unterschriftSportlicherLeiterUrl', 'gestempelt', 'gestempeltAm',
  'erstelltAm', 'fertigesPdfUrl'
];

export function leeresFormular(werte = {}) {
  const f = { id: '' };
  for (const k of FORMULAR_FELDER) f[k] = k === 'gestempelt' ? false : '';
  f.typ = 'VEREINBARUNG';
  return Object.assign(f, werte);
}

function zuFormular(d) {
  const f = leeresFormular({ id: d.id });
  for (const k of FORMULAR_FELDER) {
    const v = d.get(k);
    if (k === 'gestempelt') f[k] = v === true;
    else if (v !== undefined && v !== null) f[k] = String(v);
  }
  if (f.typ !== 'ZUSATZ') f.typ = 'VEREINBARUNG';
  f.archiviert = d.get('archiviert') === true;
  return f;
}

export async function formulareFuerSpieler(spielerName) {
  await stelleSicherAngemeldet();
  const erg = await getDocs(query(collection(db, 'vertragsformulare'), where('spielerName', '==', spielerName)));
  return erg.docs.map(zuFormular).sort((a, b) => sortSchluessel(b.erstelltAm).localeCompare(sortSchluessel(a.erstelltAm)));
}

// "dd.MM.yyyy HH:mm" -> "yyyyMMddHHmm" zum Sortieren
function sortSchluessel(t) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})\s*(\d{2})?:?(\d{2})?/.exec(t || '');
  return m ? `${m[3]}${m[2]}${m[1]}${m[4] || '00'}${m[5] || '00'}` : (t || '');
}

export async function alleFormulare() {
  await stelleSicherAngemeldet();
  const erg = await getDocs(collection(db, 'vertragsformulare'));
  return erg.docs.map(zuFormular);
}

export async function ladeFormular(id) {
  await stelleSicherAngemeldet();
  const d = await getDoc(doc(db, 'vertragsformulare', id));
  return d.exists() ? zuFormular(d) : null;
}

/** Speichert wie die App (komplettes Dokument). Liefert die ID. */
export async function speichereFormular(f) {
  await stelleSicherAngemeldet();
  const daten = {};
  for (const k of FORMULAR_FELDER) daten[k] = k === 'gestempelt' ? !!f[k] : String(f[k] ?? '');
  if (!f.id) {
    const r = await addDoc(collection(db, 'vertragsformulare'), daten);
    return r.id;
  }
  // Ein gestempeltes Dokument darf nicht mehr verändert werden
  const aktuell = await getDoc(doc(db, 'vertragsformulare', f.id));
  if (aktuell.exists() && aktuell.get('gestempelt') === true && !f._stempelVorgang) {
    throw new Error('Dieses Dokument ist bereits gestempelt und kann nicht mehr geändert werden.');
  }
  await setDoc(doc(db, 'vertragsformulare', f.id), daten);
  return f.id;
}

export async function loescheFormular(id) {
  await stelleSicherAngemeldet();
  await deleteDoc(doc(db, 'vertragsformulare', id));
}

// ── Vereinbarungs-Nummern ("JAHR#NNN") ────────────────────────────────────
export async function naechsteVereinbarungsNummer(jahr) {
  await stelleSicherAngemeldet();
  const erg = await getDocs(query(collection(db, 'vereinbarungen'), where('jahr', '==', jahr)));
  return `${jahr}#${String(erg.size + 1).padStart(3, '0')}`;
}

export async function nummerVergebenAn(nummer) {
  await stelleSicherAngemeldet();
  const d = await getDoc(doc(db, 'vereinbarungen', nummer));
  return d.exists() ? (d.get('spielerName') || '?') : null;
}

export async function speichereVereinbarungsNummer(nummer, jahr, spielerName) {
  await stelleSicherAngemeldet();
  await setDoc(doc(db, 'vereinbarungen', nummer), { nummer, jahr, spielerName, erstelltAm: Date.now() });
}

// ── Unterschriften ────────────────────────────────────────────────────────
export const URL_FELD = {
  obmann: 'unterschriftObmannUrl',
  spieler: 'unterschriftSpielerUrl',
  kassier: 'unterschriftKassierUrl',
  sportlicherLeiter: 'unterschriftSportlicherLeiterUrl'
};

/** Lädt eine Unterschrift (PNG als data-URL) hoch – gleicher Pfad wie die App. Liefert die Download-URL. */
export async function ladeUnterschriftHoch(formularId, feld, dataUrl) {
  await stelleSicherAngemeldet();
  const r = ref(storage, `vertragsunterschriften/${formularId}/${feld}.png`);
  await uploadString(r, dataUrl, 'data_url', { contentType: 'image/png' });
  // Kopie in Firestore, damit das Web-Portal die Unterschrift ohne CORS-Freigabe
  // des Storage-Buckets wieder ins PDF einbauen kann.
  // Fehlt die Firestore-Regel dafür, wird die Kopie übersprungen – die Unterschrift
  // selbst ist trotzdem gespeichert.
  try {
    await setDoc(doc(db, WEB_UNTERSCHRIFTEN, formularId), { [feld]: dataUrl }, { merge: true });
  } catch (e) {
    console.warn('Web-Kopie der Unterschrift nicht gespeichert (Firestore-Regel fehlt?)', e);
  }
  return getDownloadURL(r);
}

/** Holt eine Unterschrift als data-URL (zuerst aus der Web-Kopie, sonst direkt aus dem Storage). */
export async function ladeUnterschriftDaten(formularId, feld, url) {
  await stelleSicherAngemeldet();
  try {
    const d = await getDoc(doc(db, WEB_UNTERSCHRIFTEN, formularId));
    const wert = d.exists() ? d.get(feld) : null;
    if (wert) return wert;
  } catch (_) { /* weiter mit Storage */ }
  if (!url) return null;
  const blob = await getBlob(ref(storage, url));
  return await new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = fehler;
    r.readAsDataURL(blob);
  });
}

export async function ladePdfHoch(formularId, blob) {
  await stelleSicherAngemeldet();
  const r = ref(storage, `vertragsformulare/${formularId}.pdf`);
  await uploadBytes(r, blob, { contentType: 'application/pdf' });
  return getDownloadURL(r);
}

// ── Hochgeladene / gescannte Dokumente (Sammlung "vertraege") ─────────────
// Zusätzliche Felder gegenüber der App: kategorie (VERTRAG | MELDESCHEIN | SONSTIGES),
// archiviert (true/false). Die App ignoriert diese Felder einfach.
export const KATEGORIEN = { VERTRAG: 'Vertrag', MELDESCHEIN: 'Meldeschein', SONSTIGES: 'Sonstiges' };

const zuDatei = (d) => ({
  id: d.id,
  spielerName: d.get('spielerName') || '',
  dateiName: d.get('dateiName') || '',
  downloadUrl: d.get('downloadUrl') || '',
  hochgeladenAm: d.get('hochgeladenAm') || '',
  kategorie: KATEGORIEN[d.get('kategorie')] ? d.get('kategorie') : '',
  archiviert: d.get('archiviert') === true
});

export async function dateienFuerSpieler(spielerName) {
  await stelleSicherAngemeldet();
  const erg = await getDocs(query(collection(db, 'vertraege'), where('spielerName', '==', spielerName)));
  return erg.docs.map(zuDatei).sort((a, b) => String(b.hochgeladenAm).localeCompare(String(a.hochgeladenAm)));
}

export async function alleDateien() {
  await stelleSicherAngemeldet();
  const erg = await getDocs(collection(db, 'vertraege'));
  return erg.docs.map(zuDatei);
}

export async function ladeDokumentHoch(spielerName, datei, kategorie) {
  await stelleSicherAngemeldet();
  const zeit = Date.now();
  const sicher = datei.name.replace(/[^A-Za-z0-9äöüÄÖÜß_.-]/g, '_');
  const r = ref(storage, `vertraege/${spielerName}/${zeit}_${sicher}`);
  await uploadBytes(r, datei, { contentType: datei.type || 'application/octet-stream' });
  const downloadUrl = await getDownloadURL(r);
  await addDoc(collection(db, 'vertraege'), {
    spielerName, dateiName: datei.name, downloadUrl, hochgeladenAm: String(zeit), kategorie, archiviert: false
  });
}

export async function aendereDokument(id, felder) {
  await stelleSicherAngemeldet();
  await setDoc(doc(db, 'vertraege', id), felder, { merge: true });
}

export async function loescheVertragsdatei(id) {
  await stelleSicherAngemeldet();
  await deleteDoc(doc(db, 'vertraege', id));
}

/** Archiviert ein (gestempeltes) Vertragsformular – nur dieses eine Feld wird geändert. */
export async function setzeFormularArchiviert(id, wert) {
  await stelleSicherAngemeldet();
  await setDoc(doc(db, 'vertragsformulare', id), { archiviert: !!wert }, { merge: true });
}
