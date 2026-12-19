"""run_job.py 흐름 시험: 가짜 Supabase 로 DB 호출 순서·상태·진행률을 확인한다 (실제 DB·모델·네트워크 없음).
실행: python tests/test_run_job.py"""
import os
import sys
import tempfile
import types
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["AI_WORK_DIR"] = tempfile.mkdtemp()      # 작업 폴더를 임시 폴더로

import run_job
from common import io_supabase, status


def png(v=0):
    a = np.full((60, 60), 255, np.uint8); a[10:50, 28:32] = v
    return cv2.imencode(".png", a)[1].tobytes()


class Q:
    def __init__(s, db, name): s.db, s.name, s.kind, s.vals, s.f = db, name, "select", None, []
    def select(s, *a, **k): return s
    def update(s, v): s.kind, s.vals = "update", v; return s
    def eq(s, k, v): s.f.append((k, v)); return s
    def order(s, *a, **k): return s
    def limit(s, n): return s
    def execute(s):
        rows = [r for r in s.db.tables[s.name] if all(r.get(k) == v for k, v in s.f)]
        if s.kind == "update":
            for r in rows: r.update(s.vals)
            s.db.writes.append((s.name, dict(s.vals)))
        return types.SimpleNamespace(data=[dict(r) for r in rows])


class Bucket:
    def __init__(s, db, b): s.db, s.b = db, b
    def list(s, prefix, opts=None): return [{"name": k.split("/", 1)[1]} for k in s.db.files.get(s.b, {}) if k.startswith(prefix + "/")]
    def download(s, path): return s.db.files[s.b][path]
    def upload(s, path, data, opts=None): s.db.files.setdefault(s.b, {})[path] = data; s.db.writes.append(("storage:" + s.b, path))


class FakeDB:
    def __init__(s, status_="QUEUED", retry_of=15):
        s.tables = {"font_jobs": [{"id": 16, "user_id": "u1", "status": status_, "progress": 0, "retry_of": retry_of, "bad_cells": [], "error_message": None}],
                    "fonts": [{"job_id": 16, "user_id": "u1", "version": "v1", "status": "PENDING", "file_path": None}]}
        s.files = {"cells": {"16/U+AC00.png": png(), "16/U+0031.png": png(), "16/not_a_cell.txt": b"x"}}
        s.writes = []
        s.storage = types.SimpleNamespace(from_=lambda b: Bucket(s, b))
    def table(s, n): return Q(s, n)
    def job(s): return s.tables["font_jobs"][0]
    def font(s): return s.tables["fonts"][0]


def install(db, fail_at=None, bad=None):
    """가짜 DB 와 무거운 단계(기호·한글·.ttf)를 가벼운 대역으로 바꾼다."""
    io_supabase._client = db
    status.set_sink(None)
    def sym(job, sdir, prog):
        prog.at("PREPROCESSING", "symbols", 0.5); prog.at("PREPROCESSING", "symbols", 1.0); return {"made": ["U+0031"]}
    def han(job, hdir, prog):
        prog.at("PREPROCESSING", "hangul", 0.0); prog.at("GENERATING", "hangul", 0.5)
        if fail_at == "hangul": raise RuntimeError("boom 한글 생성 실패")
        prog.at("GENERATING", "hangul", 1.0); return {"glyphs_total": 1}
    def ttf(hdir, sdir, path): Path(path).parent.mkdir(parents=True, exist_ok=True); Path(path).write_bytes(b"TTF"); return Path(path)
    run_job.do_symbols, run_job.do_hangul, run_job.do_ttf = sym, han, ttf
    run_job.validate_cells = lambda job, cells: bad or []


def job_writes(db): return [v for t, v in db.writes if t == "font_jobs"]


