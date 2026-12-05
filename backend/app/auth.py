import os

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.errors import ApiError
from app.supabase_client import supabase

# "Authorization: Bearer 토큰" 꺼내주는 FastAPI 도구 -> /docs에 Authorize 버튼 생김
bearer = HTTPBearer(auto_error=False)  # 토큰 없을 때 에러는 우리 형식으로 내려고 False


def get_current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer)) -> str:
    # 요청 토큰으로 user_id 확인

    # 개발용 -> 구글 로그인 붙기 전까지 .env의 DEV_USER_ID로 테스트 (배포할 땐 꼭 빼기!!)
    dev_user_id = os.getenv("DEV_USER_ID")
    if dev_user_id:
        return dev_user_id

    if cred is None:  # 토큰 없음 or Bearer 형식 아님
        raise ApiError(401, "UNAUTHORIZED", "로그인이 필요해요")

    token = cred.credentials  # "Bearer " 뗀 토큰만
    try:
        result = supabase.auth.get_user(token)  # supabase에 토큰 확인 요청
    except Exception:
        raise ApiError(401, "UNAUTHORIZED", "토큰이 없거나 만료됐어요")

    return result.user.id
