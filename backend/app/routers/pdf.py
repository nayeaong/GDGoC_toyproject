# PDF 만들기 -> 저장 안 하고 바로 파일로 돌려줌

from urllib.parse import quote

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.errors import ApiError
from app.pdf_maker import make_pdf
from app.routers.documents import Settings, get_my_document
from app.supabase_client import supabase

router = APIRouter()


class Header(BaseModel):  # 학과 · 학번 · 이름 -> 다 선택
    department: str | None = Field(None, max_length=30)
    studentId: str | None = Field(None, max_length=30)
    name: str | None = Field(None, max_length=30)


class PdfBody(BaseModel):
    # 둘 중 하나 : 저장된 문서 번호 or 지금 화면의 글 · 설정 그대로
    documentId: int | None = None
    title: str = "손글씨"
    content: str | None = None
    settings: Settings = Settings()
    header: Header | None = None  # 모든 장 오른쪽 위에 들어감


def load_font(user_id: str, job_id: int | None, version: str) -> bytes:
    # 내 폰트 파일 가져오기 -> fontId(=폰트 작업 번호) 없으면 가장 최근 폰트
    query = (supabase.table("fonts").select("file_path, job_id").eq("user_id", user_id)
             .eq("version", version).eq("status", "READY"))
    if job_id is not None:
        query = query.eq("job_id", job_id)
    rows = query.order("job_id", desc=True).limit(1).execute().data
    if not rows:
        raise ApiError(409, "FONT_NOT_READY", f"{version} 폰트가 아직 준비되지 않았어요")
    return supabase.storage.from_("fonts").download(rows[0]["file_path"])


# 11. PDF 만들기
@router.post("/pdf")
def create_pdf(body: PdfBody, user_id: str = Depends(get_current_user)):
    if body.documentId is not None:  # 저장된 문서로
        doc = get_my_document(body.documentId, user_id)
        title, content = doc["title"], doc["content"]
        settings = Settings(**doc["settings"])
    elif body.content is not None:   # 화면에 있는 그대로
        title, content, settings = body.title, body.content, body.settings
    else:
        raise ApiError(400, "INVALID_INPUT", "documentId나 content 중 하나는 보내주세요")

    font = load_font(user_id, settings.fontId, settings.version)
    try:
        pdf = make_pdf(content, settings.model_dump(), font,
                       body.header.model_dump() if body.header else None)
    except Exception:
        raise ApiError(500, "INTERNAL_ERROR", "PDF를 만들지 못했어요. 잠시 후 다시 시도해주세요")

    # 파일 이름 한글이라 인코딩해서 보냄
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f"attachment; filename=\"document.pdf\"; filename*=UTF-8''{quote(title)}.pdf",
    })
