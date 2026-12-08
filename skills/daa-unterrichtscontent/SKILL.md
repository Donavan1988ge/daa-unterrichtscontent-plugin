---
name: daa-unterrichtscontent
description: >-
  Erstellt vollständige, prüfungsnahe Unterrichtsmaterialien im Corporate Design
  der Deutschen Angestellten-Akademie (DAA) für IT-Umschulungen nach einem
  Wochenplan oder Themenüberblick: interaktive Offline-IBL-Module (HTML mit
  eingebettetem NotebookLM-Lernvideo), PowerPoint-Präsentationen im originalen
  DAA-Folienmaster, schwarz-weiß-druckfreundliche Teilnehmer-Scripts (DOCX und
  PDF), Dozenten-Lösungsseiten (HTML) sowie optionale Word-Vorlagen und
  ZIP-Archive. Immer verwenden, wenn der Nutzer Unterrichtscontent, Folien,
  Scripts, Flipped-Classroom- oder IBL-Module für Kurse, Lernfelder oder
  einzelne Unterrichtstage im DAA-Stil erstellen möchte.
---

# DAA-Unterrichtscontent erstellen

Dieser Skill standardisiert die Erstellung von Unterrichtsmaterialien im **DAA Design** (Deutsche Angestellten-Akademie, IT-Umschulungen) auf Basis der mitgelieferten Vorlagen in `./resources/`, der Detail-Referenzen in `./references/` und der Hilfsskripte in `./scripts/`.

## Vor Beginn klären (kurz fragen, falls offen)
Falls der Nutzer diese Punkte nicht bereits vorgegeben hat, kurz mit `ask_question` abklären:
1. **Umfang & Tage:** Einzelner Tag oder gesamter Wochenplan? Welche Tage haben eine vorgeschaltete Flipped-Classroom-/IBL-Phase?
2. **Vorwissen:** Gab es im Wochenplan farbige Markierungen (z. B. schon früher behandelte Themen)?
3. **Praxisszenario & Absender:** Durchgängiges Beispielprojekt (Standard: fiktive **GreenTech GmbH**) sowie Kursname und Autoren für Kopf-/Fußzeilen (Standard: `Deutsche Angestellten-Akademie`, `Nicki Schäfer & Michael Chyla`, sofern nicht anders gewünscht).
4. **Lernvideo & SCORM:** Standardmäßig **mit eingebettetem NotebookLM-Lernvideo** in jedem IBL-HTML und **ohne SCORM** (SCORM-2004-ZIP nur erstellen, wenn der Nutzer es ausdrücklich wünscht).

---

## Verbindliche Qualitäts- und Designregeln
Details stehen in [design-und-didaktik.md](./references/design-und-didaktik.md). Die wichtigsten Grundsätze gelten immer:
- **Sprache:** Höfliche Anrede **„Sie“**, sachlich, kurz, aktiv, **keine Gedankenstriche (`—` oder ` – `)** im Fließtext.
- **Corporate Design:** Immer auf weißem Grund (`#FFFFFF`), Schrift `Arial`, Farben `#0069B4` (DAA Blau), `#00338D` (DAA Navy), `#FFC82E` (DAA Gelb nur als Fläche oder Akzent auf Navy), alles eckig.
- **Durchgängige Zahlen & Konsistenz:** Alle Rechenbeispiele, Termine, Budgets, Anforderungen und Meilensteine müssen über IBL, Präsentation, Script, Grafiken und Lehrkraft-HTML zu 100 % übereinstimmen (mathematisch per Python gegenprüfen!).
- **Teams-Online-Tauglichkeit:** Jedes Unterrichtsthema im Dreischritt **Worum geht es?** (Alltagsbeispiel) -> **Wie geht es?** (Fachmodell + Praxisbeispiel) -> **kurze Übung in Teams** (Chat, Chat-Wasserfall, Reaktionen, Forms-Umfrage, Whiteboard). **Keine Gruppenräume** einplanen.

---

## Schritt-für-Schritt-Workflow

### 1. Video-Quellen schreiben und NotebookLM frühzeitig starten
Wenn ein oder mehrere Tage ein Flipped-Classroom-IBL-Modul enthalten, **zuerst** die Video-Textquellen erstellen und die Video-Erstellung in NotebookLM anstoßen, damit die Renderzeit (6–12 Min.) parallel genutzt wird:
- Exaktes Vorgehen: [notebooklm-video-workflow.md](./references/notebooklm-video-workflow.md).
- Kurzfassung:
  1. Sprechfreundliche deutsche Markdown-Quelle (ca. 6–9 KB) je IBL-Thema schreiben und unter `<Artifact Directory Path>/browser_sandbox/references/` ablegen.
  2. Den `browser`-Subagenten (`Model: "flash"`) auf `https://notebooklm.google.com` schicken (bei Login-Anforderung kurz den Nutzer anmelden lassen).
  3. Quellen immer über NotebookLMs regulären Dialog **„Kopierter Text“** einfügen (nicht `setInputFiles`), je Notebook im Studio die **Video-Übersicht** (Format **Erklärvideo**, Sprache **Deutsch**, Fokus auf rein deutsche Folienbeschriftungen) starten und Notebook-URLs notieren.

### 2. Unterrichtsmaterialien je Tag erstellen (bei mehreren Tagen parallel per Subagenten)
Für jeden Tag mit IBL folgende Komponenten erzeugen (bei mehreren Tagen pro Tag oder Themenblock einen eigenen `self`-Subagenten parallel laufen lassen):

