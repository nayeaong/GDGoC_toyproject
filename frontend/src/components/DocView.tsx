/*
 * 본문을 PDF 와 같은 모양(수식·글자 색)으로 보여준다.
 * 백엔드 pdf_maker.py 의 body_html · align 과 같은 규칙 → 그쪽이 바뀌면 같이 바꾸기
 */
import katex from 'katex' // 백엔드와 같은 0.16.11
import 'katex/dist/katex.min.css'
import { useLayoutEffect, useRef, type CSSProperties } from 'react'

const MATH = /\$\$([\s\S]+?)\$\$|\$([\s\S]+?)\$/g
const COLOR = /\[(red|blue)\]([\s\S]*?)\[\/\1\]/g
const COLORS: Record<string, string> = { red: '#EB0D0D', blue: '#0088FF' }

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c])

/** 글 → HTML. 사용자가 쓴 글은 전부 escape 한다 */
function bodyHtml(content: string) {
  let out = ''
  let pos = 0
  for (const m of content.matchAll(MATH)) {
    const display = m[1] !== undefined
    let before = content.slice(pos, m.index)
    if (display && before.endsWith('\n')) before = before.slice(0, -1) // 가운데 수식 앞뒤 빈 줄 안 생기게
    out += escape(before)
    out += display ? `<div class="dmath">${escape(m[1])}</div>` : `<span class="imath">${escape(m[2])}</span>`
    pos = m.index + m[0].length
    if (display && content[pos] === '\n') pos += 1
  }
  out += escape(content.slice(pos))
  return out.replace(COLOR, (_, color: string, body: string) => `<span style="color: ${COLORS[color]}">${body}</span>`)
}

const topOf = (el: Element) => el.getBoundingClientRect().top

function probeTop(parent: Element) {
  const p = document.createElement('span')
  p.className = 'doc-view__probe'
  parent.appendChild(p)
  const top = topOf(p)
  p.remove()
  return top
}

/** 수식 아랫선을 글자 아랫선에 맞추고, 가운데 수식 높이는 줄 높이의 배수로 */
function align(root: HTMLElement, base: number, line: number) {
  root.querySelectorAll<HTMLElement>('.imath').forEach((el) => {
    el.style.top = '0px'
    el.style.top = `${base - (probeTop(el) - topOf(el))}px`
  })
  root.querySelectorAll<HTMLElement>('.dmath').forEach((el) => {
    el.style.height = ''
    el.style.height = `${Math.ceil(el.getBoundingClientRect().height / line) * line}px`
  })
}

interface Props {
  content: string
  style: CSSProperties
  /** 줄 맨 위 ~ 글자 아랫선 (px) */
  base: number
  /** 한 줄 높이 (px) */
  line: number
}

export default function DocView({ content, style, base, line }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = ref.current!
    el.innerHTML = bodyHtml(content)
    el.querySelectorAll<HTMLElement>('.imath, .dmath').forEach((m) =>
      katex.render(m.textContent ?? '', m, { displayMode: m.classList.contains('dmath'), throwOnError: false }),
    )
  }, [content])

  useLayoutEffect(() => {
    const el = ref.current!
    align(el, base, line)
    let alive = true
    document.fonts.ready.then(() => alive && align(el, base, line)) // 수식 글꼴이 로드된 뒤 다시
    return () => {
      alive = false
    }
  }, [content, style.fontFamily, style.fontSize, style.letterSpacing, style.width, base, line])

  return <div ref={ref} className="doc-view" style={style} tabIndex={0} role="document" aria-label="본문 미리보기" />
}
