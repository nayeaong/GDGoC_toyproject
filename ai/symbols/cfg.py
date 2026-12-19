"""설정 읽기: config.yaml + tuned 덮어쓰기 + 공통 글자 규격(glyph_spec.yaml)."""
import copy
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]          # ai/
CONFIG_PATH = Path(__file__).with_name("config.yaml")


def _merge(a, b):
    """b 를 a 위에 깊게 덮어쓴다(a 는 건드리지 않음)."""
    out = copy.deepcopy(a)
    for k, v in b.items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def load_config(path=None, overrides=None):
    """config.yaml 을 읽어 tuned 값을 rules 에 덮어쓴 설정 dict 를 돌려준다. overrides 는 rules 에 한 번 더 덮는다(튜닝용)."""
    cfg = yaml.safe_load(Path(path or CONFIG_PATH).read_text(encoding="utf-8"))
    cfg["rules"] = _merge(cfg["rules"], cfg.pop("tuned", None) or {})
    if overrides:
        cfg["rules"] = _merge(cfg["rules"], overrides)
    cfg["spec"], cfg["spec_path"] = load_spec(cfg)
    cfg["spec"].setdefault("center_x", (cfg["spec"]["canvas"] - 1) / 2)   # 공통 규격에 없으면 칸 가운데
    cfg["spec"].setdefault("margin", cfg["output"]["margin"])
    return cfg


def load_spec(cfg):
    """paths.glyph_spec_candidates 중 처음 있는 파일을 읽는다. 어느 파일을 썼는지도 돌려준다."""
    for c in cfg["paths"]["glyph_spec_candidates"]:
        p = (ROOT / c).resolve()
        if p.exists():
            return yaml.safe_load(p.read_text(encoding="utf-8")), str(p)
    raise FileNotFoundError("glyph_spec.yaml 을 찾을 수 없다: " + ", ".join(cfg["paths"]["glyph_spec_candidates"]))
