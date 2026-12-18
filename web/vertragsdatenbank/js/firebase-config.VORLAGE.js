// Firebase-Projekt "ask-mannersdorf" – dasselbe Projekt wie die ASK-Auszahlung-App.
// Dadurch sehen App und Web-Portal dieselben Verträge, Benutzer und Unterschriften.
//
// WICHTIG: In der Firebase-Konsole unter Projekteinstellungen -> Meine Apps
// eine "Web-App" hinzufügen und die dort angezeigten Werte hier eintragen
// (vor allem apiKey und appId). Der apiKey unten stammt aus der
// google-services.json der Android-App und funktioniert nur, wenn er nicht
// auf Android-Apps beschränkt ist.
export const firebaseConfig = {
  apiKey: 'AIzaSyDEpJKXNY0o8kbTfQPB3fXCPhy3VWm6KMI',
  authDomain: 'ask-mannersdorf.firebaseapp.com',
  projectId: 'ask-mannersdorf',
  storageBucket: 'ask-mannersdorf.firebasestorage.app',
  messagingSenderId: '629070978428',
  appId: '' // <- appId der Web-App eintragen
};
