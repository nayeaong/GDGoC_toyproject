/*
 * 폰트 생성 작업 추적 (10~30분 걸림)
 * - jobId 를 localStorage 에 저장 → 다른 화면으로 가거나 새로고침해도 계속 조회
 * - 완료/실패 시 화면 알림(토스트) + 브라우저 알림
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, type BadCell, type FontJobStatus } from './api'
import './components/components.css'

const KEY = 'spuksak-font-job'
const POLL_MS = 4000 // 명세: 3~5초 간격

export interface FontJobState {
  jobId: number
  status: FontJobStatus
  progress: number
  badCells?: BadCell[] | null
  errorMessage?: string | null
  /** AI 서버 대기열에서 5분 넘게 기다리는 중 */
  waiting?: boolean
  /** 다시 쓰기로 만든 작업 (다시 쓰기는 최대 1번) */
  rewritten?: boolean
}

interface Ctx {
  job: FontJobState | null
  start: (jobId: number, opts?: { rewritten?: boolean }) => void
  clear: () => void
}

const FontJobContext = createContext<Ctx>({ job: null, start: () => {}, clear: () => {} })

export const useFontJob = () => useContext(FontJobContext)

/** 끝난 상태: 완료 / 실패 / 불량 칸 다시 쓰기 필요 */
const FINISHED: FontJobStatus[] = ['DONE', 'FAILED', 'NEEDS_REWRITE']

export const isRunning = (job: FontJobState | null) => !!job && !FINISHED.includes(job.status)

/** 진행 띠·대기 화면에 보일 상태 문구 */
export function statusText(job: FontJobState) {
  if (job.status === 'CROPPING') return '사진에서 칸을 자르는 중'
  if (job.waiting) return 'AI 서버가 바빠서 생성 대기 중이에요'
  if (job.status === 'QUEUED') return '생성 대기 중'
  return null
}

/** 진행률로 남은 시간(분) 대략 계산, 최대 30분 기준 */
export const minutesLeft = (progress: number) => Math.max(1, Math.ceil(((100 - progress) / 100) * 30))

function load(): FontJobState | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as FontJobState) : null
  } catch {
    return null
  }
}

function save(job: FontJobState | null) {
  try {
    if (job) localStorage.setItem(KEY, JSON.stringify(job))
    else localStorage.removeItem(KEY)
  } catch {
    // 무시
  }
}

/** 버튼 클릭 같은 사용자 동작 안에서 불러야 권한 창이 뜬다 */
export function askNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {})
  }
}

function browserNotify(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  if (document.visibilityState === 'visible') return // 화면 보고 있으면 토스트로 충분
  try {
    new Notification(title, { body, icon: '/favicon.svg' })
  } catch {
    // 일부 모바일 브라우저는 new Notification 미지원
  }
}

export function FontJobProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<FontJobState | null>(load)
  const [toast, setToast] = useState<'done' | 'failed' | 'rewrite' | null>(null)
  const location = useLocation()
  // 등록 화면에 있으면 그 화면의 완료/에러 오버레이가 보이므로 토스트는 생략
  const onRegister = useRef(false)
  useEffect(() => {
    onRegister.current = location.pathname === '/register'
  }, [location.pathname])

  const update = useCallback((next: FontJobState | null) => {
    save(next)
    setJob(next)
  }, [])

  const start = useCallback(
    (jobId: number, opts?: { rewritten?: boolean }) => {
      setToast(null)
      update({ jobId, status: 'QUEUED', progress: 0, rewritten: opts?.rewritten })
    },
    [update],
  )
  const clear = useCallback(() => update(null), [update])

  // 완료 알림은 6초 뒤 자동으로 닫힘 (실패 알림은 직접 닫을 때까지 유지)
  useEffect(() => {
    if (toast !== 'done') return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  const running = isRunning(job)
  const jobId = job?.jobId
  const rewritten = job?.rewritten

  useEffect(() => {
    if (!running || jobId === undefined) return
    let alive = true
    const tick = async () => {
      try {
        const res = await api.getFontJob(jobId)
        if (!alive) return
        update({
          jobId,
          status: res.status,
          progress: res.progress,
          badCells: res.badCells,
          errorMessage: res.errorMessage,
          waiting: res.waiting,
          rewritten,
        })
        if (res.status === 'NEEDS_REWRITE') {
          browserNotify('다시 써야 할 글자가 있어요', '알아보기 어려운 칸만 다시 써 주세요.')
          if (!onRegister.current) setToast('rewrite')
        } else if (res.status === 'DONE') {
          browserNotify('내 손글씨가 등록됐어요!', '이제 손글씨로 과제를 써 보세요.')
          if (!onRegister.current) setToast('done')
        } else if (res.status === 'FAILED') {
          browserNotify('손글씨 등록에 실패했어요', '처음부터 다시 시도해 주세요.')
          if (!onRegister.current) setToast('failed')
        }
      } catch {
        // 일시적 오류는 다음 조회 때 다시 시도
      }
    }
    tick()
    const t = setInterval(tick, POLL_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [running, jobId, rewritten, update])

  return (
    <FontJobContext.Provider value={{ job, start, clear }}>
      {children}
      {toast && (
        <div className={`toast ${toast === 'failed' ? 'toast--error' : ''}`} role="status" aria-live="polite">
          <span>
            {toast === 'done'
              ? '내 손글씨가 등록됐어요!'
              : toast === 'rewrite'
                ? '다시 써야 할 글자가 있어요.'
                : '손글씨 등록 중 에러가 발생했어요.'}
          </span>
          {toast === 'failed' && (
            <Link to="/register" onClick={() => { setToast(null); clear() }}>다시 등록하기</Link>
          )}
          {toast === 'rewrite' && (
            <Link to="/register" onClick={() => setToast(null)}>다시 쓰러 가기</Link>
          )}
          <button onClick={() => setToast(null)} aria-label="알림 닫기">✕</button>
        </div>
      )}
    </FontJobContext.Provider>
  )
}

/** 라이브러리·에디터 상단에 보이는 진행 상태 띠 */
export function FontJobBanner() {
  const { job } = useFontJob()
  if (job?.status === 'NEEDS_REWRITE') {
    return (
      <Link to="/register" className="job-banner" role="status">
        {job.rewritten
          ? '다시 써도 알아보기 어려운 글자가 있어요. 눌러서 확인하기'
          : `다시 써야 할 글자가 ${job.badCells?.length ?? 0}개 있어요. 눌러서 다시 쓰기`}
      </Link>
    )
  }
  if (!isRunning(job)) return null
  return (
    <Link to="/register" className="job-banner" role="status">
      <span className="spinner spinner--small" aria-hidden="true" />
      <span>
        {statusText(job!) ?? `내 손글씨 만드는 중… ${job!.progress}% · 약 ${minutesLeft(job!.progress)}분 남음`}
      </span>
      <span className="job-banner__bar" style={{ width: `${job!.progress}%` }} aria-hidden="true" />
    </Link>
  )
}
