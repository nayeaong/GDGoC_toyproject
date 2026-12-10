import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Background } from '../api'
import './components.css'

interface Props {
  background: Background
  children?: ReactNode
  className?: string
  /** 화면에 그려진 1pt 크기(px)를 알려줌. A4 = 595pt 폭 */
  onUnitChange?: (unit: number) => void
}

/** A4 용지 (595 x 842pt). 크기에 맞춰 --unit 을 계산해 배경 칸/글자 크기를 비율대로 맞춘다 */
export function Paper({ background, children, className = '', onUnitChange }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [unit, setUnit] = useState(1)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width / 595
      setUnit(next)
      onUnitChange?.(next)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [onUnitChange])

  return (
    <div
      ref={ref}
      className={`paper paper--${background} ${className}`}
      style={{ '--unit': `${unit}px` } as CSSProperties}
    >
      {children}
    </div>
  )
}
