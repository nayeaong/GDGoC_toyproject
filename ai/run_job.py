"""작업 하나를 끝까지 처리한다: 칸 받기 -> (불량 칸 검사) -> 기호 -> 한글 -> .ttf(한글+기호) -> 저장.
진행률과 FAILED 기록은 이 파일에서만 관리한다 (기호·한글 코드는 자기 구간 안에서만 알린다).

  python run_job.py --cells <칸 폴더> [--job-id 99]    로컬 폴더로 실행 (DB·네트워크 없음)
  python run_job.py --job 16 --dry-run                 Storage 에서 칸만 받아 로컬에서 끝까지 (DB·Storage 에 아무것도 안 씀)
  python run_job.py --job 16                           실제 처리 + 업로드 + 상태 기록 (실행 전 확인을 받는다)
  python run_job.py --job 17 --check-only              불량 칸 검사 단계에서 멈춤
  python run_job.py --watch                            QUEUED 작업을 오래된 순으로 계속 처리 (Colab 용)
"""
import argparse
import sys
import time
import traceback
from dataclasses import replace
from pathlib import Path

AI_ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(AI_ROOT))

from common import io_local, status
from common.errors import JobError
from common.job import Job
from common.paths import load_paths, load_pipeline
from common.status import report_status, set_sink
from common.validate import validate_cells

HANGUL = (0xAC00, 0xD7A3)


class Progress:
    """전체 진행률을 한 곳에서 관리한다: 뒤로 가지 않고, 100 은 done() 만 보고하며, 같은 값은 DB 에 다시 쓰지 않는다."""

    def __init__(self, job, cfg):
        self.job, self.seg, self.min_gap = job, cfg["progress"], cfg["db_write_min_interval_sec"]
        self.pct, self.status, self.t = -1, None, 0.0

    def at(self, st, segment, frac=0.0):
        """segment('symbols'|'hangul'|'ttf') 구간의 frac(0~1) 지점을 st 상태로 보고한다."""
        lo, hi = self.seg[segment]
        pct = min(99, max(self.pct, int(lo + (hi - lo) * min(max(frac, 0.0), 1.0))))
        now = time.time()
        if (st, pct) == (self.status, self.pct) or (st == self.status and now - self.t < self.min_gap):
            return
        self.pct, self.status, self.t = pct, st, now
        report_status(self.job, st, pct)

    def done(self):
        """DONE 100% 를 한 번만 보고한다 (.ttf 저장까지 끝났을 때)."""
        report_status(self.job, "DONE", 100)


# ---------------------------------------------------------------- 단계 (시험에서 바꿔 끼울 수 있게 함수로 분리)
def do_symbols(job, sdir, prog):
    """기호 생성 (signal 코드의 generate_symbols). 진행률은 기호 구간 안에서만 보고한다."""
    from symbols.run_symbols import generate_symbols
    return generate_symbols(replace(job, out_dir=sdir), on_progress=lambda p, m: prog.at("PREPROCESSING", "symbols", p / 100))


_GEN = None


def get_generator():
    """DM-Font 모델은 프로세스에서 한 번만 불러온다 (--watch 로 여러 작업을 처리할 때 재사용). 작업마다 메모리 리셋은 generate() 안에서 한다."""
    global _GEN
    if _GEN is None:
        from hangul.generate import DMFontGenerator, load_config
        try:
            _GEN = DMFontGenerator(load_config())
        except FileNotFoundError as e:
            raise JobError(str(e), "GENERATING", e) from e
    return _GEN


def do_hangul(job, hdir, prog):
    """한글 생성 (DM-Font). 전처리는 PREPROCESSING, 생성은 GENERATING 으로 보고한다."""
    from hangul import run_hangul
    from hangul.generate import load_config
    return run_hangul.run(replace(job, out_dir=hdir), load_config(), gen=get_generator(), build_font=False,
                          on_progress=lambda st, f: prog.at(st, "hangul", f))


def do_ttf(hdir, sdir, ttf_path):
    """한글 글자 폴더 + 기호 글자 폴더 -> .ttf."""
    from font.build_ttf import build
    from hangul.generate import load_config
    return build(hdir / "glyphs", ttf_path, load_config(), symbols_dir=sdir, family=f"Handwriting-{ttf_path.stem.split('_')[0]}")


