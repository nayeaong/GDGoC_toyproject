# API 명세서 (백엔드 제공)

### 배포 정보 (2026-12-10)

- 서버 : https://gdgoc-handwriting.onrender.com (테스트 화면 `/docs`)
- 무료 서버라 15분 쉬면 잠듦 → 첫 요청 30초~1분
- 지금 쓸 수 있는 API : 사진 업로드, 문서 저장 · 목록 · 상세 · 수정 · 삭제 (나머지는 추후)
- 로그인 : supabase-js `signInWithOAuth({ provider: "google" })`, Supabase 주소 · 키는 따로 공유 (`.env.local`)
- 사용 순서 : 로그인 → 사진 업로드(2) → 폰트 생성 요청(3) → 상태 조회(4) → 폰트 목록(5) → 문서(6~10) → PDF(11)
- CORS 허용 포트 : 3000, 5173
- 서버 규칙 : 제목 1~100자, fontSize 8~72 정수, lineHeight 0~5, letterSpacing -5~20

### 공통 사항

- Base URL : `/api/v1`
- 인증 : 모든 요청 헤더에 Supabase access token 포함

  ```
  Authorization: Bearer {access_token}
  ```

- 에러 응답

  ```json
  {
    "error": {
      "code": "FONT_NOT_READY",
      "message": "폰트 생성 중"
    }
  }
  ```

  | HTTP | code | 설명 |
  | --- | --- | --- |
  | 400 | INVALID_INPUT | 필수 값 누락, 형식 오류 |
  | 401 | UNAUTHORIZED | 토큰 없음, 만료 |
  | 403 | FORBIDDEN | 다른 사용자의 데이터 접근 |
  | 404 | NOT_FOUND | 없는 id |
  | 409 | FONT_NOT_READY | 아직 생성되지 않은 폰트 버전 요청 |
  | 413 | FILE_TOO_LARGE | 업로드 파일 10MB 초과 |
  | 500 | INTERNAL_ERROR | 서버 오류 |
  | 502 | AI_SERVER_ERROR | AI 서버 응답 실패 |

---

### API 목록

| # | 서비스 단계 | 메서드 | 주소 | 설명 |
| --- | --- | --- | --- | --- |
| 1 | 로그인 후 | GET | /users/me | 내 정보 조회 |
| 2 | 손글씨 등록 | POST | /samples | 손글씨 사진 업로드 |
| 3 | 폰트 만들기 | POST | /font-jobs | 폰트 생성 요청 |
| 4 | " | GET | /font-jobs/{jobId} | 폰트 생성 상태 조회 |
| 5 | 폰트 적용 | GET | /fonts | 내 폰트 목록 조회 |
| 6 | 글 쓰기 | POST | /documents | 문서 저장 |
| 7 | " | GET | /documents | 문서 목록 조회 |
| 8 | " | GET | /documents/{documentId} | 문서 상세 조회 |
| 9 | " | PUT | /documents/{documentId} | 문서 수정 |
| 10 | " | DELETE | /documents/{documentId} | 문서 삭제 |
| 11 | PDF | POST | /pdf | PDF 생성 |

### 상세정보

### 1. 내 정보 조회

- `GET` `/users/me`
- **Response**

  ```json
  {
    "id": "user-uuid",
    "email": "test@gmail.com",
    "name": "홍길동"
  }
  ```

### 2. 손글씨 사진 업로드

- `POST` `/samples`
- **Request** (multipart/form-data)

  | 필드 | 타입 | 설명 |
  | --- | --- | --- |
  | file | File | png, jpg / 10MB 이하 |
  | source | String | upload, camera, pen |
- **Response**

  ```json
  { "sampleId": 3 }
  ```

### 3. 폰트 생성 요청

- `POST` `/font-jobs`
- **Request**

  ```json
  { "sampleId": 3 }
  ```

- **Response**

  ```json
  { "jobId": 7, "status": "QUEUED" }
  ```

### 4. 폰트 생성 상태 조회

- `GET` `/font-jobs/{jobId}`
- **Response**

  ```json
  {
    "jobId": 7,
    "status": "GENERATING",
    "progress": 45,
    "versions": { "v1": "PENDING", "v2": "PENDING", "v3": "PENDING" }
  }
  ```

  - status : QUEUED, PREPROCESSING, GENERATING, BUILDING_FONT, DONE, FAILED
  - 생성에 10~30분 소요, 3~5초 간격으로 조회
  - DONE이면 v1 사용 가능, v2/v3는 READY가 되면 사용 가능

