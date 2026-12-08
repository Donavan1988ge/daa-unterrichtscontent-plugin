#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Bündelt index.html + daten.js + die gemeinsamen DAA-Ressourcen (CSS, JS, SVG-Logo)
aus ../resources/ zu einer einzigen offline lauffähigen Standalone-IBL-HTML-Datei.

Beispiel:
  python3 build_ibl_standalone.py \
    --index ./index.html \
    --daten ./daten.js \
    --storage-key daa-it7-02-tag1-ibl \
    --out ./IT_VII_02_Thema_IBL.html
"""
import argparse, base64, pathlib, subprocess, sys

RES_DIR = pathlib.Path(__file__).resolve().parent.parent / 'resources'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--index', required=True, help='Pfad zur Etappen-index.html')
    ap.add_argument('--daten', required=True, help='Pfad zur daten.js')
    ap.add_argument('--storage-key', required=True, help='Eindeutiger localStorage-Schlüssel für dieses Modul')
    ap.add_argument('--extra-css', default=None, help='Optionaler Pfad zu ergänzendem CSS')
    ap.add_argument('--out', required=True, help='Zielpfad für die fertige Standalone-HTML')
    args = ap.parse_args()

    daten_path = pathlib.Path(args.daten)
    # 1. JS-Syntax prüfen
    subprocess.run(['node', '--check', str(daten_path)], check=True)

    html = pathlib.Path(args.index).read_text(encoding='utf-8')
    css = (RES_DIR / 'daa-modul.css').read_text(encoding='utf-8')
    if args.extra_css:
        css += '\n' + pathlib.Path(args.extra_css).read_text(encoding='utf-8')

    scorm_js = (RES_DIR / 'scorm2004.js').read_text(encoding='utf-8').replace('__DAA_MODUL_STORAGE_KEY__', args.storage_key)
    daten_js = daten_path.read_text(encoding='utf-8')
    modul_js = (RES_DIR / 'modul.js').read_text(encoding='utf-8')
    logo_uri = 'data:image/svg+xml;base64,' + base64.b64encode((RES_DIR / 'daa-logo.svg').read_bytes()).decode('ascii')

    out_html = html.replace('<link rel="stylesheet" href="css/daa-modul.css">', f'<style>\n{css}\n</style>')
    out_html = out_html.replace('src="img/daa-logo.svg"', f'src="{logo_uri}"')
    out_html = out_html.replace(
        '<script src="js/scorm2004.js"></script>\n<script src="js/daten.js"></script>\n<script src="js/modul.js"></script>',
        f'<script>\n{scorm_js}\n</script>\n<script>\n{daten_js}\n</script>\n<script>\n{modul_js}\n</script>'
    )

    out_path = pathlib.Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(out_html, encoding='utf-8')
    print(f'OK: Standalone IBL-HTML erstellt: {out_path} ({out_path.stat().st_size:,} Bytes)')


if __name__ == '__main__':
    main()
