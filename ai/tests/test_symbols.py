"""출력 형식과 입력 누락 처리 확인. 실행: python tests/test_symbols.py  (pytest 도 가능)
입력은 tests/cells/<이름>/input (U+XXXX.png 칸 폴더, 개인 손글씨라 저장소에 없음). 없으면 건너뛴다."""
import shutil
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from symbols.cfg import load_config  # noqa: E402
from symbols.errors import SymbolError  # noqa: E402
from symbols.job import make_job  # noqa: E402
from symbols.run_symbols import generate_symbols  # noqa: E402

_found = sorted((ROOT / "tests/cells").glob("*/input"))
SRC = _found[0] if _found else None
if SRC is None:
    _msg = "tests/cells/<이름>/input 이 없어 기호 테스트를 건너뜁니다 (개인 칸 폴더, 저장소에 없음)"
    if __name__ == "__main__":
        print(_msg); sys.exit(0)
    import pytest
    pytest.skip(_msg, allow_module_level=True)
CFG = load_config()
CFG["output"]["debug"] = False


def _run(mutate=None, on_progress=None, job_kw=None):
    """입력 폴더를 임시로 복사해 mutate(폴더)로 고친 뒤 생성. 돌려주는 값: (리포트, 출력 폴더)."""
    tmp = Path(tempfile.mkdtemp())
    src = tmp / "in"
    shutil.copytree(SRC, src)
    if mutate:
        mutate(src)
    rep = generate_symbols(make_job(src, tmp / "out", cfg=CFG, **(job_kw or {})), CFG, on_progress=on_progress)
    return rep, tmp / "out"


def _img(p):
    return cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_UNCHANGED)


def test_output_format():
    rep, out = _run()
    S = CFG["spec"]
    assert rep["made"], "만든 기호가 없다"
    for cp in rep["made"]:
        f = out / f"{cp}.png"
        assert f.name == f"U+{int(cp[2:], 16):04X}.png"
        im = _img(f)
        assert im.shape == (S["canvas"], S["canvas"]) and im.dtype == np.uint8   # 128x128 흑백
        assert set(np.unique(im)) <= {0, 255}                                     # 흰 배경 255 / 검은 글씨 0
        assert (im == 0).any()
    for cp in ("U+0030", "U+002B", "U+003D", "U+0029", "U+221E", "U+222B", "U+03A3"):
        assert cp in rep["made"], cp
    dig = _img(out / "U+0031.png") < 128   # 숫자는 바닥선 위에 놓인다
    assert abs(np.nonzero(dig.any(axis=1))[0].max() + 1 - S["baseline_y"]) <= 2


def test_missing_input_only_skips_dependents():
    rep, out = _run(lambda d: (d / "U+2212.png").unlink())                       # − 가 없으면
    assert "U+003D" in rep["skipped"] and "U+002B" in rep["skipped"]              # − 로 만드는 기호만 빠지고
    assert {"U+0029", "U+0030", "U+003E", "U+221E"} <= set(rep["made"])           # 나머지는 계속
    assert not (out / "U+003D.png").exists()


def test_all_but_digits_missing_does_not_crash():
    rep, _ = _run(lambda d: [f.unlink() for f in d.glob("U+*.png") if not ("U+0030" <= f.stem <= "U+0039")])
    assert len(rep["made"]) == 11 and "U+221E" in rep["made"] and "U+003D" in rep["skipped"]   # 숫자 10개 + 8 로 만드는 ∞


def test_aliases_and_hangul_ignored():
    def mut(d):
        (d / "U+2212.png").rename(d / "U+002D.png")            # − 는 U+002D 로도 온다
        (d / "U+03A3.png").rename(d / "U+2211.png")            # Σ 는 U+2211 로도 온다
        shutil.copy(d / "U+0031.png", d / "U+AC00.png")        # 한글 칸은 무시
    rep, out = _run(mut)
    assert "U+003D" in rep["made"] and "U+03A3" in rep["made"]
    assert not (out / "U+AC00.png").exists()


