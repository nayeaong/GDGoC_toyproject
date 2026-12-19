"""한글 생성: 칸 -> 전처리 -> 자모 커버리지 -> DM-Font 생성 -> glyph PNG (-> .ttf).
  python -m hangul.run_hangul --cells <칸 폴더> --out <출력 폴더> [--symbols <기호 폴더>] [--job-id ID]   (ai/ 에서 실행)
run_job.py 에서 부를 때는 build_font=False 로 부르고, 진행률은 on_progress(status, frac) 로만 알린다.
이 파일은 DONE·FAILED 를 직접 보고하지 않는다 (오류는 JobError 로 올리고 기록은 run_job.py 가 한다)."""
import argparse
import sys
import time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common import io_local
from common.errors import JobError
from common.job import Job
from common.status import report_status
from common.validate import validate_cells
from hangul.generate import DMFontGenerator, load_config
from hangul.jamo import coverage, ks2350, split_targets
from hangul.preprocess import normalize_cell

HANGUL = (0xAC00, 0xD7A3)


def hangul_cells(cells):
    """{'U+XXXX': 이미지} 에서 한글 칸만 {글자: 이미지} 로 바꾼다 (숫자·기호 칸은 이 단계에서 쓰지 않는다)."""
    return {chr(int(k[2:], 16)): v for k, v in cells.items() if HANGUL[0] <= int(k[2:], 16) <= HANGUL[1]}


def write_png(path, arr):
    """한글 경로에서도 안전하게 PNG 저장."""
    path.write_bytes(cv2.imencode(".png", arr)[1].tobytes())


def run(job, cfg, gen=None, build_font=False, symbols_dir=None, on_progress=None, io=io_local):
    """job.cells_dir 의 한글 칸으로 한글 2,350자를 만들어 job.out_dir/glyphs 에 저장하고 리포트 dict 를 돌려준다.
    on_progress(status, frac): 이 단계 안의 진행률(0~1)과 상태(PREPROCESSING/GENERATING/BUILDING_FONT).
    build_font=True 면 .ttf 까지 만든다(단독 실행용). 쓸 수 있는 한글 칸이 없으면 JobError."""
    tick = on_progress or (lambda status, frac: None)
    T, warns, t0 = {}, [], time.time()
    out = Path(job.out_dir); gdir = out / "glyphs"; gdir.mkdir(parents=True, exist_ok=True)
    tick("PREPROCESSING", 0.0)
    raw = hangul_cells(io.load_cells(job))
    if not raw:
        raise JobError("한글 칸이 하나도 없음", "PREPROCESSING")
    bad = validate_cells_for(job, raw)
    refs = {}
    for ch, g in raw.items():
        a = normalize_cell(g, cfg)
        if a is None:
            warns.append(f"{ch}: 글씨 없음, 참조에서 제외"); continue
        refs[ch] = a
        if cfg.get("debug_save"):
            (out / "debug" / "refs").mkdir(parents=True, exist_ok=True)
            write_png(out / "debug" / "refs" / f"U+{ord(ch):04X}.png", a)
    if not refs:
        raise JobError("사용할 수 있는 한글 칸이 없음(모두 빈 칸)", "PREPROCESSING")
    T["preprocess"] = round(time.time() - t0, 2)

    have, missing = coverage(list(refs))
    all_chars = ks2350()
    targets = [c for c in all_chars if not (cfg["use_ref_as_glyph"] and c in refs)]
    ok, cannot = split_targets(list(refs), targets)

    tick("GENERATING", 0.05)
    t1 = time.time()
    try:
        gen = gen or DMFontGenerator(cfg)
    except FileNotFoundError as e:
        raise JobError(str(e), "GENERATING", e) from e
    T["model_load"] = round(time.time() - t1, 2)
    t1 = time.time()
    gen_out = gen.generate(refs, ok, on_progress=lambda i, n: tick("GENERATING", 0.05 + 0.95 * i / max(n, 1)))
    T["generate"] = round(time.time() - t1, 2)

    final = dict(gen_out)
    if cfg["use_ref_as_glyph"]:
        final.update(refs)
    if not final:
        raise JobError("만든 한글 글자가 하나도 없음", "GENERATING")
    bottoms = []
    for ch, a in final.items():
        write_png(gdir / f"U+{ord(ch):04X}.png", a)
        ys = np.where((a < 128).any(1))[0]
        if len(ys): bottoms.append(int(ys.max()))
    missing_chars = [c for c in all_chars if c not in final]

    report = {
        "job_id": job.job_id, "refs": len(refs), "ref_chars": "".join(sorted(refs)),
        "glyphs_total": len(final), "generated": len(gen_out), "from_ref": len(final) - len(gen_out),
        "missing_count": len(missing_chars), "missing_chars": "".join(missing_chars),
        "missing_jamo": sorted(f"{k}:{v}" for k, v in missing),
        "bad_cells": bad, "warnings": warns, "bottom_median": float(np.median(bottoms)) if bottoms else None,
        "seconds": T,
    }
    if build_font:
        from font.build_ttf import build
        tick("BUILDING_FONT", 1.0)
        t1 = time.time()
        ttf = build(gdir, out / f"{job.job_id}_v1.ttf", cfg, symbols_dir=symbols_dir, family=f"Handwriting-{job.job_id}")
        T["ttf"] = round(time.time() - t1, 2)
        report["ttf"] = str(io.save_font(job, ttf))
    T["total"] = round(time.time() - t0, 2)
    io.save_report(job, report)
    return report


def validate_cells_for(job, raw):
    """한글 칸 {글자: 이미지} 를 common.validate 형식({'U+XXXX': 이미지})으로 넘겨 불량 칸 목록을 받는다."""
    return validate_cells(job, {f"U+{ord(c):04X}": a for c, a in raw.items()})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cells", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--symbols"); ap.add_argument("--job-id", default="local")
    ap.add_argument("--no-ttf", action="store_true"); ap.add_argument("--debug", action="store_true")
    a = ap.parse_args()
    cfg = load_config(); cfg["debug_save"] = cfg["debug_save"] or a.debug
    job = Job(a.job_id, Path(a.cells), Path(a.out))
    last = [None]
    def show(status, frac):
        pct = int(frac * 100)
        if (status, pct // 10) != last[0]:
            last[0] = (status, pct // 10); report_status(job, status, pct)
    try:
        r = run(job, cfg, build_font=not a.no_ttf, symbols_dir=a.symbols, on_progress=show)
    except JobError as e:
        sys.exit(f"실패({e.stage}): {e.reason}")
    report_status(job, "DONE", 100)
    print({k: v for k, v in r.items() if k not in ("missing_chars", "ref_chars")})
