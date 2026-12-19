"""로컬 입출력. io_supabase.py 와 같은 함수 이름(load_cells / save_font / save_report)을 쓴다."""
import json
import re
import shutil
from pathlib import Path

import cv2
import numpy as np

_NAME = re.compile(r"^U\+([0-9A-Fa-f]{4,6})\.png$")


def load_cells(job):
    """job.cells_dir 의 모든 칸을 {'U+XXXX': 회색조 uint8 이미지} 로 읽는다 (키는 BE 형식: 대문자 16진수). 읽지 못한 파일은 건너뛴다.
    한글/기호 구분은 쓰는 쪽이 한다."""
    out = {}
    for p in sorted(Path(job.cells_dir).glob("U+*.png")):
        m = _NAME.match(p.name)
        img = cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_GRAYSCALE) if m else None
        if img is not None:
            out[f"U+{int(m.group(1), 16):04X}"] = img
    return out


def save_font(job, ttf_path):
    """만든 .ttf 를 job.out_dir 에 둔다. 돌려주는 값: 최종 경로."""
    dst = Path(job.out_dir) / Path(ttf_path).name
    dst.parent.mkdir(parents=True, exist_ok=True)
    if Path(ttf_path).resolve() != dst.resolve():
        shutil.copy(ttf_path, dst)
    return dst


def save_report(job, report, name="report.json"):
    """리포트 json 을 job.out_dir 에 저장한다."""
    p = Path(job.out_dir) / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    return p
