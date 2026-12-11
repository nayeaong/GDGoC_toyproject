# 폰트 만들기 작업 -> 백은 칸 이미지 올리고 QUEUED까지, 그 뒤 상태는 AI가 DB에 직접 씀

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel

from app.auth import get_current_user
from app.cropper import CropError, crop_cells, load_spec
from app.errors import ApiError
from app.supabase_client import supabase

router = APIRouter()

WORKING = {"PREPROCESSING", "GENERATING", "BUILDING_FONT"}  # AI가 일하는 중인 상태
TIMEOUT = timedelta(minutes=60)       # AI가 60분 동안 진행 없으면 실패 처리
QUEUE_SLOW = timedelta(minutes=5)     # QUEUED 5분 넘으면 "대기 중" 안내 (Colab 꺼져 있을 수 있음)


class FontJobBody(BaseModel):
    sampleId: int


def get_my_job(job_id: int, user_id: str) -> dict:
    # 작업 하나 찾고 -> 없으면 404, 남의 거면 403
    result = supabase.table("font_jobs").select("*").eq("id", job_id).execute()
    if not result.data:
        raise ApiError(404, "NOT_FOUND", "작업을 찾을 수 없어요")
    job = result.data[0]
    if job["user_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "내 작업이 아니에요")
    return job


def upload_cells(job_id: int, cells: dict[str, bytes]):
    # 칸 이미지들 -> cells/{jobId}/U+AC00.png
    # (동시에 올리면 연결이 꼬여서 에러남 -> 하나씩)
    bucket = supabase.storage.from_("cells")
    for codepoint, data in cells.items():
        bucket.upload(f"{job_id}/{codepoint}.png", data, {"content-type": "image/png", "upsert": "true"})


def new_job(user_id: str, sample_id: int, retry_of: int | None = None) -> int:
    # 작업 행 + 폰트 v1~v3 빈 행 만들기 (AI는 fonts 행을 READY로 바꾸기만 하면 됨)
    job = supabase.table("font_jobs").insert({
        "user_id": user_id, "sample_id": sample_id, "status": "CROPPING", "retry_of": retry_of,
    }).execute().data[0]
    supabase.table("fonts").insert([
        {"job_id": job["id"], "user_id": user_id, "version": v, "status": "PENDING"}
        for v in ("v1", "v2", "v3")
    ]).execute()
    return job["id"]


def queue(job_id: int):
    # 칸 다 올라간 뒤에만 QUEUED -> 이때부터 AI가 집어감
    supabase.table("font_jobs").update({
        "status": "QUEUED", "cells_path": f"{job_id}/",
    }).eq("id", job_id).execute()


def fail(job_id: int, message: str):
    supabase.table("font_jobs").update({"status": "FAILED", "error_message": message}).eq("id", job_id).execute()


# 3. 폰트 만들기 요청 -> 사진 펴고 칸 잘라서 AI 대기열에 올림
@router.post("/font-jobs", status_code=201)
def create_font_job(body: FontJobBody, user_id: str = Depends(get_current_user)):
    found = supabase.table("samples").select("*").eq("id", body.sampleId).execute().data
    if not found:
        raise ApiError(404, "NOT_FOUND", "사진을 찾을 수 없어요")
    sample = found[0]
    if sample["user_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "내 사진이 아니에요")

    job_id = new_job(user_id, sample["id"])
    try:
        photo = supabase.storage.from_("samples").download(sample["file_path"])
        cells = crop_cells(photo, load_spec(sample.get("template_version", 1)))
    except CropError as e:  # 마커 못 찾음 -> 다시 찍어야 함
        fail(job_id, str(e))
        raise ApiError(400, "INVALID_INPUT", str(e))

    upload_cells(job_id, cells)
    queue(job_id)
    return {"jobId": job_id, "status": "QUEUED"}


# 4. 작업 상태 확인 -> 프론트가 몇 초마다 물어봄
@router.get("/font-jobs/{job_id}")
def get_font_job(job_id: int, user_id: str = Depends(get_current_user)):
    job = get_my_job(job_id, user_id)
    status = job["status"]
    since = datetime.now(timezone.utc) - datetime.fromisoformat(job["updated_at"])

    # AI가 60분 동안 진행 없음 -> 실패로 바꿈
    if status in WORKING and since > TIMEOUT:
        fail(job_id, "시간이 너무 오래 걸려서 멈췄어요. 다시 시도해주세요")
        job = get_my_job(job_id, user_id)
        status = job["status"]

    return {
        "jobId": job["id"],
        "status": status,
        "progress": job["progress"],
        "badCells": job["bad_cells"],                              # NEEDS_REWRITE일 때 다시 쓸 칸
        "errorMessage": job["error_message"],
        "waiting": status == "QUEUED" and since > QUEUE_SLOW,      # true면 "생성 대기 중" 안내
    }


# 4-1. 불량 칸만 다시 보내기 -> 새 작업으로 (정상 칸은 원래 작업에서 복사)
@router.post("/font-jobs/{job_id}/rewrite", status_code=201)
def rewrite_cells(job_id: int, files: list[UploadFile] = File(...), user_id: str = Depends(get_current_user)):
    old = get_my_job(job_id, user_id)
    if old["status"] != "NEEDS_REWRITE":
        raise ApiError(400, "INVALID_INPUT", "다시 쓸 칸이 없는 작업이에요")

    bad = {c["codepoint"] for c in old["bad_cells"]}
    new_cells = {}
    for f in files:  # 파일 이름 = 칸 이름 (U+AC00.png)
        codepoint = (f.filename or "").removesuffix(".png")
        if codepoint not in bad:
            raise ApiError(400, "INVALID_INPUT", f"{f.filename}은 다시 쓸 칸이 아니에요")
        if f.content_type != "image/png":
            raise ApiError(400, "INVALID_INPUT", "png 이미지만 올릴 수 있어요")
        new_cells[codepoint] = f.file.read()
    if set(new_cells) != bad:
        raise ApiError(400, "INVALID_INPUT", f"다시 쓸 칸 {len(bad)}개를 전부 보내주세요")

    new_id = new_job(user_id, old["sample_id"], retry_of=job_id)
    # 정상 칸 복사 + 다시 쓴 칸 올리기
    bucket = supabase.storage.from_("cells")
    for item in bucket.list(str(job_id), {"limit": 1000}):
        codepoint = item["name"].removesuffix(".png")
        if item["name"].startswith("U+") and codepoint not in bad:  # 칸 이미지만 (빈 폴더 표시 파일 등 제외)
            bucket.copy(f"{job_id}/{item['name']}", f"{new_id}/{item['name']}")
    upload_cells(new_id, new_cells)
    queue(new_id)
    return {"jobId": new_id, "status": "QUEUED"}
