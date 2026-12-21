# 슥삭 백엔드

손글씨 양식을 칸별로 잘라 AI에 넘기고, 완성된 손글씨 폰트로 PDF를 만드는 서버

- 서버 : https://gdgoc-handwriting.onrender.com
- API 문서 : https://gdgoc-handwriting.onrender.com/docs
- 프론트 : https://seuksak-blond.vercel.app

## 기술 스택

- Python, FastAPI
- Supabase (DB, Storage, 구글 로그인)
- OpenCV (양식 펴기 · 칸 자르기)
- Playwright (PDF 생성)
- Render (배포)

## 주요 기능

- 구글 로그인 사용자 확인
- 문서 · 폴더 · 즐겨찾기 저장
- 손글씨 양식 업로드 → 모서리 마커로 펴기 → 60칸 자르기
- 폰트 생성 작업 관리 (진행 상태, 다시 쓰기)
- 손글씨 PDF 생성 (수식, 글자 색, 배경 3종, 머리글)

## API

| 메서드 | 주소 | 설명 |
| --- | --- | --- |
| GET | `/api/v1/users/me` | 내 정보 |
| POST | `/api/v1/samples` | 양식 업로드 |
| POST | `/api/v1/font-jobs` | 폰트 생성 시작 |
| GET | `/api/v1/font-jobs/{jobId}` | 진행 상태 |
| POST | `/api/v1/font-jobs/{jobId}/rewrite` | 다시 쓰기 · 그냥 진행 |
| GET | `/api/v1/fonts` | 내 폰트 |
| POST | `/api/v1/documents` | 문서 저장 |
| GET | `/api/v1/documents` | 문서 목록 |
| GET | `/api/v1/documents/{documentId}` | 문서 상세 |
| PUT | `/api/v1/documents/{documentId}` | 문서 수정 |
| PUT | `/api/v1/documents/{documentId}/folder` | 폴더 이동 |
| PUT | `/api/v1/documents/{documentId}/favorite` | 즐겨찾기 |
| DELETE | `/api/v1/documents/{documentId}` | 문서 삭제 |
| GET | `/api/v1/folders` | 폴더 목록 |
| POST | `/api/v1/folders` | 폴더 생성 |
| PUT | `/api/v1/folders/{folderId}` | 폴더 이름 변경 |
| DELETE | `/api/v1/folders/{folderId}` | 폴더 삭제 |
| POST | `/api/v1/pdf` | PDF 생성 |

## AI 연동

AI는 Colab에서 실행되고, 백엔드와는 Supabase로 데이터를 주고받음

```
백엔드  칸 이미지 업로드 (cells/{jobId}/) → 상태 QUEUED
AI      QUEUED 작업 처리 → 폰트 업로드 (fonts/{userId}/{jobId}_v1.ttf) → 상태 DONE
백엔드  상태 조회, 폰트 다운로드, PDF 생성
```

## 폴더 구조

```
backend/
├─ app/
│  ├─ main.py
│  ├─ auth.py
│  ├─ cropper.py          양식 펴기 · 칸 자르기
│  ├─ pdf_maker.py        PDF 생성
│  ├─ template_spec.json  양식 칸 좌표
│  ├─ pdf_assets/         PDF 배경
│  └─ routers/            API
├─ sql/                   DB 변경
├─ template/              손글씨 양식
└─ tools/                 양식 생성 · 테스트 도구
```

## 실행

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
playwright install chromium
uvicorn app.main:app --reload
```

`.env.example`을 복사해서 `.env`를 만들고 값을 채워야 함

| 이름 | 설명 |
| --- | --- |
| SUPABASE_URL | Supabase 프로젝트 주소 |
| SUPABASE_SECRET_KEY | Supabase 비밀 키 |
