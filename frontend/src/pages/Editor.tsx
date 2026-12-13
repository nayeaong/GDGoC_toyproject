import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, fontUrl, formatKST, type Background, type DocumentDetail, type DocumentSettings, type Font, type FontVersion } from '../api'
import { AppBar, Toolbar, ToolDivider } from '../components/AppBar'
import { BackIcon, BackgroundIcon, HandIcon, SlidersIcon } from '../components/icons'
import { Paper } from '../components/Paper'
import { FontJobBanner } from '../fontJob'
import './pages.css'

/** 수식 버튼 (Figma editer 툴바 순서). 커서 위치에 $...$ LaTeX 를 넣는다. `|` = 넣은 뒤 커서 위치 */
const SYMBOL_GROUPS: { label: string; insert: string; title: string }[][] = [
  [
    { label: 'a/b', insert: '$\\frac{|}{}$', title: '분수' },
    { label: 'x²', insert: '$^{|}$', title: '윗첨자' },
    { label: 'xₙ', insert: '$_{|}$', title: '아래첨자' },
    { label: '√', insert: '$\\sqrt{|}$', title: '루트' },
  ],
  [
    { label: 'α', insert: '$\\alpha$|', title: '알파' },
    { label: 'β', insert: '$\\beta$|', title: '베타' },
    { label: 'θ', insert: '$\\theta$|', title: '세타' },
    { label: 'π', insert: '$\\pi$|', title: '파이' },
    { label: 'Δ', insert: '$\\Delta$|', title: '델타' },
    { label: 'Ω', insert: '$\\Omega$|', title: '오메가' },
  ],
  [
    { label: '∞', insert: '$\\infty$|', title: '무한대' },
    { label: '∂', insert: '$\\partial$|', title: '편미분' },
    { label: '∫', insert: '$\\int_{|}^{}$', title: '적분' },
    { label: 'dy/dx', insert: '$\\frac{dy}{dx}$|', title: '미분' },
  ],
]

const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: 'grid', label: '모눈' },
  { value: 'lined', label: '줄' },
  { value: 'blank', label: '무지' },
]

