"""한글 칸 검증 모듈 (학습 노트북과 서비스가 같이 쓴다).

  학습: train_classifier.ipynb가 이 파일의 build_model, downscale, u8_to_input을 import한다.
  서비스: verify_cell(image, expected_char) 한 번 호출.

입력 경로 (학습과 서비스가 같다)
  원본 칸 이미지 -> preprocess(image, codepoint)  (dataset scripts/preprocess.py 사본, 수정 없음)
               -> 128x128 흰 배경 검은 글씨
               -> downscale(): cv2.INTER_AREA로 64x64 uint8
               -> u8_to_input(): 잉크=1, 배경=0 float
  학습 데이터 PNG는 이미 preprocess를 거친 128x128이므로 학습은 downscale부터 한다.

판정 (임계값은 thresholds.json, evaluate.ipynb가 val 데이터로 만든다)
  UNREADABLE     : 글씨가 없음(preprocess info empty=1)일 때만
  LOW_CONFIDENCE : 최고 확률 < t_low (모델이 확신하지 못함)
  PASS           : P(기대 글자) >= t_pass
  WRONG_CHAR     : 1위가 기대 글자가 아니고 P(1위) >= t_wrong
  LOW_CONFIDENCE : 그 밖
  PASS가 아닌 결과만 NEEDS_REWRITE의 bad_cells로 보낸다 (bad_cells()).
"""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from preprocess import preprocess

HERE = Path(__file__).resolve().parent
IMG_SIZE = 64
STATUSES = ("PASS", "WRONG_CHAR", "LOW_CONFIDENCE", "UNREADABLE")


# ---------------------------------------------------------------- 입력 변환 (학습과 공유)
def downscale(img128) -> np.ndarray:
    """preprocess 결과(128x128, PIL 'L' 또는 uint8 배열) -> IMG_SIZE x IMG_SIZE uint8."""
    a = np.asarray(img128, dtype=np.uint8)
    if a.shape != (128, 128):
        raise ValueError(f"128x128 이미지가 아님: {a.shape}")
    return cv2.resize(a, (IMG_SIZE, IMG_SIZE), interpolation=cv2.INTER_AREA)


def u8_to_input(u8: torch.Tensor) -> torch.Tensor:
    """uint8 (B,H,W) 흰 배경 검은 글씨 -> float (B,1,H,W), 잉크=1 배경=0."""
    return (1.0 - u8.float() / 255.0).unsqueeze(1)


# ---------------------------------------------------------------- 모델 (ResNet-18 구조, 64x64 입력)
class BasicBlock(nn.Module):
    def __init__(self, cin, cout, stride):
        super().__init__()
        self.c1 = nn.Conv2d(cin, cout, 3, stride, 1, bias=False)
        self.b1 = nn.BatchNorm2d(cout)
        self.c2 = nn.Conv2d(cout, cout, 3, 1, 1, bias=False)
        self.b2 = nn.BatchNorm2d(cout)
        self.short = None
        if stride != 1 or cin != cout:
            self.short = nn.Sequential(nn.Conv2d(cin, cout, 1, stride, bias=False), nn.BatchNorm2d(cout))

    def forward(self, x):
        y = F.relu(self.b1(self.c1(x)), inplace=True)
        y = self.b2(self.c2(y))
        return F.relu(y + (x if self.short is None else self.short(x)), inplace=True)


class HangulNet(nn.Module):
    """stem 3x3(64x64) -> 단계 32 -> 16 -> 8 -> 4 (채널 64-128-256-512, 단계마다 블록 2개)."""

    def __init__(self, num_classes: int, widths=(64, 128, 256, 512), dropout: float = 0.2):
        super().__init__()
        self.stem = nn.Sequential(nn.Conv2d(1, widths[0], 3, 1, 1, bias=False),
                                  nn.BatchNorm2d(widths[0]), nn.ReLU(inplace=True))
        layers, cin = [], widths[0]
        for w in widths:
            layers += [BasicBlock(cin, w, 2), BasicBlock(w, w, 1)]
            cin = w
        self.layers = nn.Sequential(*layers)
        self.drop = nn.Dropout(dropout)
        self.fc = nn.Linear(cin, num_classes)

    def forward(self, x):
        x = self.layers(self.stem(x))
        return self.fc(self.drop(torch.flatten(F.adaptive_avg_pool2d(x, 1), 1)))


