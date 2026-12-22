# AI — 손글씨 폰트 생성 (한글 DM-Font + 기호 규칙 → .ttf)

> **내 손글씨 몇 글자만 쓰면, 한글 2,350자와 수식 기호가 들어간 나만의 `.ttf` 폰트를 만들어 주는 서비스의 AI 파트**

<br>

## ✨ 핵심 요약

| 항목 | 내용 |
|---|---|
| 입력 | 사용자가 템플릿에 쓴 **칸 이미지** (한글 참조 40자 + 숫자 10개 + 기호 10개) |
| 출력 | 사용자 손글씨 폰트 **`{jobId}_v1.ttf`** + 처리 결과 **`report.json`** |
| 한글 | DM-Font 공개 체크포인트로 **KS X 1001 한글 2,350자** 생성 (추가 학습 없음) |
| 기호 | 사용자가 쓴 획을 **규칙 기반으로 조합·회전·반전**해 수식 기호 39종 생성 |
| 실행 | `run_job.py` 하나로 처리 (로컬 폴더 / Supabase dry-run / 실제 처리 / 자동 감시) |
| 처리 시간 | 칸 60개 기준 Colab T4 약 3.6분, Windows CPU 약 5분 |

<br>

## 🔄 처리 흐름

```
 ① 칸 받기  →  ② 기호 생성  →  ③ 한글 생성  →  ④ .ttf 변환  →  ⑤ 저장
```

<br>

### ① 칸 받기

- 로컬 폴더 또는 Supabase Storage `cells/{jobId}/` 에서 `U+XXXX.png` 칸 이미지를 읽어 온다.

- 한글 칸과 숫자·기호 칸을 나눠서 다음 단계로 넘긴다.

- 불량 칸 검사는 BE·검사 모델이 미리 끝내므로, AI 는 받은 칸을 그대로 쓴다.

<br>

### ② 기호 생성 — `symbols/`

- 입력 20개 (숫자 `0~9`, `− < ( | [ { √ π ∫ Σ`) 로 **출력 기호 39종**을 만든다.

- 칸마다 배경 보정, 잡티·테두리선 제거를 하고 사용자 **글씨 높이·획 굵기·기울기**를 잰다.

- 사용자 획을 그대로 활용해서 새 기호를 조합한다.

  - `−` 를 늘리고 돌려서 `+ × ÷ = ± ≠`

  - `<` 를 뒤집어서 `>`, `<` 와 `−` 를 합쳐서 `≤ ≥ → ← ↔`

  - `( [ {` 를 뒤집어서 `) ] }`, `8` 을 돌려서 `∞`, `0` 과 `−` 로 `θ`

  - `−` 의 굵기로 `,` `.` 생성

- 칸마다 들쭉날쭉한 글씨 크기를 기호별 비율 범위 안으로 맞춰, 수식 안에서 튀지 않게 한다.

- 비율 값은 CROHME 손글씨 수식 데이터로 튜닝했다 (`symbols/config.yaml`).

<br>

### ③ 한글 생성 — `hangul/`

- 한글 칸을 DM-Font 입력 형식(128×128, 흰 배경·검은 글씨, 가운데 정렬)으로 **전처리**한다.

- 참조 글자를 초성·중성·종성으로 분해해 **자모 커버리지**를 확인한다.

- DM-Font 가 참조 글자의 자모 스타일을 기억해 **한글 2,350자**를 생성한다.

- 사용자가 직접 쓴 참조 글자는 생성 결과 대신 사용자 글씨를 그대로 넣는다.

- 모델은 한 번만 불러오고 작업마다 메모리만 비워서, 여러 작업을 연속으로 처리할 수 있다.

<br>

### ④ .ttf 변환 — `font/`

- 한글 + 기호 글자 PNG 를 potrace 로 **벡터 외곽선**으로 바꾼다 (여러 프로세스로 병렬 처리).

- fontTools 로 **TrueType(`.ttf`) 폰트**를 만든다. 바닥선·글자 폭·좌우 여백을 맞춘다.

- `verify_ttf.py` 로 문장을 렌더링해서 빠진 글자가 없는지 확인할 수 있다.

<br>

### ⑤ 저장

- 로컬: `work/{jobId}/out/` 에 `.ttf` 와 `report.json` 저장.

