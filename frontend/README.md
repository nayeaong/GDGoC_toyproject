# 슥삭 SeukSak — Frontend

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

### 2026-12-13
- 서비스 이름 숙삭 SpukSak → 슥삭 SeukSak으로 수정 (탭 제목, 로고 대체 텍스트)
- 12/11 Figma 업데이트 반영: 새 영문 로고(SeukSak), 베이지/흰 바 컬러, 라이브러리 왼쪽 문서함 + 내 손글씨 상태·+메뉴·검색·설정 버튼 + 새 카드, 손글씨 등록 버튼·미리보기·오버레이 아이콘, 에디터 흰 툴바 + 사진에서 불러오기 + 왼쪽 조절 패널(글씨 크기·자간·행간)
- 남은 일: OCR(사진에서 불러오기), 즐겨찾기·폴더 API 생기면 연결

### 2026-12-14
- 폰트·PDF·내 정보 API 목업 → 실제 서버 연결 (백엔드 코드 기준 응답 모양 반영: /fonts 단일 객체·jobId, font-jobs badCells·errorMessage·waiting, PDF title 포함)
- 손글씨 양식 3장 → 1장 64칸 (backend/template/template.png), 펜 입력·사진 모두 1장만 업로드
- NEEDS_REWRITE: 불량 칸만 다시 쓰는 화면 + /font-jobs/{id}/rewrite 연결, 라이브러리·에디터 안내 띠
- 기본 글자 크기 16 → 14 (백엔드와 맞춤)
- 남은 일: 실제 서버로 폰트 생성 끝까지 테스트, docs/API.md 최신 명세로 교체
- 에디터 미리보기를 PDF(pdf_maker.py)와 같은 규칙으로: 한 줄 = 20×max(1,반올림(크기×줄간격÷20)), 시작 줄노트 80.5/모눈 20.5/빈 종이 20, 글자 아랫선 측정해 줄 위에 앉힘, 양옆 17.5·아래 21.5, 자간 pt. PDF에 안 나오는 줄노트 제목 칸 글자 제거
- 손글씨 등록 도구 바에 인쇄용 양식(template.pdf) 받기 추가
