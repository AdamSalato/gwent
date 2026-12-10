#!/usr/bin/env python3
"""
Lädt die Kartenbilder passend zu karten_beta.json herunter.

Die Beta-Art-IDs (z. B. 1621010) gibt es online nicht. Die Karten-IDs sind aber
seit der Beta gleich geblieben. Darum:
  1. Einmal die aktuelle Kartenliste von api.gwent.one holen (Karten-ID -> Art-ID).
  2. Bild über die Art-ID laden (reine Illustration, ohne Rahmen).
  3. Wenn die Karte heute nicht mehr existiert: gerenderte Karte von gwent.one
     über die Karten-ID versuchen (mit Rahmen).
Hinweis: Bei Karten, deren Bild nach der Beta getauscht wurde, kommt das neue Bild.

Aufruf:
    python gwent_beta_bilder.py gwent_beta_daten/karten_beta.json [--size high] [--alle]
    (ohne --alle nur die 479 sammelbaren Karten, mit --alle auch Tokens)
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API_URL = "https://api.gwent.one/"
ART_URL = "https://gwent.one/image/gwent/assets/card/art/{size}/{art}.jpg"
KARTE_URL = "https://gwent.one/image/card/{size}/cid/png/{cid}.png"
HEADERS = {"User-Agent": "Mozilla/5.0 (gwent-beta-bilder; privates Projekt)"}


def http_get(url, data=None, timeout=60):
    req = urllib.request.Request(url, data=data, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def art_ids(cache):
    if cache.exists():
        daten = json.loads(cache.read_text(encoding="utf-8"))
    else:
        print("Lade aktuelle Kartenliste (für Karten-ID -> Art-ID) ...")
        body = urllib.parse.urlencode({"key": "data", "language": "en"}).encode()
        daten = json.loads(http_get(API_URL, data=body))
        cache.write_text(json.dumps(daten, ensure_ascii=False), encoding="utf-8")
    zuordnung = {}
    for k in daten.get("response", {}).values():
        ids = k.get("id") or {}
        if ids.get("card") and ids.get("art"):
            zuordnung[int(ids["card"])] = int(ids["art"])
    return zuordnung


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("karten_json")
    ap.add_argument("--size", default="high", choices=["low", "medium", "high", "max"])
    ap.add_argument("--alle", action="store_true", help="auch Tokens laden")
    ap.add_argument("--pause", type=float, default=0.2)
    args = ap.parse_args()

    pfad = Path(args.karten_json)
    ziel = pfad.parent / "bilder"
    ziel.mkdir(exist_ok=True)
    karten = json.loads(pfad.read_text(encoding="utf-8"))["karten"]
    if not args.alle:
        karten = [k for k in karten if k["sammelbar"]]
    art = art_ids(pfad.parent / "api_aktuell_cache.json")

    ok = da = fehler = 0
    fehlend = []
    for i, k in enumerate(karten, 1):
        datei = pfad.parent / k["bild"]
        if datei.exists() and datei.stat().st_size > 0:
            da += 1
            continue
        datei.parent.mkdir(parents=True, exist_ok=True)
        urls = []
        if k["card_id"] in art:
            urls.append(ART_URL.format(size=args.size, art=art[k["card_id"]]))
        urls.append(KARTE_URL.format(size="medium" if args.size != "low" else "low",
                                     cid=k["card_id"]))
        geladen = False
        for url in urls:
            try:
                inhalt = http_get(url)
                ziel_datei = datei if url.endswith(".jpg") else datei.with_suffix(".png")
                ziel_datei.write_bytes(inhalt)
                print(f"[{i}/{len(karten)}] {ziel_datei.relative_to(pfad.parent)}")
                geladen = True
                break
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError):
                continue
        if geladen:
            ok += 1
        else:
            fehler += 1
            fehlend.append({"card_id": k["card_id"], "name": k["name"]})
            print(f"[{i}/{len(karten)}] KEIN BILD: {k['card_id']} {k['name']}")
        time.sleep(args.pause)

    (ziel / "fehlende_bilder.json").write_text(
        json.dumps(fehlend, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nFertig: {ok} geladen, {da} schon vorhanden, {fehler} ohne Bild "
          f"(siehe bilder/fehlende_bilder.json).")
    print("Ordner:", ziel.resolve())


if __name__ == "__main__":
    sys.exit(main())
