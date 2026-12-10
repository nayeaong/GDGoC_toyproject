# 숙삭 SpukSak — Frontend

React + Vite + TypeScript. 디자인은 `figma design/`, API 명세는 `docs/API.md`.

## 실행

```bash
npm install
cp .env.example .env.local   # Supabase URL · 키는 백엔드에게 받아서 채우기
npm run dev                  # http://localhost:5173
```

- 서버: `https://gdgoc-handwriting.onrender.com` (무료 서버라 첫 요청 30초~1분)
- 로그인: Supabase 구글 로그인 (`supabase-js`)
- 서버에 아직 없는 API(폰트 생성·폰트 목록·PDF·내 정보)는 목업으로 대신 → `src/api/index.ts` 의 `NOT_READY_YET`
- `.env.local` 에 `VITE_USE_MOCK=true` 면 서버·로그인 없이 전부 목업

## 화면

| 경로 | 화면 |
| --- | --- |
| `/` | 스플래시 |
| `/login` | 로그인 (Google) |
| `/library` | 내 라이브러리 |
| `/register` | 손글씨 등록 (양식 3장 직접 쓰기 / 사진 올리기 → 생성 중 → 완료·에러) |
| `/editor/:id` | 에디터 (수식 버튼, 배경, 손글씨 ON/OFF, 글자 설정, PDF 내보내기) |

## 작업 기록

### 2026-12-10
- `feature/frontend` 브랜치 생성, Vite 프로젝트 세팅
- Figma 기준 전체 화면 UI 뼈대 + 목업 API (명세서 타입 그대로)
- Supabase 구글 로그인, 배포 서버 연결 (사진 업로드 · 문서 API)
- 폰트 생성 대기: 다른 화면으로 가도 계속 확인 + 진행 띠 + 완료 알림(화면 · 브라우저)
- 용지 배경 Figma 규격 반영 (쓰는 영역 560x800, 모눈 20, 줄 노트 타이틀 60 + 줄 20)
- 남은 일: 폰트·PDF API 연결(서버 준비되면), 수식(LaTeX) 렌더링, 업로드 형식(양식 3장 → 1장) 백엔드와 확인