const SAVE_DELAY_MS = 800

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
  const [handwriting, setHandwriting] = useState(true)
  const [panelOpen, setPanelOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [unit, setUnit] = useState(1)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  const onUnit = useCallback((u: number) => setUnit(u), [])

  // ---------- 글자 아랫선 위치 재기 (백엔드 align 과 같은 방식) ----------
  const family = handwriting && fontFamily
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
  const textStyle = {
    ...fontStyle,
    left: u(SIDE),
    width: u(595 - SIDE * 2),
    top,
    height: u(842 - BOTTOM) - top,
  }

  return (
    <div className="screen">
      <AppBar
        left={
          <button className="btn btn--light" onClick={() => navigate('/library')} aria-label="라이브러리로">
            <BackIcon />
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
            <span className="editor__save" aria-live="polite" title={`마지막 저장: ${formatKST(savedAt ?? doc.updatedAt)}`}>
              {saveState === 'saving' ? '저장 중…' : saveState === 'error' ? '저장 실패' : '저장됨'}
            </span>
            {/* OCR(사진 → 글자) API 는 아직 없음 */}
            <button className="btn btn--outline" onClick={() => setNotice('사진에서 불러오기(OCR)는 준비 중이에요.')}>
              사진에서 불러오기
            </button>
            <button className="btn btn--yellow" onClick={() => setExportOpen(true)}>내보내기</button>
          </>
        }
      />

      <Toolbar label="수식 도구">
        {SYMBOL_GROUPS.flat().map((b) => (
          <button key={b.label} className="tool-btn" onClick={() => insert(b.insert)} title={b.title}>
            {b.label}
          </button>
        ))}
        <ToolDivider />
        <button
          className="tool-btn tool-btn--icon"
          onClick={() => {
            const i = BACKGROUNDS.findIndex((b) => b.value === s.background)
            patchSettings({ background: BACKGROUNDS[(i + 1) % BACKGROUNDS.length].value })
          }}
          title={`배경: ${BACKGROUNDS.find((b) => b.value === s.background)?.label}`}
          aria-label="배경 바꾸기"
        >
          <BackgroundIcon />
        </button>
        <button
          className="tool-btn tool-btn--icon"
          aria-pressed={handwriting}
          onClick={() => setHandwriting((v) => !v)}
          title="손글씨 ON/OFF"
          aria-label="손글씨 ON/OFF"
        >
          <HandIcon />
        </button>
        <button
          className="tool-btn tool-btn--icon"
          aria-pressed={panelOpen}
          onClick={() => setPanelOpen((v) => !v)}
          title="글자 설정"
          aria-label="글자 설정"
        >
          <SlidersIcon />
        </button>
      </Toolbar>

      <FontJobBanner />
      {notice && (
        <p className="editor__notice" role="status">
          {notice} <button onClick={() => setNotice(null)}>닫기</button>
        </p>
      )}

      <div className="editor__workspace">
        {/* Figma editer_2: 왼쪽 조절 패널 (글씨 크기 · 자간 넓이 · 행간 넓이) */}
        {panelOpen && (
          <aside className="editor__panel" aria-label="글자 설정">
            <Range label="글씨 크기" value={s.fontSize} min={10} max={28} step={1} unit="pt" onChange={(v) => patchSettings({ fontSize: v })} />
            <Range label="자간 넓이" value={s.letterSpacing} min={-2} max={6} step={0.5} unit="px" onChange={(v) => patchSettings({ letterSpacing: v })} />
            <Range label="행간 넓이" value={s.lineHeight} min={1} max={3} step={0.1} onChange={(v) => patchSettings({ lineHeight: v })} />
            <label className="editor__field">
              <span>글씨체 버전</span>
              <select
                value={s.version}
                onChange={(e) => patchSettings({ version: e.target.value as FontVersion })}
              >
                {(['v1', 'v2', 'v3'] as const).map((v) => (
                  <option key={v} value={v}>
                    {v}
                    {versionNote(font?.versions.find((x) => x.version === v)?.status)}
                  </option>
                ))}
              </select>
            </label>
            <div className="editor__bg">
              <span>배경</span>
              <div>
                {BACKGROUNDS.map((b) => (
                  <button key={b.value} className="btn btn--light" aria-pressed={s.background === b.value} onClick={() => patchSettings({ background: b.value })}>
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
            {!fontFamily && <p className="editor__hint">손글씨 폰트를 불러오지 못해 기본 글꼴로 보여요.</p>}
          </aside>
        )}

        <main className="editor__body">
          <div className="editor__paper">
            <Paper background={s.background} onUnitChange={onUnit}>
              {/* PDF 는 제목을 안 찍으므로 미리보기에도 안 보임. 글자 아랫선 재는 용도 */}
              <div ref={probeRef} className="editor__probe" style={fontStyle} aria-hidden="true">
                <span />
              </div>
              <textarea
                ref={textRef}
                className="editor__text"
                style={textStyle}
                value={doc.content}
                onChange={(e) => patch({ content: e.target.value })}
                placeholder="여기에 과제를 작성하세요. 수식은 위 버튼이나 $...$ 로 입력해요."
                spellCheck={false}
                aria-label="본문"
              />
            </Paper>
          </div>
        </main>
      </div>

      {exportOpen && <ExportDialog doc={doc} onClose={() => setExportOpen(false)} />}
    </div>
  )
}

function versionNote(status?: string) {
  if (status === 'READY') return ''
  if (status === 'FAILED') return ' (실패)'
  return ' (생성 중)'
}

/** Figma: 노란 채움 + 회색 선 + 노란 점 슬라이더 */
function Range(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  onChange: (v: number) => void
}) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100
  return (
    <label className="range">
      <span className="range__label">
        {props.label} <output>{props.value}{props.unit}</output>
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

/** 플로우: PDF 파일 내보내기 로딩 → PDF 출력 → 다운로드 */
function ExportDialog({ doc, onClose }: { doc: DocumentDetail; onClose: () => void }) {
  const [studentId, setStudentId] = useState('')
  const [name, setName] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setState('loading')
    try {
      const header = studentId || name ? { studentId: studentId || undefined, name: name || undefined } : undefined
      // 저장 안 된 변경도 들어가도록 지금 화면의 글·설정 그대로 보냄
      const blob = await api.createPdf({ title: doc.title, content: doc.content, settings: doc.settings, header })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${doc.title || '문서'}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF를 만들지 못했어요')
      setState('error')
    }
  }

  return (
    <div className="overlay overlay--modal" role="dialog" aria-modal="true" aria-labelledby="export-title" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        {state === 'loading' ? (
          <>
            <div className="spinner" aria-hidden="true" />
            <p className="dialog__title" role="status">PDF 파일 내보내는 중…</p>
          </>
        ) : (
          <>
            <h2 id="export-title" className="dialog__title">PDF로 내보내기</h2>
            <p className="dialog__desc">머리글에 넣을 정보 (선택)</p>
            <label className="dialog__field">
              <span>학번</span>
              <input value={studentId} onChange={(e) => setStudentId(e.target.value)} inputMode="numeric" placeholder="20241234" />
            </label>
            <label className="dialog__field">
              <span>이름</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="홍길동" />
            </label>
            {error && <p className="dialog__error" role="alert">{error}</p>}
            <div className="dialog__actions">
              <button className="btn btn--light" onClick={onClose}>취소</button>
              <button className="btn btn--yellow" onClick={download}>PDF 다운로드</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
