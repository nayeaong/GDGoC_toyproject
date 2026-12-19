import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, charOf, type BadCell } from '../api'
import { AppBar, BackButton } from '../components/AppBar'
import { askNotificationPermission, isRunning, minutesLeft, statusText, useFontJob } from '../fontJob'
import { PAGE_MM, TEMPLATE_CELLS } from '../templateCells'
import template from '../assets/template.png'
import templatePdf from '../assets/template.pdf?url'
import iconLoading from '../assets/icon-loading.svg'
import iconCheck from '../assets/icon-check.svg'
import iconError from '../assets/icon-error.svg'
import iconDownload from '../assets/icon-download.svg'
import iconAlertDark from '../assets/icon-alert-dark.svg'
import iconCancel from '../assets/icon-cancel.svg'
import './pages.css'

/*
 * 손글씨 등록 — Figma 12/16: handwrite · handwrite_upload · handwrite_re · handwrite_error · handwrite_totalerror
 * 1) 입력 양식 PDF 받기 → 2) 패드 필기 앱에서 쓰기 (종이에 써서 스캔도 OK) → 3) 파일 1개 올리기
 *    - pdf(첫 장만) · png · jpg, 10MB 이하. 백엔드가 네 모서리 무늬 마커로 펴서 60칸을 자른다
 * NEEDS_REWRITE → 팝업으로 불량 글자 안내 → "다시 작성하기" 면 같은 화면에 "다시 작성할 글자" 띠가 붙고
 *    그 칸만 다시 쓴 양식 1개를 올림 → POST /font-jobs/{id}/rewrite {sampleId} (다시 쓰기는 최대 1번)
 * 에러는 서버 message 그대로 팝업에
 */

const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT = 'application/pdf,image/png,image/jpeg'
const TYPES = ['application/pdf', 'image/png', 'image/jpeg']

type Phase = 'input' | 'processing' | 'done' | 'error'

/** 고른 파일 검사. 문제 있으면 이유 문구 */
function checkFile(file: File) {
  if (!TYPES.includes(file.type)) return 'pdf, png, jpg 파일만 올릴 수 있어요'
  if (file.size > MAX_BYTES) return '10MB 이하 파일만 올릴 수 있어요'
  return null
}

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : '올리지 못했어요. 다시 시도해 주세요.')

/** 양식 그림 (다시 쓰기 중이면 다시 쓸 칸을 노랗게 표시) */
function TemplateView({ cells }: { cells: BadCell[] }) {
  const [pw, ph] = PAGE_MM
  return (
    <div className="register__template">
      <img src={template} alt="손글씨 입력 양식 (60칸)" draggable={false} />
      {cells.map((c) => {
        const box = TEMPLATE_CELLS[c.codepoint]
        if (!box) return null
        const [x, y, w, h] = box
        return (
          <span
            key={c.codepoint}
            className="register__mark"
            style={{ left: `${(x / pw) * 100}%`, top: `${(y / ph) * 100}%`, width: `${(w / pw) * 100}%`, height: `${(h / ph) * 100}%` }}
            aria-hidden="true"
          />
        )
      })}
    </div>
  )
}

