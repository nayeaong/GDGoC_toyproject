"""파이프라인 점검: 출력 형식, 자모 누락 처리, .ttf 검증. 실행: python tests/test_pipeline.py [<glyphs 폴더> <ttf 파일>]  (인자가 있으면 만든 결과도 점검)"""
import sys
from pathlib import Path
import cv2, numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from fontTools.ttLib import TTFont
from hangul.jamo import coverage, ks2350, split_targets
from hangul.preprocess import normalize_cell
from hangul.generate import load_config


def test_jamo():
    assert len(ks2350()) == 2350
    refs = list("가나")                      # ㄱㅏ(없음) ㄴㅏ(없음) -> 받침 있는 글자는 못 만듦
    ok, bad = split_targets(refs, ["가", "강", "다"])
    assert ok == ["가"] and "강" in bad and "다" in bad
    assert len(coverage(list("력밖몫원앉많듣쌀닭삶넓곬핥읊싫꿈집값멋했향낮꽃엌붙숲좋띄빠찌체퀴퇴표얘계화왜웨유"))[1]) == 0, "템플릿 40자는 모든 자모를 덮어야 함"


def test_preprocess():
    cfg = load_config()
    assert normalize_cell(np.full((200, 200), 255, np.uint8), cfg) is None      # 빈 칸
    a = np.full((200, 200), 255, np.uint8); cv2.rectangle(a, (50, 40), (150, 160), 0, 6)
    o = normalize_cell(a, cfg)
    assert o.shape == (128, 128) and o.dtype == np.uint8 and o.min() < 50 and o.max() == 255


def test_outputs(gdir, ttf):
    files = sorted(Path(gdir).glob("U+*.png"))
    assert files, "글자 PNG 없음"
    for p in files[:200]:
        assert p.stem.startswith("U+") and p.stem[2:] == p.stem[2:].upper() and len(p.stem) == 6
        a = cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_UNCHANGED)
        assert a.shape == (128, 128), p
    cmap = TTFont(ttf).getBestCmap()
    assert 0x20 in cmap
    for p in files:
        assert int(p.stem[2:], 16) in cmap, f"{p.stem} 가 ttf에 없음"


if __name__ == "__main__":
    test_jamo(); test_preprocess()
    if len(sys.argv) > 2:      # 선택: 만든 결과 점검 (glyphs 폴더, ttf 파일)
        test_outputs(sys.argv[1], sys.argv[2])
    print("모두 통과")