# ---------------------------------------------------------------- 작업 하나
def process(job, db, args, cfg):
    """작업 하나를 처리하고 종료 코드(0 성공/정상 중단, 1 실패)를 돌려준다. db=None 이면 DB·Storage 에 쓰지 않는다(로컬·dry-run).
    어느 단계에서 오류가 나도 여기서 FAILED + error_message 를 남기고 fonts v1 도 FAILED 로 바꾼다."""
    prog, T, t_all = Progress(job, cfg), {}, time.time()
    stage, out = "SETUP", Path(job.out_dir)
    work = out.parent
    sdir, hdir = work / "symbols", work / "hangul"
    try:
        # 1. 칸 받기
        stage, t = "PREPROCESSING", time.time()
        prog.at("PREPROCESSING", "symbols", 0.0)
        cells = (db or io_local).load_cells(job)
        T["칸 받기"] = time.time() - t
        hcells = {k: v for k, v in cells.items() if HANGUL[0] <= int(k[2:], 16) <= HANGUL[1]}
        print(f"칸 {len(cells)}개 (한글 {len(hcells)}개)")

        # 2. 불량 칸 검사 (채현님 모델 자리). retry_of 가 있으면 건너뛴다
        t = time.time()
        if job.retry_of is not None:
            print(f"retry_of={job.retry_of} -> 불량 칸 검사 건너뜀")
        elif not cfg["check"]["model_connected"]:
            print("검사 모델 미연결 -> 불량 칸 검사 없이 진행")
        bad = validate_cells(job, hcells)
        T["검사"] = time.time() - t
        if bad:
            print(f"불량 칸 {len(bad)}개 -> NEEDS_REWRITE:", bad)
            if db:
                report_status(job, "NEEDS_REWRITE", 20, bad_cells=bad)
            return 0
        if args.check_only:
            print("검사 통과" + ("" if cfg["check"]["model_connected"] else " (검사 모델이 아직 연결되지 않아 실제로는 검사하지 않음)"))
            if db:
                db_release(db, job)
            return 0

        # 3~5. 기호 -> 한글 -> .ttf
        stage, t = "PREPROCESSING", time.time()
        sreport = do_symbols(job, sdir, prog)
        T["기호 생성"] = time.time() - t
        stage, t = "GENERATING", time.time()
        hreport = do_hangul(job, hdir, prog)
        T["한글 생성"] = time.time() - t
        stage, t = "BUILDING_FONT", time.time()
        prog.at("BUILDING_FONT", "ttf", 0.0)
        ttf = do_ttf(hdir, sdir, out / f"{job.job_id}_v1.ttf")
        prog.at("BUILDING_FONT", "ttf", 0.5)
        T[".ttf"] = time.time() - t

        # 6. 저장 (DB 모드: 업로드 + fonts v1 READY)
        stage, t = "UPLOAD", time.time()
        saver = db or io_local
        font_path = saver.save_font(job, ttf)
        prog.at("BUILDING_FONT", "ttf", 0.8)
        T["저장·업로드"] = time.time() - t
        T["전체"] = time.time() - t_all
        report = {"job_id": job.job_id, "user_id": job.user_id, "retry_of": job.retry_of, "ttf": str(font_path),
                  "seconds": {k: round(v, 2) for k, v in T.items()}, "symbols": sreport, "hangul": hreport}
        saver.save_report(job, report)
        if db:
            io_local.save_report(job, report)      # 로컬 사본도 남긴다
        prog.done()
        print("단계별 시간(초):", {k: round(v, 1) for k, v in T.items()})
        return 0
    except Exception as e:
        reason = e.reason if isinstance(e, JobError) or hasattr(e, "reason") else f"{stage} 오류: {type(e).__name__}: {e}"
        print(f"실패({stage}): {reason}", file=sys.stderr)
        traceback.print_exc()
        if db:
            fail(db, job, prog.pct, reason)
        return 1


def db_release(db, job):
    """검사만 하고 멈출 때 가져간 작업을 QUEUED 로 되돌린다."""
    db.release(job.job_id)
    print(f"[{job.job_id}] QUEUED 로 되돌림")


def fail(db, job, pct, reason):
    """FAILED + error_message(한 줄)를 남기고 fonts v1 도 FAILED 로. 기록 자체가 실패해도 원래 오류를 가리지 않는다."""
    try:
        report_status(job, "FAILED", max(pct, 0), error=reason)
        db.mark_font_failed(job)
    except Exception as e2:
        print(f"FAILED 기록 중 오류: {e2}", file=sys.stderr)


