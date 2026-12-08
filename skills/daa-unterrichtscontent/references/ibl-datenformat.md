# IBL-Modul: HTML-Struktur und `daten.js`-Format

Alle IBL-Module nutzen die fertige Vanilla-JS-Engine in `../resources/` (`daa-modul.css`, `modul.js`, `scorm2004.js`, `daa-logo.svg`) und werden mit `../scripts/build_ibl_standalone.py` zu einer einzigen offline lauffähigen HTML-Datei gebündelt.

## 1. Aufbau von `index.html` (7 Etappen `e00` bis `e06`)
- Kopfbereich: `<header class="kopf">` mit `eyebrow`, `modul-titel`, Fortschrittsbalken (`#fortschritt-balken`, `#fortschritt-text`, `#lms-hinweis`, `#speicherstatus`, `#sichern-knopf`, `#hilfe-knopf`) und `<img class="logo" src="img/daa-logo.svg">`.
- Ausklappbare Sektionen `#sichern` (JSON speichern/laden, PDF-Druck) und `#hilfe` (ohne Code-Feld).
- `.layout`: `<nav class="path"><ol id="lernpfad"></ol><p class="pfad-meldung" id="pfad-meldung" hidden></p></nav>` und `<main id="inhalt">` mit sieben `<section class="stage etappe" data-etappe="e0X" hidden>`.
- **Etappe 0 (`e00`)**: Start, Faktenraster (`<dl class="facts">`), Rolle + E-Mail/Ticket-Box (`.mail`), Lernziele (`.box.goals` nach Fach-/Methoden-/Sozialkompetenz), `<ol class="route" id="route"></ol>`, Hinweise „So arbeiten Sie“.
- **Etappe 1 bis 4 (`e01`–`e04`)**: Lehrtexte, Alltagsbilder (`.box.alltag`), inline SVGs/Schaubilder, interaktive UI-Elemente (`.tabs[data-tabs]`, `.stepper[data-stepper]`, `.flipgrid` mit `button.flip[data-flip]`, Glossar-Pop-ups `<button type="button" class="begriff" data-def="...">`), je 2 Übungscontainer `<div data-uebung="e0X-..."></div>`, Merksatz (`.box.merk`) und `<div data-minicheck="mc0X"></div>`.
- **Video-Anker (zwingend für NotebookLM-Einbettung!):** In Etappe 1 oder Etappe 2 direkt nach dem `<header>` exakt diese beiden Kommentarzeilen setzen:
  ```html
  <!-- LERNVIDEO START -->
  <!-- LERNVIDEO ENDE -->
  ```
- **Etappe 5 (`e05`)**: Praxisaufträge zum durchgehenden Szenario (Pflicht: `e05-basis` + `e05-werkstatt`; freiwillig: `e05-standard` + `e05-zusatz` als Brücke zum Präsenztag) + Hinweis „Notieren Sie sich eine offene Frage“.
- **Etappe 6 (`e06`)**: Lernkontrolle mit `<div id="test-bereich"></div>` und `<div id="ihk-bereich"></div>` + Merksatz „Gut vorbereitet für Tag X“.
- Fußband `<footer class="fuss">` + `<div id="bericht" class="bericht" aria-hidden="true"></div>` + Scripts.

## 2. Aufbau von `daten.js` (`window.LFDATEN`)
```js
window.LFDATEN = window.LFDATEN || {};
LFDATEN.MODUL = {
  kennung: 'eindeutige-modul-id',   // z. B. 'it7-01-tag4-fc' (wichtig für JSON-Export & localStorage!)
  titel: 'Modultitel',
  untertitel: 'Kurzbeschreibung',
  kuerzel: 'IT.VII.01',
  ticket: 'Praxisszenario-Bezug',
  bestehen: 70,
  testFragen: 15,
  freigabeCode: 'IT7-OFFEN',
  alleOffen: true
};
LFDATEN.ETAPPEN = [
  { id: 'e00', nr: '0', titel: 'Start', min: 3, pflicht: ['e00-start'] },
  { id: 'e01', nr: '1', titel: '...', route: '...', min: 20, pflicht: ['e01-a', 'e01-b'], mc: 'mc01' },
  { id: 'e05', nr: '5', titel: 'Aufträge ...', route: '...', min: 25, pflicht: ['e05-basis', 'e05-werkstatt'] },
  { id: 'e06', nr: '6', titel: 'Lernkontrolle', route: '...', min: 12, pflicht: [], test: true }
];
```
*(Hinweis: `min` dient nur als Richtwert für die Lehrkraft-HTML und wird im Modul nicht angezeigt.)*