1. **Interaktives IBL-Modul (Standalone-HTML)**
   - Spezifikation: [ibl-datenformat.md](./references/ibl-datenformat.md).
   - 7 Etappen (`e00` bis `e06`), `alleOffen: true`, eindeutiger `localStorage`-Schlüssel je Modul, ohne sichtbare Zeitangaben, ohne OneNote-/Teams-Kanal-Aufträge, ohne Code-Feld, mit „Speichern und Export“ (JSON & PDF).
   - In Etappe 1 oder 2 die Marker `<!-- LERNVIDEO START -->` und `<!-- LERNVIDEO ENDE -->` setzen.
   - 30 Testfragen im Pool (je 6 aus `e01`–`e05`, 15 gezogen, ab 70 % bestanden) und 20-Punkte-IHK-Aufgabe zur Selbstkontrolle.
   - Bündeln mit [build_ibl_standalone.py](./scripts/build_ibl_standalone.py) unter Nutzung von `./resources/` (`daa-modul.css`, `modul.js`, `scorm2004.js`, `daa-logo.svg`).

2. **Präsentation (`.pptx` im originalen DAA-Folienmaster)**
   - Immer [daa_master_template.pptx](./resources/daa_master_template.pptx) als Basis laden (`Presentation(template_path)`) und [daa-logo.png](./resources/daa-logo.png) auf Folie 1 nutzen.
   - Typischer Umfang: 36–40 Folien für einen vollen Unterrichtstag (08:30–13:00 Uhr) bzw. 16–24 Folien für Kurzinputs.
   - Verlaufsplan auf Folie 2 und alle Übungs-/Exit-Quiz-Lösungen in den **Sprechernotizen**.
   - Fachdiagramme (Organigramme, PSP, Gantt, Netzplan, Risikomatrix, MTA usw.) als klare native Shapes oder 300-DPI-Grafiken einbauen.
   - Letzte Folie (`DAA Statement`): Ausblick auf das nächste Flipped-Classroom-Thema.

3. **Teilnehmer-Script (`.docx` und `.pdf`, S/W-druckfreundlich)**
   - Bearbeitbare Word-Fassung mit `python-docx` (A4, 2 cm Rand, Titelseite mit dunkelblauem Balken und `daa-logo.png`, ab Seite 2 Kopfzeile mit `PAGE`-Feld und DAA-Fußzeile, Tabellenköpfe `#EDEDED`).
   - Ausgearbeitete Beispiele, 300-DPI-S/W-taugliche Grafiken und **vollständige Übungs- und Exit-Quiz-Lösungen** statt leerer Ausfüllfelder.
   - Deckungsgleiche Druck-HTML per Chrome Headless zu `.pdf` rendern:
     `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir=/tmp/chrome_pdf_daa --disable-gpu --no-sandbox --no-pdf-header-footer --print-to-pdf=<ziel.pdf> file://<druck.html>`

4. **Nur für Dozenten (`_Lehrkraft.html` + `_Video_Quelle.md`)**
   - Alle IBL-Lösungen, Mini-Checks, 30 Testfragen und IHK-Erwartungshorizont **programmatisch aus `daten.js`** erzeugen (100 % Konsistenz!).
   - Einbettung in Vor- und Unterrichtstag, Teams-Vorbereitung (Forms-Umfragen, Whiteboards), typische Fehlvorstellungen und didaktische Vereinfachungen dokumentieren.
   - Marker `<!-- LERNVIDEO-LK START -->` und `<!-- LERNVIDEO-LK ENDE -->` für die automatische Video-Metadaten-Tabelle setzen.

5. **Praxisvorlagen (falls im Wochenplan sinnvoll)**
   - Bei Projekttagen (z. B. Projektdokumentation, Übergabe/Abschluss) bearbeitbare `.docx`-Muster (Gerüst mit echten Formatvorlagen & Feldern, Abnahmeprotokoll, Checklisten) im Ordner `Vorlagen_Teilnehmende/` beilegen.

6. **`LIESMICH.txt`**
   - Knappe Übersicht über alle Ordner, Teams-Vorbereitungen (konkrete Foliennummern für Forms/Whiteboard) und Browser-Hinweise.

### 3. Fertige NotebookLM-Videos herunterladen und einbetten
1. Über denselben `browser`-Subagenten (`send_message`) die fertigen `.mp4`-Videos aus den NotebookLM-Notebooks herunterladen.
2. Für jeden IBL-Tag [embed_video.py](./scripts/embed_video.py) ausführen (komprimiert auf `1280×720` H.264/AAC ~7,5–9,5 MB, extrahiert Poster-JPG, bettet Base64 ins IBL-HTML ein, aktualisiert Lehrkraft-HTML und baut das Tages-ZIP neu).
3. Jedes erzeugte Poster-JPG mit `read_file` kurz sichten (Titel lesbar, deutsch, kein Bildfehler).

### 4. Paketieren und abschließend prüfen
1. Alle Tages-ZIPs (und bei mehreren Tagen ein sauberes Gesamt-ZIP `..._Alle_Tage_Materialien.zip` ohne `.DS_Store` und ohne verschachtelte Einzel-ZIPs) erstellen.
2. Pflichtprüfung mit [verify_daa_package.py](./scripts/verify_daa_package.py) laufen lassen:
   `python3 scripts/verify_daa_package.py <zielordner> --expect-video`
3. Stichproben-Sichtkontrolle der PDF-Seiten via `pdftoppm -png -r 110` + `read_file` (Deckblatt, Tabellen, Diagramm-Seiten, letzte Seite) sowie `node --check` auf allen JS-Dateien.
4. Erst wenn 0 Fehler gemeldet werden, dem Nutzer die Ergebnisse mit klickbaren `file://`-Links übergeben.
