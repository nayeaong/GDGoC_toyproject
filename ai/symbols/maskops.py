"""잉크 마스크(bool, True=잉크) 기본 연산. 모든 부품은 잉크 상자로 잘린 마스크로 다룬다.
chae_compose_symbols.py 의 연산을 가져와 정리했다(수정 없이 복사한 코드는 아님)."""
import math

import cv2
import numpy as np
from skimage.morphology import skeletonize


def crop(m):
    """잉크 상자로 자른다. 잉크가 없으면 빈 배열."""
    ys, xs = np.nonzero(m)
    if len(ys) == 0:
        return m[:0, :0]
    return m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def pad(m, p):
    return np.pad(m, p, constant_values=False)


def thickness(m):
    """골격 위 거리값 평균 x 2 = 획 굵기(px). 가장자리 잉크를 위해 한 줄 덧대고 잰다."""
    p = pad(m, 1)
    dist = cv2.distanceTransform(p.astype(np.uint8), cv2.DIST_L2, 5)
    sk = skeletonize(p)
    return float(dist[sk].mean() * 2) if sk.any() else 0.0


def redraw(m, t):
    """골격을 뽑아 굵기 t 로 다시 그린다. 왜: 크기를 바꾼 부품의 굵기를 사용자 굵기로 되돌리려고."""
    r = max((t - 1) / 2, 0)
    p = pad(m, int(math.ceil(r)) + 2)
    sk = skeletonize(p)
    if not sk.any():
        return m
    dist = cv2.distanceTransform((~sk).astype(np.uint8), cv2.DIST_L2, 5)
    return crop(dist <= r + 1e-6)


def resize_xy(m, w=None, h=None):
    """가로 w, 세로 h(px)로 바꾼다(None 이면 그대로). 가로만 바꾸면 세로 굵기는 유지된다."""
    H, W = m.shape
    nw, nh = max(1, round(w if w else W)), max(1, round(h if h else H))
    if (nw, nh) == (W, H):
        return m
    f = cv2.resize(m.astype(np.float32), (nw, nh),
                   interpolation=cv2.INTER_AREA if nw * nh < W * H else cv2.INTER_LINEAR)
    out = f >= 0.5
    return crop(out) if out.any() else crop(f >= f.max() * 0.5)


def scale(m, k):
    """가로세로 같은 배율 k."""
    return resize_xy(m, m.shape[1] * k, m.shape[0] * k)


def rotate(m, deg):
    """반시계 방향 deg 도 회전(잘리지 않게 캔버스 확장)."""
    h, w = m.shape
    d = int(math.ceil(math.hypot(h, w))) + 4
    c = np.zeros((d, d), np.float32)
    y0, x0 = (d - h) // 2, (d - w) // 2
    c[y0:y0 + h, x0:x0 + w] = m
    M = cv2.getRotationMatrix2D((d / 2, d / 2), deg, 1.0)
    return crop(cv2.warpAffine(c, M, (d, d), flags=cv2.INTER_LINEAR) >= 0.5)


def slant(m):
    """2차 모멘트 기울기 mu11/mu02 (y 가 1 늘 때 x 가 늘어나는 양)."""
    mo = cv2.moments(m.astype(np.uint8), binaryImage=True)
    return mo["mu11"] / mo["mu02"] if mo["mu02"] > 0 else 0.0


def shear(m, s):
    """x' = x + s*(y - cy)."""
    h, w = m.shape
    p = int(math.ceil(abs(s) * h)) + 2
    cy = (h - 1) / 2
    M = np.float32([[1, s, -s * cy + p], [0, 1, 0]])
    return crop(cv2.warpAffine(m.astype(np.float32), M, (w + 2 * p, h), flags=cv2.INTER_LINEAR) >= 0.5)


def bar_angle(m):
    """주축 각도(도). 화면 기준으로 오른쪽이 내려가면 +."""
    mo = cv2.moments(m.astype(np.uint8), binaryImage=True)
    return math.degrees(0.5 * math.atan2(2 * mo["mu11"], mo["mu20"] - mo["mu02"]))


def mirror(m, gain, cap):
    """기울기를 지우고 좌우 반전한 뒤 원래 기울기에 gain 을 곱해 다시 준다(한도 cap).
    왜: ( 가 기운 채로 뒤집으면 ) 가 / 처럼 보인다. 기울기를 먼저 빼고 반전한다."""
    s = float(np.clip(slant(m), -cap, cap))
    return shear(np.fliplr(shear(m, -s)), s * gain), s


def compose(parts):
    """parts: [(마스크, cx, cy)] 각 부품 상자 중심을 공통 좌표에 놓고 합친다."""
    boxes = []
    for m, cx, cy in parts:
        h, w = m.shape
        boxes.append((m, round(cx - (w - 1) / 2), round(cy - (h - 1) / 2)))
    X0, Y0 = min(b[1] for b in boxes), min(b[2] for b in boxes)
    X1 = max(b[1] + b[0].shape[1] for b in boxes)
    Y1 = max(b[2] + b[0].shape[0] for b in boxes)
    out = np.zeros((Y1 - Y0, X1 - X0), bool)
    for m, x0, y0 in boxes:
        out[y0 - Y0:y0 - Y0 + m.shape[0], x0 - X0:x0 - X0 + m.shape[1]] |= m
    return crop(out)


def disk(d):
    """지름 d(px) 의 채운 원."""
    n = int(math.ceil(d)) + 2
    yy, xx = np.mgrid[:n, :n]
    c = (n - 1) / 2
    return crop((yy - c) ** 2 + (xx - c) ** 2 <= (d / 2) ** 2)


def set_bar_thickness(m, t):
    """가로 막대의 굵기를 세로로 줄이거나 늘려 t 에 맞춘다(획 끝 모양 유지). 기울었으면 수평으로 돌렸다 되돌린다."""
    a = bar_angle(m)
    flat = rotate(m, a) if abs(a) > 0.5 else m
    cur = thickness(flat)
    if cur <= 0 or abs(cur - t) < 0.05:
        return m
    flat = resize_xy(flat, h=flat.shape[0] * t / cur)
    return rotate(flat, -a) if abs(a) > 0.5 else flat