def test_empty_cell_is_skipped_with_warning():
    def mut(d):
        cv2.imencode(".png", np.full((200, 200), 255, np.uint8))[1].tofile(str(d / "U+0028.png"))
    rep, _ = _run(mut)
    assert "U+0028" in rep["skipped"] and "U+0029" in rep["skipped"] and "U+0030" in rep["made"]


def test_period_and_comma():
    """. 와 , 가 만들어지고: 128x128, 마침표는 바닥선 위 작은 점, 쉼표는 점 + 아래로 내려온 꼬리."""
    rep, out = _run()
    S = CFG["spec"]
    for cp in ("U+002E", "U+002C"):
        assert cp in rep["made"], cp
    per, com = _img(out / "U+002E.png") < 128, _img(out / "U+002C.png") < 128
    assert per.shape == (S["canvas"], S["canvas"])
    ys = np.nonzero(per.any(axis=1))[0]
    assert abs(ys.max() + 1 - S["baseline_y"]) <= 2 and ys.max() - ys.min() < 0.2 * S["digit_height"]   # 작은 점이 바닥선에
    assert np.nonzero(com.any(axis=1))[0].max() + 1 > S["baseline_y"]                                  # 꼬리가 바닥선 아래로
    rep2, out2 = _run(lambda d: (d / "U+2212.png").unlink())
    assert "U+002E" in rep2["skipped"] and "U+002C" in rep2["skipped"]                                  # − 가 없으면 이 둘만 건너뜀


def test_progress_is_passed_to_caller_not_reported(capsys=None):
    """진행률은 콜백으로만 나가고(0 -> 100, 줄어들지 않음), 기호 코드가 상태를 직접 출력하지 않는다."""
    import io, contextlib
    got, buf = [], io.StringIO()
    with contextlib.redirect_stdout(buf):
        _run(on_progress=lambda p, m: got.append(p))
    pcts = [p for p in got]
    assert pcts[0] == 0 and pcts[-1] == 100 and pcts == sorted(pcts)
    assert "PREPROCESSING" not in buf.getvalue() and "GENERATING" not in buf.getvalue()


def test_job_fields_in_report():
    rep, out = _run(job_kw={"job_id": 16, "user_id": "u-1", "retry_of": 9})
    assert (rep["job_id"], rep["user_id"], rep["retry_of"]) == (16, "u-1", 9)
    assert all(__import__("re").fullmatch(r"U\+[0-9A-F]{4}", c) for c in rep["made"])    # BE 형식 U+XXXX


def test_fatal_errors_raise_symbol_error_with_reason():
    for mutate, key in ((lambda d: [f.unlink() for f in d.glob("U+*.png")], "하나도 없음"),):
        try:
            _run(mutate)
        except SymbolError as e:
            assert key in e.reason and e.stage == "PREPROCESSING" and "\n" not in e.reason
        else:
            raise AssertionError("SymbolError 가 안 올라옴")
    try:                                                         # 없는 칸 폴더
        generate_symbols(make_job(ROOT / "nope", ROOT / "x", cfg=CFG), CFG)
    except SymbolError as e:
        assert "칸 폴더" in e.reason
    else:
        raise AssertionError("SymbolError 가 안 올라옴")


def test_unexpected_error_is_wrapped():
    bad = type("IO", (), {"load_cells": staticmethod(lambda job: 1 / 0), "save_glyphs": None, "save_report": None})
    try:
        generate_symbols(make_job(SRC, ROOT / "x", cfg=CFG), CFG, io=bad)
    except SymbolError as e:
        assert "ZeroDivisionError" in e.reason and isinstance(e.cause, ZeroDivisionError)
    else:
        raise AssertionError("SymbolError 로 감싸지 않음")


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("통과", name)