# ---------------------------------------------------------------- 실행 모드
def make_job_from_db(db, job_id, paths):
    """DB 행으로 Job 을 만든다 (cells_dir, out_dir 은 work/{jobId}/ 아래)."""
    row = db.fetch_job(job_id)
    work = paths["work_dir"] / str(row["id"])
    return Job(job_id=int(row["id"]), user_id=row["user_id"], retry_of=row.get("retry_of"),
               cells_dir=work / "cells", out_dir=work / "out"), row


def confirm(msg, yes):
    """실제 DB 를 바꾸기 전에 확인을 받는다. --yes 면 건너뜀."""
    if yes:
        return True
    return input(f"{msg} 계속할까요? [y/N] ").strip().lower() in ("y", "yes")


def run_one(job_id, args, cfg, paths):
    """DB 작업 하나: dry-run 이면 읽기만, 아니면 가져가서 처리한다."""
    from common import io_supabase as db
    job, row = make_job_from_db(db, job_id, paths)
    print(f"작업 {job_id}: 상태 {row['status']}, user {job.user_id}, retry_of {job.retry_of}")
    if args.dry_run:
        print("[dry-run] DB·Storage 에 아무것도 쓰지 않습니다 (칸은 읽기만).")
        return process(job, None, args, cfg) if _load_to_local(db, job) else 1
    if row["status"] != "QUEUED":
        print(f"QUEUED 상태가 아니라서 처리하지 않습니다 (지금: {row['status']}).")
        return 1
    if not confirm(f"작업 {job_id}번의 DB 상태를 바꿉니다.", args.yes):
        print("취소했습니다."); return 0
    if not db.claim(job_id):
        print("QUEUED 상태가 아니라서 못 가져갔습니다."); return 1
    set_sink(db.write_status)
    return process(job, db, args, cfg)


def _load_to_local(db, job):
    """dry-run: Storage 에서 칸만 내려받아 cells_dir 에 저장한다 (읽기 전용). 성공하면 True."""
    try:
        db.load_cells(job)
        return True
    except JobError as e:
        print(f"실패: {e.reason}", file=sys.stderr)
        return False


def watch(args, cfg, paths):
    """QUEUED 작업을 오래된 순으로 interval 마다 찾아 처리한다 (Ctrl+C 로 끝)."""
    from common import io_supabase as db
    if not confirm("QUEUED 작업을 계속 찾아 실제로 처리합니다 (DB 상태가 바뀝니다).", args.yes):
        return 0
    print(f"감시 시작 ({cfg['watch']['interval_sec']}초 간격). Ctrl+C 로 끝냅니다.")
    while True:
        try:
            jid = db.next_queued()
            if jid is None:
                time.sleep(cfg["watch"]["interval_sec"]); continue
            args.yes = True
            run_one(jid, args, cfg, paths)
        except KeyboardInterrupt:
            print("감시를 끝냅니다."); return 0
        except Exception as e:  # 감시 루프는 죽지 않는다
            print(f"감시 중 오류(계속함): {e}", file=sys.stderr); time.sleep(cfg["watch"]["interval_sec"])


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--job", type=int, help="font_jobs.id (Supabase 모드)")
    ap.add_argument("--cells", type=Path, help="로컬 칸 폴더 (DB 없이 실행)")
    ap.add_argument("--job-id", default="local", help="로컬 실행 때 쓸 작업 이름")
    ap.add_argument("--dry-run", action="store_true", help="칸만 받고 DB·Storage 에 쓰지 않음")
    ap.add_argument("--check-only", action="store_true", help="불량 칸 검사 단계에서 멈춤")
    ap.add_argument("--watch", action="store_true", help="QUEUED 작업을 계속 처리")
    ap.add_argument("--yes", action="store_true", help="확인 질문 건너뛰기")
    args = ap.parse_args(argv)
    cfg, paths = load_pipeline(), load_paths()
    if args.watch:
        return watch(args, cfg, paths)
    if args.job is not None:
        return run_one(args.job, args, cfg, paths)
    if args.cells:
        work = paths["work_dir"] / str(args.job_id)
        return process(Job(args.job_id, args.cells, work / "out"), None, args, cfg)
    ap.error("--job, --cells, --watch 중 하나가 필요합니다")


if __name__ == "__main__":
    sys.exit(main())
