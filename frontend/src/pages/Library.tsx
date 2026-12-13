import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, DEFAULT_SETTINGS, type DocumentSummary } from '../api'
import { signOut } from '../auth'
import { FontJobBanner, isRunning, useFontJob } from '../fontJob'
import { TrashIcon } from '../components/icons'
import { Paper } from '../components/Paper'
import iconPlus from '../assets/icon-plus.svg'
import iconSearch from '../assets/icon-search.svg'
import iconSetting from '../assets/icon-setting.svg'
import './pages.css'

type Menu = 'new' | 'settings' | null

/** Figma wireframe_2: library / library_empty */
export default function Library() {
  const navigate = useNavigate()
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null)
  const [hasFont, setHasFont] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [slow, setSlow] = useState(false)
  const [menu, setMenu] = useState<Menu>(null)
  const [query, setQuery] = useState<string | null>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const { job } = useFontJob()
  const jobDone = job?.status === 'DONE'

  const load = useCallback(async () => {
    setError(null)
    try {
      // getFont() = 다 만들어진(READY) 폰트가 있는 가장 최근 작업, 없으면 null
      const [list, font] = await Promise.all([api.listDocuments(), api.getFont()])
      setDocs(list)
      setHasFont(font !== null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '문서를 불러오지 못했어요')
      setDocs([])
    }
  }, [])

  // 폰트 생성이 끝나면 목록 다시 확인
  useEffect(() => {
    load()
  }, [load, jobDone])

  // 무료 서버는 잠들어 있으면 첫 요청에 30초~1분 걸림
  useEffect(() => {
    if (docs !== null) return
    const t = setTimeout(() => setSlow(true), 3000)
    return () => clearTimeout(t)
  }, [docs])

  // 메뉴 바깥을 누르면 닫기
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!actionsRef.current?.contains(e.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])

  // 플로우차트: 내 손글씨 없으면 → 손글씨 등록 / 있으면 → 새 문서 작성
  const createDocument = async () => {
    setMenu(null)
    if (!hasFont) {
      navigate('/register')
      return
    }
    setCreating(true)
    try {
      const font = await api.getFont()
      const { documentId } = await api.createDocument({
        title: '제목 없는 문서',
        content: '',
        settings: { ...DEFAULT_SETTINGS, fontId: font?.jobId ?? null },
      })
      navigate(`/editor/${documentId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '문서를 만들지 못했어요')
      setCreating(false)
    }
  }

  // OCR(사진 → 글자) API 는 아직 없음
  const importPhoto = () => {
    setMenu(null)
    setNotice('사진에서 불러오기(OCR)는 준비 중이에요.')
  }

  const remove = async (doc: DocumentSummary) => {
    if (!confirm(`'${doc.title}' 문서를 삭제할까요?`)) return
    try {
      await api.deleteDocument(doc.documentId)
      setDocs((prev) => prev?.filter((d) => d.documentId !== doc.documentId) ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '삭제하지 못했어요')
    }
  }

  // 내 손글씨 상태: 등록됨(초록) / 만드는 중·다시 쓰기 필요(노랑) / 없음(회색)
  const fontState = hasFont ? 'ready' : isRunning(job) || job?.status === 'NEEDS_REWRITE' ? 'running' : 'none'
  const fontStateLabel = {
    ready: '등록됨',
    running: job?.status === 'NEEDS_REWRITE' ? '다시 쓸 글자 있음' : '만드는 중',
    none: '없음',
  }[fontState]

  const q = query?.trim().toLowerCase() ?? ''
  const shown = docs?.filter((d) => d.title.toLowerCase().includes(q)) ?? null
  const empty = docs?.length === 0 && !error

  const title = <h1 className="library__title">내 문서함</h1>

  return (
    <div className={`library ${empty ? 'library--empty' : ''}`}>
      {!empty && (
        <nav className="library__side" aria-label="문서함">
          {title}
          <ul className="library__nav">
            <li>
              <button className="library__nav-item" aria-current="page">
                <span className="library__nav-icon" aria-hidden="true" />
                전체 문서
              </button>
            </li>
          </ul>
        </nav>
      )}

      <main className="library__main">
        <header className="library__header">
          {empty && title}
          <div className="library__actions" ref={actionsRef}>
            {query !== null && (
              <input
                className="library__search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="문서 제목 검색"
                aria-label="문서 제목 검색"
                autoFocus
              />
            )}
            <button
              className="font-chip"
              onClick={() => navigate('/register')}
              title={`내 손글씨: ${fontStateLabel}`}
            >
              <span className={`font-chip__dot font-chip__dot--${fontState}`} aria-hidden="true" />
              내 손글씨 관리
              <span className="sr-only">({fontStateLabel})</span>
            </button>

            <div className="library__menu-anchor">
              <button
                className="square-btn"
                onClick={() => setMenu(menu === 'new' ? null : 'new')}
                aria-label="새 문서"
                aria-expanded={menu === 'new'}
                disabled={creating || docs === null}
              >
                <img src={iconPlus} width={24} height={24} alt="" />
              </button>
              {menu === 'new' && (
                <div className="drop-menu" role="menu">
                  <button role="menuitem" onClick={createDocument}>새 문서 만들기</button>
                  <button role="menuitem" onClick={importPhoto}>사진에서 불러오기</button>
                </div>
              )}
            </div>

            <button
              className="square-btn"
              onClick={() => setQuery(query === null ? '' : null)}
              aria-label="검색"
              aria-pressed={query !== null}
            >
              <img src={iconSearch} width={24} height={24} alt="" />
            </button>

            <div className="library__menu-anchor">
              <button
                className="square-btn square-btn--yellow"
                onClick={() => setMenu(menu === 'settings' ? null : 'settings')}
                aria-label="설정"
                aria-expanded={menu === 'settings'}
              >
                <img src={iconSetting} width={26} height={26} alt="" />
              </button>
              {menu === 'settings' && (
                <div className="drop-menu drop-menu--end" role="menu">
                  <button role="menuitem" onClick={() => { setMenu(null); load() }}>새로고침</button>
                  <button
                    role="menuitem"
                    onClick={async () => {
                      await signOut()
                      navigate('/login', { replace: true })
                    }}
                  >
                    로그아웃
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <FontJobBanner />
        {error && <p className="library__error" role="alert">{error}</p>}
        {notice && (
          <p className="library__hint" role="status">
            {notice} <button className="library__dismiss" onClick={() => setNotice(null)}>닫기</button>
          </p>
        )}
        {creating && <p className="library__hint" role="status">새 문서를 만드는 중…</p>}
        {docs === null && slow && (
          <p className="library__hint" role="status">서버를 깨우는 중이에요. 첫 접속은 최대 1분 걸릴 수 있어요.</p>
        )}

        {empty ? (
          <p className="library__empty">아직 등록된 문서가 없어요. 첫 문서를 슥삭 만들어보세요!</p>
        ) : (
          <div className="library__grid">
            {shown?.map((doc) => (
              <div className="doc-card" key={doc.documentId}>
                <button className="doc-card__open" onClick={() => navigate(`/editor/${doc.documentId}`)}>
                  <span className="doc-card__thumb" aria-hidden="true">
                    <Paper background="lined" />
                  </span>
                  <span className="doc-card__title">{doc.title}</span>
                </button>
                <button className="doc-card__delete" onClick={() => remove(doc)} aria-label={`${doc.title} 삭제`}>
                  <TrashIcon />
                </button>
              </div>
            ))}
            {q && shown?.length === 0 && <p className="library__hint">‘{query}’ 제목의 문서가 없어요.</p>}
          </div>
        )}
      </main>
    </div>
  )
}
