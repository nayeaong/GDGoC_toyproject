# ✍️ GDGoC_toyproject

**Handwriting Converter for Engineering Students**
공학도를 위한 손글씨 변환 서비스

<br>

---

<br>

## 📁 폴더 구조

```
GDGoC_toyproject/
├─ frontend/     ← 화면 (웹 / 앱)
├─ backend/      ← 서버, API, Supabase 연동
├─ ai/           ← Colab 노트북, 모델 코드
├─ design/       ← 시안 링크, 아이콘, 이미지
├─ .gitignore    ← 비밀값(.env) 등 업로드 제외 목록
└─ README.md     ← 프로젝트 소개, 실행 방법
```

<br>

> 💡 **각자 자기 파트 폴더에서만 작업해요.**
> 다른 파트 폴더를 고쳐야 하면, 먼저 해당 파트에 말해 주세요.
> 이렇게 하면 서로 코드가 충돌할 일이 거의 없어요.

<br>

---

<br>

## 🌿 브랜치 구조

```
main        ← 항상 돌아가는 최종본 (발표 / 시연용)
 │
 └─ develop     ← 파트별 작업을 합쳐서 테스트하는 곳
      │
      ├─ feature/front-upload
      ├─ feature/back-api
      ├─ feature/ai-unet
      └─ feature/design-icons
```

<br>

| 브랜치 | 역할 | 누가, 어떻게 합치나요? |
| :-- | :-- | :-- |
| `main` | 항상 실행되는 최종본 | 통합 담당이 `develop`에서 PR로만 합쳐요 |
| `develop` | 전체 기능을 합쳐서 테스트 | 각 파트가 `feature/*`에서 PR로 합쳐요 |
| `feature/*` | 기능 하나를 개발하는 작업 공간 | 각자 `develop`에서 새로 만들어요 |

<br>

---

<br>

## 📏 브랜치 규칙

<br>

### 1. `main`, `develop`에는 직접 push 하지 않아요

모든 변경은 **PR(Pull Request)** 로 합쳐요.

<br>

### 2. 작업 브랜치 이름은 `feature/파트-기능` 으로 지어요

| 파트 | 접두어 | 예시 |
| :-- | :-- | :-- |
| 프론트엔드 | `feature/front-` | `feature/front-upload`, `feature/front-preview` |
| 백엔드 | `feature/back-` | `feature/back-api`, `feature/back-supabase` |
| AI | `feature/ai-` | `feature/ai-unet`, `feature/ai-symbol` |
| 디자인 | `feature/design-` | `feature/design-icons` |

> 버그 수정은 `fix/파트-내용` 으로 지어도 좋아요. (예: `fix/front-upload-error`)

<br>

### 3. 작업 순서

```
① develop 최신으로 받기
      git checkout develop
      git pull origin develop

② 내 작업 브랜치 만들기
      git checkout -b feature/ai-unet

③ 작업하고 커밋하기
      git add .
      git commit -m "feat: U-Net 보정 모델 추가"

④ 내 브랜치 올리기
      git push origin feature/ai-unet

⑤ GitHub에서 PR 만들기   (feature/ai-unet  →  develop)
```

<br>

### 4. 커밋 메시지 규칙

```
타입: 무엇을 했는지 한 줄로
```

| 타입 | 뜻 | 예시 |
| :-- | :-- | :-- |
| `feat` | 새 기능 | `feat: 사진 업로드 화면 추가` |
| `fix` | 버그 수정 | `fix: 업로드 후 미리보기 안 뜨는 문제` |
| `docs` | 문서 수정 | `docs: README 실행 방법 추가` |
| `refactor` | 동작은 그대로, 코드만 정리 | `refactor: API 호출 함수 분리` |
| `chore` | 설정, 기타 | `chore: .gitignore 수정` |

<br>

### 5. PR 규칙

- PR 제목도 커밋 메시지처럼 써요. (예: `feat: U-Net 보정 모델 추가`)
- 무엇을 바꿨는지, 어떻게 확인했는지 두세 줄로 적어요.
- `develop`으로 가는 PR은 **팀원 1명 이상 확인** 후 합쳐요.
- `main`으로 가는 PR은 **통합 담당**이 전체 흐름을 테스트한 뒤 합쳐요.

<br>

---

<br>

## 🔗 파트끼리 이어지는 지점

```
  [ design ]                 Figma 시안
      │
      ▼
  [ frontend ]  ◀──── API 명세서 ────▶  [ backend ]
                                             │
                                          Supabase
                                             │
                                             ▼
                                         [ ai ]  (Colab에서 따로 실행)
```

<br>

- **디자인 → 프론트:** Figma 시안을 보고 프론트가 화면을 만들어요.
- **프론트 ↔ 백엔드:** API 명세서대로 주고받아요.
- **백엔드 ↔ AI:** Supabase로 주고받아요. AI 코드는 서버에 합치지 않고 Colab에서 따로 돌아가요.

<br>

---

<br>

## 🔐 주의할 점

> ⚠️ **Supabase 키 같은 비밀값은 절대 GitHub에 올리면 안 돼요.**

- 비밀값은 각 폴더의 `.env` 파일에 두세요.
- `.env`는 이미 `.gitignore`에 들어 있어서 자동으로 올라가지 않아요.
- 실수로 올렸다면 바로 팀에 알리고, 키를 새로 발급받아야 해요.

<br>

---

<br>

## ▶️ 실행 방법

> 각 파트가 작업하면서 채워 주세요.

<br>

**frontend**

```
(작성 예정)
```

**backend**

```
(작성 예정)
```

**ai**

```
(작성 예정)
```
