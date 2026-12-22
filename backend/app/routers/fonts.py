# 내 폰트 가져오기 -> 버전별 다운로드 주소(1시간짜리) 내려줌

from fastapi import APIRouter, Depends

from app.auth import get_current_user
from app.errors import ApiError
from app.supabase_client import supabase

router = APIRouter()

URL_SECONDS = 3600  # 주소 유효 시간 1시간 -> 지나면 다시 불러야 함


# 5. 폰트 가져오기 -> jobId 없으면 내 가장 최근 폰트
@router.get("/fonts")
def get_fonts(jobId: int | None = None, user_id: str = Depends(get_current_user)):
    query = supabase.table("fonts").select("*").eq("user_id", user_id)
    if jobId is not None:
        query = query.eq("job_id", jobId)
    else:
        # 최근 작업 중에 READY 폰트가 하나라도 있는 작업
        ready = (supabase.table("fonts").select("job_id").eq("user_id", user_id)
                 .eq("status", "READY").order("job_id", desc=True).limit(1).execute().data)
        if not ready:
            raise ApiError(404, "NOT_FOUND", "아직 만든 폰트가 없어요")
        query = query.eq("job_id", ready[0]["job_id"])

    rows = query.order("version").execute().data
    if not rows:
        raise ApiError(404, "NOT_FOUND", "폰트를 찾을 수 없어요")

    versions = []
    for r in rows:
        url = None
        if r["status"] == "READY" and r["file_path"]:  # 다 만들어진 버전만 주소 줌
            signed = supabase.storage.from_("fonts").create_signed_url(r["file_path"], URL_SECONDS)
            url = signed.get("signedURL") or signed.get("signedUrl")
        versions.append({"version": r["version"], "status": r["status"], "url": url})

    return {"jobId": rows[0]["job_id"], "versions": versions}
