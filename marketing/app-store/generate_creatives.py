#!/usr/bin/env python3
"""Generate App Store product-page header and search-results creative assets."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
ICON = ROOT / "apps/mobile/assets/images/icon.png"

DARK = (14, 27, 44)
BLUE = (26, 111, 212)
SUBTLE = (214, 232, 250)
WHITE = (255, 255, 255)
MUTED = (60, 72, 92)
FONT_TTC = "/System/Library/Fonts/HelveticaNeue.ttc"
TAG = "Fill the chair today."


def load_font(size: int, prefer_bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    indices = (10, 11, 8, 9, 1, 0) if prefer_bold else (0, 1)
    for idx in indices:
        try:
            return ImageFont.truetype(FONT_TTC, size=size, index=idx)
        except Exception:
            continue
    return ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", size=size)


def gradient_bg(w: int, h: int) -> Image.Image:
    sw, sh = max(320, w // 12), max(180, h // 12)
    small = Image.new("RGB", (sw, sh), WHITE)
    px = small.load()
    cx, cy = (sw - 1) / 2, (sh - 1) / 2
    max_r = math.hypot(cx, cy) * 0.95
    cr, cg, cb = SUBTLE
    er, eg, eb = WHITE
    for y in range(sh):
        dy = y - cy
        for x in range(sw):
            t = min(1.0, math.hypot(x - cx, dy) / max_r)
            t = t * t * (3 - 2 * t)
            px[x, y] = (
                int(cr + (er - cr) * t),
                int(cg + (eg - cg) * t),
                int(cb + (eb - cb) * t),
            )
    return small.resize((w, h), Image.Resampling.LANCZOS)


def soft_orb(base_rgba: Image.Image, xy: tuple[int, int], radius: int, color: tuple[int, int, int], alpha: int = 40) -> Image.Image:
    overlay = Image.new("RGBA", base_rgba.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    x, y = xy
    d.ellipse([x - radius, y - radius, x + radius, y + radius], fill=(*color, alpha))
    blurred = overlay.filter(ImageFilter.GaussianBlur(max(8, int(radius * 0.32))))
    return Image.alpha_composite(base_rgba, blurred)


def rounded_icon(size: int) -> Image.Image:
    icon = Image.open(ICON).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=int(size * 0.2237), fill=255
    )
    rounded = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rounded.paste(icon, (0, 0), mask)
    pad = max(40, size // 10)
    shadow = Image.new("RGBA", (size + pad * 2, size + pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [pad, pad + size // 40, pad + size - 1, pad + size - 1 + size // 40],
        radius=int(size * 0.2237),
        fill=(14, 27, 44, 50),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(max(12, size // 28)))
    canvas = Image.new("RGBA", (size + pad * 2, size + pad * 2), (0, 0, 0, 0))
    canvas = Image.alpha_composite(canvas, shadow)
    canvas.paste(rounded, (pad, pad), rounded)
    return canvas


def text_size(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont):
    b = draw.textbbox((0, 0), text, font=font)
    return b[2] - b[0], b[3] - b[1], b


def compose(
    w: int,
    h: int,
    icon_size: int,
    word_size: int,
    tag_size: int,
    gap_icon_word: int,
    gap_word_tag: int,
    layout: str,
) -> Image.Image:
    bg = gradient_bg(w, h).convert("RGBA")
    bg = soft_orb(bg, (int(w * 0.15), int(h * 0.65)), int(min(w, h) * 0.35), BLUE, 30)
    bg = soft_orb(bg, (int(w * 0.88), int(h * 0.28)), int(min(w, h) * 0.38), BLUE, 22)
    bg = soft_orb(bg, (int(w * 0.52), int(h * 0.12)), int(min(w, h) * 0.25), SUBTLE, 100)

    icon = rounded_icon(icon_size)
    font_word = load_font(word_size, prefer_bold=True)
    font_tag = load_font(tag_size, prefer_bold=False)
    probe = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    chair_w, word_h, chair_b = text_size(probe, "chair", font_word)
    side_w, _, _ = text_size(probe, "side", font_word)
    word_w = chair_w + side_w
    tag_w, tag_h, tag_b = text_size(probe, TAG, font_tag)
    draw = ImageDraw.Draw(bg)

    if layout == "row":
        text_col_w = max(word_w, tag_w)
        block_w = icon.width + gap_icon_word + text_col_w
        text_block_h = word_h + gap_word_tag + tag_h
        block_h = max(icon.height, text_block_h)
        ox = (w - block_w) // 2
        oy = (h - block_h) // 2
        bg.alpha_composite(icon, (ox, oy + (block_h - icon.height) // 2))
        word_x = ox + icon.width + gap_icon_word
        text_top = oy + (block_h - text_block_h) // 2
        wy = text_top - chair_b[1]
        draw.text((word_x, wy), "chair", font=font_word, fill=DARK)
        draw.text((word_x + chair_w, wy), "side", font=font_word, fill=BLUE)
        tag_x = word_x + (word_w - tag_w) / 2
        ty = text_top + word_h + gap_word_tag - tag_b[1]
        draw.text((tag_x, ty), TAG, font=font_tag, fill=MUTED)
    else:
        block_h = icon.height + gap_icon_word + word_h + gap_word_tag + tag_h
        oy = (h - block_h) // 2
        bg.alpha_composite(icon, ((w - icon.width) // 2, oy))
        word_y = oy + icon.height + gap_icon_word
        word_x = (w - word_w) / 2
        draw.text((word_x, word_y - chair_b[1]), "chair", font=font_word, fill=DARK)
        draw.text((word_x + chair_w, word_y - chair_b[1]), "side", font=font_word, fill=BLUE)
        tag_x = (w - tag_w) / 2
        tag_y = word_y + word_h + gap_word_tag - tag_b[1]
        draw.text((tag_x, tag_y), TAG, font=font_tag, fill=MUTED)

    return bg.convert("RGB")


def main() -> None:
    specs = [
        ("product-page-header-3840x1646.png", 3840, 1646, 520, 176, 62, 72, 34, "row"),
        ("search-results-3840x2560.png", 3840, 2560, 820, 230, 74, 88, 42, "stack"),
        ("universal-5244x2950.png", 5244, 2950, 940, 270, 88, 96, 48, "stack"),
    ]
    for name, w, h, icon, ws, ts, gi, gt, layout in specs:
        img = compose(w, h, icon, ws, ts, gi, gt, layout)
        img.save(OUT / name, "PNG", optimize=True)
        print("wrote", name)

    search = Image.open(OUT / "search-results-3840x2560.png")
    search.resize((1920, 1280), Image.Resampling.LANCZOS).save(
        OUT / "search-results-1920x1280.png", "PNG", optimize=True
    )
    print("wrote search-results-1920x1280.png")


if __name__ == "__main__":
    main()
