"""Supabase 입출력. io_local.py 와 같은 함수 이름(load_cells / save_font / save_report)에 DB·상태 함수를 더한다.
순서는 BE 의 backend/tools/fake_ai.py 와 같다: 작업 가져가기(QUEUED 일 때만) -> 상태 갱신 -> 폰트 업로드 -> fonts v1 READY -> DONE.
font_jobs 는 status·progress·bad_cells·error_message 네 칸만 바꾼다 (나머지는 BE 담당).
주소·키는 코드에 넣지 않는다: 환경변수 SUPABASE_URL, SUPABASE_SECRET_KEY (.env 또는 Colab Secrets)."""
import os
from pathlib import Path

from common import io_local
from common.errors import JobError
from common.paths import load_pipeline

_client = None
_ALLOWED = {"status", "progress", "bad_cells", "error_message"}   # AI 가 바꿔도 되는 font_jobs 칸


def get_client():
    """Supabase 클라이언트(한 번만 만든다). .env 가 있으면 읽고, 키가 없으면 무엇이 없는지 알려 준다."""
    global _client
    if _client is None:
        try:
            from dotenv import load_dotenv
            load_dotenv()
        except ImportError:
            pass
        miss = [k for k in ("SUPABASE_URL", "SUPABASE_SECRET_KEY") if not os.environ.get(k)]
        if miss:
            raise JobError("환경변수 없음: " + ", ".join(miss) + " (.env.example 참고)", "SETUP")
        from supabase import create_client
        _client = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    return _client


def _cfg():
    return load_pipeline()["db"]


# ---------------------------------------------------------------- 작업 읽기·가져가기
def fetch_job(job_id):
    """font_jobs 행 하나를 읽는다 (읽기 전용). 없으면 JobError."""
    rows = get_client().table("font_jobs").select("*").eq("id", int(job_id)).execute().data
    if not rows:
        raise JobError(f"font_jobs {job_id}번 작업이 없음", "SETUP")
    return rows[0]


def next_queued():
    """QUEUED 작업 중 가장 오래된(번호가 작은) 것의 번호. 없으면 None."""
    rows = get_client().table("font_jobs").select("id").eq("status", "QUEUED").order("id").limit(1).execute().data
    return rows[0]["id"] if rows else None


def claim(job_id):
    """QUEUED 일 때만 PREPROCESSING 으로 바꿔 가져간다 (같은 작업을 둘이 잡는 것 방지). 가져갔으면 True."""
    taken = (get_client().table("font_jobs").update({"status": "PREPROCESSING", "progress": 0})
             .eq("id", int(job_id)).eq("status", "QUEUED").execute().data)
    return bool(taken)


def release(job_id):
    """내가 가져간(PREPROCESSING) 작업을 QUEUED 로 되돌린다 (--check-only 가 통과했을 때)."""
    get_client().table("font_jobs").update({"status": "QUEUED", "progress": 0}) \
        .eq("id", int(job_id)).eq("status", "PREPROCESSING").execute()


# ---------------------------------------------------------------- 칸 받기
def load_cells(job):
    """Storage cells/{jobId}/U+XXXX.png 를 job.cells_dir 로 내려받고 io_local 과 같은 형식으로 읽어 돌려준다."""
    bucket = get_client().storage.from_(_cfg()["buckets"]["cells"])
    dst = Path(job.cells_dir); dst.mkdir(parents=True, exist_ok=True)
    items = bucket.list(str(job.job_id), {"limit": 1000})
    names = [it["name"] for it in items if it["name"].startswith("U+") and it["name"].endswith(".png")]
    if not names:
        raise JobError(f"Storage cells/{job.job_id}/ 에 칸 이미지가 없음", "PREPROCESSING")
    for n in names:
        (dst / n).write_bytes(bucket.download(f"{job.job_id}/{n}"))
    return io_local.load_cells(job)


# ---------------------------------------------------------------- 상태 기록
def write_status(job, status, progress, error=None, bad_cells=None):
    """font_jobs 의 status·progress(·error_message·bad_cells) 만 갱신한다. status.set_sink() 에 끼우는 함수."""
    vals = {"status": status, "progress": int(progress)}
    if error is not None:
        vals["error_message"] = str(error).replace("\n", " ")[:200]
    if bad_cells is not None:
        vals["bad_cells"] = bad_cells
    assert set(vals) <= _ALLOWED
    get_client().table("font_jobs").update(vals).eq("id", int(job.job_id)).execute()


# ---------------------------------------------------------------- 결과 올리기
def save_font(job, ttf_path):
    """fonts/{user_id}/{jobId}_v1.ttf 업로드 후 fonts 표의 (job_id, version=v1) 행을 READY + file_path 로 바꾼다.
    행은 BE 가 미리 만들어 두므로 새로 추가하지 않는다. 돌려주는 값: Storage 경로."""
    c, cfg = get_client(), _cfg()
    path = f"{job.user_id}/{job.job_id}_v1.ttf"
    c.storage.from_(cfg["buckets"]["fonts"]).upload(path, Path(ttf_path).read_bytes(), {"content-type": "font/ttf", "upsert": "true"})
    done = (c.table("fonts").update({"status": "READY", "file_path": path})
            .eq("job_id", int(job.job_id)).eq("version", cfg["font_version"]).execute().data)
    if not done:
        raise JobError(f"fonts 표에 job_id={job.job_id}, version={cfg['font_version']} 행이 없음", "UPLOAD")
    return path


def mark_font_failed(job):
    """실패했을 때 fonts v1 행을 FAILED 로 바꾼다."""
    cfg = _cfg()
    get_client().table("fonts").update({"status": "FAILED"}).eq("job_id", int(job.job_id)).eq("version", cfg["font_version"]).execute()


def save_report(job, report, name=None):
    """reports/{jobId}.json 업로드."""
    import json
    get_client().storage.from_(_cfg()["buckets"]["reports"]).upload(
        f"{job.job_id}.json", json.dumps(report, ensure_ascii=False, indent=1).encode("utf-8"),
        {"content-type": "application/json", "upsert": "true"})