def test_success_flow():
    db = FakeDB(); install(db)
    assert run_job.main(["--job", "16", "--yes"]) == 0
    w = job_writes(db)
    assert w[0]["status"] == "PREPROCESSING"                                   # 가져가기가 첫 쓰기
    prog = [x["progress"] for x in w]
    assert prog == sorted(prog), prog                                          # 진행률이 뒤로 가지 않는다
    assert [x["status"] for x in w].count("DONE") == 1 and w[-1] == {"status": "DONE", "progress": 100}
    assert all(x["progress"] < 100 for x in w[:-1])                            # 100 은 DONE 만
    assert db.font() == {"job_id": 16, "user_id": "u1", "version": "v1", "status": "READY", "file_path": "u1/16_v1.ttf"}
    assert "u1/16_v1.ttf" in db.files["fonts"] and "16.json" in db.files["reports"]
    assert set().union(*[set(x) for x in w]) <= {"status", "progress", "bad_cells", "error_message"}   # 허용된 칸만


def test_failure_records_failed():
    db = FakeDB(); install(db, fail_at="hangul")
    assert run_job.main(["--job", "16", "--yes"]) == 1
    w = job_writes(db)
    assert w[-1]["status"] == "FAILED" and "boom" in w[-1]["error_message"] and "\n" not in w[-1]["error_message"]
    assert db.font()["status"] == "FAILED" and not any(x["status"] == "DONE" for x in w)


def test_dry_run_writes_nothing():
    db = FakeDB(); install(db)
    assert run_job.main(["--job", "16", "--dry-run"]) == 0
    assert db.writes == [] and db.job()["status"] == "QUEUED" and db.font()["status"] == "PENDING"
    assert (Path(os.environ["AI_WORK_DIR"]) / "16" / "out" / "16_v1.ttf").exists()          # 로컬에는 결과가 있다


def test_not_queued_is_not_touched():
    db = FakeDB("PREPROCESSING"); install(db)
    assert run_job.main(["--job", "16", "--yes"]) == 1 and db.writes == []


def test_first_time_job_runs_without_check_model():
    db = FakeDB(retry_of=None); install(db)
    assert run_job.main(["--job", "16", "--yes"]) == 0 and db.job()["status"] == "DONE"   # 검사 모델 없어도 끝까지


def test_retry_of_skips_real_check():
    """진짜 validate_cells: retry_of 가 있으면 검사 모델을 부르지 않고 [] (바로 생성), 없으면 검사 자리를 지난다."""
    from common import validate
    j = types.SimpleNamespace(retry_of=15)
    assert validate.validate_cells(j, {"U+AC00": 1}) == []
    called = []
    run_job.validate_cells = lambda job, c: called.append(1) or []     # 처음 쓴 작업은 검사 함수가 불린다
    db = FakeDB(retry_of=None); install(db); run_job.validate_cells = lambda job, c: called.append(1) or []
    run_job.main(["--job", "16", "--yes"]); assert called


def test_timing_is_printed_and_reported(capsys=None):
    import io, contextlib, json
    db = FakeDB(); install(db); buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        run_job.main(["--job", "16", "--yes"])
    assert "단계별 시간(초)" in buf.getvalue() and "전체" in buf.getvalue()
    rep = json.loads(db.files["reports"]["16.json"]); assert "전체" in rep["seconds"]


def test_check_only_bad_cells_needs_rewrite():
    db = FakeDB(retry_of=None); install(db, bad=[{"codepoint": "U+B9CE", "reason": "faint"}])
    assert run_job.main(["--job", "16", "--check-only", "--yes"]) == 0
    assert db.job()["status"] == "NEEDS_REWRITE" and db.job()["bad_cells"] == [{"codepoint": "U+B9CE", "reason": "faint"}]
    assert "fonts" not in db.files and db.font()["status"] == "PENDING"       # 생성·업로드 없음


def test_check_only_pass_returns_to_queued():
    db = FakeDB(retry_of=None); install(db)
    assert run_job.main(["--job", "16", "--check-only", "--yes"]) == 0
    assert db.job()["status"] == "QUEUED" and "fonts" not in db.files


def test_status_rejects_unknown_value():
    try:
        status.report_status(types.SimpleNamespace(job_id=1), "GENERATNG", 5)
    except AssertionError:
        return
    raise AssertionError("오타 상태가 통과함")


if __name__ == "__main__":
    for n, f in list(globals().items()):
        if n.startswith("test_"):
            f(); print("통과", n)
