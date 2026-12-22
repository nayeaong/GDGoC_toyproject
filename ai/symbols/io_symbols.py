"""기호 쪽 입출력(로컬 폴더). 함수 이름은 DM-final/common/io_local.py 와 같은 규칙(load_*, save_*)이다.
나중에 Supabase 구현을 바꿔 끼울 때 generate_symbols(..., io=<같은 함수 3개를 가진 모듈>) 로 넘긴다.
칸 이름과 dict 키는 BE 형식 U+XXXX (대문자 16진수 4자리 이상). 한글 칸(U+AC00~D7A3)은 기호 쪽이 다루지 않는다."""
import json
import re
from pathlib import Path

import cv2
import numpy as np

_NAME = re.compile(r"^U\+([0-9A-Fa-f]{4,6})\.png$")
HANGUL = (0xAC00, 0xD7A3)


def _cp(v):
    """정수 코드포인트 -> 'U+XXXX' (대문자, 최소 4자리)."""
    return f"U+{v:04X}"


def load_cells(job):
    """job.cells_dir 의 U+XXXX.png 중 한글이 아닌 것을 {'U+XXXX': 회색조 uint8 배열} 로 읽는다. 읽지 못한 파일은 건너뛴다."""
    cells = {}
    for f in sorted(Path(job.cells_dir).glob("U+*.png")):
        m = _NAME.match(f.name)
        if not m:
            continue
        v = int(m.group(1), 16)
        if HANGUL[0] <= v <= HANGUL[1]:
            continue
        img = cv2.imdecode(np.fromfile(str(f), np.uint8), cv2.IMREAD_GRAYSCALE)
        if img is not None:
            cells[_cp(v)] = img
    return cells


def save_glyphs(job, images):
    """{'U+XXXX': uint8 2차원 배열} 을 job.out_dir/U+XXXX.png 로 저장하고 경로 목록을 돌려준다."""
    out = Path(job.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    paths = []
    for cp, img in images.items():
        p = out / f"{cp}.png"
        cv2.imencode(".png", img)[1].tofile(str(p))
        paths.append(p)
    return paths


def save_report(job, report):
    """symbol_report.json 을 job.out_dir 에 저장한다. (나중: Storage reports/ 쪽과 합칠 수 있음)"""
    out = Path(job.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    p = out / "symbol_report.json"
    p.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    return p
