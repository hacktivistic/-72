"""Remaster the original game's texture atlases in place (same UV layout, 2x resolution).

Usage: python tools/remaster.py <unzipped bundle dir>
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(sys.argv[1])
TEX = ROOT / "subpackageModel/scene3d/LayaScene_PastureMGScene/Conventional/Assets/Resources/Subpackage1/textures"
rng = np.random.default_rng(7)
SCALE = 2


def noise(h, w, scale, octaves=4):
    """Tileable value noise in [0,1] (grid is tiled 3x3, resized, then the centre is cropped)."""
    out = np.zeros((h, w))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cells = max(2, int(scale * 2 ** o))
        grid = np.tile(rng.random((cells, cells)), (3, 3))
        big = Image.fromarray((grid * 255).astype(np.uint8)).resize((w * 3, h * 3), Image.BICUBIC)
        out += np.asarray(big, float)[h:2 * h, w:2 * w] / 255 * amp
        total += amp
        amp *= 0.5
    return out / total


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0)
    return np.stack([h, s, mx], -1)


def hsv_to_rgb(hsv):
    h, s, v = hsv[..., 0] * 6, hsv[..., 1], hsv[..., 2]
    i = np.floor(h).astype(int) % 6
    f = h - np.floor(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    choices = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    out = np.zeros(h.shape + (3,))
    for k, (a, b, c) in enumerate(choices):
        m = i == k
        out[m] = np.stack([a[m], b[m], c[m]], -1)
    return out


def grade(rgb):
    """Tame neon swatches: softer greens, slightly richer darks, warmer highlights."""
    hsv = rgb_to_hsv(rgb)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    green = np.clip(1 - np.abs(h - 0.31) / 0.12, 0, 1)
    h = h - green * 0.035                       # pull greens toward a natural yellow-green
    s = s * (1 - 0.22 * green) * np.where(s > 0.85, 0.9, 1.0)
    v = v * (1 - 0.08 * green)
    v = np.clip(v * 0.97 + 0.03 * v ** 0.5, 0, 1)
    out = hsv_to_rgb(np.stack([h % 1, np.clip(s, 0, 1), v], -1))
    return np.clip(out * np.array([1.015, 1.0, 0.985]), 0, 1)


def paint_grass(img, box, light, dark):
    """Replace a flat neon checker with a painted two-tone grass checker."""
    x0, y0, x1, y1 = [c * SCALE for c in box]
    region = img[y0:y1, x0:x1]
    lum = region.mean(-1)
    t = np.clip((lum - np.percentile(lum, 20)) / (np.percentile(lum, 80) - np.percentile(lum, 20) + 1e-6), 0, 1)
    t = np.asarray(Image.fromarray((t * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), float) / 255
    h, w = t.shape
    base = dark[None, None] * (1 - t[..., None]) + light[None, None] * t[..., None]
    n = noise(h, w, 6) - 0.5
    fine = noise(h, w, 40, 2) - 0.5
    speck = rng.random((h, w))
    shade = 1 + n * 0.16 + fine * 0.10
    col = base * shade[..., None]
    blades = speck > 0.985
    col[blades] = col[blades] * 1.16 + np.array([0.04, 0.05, 0.0])
    tufts = speck < 0.012
    col[tufts] *= 0.84
    img[y0:y1, x0:x1] = np.clip(col, 0, 1)


def load(name):
    im = Image.open(TEX / name).convert("RGB")
    im = im.resize((im.width * SCALE, im.height * SCALE), Image.LANCZOS)
    return np.asarray(im, float) / 255


def save(arr, name):
    # files keep their original names (the scene references them); content is WebP like the originals
    Image.fromarray((np.clip(arr, 0, 1) * 255).round().astype(np.uint8)).save(TEX / name, "WEBP", quality=94, method=6)


def caustic_water(size=1024):
    """Tileable stylized water: soft deep-to-shallow body with thin glowing caustic lines."""
    pts = rng.random((72, 2)) * size
    yy, xx = np.mgrid[0:size, 0:size].astype(float)
    warp = (noise(size, size, 3) - 0.5) * 60
    xw, yw = xx + warp, yy + (noise(size, size, 3) - 0.5) * 60
    f1 = np.full((size, size), 1e9)
    f2 = np.full((size, size), 1e9)
    for px, py in pts:
        dx = np.abs(xw - px) % size
        dy = np.abs(yw - py) % size
        d = np.hypot(np.minimum(dx, size - dx), np.minimum(dy, size - dy))
        f2 = np.where(d < f1, f1, np.minimum(f2, d))
        f1 = np.minimum(f1, d)
    edge = f2 - f1
    line = np.exp(-(edge / 5.0) ** 2)
    glow = np.exp(-(edge / 26.0) ** 2) * 0.35
    body = noise(size, size, 4)
    deep, shallow = np.array([0.04, 0.33, 0.60]), np.array([0.10, 0.50, 0.74])
    col = deep * (1 - body[..., None]) + shallow * body[..., None]
    col = col + (np.array([0.55, 0.9, 1.0]) - col) * (line * 0.5 + glow * 0.7)[..., None]
    col += (f1 / f1.max())[..., None] * np.array([-0.03, -0.02, 0.0])
    return np.clip(col, 0, 1)


# Main scene atlases: grade everything, then repaint the big grass checkers.
for name, box, light, dark in [
    ("cj.jpg", (582, 497, 972, 883), np.array([0.42, 0.70, 0.20]), np.array([0.34, 0.60, 0.16])),
    ("cj_02.jpg", (589, 495, 965, 876), np.array([0.30, 0.66, 0.44]), np.array([0.23, 0.56, 0.37])),
]:
    a = grade(load(name))
    paint_grass(a, box, light, dark)
    save(a, name)
    print("remastered", name)

for name in ("dongwu_da.jpg", "dongwu_xiao.jpg"):
    a = load(name)
    a = a * 0.6 + grade(a) * 0.4                 # animals keep their cute colours, just less neon
    save(a, name)
    print("graded", name)

save(caustic_water(), "shui.jpg")
print("regenerated shui.jpg")


# In-game UI: the flat black counters and round button plates become warm carved wood.
ATLAS = ROOT / "res/atlas/PastureUI"


def wood_plate(w, h, radius, k=4):
    W, H = w * k, h * k
    yy, xx = np.mgrid[0:H, 0:W].astype(float)

    def mask(inset, r):
        dx = np.maximum(np.maximum(inset + r - xx, xx - (W - 1 - inset - r)), 0)
        dy = np.maximum(np.maximum(inset + r - yy, yy - (H - 1 - inset - r)), 0)
        return np.clip(r - np.hypot(dx, dy) + 0.5, 0, 1)

    t = yy / H
    grain = noise(H, W, 3, 3)
    face = np.array([0.56, 0.35, 0.18]) * (1 - t[..., None]) + np.array([0.40, 0.23, 0.11]) * t[..., None]
    face = face * (0.90 + 0.2 * grain[..., None])
    rim = np.array([1.0, 0.80, 0.36]) * (1.05 - 0.35 * t[..., None])
    outer, gold, inner = mask(0, radius * k), mask(1.2 * k, (radius - 1.2) * k), mask(4 * k, (radius - 4) * k)
    col = np.array([0.27, 0.15, 0.07]) * np.ones((H, W, 3))
    col = col * (1 - gold[..., None]) + rim * gold[..., None]
    col = col * (1 - inner[..., None]) + face * inner[..., None]
    out = np.dstack([np.clip(col, 0, 1), outer])
    return Image.fromarray((out * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)


frames = json.loads((ATLAS / "Main.atlas").read_text())["frames"]
sheet = Image.open(ATLAS / "Main.png").convert("RGBA")
for key, radius in (("zjm_02.png", 23), ("zjm_04.png", 29)):
    f = frames[key]["frame"]
    sheet.paste(wood_plate(f["w"], f["h"], radius), (f["x"], f["y"]))
sheet.save(ATLAS / "Main.png", "PNG", optimize=True)
print("repainted UI plates")

# The portrait title art was squashed into a 12:7 landscape slot; crop it and extend sky and meadow sideways instead.
TITLE = ROOT / "PastureUI/Loading/loading_05.jpg"
art = np.asarray(Image.open(TITLE).convert("RGB")).astype(float)[520:1320]
side = (round(len(art) * 12 / 7) - art.shape[1]) // 2


def edge(col):
    c = np.pad(col, ((12, 12), (0, 0)), mode="edge")
    c = np.stack([np.convolve(c[:, k], np.ones(25) / 25, "valid") for k in range(3)], 1)
    return np.repeat(c[:, None], side, 1)


wide = np.concatenate([edge(art[:, 4]), art, edge(art[:, 940])], 1)
for x0, col in ((side, art[:, 4]), (side + 940, art[:, 940])):      # feather the joins
    ref = edge(col)[:, 0]
    for k in range(20):
        x = x0 + k
        w = 1 - k / 20 if x0 == side else k / 20
        wide[:, x] = wide[:, x] * (1 - w) + ref * w
Image.fromarray(wide.clip(0, 255).astype(np.uint8)).resize((1800, 1050), Image.LANCZOS).save(TITLE, "JPEG", quality=88)
print("recomposed title art")