### 5. 내 폰트 목록 조회

- `GET` `/fonts`
- **Response**

  ```json
  [
    {
      "fontId": 7,
      "versions": {
        "v1": "https://.../v1.ttf",
        "v2": "https://.../v2.ttf",
        "v3": null
      }
    }
  ]
  ```

  - 폰트 URL은 1시간 동안 유효
  - null은 아직 생성 중인 버전

### 6. 문서 저장

- `POST` `/documents`
- **Request**

  ```json
  {
    "title": "미적분 과제 3번",
    "content": "답은 $\\frac{1}{3}$ 이다",
    "settings": {
      "fontId": 7,
      "version": "v1",
      "background": "lined",
      "fontSize": 16,
      "lineHeight": 1.8,
      "letterSpacing": 0
    }
  }
  ```

- **Response**

  ```json
  { "documentId": 12 }
  ```

  - content : 수식은 `$...$` (LaTeX)로 표기
  - background : blank, lined, grid

### 7. 문서 목록 조회

- `GET` `/documents`
- **Response**

  ```json
  [
    { "documentId": 12, "title": "미적분 과제 3번", "updatedAt": "2026-12-03T15:00:00" }
  ]
  ```

### 8. 문서 상세 조회

- `GET` `/documents/{documentId}`
- **Response**

  ```json
  {
    "documentId": 12,
    "title": "미적분 과제 3번",
    "content": "답은 $\\frac{1}{3}$ 이다",
    "settings": {
      "fontId": 7,
      "version": "v1",
      "background": "lined",
      "fontSize": 16,
      "lineHeight": 1.8,
      "letterSpacing": 0
    },
    "updatedAt": "2026-12-03T06:00:00+00:00"
  }
  ```

  - 시간은 UTC (+00:00) → 화면에 보여줄 때 한국 시간으로 변환

### 9. 문서 수정

- `PUT` `/documents/{documentId}`
- **Request** : 6번과 같은 형식
- **Response**

  ```json
  { "documentId": 12 }
  ```

### 10. 문서 삭제

- `DELETE` `/documents/{documentId}`
- **Response** : 204 No Content (응답 본문 없음)

### 11. PDF 생성

- `POST` `/pdf`
- **Request**

  ```json
  {
    "content": "답은 $\\frac{1}{3}$ 이다",
    "settings": {
      "fontId": 7,
      "version": "v2",
      "background": "grid",
      "fontSize": 16,
      "lineHeight": 1.8,
      "letterSpacing": 0
    },
    "header": { "studentId": "20241234", "name": "홍길동" }
  }
  ```

- **Response** : PDF 파일 (application/pdf), header는 선택 항목

---

### 백엔드 ↔ AI 서버

| # | 메서드 | 주소 | 설명 |
| --- | --- | --- | --- |
| A1 | POST | /jobs | 작업 등록 (jobId, image) |
| A2 | GET | /jobs/{jobId} | 상태 조회 (4번과 같은 형식) |
| A3 | GET | /jobs/{jobId}/fonts/{version} | 폰트 파일(.ttf) 반환 |

- 백엔드가 5초 간격으로 A2 조회, 60분 초과 시 실패 처리
- 작업은 한 번에 1개씩 요청
- A1 Request (multipart/form-data): `jobId` Number, `image` File → Response `{ "jobId": 7, "status": "QUEUED" }`
- A2 Response: 4번 형식 + `"error": null` (버전별 상태 PENDING, READY, FAILED / 실패 시 error에 사유 한 줄)
- A3 Response: 폰트 파일 (font/ttf), 아직 생성 전이면 409

---

### DB 테이블 (Supabase)

| 테이블 | 내용 |
| --- | --- |
| samples | 업로드한 사진 정보, Storage 경로 |
| font_jobs | 폰트 생성 작업, 상태, 진행률 |
| fonts | 버전별(v1, v2, v3) 폰트 파일 경로 |
| documents | 문서 제목, 본문, 설정 |

- 사용자 정보는 Supabase Auth가 따로 관리 (auth.users)
- 모든 테이블에 user_id (Supabase 사용자 id) 포함
