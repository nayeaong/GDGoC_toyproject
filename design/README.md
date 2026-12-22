# 슥삭 Figma
- https://www.figma.com/design/OLsMUvtOCjzCP4HtxlnQ6K/%EC%8A%A5%EC%82%AD-Seuksak?node-id=0-1&t=6BnTYvvaUpbgL9GG-1

---

# 슥삭 디자인 가이드

슥삭(SeukSak)의 일관된 사용자 경험과 빠른 UI 구현을 위한 디자인 가이드

---

### 1. Logotype
- **Korean**

![슥삭 한글 로고](logotype_korean.svg)

- **English**

![SeukSak 영문 로고](logotype_english.svg)

---

### 2. Color Palette

| Name | Hex | Usage |
| --- | --- | --- |
| **Yellow** | `#FFBD43` | Primary / Accent / CTA 버튼 |
| **Beige** | `#FFFCF7` | Sub Background / 카드 내부 |
| **Beige 2** | `#F5F4F0` | Main Background |
| **Gray** | `#555555` | 기본 텍스트 (`#000000` 대체 사용) |
| **Gray 2** | `#9A9A9A` | Stroke / 보조 텍스트 |

> **NG:** 눈의 피로를 줄이기 위해 Black (`#000000`)은 사용하지 않으며, Gray (`#555555`)로 대체

---

### 3. Typography
- **Font Family:** `Pretendard`

| Weight | Size (px) |
| :--- | :--- |
| **Bold** | `32`, `20` |
| **SemiBold** | `30`, `24`, `20`, `16` |
| **Medium** | `30`, `24`, `20`, `16` |
| **Regular** | `20`, `16` |

---

### 4. Spacing & Layout Rules
- **Grid / Button Gap:** `8px` 배수 시스템 (`8px` / `16px` / `32px` ...)
- **Padding:** 세로/가로 `8px` (일부 버튼 가로 `16px`)
- **Border Radius:** `8px`
- **Stroke:** `1px`

---

### 5. Components & States
주요 버튼(Outline, Filled, 수식 기호 버튼, 아이콘 버튼 등)은 아래 3가지 상태를 기준으로 구현
- **Default:** 기본 상태
- **Hover:** 마우스 오버 시 명도·채도 강조
- **Active:** 클릭 및 선택 시 활성 상태 강조
