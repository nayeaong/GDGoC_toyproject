"""경로를 한 곳에서 읽는다. 기준은 ai/ 폴더(이 파일 위치)이고 현재 작업 폴더와 무관하다. ../ 로 다른 폴더를 찾지 않는다."""
import os
from pathlib import Path

import yaml

AI_ROOT = Path(__file__).resolve().parents[1]
_ENV = {"dmfont_dir": "AI_DMFONT_DIR", "ckpt": "AI_DMFONT_CKPT", "work_dir": "AI_WORK_DIR"}


def _abs(s):
    p = Path(s)
    return p if p.is_absolute() else (AI_ROOT / p).resolve()


def load_paths():
    """configs/paths.yaml 을 읽어 모든 값을 절대경로(Path)로 돌려준다. 환경변수가 있으면 그 값이 우선."""
    raw = yaml.safe_load((AI_ROOT / "configs" / "paths.yaml").read_text(encoding="utf-8"))
    return {k: _abs(os.environ.get(_ENV.get(k, ""), v)) for k, v in raw.items()}


def load_pipeline():
    """configs/pipeline.yaml (진행률 구간, 버킷 이름 등)."""
    return yaml.safe_load((AI_ROOT / "configs" / "pipeline.yaml").read_text(encoding="utf-8"))
