#!/usr/bin/env python3
"""
Lädt die animierten Premium-Versionen der Gwent-Beta-Karten (Videos von gwent.one) herunter,
verkleinert sie mit ffmpeg und legt sie unter images/premium/<Karten-ID>.webm ab.
Zum Schluss wird images/premium/index.json geschrieben – daran erkennt das Spiel, welche
Karten eine Premium-Version haben (im Deckbuilder dann mit ✦ wählbar).

Aufruf im Projektordner:
    python3 tools/premium_videos.py                # alle Beta-Karten
    python3 tools/premium_videos.py 142103 200166  # nur bestimmte Karten-IDs
Optionen:
    --breite 270    Breite der Videos in Pixel (Standard 270; Original 568)
    --crf 45        VP9-Qualität, höher = kleiner (Standard 45; sinnvoll 34–48)
    --fps 24        Bildrate (Standard 24; Original ca. 30)
    --original      Videos unverändert speichern (ca. 5 MB pro Karte!)
    --neu           vorhandene Videos erneut laden/umwandeln
    --nur-index     nichts laden, nur index.json aus den vorhandenen Dateien erzeugen
    --umwandeln     bereits geladene Original-Videos (> 1,5 MB) nachträglich verkleinern
    --alle          mit --umwandeln: alle vorhandenen Videos neu verkleinern (ohne neuen Download)

ffmpeg wird benötigt (Pop!_OS/Ubuntu: sudo apt install ffmpeg). Ohne ffmpeg werden die
Originale gespeichert – dann aber nicht ins Repository hochladen (GitHub-Pages-Limit 1 GB).
"""
import json, os, re, shutil, subprocess, sys, tempfile, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "images", "premium")
BETA = os.path.join(ROOT, "images", "beta")
URL = "https://gwent.one/video/card/premium/{}.webm"
UA = "Mozilla/5.0 (X11; Linux x86_64) GwentFanmadeProject/1.0"


def card_ids():
    """Alle Beta-Karten-IDs mit Bild, dazu die ID der Bildquelle (für passende Animation)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    try:
        from beta_bilder import MAP
    except Exception:
        MAP = {}
    ids = set(MAP)
    if os.path.isdir(BETA):
        ids |= {f[:-4] for f in os.listdir(BETA) if re.fullmatch(r"\d+\.jpg", f)}
    out = []
    for i in sorted(ids):
        src = MAP.get(i)
        m = re.search(r"/(\d+)_", src or "")
        alts = [m.group(1)] if m and m.group(1) != i else []
        out.append((i, alts + [i]))
    return out


def download(vid, dest):
    req = urllib.request.Request(URL.format(vid), headers={"User-Agent": UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                if "video" not in (r.headers.get("Content-Type") or ""):
                    return False
                with open(dest, "wb") as f:
                    shutil.copyfileobj(r, f)
                return os.path.getsize(dest) > 10000
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return False
            time.sleep(2 + attempt * 3)
        except Exception:
            time.sleep(2 + attempt * 3)
    return False


def convert(src, dest, width, crf, fps=24):
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", src, "-an", "-vf", f"fps={fps},scale={width}:-2",
           "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(crf), "-row-mt", "1",
           "-deadline", "good", "-cpu-used", "4", dest]
    return subprocess.run(cmd).returncode == 0 and os.path.exists(dest)


def write_index():
    ids = sorted(f[:-5] for f in os.listdir(OUT) if re.fullmatch(r"\d+\.webm", f))
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(ids, f)
    total = sum(os.path.getsize(os.path.join(OUT, i + ".webm")) for i in ids)
    print(f"index.json: {len(ids)} Premium-Karten, zusammen {total / 1e6:.1f} MB")


def main():
    args = sys.argv[1:]
    def opt(name, default):
        if name in args:
            i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
        return default
    width = int(opt("--breite", 270)); crf = int(opt("--crf", 45)); fps = int(opt("--fps", 24))
    flags = {a for a in args if a.startswith("--")}
    wanted = [a for a in args if not a.startswith("--")]
    os.makedirs(OUT, exist_ok=True)
    if "--nur-index" in flags:
        return write_index()
    ff = shutil.which("ffmpeg")
    if "--umwandeln" in flags:
        if not ff:
            sys.exit("ffmpeg fehlt: sudo apt install ffmpeg")
        limit = 0 if "--alle" in flags else 1_500_000
        big = sorted(f for f in os.listdir(OUT) if f.endswith(".webm") and os.path.getsize(os.path.join(OUT, f)) > limit)
        print(f"{len(big)} Videos verkleinern …")
        tmp = tempfile.mkdtemp(prefix="gwent_premium_")
        try:
            for n, f in enumerate(big, 1):
                src = os.path.join(OUT, f); dst = os.path.join(tmp, f)
                if convert(src, dst, width, crf, fps):
                    before = os.path.getsize(src); shutil.move(dst, src)
                    print(f"[{n}/{len(big)}] {f}: {before / 1e3:.0f} kB → {os.path.getsize(src) / 1e3:.0f} kB")
                else:
                    print(f"[{n}/{len(big)}] {f}: ffmpeg-Fehler")
        except KeyboardInterrupt:
            print("\nAbgebrochen – erneuter Aufruf macht weiter.")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            write_index()
        return
    keep = "--original" in flags or not ff
    if not ff and "--original" not in flags:
        print("Hinweis: ffmpeg nicht gefunden – Videos werden in Originalgröße (~5 MB) gespeichert.")
    todo = [(i, alts) for i, alts in card_ids() if not wanted or i in wanted]
    print(f"{len(todo)} Karten prüfen … (Abbruch mit Strg+C, ein späterer Aufruf macht weiter)")
    ok = miss = skip = 0
    tmp = tempfile.mkdtemp(prefix="gwent_premium_")
    try:
        for n, (cid, alts) in enumerate(todo, 1):
            dest = os.path.join(OUT, cid + ".webm")
            if os.path.exists(dest) and "--neu" not in flags:
                skip += 1; continue
            raw = os.path.join(tmp, cid + ".webm")
            got = next((v for v in alts if download(v, raw)), None)
            time.sleep(0.4)  # gwent.one schonen
            if not got:
                miss += 1; print(f"[{n}/{len(todo)}] {cid}: keine Premium-Version"); continue
            if keep:
                shutil.move(raw, dest)
            elif not convert(raw, dest, width, crf, fps):
                print(f"[{n}/{len(todo)}] {cid}: ffmpeg-Fehler"); continue
            ok += 1
            print(f"[{n}/{len(todo)}] {cid}: {os.path.getsize(dest) / 1e3:.0f} kB" + (f" (Quelle {got})" if got != cid else ""))
    except KeyboardInterrupt:
        print("\nAbgebrochen.")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        print(f"Neu: {ok}, schon vorhanden: {skip}, ohne Premium: {miss}")
        write_index()


if __name__ == "__main__":
    main()
