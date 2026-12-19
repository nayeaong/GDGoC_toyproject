"""기호 생성 진입점.
  from symbols.run_symbols import generate_symbols
  report = generate_symbols(job)                       # job: DM-final 의 Job (job_id, user_id, retry_of, cells_dir, out_dir)
  report = generate_symbols(job, on_progress=cb)       # 진행률은 호출하는 쪽이 받아서 관리한다
명령줄:  python symbols/run_symbols.py --cells <칸 폴더> --out <출력 폴더>
기호 코드는 상태·진행률을 DB 에 직접 보고하지 않는다. 오류는 SymbolError 로 올리고 FAILED 기록은 호출하는 쪽이 한다."""
import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import numpy as np  # noqa: E402

from symbols import compose, io_symbols, measure, preprocess  # noqa: E402
from symbols.cfg import load_config  # noqa: E402
from symbols.errors import SymbolError  # noqa: E402
from symbols.job import check_job, make_job  # noqa: E402


def _pick_inputs(cells, cfg):
    """칸 이미지에서 입력 기호만 골라 별칭(U+002D, U+2211)을 표준 코드로 맞춘다. 돌려주는 값: ({표준 코드: 이미지}, {표준 코드: 실제 파일 코드})."""
    ic = cfg["inputs"]
    got, notes = {}, {}
    for cp in ic["digits"] + ic["symbols"]:
        for alt in ic["aliases"].get(cp, [cp]):
            if alt in cells:
                got[cp], notes[cp] = cells[alt], alt
                break
    return got, notes


def _check_format(img, spec, binarize):
    """DM-Font 글자 형식(규격 크기, uint8, 흰 배경/검은 글씨)인지 확인한다. 어긋나면 SymbolError."""
    ok = img.shape == (spec["canvas"],) * 2 and img.dtype == np.uint8
    if ok and binarize:
        ok = set(np.unique(img)) <= {spec["background"], spec["ink"]}
    if not ok:
        raise SymbolError("글자 이미지가 DM-Font 형식(128x128, 흰 배경 255/검은 글씨 0)이 아님", "GENERATING")