def build_model(num_classes: int) -> HangulNet:
    return HangulNet(num_classes)


# ---------------------------------------------------------------- 서비스 추론
_STATE = {}


def load(model_dir: str | Path = HERE, device: str | None = None):
    """model_dir의 best.pt, label_map.json, thresholds.json을 읽는다. 한 번만 읽고 재사용한다."""
    model_dir = Path(model_dir)
    device = device or ("cuda" if torch.cuda.is_available() else "cpu")
    lm = json.loads((model_dir / "label_map.json").read_text(encoding="utf-8"))
    th_path = model_dir / "thresholds.json"
    if not th_path.exists():
        raise FileNotFoundError(f"{th_path} 없음: evaluate.ipynb로 val 데이터에서 임계값을 먼저 정한다")
    th = json.loads(th_path.read_text(encoding="utf-8"))
    ckpt = torch.load(model_dir / "best.pt", map_location=device, weights_only=False)
    model = build_model(len(lm["chars"]))
    model.load_state_dict(ckpt["model"])
    model.to(device).eval()
    _STATE.update(model=model, chars=lm["chars"], index={c: i for i, c in enumerate(lm["chars"])},
                  th=th, device=device)
    return _STATE


@torch.no_grad()
def verify_cell(image, expected_char: str, top_k: int = 3) -> dict:
    """image: PIL.Image 또는 numpy 배열(칸 하나). expected_char: 템플릿에 지정된 한글 한 글자.

    반환 dict
      status      : PASS | WRONG_CHAR | LOW_CONFIDENCE | UNREADABLE
      expected    : 기대 글자
      prob_expected: P(기대 글자)
      top         : [(글자, 확률), ...] 상위 top_k
    """
    if not _STATE:
        load()
    chars, index, th = _STATE["chars"], _STATE["index"], _STATE["th"]
    if expected_char not in index:
        raise ValueError(f"{expected_char!r}: 분류 클래스(KS X 1001 한글 2,350자)에 없는 글자")

    img128, info = preprocess(image, expected_char)
    if info.get("empty") == 1:
        return dict(status="UNREADABLE", expected=expected_char, prob_expected=0.0, top=[], reason="empty")

    x = u8_to_input(torch.from_numpy(downscale(img128))[None]).to(_STATE["device"])
    prob = torch.softmax(_STATE["model"](x).float(), dim=1)[0]
    p, i = prob.topk(top_k)
    top = [(chars[j], round(float(q), 4)) for q, j in zip(p.tolist(), i.tolist())]
    p_exp = float(prob[index[expected_char]])

    status = decide(p_exp, top[0][0] == expected_char, float(p[0]), th)
    return dict(status=status, expected=expected_char, prob_expected=round(p_exp, 4), top=top)


def decide(p_expected, top1_is_expected, p_top1, th: dict):
    """판정 규칙 (서비스와 evaluate.ipynb의 임계값 계산이 같이 쓴다). 스칼라 또는 numpy 배열.
    UNREADABLE(빈 칸)은 verify_cell이 먼저 걸러서 여기 오지 않는다.
    우선순위: 최고 확률 < t_low 이면 LOW_CONFIDENCE > PASS > WRONG_CHAR > LOW_CONFIDENCE"""
    pe, t1, pt = np.asarray(p_expected), np.asarray(top1_is_expected, bool), np.asarray(p_top1)
    out = np.full(pe.shape, "LOW_CONFIDENCE", dtype=object)
    out[(~t1) & (pt >= th["t_wrong"])] = "WRONG_CHAR"
    out[pe >= th["t_pass"]] = "PASS"
    out[pt < th["t_low"]] = "LOW_CONFIDENCE"
    return str(out) if out.ndim == 0 else out


def bad_cells(results: dict) -> list:
    """{cell_id: verify_cell 결과} -> NEEDS_REWRITE에 넣을 칸 목록 (PASS가 아닌 것만)."""
    return [dict(cell_id=k, status=r["status"], expected=r["expected"], top=r["top"])
            for k, r in results.items() if r["status"] != "PASS"]
