import type { ReactNode } from 'react'
import './components.css'

interface Props {
  title: ReactNode
  left?: ReactNode
  right?: ReactNode
}

/** 화면 상단 흰 바: 가운데 제목 + 양옆 버튼 */
export function AppBar({ title, left, right }: Props) {
  return (
    <header className="app-bar">
      {left && <div className="app-bar__left">{left}</div>}
      <h1 className="app-bar__title">{title}</h1>
      {right && <div className="app-bar__right">{right}</div>}
    </header>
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
