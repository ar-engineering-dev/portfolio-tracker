#!/usr/bin/env python3
"""Rasterise the brand mark (see icon-v3.svg) to every PNG the platforms need.

Chrome's install/splash icon and apple-touch-icon ignore SVG, so an SVG-only
manifest keeps showing the previously cached/generic icon on entry.
Requires Pillow. Run from repo root: python3 scripts/generate-icons.py
"""
import math
import os
from PIL import Image, ImageDraw

SS = 4  # supersample factor
ROOT = os.path.join(os.path.dirname(__file__), "..")


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size):
    stops = [(0.0, (30, 27, 75)), (0.55, (79, 70, 229)), (1.0, (8, 145, 178))]
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
                if t <= t1:
                    px[x, y] = lerp(c0, c1, (t - t0) / (t1 - t0))
                    break
    return img


def draw(size, maskable=False):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    bg = gradient(s).convert("RGBA")
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if maskable:  # full-bleed: platform applies its own mask, keep art in safe zone
        md.rectangle([0, 0, s, s], fill=255)
        scale, off = 0.78, s * 0.11
    else:
        md.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 116 / 512, fill=255)
        scale, off = 1.0, 0
    img.paste(bg, (0, 0), mask)
    overlay = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    k = s * scale / 512
    def P(x, y):
        return (off + x * k, off + y * k)
    box = [P(98, 98), P(414, 414)]
    d.arc(box, 0, 360, fill=(255, 255, 255, 46), width=round(42 * k))
    d.arc(box, 135, 270, fill=(245, 158, 11, 255), width=round(42 * k))   # amber, top-left
    d.arc(box, 0, 45, fill=(236, 72, 153, 255), width=round(42 * k))      # pink, right
    pts = [P(128, 330), P(205, 262), P(262, 296), P(382, 176)]
    cols = [(103, 232, 249), (101, 233, 196), (108, 233, 166)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        d.line([a, b], fill=cols[i] + (255,), width=round(34 * k))
    for p in pts:
        r = 17 * k
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(108, 233, 166, 255))
    cx, cy = P(382, 176)
    for r, c in [(27, (255, 255, 255, 255)), (13, (16, 185, 129, 255))]:
        d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], fill=c)
    img.alpha_composite(overlay)
    return img.resize((size, size), Image.LANCZOS)


def save(img, *parts):
    path = os.path.join(ROOT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    print(path, img.size)


if __name__ == "__main__":
    for size in (192, 512):
        save(draw(size), f"icon-v3-{size}.png")
        save(draw(size, maskable=True), f"icon-v3-maskable-{size}.png")
    save(draw(180), "apple-touch-icon-v3.png")
    save(draw(32), "favicon-v3-32.png")
    # Android legacy launcher densities (adaptive icon lives in res/)
    for folder, size in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96),
                         ("xxhdpi", 144), ("xxxhdpi", 192)]:
        save(draw(size), "android/app/src/main/res", f"mipmap-{folder}", "ic_launcher.png")
        save(draw(size, maskable=True), "android/app/src/main/res",
             f"mipmap-{folder}", "ic_launcher_round.png")
