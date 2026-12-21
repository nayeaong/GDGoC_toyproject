import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { readPhoto } from '../ocr'
import './components.css'

const TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_BYTES = 20 * 1024 * 1024

type State =
  | { step: 'reading'; percent: number }
  | { step: 'review'; text: string }
  | { step: 'error'; message: string }
  | null

/** 사진에서 불러오기: open() → 사진 고르기 → 읽는 중 → 글자 확인·수정 → onText */
export function usePhotoImport(onText: (text: string) => void, confirmLabel: string) {
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [state, setState] = useState<State>(null)

  useEffect(() => () => abortRef.current?.abort(), []) // 화면을 떠나면 멈춤

  const open = () => inputRef.current?.click()
  const close = () => {
    abortRef.current?.abort()
    setState(null)
  }

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!TYPES.includes(file.type)) return setState({ step: 'error', message: 'png, jpg, webp 사진만 읽을 수 있어요.' })
    if (file.size > MAX_BYTES) return setState({ step: 'error', message: '20MB 이하 사진만 읽을 수 있어요.' })

    const abort = new AbortController()
    abortRef.current = abort
    setState({ step: 'reading', percent: 0 })
    try {
      const text = await readPhoto(
        file,
        (percent) => !abort.signal.aborted && setState({ step: 'reading', percent }),
        abort.signal,
      )
      if (abort.signal.aborted) return
      setState(text ? { step: 'review', text } : { step: 'error', message: '사진에서 글자를 찾지 못했어요. 더 밝고 선명한 사진을 써 주세요.' })
    } catch {
      if (!abort.signal.aborted) {
        setState({ step: 'error', message: '사진을 읽지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' })
      }
    }
  }

  const element = (
    <>
      <input ref={inputRef} type="file" accept={TYPES.join(',')} hidden onChange={onPick} aria-label="불러올 사진" />
      {state?.step === 'reading' && (
        <div className="overlay" role="status">
          <div className="spinner" aria-hidden="true" />
          <p className="overlay__title">사진에서 글자를 읽는 중...</p>
          <p className="overlay__sub">{state.percent > 0 ? `${state.percent}%` : '준비 중 (처음에는 조금 더 걸려요)'}</p>
          <button className="overlay__link" onClick={close}>취소</button>
        </div>
      )}
      {state?.step === 'error' && (
        <div className="overlay overlay--dark" role="alertdialog" aria-label="사진 불러오기 오류">
          <p className="overlay__title">{state.message}</p>
          <div className="overlay__links">
            <button className="overlay__link" onClick={close}>닫기</button>
            <button className="overlay__link" onClick={open}>다른 사진 고르기</button>
          </div>
        </div>
      )}
      {state?.step === 'review' && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="읽은 글자 확인">
          <div className="photo-review">
            <h2>읽은 글자를 확인해 주세요</h2>
            <p>틀린 글자는 여기서 고칠 수 있어요. 손글씨나 수식은 잘못 읽힐 수 있어요.</p>
            <textarea
              value={state.text}
              onChange={(e) => setState({ step: 'review', text: e.target.value })}
              aria-label="읽은 글자"
              spellCheck={false}
              autoFocus
            />
            <div className="photo-review__actions">
              <button className="btn btn--outline" onClick={close}>취소</button>
              <button
                className="btn btn--yellow"
                disabled={!state.text.trim()}
                onClick={() => {
                  setState(null)
                  onText(state.text)
                }}
              >
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )

  return { open, element }
}
