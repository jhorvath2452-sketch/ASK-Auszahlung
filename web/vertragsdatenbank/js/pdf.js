// Erzeugt die Vertrags-PDFs (Vereinbarung / Zusatz zur Vereinbarung).
// 1:1-Portierung von VertragsPdfErsteller.kt aus der ASK-Auszahlung-App
// (Android PdfDocument, A4 = 595 x 842 pt) nach jsPDF – gleiche Koordinaten,
// gleiche Texte, gleiche Felder.
//
// erstellePdf(JsPDF, formular, unterschriften, bilder, optionen) -> jsPDF-Dokument
//   unterschriften: { obmann, spieler, kassier, sportlicherLeiter } -> {data, w, h} | null
//   bilder: { wappen: {data,w,h}, stempel: {data,w,h} }
//   optionen.entwurf = true -> ohne Stempel, mit "ENTWURF"-Hinweis (Vorschau)

const W = 595;
const H = 842;
const ML = 50;
const MR = 545;
const TW = MR - ML;
const FUSSZEILE_Y = H - 28;
const SEITENRAND_UNTEN = H - 50;

const HELLBLAU = '#D6E4F0';
const HELLBLAU_BOX = '#EDF4FB';
const GRUEN = '#2E7D32';

const text = (t) => ({ text: t, bold: false, underline: false, highlight: null });
const fett = (t) => ({ text: t, bold: true, underline: false, highlight: null });
const ul = (t) => ({ text: t, bold: false, underline: true, highlight: null });
const gelbFett = (t) => ({ text: t, bold: true, underline: false, highlight: '#FFFF00' });

