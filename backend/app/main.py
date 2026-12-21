from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.errors import ApiError, api_error_handler, validation_error_handler
from app.routers import documents, folders, font_jobs, fonts, pdf, samples, users

app = FastAPI(title="손글씨 변환 서비스 API")

# CORS -> 프론트 주소에서 우리 api 부를 수 있게 허락 (프론트 주소 바뀌면 여기 추가)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000", "http://localhost:5173",  # 로컬
        "https://seuksak-blond.vercel.app",  # 프론트 배포 (Vercel)
    ],
    allow_methods=["*"],  # GET, POST, PUT, DELETE 다
    allow_headers=["*"],  # Authorization 헤더 포함
    expose_headers=["Content-Disposition"],  # PDF 파일 이름 프론트가 읽을 수 있게
)

app.add_exception_handler(ApiError, api_error_handler)  # 에러는 명세서 형식으로
app.add_exception_handler(RequestValidationError, validation_error_handler)  # 틀린 값 -> 400

app.include_router(users.router, prefix="/api/v1")  # -> /api/v1/users/me
app.include_router(samples.router, prefix="/api/v1")  # -> /api/v1/samples
app.include_router(font_jobs.router, prefix="/api/v1")  # -> /api/v1/font-jobs
app.include_router(fonts.router, prefix="/api/v1")  # -> /api/v1/fonts
app.include_router(documents.router, prefix="/api/v1")  # -> /api/v1/documents
app.include_router(folders.router, prefix="/api/v1")  # -> /api/v1/folders
app.include_router(pdf.router, prefix="/api/v1")  # -> /api/v1/pdf


@app.get("/health")
def health():  # 서버 켜졌는지 확인용
    return {"status": "ok"}


@app.get("/health/db")
def health_db():  # supabase 연결됐는지 확인용 -> samples 표 한 줄 읽어봄
    from app.supabase_client import supabase

    result = supabase.table("samples").select("id").limit(1).execute()
    return {"status": "ok", "samples": len(result.data)}


@app.get("/health/pdf")
def health_pdf():  # 서버에서 크롬(PDF 만드는 도구) 켜지는지 확인용
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch()
        tab = browser.new_page()
        tab.set_content("<p>ok</p>")
        size = len(tab.pdf(format="A4"))
        browser.close()
    return {"status": "ok", "pdfBytes": size}