def generate_symbols(job, config=None, on_progress=None, io=io_symbols):
    """job.cells_dir 에서 입력 기호를 읽어 출력 기호 전체를 만들어 job.out_dir 에 저장하고 리포트 dict 를 돌려준다.
    job: DM-final 의 Job 이거나 같은 필드(job_id, cells_dir, out_dir, 선택: user_id, retry_of)를 가진 객체.
    config: config.yaml 경로 / 설정 dict / None(기본).
    on_progress(percent, message): 기호 구간 안의 진행률(0~100)을 알려 주는 함수. 호출하는 쪽이 자기 구간(예: 0~15%)으로 환산해 관리한다.
    io: load_cells / save_glyphs / save_report 를 가진 모듈(기본: 로컬 폴더). Supabase 구현을 넘기면 바뀐다.
    기호 하나가 실패하면 경고만 남기고 계속한다. 계속할 수 없는 오류(칸 폴더 없음, 입력 없음, 만든 기호 없음, 저장 실패 등)는
    SymbolError(reason, stage) 로 올린다. FAILED 기록은 호출하는 쪽의 몫이다."""
    t0, stage = time.time(), "PREPROCESSING"
    tick = on_progress or (lambda pct, msg: None)
    try:
        check_job(job)
        cfg = config if isinstance(config, dict) else load_config(config)
        rules, spec = cfg["rules"], cfg["spec"]
        if not Path(job.cells_dir).is_dir():
            raise SymbolError(f"칸 폴더를 찾을 수 없음: {job.cells_dir}", stage)
        tick(0, "기호 칸 읽는 중")
        raw, notes = _pick_inputs(io.load_cells(job), cfg)
        if not raw:
            raise SymbolError("기호 입력 칸(숫자·− < ( 등)이 하나도 없음", stage)
        warnings, skipped, masks, infos = [], {}, {}, {}
        for cp, g in raw.items():
            m, info = preprocess.load_mask(g, cfg)
            if m.size == 0:
                warnings.append(f"{cp}: 잉크 없는 빈 칸이라 입력에서 뺌")
                continue
            masks[cp], infos[cp] = m, info
        missing = [c for c in cfg["inputs"]["digits"] + cfg["inputs"]["symbols"] if c not in masks]
        if missing:
            warnings.append("없는 입력: " + " ".join(missing))
        tick(20, "전처리 끝")
        try:
            feat = measure.measure(masks, infos, cfg)
        except ValueError as e:
            raise SymbolError(f"사용자 글씨 특징을 잴 수 없음: {e}", stage, e) from e
        warnings += feat["warnings"]
        tick(30, "사용자 특징 측정 끝")

        stage = "GENERATING"
        shapes, info = compose.build(masks, feat, rules)
        k, images, made = spec["digit_height"] / feat["H"], {}, []
        order = cfg["output_order"]
        for i, cp in enumerate(order):
            if cp not in shapes:
                why = [c for c in cfg["needs"].get(cp, [cp]) if c not in masks] or ["조합 실패"]
                skipped[cp] = "입력 없음: " + " ".join(why)
            else:
                try:
                    img, w = compose.render(shapes[cp], cp, k, spec, rules, cfg["output"]["binarize"], cfg["output"]["binarize_thr"])
                    if not (img != spec["background"]).any():
                        raise ValueError("빈 이미지")
                    _check_format(img, spec, cfg["output"]["binarize"])
                    if w:
                        warnings.append(f"{cp}: {w}")
                    images[cp] = img
                    made.append(cp)
                except SymbolError:
                    raise
                except Exception as e:  # 기호 하나가 실패해도 다음으로
                    skipped[cp] = f"오류: {e}"
                    warnings.append(f"{cp}: 오류로 건너뜀 ({e})")
            tick(30 + round(60 * (i + 1) / len(order)), f"{cp} 처리")
        if not images:
            raise SymbolError("만든 기호가 하나도 없음", stage)

        stage = "SAVING"
        io.save_glyphs(job, images)
        if cfg["output"]["debug"]:
            _save_debug(job, masks, shapes)
        report = {"job_id": job.job_id, "user_id": getattr(job, "user_id", None), "retry_of": getattr(job, "retry_of", None),
                  "made": made, "skipped": skipped, "warnings": warnings,
                  "features": {k_: v for k_, v in feat.items() if k_ != "warnings"},
                  "input_files": notes, "spec": {**spec, "path": cfg["spec_path"]},
                  "notes": info, "seconds": round(time.time() - t0, 2)}
        io.save_report(job, report)
        tick(100, "기호 생성 끝")
        return report
    except SymbolError:
        raise
    except Exception as e:
        raise SymbolError(f"기호 생성 오류({stage}): {type(e).__name__}: {e}", stage, e) from e


def _save_debug(job, masks, shapes):
    """중간 마스크(입력 마스크, 조합 결과)를 job.out_dir/debug 에 저장."""
    import cv2
    d = Path(job.out_dir) / "debug"
    d.mkdir(parents=True, exist_ok=True)
    for tag, ms in (("mask", masks), ("shape", shapes)):
        for cp, m in ms.items():
            cv2.imencode(".png", np.where(m, 0, 255).astype(np.uint8))[1].tofile(str(d / f"{tag}_{cp}.png"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cells", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--job-id", default="local")
    ap.add_argument("--config", type=Path)
    ap.add_argument("--debug", action="store_true")
    a = ap.parse_args()
    cfg = load_config(a.config)
    cfg["output"]["debug"] |= a.debug
    try:
        r = generate_symbols(make_job(a.cells, a.out, a.job_id, cfg=cfg), cfg, on_progress=lambda p, m: print(f"  {p:3d}% {m}"))
    except SymbolError as e:
        sys.exit(f"실패({e.stage}): {e.reason}")
    print(f"만든 기호 {len(r['made'])}개, 건너뜀 {len(r['skipped'])}개, {r['seconds']}초 -> {a.out}")
    for cp, why in r["skipped"].items():
        print("  건너뜀", cp, why)
    for w in r["warnings"]:
        print("  경고", w)
