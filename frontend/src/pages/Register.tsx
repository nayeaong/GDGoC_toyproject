import { useCallback, useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, charOf, type BadCell, type SampleSource } from '../api'
import { AppBar, Toolbar, ToolDivider } from '../components/AppBar'
import {
  BackIcon,
  CameraIcon,
  EraserIcon,
  PenIcon,
  StrokeIcon,
  TrashIcon,
  UndoIcon,
  UploadIcon,
} from '../components/icons'
import { askNotificationPermission, isRunning, minutesLeft, statusText, useFontJob } from '../fontJob'
import template from '../assets/template.png'
import templatePdf from '../assets/template.pdf?url'
import iconLoading from '../assets/icon-loading.svg'
import iconCheck from '../assets/icon-check.svg'
import iconError from '../assets/icon-error.svg'
import './pages.css'

/*
 * Figma: handwrite_input → handwrite_preview → handwrite_process → handwrite_complete(성공/에러)
 * 양식: backend/template/template.png (A4 1장, 64칸, 네 모서리 마커). 백엔드가 마커로 펴서 칸을 자른다.
 * 방법 1) 화면의 양식 위에 펜으로 직접 쓰기   (source: pen) → 양식 + 손글씨를 합친 PNG 1장
 * 방법 2) 종이에 쓴 양식 사진 1장 올리기/촬영  (source: upload | camera)
 * AI 가 알아보기 어려운 칸이 있으면 NEEDS_REWRITE → 그 칸만 다시 써서 보낸다.
 */

// 양식 원본 크기 (2481 x 3509 = A4 300dpi). 캔버스도 같은 크기로 그린다
const W = 2481
const H = 3509
// 다시 쓰기 칸: 백엔드가 자르는 크기 (18 x 20mm @ 12px/mm)
const CELL_W = 216
const CELL_H = 240
const MAX_BYTES = 10 * 1024 * 1024
const WIDTHS = [6, 10, 17]
const WIDTH_LABELS = ['얇게', '보통', '굵게']
const SHEET = 'sheet'

type Tool = 'pen' | 'eraser'
type Phase = 'input' | 'preview' | 'processing' | 'rewrite' | 'done' | 'error'
interface Point { x: number; y: number }
interface Stroke { tool: Tool; width: number; points: Point[] }

function drawStrokes(ctx: CanvasRenderingContext2D, list: Stroke[]) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  for (const s of list) {
    ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over'
    ctx.strokeStyle = '#000'
    ctx.lineWidth = s.tool === 'eraser' ? s.width * 4 : s.width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    if (s.points.length === 1) ctx.lineTo(s.points[0].x + 0.1, s.points[0].y)
    ctx.stroke()
  }
  ctx.globalCompositeOperation = 'source-over'
}

async function loadImage(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

function toBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지를 만들지 못했어요'))), type, quality),
  )
}

/** 흰 바탕 + (배경 이미지) + 손글씨 */
async function compose(width: number, height: number, strokes: Stroke[], background?: string) {
  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  if (background) ctx.drawImage(await loadImage(background), 0, 0, width, height)
  // 지우개가 양식까지 지우지 않도록 손글씨는 별도 레이어에 그려서 얹는다
  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  drawStrokes(layer.getContext('2d')!, strokes)
  ctx.drawImage(layer, 0, 0)
  return out
}

