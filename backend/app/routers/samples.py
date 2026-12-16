import uuid

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.auth import get_current_user
from app.cropper import TEMPLATE_VERSION, CropError, pdf_to_png
from app.errors import ApiError
from app.supabase_client import supabase

router = APIRouter()

MAX_SIZE = 10 * 1024 * 1024  # 10MB
ALLOWED_TYPES = {"image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf"}  # 받을 수 있는 파일 종류 -> 확장자
ALLOWED_SOURCES = {"upload", "camera", "pen"}


@router.post("/samples", status_code=201)
def upload_sample(
    file: UploadFile = File(...),
    source: str = Form(...),
    user_id: str = Depends(get_current_user),  # 누가 보냈는지 먼저 확인
):
    # 1. 보낸 값 확인
    if source not in ALLOWED_SOURCES:
        raise ApiError(400, "INVALID_INPUT", "source는 upload, camera, pen 중 하나여야 해요")
    if file.content_type not in ALLOWED_TYPES:
        raise ApiError(400, "INVALID_INPUT", "pdf, png, jpg 파일만 올릴 수 있어요")

    data = file.file.read()
    if len(data) > MAX_SIZE:
        raise ApiError(413, "FILE_TOO_LARGE", "10MB 이하 파일만 올릴 수 있어요")

    # 2. storage에 저장 -> {user_id}/랜덤이름.확장자 (PDF는 그림으로 바꿔서)
    content_type = file.content_type
    if content_type == "application/pdf":
        try:
            data = pdf_to_png(data)
        except CropError as e:
            raise ApiError(400, "INVALID_INPUT", str(e))
        content_type = "image/png"
    ext = ALLOWED_TYPES[content_type]
    file_path = f"{user_id}/{uuid.uuid4().hex}.{ext}"
    supabase.storage.from_("samples").upload(
        file_path, data, {"content-type": content_type}
    )

    # 3. samples 표에 기록 (user_id, 경로, source)
    result = (
        supabase.table("samples")
        .insert({"user_id": user_id, "file_path": file_path, "source": source,
                 "template_version": TEMPLATE_VERSION})  # 어떤 양식으로 쓴 사진인지
        .execute()
    )

    # 4. sampleId 응답
    return {"sampleId": result.data[0]["id"]}
