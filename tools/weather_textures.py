"""Erzeugt die Wetter-/Gefahren-Overlays der Reihen (images/board/wx_*.webp).
Aufruf: python3 tools/weather_textures.py   (benötigt numpy + Pillow mit WebP)"""
import os, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "images", "board")
W, H = 1200, 240
R = np.random.default_rng(11)

def smooth(h, w, sh, sw, seed, wrap=True):
    """Weiches Rauschen; waagerecht exakt nahtlos (für repeat-x)."""
    r = np.random.default_rng(seed).random((sh, sw)).astype(np.float32)
    t = np.tile(r, (1, 3))
    im = Image.fromarray((t * 255).astype(np.uint8)).resize((w * 3, h), Image.BICUBIC)
    return np.asarray(im).astype(np.float32)[:, w:2 * w] / 255.0

def smooth2(h, w, sh, sw, seed):
    """Weiches Rauschen, in beide Richtungen nahtlos."""
    r = np.random.default_rng(seed).random((sh, sw)).astype(np.float32)
    t = np.tile(r, (3, 3))
    im = Image.fromarray((t * 255).astype(np.uint8)).resize((w * 3, h * 3), Image.BICUBIC)
    return np.asarray(im).astype(np.float32)[h:2 * h, w:2 * w] / 255.0

def fbm(h, w, seed, octs=((3, 8, .5), (6, 16, .25), (12, 32, .15), (24, 64, .1))):
    a = np.zeros((h, w), np.float32)
    for i, (sh, sw, amp) in enumerate(octs):
        a += smooth(h, w, sh, sw, seed + i) * amp
    return a / sum(o[2] for o in octs)

def rgba(rgb, alpha):
    a = np.dstack([np.broadcast_to(np.array(rgb, np.float32), alpha.shape + (3,)), np.clip(alpha, 0, 1) * 255])
    return Image.fromarray(a.astype(np.uint8), "RGBA")

def ygrad(power=1.0, lo=.35, hi=1.0):
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    return lo + (hi - lo) * y ** power

def save(im, name):
    im.save(os.path.join(OUT, "wx_" + name + ".webp"), "WEBP", quality=82, method=6)

def rain():
    # Regenschlieren (in beide Richtungen nahtlos, für die Fall-Animation)
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for _ in range(1100):
        x, y = R.uniform(0, W), R.uniform(0, H)
        L = R.uniform(18, 46); dx = L * .28
        a = int(R.uniform(70, 190)); wdt = 1 if R.random() < .7 else 2
        for ox in (-W, 0, W):
            for oy in (-H, 0, H):
                d.line([(x + ox, y + oy), (x + ox - dx, y + oy + L)], fill=(205, 222, 240, a), width=wdt)
    save(im.filter(ImageFilter.GaussianBlur(.5)), "rain")
    # nasser, dunkler Boden mit Pfützen und Spritzern unten
    a = ygrad(2.2, 0, .55) * (.75 + .5 * fbm(H, W, 5))
    im2 = rgba((40, 58, 80), a)
    d2 = ImageDraw.Draw(im2)
    for _ in range(70):
        x, y = R.uniform(0, W), R.uniform(H * .72, H - 4)
        rx = R.uniform(8, 22)
        for ox in (-W, 0, W):
            d2.ellipse([x + ox - rx, y - rx * .25, x + ox + rx, y + rx * .25], outline=(200, 220, 240, 120), width=1)
    save(im2, "rain_floor")

def frost():
    n = fbm(H, W, 21)
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    edge = .62 + (smooth(H, W, 1, 24, 22)[0:1, :] - .5) * .22 + (smooth(H, W, 1, 90, 23)[0:1, :] - .5) * .08
    thick = np.clip((y - edge) / .25, 0, 1)
    hf = smooth(H, W, 60, 300, 24)
    a = thick * (.3 + .45 * n + .25 * hf) + (1 - thick) * .16 * n
    im = rgba((226, 240, 252), a)
    d = ImageDraw.Draw(im)
    def branch(x, yy, ang, L, w, depth):
        if depth == 0 or L < 3: return
        x2, y2 = x + math.cos(ang) * L, yy + math.sin(ang) * L
        for ox in (-W, 0, W):
            d.line([(x + ox, yy), (x2 + ox, y2)], fill=(240, 250, 255, 170), width=max(1, int(w)))
        branch(x2, y2, ang + R.uniform(-.25, .25), L * .8, w * .8, depth - 1)
        if R.random() < .8: branch(x2, y2, ang + R.choice([-1, 1]) * R.uniform(.6, 1.0), L * .55, w * .7, depth - 2)
    for _ in range(60):
        x = R.uniform(0, W); yy = H - R.uniform(0, 30)
        branch(x, yy, -math.pi / 2 + R.uniform(-.7, .7), R.uniform(7, 14), 2, 5)
    for _ in range(40):
        x, yy = R.uniform(0, W), R.uniform(0, H * .55)
        branch(x, yy, R.uniform(0, 2 * math.pi), R.uniform(5, 10), 1, 3)
    im = im.filter(ImageFilter.GaussianBlur(.6))
    # Glitzern
    d = ImageDraw.Draw(im)
    for _ in range(260):
        x, yy = R.uniform(0, W), R.uniform(0, H)
        if R.random() < (yy / H) ** .7:
            d.point((x, yy), fill=(255, 255, 255, 230))
    save(im, "frost")

