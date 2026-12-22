"""글자 이미지 전처리 (학습과 서비스가 같은 함수를 쓴다).

preprocess(image, codepoint=None) -> (PIL.Image 'L' 128x128, info dict)
사용법은 scripts/README.md 참고.

1. 흑백 변환 후 Otsu 이진화. 글씨=검정, 배경=흰색.
   글씨로 잡힌 비율이 0.5를 넘으면 뒤집힌 이미지로 보고 반전한다.
2. 아주 작은 점(노이즈, 4px 미만) 연결 요소를 지운 뒤, 글씨 바운딩 박스만 남긴다.
3. 배치 (codepoint로 고른다)
   - 한글 음절 또는 None: 비율 유지로 정사각형을 만든 뒤 긴 변 76px, 가로 가운데,
     세로는 가운데보다 14px 아래. (원래 모델이 학습한 NotoSansKR 렌더링의 한글 크기·위치)
   - symbol_layout.json의 기호(C안): 그 기호를 ref 폰트로 그렸을 때의 글자 상자에 맞춘다.
     상자가 세로로 길면 높이, 가로로 길면 너비, 그 밖엔 긴 변을 맞추고(비율 유지, 상한 110px),
     상자 중심에 놓는다. 그래서 −, = 같은 납작한 기호가 원래 비율과 위치를 유지한다.
   - 둘 다 아니면 ValueError.
4. 결과는 흰 배경/검은 글씨 8비트 그레이스케일. 크기 조정 시 경계가 부드러워진다.
   -1~1 변환은 모델 입력 단계에서 한다.

info에는 원래 크기/위치(원본 크기, 자르기 전 바운딩 박스, 배율, 놓인 위치)를 담는다.
"""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

CANVAS = 128
TARGET_LONG = 76
# 세로 배치: 정가운데보다 14px 아래 (세로 중심 약 78).
# 원래 렌더링(getbbox 기준 + pad 20)으로 학습한 모델의 분포에 맞춘 값.
# 사전학습 모델 생성 결과의 세로 중심 평균 78.6 (build_log/model_position_report.txt).
Y_OFFSET = 14
# 기호 배치(C안): 상자 가로세로비가 이 값 이상이면 그 방향 길이를 맞춘다. 결과 너비·높이 상한.
AXIS_RATIO = 1.5
SYMBOL_CAP = 110
# 획 좌표(CROHME 등)를 그릴 때 쓰는 고정 굵기(px, 128 기준). stage1 손글씨 한글 중앙값 4.1px.
STROKE_WIDTH = 4


def _to_gray(image) -> np.ndarray:
    if isinstance(image, Image.Image):
        if image.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGBA", image.size, (255, 255, 255, 255))
            image = Image.alpha_composite(bg, image.convert("RGBA"))
        return np.array(image.convert("L"))
    a = np.asarray(image)
    if a.ndim == 3:
        a = cv2.cvtColor(a, cv2.COLOR_RGB2GRAY)
    return a.astype(np.uint8)


def binarize(gray: np.ndarray):
    """Otsu 이진화. (ink bool 배열, 임계값, 반전 여부)"""
    thr, _ = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    ink = gray <= thr
    inverted = False
    if ink.mean() > 0.5:
        ink = ~ink
        inverted = True
    return ink, float(thr), inverted


def remove_specks(ink: np.ndarray, min_area: int):
    """min_area 미만인 연결 요소를 지운다. 가장 큰 요소는 항상 남긴다."""
    if min_area <= 1 or not ink.any():
        return ink, 0
    n, lab, stats, _ = cv2.connectedComponentsWithStats(ink.astype(np.uint8), connectivity=8)
    if n <= 2:
        return ink, 0
    areas = stats[1:, cv2.CC_STAT_AREA]
    keep = np.zeros(n, bool)
    keep[1:] = areas >= min_area
    keep[1 + int(np.argmax(areas))] = True
    return keep[lab], int((~keep[1:]).sum())


