import { useCallback, useEffect, useState } from 'react'
import './components.css'

const MESSAGE = '아직 사용할 수 없는 기능이에요. 업데이트를 기다려주세요!'

/** Figma 12/16 toast. show() 를 부르면 2.5초 동안 보였다 사라짐 */
export function useSoonToast() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!visible) return
    const t = setTimeout(() => setVisible(false), 2500)
    return () => clearTimeout(t)
  }, [visible])
  const show = useCallback(() => setVisible(true), [])
  const toast = visible ? (
    <div className="soon-toast" role="status" aria-live="polite">
      {MESSAGE}
    </div>
  ) : null
  return { show, toast }
}
