"""출력 기호 만들기(조합·회전·반전) + 128 칸에 놓기. 비율은 전부 config.yaml 의 rules 에서 온다.
좌표 단위: 만드는 동안은 사용자 픽셀(H = 사용자 숫자 높이), 마지막 render 에서 한 번에 규격 크기로 줄인다."""
import math

import numpy as np

from symbols import maskops as mo


def fit_input(m, cp, H, rules, T):
    """입력 기호를 사용자 글씨 그대로 두되 크기가 범위(ratio±tol)를 벗어나면 가까운 한계로 맞춘다.
    왜: 칸마다 쓴 크기가 들쭉날쭉해서 수식 안에서 튀는 것을 막으려고."""
    f = rules["fit"].get("digit" if "U+0030" <= cp <= "U+0039" else cp)
    if not f:
        return m
    d = m.shape[0] if f["dim"] == "h" else m.shape[1]
    r = d / H
    lo, hi = f["ratio"] * (1 - f["tol"]), f["ratio"] * (1 + f["tol"])
    k = lo / r if r < lo else hi / r if r > hi else 1.0
    if abs(k - 1) <= 1e-3:
        return m
    m = mo.scale(m, k)
    return mo.redraw(m, T) if abs(k - 1) > rules["rethick_min"] else m   # 많이 키우거나 줄였으면 굵기를 사용자 굵기로 되돌린다


def _bar(minus_lvl, length, T):
    """수평 막대: − 를 가로로만 늘려 길이를 맞추고(세로 굵기 유지) 굵기를 T 에 맞춘다."""
    return mo.set_bar_thickness(mo.resize_xy(minus_lvl, w=max(2, length)), T)


def build(inp, feat, rules, only=None):
    """inp: {cp: 마스크(원본 크기)}. 돌려주는 값: ({cp: 마스크}, {cp: 메모}).
    입력이 없어 못 만드는 기호는 결과에 넣지 않는다(호출한 쪽이 needs 표로 이유를 적는다).
    only: 코드포인트 집합을 주면 그 기호(와 입력)만 만든다(튜닝 속도용)."""
    R, H, T = rules, feat["H"], feat["T"]
    want = lambda *cps: only is None or any(c in only for c in cps)
    out, info = {}, {}
    n = {cp: fit_input(m, cp, H, R, T) for cp, m in inp.items()}  # 크기 맞춘 입력
    for cp in n:
        out[cp] = n[cp]

    if "U+2212" in n:
        minus = n["U+2212"]
        ang = mo.bar_angle(minus)
        lvl = mo.rotate(minus, ang) if abs(ang) > R["level_min_deg"] else minus
        info["U+2212"] = f"기울기 {ang:+.1f}도" + (" → 조합엔 수평으로 보정" if lvl is not minus else "")
        sv = feat["slant"] * R["vbar_slant"]

        def vbar(length):
            v = np.rot90(_bar(lvl, length, T))
            return mo.shear(v, sv) if abs(sv) > 1e-3 else v

        if want("U+002B", "U+00D7", "U+00B1"):
            pl = mo.compose([(_bar(lvl, R["plus_len"] * H, T), 0, 0), (vbar(R["plus_len"] * H), 0, 0)])
            out["U+002B"] = pl
            L = R["times_size"] * H * math.sqrt(2)      # 45도 돌리면 상자 너비가 막대 길이/√2 가 되므로 처음부터 그 길이로 만든다(키우면 굵어짐)
            out["U+00D7"] = mo.rotate(mo.compose([(_bar(lvl, L, T), 0, 0), (np.rot90(_bar(lvl, L, T)), 0, 0)]), 45)
            low = np.fliplr(_bar(lvl, R["bar_len"] * R["eq_low_len"] * H, T))
            out["U+00B1"] = mo.compose([(pl, 0, 0), (low, 0, pl.shape[0] / 2 + R["pm_gap"] * H)])
        bar = _bar(lvl, R["bar_len"] * H, T)
        if want("U+00F7"):
            dot = mo.disk(R["dot_diam"] * T)
            g = R["div_gap"] * H
            out["U+00F7"] = mo.compose([(bar, 0, 0), (dot, 0, -g), (dot, 0, g)])
        if want("U+002E", "U+002C"):
            pdot = mo.disk(R["period_diam"] * T)                      # 마침표: 사용자 획 굵기 기준 작은 점
            out["U+002E"] = pdot
            tail = mo.rotate(_bar(lvl, R["comma_tail"] * H, T), R["comma_angle"])   # 쉼표 꼬리: 짧은 막대를 / 모양으로 세움
            th, tw = tail.shape
            out["U+002C"] = mo.compose([(pdot, 0, 0), (tail, -tw / 2 + pdot.shape[1] * R["comma_shift"], th / 2)])
        if want("U+003D", "U+2260"):
            eg = R["eq_gap"] * H / 2
            eq = mo.compose([(bar, 0, -eg), (np.fliplr(_bar(lvl, R["bar_len"] * R["eq_low_len"] * H, T)), 0, eg)])
            out["U+003D"] = eq
            sl_len = R["ne_len"] * eq.shape[0] / math.sin(math.radians(R["ne_angle"]))
            slash = mo.rotate(_bar(lvl, sl_len, T), R["ne_angle"])
            out["U+2260"] = mo.compose([(eq, 0, 0), (slash, 0, 0)])

    gt = None
    if "U+003C" in n:
        gt, s_lt = mo.mirror(n["U+003C"], R["slant_gain"], R["slant_cap"])
        out["U+003E"] = gt
        info["U+003E"] = f"< 기울기 {s_lt:+.3f}"
        if "U+2212" in n and want("U+2264", "U+2265", "U+2192", "U+2194", "U+2190"):
            for cp, sym in (("U+2264", n["U+003C"]), ("U+2265", gt)):
                sm = mo.scale(sym, R["le_height"] * H / sym.shape[0])
                lo_bar = _bar(lvl, max(sm.shape[1], R["le_bar"] * H), T)   # 막대는 < 보다 길게
                out[cp] = mo.compose([(sm, 0, 0), (lo_bar, 0, sm.shape[0] / 2 + R["le_gap"] * H)])
            a_len = R["arrow_len"] * H
            head = mo.scale(gt, R["head_size"] * a_len / gt.shape[0])
            head = mo.redraw(head, T)
            shaft = _bar(lvl, a_len, T)
            hx = a_len / 2 - head.shape[1] / 2           # 화살촉 오른쪽 끝 = 막대 오른쪽 끝
            right = mo.compose([(shaft, 0, 0), (head, hx, 0)])
            out["U+2192"] = right
            out["U+2190"] = np.fliplr(right)
            out["U+2194"] = mo.compose([(shaft, 0, 0), (head, hx, 0), (np.fliplr(head), -hx, 0)])

    for src, dst in (("U+0028", "U+0029"), ("U+005B", "U+005D"), ("U+007B", "U+007D")):
        if src in n:
            out[dst], s = mo.mirror(n[src], R["slant_gain"], R["slant_cap"])
            info[dst] = f"{src} 기울기 {s:+.3f}"

    if "U+0038" in n:
        r8 = mo.rotate(n["U+0038"], -90)
        out["U+221E"] = mo.redraw(mo.resize_xy(r8, w=R["inf_w"] * H, h=R["inf_h"] * H), T)   # 납작하게 눌러 굵어진 획을 되돌림
    if "U+0030" in n and "U+2212" in n:
        z = n["U+0030"]
        out["U+03B8"] = mo.compose([(z, 0, 0), (_bar(lvl, R["theta_bar"] * z.shape[1], T), 0, 0)])
    return out, info