- Supabase: Storage `fonts/{user_id}/{jobId}_v1.ttf`, `reports/{jobId}.json` 업로드 후 `fonts` v1 행을 `READY` 로 바꾼다.

- `report.json` 에는 단계별 처리 시간, 만들지 못한 글자(`missing_chars`), 건너뛴 기호(`skipped`)가 남는다.

- 어느 단계에서 오류가 나도 `FAILED` 와 한 줄 사유를 남긴다.

<br>

---

<br>


작업 번호 하나를 받아 **칸 받기 → 기호 → 한글 → .ttf → 저장**을 한 번에 처리한다. 진입점은 `run_job.py`.
한글은 DM-Font 공개 체크포인트를 **학습 없이 그대로** 쓰고, 기호는 규칙 기반으로 조합한다. 백엔드는 같은 저장소의 `backend/` 담당이고 이 폴더는 AI 쪽만 한다.

## 폴더 배치
```
GDGoC_toyproject/
├─ backend/        BE (칸 자르기, DB·Storage, PDF)
└─ ai/             이 폴더. 다른 폴더를 ../ 로 찾지 않는다. 모든 경로는 configs/paths.yaml (ai/ 기준)
```
| 폴더 | 역할 |
|---|---|
| `run_job.py` | ★ 한 번에 처리 (칸 받기 → 기호 → 한글 → `.ttf` → 저장) |
| `common/` | `Job`, 경로, 입출력(`io_local`, `io_supabase`), 글자 규격(`glyph_spec.yaml`) |
| `hangul/` | 한글: 전처리, 자모 커버리지, DM-Font 래퍼, 생성 |
| `symbols/` | 기호: 규칙 기반 조합 (`generate_symbols(job)`). `,` `.` 는 사용자 `−` 칸으로 만든다 |
| `font/` | 글자 PNG → 벡터 → `.ttf`, 렌더링 검증 |
| `configs/` | `paths.yaml`(경로), `pipeline.yaml`(버킷 이름·감시 주기) |
| `scripts/` | `download_models.py` |
| `tests/` | 단위·흐름 시험 (모델·DB 없이 돈다) |
| `tools/` | 평가·그림 도구 (개발용, 서비스 실행에는 필요 없음. **저장소에 올리지 않음** — 로컬 데이터 경로에 의존) |
| `notebooks/` | `run.ipynb` — Colab 실행 (clone → Secrets 에 키 → 설치 → dry-run → 실제 처리) |

## 설치와 모델 받기
```
cd ai
pip install -r requirements.txt
python scripts/download_models.py     # DM-Font 원본(clovaai/dmfont, 커밋 488a8e8) + 한국어 손글씨 체크포인트(192MB)
```
- 받는 위치: `external/dmfont`, `external/ckpt/korean-handwriting.pth` (둘 다 `.gitignore`). 다른 곳에 두려면 `configs/paths.yaml` 또는 환경변수 `AI_DMFONT_DIR`, `AI_DMFONT_CKPT`.
- 체크포인트 직접 받기: <https://github.com/clovaai/dmfont/releases/download/v1.0.0/korean-handwriting.pth>
- 장치는 자동(cuda 있으면 GPU, 없으면 CPU). Colab T4 에서는 GPU.
- **라이선스**: DM-Font 의 `modules.py` 는 FUNIT 코드라 **비상업** 라이선스. 상업 서비스 전 확인 필요.

## 실행 순서

### 1) 로컬에서 확인 (DB 없음)
```
python tests/test_pipeline.py          # 자모·전처리 점검
python tests/test_symbols.py           # 기호 점검  (tests/cells/ 개인 칸 필요, 저장소에 없음 — 없으면 건너뜀)
python tests/test_run_job.py           # run_job 흐름 (가짜 Supabase)
python run_job.py --cells <칸 폴더> --job-id demo     # 칸 폴더: U+XXXX.png (한글 + 숫자·기호), 결과: work/demo/out/
```

