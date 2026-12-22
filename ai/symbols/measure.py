"""사용자 특징 재기: 숫자 높이, 바닥선, 획 굵기, 기울기 (숫자·입력 기호 기준, 중간값)."""
import math

import numpy as np

from symbols.maskops import slant, thickness


def _digits(masks):
    return {cp: m for cp, m in masks.items() if "U+0030" <= cp <= "U+0039"}


def measure(masks, infos, cfg):
    """masks: {cp: 마스크}, infos: {cp: preprocess 정보}.
    H: 숫자 높이 중간값(px). 숫자가 하나도 없으면 다른 입력의 높이를 fit 비율로 환산해서 쓴다.
    T: 획 굵기 중간값. slant: 기울기 기준 글자들의 중간값(tan). baseline_cell: 칸 안에서 숫자 바닥선 y 중간값."""
    dig = _digits(masks)
    warn = []
    if dig:
        H = float(np.median([m.shape[0] for m in dig.values()]))
        basis = list(dig.values())
    else:
        est = [m.shape[0] / cfg["rules"]["fit"][cp]["ratio"] for cp, m in masks.items()
               if cfg["rules"]["fit"].get(cp, {}).get("dim") == "h"]  # 숫자 없을 때만: 다른 기호 높이로 추정
        if not est:
            raise ValueError("숫자도 높이를 가늠할 입력도 없어 사용자 특징을 잴 수 없다")
        H = float(np.median(est))
        basis = list(masks.values())
        warn.append("숫자 입력이 없어 다른 기호로 숫자 높이를 추정")
    T = float(np.median([thickness(m) for m in basis]))
    ref = [slant(masks[cp]) for cp in cfg["measure"]["slant_ref"] if cp in masks]
    s = float(np.median(ref)) if ref else 0.0
    if not ref:
        warn.append("기울기 기준 글자가 없어 기울기 0으로 둠")
    bottoms = [infos[cp]["box"][3] for cp in dig if infos[cp].get("box")]
    return {"H": H, "T": T, "slant": s, "slant_deg": math.degrees(math.atan(s)),
            "baseline_cell": float(np.median(bottoms)) if bottoms else None,
            "n_digits": len(dig), "warnings": warn}
