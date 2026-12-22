"""칸 이미지(회색조 배열) -> 잉크 마스크. 크기·배경이 제각각인 원본 크롭도 받는다."""
import cv2
import numpy as np

from symbols.maskops import crop


def load_mask(gray, cfg):
    """흰 배경 보정 -> 이진화 -> 칸 테두리선·잡티 제거 -> 잉크 상자로 자르기.
    돌려주는 값: (마스크, 정보). 빈 칸이면 마스크 크기가 0.
    정보 box = 칸 안에서 잉크 상자 위치 (x0, y0, x1, y1) — 바닥선 측정에 쓴다."""
    p = cfg["preprocess"]
    g = gray.astype(np.float32)
    border = np.concatenate([g[0], g[-1], g[:, 0], g[:, -1]])
    inverted = bool(np.median(border) < 128)
    if inverted:
        g = 255 - g
    # 그림자·회색 종이: 획보다 넓은 창의 최댓값(=주변 종이 밝기)으로 나눠 배경을 흰색으로 편다.
    k = max(15, min(g.shape) // p["bg_window_div"]) | 1
    bg = cv2.GaussianBlur(cv2.dilate(g, np.ones((k, k), np.uint8)), (k, k), 0)
    g = np.clip(g / np.maximum(bg, 1) * 255, 0, 255).astype(np.uint8)
    empty = (np.zeros((0, 0), bool), {"inverted": inverted, "box": None})
    if cv2.erode(cv2.GaussianBlur(g, (3, 3), 0), None).min() > p["empty_min_dark"]:
        return empty
    thr, _ = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    m = g <= thr  # 0/255 이진 이미지는 Otsu 값이 0이라 < 를 쓰면 잉크가 사라진다
    H, W = m.shape
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    total = max(1, int(m.sum()))
    for i in range(1, n):
        x, y, w, h, area = st[i]
        touches = x <= 1 or y <= 1 or x + w >= W - 1 or y + h >= H - 1
        border_line = touches and (w >= p["border_line_frac"] * W or h >= p["border_line_frac"] * H)
        speck = area < p["min_speck"] or area < p["speck_frac"] * total
        if border_line or speck:
            m[lab == i] = False
    ys, xs = np.nonzero(m)
    if len(ys) == 0:
        return empty
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return crop(m), {"inverted": inverted, "box": box, "cell_hw": (H, W)}
