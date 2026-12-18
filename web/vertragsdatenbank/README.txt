Vertragsportal – https://askmannersdorf.at/vertragsdatenbank/
=============================================================

Dieser Ordner ist der vollständige, aktuelle Stand des Web-Portals.
Zum Aktualisieren alle Dateien per Hoststar nach /vertragsdatenbank/ hochladen
(Ordnerstruktur beibehalten: js/, vendor/, assets/).

NICHT hochladen / NICHT überschreiben:
  - js/firebase-config.js liegt nur auf dem Server (mit den echten Firebase-Werten).
    Hier im Repo gibt es nur die Vorlage js/firebase-config.VORLAGE.js.
  - README.txt muss nicht auf den Server. Firestore-Regeln: firestore.rules im Repo-Hauptordner.

Versionsnummer:
  Bei jeder Änderung die Versionsnummer (?v=JJJJ-MM-TT…) ÜBERALL gleich setzen:
  index.html, js/app.js (Importe + VERSION) und js/auszahlung.js (Import von daten.js).
  Unterschiedliche Nummern beim Import von daten.js führen dazu, dass Firebase
  doppelt startet und das Portal nicht lädt.
  Die aktuelle Version steht auf der Login-Seite unten.

Aufbau:
  index.html        Startseite, bindet alles ein
  style.css         Grund-Design
  auszahlung.css    Design der Reiter Statistik / Bestätigung
  js/app.js         Login, Spielerliste, Verträge, Formulare, Unterschriften, Stempeln, Benutzer
  js/daten.js       Firebase-Zugriff (gleiche Sammlungen wie die App)
  js/pdf.js         Vertrags-PDF (Text der Vereinbarung / des Zusatzes – gleich halten mit
                    app/.../data/VertragsPdfErsteller.kt)
  js/auszahlung.js  Reiter Statistik und Bestätigung (Vereins-Benutzer)
  vendor/           Firebase, jsPDF, QR-Code (lokal, kein CDN)
  assets/           Wappen, Stempel, Schrift
  .htaccess         verhindert, dass Browser alte Dateien zwischenspeichern
