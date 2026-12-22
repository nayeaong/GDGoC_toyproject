"""글자 PNG 폴더(한글 + 선택적 기호) -> 벡터 외곽선(potracer) -> fontTools로 .ttf"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import potrace
import yaml
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).resolve().parents[1]
SPEC = yaml.safe_load(open(ROOT / "common" / "glyph_spec.yaml", encoding="utf-8"))


def _trace(args):
    """PNG 1장 -> (코드포인트, 외곽선 경로 목록). 잉크가 없으면 빈 목록. 프로세스 풀에서 돌므로 최상위 함수."""
    path, ttf_cfg = args
    cp = int(Path(path).stem[2:], 16)
    g = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_GRAYSCALE)
    s = ttf_cfg["trace_scale"]
    big = cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    ink = big < 128
    if not ink.any():
        return cp, []
    # potracer는 False를 채움으로 취급하므로 반전해서 넘긴다 (실험으로 확인)
    plist = potrace.Bitmap(~ink).trace(turdsize=ttf_cfg["turdsize"], alphamax=ttf_cfg["alphamax"],
                                       opticurve=True, opttolerance=ttf_cfg["opttolerance"])
    paths = []
    for curve in plist:
        segs = []
        for sg in curve.segments:
            if sg.is_corner:
                segs.append((True, ((sg.c.x, sg.c.y),), (sg.end_point.x, sg.end_point.y)))
            else:
                segs.append((False, ((sg.c1.x, sg.c1.y), (sg.c2.x, sg.c2.y)), (sg.end_point.x, sg.end_point.y)))
        paths.append(((curve.start_point.x, curve.start_point.y), segs))
    return cp, paths


def _glyph(paths, cfg, dx=0, ink_box=False):
    """경로 목록 -> (TrueType 글리프, 잉크 x 범위(xmin, xmax)). 캔버스 128px = 1em, baseline_y가 y=0.
    기호처럼 좁은 글리프의 좌우 여백은 build()가 x 이동(dx)으로 맞춘다."""
    s = cfg["ttf"]["trace_scale"]; k = SPEC["em"] / (SPEC["canvas"] * s); base = SPEC["baseline_y"] * s
    X = lambda p: (round(p[0] * k), round((base - p[1]) * k))
    pts = [X(start)[0] for start, segs in paths] + [X(e)[0] for _, segs in paths for _, _, e in segs]
    xl, xr = (min(pts), max(pts)) if pts else (0, 0)
    if ink_box:
        return None, (xl, xr)
    tt = TTGlyphPen(None)
    pen = Cu2QuPen(tt, max_err=cfg["ttf"]["cu2qu_err"], reverse_direction=True)  # y 뒤집었으므로 방향 보정
    for start, segs in paths:
        pen.moveTo(_sh(X(start), dx))
        for corner, pts_, end in segs:
            if corner:
                pen.lineTo(_sh(X(pts_[0]), dx)); pen.lineTo(_sh(X(end), dx))
            else:
                pen.curveTo(_sh(X(pts_[0]), dx), _sh(X(pts_[1]), dx), _sh(X(end), dx))
        pen.closePath()
    return tt.glyph(), (xl + dx, xr + dx)


def _sh(p, dx):
    """x 방향으로 dx 이동."""
    return (p[0] + dx, p[1])


def build(hangul_dir, ttf_path, cfg, symbols_dir=None, family="Handwriting"):
    """한글 폴더 + (있으면) 기호 폴더를 하나의 .ttf로. 같은 코드포인트는 경고 후 기호 우선. 한글만으로도 만들어진다."""
    files = {}
    for src, d in (("hangul", hangul_dir), ("symbol", symbols_dir)):
        if not d or not Path(d).is_dir():
            continue
        for p in Path(d).glob("U+*.png"):
            cp = int(p.stem[2:], 16)
            if cp in files:
                print(f"[경고] U+{cp:04X} 중복: 기호 폴더 우선")
            files[cp] = (str(p), src)
    tc = cfg["ttf"]
    with ProcessPoolExecutor(tc["workers"]) as ex:
        traced = dict(ex.map(_trace, [(p, tc) for p, _ in files.values()], chunksize=16))
    em = SPEC["em"]
    glyphs, metrics, cmap = {".notdef": None}, {}, {}
    order = [".notdef", "space"]
    glyphs["space"] = TTGlyphPen(None).glyph()
    metrics[".notdef"] = (em, 0); metrics["space"] = (tc["space_advance"], 0)
    cmap[0x20] = "space"
    box = TTGlyphPen(None)  # .notdef: 속 빈 네모
    for pts, rev in (([(80, 0), (80, 800), (520, 800), (520, 0)], False), ([(140, 60), (460, 60), (460, 740), (140, 740)], True)):
        box.moveTo(pts[0]); [box.lineTo(p) for p in pts[1:]]; box.closePath()
    glyphs[".notdef"] = box.glyph()
    for cp in sorted(traced):
        name = f"uni{cp:04X}"
        is_hangul = 0xAC00 <= cp <= 0xD7A3
        _, (xl, xr) = _glyph(traced[cp], cfg, ink_box=True)
        if is_hangul or xr <= xl:
            adv, dx = tc["hangul_advance"], 0                     # 한글: 1em 칸 그대로
        else:
            # 기호: 폭 = 잉크 폭 + 좌우 여백(최소 min_advance), 글자는 그 폭 안 가운데에 둔다
            w = xr - xl
            adv = max(tc["min_advance"], w + 2 * tc["side_bearing"])
            dx = round((adv - w) / 2 - xl)
        g, _ = _glyph(traced[cp], cfg, dx)
        glyphs[name] = g; order.append(name); cmap[cp] = name
        metrics[name] = (adv, 0)
    fb = FontBuilder(em, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    gl = fb.font["glyf"]
    for n in metrics:  # lsb는 글리프 실제 왼쪽 경계(xMin)와 같아야 한다
        g = gl[n]; g.recalcBounds(gl)
        metrics[n] = (metrics[n][0], g.xMin if g.numberOfContours else 0)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=SPEC["ascender"], descent=SPEC["descender"])
    fb.setupNameTable({"familyName": family, "styleName": "Regular"})
    fb.setupOS2(sTypoAscender=SPEC["ascender"], sTypoDescender=SPEC["descender"], usWinAscent=SPEC["ascender"], usWinDescent=-SPEC["descender"])
    fb.setupPost()
    Path(ttf_path).parent.mkdir(parents=True, exist_ok=True)
    fb.save(str(ttf_path))
    return Path(ttf_path)


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    from hangul.generate import load_config
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--hangul", required=True); ap.add_argument("--symbols"); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    print(build(a.hangul, a.out, load_config(), a.symbols))
