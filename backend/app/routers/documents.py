from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.errors import ApiError
from app.routers.folders import get_my_folder
from app.supabase_client import supabase

router = APIRouter()


# 0. 프론트가 보내는 JSON 모양 -> 이 모양 아니면 FastAPI가 알아서 400 에러
class Settings(BaseModel):
    fontId: int | None = None  # 아직 폰트 없을 수도 있어서 비워도 됨
    version: Literal["v1", "v2", "v3"] = "v1"
    background: Literal["blank", "lined", "grid"] = "blank"
    fontSize: int = Field(14, ge=8, le=72)  # ge = 이상, le = 이하
    lineHeight: float = Field(1.8, gt=0, le=5)
    letterSpacing: float = Field(0, ge=-5, le=20)


class DocumentBody(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    content: str = ""  # 수식은 $...$
    settings: Settings = Settings()


class NewDocumentBody(DocumentBody):
    folderId: int | None = None  # 폴더 안에서 새 문서 만들 때만


class MoveBody(BaseModel):
    folderId: int | None  # null이면 폴더에서 빼기


class FavoriteBody(BaseModel):
    favorite: bool  # true 즐겨찾기, false 해제


def get_my_document(document_id: int, user_id: str) -> dict:
    # 문서 하나 찾고 -> 없으면 404, 남의 거면 403
    result = supabase.table("documents").select("*").eq("id", document_id).execute()
    if not result.data:
        raise ApiError(404, "NOT_FOUND", "문서를 찾을 수 없어요")
    doc = result.data[0]
    if doc["user_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "내 문서가 아니에요")
    return doc


# 6. 문서 저장
@router.post("/documents", status_code=201)
def create_document(body: NewDocumentBody, user_id: str = Depends(get_current_user)):
    if body.folderId is not None:
        get_my_folder(body.folderId, user_id)
    result = (
        supabase.table("documents")
        .insert({
            "user_id": user_id,
            "title": body.title,
            "content": body.content,
            "settings": body.settings.model_dump(),  # Settings -> dict로 바꿔서 jsonb에 저장
            "folder_id": body.folderId,
        })
        .execute()
    )
    return {"documentId": result.data[0]["id"]}


# 7. 문서 목록 -> 내 문서만, 최근 수정 순
@router.get("/documents")
def list_documents(user_id: str = Depends(get_current_user)):
    result = (
        supabase.table("documents")
        .select("id, title, folder_id, is_favorite, updated_at")
        .eq("user_id", user_id)
        .order("updated_at", desc=True)
        .execute()
    )
    return [
        {"documentId": d["id"], "title": d["title"], "folderId": d["folder_id"],
         "favorite": d["is_favorite"], "updatedAt": d["updated_at"]}
        for d in result.data
    ]


# 8. 문서 상세
@router.get("/documents/{document_id}")
def get_document(document_id: int, user_id: str = Depends(get_current_user)):
    doc = get_my_document(document_id, user_id)
    return {
        "documentId": doc["id"],
        "title": doc["title"],
        "content": doc["content"],
        "settings": doc["settings"],
        "updatedAt": doc["updated_at"],
    }


# 9. 문서 수정 -> 통째로 바꿈 (PUT)
@router.put("/documents/{document_id}")
def update_document(document_id: int, body: DocumentBody, user_id: str = Depends(get_current_user)):
    get_my_document(document_id, user_id)  # 있는지 · 내 건지 먼저 확인
    supabase.table("documents").update({
        "title": body.title,
        "content": body.content,
        "settings": body.settings.model_dump(),
        "updated_at": datetime.now(timezone.utc).isoformat(),  # 수정 시각 직접 바꿔줘야 함
    }).eq("id", document_id).execute()
    return {"documentId": document_id}


# 9-1. 문서를 폴더에 넣기 · 빼기
@router.put("/documents/{document_id}/folder")
def move_document(document_id: int, body: MoveBody, user_id: str = Depends(get_current_user)):
    get_my_document(document_id, user_id)
    if body.folderId is not None:
        get_my_folder(body.folderId, user_id)
    supabase.table("documents").update({"folder_id": body.folderId}).eq("id", document_id).execute()
    return {"documentId": document_id, "folderId": body.folderId}


# 9-2. 즐겨찾기 켜기 · 끄기 -> 수정 시각은 안 바꿈 (목록 순서 그대로)
@router.put("/documents/{document_id}/favorite")
def set_favorite(document_id: int, body: FavoriteBody, user_id: str = Depends(get_current_user)):
    get_my_document(document_id, user_id)
    supabase.table("documents").update({"is_favorite": body.favorite}).eq("id", document_id).execute()
    return {"documentId": document_id, "favorite": body.favorite}


# 10. 문서 삭제 -> 204 (응답 본문 없음)
@router.delete("/documents/{document_id}", status_code=204)
def delete_document(document_id: int, user_id: str = Depends(get_current_user)):
    get_my_document(document_id, user_id)
    supabase.table("documents").delete().eq("id", document_id).execute()
    return Response(status_code=204)
