"""상태 보고. 이름·값은 BE DB 제약(backend/sql/02_ai_connect.sql font_jobs_status_check)의 8개와 같다.
기본은 콘솔 출력이고, run_job.py 가 set_sink() 로 Supabase 기록을 붙인다 (font_jobs 의 status·progress·error_message·bad_cells 만)."""
STATUSES = ("CROPPING", "QUEUED", "PREPROCESSING", "NEEDS_REWRITE", "GENERATING", "BUILDING_FONT", "DONE", "FAILED")
_sink = None


def set_sink(fn):
    """fn(job, status, progress, error, bad_cells) 를 report_status 가 부를 때마다 함께 호출한다. None 이면 콘솔만."""
    global _sink
    _sink = fn


def report_status(job, status, progress, error=None, bad_cells=None):
    """작업 상태·진행률(0~100)을 보고한다. 허용되지 않은 status 는 DB 가 막기 전에 여기서 막는다."""
    assert status in STATUSES, f"허용되지 않은 status: {status}"
    print(f"[{job.job_id}] {status} {progress:3d}%" + (f" error={error}" if error else "") + (f" bad_cells={len(bad_cells)}개" if bad_cells else ""), flush=True)
    if _sink:
        _sink(job, status, progress, error, bad_cells)