def normalize_codepoint(codepoint) -> str | None:
    """'U+2212' / 'u+2212' / 0x2212 / '−' -> 'U+2212'. None은 None."""
    if codepoint is None:
        return None
    if isinstance(codepoint, int):
        return "U+%04X" % codepoint
    s = str(codepoint).strip()
    if len(s) == 1:
        return "U+%04X" % ord(s)
    if s.upper().startswith("U+"):
        return "U+%04X" % int(s[2:], 16)
    raise ValueError(f"코드포인트 형식을 알 수 없음: {codepoint!r}")


_LAYOUT = None


def symbol_layout() -> dict:
    """scripts/symbol_layout.json (make_symbol_layout.py가 만든 기호 배치표)."""
    global _LAYOUT
    if _LAYOUT is None:
        p = Path(__file__).resolve().parent / "symbol_layout.json"
        _LAYOUT = json.loads(p.read_text(encoding="utf-8"))["symbols"]
    return _LAYOUT


def placement_kind(codepoint) -> str:
    """'hangul' 또는 'symbol'. 둘 다 아니면 ValueError."""
    cp = normalize_codepoint(codepoint)
    if cp is None:
        return "hangul"
    if 0xAC00 <= int(cp[2:], 16) <= 0xD7A3:
        return "hangul"
    if cp in symbol_layout():
        return "symbol"
    raise ValueError(f"{cp}: 한글 음절도 아니고 symbol_layout.json에도 없는 글자")


def symbol_scale(bw: float, bh: float, box: dict, ratio: float = AXIS_RATIO, cap: float = SYMBOL_CAP):
    """기호 배치(C안) 배율. ref 폰트 글자 상자의 지배 방향 길이에 맞춘다.
    상자가 세로로 길면(h >= 1.5w) 높이, 가로로 길면(w >= 1.5h) 너비, 그 밖엔 긴 변을 맞춘다.
    배율을 적용한 너비·높이가 cap을 넘지 않게 줄인다."""
    fw, fh = box["w"], box["h"]
    if fh >= ratio * fw:
        s = fh / bh
    elif fw >= ratio * fh:
        s = fw / bw
    else:
        s = max(fw, fh) / max(bw, bh)
    return min(s, cap / bw, cap / bh)


def stroke_scale(sw: float, sh: float, codepoint, width: int = STROKE_WIDTH,
                 ratio: float = AXIS_RATIO, cap: float = SYMBOL_CAP) -> float:
    """획 좌표(단위 무관) 크기 sw x sh 인 기호를, 굵기 width로 그렸을 때
    잉크 상자가 symbol_scale의 목표 크기와 같아지도록 하는 배율.
    이 배율로 그린 뒤 preprocess(img, codepoint)를 거치면 preprocess 배율이 약 1이 되어 굵기가 유지된다."""
    box = symbol_layout()[normalize_codepoint(codepoint)]
    fw, fh = box["w"], box["h"]
    eps = 1e-6
    if fh >= ratio * fw:
        s = (fh - width) / max(sh, eps)
    elif fw >= ratio * fh:
        s = (fw - width) / max(sw, eps)
    else:
        s = (max(fw, fh) - width) / max(sw, sh, eps)
    s = min(s, (cap - width) / max(sw, eps), (cap - width) / max(sh, eps))
    return s if np.isfinite(s) else 1.0


