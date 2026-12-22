# 칸 자르기 눈으로 확인하기
# 실행 : backend 폴더에서  .venv\Scripts\python tools\crop_check.py 사진경로
#   -> 사진 없이 실행하면 가짜 사진으로 테스트 (비뚤게 + 그림자)
# 결과 : template/check_photo.jpg (넣은 사진), template/check_cells.png (잘린 60칸)

import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.cropper import crop_cells, load_spec

OUT = Path(__file__).resolve().parent.parent / "template"


def fake_photo() -> bytes:
    # 양식을 폰으로 비스듬히 찍은 것처럼 만들기
    # (cv2.imread는 한글 경로 못 읽어서 바이트로 읽고 변환)
    src = cv2.imdecode(np.fromfile(OUT / "template_sample.png", np.uint8), 1)
    h, w = src.shape[:2]
    corners = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    tilted = np.float32([[600, 240], [2700, 360], [2850, 3760], [150, 3600]])  # 비스듬하게
    photo = cv2.warpPerspective(src, cv2.getPerspectiveTransform(corners, tilted), (3000, 4000),
                                borderValue=(90, 100, 110))  # 책상 색
    shadow = np.tile(np.linspace(0.65, 1.0, 3000), (4000, 1))[..., None]  # 왼쪽 그림자
    photo = cv2.GaussianBlur((photo * shadow).astype(np.uint8), (5, 5), 0)  # 살짝 흐리게
    photo = cv2.rotate(photo, cv2.ROTATE_90_CLOCKWISE)  # 옆으로 찍음
    return cv2.imencode(".jpg", photo, [cv2.IMWRITE_JPEG_QUALITY, 75])[1].tobytes()


def main():
    data = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else fake_photo()
    (OUT / "check_photo.jpg").write_bytes(data)

    cells = crop_cells(data, load_spec())  # 마커 못 찾으면 여기서 에러
    imgs = [cv2.imdecode(np.frombuffer(b, np.uint8), 1) for b in cells.values()]
    imgs += [np.full_like(imgs[0], 255)] * (-len(imgs) % 8)  # 마지막 줄 빈자리는 흰 칸으로
    # 8칸씩 한 줄로 붙이고, 칸 사이 빨간 선
    rows = [np.hstack([cv2.copyMakeBorder(i, 3, 3, 3, 3, cv2.BORDER_CONSTANT, value=(0, 0, 255))
                       for i in imgs[r:r + 8]]) for r in range(0, len(imgs), 8)]
    (OUT / "check_cells.png").write_bytes(cv2.imencode(".png", np.vstack(rows))[1].tobytes())
    print(f"칸 {len(cells)}개 자름 -> template/check_cells.png 열어서 확인!")


if __name__ == "__main__":
    main()
