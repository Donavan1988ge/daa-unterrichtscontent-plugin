# DAA Unterrichtscontent (Antigravity Plugin)

Dieses Antigravity-Plugin bündelt den Skill **`daa-unterrichtscontent`** inklusive der originalen DAA-Vorlagen (leerer PowerPoint-Folienmaster mit 7 Layouts, IBL-Engine, Logos) sowie der Build-, NotebookLM-Video- und Qualitätsprüfskripte.

## Schnellinstallation (empfohlen)

### Variante 1: Mit Terminal (macOS / Linux / Windows)
```bash
git clone https://github.com/Donavan1988ge/daa-unterrichtscontent-plugin.git
agy plugin install ./daa-unterrichtscontent-plugin
```

### Variante 2: Ohne Terminal / ohne Git (direkt per ZIP)
1. Oben auf **Code → Download ZIP** klicken und die Datei entpacken.
2. Den entpackten Ordner als `daa-unterrichtscontent` kopieren nach:
   - **macOS / Linux:** `~/.gemini/config/plugins/daa-unterrichtscontent/`
   - **Windows:** `%USERPROFILE%\.gemini\config\plugins\daa-unterrichtscontent\`
3. Antigravity neu starten (oder eine neue Konversation öffnen). Das Plugin erscheint unter **Customizations / Plugins** und ist direkt aktiv.

### Variante 3: Für ein gemeinsames Team-Verzeichnis / Git-Repo
Den Inhalt als `.agents/plugins/daa-unterrichtscontent/` im gemeinsamen Projektordner (z. B. OneDrive, SharePoint oder Git) ablegen. Jeder, der diesen Ordner als Workspace öffnet, erhält den Skill automatisch.

---

## Was dieses Plugin erstellt
- **Interaktive Offline-IBL-Module (`_IBL.html`):** 7 Etappen, 12 Übungstypen, Mini-Checks, 30er-Testpool, 20-Punkte-IHK-Aufgabe, JSON-/PDF-Export und eingebettetes deutsches **NotebookLM-Lernvideo** (ohne SCORM als Standard).
- **PowerPoint-Präsentationen (`.pptx`):** Im originalen DAA-Folienmaster (`resources/daa_master_template.pptx`), jedes Thema nach dem Dreischritt *Worum geht es?* → *Wie geht es?* → *Teams-Übung ohne Gruppenräume*, inkl. Verlaufsplan und Musterlösungen in den Sprechernotizen.
- **Teilnehmer-Scripts (`.docx` & `.pdf`):** Schwarz-weiß-druckfreundlich mit 300-DPI-Grafiken, ausgearbeiteten Beispielen und vollständigen Übungslösungen.
- **Dozenten-Lösungsseiten (`_Lehrkraft.html`):** Programmatisch aus `daten.js` generiert, inkl. Fehlvorstellungen, Vereinfachungen und NotebookLM-Videoquelle.

## Inhalt des Repositories
- `plugin.json` – Plugin-Manifest
- `assets/logo.svg` – Plugin-Logo
- `skills/daa-unterrichtscontent/SKILL.md` – Vollständiger Erstellungs-Workflow
- `skills/daa-unterrichtscontent/references/` – Design-, Didaktik-, IBL- und NotebookLM-Leitfäden
- `skills/daa-unterrichtscontent/resources/` – DAA-Folienmaster, IBL-Engine (`daa-modul.css`, `modul.js`, `scorm2004.js`), Logos
- `skills/daa-unterrichtscontent/scripts/` – `build_ibl_standalone.py`, `embed_video.py`, `verify_daa_package.py`
