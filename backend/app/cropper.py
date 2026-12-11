# 템플릿 사진 -> 펴기(원근 보정) -> 칸별로 자르기
# 백은 자르기까지만!! 크기 조절 · 흑백 변환은 AI가 함

import json
from pathlib import Path

import cv2
import numpy as np

PX_PER_MM = 12  # 편 사진 해상도 (A4 -> 2520 x 3564, 약 300dpi)
SPEC_DIR = Path(__file__).resolve().parent


class CropError(Exception):  # 마커 못 찾음 등 -> 사용자한테 다시 찍어달라고 해야 함
    pass


def load_spec(version: int = 1) -> dict:
    # 지금은 v1 하나뿐 -> 양식 바뀌면 template_spec_v2.json 식으로 추가
    return json.loads((SPEC_DIR / "template_spec.json").read_text(encoding="utf-8"))


def flatten(image: np.ndarray, spec: dict) -> np.ndarray:
    # 1. 모서리 마커 찾기
    aruco = cv2.aruco.getPredefinedDictionary(getattr(cv2.aruco, spec["marker"]["dict"]))
    detector = cv2.aruco.ArucoDetector(aruco, cv2.aruco.DetectorParameters())
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    corners, ids, _ = detector.detectMarkers(gray)

    size = spec["marker"]["size_mm"]
    positions = spec["marker"]["positions"]
    src, dst = [], []
    found = set()
    for c, i in zip(corners, ids.flatten() if ids is not None else []):
        key = str(int(i))
        if key not in positions or key in found:
            continue
        found.add(key)
        x, y = positions[key]
        # 마커 꼭짓점 4개 (왼위, 오위, 오아래, 왼아래) -> 양식에서의 진짜 위치
        real = [(x, y), (x + size, y), (x + size, y + size), (x, y + size)]
        src.extend(c.reshape(4, 2))
        dst.extend((px * PX_PER_MM, py * PX_PER_MM) for px, py in real)

    if len(found) < 3:  # 3개면 펴기 가능, 2개 이하는 불가
        raise CropError(f"모서리 표시를 {len(found)}개만 찾았어요. 네 모서리가 다 나오게 다시 찍어주세요")

    # 2. 사진 펴기 -> 반듯한 A4로
    matrix, _ = cv2.findHomography(np.float32(src), np.float32(dst), cv2.RANSAC, 5.0)
    if matrix is None:
        raise CropError("사진을 펴지 못했어요. 다시 찍어주세요")
    w, h = spec["page_mm"]
    return cv2.warpPerspective(image, matrix, (w * PX_PER_MM, h * PX_PER_MM),
                               flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def crop_cells(image_bytes: bytes, spec: dict) -> dict[str, bytes]:
    # 사진 파일 -> { "U+AC00": png 바이트, ... }
    image = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise CropError("사진 파일을 열 수 없어요")

    page = flatten(image, spec)
    inset = spec["crop_inset_mm"]
    cells = {}
    for c in spec["cells"]:
        x, y, w, h = c["box"]
        # 테두리선 빼려고 안쪽으로 inset만큼 들어가서 자름
        x0, y0 = round((x + inset) * PX_PER_MM), round((y + inset) * PX_PER_MM)
        x1, y1 = round((x + w - inset) * PX_PER_MM), round((y + h - inset) * PX_PER_MM)
        ok, buf = cv2.imencode(".png", page[y0:y1, x0:x1])
        cells[c["codepoint"]] = buf.tobytes()
    return cells
