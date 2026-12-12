#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""파비콘·앱 아이콘·OG 이미지 생성 — 100% 자체 제작(PIL 도형·글자)."""
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / "assets" / "img"
IMG.mkdir(parents=True, exist_ok=True)

SANS_R = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
SANS_B = "/workspace/work/bookk-folklore/ref/noto/NotoSansCJKkr-Bold.otf"
SERIF_B = "/workspace/work/bookk-folklore/ref/noto/NotoSerifCJKkr-Bold.otf"

INK = (30, 36, 52)
GREEN = (42, 88, 92)
RED = (168, 63, 44)
GOLD = (193, 145, 58)
CREAM = (252, 246, 234)


def f(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.truetype(SANS_R, size)


def icon(size, path):
    im = Image.new("RGB", (size, size), CREAM)
    d = ImageDraw.Draw(im)
    r = size / 2
    d.ellipse((0, 0, size, size), fill=GREEN)
    d.ellipse((size * 0.06, size * 0.06, size * 0.94, size * 0.94), fill=CREAM)
    # 단청 겹무늬
    pad = size * 0.14
    d.rounded_rectangle((pad, pad, size - pad, size - pad), radius=size * 0.08, fill=GREEN)
    d.rounded_rectangle((pad + size * 0.05, pad + size * 0.05, size - pad - size * 0.05,
                         size - pad - size * 0.05), radius=size * 0.055, outline=GOLD, width=max(2, size // 40))
    label = "요양"
    font = f(SANS_B, int(size * 0.34))
    box = d.textbbox((0, 0), label, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    d.text(((size - tw) / 2, (size - th) / 2 - box[1]), label, font=font, fill=CREAM)
    im.save(path, quality=95)
    return im


def og():
    W, H = 1200, 630
    im = Image.new("RGB", (W, H), CREAM)
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / (H - 1)
        d.line((0, y, W, y), fill=(int(249 - 12 * t), int(244 - 12 * t), int(232 - 13 * t)))

    band = [INK, GREEN, GOLD, RED]
    for i, c in enumerate(band):
        d.rectangle((i * W / 4, 0, (i + 1) * W / 4, 14), fill=c)

    d.rectangle((64, 76, 76, 88), fill=GOLD)
    d.text((92, 62), "LONG-TERM CARE LAB · 2026", font=f(SANS_B, 24), fill=GOLD)

    d.text((64, 118), "부모님 요양, 한 달에 얼마 나올까", font=f(SERIF_B, 62), fill=INK)
    d.text((64, 200), "등급별 한도 · 본인부담 · 시설 · 복지용구", font=f(SERIF_B, 44), fill=GREEN)

    d.text((66, 284), "2026년 1월 1일 시행 수가로 재가 15%·시설 20%,", font=f(SANS_R, 27), fill=(77, 86, 108))
    d.text((66, 322), "감경 9%·6%, 복지용구 160만원까지 한 화면에서 계산합니다.", font=f(SANS_R, 27), fill=(77, 86, 108))

    cards = [
        ("1등급 월 한도", "2,512,900원"),
        ("일반 본인부담", "재가 15% · 시설 20%"),
        ("복지용구", "연 160만원"),
    ]
    x = 64
    for lab, val in cards:
        w = 344
        d.rounded_rectangle((x, 392, x + w, 506), radius=16, fill=(255, 253, 248), outline=(223, 214, 196), width=2)
        d.text((x + 22, 410), lab, font=f(SANS_R, 19), fill=(111, 119, 137))
        d.text((x + 22, 446), val, font=f(SANS_B, 30), fill=RED if "원" in val else GREEN)
        x += w + 16

    d.line((64, 566, W - 64, 566), fill=(210, 200, 182), width=2)
    d.text((64, 584), "무료 계산기 · ydnhayla.github.io/longterm-care-lab", font=f(SANS_R, 20), fill=(77, 86, 108))
    tail = "회원가입 없음 · 서버 전송 0건"
    d.text((W - 64 - d.textlength(tail, font=f(SANS_R, 20)), 584), tail, font=f(SANS_R, 20), fill=(77, 86, 108))
    im.save(IMG / "og.png", quality=95)
    return im


if __name__ == "__main__":
    icon(192, IMG / "icon-192.png")
    icon(512, IMG / "icon-512.png")
    icon(180, IMG / "apple-touch-icon.png")
    og()

    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="장기요양">
  <rect width="64" height="64" rx="14" fill="#2a585c"/>
  <rect x="6" y="6" width="52" height="52" rx="10" fill="#fcf6ea"/>
  <rect x="10" y="10" width="44" height="44" rx="8" fill="#2a585c"/>
  <rect x="13" y="13" width="38" height="38" rx="6" fill="none" stroke="#c1913a" stroke-width="2"/>
  <text x="32" y="41" text-anchor="middle" font-family="Apple SD Gothic Neo,Malgun Gothic,Noto Sans KR,sans-serif" font-size="20" font-weight="700" fill="#fcf6ea">요양</text>
</svg>
"""
    (IMG / "favicon.svg").write_text(svg, encoding="utf-8")
    print("saved icons, og, favicon")
