# 손글씨 템플릿 만들기 -> template_spec.json(칸 좌표) + 인쇄용 PDF + PNG
# 실행 : backend 폴더에서  .venv\Scripts\python tools\make_template.py
# 글자 목록 바뀌면 KOREAN만 고치고 다시 실행 -> 좌표 · 양식 같이 바뀜

import base64
import json
import sys
from pathlib import Path

import cv2
from playwright.sync_api import sync_playwright

BACKEND = Path(__file__).resolve().parent.parent
VERSION = 1

# 1. 글자 목록 (한글 40 + 숫자 10 + 기본 기호 14 = 64칸)
# 한글은 임시!! -> AI 파트 목록 오면 교체
KOREAN = "새벽노을광화문역푸른숲속작은집뜰밤하늘별빛쏟아지듯퍼졌네갑읽앉쌓괜흙의웬다람쥐헌"
DIGITS = "0123456789"
SYMBOLS = "•−×÷=≠<>≤≥()√π"  # − 는 빼기 기호(U+2212), 키보드 - 아님
CHARS = KOREAN + DIGITS + SYMBOLS

# 2. 양식 크기 (단위 mm, A4 = 210 x 297)
PAGE_W, PAGE_H = 210, 297
MARKER = 15                      # 모서리 마커 한 변
MARKER_POS = {                   # 마커 번호 -> 왼쪽 위 좌표 (0 왼위, 1 오위, 2 오아래, 3 왼아래)
    0: (10, 10), 1: (185, 10), 2: (185, 272), 3: (10, 272),
}
COLS = 8
CELL_W, LABEL_H, BOX_H = 21, 6, 23   # 칸 너비, 위쪽 글자 안내 줄, 쓰는 칸 높이
GRID_X, GRID_Y = 21, 32              # 첫 칸 왼쪽 위
CROP_INSET = 1.5                     # 자를 때 테두리선 빼려고 안쪽으로 들어가는 여백


def make_spec() -> dict:
    assert len(CHARS) == 64 and len(set(CHARS)) == 64, "글자 수 64개 · 중복 없는지 확인!!"
    cells = []
    for i, ch in enumerate(CHARS):
        row, col = divmod(i, COLS)
        x = GRID_X + col * CELL_W
        y = GRID_Y + row * (LABEL_H + BOX_H) + LABEL_H  # 쓰는 칸 왼쪽 위
        cells.append({
            "char": ch,
            "codepoint": f"U+{ord(ch):04X}",
            "box": [x, y, CELL_W, BOX_H],  # x, y, 너비, 높이 (mm)
        })
    return {
        "version": VERSION,
        "page_mm": [PAGE_W, PAGE_H],
        "marker": {"dict": "DICT_4X4_50", "size_mm": MARKER,
                   "positions": {str(k): v for k, v in MARKER_POS.items()}},
        "crop_inset_mm": CROP_INSET,
        "cells": cells,
    }


def marker_png(marker_id: int) -> str:
    # ArUco 마커 그림 -> html에 바로 넣을 수 있게 base64
    aruco = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
    img = cv2.aruco.generateImageMarker(aruco, marker_id, 300)
    ok, buf = cv2.imencode(".png", img)
    return base64.b64encode(buf.tobytes()).decode()


def make_html(spec: dict, sample: bool = False) -> str:
    # sample=True -> 칸 안에 손글씨 폰트로 글자 채움 (테스트용 가짜 손글씨)
    parts = []
    for mid, (x, y) in MARKER_POS.items():
        parts.append(
            f'<img src="data:image/png;base64,{marker_png(mid)}" '
            f'style="position:absolute;left:{x}mm;top:{y}mm;width:{MARKER}mm;height:{MARKER}mm">'
        )
    for c in spec["cells"]:
        x, y, w, h = c["box"]
        parts.append(f'<div class="label" style="left:{x}mm;top:{y - LABEL_H}mm;width:{w}mm">{c["char"]}</div>')
        parts.append(f'<div class="box" style="left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm"></div>')
        if sample:
            parts.append(f'<div class="hand" style="left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm">{c["char"]}</div>')
    return f"""<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap" rel="stylesheet">
<style>
  @page {{ size: A4; margin: 0; }}
  body {{ margin: 0; width: {PAGE_W}mm; height: {PAGE_H}mm; position: relative; font-family: 'Malgun Gothic', sans-serif; }}
  .title {{ position:absolute; left:30mm; right:30mm; top:11mm; text-align:center; font-size:15pt; font-weight:bold; }}
  .guide {{ position:absolute; left:30mm; right:30mm; top:19mm; text-align:center; font-size:8.5pt; color:#666; }}
  .label {{ position:absolute; height:{LABEL_H}mm; line-height:{LABEL_H}mm; text-align:center; font-size:9pt; color:#999; }}
  .box {{ position:absolute; box-sizing:border-box; border:0.3mm solid #b9cde8; }}
  .hand {{ position:absolute; display:flex; align-items:center; justify-content:center;
           font-family:'Nanum Pen Script'; font-size:44pt; color:#222; }}
  .ver {{ position:absolute; left:30mm; top:280mm; font-size:7pt; color:#aaa; }}
</style></head><body>
<div class="title">손글씨 폰트 만들기 템플릿</div>
<div class="guide">회색 글자를 칸 안에 한 글자씩 크게 · 찍을 때 네 모서리 표시가 다 보이게</div>
{''.join(parts)}
<div class="ver">template v{VERSION}</div>
</body></html>"""


def main():
    spec = make_spec()
    out_dir = BACKEND / "template"
    out_dir.mkdir(exist_ok=True)
    (BACKEND / "app" / "template_spec.json").write_text(
        json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for sample in (False, True):
            name = f"template_v{VERSION}" + ("_sample" if sample else "")
            # 300dpi 정도 그림 (A4 = 794 x 1123 css px)
            page = browser.new_page(viewport={"width": 794, "height": 1123}, device_scale_factor=3.125)
            page.set_content(make_html(spec, sample), wait_until="networkidle")
            page.evaluate("document.fonts.ready")
            page.screenshot(path=str(out_dir / f"{name}.png"))
            if not sample:
                page.pdf(path=str(out_dir / f"{name}.pdf"), format="A4", print_background=True)
            page.close()
        browser.close()
    print("완료 ->", out_dir, "/ 칸", len(spec["cells"]), "개")


if __name__ == "__main__":
    sys.exit(main())
