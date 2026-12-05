from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):  # 명세서 에러 형식대로 돌려주려고 만든 에러
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message


def api_error_handler(request: Request, exc: ApiError):
    # -> { "error": { "code": ..., "message": ... } } 모양으로 응답
    return JSONResponse(
        status_code=exc.status,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


def validation_error_handler(request: Request, exc: RequestValidationError):
    # 보낸 값 모양이 틀렸을 때 (FastAPI 기본은 422) -> 명세서대로 400 INVALID_INPUT
    field = exc.errors()[0]["loc"][-1]  # 어느 칸이 틀렸는지
    return JSONResponse(
        status_code=400,
        content={"error": {"code": "INVALID_INPUT", "message": f"{field} 값을 확인해주세요"}},
    )
