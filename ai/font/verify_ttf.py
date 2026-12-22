"""만든 .ttf를 Pillow로 다시 불러 문장을 렌더링하고, 글자가 빠졌는지(cmap) 확인한다."""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

SENTENCES = ["종강 주세요, 그리고 여행 가고 싶어요.", "메리메리 크리스마스", "빨리 종강해. 제발."]


def verify(ttf, out_png, sentences=SENTENCES, size=64):
    """문장을 렌더링해 PNG로 저장하고, cmap에 없는 글자 목록을 반환한다."""
    cmap = TTFont(ttf).getBestCmap()
    missing = sorted({c for s in sentences for c in s if ord(c) not in cmap})
    f = ImageFont.truetype(str(ttf), size)
    W = max(int(f.getlength(s)) for s in sentences) + 40
    im = Image.new("L", (W, (size + 30) * len(sentences) + 20), 255)
    d = ImageDraw.Draw(im)
    for i, s in enumerate(sentences):
        d.text((20, 20 + i * (size + 30)), s, font=f, fill=0)
    im.save(out_png)
    return missing


if __name__ == "__main__":
    print("cmap에 없는 글자:", verify(sys.argv[1], sys.argv[2]))
