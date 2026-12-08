"""Erzeugt die Holz- und Stofftexturen der Fraktions-Spielbretter (images/board/).
Aufruf: python3 tools/board_textures.py   (benötigt numpy + Pillow)"""
import os, numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "images", "board")
W, H = 1600, 240
rng = np.random.default_rng(7)

def smooth(h, w, sh, sw, seed):
    r = np.random.default_rng(seed).random((sh, sw)).astype(np.float32)
    im = Image.fromarray((r * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im).astype(np.float32) / 255.0

def streaks(h, w, sh, sw, seed):
    return smooth(h, w, sh, sw, seed)

def wood(c1, c2, seed, grain=1.0, fine=1.0, vertical=False, planks=2, seams=True, streak=0.5, knots=2, blotch=0.0):
    h, w = (W, H) if vertical else (H, W + 160)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    warp = smooth(h, w, 5, 6, seed) * 1.2 + smooth(h, w, 12, 30, seed + 1) * .35
    f = (y * 30 + warp * 2.2) * np.pi
    g = (np.sin(f) * .5 + .5) ** 4
    s = streaks(h, w, max(4, h // 3), 30, seed + 2)
    s2 = streaks(h, w, max(4, h // 2), 120, seed + 3)
    s3 = streaks(h, w, max(4, h), 60, seed + 6)
    t = .55 + (g - .3) * .22 * grain + (s - .5) * .4 * streak + (s2 - .5) * .3 * fine + (s3 - .5) * .25 * fine
    if blotch:
        t += (smooth(h, w, 4, 10, seed + 4) - .5) * blotch
    t = np.clip(t, 0, 1)[..., None]
    a, b = np.array(c1, np.float32), np.array(c2, np.float32)
    img = a * (1 - t) + b * t
    # Plankenfugen (waagerecht im Bild)
    if seams and planks > 1:
        for i in range(1, planks):
            yy = int(h * i / planks)
            img[yy - 1:yy + 1] *= .45
            img[yy + 1:yy + 3] *= 1.12
    # Stoßfugen
    jr = np.random.default_rng(seed + 5)
    for p in range(planks):
        y0, y1 = int(h * p / planks), int(h * (p + 1) / planks)
        for _ in range(2 if w > 400 else 0):
            xx = int(jr.integers(150, w - 150))
            img[y0:y1, xx - 1:xx + 1] *= .5
            img[y0:y1, xx + 1:xx + 2] *= 1.1
    # Äste
    for _ in range(knots):
        cx, cy = jr.integers(80, w - 80), jr.integers(20, h - 20)
        yy, xx = np.ogrid[:h, :w]
        d = ((xx - cx) / 26.0) ** 2 + ((yy - cy) / 9.0) ** 2
        img *= (1 - .35 * np.exp(-d))[..., None]
    img = np.clip(img, 0, 255).astype(np.uint8)
    im = Image.fromarray(img)
    if vertical:
        return im.transpose(Image.Transpose.ROTATE_90)
    return tileable(im)

def cloth(base, seed, weave=.06, mottle=.12):
    h, w = H, W
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    wv = (np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2)) * weave
    def pn(sh, sw, sd):
        n = smooth(h, w + 160, sh, sw, sd)
        return np.asarray(tileable(Image.fromarray((n * 255).astype(np.uint8)))).astype(np.float32) / 255.0
    m = (pn(5, 30, seed) - .5) * mottle * 2 + (pn(40, 300, seed + 1) - .5) * .08
    t = 1 + wv + m
    img = np.array(base, np.float32)[None, None, :] * t[..., None]
    return img

def tileable(im, n=160):
    """Macht eine Textur waagerecht nahtlos (Überblendung der Ränder)."""
    a = np.asarray(im).astype(np.float32)
    w = a.shape[1] - n
    out = a[:, :w].copy()
    t = np.linspace(0, 1, n, dtype=np.float32)[None, :]
    if a.ndim == 3:
        t = t[..., None]
    out[:, :n] = a[:, w:w + n] * (1 - t) + a[:, :n] * t
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def to_im(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def shade_edges(im, top=.55, bottom=.45):
    a = np.asarray(im).astype(np.float32)
    h = a.shape[0]
    y = np.linspace(0, 1, h)[:, None, None]
    f = 1 - top * np.exp(-y * 14) - bottom * np.exp(-(1 - y) * 14)
    return to_im(a * f)

def carpet_nilfgaard():
    a = cloth((38, 36, 40), 11)
    s = 32
    yy, xx = np.mgrid[:H, :W]
    chk = ((xx // s + yy // s) % 2 == 0)
    a[chk] *= 1.75
    im = to_im(a)
    d = ImageDraw.Draw(im)
    for y in (10, H - 12):
        d.line([(0, y), (W, y)], fill=(176, 138, 58), width=2)
    return shade_edges(im)

def carpet_monsters():
    a = cloth((122, 20, 18), 21, weave=.05, mottle=.22)
    a *= (1 - .35 * (np.asarray(tileable(Image.fromarray((smooth(H, W + 160, 3, 40, 22) * 255).astype(np.uint8)))) / 255.0)[..., None] ** 2)
    return shade_edges(to_im(a), .6, .55)

def carpet_scoiatael():
    a = cloth((56, 112, 40), 31, weave=.05, mottle=.1)
    im = to_im(a)
    lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    r = np.random.default_rng(32)
    def leaf(cx, cy, ang, L, col):
        ca, sa = np.cos(ang), np.sin(ang)
        pts = []
        for t in np.linspace(0, 1, 14):
            wdt = np.sin(t * np.pi) * L * .32
            pts.append((t * L, wdt))
        pts += [(t * L, -np.sin(t * np.pi) * L * .32) for t in np.linspace(1, 0, 14)]
        P = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
        d.polygon(P, fill=col)
        d.line([(cx, cy), (cx + L * ca, cy + L * sa)], fill=(30, 66, 22, 150), width=1)
    for i in range(170):
        cx, cy = r.uniform(0, W), r.uniform(-10, H + 10)
        light = r.random() < .5
        col = (92, 156, 62, 120) if light else (36, 80, 26, 140)
        a_, L_ = r.uniform(0, 2 * np.pi), r.uniform(26, 44)
        for off in (-W, 0, W):
            leaf(cx + off, cy, a_, L_, col)
    im = Image.alpha_composite(im.convert("RGBA"), lay.filter(ImageFilter.GaussianBlur(.6))).convert("RGB")
    return shade_edges(im)

def carpet_realms():
    a = cloth((40, 78, 150), 41, weave=.05, mottle=.08)
    yy, xx = np.mgrid[:H, :W]
    band = ((xx + yy) // 50) % 2 == 0
    a[band] *= 1.22
    return shade_edges(to_im(a))

def carpet_skellige():
    a = cloth((86, 48, 126), 51, weave=.05, mottle=.08)
    yy, xx = np.mgrid[:H, :W].astype(np.float32)
    per = 64
    zig = np.abs(((xx % per) - per / 2)) * .9
    band = (((yy + zig) // 30) % 2) == 0
    a[band] *= 1.25
    return shade_edges(to_im(a))

def main():
    os.makedirs(OUT, exist_ok=True)
    woods = {
        "nilfgaard": wood((70, 40, 22), (150, 96, 58), 101, grain=.8, fine=.6, streak=.35, knots=1),
        "monsters": wood((70, 66, 62), (150, 144, 134), 201, grain=1.1, fine=1.2, streak=.9, knots=3, blotch=.25),
        "scoiatael": wood((92, 62, 34), (168, 124, 78), 301, grain=.9, fine=.7, streak=.45, knots=1),
        "realms": wood((110, 80, 50), (196, 156, 108), 401, grain=1.0, fine=.8, streak=.5, knots=2),
        "skellige": wood((34, 24, 18), (104, 76, 54), 501, grain=1.0, fine=.9, streak=.6, vertical=True, planks=25, knots=3),
        "neutral": wood((86, 56, 32), (140, 96, 60), 601, grain=.9, fine=.7, streak=.5, knots=2),
    }
    for k, im in woods.items():
        im.save(os.path.join(OUT, "wood_" + k + ".jpg"), quality=86)
    carpets = {"nilfgaard": carpet_nilfgaard(), "monsters": carpet_monsters(), "scoiatael": carpet_scoiatael(), "realms": carpet_realms(), "skellige": carpet_skellige()}
    for k, im in carpets.items():
        im.save(os.path.join(OUT, "mid_" + k + ".jpg"), quality=86)
    print("ok")

if __name__ == "__main__":
    main()