export default function Register() {
  const navigate = useNavigate()
  const { job, start, clear } = useFontJob()
  const needsRewrite = job?.status === 'NEEDS_REWRITE'
  // 이미 진행 중인 작업이 있으면 바로 대기 화면
  const [phase, setPhase] = useState<Phase>(() => (isRunning(job) ? 'processing' : 'input'))
  // 불량 글자 팝업 (다시 쓰기 작업이 들어오면 처음에 한 번 띄움)
  const [badPopup, setBadPopup] = useState(needsRewrite)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  // 새 작업을 보내는 동안엔 원래 작업(NEEDS_REWRITE) 상태를 무시 → 대기 화면이 바로 닫히지 않게
  const [leftJob, setLeftJob] = useState<number | null>(null)

  const badCells: BadCell[] = needsRewrite ? job?.badCells ?? [] : []
  const chars = badCells.map(charOf)
  // 다시 쓰기로 만든 작업이 또 불량이면 더는 다시 쓰기 불가
  const rewriteUsed = needsRewrite && !!job?.rewritten

  // ---------- 다 쓴 양식 고르기 (클릭 · 끌어다 놓기) ----------
  const pick = (f: File | undefined) => {
    if (!f) return
    const problem = checkFile(f)
    setFileError(problem)
    setFile(problem ? null : f)
  }
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    pick(e.target.files?.[0])
    e.target.value = ''
  }
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    pick(e.dataTransfer.files?.[0])
  }

  // ---------- 학습 시작하기 → 처음 등록 or 불량 칸만 다시 쓴 양식 ----------
  const submit = async () => {
    if (!file) return
    askNotificationPermission() // 10~30분 뒤 완료 알림용
    setLeftJob(job?.jobId ?? null)
    setPhase('processing')
    try {
      const { sampleId } = await api.uploadSample(file, 'upload')
      if (needsRewrite && job && !rewriteUsed) {
        // 실패해도 원래 작업은 그대로라 다시 올리면 됨
        const res = await api.rewriteCells(job.jobId, sampleId)
        start(res.jobId, { rewritten: true })
      } else {
        // 여기서 양식을 펴고 칸을 자름 → 마커를 못 찾으면 400 (메시지에 이유)
        const res = await api.createFontJob(sampleId)
        start(res.jobId)
      }
      setFile(null)
    } catch (e) {
      setErrorMsg(errorText(e))
      setPhase('error')
    }
  }

  const status = job?.status
  const stale = job !== null && job.jobId === leftJob
  useEffect(() => {
    if (phase !== 'processing' || stale) return
    if (status === 'DONE') setPhase('done')
    else if (status === 'FAILED') setPhase('error')
    else if (status === 'NEEDS_REWRITE') {
      setPhase('input')
      setBadPopup(true)
    }
  }, [phase, status, stale])

  useEffect(() => {
    if (phase !== 'done') return
    const t = setTimeout(() => {
      clear()
      navigate('/library', { replace: true })
    }, 1800)
    return () => clearTimeout(t)
  }, [phase, navigate, clear])

  /** 에러 팝업 닫기: 다시 쓰기 중이면 그 화면으로, 아니면 처음부터 */
  const closeError = () => {
    if (!needsRewrite) clear()
    setErrorMsg(null)
    setPhase('input')
  }
  // 4-1 sampleId 없이 → 불량 칸도 원래 글씨로 새 작업 (다시 쓰기 횟수엔 안 셈)
  const proceed = async () => {
    if (!job) return
    setBadPopup(false)
    setLeftJob(job.jobId)
    setPhase('processing')
    try {
      const res = await api.rewriteCells(job.jobId)
      start(res.jobId, { rewritten: true })
    } catch (e) {
      setErrorMsg(errorText(e))
      setPhase('error')
    }
  }

  const restart = () => {
    clear()
    setBadPopup(false)
    setFile(null)
  }

  const waitingText = job ? statusText(job) : null

  return (
    <div className="screen register">
      <AppBar
        tall
        title="내 손글씨 등록하기"
        left={phase === 'input' && <BackButton label="내 문서함으로 돌아가기" onClick={() => navigate('/library')} />}
      />

      <main className="register__body">
        <div className="register__layout">
          <section className="register__card register__card--sheet" aria-label="손글씨 입력 양식">
            <TemplateView cells={badCells} />
          </section>

          <div className="register__side">
            <section className="register__card">
              <h2 className="register__card-title">내 손글씨 학습 시트 등록</h2>
              <p className="register__lead">필체 변환을 위해 입력 양식(PDF)를 다운로드 해 주세요.</p>
              <p className="register__sub">(최초 1회만 등록하면 모든 과제에 사용할 수 있어요!)</p>
              <a className="btn btn--yellow register__download" href={templatePdf} download="슥삭_손글씨_입력양식.pdf">
                <img src={iconDownload} width={24} height={24} alt="" />
                손글씨 입력 양식 다운로드
              </a>
            </section>

            {needsRewrite && (
              <p className="register__redo" role="status">
                <img src={iconAlertDark} width={34} height={34} alt="" />
                <span>다시 작성할 글자</span>
                <strong>
                  {chars.map((ch, i) => (
                    <span key={i}>{ch}</span>
                  ))}
                </strong>
              </p>
            )}

            <section className="register__card">
              <h2 className="register__card-title">작성 시 주의사항</h2>
              <dl className="register__tips">
                <dt>진한 검은색 펜 사용</dt>
                <dd>흐린 색 펜은 인식이 어려우니, 진한 펜으로 또박또박 적어주세요.</dd>
                <dt>테두리 칸 엄수 · 한글만 지원</dt>
                <dd>가이드 선을 벗어나지 않게 적어주시고, 영어는 아직 지원되지 않으니 주의해 주세요.</dd>
                <dt>페이지 전체 업로드</dt>
                <dd>네 모서리 마커가 잘리지 않도록 페이지를 전체를 업로드해 주세요.</dd>
              </dl>
            </section>

            <section className="register__card">
              <h2 className="register__card-title">학습 시트 업로드</h2>
              <div
                className={`register__drop ${dragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                {file ? (
                  <>
                    <p className="register__file">
                      <span>{file.name}</span>
                      <button type="button" onClick={() => setFile(null)} aria-label="고른 파일 빼기">
                        <img src={iconCancel} width={17} height={17} alt="" />
                      </button>
                    </p>
                    <button type="button" className="btn btn--yellow register__small-btn" onClick={submit}>
                      학습 시작하기
                    </button>
                  </>
                ) : (
                  <>
                    <p className="register__drop-text">작성한 학습 시트 파일을 이곳에 끌어다 놓거나 클릭해 업로드하세요</p>
                    <label className="btn btn--light register__small-btn">
                      파일 업로드
                      <input type="file" accept={ACCEPT} hidden onChange={onPick} />
                    </label>
                  </>
                )}
                {fileError && <p className="register__file-error" role="alert">{fileError}</p>}
              </div>
            </section>
          </div>
        </div>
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

      {phase === 'input' && badPopup && needsRewrite && (
        <div className="overlay overlay--dark" role="alertdialog" aria-modal="true" aria-labelledby="bad-title">
          <img className="overlay__icon" src={iconError} width={90} height={90} alt="" />
          <div id="bad-title">
            {rewriteUsed ? (
              <>
                <p className="overlay__head">다시 써도 인식이 어려운 글자가 있어요.</p>
                <p className="overlay__head-sub">다시 쓰기는 한 번만 할 수 있어요. 처음부터 다시 등록하거나 그냥 진행해 주세요.</p>
              </>
            ) : (
              <>
                <p className="overlay__head">아래 글자 인식에 오류가 있어요.</p>
                <p className="overlay__head-sub">다시 작성하면 필체 정확도가 올라가고, 그냥 진행하면 인식률이 떨어져요.</p>
              </>
            )}
          </div>
          <p className="overlay__chars">
            {chars.map((ch, i) => (
              <span key={i}>{ch}</span>
            ))}
          </p>
          <div className="overlay__links">
            <button className="overlay__link" onClick={proceed}>그냥 진행하기</button>
            {rewriteUsed ? (
              <button className="overlay__link" onClick={restart}>처음부터 다시 등록하기</button>
            ) : (
              <button className="overlay__link" onClick={() => setBadPopup(false)}>다시 작성하기</button>
            )}
          </div>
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
            {needsRewrite ? '다시 쓴 양식을 읽지 못했어요.' : '손글씨 등록 중 에러가 발생했어요.'}
            <br />
            {needsRewrite ? '양식을 확인하고 다시 올려주세요.' : '처음부터 다시 시도해주세요.'}
          </p>
          {(errorMsg ?? job?.errorMessage) && <p className="overlay__detail">{errorMsg ?? job?.errorMessage}</p>}
          <button className="overlay__link" onClick={closeError}>손글씨 등록으로 돌아가기</button>
        </div>
      )}

    </div>
  )
}