def fog(name, rgb, seed, strength=1.0):
    n = fbm(H, W, seed, ((2, 5, .5), (4, 10, .3), (8, 24, .2), (16, 48, .12)))
    a = np.clip((n - .28) * 1.7, 0, 1) * ygrad(1.4, .32, .95) * strength
    save(rgba(rgb, a), name)

def storm():
    # Wellen (blau-grün mit Gischt) für den unteren Teil
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    x = np.linspace(0, 2 * np.pi, W, endpoint=False, dtype=np.float32)[None, :]
    img = np.zeros((H, W, 4), np.float32)
    layers = [(.52, (30, 92, 104), 3, 4, .9), (.64, (24, 78, 96), 5, 6, .95), (.78, (18, 62, 82), 7, 9, 1.0)]
    for base, col, k1, k2, al in layers:
        crest = base + .05 * np.sin(x * k1 + base * 9) + .03 * np.sin(x * k2 + base * 4) + (smooth(1, W, 1, 30, int(base * 100))[0:1] - .5) * .05
        m = (y > crest).astype(np.float32)
        foam = np.exp(-((y - crest) / .018) ** 2) * (.6 + .4 * smooth(H, W, 3, 60, int(base * 77)))
        shade = .85 + .3 * (1 - (y - crest).clip(0, .4) / .4)
        rgb = np.array(col, np.float32)[None, None, :] * shade[..., None]
        rgb = rgb * (1 - foam[..., None]) + np.array([210, 236, 232], np.float32) * foam[..., None]
        a = np.clip(m * al + foam * .9, 0, 1)
        img[..., :3] = img[..., :3] * (1 - a[..., None]) + rgb * a[..., None]
        img[..., 3] = np.maximum(img[..., 3], a)
    img[..., 3] *= .85
    im = Image.fromarray(np.dstack([img[..., :3], img[..., 3] * 255]).clip(0, 255).astype(np.uint8), "RGBA")
    save(im, "storm")

def ground_cracks(base1, base2, crack, glow, seed, name, cells=170, dark=.25, edgek=.55, edgecol=(0, 0, 0), edgeglow=0):
    """Boden mit Rissen (Voronoi): Hitzewelle = trockene Erde, Ragh nar Roog = Lava."""
    rs = np.random.default_rng(seed)
    pts = np.stack([rs.uniform(0, W, cells), rs.uniform(0, H, cells)], 1)
    pts = np.concatenate([pts, pts + [W, 0], pts - [W, 0]])
    yy, xx = np.mgrid[:H, :W].astype(np.float32)
    # Risse leicht wellig
    xx = xx + (smooth(H, W, 10, 60, seed + 11) - .5) * 14
    yy = yy + (smooth(H, W, 10, 60, seed + 12) - .5) * 10
    d1 = np.full((H, W), 1e9, np.float32); d2 = np.full((H, W), 1e9, np.float32)
    i1 = np.zeros((H, W), np.int32); i2 = np.zeros((H, W), np.int32)
    for i, (px, py) in enumerate(pts):
        d = (xx - px) ** 2 + (yy - py) ** 2
        m = d < d1
        m2 = (~m) & (d < d2)
        d2 = np.where(m, d1, np.where(m2, d, d2)); i2 = np.where(m, i1, np.where(m2, i, i2))
        d1 = np.where(m, d, d1); i1 = np.where(m, i, i1)
    # echter Abstand zur Zellgrenze (Mittelsenkrechte)
    sep = np.sqrt(((pts[i1] - pts[i2]) ** 2).sum(-1)).astype(np.float32) + 1e-3
    edge = (d2 - d1) / (2 * sep)
    idx = i1 % cells
    n = fbm(H, W, seed + 3)
    tone = (rs.random(cells)[idx] - .5) * .18
    t = np.clip(.5 + (n - .5) * .9 + tone, 0, 1)[..., None]
    img = np.array(base1, np.float32) * (1 - t) + np.array(base2, np.float32) * t
    # Schollenränder leicht dunkler
    img *= (1 - .12 * np.exp(-edge / 5.0))[..., None]
    wid = .7 + 1.3 * fbm(H, W, seed + 5)
    c = np.exp(-(edge / wid) ** 2) * (.55 + .45 * smooth(H, W, 8, 40, seed + 6))
    img = img * (1 - c[..., None]) + np.array(crack, np.float32) * c[..., None]
    if glow:
        gl = np.exp(-(edge / 4.5) ** 2) * (.6 + .4 * fbm(H, W, seed + 9))
        img = img + np.array(glow, np.float32) * gl[..., None]
    # dunklere Flecken
    bl = smooth(H, W, 4, 14, seed + 13)
    img *= (1 - dark * np.clip((bl - .55) / .45, 0, 1) ** 1.2)[..., None]
    grain = (np.random.default_rng(seed + 7).random((H, W)).astype(np.float32) - .5) * 18
    img = img + grain[..., None]
    # bröckelige, weiche Ränder oben/unten (damit gestapelte Reihen ineinander übergehen)
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    jag = smooth(H, W, 1, 40, seed + 14)[0:1] * .06 + smooth(H, W, 1, 120, seed + 15)[0:1] * .025
    dist = np.minimum(y, 1 - y)
    e = np.clip((dist - jag * .6) / (.03 + jag), 0, 1)
    img = img * (edgek + (1 - edgek) * e[..., None]) + np.array(edgecol, np.float32) * ((1 - e) * (.35 + .65 * smooth(H, W, 3, 50, seed + 16)))[..., None] * edgeglow
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8))
    im.save(os.path.join(OUT, "wx_" + name + ".jpg"), quality=86)

