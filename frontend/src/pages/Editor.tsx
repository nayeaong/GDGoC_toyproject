import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type CSSProperties, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, fontUrl, formatKST, type Background, type DocumentDetail, type DocumentSettings, type Font } from '../api'
import { AppBar, BackButton } from '../components/AppBar'
import { usePhotoImport } from '../components/PhotoImport'
import { Paper } from '../components/Paper'
import { FontJobBanner } from '../fontJob'
import iconDownload from '../assets/icon-download.svg'
import iconAlertDark from '../assets/icon-alert-dark.svg'
import iconSaving from '../assets/icon-saving.svg'
import iconSaved from '../assets/icon-saved.svg'
import iconBack from '../assets/icon-back.svg'
import iconPlusLine from '../assets/icon-plus-line.svg'
import iconSliders from '../assets/icon-sliders.svg'
import colorBlackOn from '../assets/color-black-on.svg'
import colorRed from '../assets/color-red.svg'
import colorBlue from '../assets/color-blue.svg'
import colorBlack from '../assets/color-black.svg'
import colorRedOn from '../assets/color-red-on.svg'
import colorBlueOn from '../assets/color-blue-on.svg'
import './pages.css'

const DocView = lazy(() => import('../components/DocView')) // KaTeX 가 커서 필요할 때만 받음

type Sym = { label: string; insert: string; title: string }

/** Figma 12/16 editor 툴바 순서. 커서 위치에 $...$ (KaTeX) 를 넣는다. `|` = 넣은 뒤 커서 위치 */
const TOOLBAR_SYMBOLS: Sym[] = [
  { label: 'x²', insert: '$^{|}$', title: '윗첨자' },
  { label: 'xₙ', insert: '$_{|}$', title: '아래첨자' },
  { label: '×', insert: '$\\times$|', title: '곱하기' },
  { label: '÷', insert: '$\\div$|', title: '나누기' },
  { label: '±', insert: '$\\pm$|', title: '플러스마이너스' },
  { label: '≠', insert: '$\\neq$|', title: '같지 않음' },
  { label: '≤', insert: '$\\leq$|', title: '작거나 같음' },
  { label: '≥', insert: '$\\geq$|', title: '크거나 같음' },
  { label: '√', insert: '$\\sqrt{|}$', title: '루트' },
  { label: 'π', insert: '$\\pi$|', title: '파이' },
  { label: '→', insert: '$\\rightarrow$|', title: '오른쪽 화살표' },
  { label: '↔', insert: '$\\leftrightarrow$|', title: '양쪽 화살표' },
  { label: '←', insert: '$\\leftarrow$|', title: '왼쪽 화살표' },
  { label: '∞', insert: '$\\infty$|', title: '무한대' },
  { label: 'θ', insert: '$\\theta$|', title: '세타' },
  { label: '∫', insert: '$\\int_{|}^{}$', title: '적분' },
  { label: '∑', insert: '$\\sum_{|}^{}$', title: '시그마' },
]

/** + 버튼 popover (Figma popover_1 · popover_2), 두 쪽 */
const MORE_SYMBOLS: Sym[][] = [
  [
    { label: 'a/b', insert: '$\\frac{|}{}$', title: '분수' },
    { label: 'dy/dx', insert: '$\\frac{dy}{dx}$|', title: '미분' },
    { label: '∂', insert: '$\\partial$|', title: '편미분' },
    { label: 'lim', insert: '$\\lim_{|}$', title: '극한' },
    { label: 'α', insert: '$\\alpha$|', title: '알파' },
    { label: 'β', insert: '$\\beta$|', title: '베타' },
    { label: 'Δ', insert: '$\\Delta$|', title: '델타' },
    { label: 'Ω', insert: '$\\Omega$|', title: '오메가' },
    { label: '°', insert: '$^\\circ$|', title: '도' },
  ],
  [
    { label: '‖x‖', insert: '$\\|{|}\\|$', title: '노름' },
    { label: '·', insert: '$\\cdot$|', title: '점 곱' },
    { label: '∈', insert: '$\\in$|', title: '원소' },
    { label: '⊂', insert: '$\\subset$|', title: '부분집합' },
    { label: '∪', insert: '$\\cup$|', title: '합집합' },
    { label: '∩', insert: '$\\cap$|', title: '교집합' },
    { label: '∀', insert: '$\\forall$|', title: '모든' },
    { label: '∃', insert: '$\\exists$|', title: '존재' },
    { label: '⇌', insert: '$\\rightleftharpoons$|', title: '가역 반응' },
    { label: '℃', insert: '$^\\circ\\mathrm{C}$|', title: '섭씨' },
    { label: '∏', insert: '$\\prod_{|}^{}$', title: '곱 기호' },
  ],
]

