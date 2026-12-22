# 슥삭 프론트엔드

손글씨 양식을 등록하고, 과제를 써서 내 손글씨 PDF로 내보내는 웹 화면

- 서비스 : https://seuksak-blond.vercel.app
- 서버 : https://gdgoc-handwriting.onrender.com (무료 서버라 15분 쉬면 잠듦 → 첫 요청 30초~1분)
- 디자인 : Figma 12/16 시안 (`figma design/`)
- API : [백엔드 README](../backend/README.md#api)

## 기술 스택

- React 19, TypeScript, Vite, React Router
- Supabase (구글 로그인, `supabase-js`)
- KaTeX (수식 미리보기, PDF 서버와 같은 0.16.11)
- tesseract.js (사진에서 글자 읽기)
- Vercel (배포)

## 주요 기능

- 구글 로그인
- 손글씨 등록 : 60칸 양식 PDF 받기 → 작성한 양식 1장(pdf · png · jpg, 10MB 이하) 올리기 → 생성 대기 · 완료 알림
  - 생성은 10~30분 걸림. 다른 화면으로 가거나 새로고침해도 진행 상태를 계속 확인함
  - 다시 쓰기 : 서버가 불량 글자(`NEEDS_REWRITE`)를 알려 주면 그 글자만 다시 써서 올리기(최대 1번) 또는 그냥 진행하기. 지금은 서버에 칸 검사가 연결되지 않아 이 화면이 뜨지 않음
- 라이브러리 : 문서 만들기 · 삭제 · 검색, 폴더(만들기 · 이름 바꾸기 · 삭제 · 문서 옮기기), 즐겨찾기, 내 손글씨 상태
- 에디터 : 수식 · 기호 버튼 37개, 글자 색(검정 · 빨강 · 파랑), 용지(모눈 · 줄 · 무지), 글씨 크기 · 자간 · 행간, 자동 저장
- 미리보기 : 수식 · 글자 색을 PDF와 같은 모양으로 보기 (에디터 미리보기 버튼, 내보내기 화면)
- 사진에서 불러오기 : 사진 속 글자를 읽어서 확인 · 수정 후 본문이나 새 문서에 넣기. 사진은 서버로 보내지 않고 브라우저 안에서 읽음
- PDF 내보내기 : 머리글(학과 · 학번 · 이름), 파일 이름

## 화면

| 경로 | 화면 |
| --- | --- |
| `/` | 스플래시 |
| `/login` | 로그인 |
| `/library` | 내 문서함 |
| `/register` | 손글씨 등록 |
| `/editor/:id` | 에디터 · PDF 내보내기 |

## 실행

```bash
cd frontend
npm install
cp .env.example .env.local   # Supabase URL · 키는 백엔드에게 받아서 채우기
npm run dev                  # http://localhost:5173
```

| 환경 변수 | 설명 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase 주소 |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase 공개 키 (`sb_publishable_...`, 비밀 키 아님) |
| `VITE_API_BASE` | 서버 주소. 로컬 백엔드를 쓰면 `/api/v1` (vite가 `localhost:8000`으로 넘겨 줌) |
| `VITE_USE_MOCK` | `true`면 서버 · 로그인 없이 목업 데이터로 동작 (브라우저에 저장) |

- `npm run build` : 타입 검사 + 빌드
- `npm run lint` : 코드 검사 (oxlint)

## 배포

Vercel에 올림. GitHub과 연결하지 않아서 push해도 자동으로 바뀌지 않음 → 수정하면 직접 다시 배포

```bash
cd frontend
npx vercel login      # 처음 한 번
npx vercel deploy --prod --yes \
  --build-env VITE_SUPABASE_URL=... \
  --build-env VITE_SUPABASE_PUBLISHABLE_KEY=... \
  --build-env VITE_API_BASE=https://gdgoc-handwriting.onrender.com/api/v1
```

- `.env.local`은 Vercel로 올라가지 않아서 `--build-env`로 넣어야 함
- `vercel.json` : 새로고침해도 404가 안 나게 모든 주소를 `index.html`로 보냄
- 배포 주소가 바뀌면 백엔드 CORS(`allow_origins`)와 Supabase Redirect URLs에 추가 요청

## 폴더 구조

```
frontend/
├─ src/
│  ├─ App.tsx            화면 주소 · 로그인 확인
│  ├─ auth.ts            구글 로그인
│  ├─ config.ts          환경 변수
│  ├─ fontJob.tsx        폰트 생성 진행 상태 확인 · 완료 알림
│  ├─ templateCells.ts   양식 60칸 위치 (백엔드 template_spec.json과 같게)
│  ├─ ocr.ts             사진에서 글자 읽기
│  ├─ api/               서버 API, 목업
│  ├─ components/        상단 바, 용지, 수식 미리보기, 사진 불러오기, 아이콘
│  ├─ pages/             화면별 코드 · 스타일
│  └─ assets/            아이콘, 로고, 손글씨 양식
├─ figma design/         Figma에서 내보낸 시안
├─ docs/API.md           12/10 API 명세 (최신은 백엔드 README)
└─ vercel.json           배포 설정
```

## 백엔드와 맞춰야 하는 것

- 미리보기는 `backend/app/pdf_maker.py`와 같은 규칙(여백, 줄 높이, KaTeX 버전)으로 그림 → 바뀌면 `src/pages/Editor.tsx`, `src/components/DocView.tsx`도 같이 수정
- 양식 칸 위치는 `backend/app/template_spec.json`과 같아야 함 → 양식이 바뀌면 `src/templateCells.ts`, `src/assets/template.*`도 같이 수정

## 작업 기록

**작업 사항**
- 로그인: Supabase 구글 로그인
- 라이브러리: 문서 목록, 폴더, 즐겨찾기(서버 저장), 내 손글씨 상태
- 손글씨 등록: 60칸 양식 PDF 받기 → 파일 1개 올리기 → 생성 대기 · 완료 알림, 다시 쓰기 · 그냥 진행하기
- 에디터: 기호 툴바, 글자 색, 용지 배경, 글씨 크기 · 자간 · 행간, PDF 내보내기(머리글 학과 · 학번 · 이름)
- 수식 · 글자 색 미리보기, 사진에서 불러오기(OCR)
- 문서 · 폴더 · 즐겨찾기 · 폰트 · PDF API 실제 서버 연결, 폰트는 `v1` 하나만 사용
- Figma 12/16 디자인 반영, Vercel 배포