### 2) Supabase 연결 (실제 DB 를 바꾸므로 직접 실행)
Colab 에서는 `notebooks/run.ipynb` 를 그대로 따라가면 된다 (Step 1-0 clone → 1-0b 키 → 1-1 설치 → Step 3). 키는 Colab Secrets 의 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`. 아래는 로컬에서 직접 칠 때의 순서.
1. `.env.example` 을 `.env` 로 복사해 `SUPABASE_URL`, `SUPABASE_SECRET_KEY` 를 채운다 (코드·깃허브에는 절대 넣지 않는다. Colab 은 Secrets).
2. **dry-run** — Storage 에서 칸만 읽어 로컬에서 끝까지 돌린다. DB·Storage 에 **아무것도 쓰지 않는다**.
   ```
   python run_job.py --job <job_id> --dry-run
   ```
   결과는 `work/<job_id>/out/` (`<job_id>_v1.ttf`, `report.json`)에서 확인.
3. **실제 처리** — `QUEUED` 상태인 작업만 가져간다. 칸 받기 → 기호 → 한글 → `.ttf` → 업로드 → v1 `READY` → `DONE`:
   ```
   python run_job.py --job <job_id>        # "DB 상태를 바꿉니다. 계속할까요?" 에 y
   ```
   - 불량 칸 검사는 AI 가 하지 않는다. `QUEUED` 로 넘어온 작업은 이미 검사·재작성이 끝난 칸이라고 보고 바로 생성한다 (`retry_of` 가 있든 없든 같다).
4. Supabase 에서 확인할 곳 (`<job_id>` 로 찾는다)
   | 위치 | 정상일 때 |
   |---|---|
   | `font_jobs` (id) | `status = DONE`, `error_message` 비어 있음 |
   | `fonts` (`job_id`, `version = v1`) | `status = READY`, `file_path = {user_id}/<job_id>_v1.ttf` |
   | Storage `fonts` | `{user_id}/<job_id>_v1.ttf` |
   | Storage `reports` | `<job_id>.json` (단계별 시간 포함) |

   실패하면 `font_jobs.status = FAILED` + `error_message`(한 줄 사유), `fonts` v1 도 `FAILED`.
- ⚠ **한 번 처리하면 상태가 바뀌어 같은 작업을 다시 못 돌린다.** 다시 하려면 BE(나애님)에게 `QUEUED` 로 되돌려 달라고 한다. 그래서 `--dry-run` 으로 먼저 충분히 확인한다.
- `--watch`: `QUEUED` 작업을 오래된 순으로 15초마다 찾아 처리 (Colab 용, 시작할 때 확인 한 번).
- 옵션 요약: `--dry-run`, `--yes`(확인 생략).

## 불량 칸 검사
AI 쪽에서는 하지 않는다. 사용자 템플릿 등록 직후 BE·검사 모델(채현님)이 불량 칸을 찾아 재작성을 요구하고(`NEEDS_REWRITE`), 재작성까지 끝난 칸만 `QUEUED` 로 AI 에 넘어온다. AI 는 받은 칸을 그대로 쓴다.

## 입출력 규칙
- 칸 이름·dict 키는 BE 형식 `U+XXXX`(대문자 16진수). 글자 이미지는 DM-Font 형식(128×128, 흰 배경 255 / 검은 글씨 0).
- `font_jobs` 는 `status`, `error_message` 만 바꾼다 (나머지는 BE 담당). `fonts` v1 행은 BE 가 만들어 두므로 `READY` 로 바꾸기만 한다.
- 버킷: `cells/{jobId}/U+XXXX.png`, `fonts/{user_id}/{jobId}_v1.ttf`, `reports/{jobId}.json`.

## 알려진 한계
- 참조 40자에 없는 자모가 들어간 한글은 만들 수 없다 (`report.json` 의 `missing_chars`). 새 템플릿 40자는 모든 자모를 덮도록 골랐다.
- 폰트에는 한글 2,350자(KS X 1001)와 기호만 들어간다. `x` `f` `²` 같은 영문·위첨자는 BE 가 따로 처리한다.
- `,` `.` 는 사용자가 쓴 `−`(U+2212) 칸으로 규칙 생성한다. `−` 칸이 없으면 이 둘은 건너뛴다(`report.json` 의 `skipped`).
- 실제 DB 실행은 `retry_of` 가 있는 작업 1건(Colab T4)에서 `DONE`·업로드까지 확인했다. `retry_of` 없는 작업의 실제 실행과 실패(`FAILED`) 기록의 실제 DB 확인은 아직이다 (가짜 클라이언트로만 시험).
