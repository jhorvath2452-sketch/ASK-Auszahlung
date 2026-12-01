Vertragsportal (https://askmannersdorf.at/vertragsdatenbank/) – Erweiterung Statistik & Bestätigung
=================================================================================================

Diese Dateien per Hoststar in den Ordner /vertragsdatenbank/ hochladen
(bestehende index.html überschreiben, die anderen beiden sind neu):

  index.html            -> /vertragsdatenbank/index.html      (ersetzt)
  auszahlung.css        -> /vertragsdatenbank/auszahlung.css  (neu)
  js/auszahlung.js      -> /vertragsdatenbank/js/auszahlung.js (neu)

Alle anderen Dateien des Portals (style.css, js/app.js, js/daten.js, js/pdf.js,
js/firebase-config.js, vendor/, assets/) bleiben unverändert.

Funktion:
- Vereins-Benutzer (alle Rollen außer SPIELER) sehen nach dem Login oben die
  Reiter "Verträge | Statistik | Bestätigung". Spieler sehen weiterhin nur ihre Verträge.
- Statistik: wie in der App (Name, Saison, Monate, Summe) plus Übersicht aller
  Personen, wenn kein Name gewählt ist.
- Bestätigung: Liste mit Filter nach Name/Jahr/Monat, Details mit Unterschrift,
  Drucken / als PDF speichern, Löschen mit PIN (40 Tage Papierkorb wie in der App),
  Export der gefilterten Liste als CSV für Excel.
- Daten: Firestore-Sammlung "auszahlungen" (dieselbe wie die App), keine neuen Regeln nötig.