def preprocess(image, codepoint=None, *, target_long: int = TARGET_LONG, canvas: int = CANVAS,
               min_area: int = 4, max_scale: float | None = None, y_offset: int = Y_OFFSET):
    """image: PIL.Image 또는 numpy 배열(흑백/RGB/RGBA). codepoint: 'U+XXXX', 정수, 글자 한 개, 또는 None.
    한글 음절(또는 None) -> 한글 배치, symbol_layout.json의 기호 -> 기호 배치(C안).
    반환: (PIL.Image 'L' 128x128, info dict)"""
    kind = placement_kind(codepoint)
    gray = _to_gray(image)
    h0, w0 = gray.shape
    ink, thr, inverted = binarize(gray)
    ink, removed = remove_specks(ink, min_area)
    info = dict(codepoint=normalize_codepoint(codepoint) or "", placement=kind,
                orig_w=w0, orig_h=h0, otsu_thr=thr, inverted=int(inverted),
                ink_ratio=round(float(ink.mean()), 5), specks_removed=removed)
    if not ink.any():
        info.update(empty=1, bbox_x0="", bbox_y0="", bbox_x1="", bbox_y1="", scale="")
        return Image.new("L", (canvas, canvas), 255), info

    ys, xs = np.nonzero(ink)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    crop = np.where(ink[y0:y1, x0:x1], 0, 255).astype(np.uint8)
    bh, bw = crop.shape

    if kind == "symbol":
        box = symbol_layout()[normalize_codepoint(codepoint)]
        scale = symbol_scale(bw, bh, box)
        nw, nh = max(1, int(round(bw * scale))), max(1, int(round(bh * scale)))
        interp = cv2.INTER_AREA if nw * nh < bw * bh else cv2.INTER_LINEAR
        small = cv2.resize(crop, (nw, nh), interpolation=interp)
        nw, nh = min(nw, canvas), min(nh, canvas)
        small = small[:nh, :nw]
        px = min(max(int(round(box["cx"] - nw / 2)), 0), canvas - nw)
        py = min(max(int(round(box["cy"] - nh / 2)), 0), canvas - nh)
        out = np.full((canvas, canvas), 255, np.uint8)
        out[py:py + nh, px:px + nw] = small
        info.update(empty=0, bbox_x0=x0, bbox_y0=y0, bbox_x1=x1, bbox_y1=y1,
                    bbox_w=bw, bbox_h=bh, scale=round(scale, 5),
                    place_x=px, place_y=py, place_size=f"{nw}x{nh}")
        return Image.fromarray(out, mode="L"), info

    side = max(bh, bw)
    sq = np.full((side, side), 255, np.uint8)
    oy, ox = (side - bh) // 2, (side - bw) // 2
    sq[oy:oy + bh, ox:ox + bw] = crop

    scale = target_long / side
    if max_scale is not None:
        scale = min(scale, max_scale)
    new = max(1, int(round(side * scale)))
    interp = cv2.INTER_AREA if new < side else cv2.INTER_LINEAR
    small = cv2.resize(sq, (new, new), interpolation=interp)

    out = np.full((canvas, canvas), 255, np.uint8)
    off = (canvas - new) // 2
    offy = min(max(off + y_offset, 0), canvas - new)   # 캔버스 밖으로 나가지 않게
    out[offy:offy + new, off:off + new] = small
    info.update(empty=0, bbox_x0=x0, bbox_y0=y0, bbox_x1=x1, bbox_y1=y1,
                bbox_w=bw, bbox_h=bh, scale=round(scale, 5),
                place_x=off, place_y=offy, place_size=new)
    return Image.fromarray(out, mode="L"), info


def border_residue(ink: np.ndarray, margin: int = 4, min_frac: float = 0.3):
    """칸 테두리 잔여 의심 검사(점검용, 전처리에는 쓰지 않음).
    가장자리 margin 줄 안의 어느 행/열이라도 잉크 비율이 min_frac 이상이면 그 변을 돌려준다.
    글씨에 붙은 테두리도 잡도록 연결 요소가 아니라 줄 단위 비율로 본다."""
    rows = ink.mean(axis=1)
    cols = ink.mean(axis=0)
    sides = []
    if rows[:margin].max() >= min_frac:
        sides.append("top")
    if rows[-margin:].max() >= min_frac:
        sides.append("bottom")
    if cols[:margin].max() >= min_frac:
        sides.append("left")
    if cols[-margin:].max() >= min_frac:
        sides.append("right")
    return sides
