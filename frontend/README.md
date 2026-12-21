# 슥삭 SeukSak — Frontend

React + Vite + TypeScript. 디자인은 `figma design/`, API 명세는 `docs/API.md`.

## 실행

```bash
npm install
cp .env.example .env.local   # Supabase URL · 키는 백엔드에게 받아서 채우기
npm run dev                  # http://localhost:5173
```

- 배포: https://seuksak-blond.vercel.app (Vercel, `frontend` 폴더에서 `npx vercel deploy --prod`)
- 서버: `https://gdgoc-handwriting.onrender.com` (무료 서버라 첫 요청 30초~1분)
- 로그인: Supabase 구글 로그인 (`supabase-js`)
- API는 전부 실제 서버에 연결됨
- `.env.local` 에 `VITE_USE_MOCK=true` 면 서버·로그인 없이 전부 목업

## 화면

| 경로 | 화면 |
| --- | --- |
| `/` | 스플래시 |
| `/login` | 로그인 (Google) |
| `/library` | 내 라이브러리 |
| `/register` | 손글씨 등록 (양식 PDF 받기 → 작성한 양식 1장을 파일로 올리기 → 생성 중 → 완료·에러) |
| `/editor/:id` | 에디터 (수식 버튼, 배경, 글자 설정, PDF 내보내기) |

## 작업 기록

**작업 사항**
- 로그인: Supabase 구글 로그인
- 라이브러리: 문서 목록, 폴더(만들기 · 이름 바꾸기 · 삭제 · 문서 옮기기), 내 손글씨 상태
- 손글씨 등록: 60칸 양식 PDF 받기 → 파일 1개(pdf · png · jpg) 올리기 → 생성 대기 · 완료 알림
- 다시 쓰기: 불량 글자만 다시 써서 올리기(최대 1번) 또는 그냥 진행하기
- 에디터: 기호 툴바, 글자 색, 용지 배경, 글씨 크기 · 자간 · 행간, PDF 내보내기(머리글 학과 · 학번 · 이름)
- 문서 · 폴더 · 폰트 · PDF API 실제 서버 연결, 폰트는 `v1` 하나만 사용
- 수식 · 글자 색 미리보기: PDF와 같은 KaTeX 버전 · 배치 규칙 (`components/DocView.tsx`)
- 사진에서 불러오기(OCR): 서버 없이 브라우저에서 읽기 (tesseract.js), 확인 · 수정 후 넣기
- 즐겨찾기: API가 없어 브라우저에만 저장
- Figma 12/16 디자인 반영

**남은 일**
- 즐겨찾기 API가 생기면 서버 저장으로 바꾸기
- 백엔드에 불량 글자 검사가 연결되면 다시 쓰기 흐름을 실제 서버로 확인
