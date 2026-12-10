import type { ReactNode } from 'react'
import './components.css'

interface Props {
  title: ReactNode
  left?: ReactNode
  right?: ReactNode
}

/** 화면 상단 회색 바: 가운데 제목 + 오른쪽 버튼 */
export function AppBar({ title, left, right }: Props) {
  return (
    <header className="app-bar">
      {left && <div className="app-bar__left">{left}</div>}
      <h1 className="app-bar__title">{title}</h1>
      {right && <div className="app-bar__right">{right}</div>}
    </header>
  )
}

export function Toolbar({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="toolbar" role="toolbar" aria-label={label}>
      {children}
    </div>
  )
}

export function ToolDivider() {
  return <span className="toolbar__divider" aria-hidden="true" />
}
