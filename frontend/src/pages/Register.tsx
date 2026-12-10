import { useCallback, useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type SampleSource } from '../api'
import { AppBar, Toolbar, ToolDivider } from '../components/AppBar'
import {
  AlertIcon,
  BackIcon,
  CameraIcon,
  CheckIcon,
  EraserIcon,
  PenIcon,
  StrokeIcon,
  TrashIcon,
  UndoIcon,
  UploadIcon,
} from '../components/icons'
import { askNotificationPermission, isRunning, minutesLeft, useFontJob } from '../fontJob'
import page1 from '../assets/template-page-1.png'
import page2 from '../assets/template-page-2.png'
import page3 from '../assets/template-page-3.png'
import './pages.css'

/*
 * Figma: handwrite_input → handwrite_preview → handwrite_process → handwrite_complete(성공/에러)
 * 방법 1) 화면의 양식 3장 위에 펜으로 직접 쓰기   (source: pen)
 * 방법 2) 종이에 쓴 양식 사진 올리기/촬영하기     (source: upload | camera)
 * 업로드는 3장을 세로로 이어 붙인 PNG 1장으로 보낸다.
 */

const PAGES = [
  { src: page1, label: '참조 글자 (1/3)' },
  { src: page2, label: '정답 글자 (2/3)' },
  { src: page3, label: '정답 글자 + 혼합 문장 (3/3)' },
]

// 양식 1장 = A4(595x842pt). 캔버스는 2배 해상도
const W = 595 * 2
const H = 842 * 2
const MAX_BYTES = 10 * 1024 * 1024
const WIDTHS = [3, 5, 8]
const WIDTH_LABELS = ['얇게', '보통', '굵게']

type Tool = 'pen' | 'eraser'
type Phase = 'input' | 'preview' | 'processing' | 'done' | 'error'
interface Point { x: number; y: number }
interface Stroke { tool: Tool; width: number; points: Point[] }