const COLOR_DOTS: { value: TextColor; label: string; on: string; off: string }[] = [
  { value: 'black', label: '검정', on: colorBlackOn, off: colorBlack },
  { value: 'red', label: '빨강', on: colorRedOn, off: colorRed },
  { value: 'blue', label: '파랑', on: colorBlueOn, off: colorBlue },
]

const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: 'grid', label: '모눈' },
  { value: 'lined', label: '줄' },
  { value: 'blank', label: '무지' },
]

const SAVE_DELAY_MS = 800

/*
 * 글자 색 (API 6번): [red]글자[/red] · [blue]글자[/blue] → PDF 에 색 (#EB0D0D · #0088FF).
 * 수식은 $ 바깥을 감싼다. 겹쳐 감싸면 서버가 못 읽으므로 한 겹만 쓴다.
 */
type TextColor = 'black' | 'red' | 'blue'
const COLOR_SPAN = /\[(red|blue)\]([\s\S]*?)\[\/\1\]/g
const COLOR_TAG = /\[\/?(red|blue)\]/g

/** 커서(start~end)를 감싸고 있는 색 구간 */
function colorSpanAt(text: string, start: number, end: number) {
  for (const m of text.matchAll(COLOR_SPAN)) {
    const open = m.index!
    const close = open + m[0].length
    const inner = open + m[1].length + 2
    if (start >= inner && end <= close - m[1].length - 3) {
      return { color: m[1] as 'red' | 'blue', open, inner, close, body: m[2] }
    }
  }
  return null
}

/** 고른 글자(없으면 커서 자리)에 색 입히기 → 새 글과 새 선택 범위 */
function applyColor(text: string, start: number, end: number, color: TextColor) {
  const span = colorSpanAt(text, start, end)
  if (span) {
    // 이미 색 구간 안: 그 구간 색만 바꾸거나(검정이면) 풀기
    const before = text.slice(0, span.open)
    const after = text.slice(span.close)
    const wrapped = color === 'black' ? span.body : `[${color}]${span.body}[/${color}]`
    const shift = color === 'black' ? -(span.inner - span.open) : color.length - span.color.length
    return { text: before + wrapped + after, start: start + shift, end: end + shift }
  }
  const picked = text.slice(start, end).replace(COLOR_TAG, '')
  if (color === 'black') {
    return { text: text.slice(0, start) + picked + text.slice(end), start, end: start + picked.length }
  }
  const openTag = `[${color}]`
  const next = text.slice(0, start) + openTag + picked + `[/${color}]` + text.slice(end)
  return { text: next, start: start + openTag.length, end: start + openTag.length + picked.length }
}

/*
 * 미리보기 = PDF 가 똑같이 나오도록 백엔드 pdf_maker.py 와 같은 규칙 (단위 pt, 용지 폭 595)
 * - 줄노트·모눈 한 줄 높이 = 20 × max(1, 반올림(글자 크기 × 줄 간격 ÷ 20)), 빈 종이는 글자 크기 × 줄 간격
 * - 글 시작 위치: 줄노트 80.5 / 모눈 20.5 / 빈 종이 20, 첫 줄 글자 아랫선 = 시작 + 한 줄 - 글자 크기 × 0.12
 * - 양옆 여백 17.5, 아래 여백 21.5, 자간 pt
 */
