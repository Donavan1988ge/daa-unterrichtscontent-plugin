# NotebookLM-Erklärvideo-Workflow (Browser + Einbettung)

Wenn das IBL-HTML ein eingebettetes Lernvideo enthalten soll, werden echte deutsche Erklärvideos in **Google NotebookLM** (`https://notebook.google.com`) erzeugt und offline als Base64-MP4 in die HTML-Datei eingebettet.

## Schritt 1: Video-Textquellen schreiben (1 Markdown-Datei je IBL-Tag)
Für jedes gewünschte Lernvideo eine klare, sprechfreundliche deutsche Markdown-Quelle (ca. 6–9 KB, ergibt ca. 7–9 Min. Video) erstellen:
- Struktur: 1. Einstieg am Praxisszenario -> 2. Alltagsbild -> 3. Fachkonzepte & Rechen-/Praxisbeispiele -> 4. Typische Fehler -> 5. Merksatz & Auftrag im Modul.
- Kopie als `<Thema>_Video_Quelle.md` in `4_Nur_fuer_Dozenten/` ablegen.
- Die Quelldateien zusätzlich in `<Artifact Directory Path>/browser_sandbox/references/<Dateiname>.md` kopieren (einzelnes Dateisegment, damit der Browser-Subagent sie per `read_file` lesen kann).

## Schritt 2: Notebooks in NotebookLM anlegen und Videos anstoßen
Den `browser`-Subagenten (`Model: "flash"`) auf `https://notebooklm.google.com` schicken:
1. **Login prüfen:** Falls der Nutzer nicht angemeldet ist, pausiert der Browser-Subagent (`BLOCKED / AUTH_REQUIRED`). Den Nutzer kurz bitten, sich im Browser-Fenster bei Google / NotebookLM anzumelden, danach per `send_message` an dieselbe `conversationId` fortfahren.
2. **Wichtig – Quelle über „Kopierter Text“ einfügen:**
   Datei-Uploads (`setInputFiles`) werden auf Google-Domains von der Browser-Sandbox blockiert. Deshalb **immer** den regulären NotebookLM-Dialog **„Kopierter Text“ (Copied text)** nutzen! Der Browser-Subagent liest die jeweilige Datei aus `browser_sandbox/references/` via `read_file` und fügt den Text als Quelle ein.
3. **Video-Übersicht (Erklärvideo) starten:**
   Im Studio-Bereich rechts auf **Video-Übersicht** (Anpassen/Stift-Icon) klicken:
   - **Sprache:** Deutsch
   - **Format:** Erklärvideo (Explainer)
   - **Fokusanweisung:** `Erklärvideo auf Deutsch für IT-Umschüler, sachlicher Ton, Anrede Sie, alle Folienbeschriftungen konsequent auf Deutsch, keine englischen Etiketten.`
   - **Generieren** starten und die Notebook-URL notieren.
4. **Bei mehreren Videos:** Direkt alle Notebooks nacheinander anlegen und alle Video-Generierungen anstoßen, dann den Browser-Turn beenden!

## Schritt 3: Renderzeit parallel nutzen
NotebookLM benötigt ca. 6 bis 12 Minuten pro Video. Während die Videos in Google Cloud rendern, werden parallel alle Präsentationen, Scripts, IBL-HTMLs (mit `<!-- LERNVIDEO START -->` / `<!-- LERNVIDEO ENDE -->`) und Dozenten-HTMLs (mit `<!-- LERNVIDEO-LK START -->` / `<!-- LERNVIDEO-LK ENDE -->`) erstellt.

## Schritt 4: MP4 herunterladen, komprimieren und einbetten
1. Per `send_message` an denselben Browser-Subagenten alle gespeicherten Notebook-URLs prüfen und über das Drei-Punkte-Menü der Video-Karte („Herunterladen“) jedes fertige `.mp4` in `browser_sandbox/downloads/` herunterladen.
2. Für jeden Tag das fertige Hilfsskript `scripts/embed_video.py` ausführen:
   - Verkleinert das NotebookLM-MP4 (~35–45 MB) per `ffmpeg` auf kompakte **~7,5–9,5 MB** (`1280×720`, 24 fps, H.264 CRF 29, AAC 80k Mono, `+faststart`).
   - Extrahiert ein scharfes Poster-Standbild (`poster.jpg` bei Sekunde 6) — visuell mit `read_file` prüfen!
   - Optional: Falls ein lokales Whisper-Modell in `~/.cache/whisper/` vorhanden ist, werden automatisch deutsche WebVTT-Untertitel erzeugt und eingebettet.
   - Bettet MP4 + Poster (+ ggf. VTT) als `data:`-URIs direkt zwischen `<!-- LERNVIDEO START -->` und `<!-- LERNVIDEO ENDE -->` in die Standalone-IBL-HTML ein, aktualisiert die Lehrkraft-HTML sowie `LIESMICH.txt` und schnürt das fertige Tages-ZIP.