export default function Register() {
  const navigate = useNavigate()
  const canvases = useRef(new Map<string, HTMLCanvasElement>())
  const strokes = useRef(new Map<string, Stroke[]>())
  const history = useRef<string[]>([]) // 획을 그린 캔버스 순서 (되돌리기용)
  const current = useRef<{ key: string; stroke: Stroke } | null>(null)

  const [tool, setTool] = useState<Tool>('pen')
  const [width, setWidth] = useState(WIDTHS[1])
  const [strokeCount, setStrokeCount] = useState(0)
  const [photo, setPhoto] = useState<{ file: File; url: string; source: SampleSource } | null>(null)
  const { job, start, clear } = useFontJob()
  // 이미 진행 중인 작업이 있으면 바로 대기 화면 / 다시 쓰기 화면
  const [phase, setPhase] = useState<Phase>(() =>
    job?.status === 'NEEDS_REWRITE' ? 'rewrite' : isRunning(job) ? 'processing' : 'input',
  )
  const [preview, setPreview] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const badCells: BadCell[] = job?.status === 'NEEDS_REWRITE' ? job.badCells ?? [] : []

  // ---------- 그리기 (양식 1장 + 다시 쓰기 칸들 공통) ----------
  const listOf = (key: string) => {
    if (!strokes.current.has(key)) strokes.current.set(key, [])
    return strokes.current.get(key)!
  }

  const redraw = useCallback((key: string) => {
    const ctx = canvases.current.get(key)?.getContext('2d')
    if (!ctx) return
    const cur = current.current
    const list = strokes.current.get(key) ?? []
    drawStrokes(ctx, cur && cur.key === key ? [...list, cur.stroke] : list)
  }, [])

  // 미리보기에서 돌아오면 캔버스가 새로 생기므로 다시 그린다
  useEffect(() => {
    if (phase === 'input' || phase === 'rewrite') canvases.current.forEach((_, key) => redraw(key))
  }, [phase, photo, redraw])

  const bind = (key: string) => (el: HTMLCanvasElement | null) => {
    if (el) canvases.current.set(key, el)
    else canvases.current.delete(key)
  }

  const toPoint = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }
  }

  const onDown = (key: string) => (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && e.width > 30) return // 손바닥 터치 무시
    e.currentTarget.setPointerCapture(e.pointerId)
    current.current = { key, stroke: { tool, width, points: [toPoint(e)] } }
    redraw(key)
  }
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const cur = current.current
    if (!cur) return
    cur.stroke.points.push(toPoint(e))
    redraw(cur.key)
  }
  const onUp = () => {
    const cur = current.current
    if (!cur) return
    listOf(cur.key).push(cur.stroke)
    history.current.push(cur.key)
    current.current = null
    setStrokeCount(history.current.length)
  }

  const canvasProps = (key: string) => ({
    ref: bind(key),
    onPointerDown: onDown(key),
    onPointerMove: onMove,
    onPointerUp: onUp,
    onPointerCancel: onUp,
  })

  const undo = () => {
    const key = history.current.pop()
    if (key === undefined) return
    listOf(key).pop()
    setStrokeCount(history.current.length)
    redraw(key)
  }
  const clearKeys = (keys: string[]) => {
    for (const k of keys) strokes.current.set(k, [])
    history.current = history.current.filter((k) => !keys.includes(k))
    setStrokeCount(history.current.length)
    keys.forEach(redraw)
  }
  const clearAll = () => {
    if (!confirm('양식에 쓴 글씨를 모두 지울까요?')) return
    clearKeys([SHEET])
  }

  // ---------- 사진 올리기 (양식 1장) ----------
  const onPhoto = (source: SampleSource) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_BYTES) {
      alert('사진은 10MB 이하만 올릴 수 있어요')
      return
    }
    setPhoto({ file, url: URL.createObjectURL(file), source })
  }
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  // ---------- 양식 + 손글씨 → 올릴 파일 ----------
  const buildUpload = async (): Promise<Blob> => {
    if (photo) return photo.file
    const page = await compose(W, H, listOf(SHEET), template)
    const png = await toBlob(page)
    // 10MB 넘으면 JPEG 로 줄여서 보냄
    return png.size <= MAX_BYTES ? png : toBlob(page, 'image/jpeg', 0.9)
  }

  const showPreview = async () => {
    const url = photo ? photo.url : URL.createObjectURL(await toBlob(await compose(W, H, listOf(SHEET), template)))
    setPreview(url)
    setPhase('preview')
  }
  // 직접 만든 미리보기 URL 만 정리 (사진 URL 은 photo 쪽에서 정리)
  useEffect(() => () => { if (preview && preview !== photo?.url) URL.revokeObjectURL(preview) }, [preview, photo])

  // ---------- 제출 → 폰트 생성 요청 (상태 조회는 FontJobProvider 가 계속 함) ----------
  const submit = async () => {
    if (!photo && listOf(SHEET).length === 0) {
      alert('양식에 글씨를 쓰거나 사진을 올려 주세요')
      return
    }
    askNotificationPermission() // 10~30분 뒤 완료 알림용
    setPhase('processing')
    try {
      const file = await buildUpload()
      const { sampleId } = await api.uploadSample(file, photo ? photo.source : 'pen')
      // 여기서 사진을 펴고 칸을 자름 → 마커를 못 찾으면 400 (메시지에 이유)
      const res = await api.createFontJob(sampleId)
      start(res.jobId)
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : null)
      setPhase('error')
    }
  }

  // ---------- 불량 칸만 다시 보내기 ----------
  const submitRewrite = async () => {
    if (!job) return
    const missing = badCells.filter((c) => listOf(c.codepoint).length === 0)
    if (missing.length) {
      alert(`아직 안 쓴 칸이 있어요: ${missing.map(charOf).join(', ')}`)
      return
    }
    setSending(true)
    try {
      const cells = await Promise.all(
        badCells.map(async (c) => ({
          codepoint: c.codepoint,
          image: await toBlob(await compose(CELL_W, CELL_H, listOf(c.codepoint))),
        })),
      )
      const res = await api.rewriteCells(job.jobId, cells)
      clearKeys(badCells.map((c) => c.codepoint))
      start(res.jobId)
      setPhase('processing')
    } catch (e) {
      alert(e instanceof Error ? e.message : '보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSending(false)
    }
  }

  const status = job?.status
  useEffect(() => {
    if (phase !== 'processing') return
    if (status === 'DONE') setPhase('done')
    else if (status === 'FAILED') setPhase('error')
    else if (status === 'NEEDS_REWRITE') setPhase('rewrite')
  }, [phase, status])

  useEffect(() => {
    if (phase !== 'done') return
    const t = setTimeout(() => {
      clear()
      navigate('/library', { replace: true })
    }, 1800)
    return () => clearTimeout(t)
  }, [phase, navigate, clear])

  const backToInput = () => {
    clear()
    setErrorMsg(null)
    setPhase('input')
  }

  const busy = phase === 'processing' || phase === 'done' || phase === 'error'
  const waitingText = job ? statusText(job) : null

  return (
    <div className="screen">
      <AppBar
        title={phase === 'rewrite' ? '글자 다시 쓰기' : '내 손글씨 등록하기'}
        left={
          !busy && (
            <button
              className="btn btn--light btn--icon"
              onClick={() => (phase === 'preview' ? setPhase('input') : navigate('/library'))}
              aria-label={phase === 'preview' ? '다시 쓰기' : '라이브러리로'}
            >
              <BackIcon />
            </button>
          )
        }
        right={
          phase === 'rewrite' ? (
            <button className="btn btn--accent" onClick={submitRewrite} disabled={sending}>
              {sending ? '보내는 중…' : '다시 보내기'}
            </button>
          ) : (
            <>
              {phase === 'input' && (
                <button className="btn btn--light" onClick={showPreview}>미리보기</button>
              )}
              <button className="btn btn--accent" onClick={submit} disabled={busy}>작성 완료</button>
            </>
          )
        }
      />

      {(phase === 'input' && !photo) || phase === 'rewrite' ? (
        <Toolbar label="펜 도구" short>
          <button className="tool-btn tool-btn--icon" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')} title="펜" aria-label="펜">
            <PenIcon />
          </button>
          <button className="tool-btn tool-btn--icon" aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')} title="지우개" aria-label="지우개">
            <EraserIcon />
          </button>
          <ToolDivider />
          {WIDTHS.map((w, i) => (
            <button key={w} className="tool-btn tool-btn--icon" aria-pressed={width === w} onClick={() => setWidth(w)} title={WIDTH_LABELS[i]} aria-label={WIDTH_LABELS[i]}>
              <StrokeIcon size={w / 3} />
            </button>
          ))}
          <ToolDivider />
          <button className="tool-btn tool-btn--icon" onClick={undo} disabled={strokeCount === 0} title="되돌리기" aria-label="되돌리기">
            <UndoIcon />
          </button>
          {phase === 'input' && (
            <>
              <button className="tool-btn tool-btn--icon" onClick={clearAll} disabled={strokeCount === 0} title="모두 지우기" aria-label="모두 지우기">
                <TrashIcon />
              </button>
              <ToolDivider />
              <label className="tool-btn tool-btn--icon" title="양식 사진 올리기" aria-label="양식 사진 올리기">
                <UploadIcon />
                <input type="file" accept="image/png,image/jpeg" hidden onChange={onPhoto('upload')} />
              </label>
              <label className="tool-btn tool-btn--icon" title="양식 촬영하기" aria-label="양식 촬영하기">
                <CameraIcon />
                <input type="file" accept="image/png,image/jpeg" capture="environment" hidden onChange={onPhoto('camera')} />
              </label>
              {/* 종이에 쓰고 사진으로 올릴 사람을 위한 인쇄용 양식 (backend/template/template.pdf) */}
              <a className="tool-btn tool-btn--text" href={templatePdf} download="슥삭_손글씨_양식.pdf" title="종이에 쓰고 사진으로 올릴 때">
                인쇄용 양식
              </a>
            </>
          )}
        </Toolbar>
      ) : null}

      <main className="register__body">
        {phase === 'rewrite' ? (
          <section className="rewrite" aria-label="다시 쓸 글자">
            <p className="rewrite__desc">
              알아보기 어려운 글자 {badCells.length}개만 다시 써 주세요. 칸을 가득 채워 크게 쓰면 좋아요.
            </p>
            <div className="rewrite__grid">
              {badCells.map((c) => (
                <figure key={c.codepoint} className="rewrite__cell">
                  <figcaption>
                    <span className="rewrite__char">{charOf(c)}</span>
                    <button
                      className="rewrite__clear"
                      onClick={() => clearKeys([c.codepoint])}
                      aria-label={`${charOf(c)} 지우기`}
                    >
                      지우기
                    </button>
                  </figcaption>
                  <div className="rewrite__box">
                    <span className="rewrite__guide" aria-hidden="true">{charOf(c)}</span>
                    <canvas width={CELL_W} height={CELL_H} className="register__canvas" {...canvasProps(c.codepoint)} />
                  </div>
                  {c.reason && <p className="rewrite__reason">{c.reason}</p>}
                </figure>
              ))}
            </div>
          </section>
        ) : phase !== 'input' ? (
          preview && (
            <div className="register__pages">
              <img className="register__page register__page--single" src={preview} alt="올릴 양식 미리보기" />
            </div>
          )
        ) : photo ? (
          <div className="register__photo">
            <div className="register__pages">
              <img className="register__page register__page--single" src={photo.url} alt="올린 양식 사진" />
            </div>
            <p>네 모서리의 검은 표시가 모두 보여야 칸을 정확히 자를 수 있어요.</p>
            <button className="btn btn--light" onClick={() => setPhoto(null)}>사진 지우고 직접 쓰기</button>
          </div>
        ) : (
          <section className="register__sheet" aria-label="손글씨 입력 양식">
            <img src={template} alt="손글씨 폰트 만들기 양식 (64칸)" draggable={false} />
            <canvas width={W} height={H} className="register__canvas" {...canvasProps(SHEET)} />
          </section>
        )}
      </main>

      {phase === 'processing' && (
        <div className="overlay" role="status" aria-live="polite">
          <img className="overlay__icon overlay__icon--spin" src={iconLoading} width={90} height={90} alt="" />
          <p className="overlay__title">내 손글씨 등록 중...</p>
          <p className="overlay__sub">
            {waitingText ?? <>완료까지 예상 시간&nbsp;&nbsp;{minutesLeft(job?.progress ?? 0)}분</>}
          </p>
          <p className="overlay__detail">완료되면 알림으로 알려드릴게요. 다른 화면으로 가도 괜찮아요.</p>
          <button className="overlay__link" onClick={() => navigate('/library')}>기다리는 동안 라이브러리로 가기</button>
        </div>
      )}

      {phase === 'done' && (
        <div className="overlay overlay--success" role="status" aria-live="polite">
          <img className="overlay__icon" src={iconCheck} width={90} height={90} alt="" />
          <p className="overlay__title">내 손글씨가 등록됐어요!</p>
        </div>
      )}

      {phase === 'error' && (
        <div className="overlay overlay--dark" role="alert">
          <img className="overlay__icon" src={iconError} width={90} height={90} alt="" />
          <p className="overlay__title">
            손글씨 등록 중 에러가 발생했어요.
            <br />
            처음부터 다시 시도해주세요.
          </p>
          {(errorMsg ?? job?.errorMessage) && <p className="overlay__detail">{errorMsg ?? job?.errorMessage}</p>}
          <button className="overlay__link" onClick={backToInput}>손글씨 작성으로 돌아가기</button>
        </div>
      )}
    </div>
  )
}
