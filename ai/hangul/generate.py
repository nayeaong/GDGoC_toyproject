"""DM-Font 래퍼: 원본 코드는 수정하지 않고 import해서 감싼다."""
import sys
from pathlib import Path

import numpy as np
import torch
import yaml

from common.paths import load_paths

HERE = Path(__file__).resolve().parent


def load_config(path=HERE / "config.yaml"):
    """hangul/config.yaml(옵션)을 읽고, 모델 경로(dmfont_dir, ckpt)는 configs/paths.yaml 에서 가져온다 (환경변수로 덮어쓰기 가능)."""
    cfg = yaml.safe_load(open(path, encoding="utf-8"))
    paths = load_paths()
    cfg["dmfont_dir"], cfg["ckpt"] = paths["dmfont_dir"], paths["ckpt"]
    cfg["device"] = ("cuda" if torch.cuda.is_available() else "cpu") if cfg["device"] == "auto" else cfg["device"]
    return cfg


class DMFontGenerator:
    """모델은 한 번만 로드하고, 작업(사용자)마다 reset_dynamic_memory()를 호출한다."""

    def __init__(self, cfg):
        self.cfg = cfg
        if not (cfg["dmfont_dir"] / "models").is_dir() or not Path(cfg["ckpt"]).is_file():
            raise FileNotFoundError(f"DM-Font 코드/체크포인트가 없음: {cfg['dmfont_dir']}, {cfg['ckpt']} (python scripts/download_models.py 로 받기)")
        sys.path.insert(0, str(cfg["dmfont_dir"]))  # 원본 모듈(models, datasets)을 import하기 위함
        from sconf import Config
        from models import MACore
        import datasets.kor_decompose as kor

        self.kor = kor
        mcfg = Config(str(cfg["dmfont_dir"] / cfg["dmfont_cfg"]))
        self.gen = MACore(1, mcfg["C"], 1, **mcfg.get("g_args", {}),
                          n_comps=kor.N_COMPONENTS, n_comp_types=3, language="kor")
        ckpt = torch.load(cfg["ckpt"], map_location="cpu", weights_only=False)
        self.gen.load_state_dict(ckpt["generator_ema"])
        self.gen.to(cfg["device"]).eval()

    def decompose(self, ch):
        """한글 1자 -> (초성, 중성, 종성) 번호."""
        return self.kor.decompose(ch)

    @torch.no_grad()
    def generate(self, ref_imgs, targets, style_id=0, on_progress=None):
        """ref_imgs: {글자: 128x128 uint8 (0=검정 글씨, 255=흰 종이)}, targets: 만들 글자 목록.
        반환: {글자: 128x128 uint8}. 한 글자 실패해도 경고만 남기고 계속."""
        dev, B = self.cfg["device"], self.cfg["batch_size"]
        self.gen.reset_dynamic_memory()
        chars = list(ref_imgs)
        imgs = torch.from_numpy(np.stack([ref_imgs[c] for c in chars])).float()
        imgs = (imgs / 127.5 - 1).unsqueeze(1).to(dev)            # 0~255 -> -1~1
        ids = torch.tensor([self.decompose(c) for c in chars]).to(dev)
        sid = torch.full((len(chars),), style_id, dtype=torch.long, device=dev)
        self.gen.encode_write(sid, ids, imgs)
        out = {}
        for i in range(0, len(targets), B):
            batch = targets[i:i + B]
            try:
                t = torch.tensor([self.decompose(c) for c in batch]).to(dev)
                s = torch.full((len(batch),), style_id, dtype=torch.long, device=dev)
                o = self.gen.read_decode(s, t).clamp(-1, 1).cpu().numpy()[:, 0]
                for c, a in zip(batch, o):
                    out[c] = ((a + 1) * 127.5).round().astype(np.uint8)
            except Exception as e:  # 일부 글자(자모 부족 등) 실패 시 계속
                print(f"[경고] 배치 {i} 생성 실패: {e}")
            if on_progress:
                on_progress(min(i + B, len(targets)), len(targets))
        return out