const SIDE = 17.5
const BOTTOM = 21.5
const RULE = 20
const FIRST_LINE: Record<Background, number> = { lined: 80.5, grid: 20.5, blank: 20 }

function lineHeightPt(s: DocumentSettings) {
  const want = s.fontSize * s.lineHeight
  return s.background === 'blank' ? want : RULE * Math.max(1, Math.round(want / RULE))
}

export default function Editor() {
  const { id } = useParams()
  const documentId = Number(id)
  const navigate = useNavigate()
  const textRef = useRef<HTMLTextAreaElement>(null)

  const [doc, setDoc] = useState<DocumentDetail | null>(null)
  const [font, setFont] = useState<Font | null>(null)
  const [fontFamily, setFontFamily] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false) // + 버튼 popover
  const [morePage, setMorePage] = useState(0)
  const moreRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false) // Figma 12/16 export 화면
  const [preview, setPreview] = useState(false) // 수식·색을 PDF 모양으로 보기
  const [unit, setUnit] = useState(1)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [caretColor, setCaretColor] = useState<TextColor>('black')

  // ---------- 불러오기 ----------
  useEffect(() => {
    let alive = true
    api
      .getDocument(documentId)
      .then(async (d) => {
        // settings.fontId = 폰트 작업 번호. 없으면 가장 최근 폰트
        const f = await api.getFont(d.settings.fontId).catch(() => null)
        if (!alive) return
        setDoc(d)
        setFont(f)
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : '문서를 불러오지 못했어요'))
    return () => {
      alive = false
    }
  }, [documentId])

  // ---------- 내 손글씨 폰트 로드 (URL 1시간 유효) ----------
  const version = doc?.settings.version
  useEffect(() => {
    const url = version ? fontUrl(font, version) : null
    if (!url) {
      setFontFamily(null)
      return
    }
    const family = `handwriting-${font!.jobId}-${version}`
    const face = new FontFace(family, `url(${url})`)
    face
      .load()
      .then((f) => {
        document.fonts.add(f)
        setFontFamily(family)
      })
      .catch(() => setFontFamily(null))
  }, [font, version])

  // ---------- 자동 저장 ----------
  const dirty = useRef(false)
  useEffect(() => {
    if (!doc || !dirty.current) return
    setSaveState('saving')
    const t = setTimeout(async () => {
      try {
        // 서버 규칙: 제목 1~100자
        const title = doc.title.trim().slice(0, 100) || '제목 없는 문서'
        await api.updateDocument(doc.documentId, { title, content: doc.content, settings: doc.settings })
        setSavedAt(new Date().toISOString())
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    }, SAVE_DELAY_MS)
    return () => clearTimeout(t)
  }, [doc])

  const patch = useCallback((p: Partial<DocumentDetail>) => {
    dirty.current = true
    setDoc((d) => (d ? { ...d, ...p } : d))
  }, [])

  const patchSettings = (p: Partial<DocumentSettings>) => doc && patch({ settings: { ...doc.settings, ...p } })

  // ---------- 수식 넣기 ----------
  const insert = (snippet: string) => {
    const el = textRef.current
    if (!el || !doc) return
    setPreview(false) // 미리보기 중이면 쓰기로 돌아가서 넣기
    const caret = snippet.indexOf('|')
    const text = snippet.replace('|', '')
    const { selectionStart: s, selectionEnd: e } = el
    patch({ content: doc.content.slice(0, s) + text + doc.content.slice(e) })
    requestAnimationFrame(() => {
      el.focus()
      const pos = s + (caret === -1 ? text.length : caret)
      el.setSelectionRange(pos, pos)
    })
  }

  // ---------- 사진에서 불러오기: 커서 자리에 넣기 ----------
  const photo = usePhotoImport((text) => {
    if (!doc) return
    const s = textRef.current?.selectionStart ?? doc.content.length // 마지막 커서 자리 (미리보기 중에도 남아 있음)
    const e = textRef.current?.selectionEnd ?? s
    patch({ content: doc.content.slice(0, s) + text + doc.content.slice(e) })
  }, '본문에 넣기')

  // ---------- 글자 색 ----------
  const syncCaretColor = () => {
    const el = textRef.current
    if (!el) return
    setCaretColor(colorSpanAt(el.value, el.selectionStart, el.selectionEnd)?.color ?? 'black')
  }

  const paint = (color: TextColor) => {
    const el = textRef.current
    if (!el || !doc) return
    const r = applyColor(doc.content, el.selectionStart, el.selectionEnd, color)
    setPreview(false)
    patch({ content: r.text })
    setCaretColor(color)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(r.start, r.end)
    })
  }

  const onUnit = useCallback((u: number) => setUnit(u), [])

  // 빈 곳을 누르면 미리보기(수식이 손글씨로), 미리보기를 누르면 다시 쓰기
  const onBodyPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    if (!preview) {
      if (e.target !== textRef.current) {
        setMoreOpen(false)
        setPreview(true)
      }
      return
    }
    setPreview(false)
    requestAnimationFrame(() => textRef.current?.focus()) // 커서는 마지막 자리 그대로
  }

  useEffect(() => {
    if (!moreOpen) return
    const close = (e: PointerEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [moreOpen])

  // ---------- 글자 아랫선 위치 재기 (백엔드 align 과 같은 방식) ----------
  const family = fontFamily
    ? `'${fontFamily}', 'Pretendard Variable', Pretendard, sans-serif`
    : "'Pretendard Variable', Pretendard, sans-serif"
  const probeRef = useRef<HTMLDivElement>(null)
  const [base, setBase] = useState<number | null>(null) // 줄 맨 위 ~ 글자 아랫선 (px)
  const measureKey = doc ? `${family}|${doc.settings.fontSize}|${lineHeightPt(doc.settings)}|${unit}` : ''
  useLayoutEffect(() => {
    const el = probeRef.current
    if (!el) return
    const measure = () => {
      const mark = el.firstElementChild as HTMLElement
      setBase(mark.getBoundingClientRect().top - el.getBoundingClientRect().top)
    }
    measure()
    let alive = true
    document.fonts.ready.then(() => alive && measure()) // 손글씨 폰트 로드 후 다시
    return () => {
      alive = false
    }
  }, [measureKey])

  if (loadError) {
    return (
      <main className="center-screen center-screen--gray">
        <p>{loadError}</p>
        <button className="btn btn--light" onClick={() => navigate('/library')}>라이브러리로</button>
      </main>
    )
  }

  if (!doc) {
    return (
      <main className="center-screen center-screen--gray" aria-busy="true">
        <div className="spinner spinner--dark" aria-hidden="true" />
        <p className="library__hint">불러오는 중… 서버가 잠들어 있으면 최대 1분 걸려요.</p>
      </main>
    )
  }

  const s = doc.settings
  const u = (pt: number) => pt * unit
  const L = lineHeightPt(s)
  // 첫 줄 글자 아랫선이 이 높이에 오도록 글 상자를 올린다
  const baseline = u(FIRST_LINE[s.background] + L - s.fontSize * 0.12)
  const top = baseline - (base ?? u(L) * 0.75)
  const fontStyle = {
    fontFamily: family,
    fontSize: u(s.fontSize),
    lineHeight: `${u(L)}px`,
    letterSpacing: `${u(s.letterSpacing)}px`,
  }
  // 보기 전용은 용지 맨 위부터 (첫 줄의 높은 수식이 잘리지 않게)
  const viewStyle = {
    ...fontStyle,
    left: u(SIDE),
    width: u(595 - SIDE * 2),
    top: 0,
    height: u(842 - BOTTOM),
    paddingTop: Math.max(0, top),
    '--hand': fontFamily ? `'${fontFamily}'` : `'none'`,
  } as CSSProperties
  const textStyle = {
    ...fontStyle,
    left: u(SIDE),
    width: u(595 - SIDE * 2),
    top,
    height: u(842 - BOTTOM) - top,
  }

  // 에디터와 내보내기 미리보기가 같은 용지·글자 배치를 씀 (미리보기 = PDF)
  const paper = (
    <Paper background={s.background} onUnitChange={onUnit}>
      {/* PDF 는 제목을 안 찍으므로 미리보기에도 안 보임. 글자 아랫선 재는 용도 */}
      <div ref={probeRef} className="editor__probe" style={fontStyle} aria-hidden="true">
        <span />
      </div>
      {(exporting || preview) && (
        <Suspense fallback={null}>
          <DocView content={doc.content} style={viewStyle} base={base ?? u(L) * 0.75} line={u(L)} />
        </Suspense>
      )}
      {/* 미리보기 중에도 숨겨만 둠: 커서 자리가 남아서 기호·색·사진을 그 자리에 넣음 */}
      {!exporting && (
      <textarea
        ref={textRef}
        className="editor__text"
        style={preview ? { ...textStyle, display: 'none' } : textStyle}
        value={doc.content}
        onChange={(e) => patch({ content: e.target.value })}
        onSelect={syncCaretColor}
        placeholder="여기에 과제를 작성하세요. 수식은 위 버튼이나 $...$ 로 입력해요."
        spellCheck={false}
        aria-label="본문"
      />
      )}
    </Paper>
  )

  if (exporting) {
    return <ExportScreen doc={doc} paper={paper} onBack={() => setExporting(false)} />
  }

  const symBtn = (b: Sym) => (
    <button key={b.label} className="sym-btn" onClick={() => insert(b.insert)} title={b.title}>
      {b.label}
    </button>
  )

  return (
    <div className="screen editor">
      <AppBar
        tall
        left={
          <button className="editor__back" onClick={() => navigate('/library')} aria-label="내 문서함으로">
            <img src={iconBack} width={40} height={40} alt="" />
          </button>
        }
        title={
          <input
            className="editor__title"
            value={doc.title}
            onChange={(e) => patch({ title: e.target.value })}
            maxLength={100}
            aria-label="문서 제목"
          />
        }
        right={
          <>
            <button className="btn btn--outline" aria-pressed={preview} onClick={() => { setMoreOpen(false); setPreview((v) => !v) }}>
              {preview ? '편집하기' : '미리보기'}
            </button>
            <button className="btn btn--outline" onClick={photo.open}>
              사진에서 불러오기
            </button>
            <button className="btn btn--yellow" onClick={() => setExporting(true)}>내보내기</button>
            {/* Figma editor_2 · editor_3: 저장중(돌아가는 원) / 저장됨(체크) */}
            {(saveState !== 'saved' || savedAt) && (
              <span className="editor__save" aria-live="polite" title={`마지막 저장: ${formatKST(savedAt ?? doc.updatedAt)}`}>
                {saveState === 'error' ? (
                  <>
                    <img src={iconAlertDark} width={24} height={24} alt="" />
                    저장 실패
                  </>
                ) : saveState === 'saving' ? (
                  <>
                    <img src={iconSaving} width={24} height={24} alt="" className="export__spin" />
                    저장중
                  </>
                ) : (
                  <>
                    <img src={iconSaved} width={24} height={24} alt="" />
                    저장됨
                  </>
                )}
              </span>
            )}
          </>
        }
      />

      <div className="editor__tools" role="toolbar" aria-label="수식 도구">
        {TOOLBAR_SYMBOLS.map(symBtn)}
        <div className="editor__more" ref={moreRef}>
          <button
            className="square-tool"
            aria-pressed={moreOpen}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            title="기호 더 보기"
            aria-label="기호 더 보기"
          >
            <img src={iconPlusLine} width={25.2} height={25.2} alt="" />
          </button>
          {moreOpen && (
            <div className="sym-popover" role="dialog" aria-label="기호 더 보기">
              <div className="sym-popover__grid">{MORE_SYMBOLS[morePage].map(symBtn)}</div>
              <div className="sym-popover__dots">
                {MORE_SYMBOLS.map((_, i) => (
                  <button
                    key={i}
                    className="sym-popover__dot"
                    aria-current={i === morePage}
                    aria-label={`${i + 1}쪽`}
                    onClick={() => setMorePage(i)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 글자 색: 고른 글자를 [red]…[/red] 로 감쌈. 커서 자리 색이 노란 테두리 */}
        <div className="editor__colors" role="group" aria-label="글자 색">
          {COLOR_DOTS.map((c) => (
            <button
              key={c.value}
              className="color-dot"
              aria-pressed={caretColor === c.value}
              aria-label={c.label}
              title={`${c.label} (글자를 고르고 누르세요)`}
              onPointerDown={(e) => e.preventDefault()} // 본문 선택이 풀리지 않게
              onClick={() => paint(c.value)}
            >
              <img src={caretColor === c.value ? c.on : c.off} width={caretColor === c.value ? 36 : 32} height={caretColor === c.value ? 36 : 32} alt="" />
            </button>
          ))}
        </div>

        <button
          className="square-tool editor__sliders"
          aria-pressed={panelOpen}
          onClick={() => setPanelOpen((v) => !v)}
          title="글자 설정"
          aria-label="글자 설정"
        >
          <img src={iconSliders} width={35} height={35} alt="" />
        </button>
      </div>

      <FontJobBanner />

      <div className="editor__workspace">
        <main className={`editor__body${preview ? ' editor__body--preview' : ''}`} onPointerDown={onBodyPointerDown}>
          <div className="editor__paper">{paper}</div>
        </main>

        {/* Figma sidepanner: 오른쪽 382px 베이지 패널 */}
        {panelOpen && (
          <aside className="editor__panel" aria-label="글자 설정">
            <section className="editor__section">
              <h2 className="editor__section-title">텍스트</h2>
              <Range label="글씨 크기" value={s.fontSize} min={10} max={28} step={1} format={(v) => `${v}pt`} onChange={(v) => patchSettings({ fontSize: v })} />
              <Range label="자간 넓이" value={s.letterSpacing} min={-2} max={6} step={0.5} format={(v) => v.toFixed(1)} onChange={(v) => patchSettings({ letterSpacing: v })} />
              <Range label="행간 넓이" value={s.lineHeight} min={1} max={3} step={0.1} format={() => `${L}px`} onChange={(v) => patchSettings({ lineHeight: v })} />
            </section>

            <section className="editor__section">
              <h2 className="editor__section-title">배경</h2>
              <div className="editor__choices">
                {BACKGROUNDS.map((b) => (
                  <button
                    key={b.value}
                    className={`btn ${s.background === b.value ? 'btn--yellow' : 'btn--outline'}`}
                    aria-pressed={s.background === b.value}
                    onClick={() => patchSettings({ background: b.value })}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </section>

            {!fontFamily && <p className="editor__hint">손글씨 폰트를 불러오지 못해 기본 글꼴로 보여요.</p>}
          </aside>
        )}
      </div>

      {photo.element}
    </div>
  )
}

/** Figma sidepanner: 노란 채움 + 회색 선 + 노란 점 슬라이더 (253px) */
function Range(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
}) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100
  return (
    <label className="range">
      <span className="range__label">
        {props.label} <output>{props.format(props.value)}</output>
      </span>
      <input
        type="range"
        style={{ '--fill': `${fill}%` } as CSSProperties}
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  )
}

const HEADER_KEY = 'spuksak-pdf-header'
type HeaderInfo = { department: string; studentId: string; name: string }

function loadHeader(): HeaderInfo {
  try {
    return { department: '', studentId: '', name: '', ...JSON.parse(localStorage.getItem(HEADER_KEY) ?? '{}') }
  } catch {
    return { department: '', studentId: '', name: '' }
  }
}

/**
 * Figma 12/16 export · export_downloading · export_complete
 * 왼쪽: 에디터와 같은 용지 미리보기 / 오른쪽: 머리글 정보 · 파일 제목 · 안내 · PDF 다운로드(저장중 → 저장됨)
 */
function ExportScreen({ doc, paper, onBack }: { doc: DocumentDetail; paper: ReactNode; onBack: () => void }) {
  const [header, setHeader] = useState<HeaderInfo>(loadHeader)
  const [fileName, setFileName] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  const set = (k: keyof HeaderInfo) => (e: ChangeEvent<HTMLInputElement>) => {
    setHeader((h) => ({ ...h, [k]: e.target.value }))
    setState('idle')
  }

  const download = async () => {
    setState('saving')
    setError(null)
    try {
      localStorage.setItem(HEADER_KEY, JSON.stringify(header)) // 다음에도 그대로 채워 둠
      const h = {
        department: header.department.trim() || undefined,
        studentId: header.studentId.trim() || undefined,
        name: header.name.trim() || undefined,
      }
      // 저장 안 된 변경도 들어가도록 지금 화면의 글·설정 그대로 보냄
      const blob = await api.createPdf({
        title: doc.title,
        content: doc.content,
        settings: doc.settings,
        header: h.department || h.studentId || h.name ? h : undefined,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${fileName.trim() || doc.title || '문서'}.pdf` // 미입력시 문서 제목
      a.click()
      URL.revokeObjectURL(url)
      setState('saved')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF를 만들지 못했어요')
      setState('idle')
    }
  }

  return (
    <div className="screen export">
      <AppBar tall title="PDF로 내보내기" left={<BackButton label="에디터로 돌아가기" onClick={onBack} />} />
      <main className="export__body">
        <div className="export__layout">
          <section className="export__card export__card--preview" aria-label="PDF 미리보기">
            <div className="export__paper">{paper}</div>
          </section>

          <div className="export__side">
            <section className="export__card">
              <h2 className="export__title">머리글에 넣을 정보</h2>
              <p className="export__hint">입력한 정보는 모든 페이지 우측 상단에 자동으로 표기돼요. 미입력시 생략돼요.</p>
              <label className="export__field">
                <span>학과</span>
                <input value={header.department} onChange={set('department')} placeholder="디자인과" maxLength={30} />
              </label>
              <label className="export__field">
                <span>학번</span>
                <input value={header.studentId} onChange={set('studentId')} placeholder="20232135" inputMode="numeric" maxLength={30} />
              </label>
              <label className="export__field">
                <span>이름</span>
                <input value={header.name} onChange={set('name')} placeholder="김채연" maxLength={30} />
              </label>
            </section>

            <section className="export__card">
              <h2 className="export__title">파일 제목</h2>
              <p className="export__hint">미입력시 문서 제목으로 자동 저장돼요.</p>
              <input
                className="export__file-input"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder={doc.title || '문서'}
                maxLength={100}
                aria-label="파일 제목"
              />
            </section>

            <ul className="export__notes">
              <li>
                <img src={iconAlertDark} width={34} height={34} alt="" />
                영문 및 일부 특수기호는 기본 서체로 출력될 수 있습니다.
              </li>
              <li>
                <img src={iconAlertDark} width={34} height={34} alt="" />
                다운로드 전 왼쪽 미리보기에서 문서를 최종 확인해 주세요.
              </li>
            </ul>

            <div className="export__actions">
              <div className="export__download">
                <button className="btn btn--yellow" onClick={download} disabled={state === 'saving'}>
                  <img src={iconDownload} width={24} height={24} alt="" />
                  PDF 다운로드
                </button>
                {state !== 'idle' && (
                  <span className="export__status" role="status">
                    <img
                      className={state === 'saving' ? 'export__spin' : undefined}
                      src={state === 'saving' ? iconSaving : iconSaved}
                      width={state === 'saving' ? 24 : 32}
                      height={state === 'saving' ? 24 : 32}
                      alt=""
                    />
                    {state === 'saving' ? '저장중' : '저장됨'}
                  </span>
                )}
              </div>
              {error && <p className="export__error" role="alert">{error}</p>}
              <p className="export__caption">다운로드 후에도 내 문서함에서 언제든 다시 수정할 수 있어요.</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
