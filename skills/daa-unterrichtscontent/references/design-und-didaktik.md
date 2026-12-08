# DAA Design, Didaktik und Sprachregeln

## 1. Corporate Design (DAA)
Immer auf hellem Grund (`#FFFFFF`, kein Dark-Mode). Alles eckig (einzige Rundung: Nummernkreise im IBL-Lernpfad und Radiobuttons). Schrift durchgehend `Arial` (Web: `Arial, Helvetica, sans-serif`; Code: `Consolas, "Courier New", monospace`).

| Zweck | Hex | Einsatz |
|---|---|---|
| DAA Blau | `#0069B4` | Große Überschriften (`h1`, `h2`, Folientitel), Links, Akzentbalken |
| DAA Navy | `#00338D` | Kernaussagen, Tabellenköpfe (PPTX/HTML), Kachelkanten, Statement-Folien, DOCX-H1/H2 |
| DAA Gelb | `#FFC82E` | Nur als Fläche (Fußband, Titel-Unterband, Übungs-Badge) oder Akzenttext auf Navy |
| Hellblau Tint | `#DCE4F2` | Hervorgehobene Zeilen, aktive Chips, Meilenstein-Zeilen |
| Panel-Grau | `#F4F6F9` | Kartenhintergrund, Infokästen, alternierende Tabellenzeilen |
| Tabellenkopf S/W | `#EDEDED` | Druckfreundlicher Tabellenkopf im Word- und PDF-Script |
| Fließtext | `#1A1A1A` | Grundtext |
| Muted / Eyebrow | `#595959` | Untertitel, Labels, Fußzeilen |
| Linie / Rahmen | `#D9D9D9` / `#BFBFBF` | Dezente Trennlinien und Tabellengitter |
| Semantik | `#2E7D4F` (Grün), `#F08F1E` (Orange), `#CB3E3A` (Rot) | Feedback, SWOT, Risikomatrix, Ampelstatus |

## 2. Sprach- und Dozenten-Feedback-Regeln (zwingend!)
- **Anrede:** durchgängig höfliches **„Sie“**.
- **Ton:** sachlich, kurz, aktiv, praxisnah für IT-Umschulungen (Fachinformatiker / IT-Berufe).
- **Keine Gedankenstriche:** Keine `—` (Geviertstrich) und keine ` – ` (Halbgeviertstrich mit Leerzeichen) im Fließtext; stattdessen Doppelpunkt, Komma oder Punkt verwenden. (Bindestriche in Komposita und „bis“-Spannen wie `AT 1–3` in Tabellen sind zulässig.)
- **IBL-Feedback-Regeln:**
  - Alle Etappen standardmäßig offen (`alleOffen: true`).
  - **Keine sichtbaren Zeitangaben** im Teilnehmenden-Modul (Richtzeiten stehen nur in der Lehrkraft-HTML).
  - **Kein Code-Feld** unter Hilfe.
  - **Keine OneNote- oder Teams-Kanal-Aufträge** im Modul.
  - Oben rechts immer **„Speichern und Export“** (Stand als JSON speichern/laden + Ergebnisse als PDF).
- **Präsentations-Feedback-Regeln:**
  - Jedes Thema im Dreischritt: **1. Worum geht es?** (Alltagsbeispiel) -> **2. Wie geht es?** (Fachmodell + durchgehendes Praxisbeispiel) -> **3. Kurze Übung in Teams** (Chat, Chat-Wasserfall, Reaktionen, Forms-Umfrage, Whiteboard).
  - **Keine Gruppenräume (Breakout Rooms)** einplanen.
  - Verlaufsplan (mit Uhrzeiten, z. B. 08:30 bis 13:00 Uhr) auf Folie 2 in den **Sprechernotizen**, alle Musterlösungen ebenfalls in den Sprechernotizen.
- **Script-Regeln:**
  - **Druckfreundlich für Schwarz-Weiß-Drucker** (keine schweren dunklen Vollflächen, Tabellenköpfe `#EDEDED`, Grafiken mit unterscheidbaren Rahmen/Helligkeiten).
  - **Ausgearbeitete Beispiele und alle Lösungen der Unterrichtsübungen** statt leerer Ausfüllfelder.
  - Immer als bearbeitbares `.docx` UND druckfertiges `.pdf` (via Chrome Headless `--no-pdf-header-footer` mit CSS `@page`-Kopf-/Fußzeilen und `counter(page)`).

