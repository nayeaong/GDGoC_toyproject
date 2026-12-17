# 폴더 -> 문서 정리용 (폴더 안에 폴더는 X)

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.errors import ApiError
from app.supabase_client import supabase

router = APIRouter()


class FolderBody(BaseModel):
    name: str = Field(min_length=1, max_length=30)


def get_my_folder(folder_id: int, user_id: str) -> dict:
    # 폴더 하나 찾고 -> 없으면 404, 남의 거면 403
    result = supabase.table("folders").select("*").eq("id", folder_id).execute()
    if not result.data:
        raise ApiError(404, "NOT_FOUND", "폴더를 찾을 수 없어요")
    folder = result.data[0]
    if folder["user_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "내 폴더가 아니에요")
    return folder


# 12. 폴더 목록 -> 만든 순
@router.get("/folders")
def list_folders(user_id: str = Depends(get_current_user)):
    result = supabase.table("folders").select("id, name").eq("user_id", user_id).order("id").execute()
    return [{"folderId": f["id"], "name": f["name"]} for f in result.data]


# 13. 폴더 만들기
@router.post("/folders", status_code=201)
def create_folder(body: FolderBody, user_id: str = Depends(get_current_user)):
    result = supabase.table("folders").insert({"user_id": user_id, "name": body.name}).execute()
    return {"folderId": result.data[0]["id"]}


# 14. 폴더 이름 바꾸기
@router.put("/folders/{folder_id}")
def rename_folder(folder_id: int, body: FolderBody, user_id: str = Depends(get_current_user)):
    get_my_folder(folder_id, user_id)
    supabase.table("folders").update({"name": body.name}).eq("id", folder_id).execute()
    return {"folderId": folder_id}


# 15. 폴더 삭제 -> 안에 있던 문서는 안 지워짐 (폴더 없음으로 바뀜)
@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(folder_id: int, user_id: str = Depends(get_current_user)):
    get_my_folder(folder_id, user_id)
    supabase.table("folders").delete().eq("id", folder_id).execute()
    return Response(status_code=204)