### Unterstützte Übungstypen in `LFDATEN.UEBUNGEN`
1. `start`: `{ typ: 'start', titel: 'Los geht’s auf der Startseite' }`
2. `entscheid`: Entscheidungskarten mit Sofort-Feedback (`optionen: [...]`, `faelle: [{ kopf, text, r, fb }]`)
3. `sort`: Karten per Drag & Drop oder Klick in Fächer sortieren (`faecher: [{ id, label }]`, `karten: [{ id, text, r, fb }]`)
4. `match`: Zeilen per Dropdown zuordnen (`optionen: [...]`, `zeilen: [{ text, r, fb }]`)
5. `reihe`: Schritte in die richtige Reihenfolge bringen (`items: [...]`, `fb: '...'`)
6. `cloze`: Lückentext (`text: '... {{a}} ...'`, `luecken: { a: { opt: [...], r: '...' } }`)
7. `fehlerjagd`: Dokumentzeilen prüfen und fehlerhafte Zeilen markieren (`dokArt`, `dokTitel`, `zeilen: [{ nr, text, fehler: null|'Fehlerart', fb, besser? }]`, `fertig`)
8. `matrix`: Vergleichsmatrix mit Dropdowns (`zeilenKopf`, `spalten: [{ id, label, opt: [...] }]`, `zeilen: [{ id, label, r: { spId: '...' }, fb: { spId: '...' } }]`)
9. `roterfaden`: Zuordnung links/rechts + Lücke finden (`lhTitel`, `phTitel`, `lh: [{ id, text }]`, `ph: [{ id, text, r, fb }]`, `luecke: { frage, r, fb }`)
10. `werkstatt`: Bausteine per Radiogruppen zusammenstellen mit Live-Vorschau & PDF-Bericht (`kopf`, `vorschauTitel`, `anforderungen: [{ lh, ph?, text, felder: [{ label, opt: [...], r, fb }] }]`, `fertig`)
11. `auftrag-basis`: Auswahl + Begründungsfeld (`stufe: 'basis'`, `felder: [{ id, frage, opt: [...], r }]`, `loesung: [[titel, text], ...]`)
12. `auftrag-text`: Freitext + Checkliste + Mindestzeichenzahl (`stufe: 'standard'|'zusatz'`, `checkliste?: [...]`, `textfeld: { id: 't', label, min }`, `loesung`)

### Mini-Checks, Testpool und IHK-Aufgabe
- `LFDATEN.MINICHECKS`: `mc01` bis `mc04`, je **4 Fragen** (`single`, `multi`, `tf`).
- `LFDATEN.TESTPOOL`: **30 Fragen** (je **6** mit `e: 'e01'` bis `'e05'`), gemischte Typen (`single`, `multi`, `tf`, `order`, `zuord`, `num`).
- `LFDATEN.IHK`: `{ situation: '...', teile: [{ id: 'a', p: 4, frage: '...', eh: ['...'] }] }` — Punktesumme exakt **20 Punkte**.

## 3. Lehrkraft-HTML (Dozenten-Ansicht)
Die Lehrkraft-HTML wird **programmatisch aus `daten.js`** generiert, damit Aufgaben und Lösungen niemals auseinanderlaufen. Sie enthält den Kommentar-Anker `<!-- LERNVIDEO-LK START -->` ... `<!-- LERNVIDEO-LK ENDE -->`, der von `../scripts/embed_video.py` automatisch mit realer Videodauer, Auflösung und Größe befüllt wird.
