"""칸 이미지(원본 해상도, 흑백/컬러 무관) -> DM-Font 입력 (128x128, 흰 배경 255 / 검은 글씨 0)."""
import cv2
import numpy as np


def normalize_cell(gray, cfg):
    """흰 배경 보정 -> 이진화 -> 작은 잡티 제거 -> 잉크 상자 기준 가운데 정렬(긴 변 dm_side). 글씨가 없으면 None.
    왜: 사진 그림자·얇은/굵은 펜 차이를 줄이고, DM-Font 학습 분포(글자가 캔버스를 꽉 채우고 가운데)에 맞추기 위해."""
    p = cfg["preprocess"]
    g = gray.astype(np.float32)
    # 1) 배경 보정: 큰 커널로 닫아 글씨를 지운 배경 추정 후 나눔 (그림자 제거)
    k = p["bg_kernel"]
    bg = cv2.GaussianBlur(cv2.morphologyEx(gray, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8)), (0, 0), k / 4).astype(np.float32)
    norm = np.clip(g * 255.0 / np.maximum(bg, 1), 0, 255).astype(np.uint8)
    # 2) 이진화 (Otsu) + 너무 옅은 칸(글씨 없음) 거름
    t, _ = cv2.threshold(norm, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    t = min(t, p["max_thresh"])
    mask = (norm <= t).astype(np.uint8)  # <= : 흑/백 두 값뿐인 이미지는 Otsu 임계가 0이 되기 때문
    # 3) 잡티 제거
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    keep = np.zeros(n, bool)
    keep[1:] = st[1:, cv2.CC_STAT_AREA] >= p["noise_min_area"]
    mask = keep[lab]
    if mask.sum() < p["min_ink_px"]:
        return None
    # 4) 잉크 상자 잘라 긴 변을 dm_side로 맞춰 캔버스 가운데에 놓음 (회색조로 크기 조절해 가장자리 부드럽게)
    ys, xs = np.where(mask)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    crop = np.where(mask[y0:y1, x0:x1], norm[y0:y1, x0:x1], 255).astype(np.uint8)
    h, w = crop.shape
    s = cfg["dm_side"] / max(w, h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    crop = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    C = cfg["canvas"]
    out = np.full((C, C), 255, np.uint8)
    ox, oy = (C - nw) // 2, (C - nh) // 2
    out[oy:oy + nh, ox:ox + nw] = crop
    return out
