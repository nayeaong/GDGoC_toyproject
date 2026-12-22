# 슥삭 SeukSak

공대생을 위한 손글씨 변환 서비스

양식에 손글씨를 한 번 써서 올리면 내 글씨체 폰트가 만들어지고, 타자로 친 글과 수식을 내 손글씨 PDF로 바꿔 줌

- 서비스 : https://seuksak-blond.vercel.app
- 서버 : https://gdgoc-handwriting.onrender.com
- 시연 영상 : https://www.youtube.com/watch?v=gMTRleQdePM

## 주요 기능

- 구글 로그인
- 손글씨 등록 : 60칸 양식에 글씨를 써서 사진 · PDF로 업로드 → 내 손글씨 폰트 생성
- 에디터 : 글 작성, 수식 · 기호 입력, 글자 색, 글씨 크기 · 자간 · 행간
- 손글씨 PDF 내보내기 : 배경(무지 · 줄노트 · 모눈), 머리글(학과 · 학번 · 이름)
- 라이브러리 : 문서 저장, 폴더, 즐겨찾기
- 사진에서 글 불러오기 (OCR)

## 서비스 구조

```
[ Frontend ]  React · Vercel
     │  REST API
     ▼
[ Backend ]   FastAPI · Render  ──  양식 칸 자르기, 문서 · 폴더, PDF 생성
     │
[ Supabase ]  DB · Storage · 구글 로그인
     │
     ▼
[ AI ]        Colab  ──  손글씨 칸 검사, 한글 2,350자 + 기호 생성 → .ttf 폰트
```

- 디자인 → 프론트 : Figma 시안을 보고 화면 제작
- 프론트 ↔ 백엔드 : API 명세서대로 주고받음
- 백엔드 ↔ AI : 직접 연결하지 않고 Supabase로 주고받음. AI 코드는 서버에 합치지 않고 Colab에서 따로 실행

폰트가 만들어지는 순서

1. 백엔드가 양식을 칸별로 잘라 Storage에 올리고 작업을 대기 상태로 만듦
2. AI가 대기 작업을 가져가 칸을 검사하고 폰트를 만들어 Storage에 올림
3. 프론트가 진행 상태를 확인하고, 완성된 폰트로 PDF를 만듦

## 기술 스택

| 파트 | 기술 |
| --- | --- |
| Frontend | React, TypeScript, Vite, KaTeX, tesseract.js, Vercel |
| Backend | Python, FastAPI, OpenCV, Playwright, Render |
| AI | Python, PyTorch, DM-Font, Google Colab |
| DB · 인증 | Supabase (PostgreSQL, Storage, Auth) |
| Design | Figma |

## 폴더 구조

```
GDGoC_toyproject/
├─ frontend/    화면
├─ backend/     서버, API
├─ ai/          폰트 생성, 칸 검사
├─ design/      시안 링크, 아이콘, 이미지
├─ .gitignore   비밀값(.env) 등 업로드 제외 목록
└─ README.md
```

각자 자기 파트 폴더에서만 작업함. 다른 파트 폴더를 고쳐야 하면 먼저 해당 파트에 말하기 → 서로 코드가 충돌할 일이 거의 없음

파트별 실행 방법은 폴더별 README 참고

- [Frontend](frontend/README.md)
- [Backend](backend/README.md)
- [AI](ai/README.md)
- [Design](design/README.md)

## 팀원

| 이름 | 역할 |
| --- | --- |
| 김나영 | AI |
| 김채현 | AI |
| 송윤경 | Frontend |
| 김나애 | Backend |
| 김채연 | Design |

## 협업 규칙

### 브랜치

```
main        항상 돌아가는 최종본 (발표 · 시연용)
 │
 └─ develop     파트별 작업을 합쳐서 테스트
      │
      ├─ feature/frontend
      ├─ feature/backend
      ├─ feature/ai-font-gen
      └─ feature/ai-cell-verify
```

| 브랜치 | 역할 | 합치는 방법 |
| :-- | :-- | :-- |
| `main` | 항상 실행되는 최종본 | 통합 담당이 `develop`에서 PR로 합침 |
| `develop` | 전체 기능을 합쳐서 테스트 | 각 파트가 `feature/*`에서 PR로 합침 |
| `feature/*` | 파트별 작업 공간 | `develop`에서 새로 만듦 |

- `main`, `develop`에는 직접 push 하지 않고 PR로만 합침
- `develop`으로 가는 PR은 팀원 1명 이상 확인 후 합침
- `main`으로 가는 PR은 통합 담당이 전체 흐름을 테스트한 뒤 합침

### 작업 순서

```
① develop 최신으로 받기       git checkout develop
                              git pull origin develop
② 작업 브랜치 만들기          git checkout -b feature/작업이름
③ 작업하고 커밋하기           git add .
                              git commit -m "feat: 작업 내용"
④ 브랜치 올리기               git push origin feature/작업이름
⑤ GitHub에서 PR 만들기        feature/작업이름 → develop
```

### 커밋 메시지

`타입: 무엇을 했는지 한 줄로`

| 타입 | 뜻 | 예시 |
| :-- | :-- | :-- |
| `feat` | 새 기능 | `feat: 사진 업로드 화면 추가` |
| `fix` | 버그 수정 | `fix: 업로드 후 미리보기 안 뜨는 문제` |
| `docs` | 문서 수정 | `docs: README 실행 방법 추가` |
| `refactor` | 동작은 그대로, 코드만 정리 | `refactor: API 호출 함수 분리` |
| `chore` | 설정, 기타 | `chore: .gitignore 수정` |

PR 제목도 커밋 메시지처럼 쓰고, 무엇을 바꿨는지 · 어떻게 확인했는지 두세 줄로 적음

### 비밀값 주의

- Supabase 키 같은 비밀값은 GitHub에 올리지 않음
- 비밀값은 각 폴더의 `.env`에 두고, `.env`는 `.gitignore`에 들어 있어서 자동으로 안 올라감
- 실수로 올렸다면 바로 팀에 알리고 키를 새로 발급받기
