import type { ReactNode } from 'react'
import './components.css'

interface Props {
  title: ReactNode
  left?: ReactNode
  right?: ReactNode
  /** Figma 12/16 web 사양: 160px (위 64px 비움, 좌우 80px), 제목 30px */
  tall?: boolean
}

/** 화면 상단 흰 바: 가운데 제목 + 양옆 버튼 */
export function AppBar({ title, left, right, tall }: Props) {
  return (
    <header className={`app-bar ${tall ? 'app-bar--tall' : ''}`}>
      {left && <div className="app-bar__left">{left}</div>}
      <h1 className="app-bar__title">{title}</h1>
      {right && <div className="app-bar__right">{right}</div>}
    </header>
  )
}

/** Figma 12/16 "돌아가기" 버튼: 흰 바탕 + 노란 테두리·글자, 40px */
export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="back-btn" onClick={onClick}>
      {label}
    </button>
  )
}

/** 상단 바 아래 흰 도구 바. short = 61px (손글씨 등록), 기본 90px (에디터) */
export function Toolbar({ children, label, short }: { children: ReactNode; label: string; short?: boolean }) {
  return (
    <div className={`toolbar ${short ? 'toolbar--short' : ''}`} role="toolbar" aria-label={label}>
      {children}
    </div>
  )
}

export function ToolDivider() {
  return <span className="toolbar__divider" aria-hidden="true" />
}
