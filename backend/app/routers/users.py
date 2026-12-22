# 내 정보 -> 구글 로그인한 사용자 이름 · 이메일 · 프로필 사진

from fastapi import APIRouter, Depends

from app.auth import get_current_user
from app.supabase_client import supabase

router = APIRouter()


# 1. 내 정보
@router.get("/users/me")
def get_me(user_id: str = Depends(get_current_user)):
    user = supabase.auth.admin.get_user_by_id(user_id).user
    meta = user.user_metadata or {}  # 구글이 준 정보
    return {
        "userId": user.id,
        "email": user.email,
        "name": meta.get("full_name") or meta.get("name"),
        "profileImage": meta.get("avatar_url") or meta.get("picture"),
    }
