#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Qualitätsprüfung für ein erstelltes DAA-Unterrichtspaket (einzelner Tag oder Kursordner).
Prüft:
  - PPTX: Bounds (x2 <= 13.0, y2 <= 6.75 auf Inhaltsfolien), Sprechernotizen auf jeder Folie, 0 Gedankenstriche
  - IBL-HTML: eingebettetes MP4 + Poster (bei --expect-video), kein Code-Feld, 0 Gedankenstriche
  - DOCX / TXT / HTML: 0 Gedankenstriche ('—' oder ' – ')
  - ZIP: Integrität (testzip() == None), kein .DS_Store
  - Optional: kein SCORM-Ordner vorhanden (Standard)

Beispiel:
  python3 verify_daa_package.py /pfad/zum/TagX_Materialien --expect-video
"""
import argparse, pathlib, re, sys, zipfile
from docx import Document
from pptx import Presentation


def check_dashes(text: str, label: str, errors: list):
    if '—' in text or ' – ' in text:
        errors.append(f'Gedankenstrich gefunden in {label}')


def check_pptx(path: pathlib.Path, errors: list):
    prs = Presentation(str(path))
    n = len(prs.slides)
    for i, s in enumerate(prs.slides, 1):
        if not s.has_notes_slide or not s.notes_slide.notes_text_frame.text.strip():
            errors.append(f'{path.name} Folie {i}: Sprechernotizen fehlen')
        else:
            check_dashes(s.notes_slide.notes_text_frame.text, f'{path.name} Folie {i} Notizen', errors)
        lay = s.slide_layout.name
        for sh in s.shapes:
            if 'Slide Number' in sh.name:
                continue
            x2 = (sh.left + sh.width) / 914400
            y2 = (sh.top + sh.height) / 914400
            if lay not in ('DAA Titel', 'DAA Statement'):
                if x2 > 13.0:
                    errors.append(f'{path.name} Folie {i} ({sh.name}): x2={x2:.2f} > 13.0')
                if y2 > 6.75:
                    errors.append(f'{path.name} Folie {i} ({sh.name}): y2={y2:.2f} > 6.75')
            if sh.has_text_frame:
                check_dashes(sh.text_frame.text, f'{path.name} Folie {i}', errors)
    print(f'  PPTX {path.name}: {n} Folien geprüft')


def check_docx(path: pathlib.Path, errors: list):
    doc = Document(str(path))
    full = '\n'.join(p.text for p in doc.paragraphs)
    for t in doc.tables:
        for row in t.rows:
            for c in row.cells:
                full += '\n' + c.text
    check_dashes(full, path.name, errors)
    print(f'  DOCX {path.name}: {len(doc.paragraphs)} Absätze, {len(doc.tables)} Tabellen geprüft')


def check_ibl(path: pathlib.Path, expect_video: bool, errors: list):
    txt = path.read_text(encoding='utf-8')
    # Strip base64 payload before text checks for speed
    stripped = re.sub(r'data:[^"\']+?;base64,[A-Za-z0-9+/=]+', 'data:EMBEDDED', txt)
    check_dashes(stripped, path.name, errors)
    if expect_video:
        if 'src="data:video/mp4;base64,' not in txt:
            errors.append(f'{path.name}: Eingebettetes MP4-Video fehlt')
        if 'poster="data:image/jpeg;base64,' not in txt:
            errors.append(f'{path.name}: Eingebettetes Poster-JPG fehlt')
    if 'id="freigabe-code"' in stripped:
        errors.append(f'{path.name}: Unerwünschtes Code-Feld gefunden')
    print(f'  IBL  {path.name}: {path.stat().st_size/1e6:.2f} MB geprüft (video_erwartet={expect_video})')


def check_zip(path: pathlib.Path, errors: list):
    with zipfile.ZipFile(path) as zf:
        bad = zf.testzip()
        if bad:
            errors.append(f'{path.name}: defektes Archiv-Mitglied {bad}')
        ds = [n for n in zf.namelist() if n.endswith('.DS_Store')]
        if ds:
            errors.append(f'{path.name}: enthält .DS_Store ({len(ds)})')
        print(f'  ZIP  {path.name}: {len(zf.namelist())} Einträge, {path.stat().st_size/1e6:.2f} MB OK')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('target', help='Ordner eines Tagespakets oder Kursordner')
    ap.add_argument('--expect-video', action='store_true', help='Prüft, ob IBL-HTML ein Base64-MP4 enthält')
    ap.add_argument('--allow-scorm', action='store_true', help='SCORM-Ordner zulassen')
    args = ap.parse_args()

    root = pathlib.Path(args.target)
    errors = []

    if not args.allow_scorm:
        for s in root.rglob('*SCORM*'):
            errors.append(f'Unerwartetes SCORM-Artefakt gefunden: {s}')

    for p in sorted(root.rglob('*.pptx')):
        check_pptx(p, errors)
    for p in sorted(root.rglob('*.docx')):
        check_docx(p, errors)
    for p in sorted(root.rglob('*_IBL.html')):
        check_ibl(p, args.expect_video, errors)
    for p in sorted(root.rglob('*_Lehrkraft.html')):
        check_dashes(p.read_text(encoding='utf-8'), p.name, errors)
        print(f'  LK   {p.name}: geprüft')
    for p in sorted(root.rglob('LIESMICH.txt')):
        check_dashes(p.read_text(encoding='utf-8'), str(p.relative_to(root)), errors)
    for p in sorted(root.rglob('*.zip')):
        check_zip(p, errors)

    if errors:
        print('\nFEHLER GEFUNDEN:')
        for e in errors:
            print('  -', e)
        sys.exit(1)
    print('\nALLE PRÜFUNGEN BESTANDEN (0 Fehler).')


if __name__ == '__main__':
    main()