function drawStrokes(ctx: CanvasRenderingContext2D, list: Stroke[]) {
  ctx.clearRect(0, 0, W, H)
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

/** 여러 장을 세로로 이어 붙인 한 장 */
async function stack(images: CanvasImageSource[], width: number, heights: number[]) {
  const out = document.createElement('canvas')
  out.width = width
  out.height = heights.reduce((a, b) => a + b, 0)
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  let y = 0
  images.forEach((img, i) => {
    ctx.drawImage(img, 0, y, width, heights[i])
    y += heights[i]
  })
  const png = await toBlob(out)
  // 10MB 넘으면 JPEG 로 줄여서 보냄
  return png.size <= MAX_BYTES ? png : toBlob(out, 'image/jpeg', 0.85)
}

export default function Register() {
  const navigate = useNavigate()
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const strokes = useRef<Stroke[][]>(PAGES.map(() => []))
  const history = useRef<number[]>([]) // 획을 그린 페이지 순서 (되돌리기용)
  const current = useRef<{ page: number; stroke: Stroke } | null>(null)

  const [tool, setTool] = useState<Tool>('pen')
  const [width, setWidth] = useState(WIDTHS[1])
  const [strokeCount, setStrokeCount] = useState(0)
  const [photos, setPhotos] = useState<{ files: File[]; urls: string[]; source: SampleSource } | null>(null)
  const { job, start, clear } = useFontJob()
  // 이미 생성 중인 작업이 있으면 바로 대기 화면
  const [phase, setPhase] = useState<Phase>(() => (isRunning(job) ? 'processing' : 'input'))
  const [previews, setPreviews] = useState<string[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // ---------- 그리기 ----------
  const redraw = useCallback((page: number) => {
    const ctx = canvases.current[page]?.getContext('2d')
    if (!ctx) return
    const cur = current.current
    drawStrokes(ctx, cur && cur.page === page ? [...strokes.current[page], cur.stroke] : strokes.current[page])
  }, [])

  // 미리보기에서 돌아오면 캔버스가 새로 생기므로 다시 그린다
  useEffect(() => {
    if (phase === 'input' && !photos) PAGES.forEach((_, i) => redraw(i))
  }, [phase, photos, redraw])

  const toPoint = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }

  const onDown = (page: number) => (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && e.width > 30) return // 손바닥 터치 무시
    e.currentTarget.setPointerCapture(e.pointerId)
    current.current = { page, stroke: { tool, width, points: [toPoint(e)] } }
    redraw(page)
  }
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const cur = current.current
    if (!cur) return
    cur.stroke.points.push(toPoint(e))
    redraw(cur.page)
  }
  const onUp = () => {
    const cur = current.current
    if (!cur) return
    strokes.current[cur.page].push(cur.stroke)
    history.current.push(cur.page)
    current.current = null
    setStrokeCount(history.current.length)
  }

  const undo = () => {
    const page = history.current.pop()
    if (page === undefined) return
    strokes.current[page].pop()
    setStrokeCount(history.current.length)
    redraw(page)
  }
  const clearAll = () => {
    if (!confirm('세 장에 쓴 글씨를 모두 지울까요?')) return
    strokes.current = PAGES.map(() => [])
    history.current = []
    setStrokeCount(0)
    PAGES.forEach((_, i) => redraw(i))
  }

  // ---------- 사진 올리기 (최대 3장, 페이지 순서대로 선택) ----------
  const onPhoto = (source: SampleSource) => (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].slice(0, PAGES.length)
    e.target.value = ''
    if (!files.length) return
    if (files.some((f) => f.size > MAX_BYTES)) {
      alert('사진은 한 장에 10MB 이하만 올릴 수 있어요')
      return
    }
    setPhotos({ files, urls: files.map((f) => URL.createObjectURL(f)), source })
  }
  useEffect(() => () => photos?.urls.forEach((u) => URL.revokeObjectURL(u)), [photos])

  // ---------- 양식 + 손글씨 합성 ----------
  const composePages = async (): Promise<HTMLCanvasElement[]> =>
    Promise.all(
      PAGES.map(async (p, i) => {
        const out = document.createElement('canvas')
        out.width = W
        out.height = H
        const ctx = out.getContext('2d')!
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, W, H)
        ctx.drawImage(await loadImage(p.src), 0, 0, W, H)
        // 지우개가 양식까지 지우지 않도록 손글씨는 별도 레이어에 그려서 얹는다
        const layer = document.createElement('canvas')
        layer.width = W
        layer.height = H
        drawStrokes(layer.getContext('2d')!, strokes.current[i])
        ctx.drawImage(layer, 0, 0)
        return out
      }),
    )

  const buildUpload = async (): Promise<Blob> => {
    if (photos) {
      const imgs = await Promise.all(photos.urls.map(loadImage))
      const w = Math.min(2000, Math.max(...imgs.map((i) => i.naturalWidth)))
      return stack(imgs, w, imgs.map((i) => (i.naturalHeight * w) / i.naturalWidth))
    }
    const pages = await composePages()
    return stack(pages, W, pages.map(() => H))
  }

  const showPreview = async () => {
    const urls = photos
      ? photos.urls
      : await Promise.all((await composePages()).map(async (c) => URL.createObjectURL(await toBlob(c))))
    setPreviews(urls)
    setPhase('preview')
  }
  // 직접 만든 미리보기 URL 만 정리 (사진 URL 은 photos 쪽에서 정리)
  useEffect(
    () => () => previews.forEach((u) => !photos?.urls.includes(u) && URL.revokeObjectURL(u)),
    [previews, photos],
  )

  // ---------- 제출 → 폰트 생성 요청 (상태 조회는 FontJobProvider 가 계속 함) ----------
  const submit = async () => {
    if (!photos && history.current.length === 0) {
      alert('양식에 글씨를 쓰거나 사진을 올려 주세요')
      return
    }
    askNotificationPermission() // 10~30분 뒤 완료 알림용
    setPhase('processing')
    try {
      const file = await buildUpload()
      const { sampleId } = await api.uploadSample(file, photos ? photos.source : 'pen')
      const res = await api.createFontJob(sampleId)
      start(res.jobId)
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : null)
      setPhase('error')
    }
  }

  const status = job?.status
  useEffect(() => {
    if (phase !== 'processing') return
    if (status === 'DONE') setPhase('done')
    else if (status === 'FAILED') setPhase('error')
  }, [phase, status])

  useEffect(() => {
    if (phase !== 'done') return
    const t = setTimeout(() => {
      clear()
      navigate('/library', { replace: true })
    }, 1800)
    return () => clearTimeout(t)
  }, [phase, navigate, clear])

  const progress = job?.progress ?? 0

  const backToInput = () => {
    clear()
    setErrorMsg(null)
    setPhase('input')
  }

  const busy = phase === 'processing' || phase === 'done' || phase === 'error'

  return (
    <div className="screen">
      <AppBar
        title="내 손글씨 등록하기"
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
          <>
            {phase === 'input' && (
              <button className="btn btn--light" onClick={showPreview}>미리보기</button>
            )}
            <button className="btn btn--light" onClick={submit} disabled={busy}>작성 완료</button>
          </>
        }
      />

      {phase === 'input' && (
        <Toolbar label="펜 도구">
          <button className="tool-btn tool-btn--icon" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')} title="펜" aria-label="펜">
            <PenIcon />
          </button>
          <button className="tool-btn tool-btn--icon" aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')} title="지우개" aria-label="지우개">
            <EraserIcon />
          </button>
          <ToolDivider />
          {WIDTHS.map((w, i) => (
            <button key={w} className="tool-btn tool-btn--icon" aria-pressed={width === w} onClick={() => setWidth(w)} title={WIDTH_LABELS[i]} aria-label={WIDTH_LABELS[i]}>
              <StrokeIcon size={w / 1.5} />
            </button>
          ))}
          <ToolDivider />
          <button className="tool-btn tool-btn--icon" onClick={undo} disabled={strokeCount === 0} title="되돌리기" aria-label="되돌리기">
            <UndoIcon />
          </button>
          <button className="tool-btn tool-btn--icon" onClick={clearAll} disabled={strokeCount === 0} title="모두 지우기" aria-label="모두 지우기">
            <TrashIcon />
          </button>
          <ToolDivider />
          <label className="tool-btn tool-btn--icon" title="사진 올리기 (3장)" aria-label="사진 올리기">
            <UploadIcon />
            <input type="file" accept="image/png,image/jpeg" multiple hidden onChange={onPhoto('upload')} />
          </label>
          <label className="tool-btn tool-btn--icon" title="촬영하기" aria-label="촬영하기">
            <CameraIcon />
            <input type="file" accept="image/png,image/jpeg" capture="environment" hidden onChange={onPhoto('camera')} />
          </label>
        </Toolbar>
      )}

      <main className="register__body">
        {phase !== 'input' ? (
          <div className="register__pages">
            {previews.map((src, i) => (
              <img key={src} className="register__page" src={src} alt={`미리보기 ${i + 1}쪽`} />
            ))}
          </div>
        ) : photos ? (
          <div className="register__photo">
            <div className="register__pages">
              {photos.urls.map((src, i) => (
                <img key={src} className="register__page" src={src} alt={`올린 사진 ${i + 1}`} />
              ))}
            </div>
            {photos.files.length < PAGES.length && (
              <p>양식은 3장이에요. 1~3쪽 사진을 한 번에 골라 주세요.</p>
            )}
            <button className="btn btn--light" onClick={() => setPhotos(null)}>사진 지우고 직접 쓰기</button>
          </div>
        ) : (
          PAGES.map((p, i) => (
            <section key={p.src} className="register__sheet" aria-label={p.label}>
              <img src={p.src} alt={`손글씨 입력 양식 ${p.label}`} draggable={false} />
              <canvas
                ref={(el) => { canvases.current[i] = el }}
                width={W}
                height={H}
                className="register__canvas"
                onPointerDown={onDown(i)}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
              />
            </section>
          ))
        )}
      </main>

      {phase === 'processing' && (
        <div className="overlay" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="overlay__title">내 손글씨 등록 중...</p>
          <p className="overlay__sub">완료까지 예상 시간&nbsp;&nbsp;{minutesLeft(progress)}분</p>
          <p className="overlay__detail">완료되면 알림으로 알려드릴게요. 다른 화면으로 가도 괜찮아요.</p>
          <button className="overlay__link" onClick={() => navigate('/library')}>기다리는 동안 라이브러리로 가기</button>
        </div>
      )}

      {phase === 'done' && (
        <div className="overlay overlay--success" role="status" aria-live="polite">
          <span className="overlay__icon"><CheckIcon /></span>
          <p className="overlay__title">내 손글씨가 등록됐어요!</p>
        </div>
      )}

      {phase === 'error' && (
        <div className="overlay overlay--dark" role="alert">
          <span className="overlay__icon"><AlertIcon /></span>
          <p className="overlay__title">
            손글씨 등록 중 에러가 발생했어요.
            <br />
            처음부터 다시 시도해주세요.
          </p>
          {errorMsg && <p className="overlay__detail">{errorMsg}</p>}
          <button className="overlay__link" onClick={backToInput}>손글씨 작성으로 돌아가기</button>
        </div>
      )}
    </div>
  )
}