def _place_cfg(cp, rules):
    """cp 의 놓을 위치 설정(반전 기호는 원본 것을 쓴다)."""
    p = rules["place"].get(rules["mirror_of"].get(cp, cp), {"anchor": "bottom", "y": 0.0})  # 숫자는 바닥선에
    y = rules["axis"] if p["y"] == "axis" else p["y"]
    return p["anchor"], float(y)


def render(m, cp, k, spec, rules, binarize=True, thr=0.5):
    """사용자 픽셀 마스크 m 을 배율 k 로 줄여 128 칸에 놓는다(가로 중심, 바닥선 기준).
    칸 가장자리(margin)를 넘으면 그만큼 더 줄인다. 돌려주는 값: (uint8 이미지, 경고 문자열 또는 None)."""
    C, DH, B = spec["canvas"], spec["digit_height"], spec["baseline_y"]
    anchor, y = _place_cfg(cp, rules)
    warn = None
    for _ in range(2):
        h, w = max(1, round(m.shape[0] * k)), max(1, round(m.shape[1] * k))
        f = _resize_float(m, w, h)
        yy = B - y * DH
        y0 = round(yy - h) if anchor == "bottom" else round(yy - (h - 1) / 2)
        x0 = round(spec["center_x"] - (w - 1) / 2)
        mg = spec["margin"]
        over = max(mg - y0, y0 + h - (C - mg), mg - x0, x0 + w - (C - mg), 0)
        if over == 0:
            break
        k *= max(0.3, 1 - over / max(h, w))      # 한 번 더 줄여서 다시 놓는다
        warn = "칸 가장자리를 넘어 줄임"
    img = np.zeros((C, C), np.float32)
    ys, xs = slice(max(y0, 0), min(y0 + h, C)), slice(max(x0, 0), min(x0 + w, C))
    img[ys, xs] = f[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]
    ink, bg = spec.get("ink", 0), spec.get("background", 255)      # 공통 규격의 글씨색·배경색
    out = np.where(img >= thr, ink, bg) if binarize else bg + (ink - bg) * img
    return np.rint(out).astype(np.uint8), warn


def _resize_float(m, w, h):
    """마스크를 (w, h) 로 줄여 0~1 잉크 비율 그림으로. 왜: 안티앨리어싱 후 한 번만 이진화하려고."""
    import cv2
    return cv2.resize(m.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA if w * h < m.size else cv2.INTER_LINEAR)
