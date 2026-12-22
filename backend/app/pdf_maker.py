# 글 + 수식 + 내 폰트 + 배경 -> A4 PDF
# 크롬으로 웹페이지 만들고 그대로 인쇄함

import base64
import html
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

ASSETS = Path(__file__).resolve().parent / "pdf_assets"
KATEX = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist"

# 단위 pt (A4 가로 595pt = 디자인 SVG 숫자 그대로)
SIDE = 17.5    # 양옆 여백
BOTTOM = 21.5  # 아래 여백
RULE = 20      # 줄노트 · 모눈 한 칸
FIRST_LINE = {"lined": 80.5, "grid": 20.5, "blank": 20}  # 배경마다 글 시작 위치

MATH = re.compile(r"\$\$(.+?)\$\$|\$(.+?)\$", re.S)  # $$가운데 수식$$, $줄 안 수식$
COLOR = re.compile(r"\[(red|blue)\](.*?)\[/\1\]", re.S)  # [red]빨간 글자[/red]
COLORS = {"red": "#EB0D0D", "blue": "#0088FF"}  # 에디터 색 버튼이랑 같은 색


def line_height(settings: dict) -> float:
    # 줄노트 · 모눈이면 줄 간격을 20 단위로 -> 글이 줄 위에 앉게
    want = settings.get("fontSize", 14) * settings.get("lineHeight", 1.8)
    if settings.get("background", "blank") in ("lined", "grid"):
        return RULE * max(1, round(want / RULE))
    return want


def body_html(content: str) -> str:
    out, pos = [], 0
    for m in MATH.finditer(content):
        display = m.group(1) is not None
        before = content[pos:m.start()]
        if display and before.endswith("\n"):  # 가운데 수식 앞뒤 빈 줄 안 생기게
            before = before[:-1]
        out.append(html.escape(before))
        if display:
            out.append(f'<div class="dmath">{html.escape(m.group(1))}</div>')
        else:
            out.append(f'<span class="imath">{html.escape(m.group(2))}</span>')
        pos = m.end()
        if display and content.startswith("\n", pos):
            pos += 1
    out.append(html.escape(content[pos:]))
    return COLOR.sub(lambda m: f'<span style="color: {COLORS[m.group(1)]}">{m.group(2)}</span>', "".join(out))


def header_html(header: dict | None, background: str) -> str:
    # 학과 · 학번 · 이름 -> 모든 장 오른쪽 위 (줄노트는 위쪽 제목 칸에)
    if not header:
        return ""
    text = " ".join(v for v in (header.get("department"), header.get("studentId"), header.get("name")) if v)
    if not text:
        return ""
    cls = "header top" if background == "lined" else "header"
    return f'<div class="{cls}">{html.escape(text)}</div>'


def make_pdf(content: str, settings: dict, font: bytes, header: dict | None = None) -> bytes:
    background = settings.get("background", "blank")
    bg = (ASSETS / f"{background}.svg").read_bytes()
    size = settings.get("fontSize", 14)
    lh = line_height(settings)
    page = f"""<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="{KATEX}/katex.min.css">
<script src="{KATEX}/katex.min.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap" rel="stylesheet">
<style>
  @font-face {{ font-family: 'MyHand'; src: url(data:font/ttf;base64,{base64.b64encode(font).decode()}); }}
  @page {{ size: A4; margin: 0; }}
  html, body {{ margin: 0; }}
  body {{ position: relative; }}
  .bg {{ position: fixed; left: 0; top: 0; width: 210mm; height: 297mm; z-index: -1; }}
  .doc {{
    padding: 0 {SIDE}pt {BOTTOM}pt;
    box-decoration-break: clone; -webkit-box-decoration-break: clone;
    font-family: 'MyHand', 'Nanum Pen Script', sans-serif;
    font-size: {size}pt;
    line-height: {lh}pt;
    letter-spacing: {settings.get('letterSpacing', 0)}pt;
    white-space: pre-wrap; word-break: keep-all; overflow-wrap: anywhere;
  }}
  .header {{ position: fixed; right: {SIDE}pt; font-size: 0.8em; }}  /* fixed -> 장마다 반복됨 */
  .header.top {{ top: 46pt; }}
  .imath {{ display: inline-block; height: 0; vertical-align: top; position: relative; white-space: nowrap; }}
  .dmath {{ display: flex; align-items: center; justify-content: center; white-space: normal; break-inside: avoid; }}
  .dmath .katex-display {{ margin: 0; }}
  .probe {{ display: inline-block; width: 0; height: 0; }}
  .katex {{ font-family: 'MyHand', KaTeX_Main, serif !important; }}
  /* π · θ · ∫ 는 KaTeX가 안쪽에서 글꼴을 따로 정함 -> 여기도 손글씨 먼저 (프론트 pages.css랑 같게) */
  .katex .mathnormal {{ font-family: 'MyHand', KaTeX_Math; }}
  .katex .op-symbol.small-op {{ font-family: 'MyHand', KaTeX_Size1; }}
  .katex .op-symbol.large-op {{ font-family: 'MyHand', KaTeX_Size2; }}
</style></head><body>
<img class="bg" src="data:image/svg+xml;base64,{base64.b64encode(bg).decode()}">
<div class="doc">{header_html(header, background)}{body_html(content)}</div>
<script>
  document.querySelectorAll('.imath').forEach(el => katex.render(el.textContent, el, {{ throwOnError: false }}));
  document.querySelectorAll('.dmath').forEach(el => katex.render(el.textContent, el, {{ displayMode: true, throwOnError: false }}));
</script>
</body></html>"""

    # 줄노트 줄에 글 맞추기 -> 글자 아랫선 위치 재서 위 여백 · 수식 위치 조정
    align = f"""() => {{
      const PT = 4 / 3, L = {lh} * PT, TOP = {FIRST_LINE.get(background, 20)} * PT, GAP = {size} * 0.12 * PT;
      const doc = document.querySelector('.doc');
      const top = el => el.getBoundingClientRect().top;
      const probe = document.createElement('span'); probe.className = 'probe';
      doc.prepend(probe);
      const base = top(probe) - top(doc);
      probe.remove();
      document.querySelectorAll('.imath').forEach(el => {{
        const p = document.createElement('span'); p.className = 'probe'; el.appendChild(p);
        el.style.top = (base - (top(p) - top(el))) + 'px';
        p.remove();
      }});
      document.querySelectorAll('.dmath').forEach(el => {{
        el.style.height = Math.ceil(el.getBoundingClientRect().height / L) * L + 'px';
      }});
      let start = TOP + L - GAP - base;
      const header = document.querySelector('.header:not(.top)');
      if (header) {{  // 모눈 · 무지는 맨 윗줄을 머리글 자리로
        header.style.top = start + 'px';
        start += L;
      }}
      doc.style.paddingTop = start + 'px';
    }}"""

    with sync_playwright() as p:
        browser = p.chromium.launch()
        tab = browser.new_page(viewport={"width": 794, "height": 1123})  # A4 너비
        tab.emulate_media(media="print")
        tab.set_content(page, wait_until="networkidle")  # KaTeX · 폰트 받을 때까지
        tab.evaluate("document.fonts.ready")
        tab.evaluate(align)
        pdf = tab.pdf(format="A4", print_background=True, prefer_css_page_size=True)
        browser.close()
    return pdf
