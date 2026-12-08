#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Komprimiert ein heruntergeladenes NotebookLM-MP4 ins kompakte DAA-Format (1280x720 H.264/AAC),
erzeugt Poster-JPG (und optional WebVTT-Untertitel falls lokales Whisper-Modell im Cache liegt),
bettet das Video als Base64 in eine Standalone-IBL-HTML ein, aktualisiert die Lehrkraft-HTML
sowie LIESMICH.txt und schnürt optional das Tages-ZIP.

Beispiel:
  python3 embed_video.py \
    --raw-mp4 /pfad/zum/video.mp4 \
    --ibl-html /pfad/zum/TagX/1_IBL/Modul_IBL.html \
    --lk-html /pfad/zum/TagX/4_Nur_fuer_Dozenten/Modul_Lehrkraft.html \
    --title "Thementitel" \
    --caption "Kurze Leitfrage zum Video?" \
    --etappe-label "Etappe 2 „Thema“" \
    --notebook-title "Notebook-Name" \
    --video-id vid-tag3 \
    --zip-day-dir /pfad/zum/TagX_Materialien
"""
import argparse, base64, json, pathlib, re, shutil, subprocess, sys, tempfile, zipfile


def ffprobe_info(mp4: pathlib.Path):
    out = subprocess.check_output([
        'ffprobe', '-v', 'error',
        '-show_entries', 'format=duration,size',
        '-show_entries', 'stream=width,height',
        '-of', 'json', str(mp4)
    ], text=True)
    data = json.loads(out)
    dur = float(data['format']['duration'])
    size = int(data['format']['size'])
    w, h = 1280, 720
    for s in data.get('streams', []):
        if 'width' in s and 'height' in s:
            w, h = int(s['width']), int(s['height'])
            break
    return dur, size, w, h


def fmt_dur(sec: float):
    m = int(sec) // 60
    s = int(round(sec)) % 60
    if s == 60:
        m += 1
        s = 0
    return f'{m}:{s:02d}'


def compress_video(raw_mp4: pathlib.Path, out_mp4: pathlib.Path, out_poster: pathlib.Path, poster_sec: str = '00:00:06'):
    subprocess.run([
        'ffmpeg', '-y', '-i', str(raw_mp4),
        '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=24',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '29', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '80k', '-ac', '1',
        '-movflags', '+faststart',
        str(out_mp4)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    subprocess.run([
        'ffmpeg', '-y', '-ss', poster_sec, '-i', str(out_mp4),
        '-vframes', '1', '-q:v', '3', str(out_poster)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def try_whisper_vtt(mp4: pathlib.Path, out_vtt: pathlib.Path, whisper_dir: pathlib.Path):
    if not shutil.which('whisper') or not whisper_dir.exists():
        return False
    chosen = None
    for m in ['small', 'base', 'tiny', 'medium']:
        if (whisper_dir / f'{m}.pt').exists():
            chosen = m
            break
    if not chosen:
        return False
    try:
        subprocess.run([
            'whisper', str(mp4), '--language', 'de', '--output_format', 'vtt',
            '--output_dir', str(out_vtt.parent), '--fp16', 'False',
            '--model', chosen, '--model_dir', str(whisper_dir)
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        gen = out_vtt.parent / (mp4.stem + '.vtt')
        if gen.exists():
            out_vtt.write_text(gen.read_text(encoding='utf-8'), encoding='utf-8')
            if gen != out_vtt:
                gen.unlink(missing_ok=True)
            return True
    except Exception as e:
        print(f'Hinweis: Whisper übersprungen ({e})', file=sys.stderr)
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--raw-mp4', required=True)
    ap.add_argument('--ibl-html', required=True)
    ap.add_argument('--lk-html', default=None)
    ap.add_argument('--title', required=True)
    ap.add_argument('--caption', required=True)
    ap.add_argument('--etappe-label', default='Etappe 2')
    ap.add_argument('--notebook-title', default='NotebookLM')
    ap.add_argument('--video-id', default='vid-e02')
    ap.add_argument('--poster-out', default=None, help='Optionaler Pfad zum Speichern des Poster-JPG zur Sichtkontrolle')
    ap.add_argument('--zip-day-dir', default=None, help='Wenn gesetzt, wird <dir>.zip ohne .DS_Store neu erstellt')
    ap.add_argument('--whisper-dir', default=str(pathlib.Path.home() / '.cache/whisper'))
    args = ap.parse_args()

    raw_mp4 = pathlib.Path(args.raw_mp4)
    ibl_path = pathlib.Path(args.ibl_html)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = pathlib.Path(tmp)
        out_mp4 = tmp_dir / 'video.mp4'
        out_poster = tmp_dir / 'poster.jpg'
        out_vtt = tmp_dir / 'sub_de.vtt'

        raw_mb = raw_mp4.stat().st_size / (1024 * 1024)
        compress_video(raw_mp4, out_mp4, out_poster)
        dur, size, w, h = ffprobe_info(out_mp4)
        comp_mb = size / (1024 * 1024)
        has_vtt = try_whisper_vtt(out_mp4, out_vtt, pathlib.Path(args.whisper_dir))

        if args.poster_out:
            shutil.copy2(out_poster, args.poster_out)

        poster_uri = 'data:image/jpeg;base64,' + base64.b64encode(out_poster.read_bytes()).decode('ascii')
        mp4_uri = 'data:video/mp4;base64,' + base64.b64encode(out_mp4.read_bytes()).decode('ascii')
        track_tag = ''
        sub_hint = ''
        if has_vtt:
            vtt_uri = 'data:text/vtt;base64,' + base64.b64encode(out_vtt.read_bytes()).decode('ascii')
            track_tag = f'\n        <track kind="captions" src="{vtt_uri}" srclang="de" label="Deutsch">'
            sub_hint = ' Untertitel schalten Sie im Player ein.'

    video_block = f'''<!-- LERNVIDEO START -->
  <figure class="box task video" data-video="{args.video_id}">
    <div class="task-head"><span class="chip">Lernvideo</span><h3>{args.title}</h3><span class="status" data-video-status>freiwillig</span></div>
    <div class="video-rahmen">
      <video controls preload="metadata" playsinline poster="{poster_uri}" aria-describedby="{args.video_id}-text">
        <source src="{mp4_uri}" type="video/mp4">{track_tag}
      </video>
      <p class="video-fehlt" hidden>Das Video konnte in diesem Browser nicht abgespielt werden. Bitte öffnen Sie die Datei in einem aktuellen Browser (Edge, Chrome oder Firefox).</p>
    </div>
    <figcaption id="{args.video_id}-text">
      <p>{args.caption} Halten Sie das Video an, wann immer Sie möchten.{sub_hint} Alles Wichtige steht auch hier im Text.</p>
      <p class="video-ki">Mit KI erstellt (NotebookLM) auf Grundlage dieses Moduls.</p>
    </figcaption>
  </figure>
<!-- LERNVIDEO ENDE -->'''

    ibl_html = ibl_path.read_text(encoding='utf-8')
    if '<!-- LERNVIDEO START -->' not in ibl_html:
        raise RuntimeError(f'Marker <!-- LERNVIDEO START --> fehlt in {ibl_path}')
    ibl_html = re.sub(r'<!-- LERNVIDEO START -->.*?<!-- LERNVIDEO ENDE -->', lambda _: video_block, ibl_html, flags=re.S)
    ibl_path.write_text(ibl_html, encoding='utf-8')

    if args.lk_html:
        lk_path = pathlib.Path(args.lk_html)
        lk_html = lk_path.read_text(encoding='utf-8')
        if '<!-- LERNVIDEO-LK START -->' in lk_html:
            vtt_row = '<tr><th scope="row">Untertitel</th><td>Deutsche Untertitel (WebVTT) im HTML eingebettet.</td></tr>' if has_vtt else ''
            lk_block = f'''<!-- LERNVIDEO-LK START -->
<section id="videos" aria-labelledby="h-vid">
  <h2 id="h-vid">Lernvideo</h2>
  <p>Das Modul enthält ein freiwilliges Erklärvideo über das gesamte Thema. Alles, was im Video vorkommt, steht auch im Modul. Ab 90&nbsp;% Laufzeit erscheint „angesehen“, das zählt nicht für den Abschluss der Etappe.</p>
  <div class="tw"><table>
    <tbody>
      <tr><th scope="row">Titel</th><td>{args.title}</td></tr>
      <tr><th scope="row">Einbettung</th><td>{args.etappe_label}</td></tr>
      <tr><th scope="row">Dauer, Format</th><td>{fmt_dur(dur)} Min., {w} × {h}, MP4 (H.264, AAC), im HTML eingebettet: {comp_mb:.1f} MB (Original aus NotebookLM {raw_mb:.1f} MB, verkleinert)</td></tr>
      <tr><th scope="row">Erstellt mit</th><td>NotebookLM (Gemini Notebook), Video-Übersicht „Erklärvideo“, deutsche Erzählstimme; Notebook „{args.notebook_title}“.</td></tr>
      {vtt_row}
      <tr><th scope="row">Kennzeichnung</th><td>Unter dem Video steht „Mit KI erstellt (NotebookLM) auf Grundlage dieses Moduls“.</td></tr>
    </tbody>
  </table></div>
</section>
<!-- LERNVIDEO-LK ENDE -->'''
            lk_html = re.sub(r'<!-- LERNVIDEO-LK START -->.*?<!-- LERNVIDEO-LK ENDE -->', lambda _: lk_block, lk_html, flags=re.S)
            lk_path.write_text(lk_html, encoding='utf-8')

    if args.zip_day_dir:
        day_dir = pathlib.Path(args.zip_day_dir)
        out_zip = day_dir.parent / f'{day_dir.name}.zip'
        with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
            for p in sorted(day_dir.rglob('*')):
                if p.is_file() and p.name != '.DS_Store':
                    zf.write(p, f'{day_dir.name}/' + p.relative_to(day_dir).as_posix())
        print(f'ZIP aktualisiert: {out_zip} ({out_zip.stat().st_size/1e6:.2f} MB)')

    print(f'OK: Video eingebettet ({fmt_dur(dur)}, {raw_mb:.1f} MB -> {comp_mb:.2f} MB, vtt={has_vtt}) -> {ibl_path} ({ibl_path.stat().st_size/1e6:.2f} MB)')


if __name__ == '__main__':
    main()
