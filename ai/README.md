# AI파트: 손글씨 폰트 생성

사용자의 손글씨를 받아, 한글 2,350자와 수식 기호가 들어간 나만의 `.ttf` 폰트를 만든다.
<br>

## 전체 처리 흐름
BE에서 작업 번호 하나를 받아 **칸 받기 → 검증 → 기호 생성 → 한글 생성 → .ttf 변환 → 저장**을 처리한다.<br>

[①](#step1) 칸별로 잘려진 사용자 손글씨 이미지 불러오기<br>
[②](#step2) 불량 칸 검사<br>
[③](#step3) 기호 생성<br>
[④](#step4) 한글 생성<br>
[⑤](#step5) .ttf 변환 후 저장<br>

<a id="step1"></a>
## ① 칸별로 잘려진 사용자 손글씨 이미지 불러오기

Supabase Storage `cells/{jobId}/` 에서 `U+XXXX.png` 칸 이미지를 읽어 오는 부분

<a id="step2"></a>
## ② 불량 칸 검사 — `hangul_verifier/`
사용자가 쓴 한글 칸이 템플릿에 지정된 글자와 맞는지 분류 모델로 확인해, 비어 있거나 다른 글자를 쓴 칸을 찾아내는 부분

- 검사 대상: `cells/{jobId}/` 의 칸 중 한글 음절(U+AC00~U+D7A3) 칸만 검사한다. 기호 칸은 검사하지 않는다. KS X 1001 2,350자 밖의 한글은 건너뛰고 `skipped_not_in_2350` 에 남긴다.
- 전처리 (`preprocess.py`): Otsu 이진화(글씨 비율이 0.5를 넘으면 반전) → 4px 미만 잡티 제거 → 글씨 바운딩 박스만 잘라 정사각형으로 만든 뒤 긴 변 76px, 가로 가운데·세로는 가운데보다 14px 아래에 놓은 128×128 이미지 → 64×64로 줄여 모델에 넣는다.
- 모델 (`verify.py`): ResNet-18 구조의 한글 2,350자 분류기(`HangulNet`, 64×64 흑백 입력). val 데이터 10,462장 기준 top-1 정확도 약 99.0%(epoch 18). 자세한 모델 학습 방법은 [여기](hangul_verifier/README.md)를 참고한다.
- 판정: 칸마다 아래 넷 중 하나로 판정한다. 기준값은 `thresholds.json` 에 있다.

| 판정 | 조건 |
|---|---|
| `UNREADABLE` | 전처리 후 글씨가 없음(빈 칸) |  
| `LOW_CONFIDENCE` | 최고 확률 < `t_low`(0.4253), 또는 아래 둘 다 아님 |  
| `PASS` | P(기대 글자) ≥ `t_pass`(0.0683) |  
| `WRONG_CHAR` | 1위가 기대 글자가 아니고 P(1위) ≥ `t_wrong`(0.0) |

- 결과 기록 (`verify_supabase.ipynb`):
  - `PASS` 가 아닌 칸이 하나라도 있으면 `font_jobs.status = NEEDS_REWRITE`, 모두 `PASS` 면 `GENERATING` 으로 바꾼다. 이때 `progress = 20`, `bad_cells = [{codepoint}, ...]` 를 함께 기록한다.
  - 칸별 상세 결과(판정, P(기대 글자), 상위 3개 글자와 확률)와 사용한 기준값은 Storage `reports/{jobId}/verify.json` 에 올린다. 이 파일을 올리지 못해도 작업은 계속한다.
  - `retry_of` 가 있는 작업(재작성)은 검사 없이 바로 `GENERATING` 으로 넘긴다.
  - 오류가 나면 `FAILED` 와 `error_message = "칸 검증 실패: ..."` 를 남긴다.

<a id="step3"></a>
## ③ 기호 생성 — `symbols/`

입력 20개 (숫자 `0~9`, `− < ( | [ { √ π ∫ Σ`) 로 **출력 기호 39종**을 만드는 부분

- 칸마다 배경 보정, 잡티·테두리선 제거를 하고 사용자 글씨 높이·획 굵기·기울기를 잰다.

- 사용자 획을 그대로 활용해서 새 기호를 조합한다.

  - `−` 를 늘리고 돌려서 `+ × ÷ = ± ≠`

  - `<` 를 뒤집어서 `>`, `<` 와 `−` 를 합쳐서 `≤ ≥ → ← ↔`

  - `( [ {` 를 뒤집어서 `) ] }`, `8` 을 돌려서 `∞`, `0` 과 `−` 로 `θ`

  - `−` 의 굵기로 `,` `.` 생성

- 칸마다 들쭉날쭉한 글씨 크기를 기호별 비율 범위 안으로 맞춰, 수식 안에서 튀지 않게 한다.

- 비율 값은 CROHME 손글씨 수식 데이터로 튜닝했다 (`symbols/config.yaml`).

<a id="step4"></a>
## ④ 한글 생성 — `hangul/`

DM-Font 가 **한글 2,350자**를 생성하는 부분

- 한글 칸을 DM-Font 입력 형식(128×128, 흰 배경·검은 글씨, 가운데 정렬)으로 전처리한다.

- 참조 글자를 초성·중성·종성으로 분해해 자모 커버리지를 확인한다.

- 사용자가 직접 쓴 참조 글자는 생성 결과 대신 사용자 글씨를 그대로 넣는다.

- 칸 60개 기준 Colab T4 약 3.6분, Windows CPU 약 5분이 소요된다.

<a id="step5"></a>
## ⑤ .ttf 변환 후 저장 — `font/`

만들어진 글자들을 ttf로 변환하고 저장하는 부분이다.

- 한글 + 기호 글자 PNG 를 potrace 로 벡터 외곽선으로 바꾼다.

- fontTools 로 TrueType(`.ttf`) 폰트를 만든다. 바닥선·글자 폭·좌우 여백을 맞춘다.

- `verify_ttf.py` 로 문장을 렌더링해서 빠진 글자가 없는지 확인할 수 있다.

- 로컬: `work/{jobId}/out/` 에 `.ttf` 와 `report.json`가 저장된다.

- Supabase에서는 Storage에 `fonts/{user_id}/{jobId}_v1.ttf`, `reports/{jobId}.json` 업로드 후 `fonts` v1 행을 `READY` 로 바꾼다.

- `report.json` 에는 단계별 처리 시간, 만들지 못한 글자(`missing_chars`), 건너뛴 기호(`skipped`)가 남는다.

- 어느 단계에서 오류가 나도 `FAILED` 와 한 줄 사유를 남긴다.


## 폴더 구조
| 폴더 | 역할 |
|---|---|
| `run_job.py` | ★ 한 번에 처리 (칸 받기 → 기호 → 한글 → `.ttf` → 저장) |
| `common/` | `Job`, 경로, 입출력(`io_local`, `io_supabase`), 글자 규격(`glyph_spec.yaml`) |
| `hangul_verifier/` | 불량 칸 검사: 전처리(`preprocess.py`), 2,350자 분류 모델·판정(`verify.py`), 기준값(`thresholds.json`), 클래스 목록(`label_map.json`), Supabase 연결 노트북(`verify_supabase.ipynb`) |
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
- **라이선스**: DM-Font 의 `modules.py` 는 FUNIT 코드라 비상업 라이선스. 상업 서비스 전 확인 필요.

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
2. **dry-run** — Storage 에서 칸만 읽어 로컬에서 끝까지 돌린다. DB·Storage 에 아무것도 쓰지 않는다.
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

## 입출력 규칙
- 칸 이름·dict 키는 BE 형식 `U+XXXX`(대문자 16진수). 글자 이미지는 DM-Font 형식(128×128, 흰 배경 255 / 검은 글씨 0).
- `font_jobs` 는 `status`, `error_message` 만 바꾼다 (나머지는 BE 담당). `fonts` v1 행은 BE 가 만들어 두므로 `READY` 로 바꾸기만 한다.
- 버킷: `cells/{jobId}/U+XXXX.png`, `fonts/{user_id}/{jobId}_v1.ttf`, `reports/{jobId}.json`.

## 알려진 한계
- 참조 40자에 없는 자모가 들어간 한글은 만들 수 없다 (`report.json` 의 `missing_chars`). 새 템플릿 40자는 모든 자모를 덮도록 골랐다.
- 폰트에는 한글 2,350자(KS X 1001)와 기호만 들어간다. `x` `f` `²` 같은 영문·위첨자는 BE 가 따로 처리한다.
- `,` `.` 는 사용자가 쓴 `−`(U+2212) 칸으로 규칙 생성한다. `−` 칸이 없으면 이 둘은 건너뛴다(`report.json` 의 `skipped`).