export function formatiereBetrag(wert) {
  const roh = String(wert ?? '').trim();
  const zahl = Number(roh.replace(',', '.'));
  if (roh === '' || !Number.isFinite(zahl)) return roh === '' ? '–' : roh;
  const ganzzahl = Math.trunc(zahl);
  const formatted = ganzzahl.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${formatted},-`;
}

export function erstellePdf(JsPDF, f, unterschriften = {}, bilder = {}, optionen = {}) {
  const doc = new JsPDF({ unit: 'pt', format: [W, H], orientation: 'portrait' });
  const entwurf = !!optionen.entwurf;

  // ── Zeichen-Hilfen (entsprechen den Android-Paint-Hilfen) ───────────────
  function font(size = 11, bold = false, color = '#000000') {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color);
  }
  function breite(t, size = 11, bold = false) {
    font(size, bold);
    return doc.getTextWidth(t);
  }
  function schreib(t, x, y, { size = 11, bold = false, align = 'left', color = '#000000', underline = false } = {}) {
    font(size, bold, color);
    doc.text(t, x, y, { align, baseline: 'alphabetic' });
    if (underline) {
      const w = doc.getTextWidth(t);
      const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      linie(x0, y + 1.5, x0 + w, y + 1.5);
    }
  }
  function linie(x1, y1, x2, y2, staerke = 0.8) {
    doc.setDrawColor('#000000');
    doc.setLineWidth(staerke);
    doc.line(x1, y1, x2, y2);
  }
  function fuell(x1, y1, x2, y2, farbe) {
    doc.setFillColor(farbe);
    doc.rect(x1, y1, x2 - x1, y2 - y1, 'F');
  }
  function rahmen(x1, y1, x2, y2, staerke = 0.6) {
    doc.setDrawColor('#000000');
    doc.setLineWidth(staerke);
    doc.rect(x1, y1, x2 - x1, y2 - y1, 'S');
  }
  function bild(b, x1, y1, x2, y2, alias) {
    if (!b || !b.data) return;
    const format = b.data.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    doc.addImage(b.data, format, x1, y1, x2 - x1, y2 - y1, alias, 'FAST');
  }

  // Zeichnet Spans mit Zeilenumbruch, liefert neues Y
  function zeichneSpans(spans, x, startY, maxW, zeilenH = 14) {
    let y = startY;
    const worte = [];
    for (const span of spans) {
      for (const wort of span.text.split(' ')) if (wort.length) worte.push([wort, span]);
    }
    let zeile = [];
    let zeileBreite = 0;
    const flush = () => {
      let xOff = x;
      for (const [w, s] of zeile) {
        const wb = breite(`${w} `, 11, s.bold);
        if (s.highlight) fuell(xOff, y - 10, xOff + wb, y + 2, s.highlight);
        schreib(`${w} `, xOff, y, { bold: s.bold });
        if (s.underline) linie(xOff, y + 1.5, xOff + wb, y + 1.5);
        xOff += wb;
      }
      y += zeilenH;
      zeile = [];
      zeileBreite = 0;
    };
    for (const [wort, span] of worte) {
      const wb = breite(`${wort} `, 11, span.bold);
      if (zeileBreite + wb > maxW && zeile.length) flush();
      zeile.push([wort, span]);
      zeileBreite += wb;
    }
    if (zeile.length) flush();
    return y;
  }
  const abs = (spans, x, y, maxW = TW) => zeichneSpans(spans, x, y, maxW) + 2;

  function zeichneWappen() {
    const b = bilder.wappen;
    const zielH = 70;
    const zielW = b ? (zielH * b.w) / b.h : 68;
    const x = (W - zielW) / 2;
    bild(b, x, 12, x + zielW, 12 + zielH, 'wappen');
    return 12 + zielH + 6;
  }

  function zeichneStempel(cx, cy, radius = 38) {
    if (entwurf) return;
    const b = bilder.stempel;
    if (!b) return;
    const gs = doc.GState ? new doc.GState({ opacity: 200 / 255 }) : null;
    if (gs) doc.setGState(gs);
    bild(b, cx - radius, cy - radius, cx + radius, cy + radius, 'stempel');
    if (gs) doc.setGState(new doc.GState({ opacity: 1 }));
  }

  function entwurfHinweis() {
    if (!entwurf) return;
    schreib('ENTWURF – noch nicht gestempelt', MR, 24, { size: 9, bold: true, align: 'right', color: '#B3261E' });
  }

  function eingabeFeld(label, wert, y) {
    schreib(label, ML, y, { bold: true });
    const feldX = ML + 75;
    fuell(feldX, y - 10, MR, y + 2, HELLBLAU);
    schreib(wert || '', feldX + 2, y);
    linie(feldX, y + 2, MR, y + 2);
    return y + 16;
  }

  function unterschriftsFeld(label, b, x, y, breiteFeld, hoehe = 55) {
    schreib(label, x, y, { bold: true });
    rahmen(x, y + 4, x + breiteFeld, y + 4 + hoehe);
    if (b && b.data) {
      const scale = Math.min((breiteFeld - 6) / b.w, (hoehe - 6) / b.h);
      bild(b, x + 3, y + 7, x + 3 + b.w * scale, y + 7 + b.h * scale);
    }
    linie(x, y + 4 + hoehe + 4, x + breiteFeld, y + 4 + hoehe + 4);
  }

  function fusszeile(titel, seitenNummer) {
    fuell(ML - 10, FUSSZEILE_Y, MR + 10, FUSSZEILE_Y + 8, GRUEN);
    schreib(titel, ML, FUSSZEILE_Y + 6, { size: 8, color: '#FFFFFF' });
    schreib(`Seite ${seitenNummer}`, MR, FUSSZEILE_Y + 6, { size: 8, align: 'right', color: '#FFFFFF' });
  }

  // ════════════════════════════════════════════════════════════════════════
  // VEREINBARUNG – fließender Inhalt mit automatischem Seitenumbruch
  // ════════════════════════════════════════════════════════════════════════
  function zeichneVereinbarung() {
    const s = { seite: 1, y: 0 };
    s.y = zeichneWappen();
    fusszeile('Vereinbarung ASK Mannersdorf', s.seite);
    entwurfHinweis();
    const neueSeite = () => {
      doc.addPage([W, H], 'portrait');
      s.seite++;
      s.y = 38;
      fusszeile('Vereinbarung ASK Mannersdorf', s.seite);
      entwurfHinweis();
    };
    const check = (benoetigt = 40) => { if (s.y + benoetigt > SEITENRAND_UNTEN) neueSeite(); };

    // Titel + Nummer
    schreib('VEREINBARUNG', W / 2, s.y + 18, { size: 18, bold: true, align: 'center' });
    s.y += 28;
    const nrText = `Nr. ${f.nummer || ''}`;
    const nrBreite = breite(nrText, 14, true) + 12;
    fuell(W / 2 - nrBreite / 2, s.y, W / 2 + nrBreite / 2, s.y + 16, '#FFFF00');
    schreib(nrText, W / 2, s.y + 12, { size: 14, bold: true, align: 'center' });
    s.y += 26;

    s.y = abs([text('Abgeschlossen zwischen dem ASK Mannersdorf und dem Spieler')], ML, s.y) + 6;

    s.y = eingabeFeld('NAME:', f.name, s.y);
    s.y = eingabeFeld('ADRESSE:', f.adresse, s.y);
    s.y = eingabeFeld('MAIL:', f.mail, s.y) + 8;

    check(25);
    s.y = abs([
      text('Der ASK Mannersdorf entschädigt den Spieler mit einem '),
      fett('FIXUM als (Fahrtkosten-Spesenersatz)'),
      text(' pro Anwesenheit beim Training und geleisteten Spielen.')
    ], ML, s.y) + 4;

    // Punkt 1
    check(60);
    schreib('1.', ML, s.y, { bold: true });
    schreib('Fixum:', ML + 18, s.y, { bold: true, underline: true });
    s.y = abs([text('Sowohl der Zeitraum, als auch die Höhe wird mit jedem einzelnen Spieler frei vereinbart. Gleiches gilt für die Auszahlung.')],
      ML + 90, s.y, MR - ML - 90) + 4;

    schreib('Fixum:', ML + 70, s.y, { bold: true });
    schreib('€', ML + 110, s.y);
    fuell(ML + 120, s.y - 10, ML + 200, s.y + 2, HELLBLAU);
    schreib(formatiereBetrag(f.fixum), ML + 122, s.y, { bold: true });
    linie(ML + 120, s.y + 2, ML + 200, s.y + 2);
    s.y += 16;

    schreib('Voraussetzungen:', ML + 60, s.y, { bold: true });
    s.y += 14;

    const abcPunkte = [
      ['a)', [text('Mindestens 100%ige Anwesenheitspflicht beim Training (lt. Anwesenheitsliste). Anwesenheitspflicht bei Verletzung bzw. Krankheit in Absprache mit dem Trainer.')]],
      ['b)', [text('Mindestens 50%ige Anwesenheit / Verfügbarkeit als Spieler in der Kampfmannschaft (aller Meisterspiele).')]],
      ['c)', [text('Bei Langzeitverletzungen bekommt der Spieler die pauschalierte AWE max. 1 Monat ab dem Zeitpunkt der Verletzung. In der Zeit werden KEINE Punkteprämien ausbezahlt! Die pauschalierte AWE wird erst wieder ab dem Zeitpunkt der Einsatzfähigkeit (Match-Fit!) des Spielers ausbezahlt.')]],
      ['d)', [
        text('Bei Verletzung während der Freizeit*, wird nur der „angefangene Monat“ fertig ausbezahlt! (*Dazu zählen auch Verletzungen aufgrund von Einsätzen bei '),
        ul('Futsal- oder Hallenfußballveranstaltungen!'),
        text(' Diese sind außerdem mit dem Trainer abzustimmen!!)')
      ]]
    ];
    const abcX = ML + 80;
    for (const [marke, spans] of abcPunkte) {
      check(30);
      schreib(marke, abcX - 20, s.y);
      s.y = abs(spans, abcX, s.y, MR - abcX) + 2;
    }
    s.y += 4;

    // Punkt 2
    check(40);
    schreib('2.', ML, s.y, { bold: true });
    s.y = abs([
      text('Der Verein ist berechtigt, bei besonders gravierenden Verstößen durch den Spieler (nachweisliches Selbstverschulden,...), wobei dem Verein ein sogenannter Folgeschaden entsteht (z.B. anschließende Sperre,...), '),
      fett('eine Geldstrafe'),
      text(' (z.B. prozentuelle Reduzierung oder komplette Streichung des Fixums), in Abzug zu bringen.')
    ], ML + 18, s.y, MR - ML - 18) + 4;

    // Punkte 3–11
    const klauseln1 = [
      ['3.', [text('Die Entscheidung, ob der Spieler am Spielbericht der Kampfmannschaft aufscheint, obliegt alleine dem Trainer der KM des ASK Mannersdorf.')]],
      ['4.', [text('Der Trainer legt die Trainingstage fest und führt eine Anwesenheitsliste. Diese dient als Basis für die Auszahlung. Bei einer Trainingsbeteiligung unter '), fett('90%'), text(' behält sich der Verein vor, entsprechende Abzüge bei der Auszahlung zu tätigen.')]],
      ['5.', [text('Für eine eventuelle Steuerliche Veranlagung muss der Spieler selbst sorgen.')]],
      ['6.', [text('Der Erhalt der Aufwandsentschädigung stellt für den Spieler weder einen Hauptberuf noch eine Haupteinnahmequelle dar.')]],
      ['7.', [text('Die Auszahlung erfolgt (sofern nicht anderes vereinbart) monatlich 10x im Jahr.')]],
      ['8.', [text('Jeder angemeldete Spieler hat einen Jahresmitgliedsbeitrag von € 50,- zu entrichten.')]],
      ['9.', [text('Jeder angemeldete Spieler hat einen monatlichen Wäsche- & Masseur-Beitrag von mindestens € 30,- bis maximal 50,- zu entrichten! (richtet sich nach dem Aufwand!)')]],
      ['10.', [text('Über die vereinbarte Summe ist Stillschweigen zu bewahren!')]],
      ['11.', [
        text('Sollte unter Punkt 1-10 anderes/zusätzliches vereinbart werden, ist dies hier im Vertrag unter Punkt 11 (ANMERKUNGEN) zu ergänzen und schriftlich festzuhalten. Nicht im Vertrag festgehaltene Vereinbarungen gelten als '),
        gelbFett('NICHT GETROFFEN!')
      ]]
    ];
    for (const [nr, spans] of klauseln1) {
      check(30);
      schreib(nr, ML, s.y, { bold: true });
      s.y = abs(spans, ML + 22, s.y, MR - ML - 22) + 3;
    }

    // Anmerkungen-Box
    check(80);
    s.y += 4;
    schreib('Anmerkungen:', ML, s.y, { bold: true });
    const boxTop = s.y + 5;
    const boxH = 60;
    fuell(ML + 80, boxTop, MR, boxTop + boxH, HELLBLAU_BOX);
    rahmen(ML + 80, boxTop, MR, boxTop + boxH);
    if ((f.anmerkungen || '').trim()) zeichneSpans([text(f.anmerkungen)], ML + 83, boxTop + 12, MR - ML - 86);
    s.y = boxTop + boxH + 10;

    // Punkte 12–13
    const klauseln2 = [
      ['12.', [text('Laufzeit der Spielervereinbarung: '), { text: '30.06.2027', bold: true, underline: true, highlight: null }]],
      ['13.', [
        text('Utensilien, die vom Verein zur Verfügung gestellt werden, können jederzeit zurückgefordert werden. Sobald der Spieler den Verein verlässt, obliegt es dem Verein, ob die Utensilien wieder abzugeben sind. Werden diese nicht zurückgegeben, wird dem Spieler ein Betrag bis zu '),
        fett('€ 200,-'),
        text(' abgezogen oder in Rechnung gestellt.')
      ]]
    ];
    for (const [nr, spans] of klauseln2) {
      check(30);
      schreib(nr, ML, s.y, { bold: true });
      s.y = abs(spans, ML + 22, s.y, MR - ML - 22) + 3;
    }

    // Datum
    check(30);
    s.y += 10;
    schreib('Datum:', ML, s.y, { bold: true });
    fuell(ML + 45, s.y - 10, ML + 200, s.y + 2, HELLBLAU);
    if ((f.datum || '').trim()) schreib(f.datum, ML + 47, s.y);
    linie(ML + 45, s.y + 2, ML + 200, s.y + 2);
    s.y += 26;

    // Unterschriften
    const feldH = 55;
    const feldB = (TW - 30) / 2;
    check(feldH * 2 + 60);
    const xL = ML;
    const xR = ML + feldB + 30;
    const yOben = s.y;
    unterschriftsFeld('Obmann', unterschriften.obmann, xL, yOben, feldB, feldH);
    unterschriftsFeld('Spieler', unterschriften.spieler, xR, yOben, feldB, feldH);
    const yUnten = yOben + feldH + 35;
    unterschriftsFeld('Sportlicher Leiter', unterschriften.sportlicherLeiter, xL, yUnten, feldB, feldH);
    unterschriftsFeld('Kassier', unterschriften.kassier, xR, yUnten, feldB, feldH);
    zeichneStempel(W / 2, yOben + feldH + 17, 38);
  }

  // ════════════════════════════════════════════════════════════════════════
  // ZUSATZ ZUR VEREINBARUNG
  // ════════════════════════════════════════════════════════════════════════
  function zeichneZusatz() {
    let y = zeichneWappen();
    fusszeile('Zusatz zur Vereinbarung ASK Mannersdorf', 3);
    entwurfHinweis();

    schreib('ZUSATZ', W / 2, y + 14, { size: 18, bold: true, align: 'center' });
    y += 20;
    schreib('zur', W / 2, y + 12, { size: 12, align: 'center' });
    y += 18;
    schreib('VEREINBARUNG', W / 2, y + 14, { size: 18, bold: true, align: 'center' });
    y += 20;

    const nrFeldB = 140;
    const nrFeldX = (W - nrFeldB) / 2;
    fuell(nrFeldX, y, nrFeldX + nrFeldB, y + 16, HELLBLAU);
    rahmen(nrFeldX, y, nrFeldX + nrFeldB, y + 16);
    schreib(f.nummer || '', W / 2, y + 12, { bold: true, align: 'center' });
    y += 28;

    y = abs([text('Abgeschlossen zwischen dem ASK Mannersdorf und dem Spieler:')], ML, y) + 4;
    fuell(ML, y, MR, y + 16, HELLBLAU);
    rahmen(ML, y, MR, y + 16);
    schreib(f.name || '', ML + 3, y + 12, { bold: true });
    y += 28;

    y = abs([
      text('Der ASK Mannersdorf entschädigt den Spieler zusätzlich zum vereinbarten Fixum mit einem monatlichen '),
      fett('BONUS (1)'), text(' und/oder einer '), fett('PUNKTEPRÄMIE (2):')
    ], ML, y) + 8;

    // 1. Bonus
    schreib('1.', ML, y, { bold: true });
    schreib('Bonus:', ML + 14, y, { bold: true, underline: true });
    schreib('€', ML + 70, y);
    fuell(ML + 80, y - 10, ML + 160, y + 2, HELLBLAU);
    schreib(formatiereBetrag(f.bonus), ML + 82, y, { bold: true });
    linie(ML + 80, y + 2, ML + 160, y + 2);
    y += 20;

    // 2. Punkteprämie
    schreib('2.', ML, y, { bold: true });
    y = abs([{ text: 'Punkteprämie als (Fahrtkosten und Spesenersatz):', bold: true, underline: true, highlight: null }],
      ML + 14, y, MR - ML - 14) + 4;

    y = abs([text('Die Prämien werden nach tatsächlicher Spielzeit pro Meisterschaftsbegegnung berechnet.')],
      ML + 20, y, MR - ML - 20);
    const bullets = [
      'Ist der Spieler bei einem Meisterschaftsspiel ab Beginn im Einsatz, besteht Anspruch auf vollen Ersatz.',
      'Ist der Spieler ab der 45. bis zur 90. Minute im Einsatz, erhält er 75%.',
      'Ist dieser ab der 76. Minute im Einsatz erhält er 50%'
    ];
    for (const b of bullets) {
      schreib('•', ML + 28, y);
      y = abs([text(b)], ML + 38, y, MR - ML - 38) + 1;
    }
    y += 6;

    const zahlenFeld = (label, wert, yPos) => {
      schreib(label, ML + 40, yPos, { bold: true });
      schreib('€', ML + 200, yPos);
      fuell(ML + 212, yPos - 10, ML + 300, yPos + 2, HELLBLAU);
      schreib(formatiereBetrag(wert), ML + 214, yPos, { bold: true });
      linie(ML + 212, yPos + 2, ML + 300, yPos + 2);
      return yPos + 16;
    };
    y = zahlenFeld('Sieg (€)', f.siegProPunkt, y);
    y = zahlenFeld('Unentschieden (€)', f.unentschieden, y) + 8;

    const klauseln = [
      ['3.', [text('Die Auszahlung des Bonus erfolgt monatlich 10x im Jahr.')]],
      ['4.', [text('Für die Auszahlung gelten dieselben Bedingungen (Trainingsbeteiligung, etc.) wie in der Vereinbarung festgehalten!')]],
      ['5.', [text('Über die vereinbarten Summen (Fixum, Punkteprämie) ist Stillschweigen zu bewahren!')]]
    ];
    for (const [nr, spans] of klauseln) {
      schreib(nr, ML, y, { bold: true });
      y = abs(spans, ML + 18, y, MR - ML - 18) + 2;
    }
    y += 4;

    // Anmerkungen
    schreib('6.', ML, y, { bold: true });
    schreib('Anmerkungen:', ML + 14, y);
    y += 5;
    const anmBoxH = 52;
    fuell(ML, y, MR, y + anmBoxH, HELLBLAU_BOX);
    rahmen(ML, y, MR, y + anmBoxH);
    if ((f.anmerkungen || '').trim()) zeichneSpans([text(f.anmerkungen)], ML + 3, y + 12, TW - 6);
    y += anmBoxH + 14;

    // Datum
    schreib('Datum:', ML, y, { bold: true });
    fuell(ML + 45, y - 10, ML + 160, y + 2, HELLBLAU);
    if ((f.datum || '').trim()) schreib(f.datum, ML + 47, y);
    linie(ML + 45, y + 2, ML + 160, y + 2);
    y += 20;

    // Unterschriften: 3 Spalten
    const dreiB = (TW - 20) / 3;
    const x1 = ML;
    const x2 = ML + dreiB + 10;
    const x3 = ML + 2 * dreiB + 20;
    const feldH = 55;
    unterschriftsFeld('Sportlicher Leiter', unterschriften.sportlicherLeiter, x1, y, dreiB, feldH);
    unterschriftsFeld('Obmann', unterschriften.obmann, x2, y, dreiB, feldH);
    unterschriftsFeld('Spieler', unterschriften.spieler, x3, y, dreiB, feldH);
    zeichneStempel(x2, y + feldH + 4, 32);

    y += feldH + 20;
    linie(x1, y, x1 + dreiB, y);
    linie(x2, y, x2 + dreiB, y);
    linie(x3, y, x3 + dreiB, y);
  }

  if (f.typ === 'ZUSATZ') zeichneZusatz();
  else zeichneVereinbarung();
  return doc;
}