## 3. Durchgängiges Praxisszenario
Sofern der Nutzer kein eigenes Szenario vorgibt, ein einheitliches, realistisches Firmenszenario über alle Tage eines Lernfelds durchziehen (z. B. fiktive **GreenTech GmbH**, Frau Brandt, Auszubildender/Kollege Tim, bestehende Infrastruktur wie Server `SRV01`). Alle Zahlen, Termine, Budgets, Meilensteine und IDs müssen über IBL, Präsentation, Script, Grafiken und Lehrkraft-HTML hinweg zu 100 % konsistent sein (mathematisch per Python gegenprüfen!).

## 4. Standard-Ordnerstruktur je Unterrichtstag (ohne SCORM als Standard)
SCORM-Pakete nur noch erstellen, wenn der Nutzer sie ausdrücklich anfordert. Standardmäßig gilt:

- **Tag mit Flipped-Classroom-IBL:**
  - `1_IBL_Vorbereitung_TagX/<Kuerzel>_<Thema>_IBL.html` *(Offline-Einzeldatei inkl. eingebettetem NotebookLM-Lernvideo)*
  - `2_Praesentation_TagX/<Kuerzel>_TagX_<Thema>.pptx`
  - `3_Script_TagX/Script_TagX_<Thema>.docx` und `.pdf`
  - `4_Nur_fuer_Dozenten/<Kuerzel>_<Thema>_Lehrkraft.html` und `<Kuerzel>_<Thema>_Video_Quelle.md`
  - *(optional bei Praxistagen: `5_Vorlagen_Teilnehmende/` für bearbeitbare Word-Vorlagen/Checklisten)*
  - `LIESMICH.txt`
- **Tag ohne vorgeschaltetes IBL (z. B. Einstiegstag oder Projekttag):**
  - `1_Praesentation_TagX/...pptx`
  - `2_Script_TagX/...docx` und `.pdf`
  - *(optional `3_Vorlagen_Teilnehmende/`)*
  - `3_Nur_fuer_Dozenten/...Lehrkraft.html` *(bzw. `4_Nur_fuer_Dozenten/`)*
  - `LIESMICH.txt`
- Plus fertiges Tages-ZIP (`<Kuerzel>_TagX_Materialien.zip`) und bei mehreren Tagen zusätzlich ein Gesamt-ZIP (`<Kuerzel>_Alle_Tage_Materialien.zip`) ohne `.DS_Store`.

## 5. PPTX-Layout-Geometrie (`resources/daa_master_template.pptx`)
Leinwand 16:9 (`13.33" × 7.50"`), Seitenränder links/rechts `0.56"`, Nutzbreite `12.21"`. Sicherer Inhaltsbereich auf Inhalts-/Thema-/Übungsfolien: `x2 <= 12.90"`, `y2 <= 6.65"` (darunter sitzt der Master-Footer mit Foliennummer bei `y = 6.88"`).

Verfügbare Layouts im Template:
- `DAA Titel`: Dunkelblauer Dekostrich (`0.56, 2.05, 1.60×0.06`), Eyebrow, 44pt Titel in `#0069B4`, Untertitel, gelbes Band unten (`0, 5.62, 13.33×1.88`), Datum links in Navy, `daa-logo.png` rechts (`10.83, 5.75, w=1.94"`).
- `DAA Inhalt`: Titel-Placeholder `idx=104` bei `y=0.35"`, Inhalt ab `y=1.25"`.
- `DAA Thema`: Eyebrow (`0.56, 0.36`, 11pt bold `#6B6B6B`), Titel-Placeholder `idx=104` bei `y=0.75"`, Inhalt ab `y=1.65"`.
- `DAA Uebung`: Gelbes Badge oben links (`0.56, 0.38`, `#FFC82E`, Text `#00338D`, z. B. `ZWISCHENÜBUNG · FORMS-QUIZ`), Titel-Placeholder `idx=104` bei `y=0.95"`, weiße Karten mit `#00338D`-Oberkante ab `y=1.90"`.
- `DAA Kapitel`: Links `THEMA 0X`, 38pt Kapiteltitel, Untertitel; rechts ein eigenes natives Schaubild/Diagramm (`x=6.40..12.70`).
- `DAA Statement`: Dunkelblauer Hintergrund (Ausblick-Folie am Ende des Tages), gelbes Eyebrow, 36pt weißer Titel, zwei nummerierte Spalten `01` / `02` für die nächste Flipped-Classroom-Einheit.