def pit():
    # dunkle Grube mit angespitzten Pfählen am unteren Rand
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    a = np.clip((y - .45) / .55, 0, 1) ** 1.4 * .85 * (.8 + .3 * fbm(H, W, 41))
    im = rgba((18, 12, 8), a)
    d = ImageDraw.Draw(im)
    x = 0
    while x < W:
        w = R.uniform(10, 18); h = R.uniform(H * .25, H * .42); lean = R.uniform(-6, 6)
        base = H + 2
        for ox in (-W, 0, W):
            d.polygon([(x + ox, base), (x + ox + w, base), (x + ox + w / 2 + lean, base - h)], fill=(96, 66, 40, 235), outline=(40, 26, 14, 255))
            d.line([(x + ox + w * .35, base), (x + ox + w / 2 + lean, base - h + 4)], fill=(140, 104, 66, 200), width=1)
        x += w + R.uniform(4, 16)
    save(im, "pit")

def particles(name, cols, n, rmin, rmax, blur):
    """Kleine Partikel (Staub/Funken), in beide Richtungen nahtlos – für Flug-Animationen."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    rs = np.random.default_rng(hash(name) % 1000)
    for _ in range(n):
        x, y = rs.uniform(0, W), rs.uniform(0, H)
        r = rs.uniform(rmin, rmax); c = cols[rs.integers(0, len(cols))]
        a = int(rs.uniform(90, 230))
        for ox in (-W, 0, W):
            for oy in (-H, 0, H):
                d.ellipse([x + ox - r, y + oy - r * .8, x + ox + r, y + oy + r * .8], fill=c + (a,))
    save(im.filter(ImageFilter.GaussianBlur(blur)), name)

def main():
    os.makedirs(OUT, exist_ok=True)
    rain(); frost()
    fog("fog", (226, 230, 236), 31, 1.0)
    fog("frostmist", (214, 232, 252), 91, .55)
    fog("dream", (150, 210, 120), 51, .9)
    fog("bloodmoon", (170, 30, 30), 61, .75)
    storm(); pit()
    ground_cracks((156, 116, 68), (208, 170, 114), (88, 58, 30), None, 71, "heatwave", cells=90, dark=.3, edgek=.7, edgecol=(120, 86, 48), edgeglow=.25)
    ground_cracks((20, 16, 16), (66, 54, 50), (255, 132, 26), (130, 42, 0), 81, "ragh", cells=80, dark=.2, edgek=.6, edgecol=(255, 110, 20), edgeglow=.4)
    particles("snow", [(255, 255, 255), (235, 244, 255), (220, 236, 252)], 150, .9, 2.4, .7)
    particles("dust", [(222, 196, 150), (190, 160, 112), (240, 222, 180)], 260, .8, 2.2, .8)
    particles("sparks", [(255, 200, 90), (255, 150, 40), (255, 230, 150)], 90, .9, 2.0, .6)
    print("ok")

if __name__ == "__main__":
    main()
