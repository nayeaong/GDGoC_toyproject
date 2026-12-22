import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, DEFAULT_SETTINGS, type DocumentSummary, type Folder } from '../api'
import { signOut } from '../auth'
import { FontJobBanner, isRunning, useFontJob } from '../fontJob'
import { StarIcon, TrashIcon } from '../components/icons'
import { Paper } from '../components/Paper'
import { usePhotoImport } from '../components/PhotoImport'
import iconPlus from '../assets/icon-plus.svg'
import iconSearch from '../assets/icon-search.svg'
import iconSetting from '../assets/icon-setting.svg'
import iconFile from '../assets/icon-file.svg'
import iconFolder from '../assets/icon-folder.svg'
import './pages.css'

type Menu = 'new' | 'settings' | null
/** 폴더 ⋯ 메뉴 · 문서 카드 폴더 옮기기 메뉴 (한 번에 하나만) */
type Popup = { kind: 'folder' | 'move'; id: number } | null
/** 폴더 이름 입력 중: 새 폴더 or 이름 바꾸기 */
type Naming = { mode: 'new' } | { mode: 'rename'; id: number } | null

/** Figma 12/16: library / library_empty. 폴더 = 왼쪽 목록 (만들기·이름 바꾸기·삭제·옮기기는 디자인 없어 같은 스타일로) */
export default function Library() {
  const navigate = useNavigate()
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null)
  const [folders, setFolders] = useState<Folder[]>([])
  const [current, setCurrent] = useState<number | 'favorite' | null>(null) // null = 전체 문서, 숫자 = 폴더
  const [popup, setPopup] = useState<Popup>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const [naming, setNaming] = useState<Naming>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [hasFont, setHasFont] = useState(false)
  const [error, setError] = useState<string | null>(null)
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
      const [list, font, folderList] = await Promise.all([
        api.listDocuments(),
        api.getFont(),
        api.listFolders().catch(() => [] as Folder[]), // 폴더가 안 불러와져도 문서는 보이게
      ])
      setDocs(list)
      setHasFont(font !== null)
      setFolders(folderList)
      setCurrent((c) => (typeof c === 'number' && !folderList.some((f) => f.folderId === c) ? null : c))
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

  useEffect(() => {
    if (!popup) return
    const close = (e: PointerEvent) => {
      if (!popupRef.current?.contains(e.target as Node)) setPopup(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [popup])

  // 플로우차트: 내 손글씨 없으면 → 손글씨 등록 / 있으면 → 새 문서 작성
  const createDocument = async (content = '') => {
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
        content,
        settings: { ...DEFAULT_SETTINGS, fontId: font?.jobId ?? null },
        folderId: current === 'favorite' ? null : current, // 폴더를 보고 있으면 그 폴더 안에
      })
      navigate(`/editor/${documentId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '문서를 만들지 못했어요')
      setCreating(false)
    }
  }

  // 사진 속 글자로 새 문서 만들기 (내 손글씨가 없으면 새 문서와 똑같이 등록 먼저)
  const photo = usePhotoImport(createDocument, '새 문서 만들기')
  const importPhoto = () => {
    setMenu(null)
    if (hasFont) photo.open()
    else navigate('/register')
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

  // ---------- 폴더 ----------
  const fail = (e: unknown, fallback: string) => setError(e instanceof Error ? e.message : fallback)

  const startNaming = (n: Naming, draft = '') => {
    setPopup(null)
    setNaming(n)
    setNameDraft(draft)
  }

  const saveName = async () => {
    if (!naming) return
    const name = nameDraft.trim().slice(0, 30)
    const n = naming
    setNaming(null)
    if (!name) return
    try {
      if (n.mode === 'new') {
        const { folderId } = await api.createFolder(name)
        setFolders((prev) => [...prev, { folderId, name }])
        setCurrent(folderId)
      } else {
        await api.renameFolder(n.id, name)
        setFolders((prev) => prev.map((f) => (f.folderId === n.id ? { ...f, name } : f)))
      }
    } catch (e) {
      fail(e, '폴더를 저장하지 못했어요')
    }
  }

  const onNameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return // 한글 입력 중 Enter 무시
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'Escape') setNaming(null)
  }

  const removeFolder = async (folder: Folder) => {
    setPopup(null)
    if (!confirm(`'${folder.name}' 폴더를 삭제할까요? 안에 있던 문서는 전체 문서에 남아요.`)) return
    try {
      await api.deleteFolder(folder.folderId)
      setFolders((prev) => prev.filter((f) => f.folderId !== folder.folderId))
      setDocs((prev) => prev?.map((d) => (d.folderId === folder.folderId ? { ...d, folderId: null } : d)) ?? null)
      if (current === folder.folderId) setCurrent(null)
    } catch (e) {
      fail(e, '폴더를 삭제하지 못했어요')
    }
  }

  const move = async (doc: DocumentSummary, folderId: number | null) => {
    setPopup(null)
    try {
      await api.moveDocument(doc.documentId, folderId)
      setDocs((prev) => prev?.map((d) => (d.documentId === doc.documentId ? { ...d, folderId } : d)) ?? null)
    } catch (e) {
      fail(e, '문서를 옮기지 못했어요')
    }
  }

  // 즐겨찾기: 먼저 화면에 반영하고, 실패하면 되돌림
  const toggleFavorite = async (doc: DocumentSummary) => {
    const favorite = !doc.favorite
    const set = (value: boolean) =>
      setDocs((prev) => prev?.map((d) => (d.documentId === doc.documentId ? { ...d, favorite: value } : d)) ?? null)
    set(favorite)
    try {
      await api.setFavorite(doc.documentId, favorite)
    } catch (e) {
      set(!favorite)
      fail(e, '즐겨찾기를 바꾸지 못했어요')
    }
  }

  const nameInput = (
    <input
      className="library__name-input"
      value={nameDraft}
      onChange={(e) => setNameDraft(e.target.value)}
      onBlur={saveName}
      onKeyDown={onNameKey}
      maxLength={30}
      placeholder="폴더 이름"
      aria-label="폴더 이름"
      autoFocus
    />
  )

  // 내 손글씨 상태: 등록됨(초록) / 만드는 중·다시 쓰기 필요(노랑) / 없음(회색)
  const fontState = hasFont ? 'ready' : isRunning(job) || job?.status === 'NEEDS_REWRITE' ? 'running' : 'none'
  const fontStateLabel = {
    ready: '등록됨',
    running: job?.status === 'NEEDS_REWRITE' ? '다시 쓸 글자 있음' : '만드는 중',
    none: '없음',
  }[fontState]

  const q = query?.trim().toLowerCase() ?? ''
  const shown =
    docs?.filter(
      (d) =>
        (current === null || (current === 'favorite' ? d.favorite : d.folderId === current)) &&
        d.title.toLowerCase().includes(q),
    ) ?? null
  // 문서도 폴더도 없을 때만 Figma library_empty (왼쪽 패널 없음)
  const empty = docs?.length === 0 && folders.length === 0 && !error

  const title = <h1 className="library__title">내 문서함</h1>

  return (
    <div className={`library ${empty ? 'library--empty' : ''}`}>
      {!empty && (
        <nav className="library__side" aria-label="문서함">
          {title}
          <ul className="library__nav">
            <li>
              <button className="library__nav-item" aria-current={current === null ? 'page' : undefined} onClick={() => setCurrent(null)}>
                <span className="library__nav-icon" aria-hidden="true">
                  <img src={iconFile} alt="" />
                </span>
                전체 문서
              </button>
            </li>
            <li>
              <button
                className="library__nav-item"
                aria-current={current === 'favorite' ? 'page' : undefined}
                onClick={() => setCurrent('favorite')}
              >
                <span className="library__nav-icon" aria-hidden="true">
                  <StarIcon />
                </span>
                즐겨찾기
              </button>
            </li>
          </ul>

          <ul className="library__folders" aria-label="폴더">
            {folders.map((f) => (
              <li key={f.folderId} className="library__folder">
                <img className="library__folder-icon" src={iconFolder} width={24} height={24} alt="" />
                {naming?.mode === 'rename' && naming.id === f.folderId ? (
                  nameInput
                ) : (
                  <>
                    <button
                      className="library__nav-item library__folder-name"
                      aria-current={current === f.folderId ? 'page' : undefined}
                      onClick={() => setCurrent(f.folderId)}
                      title={f.name}
                    >
                      {f.name}
                    </button>
                    <div className="library__menu-anchor" ref={popup?.kind === 'folder' && popup.id === f.folderId ? popupRef : undefined}>
                      <button
                        className="library__more"
                        onClick={() => setPopup(popup?.kind === 'folder' && popup.id === f.folderId ? null : { kind: 'folder', id: f.folderId })}
                        aria-label={`${f.name} 폴더 메뉴`}
                        aria-expanded={popup?.kind === 'folder' && popup.id === f.folderId}
                      >
                        ⋯
                      </button>
                      {popup?.kind === 'folder' && popup.id === f.folderId && (
                        <div className="drop-menu drop-menu--small" role="menu">
                          <button role="menuitem" onClick={() => startNaming({ mode: 'rename', id: f.folderId }, f.name)}>이름 바꾸기</button>
                          <button role="menuitem" onClick={() => removeFolder(f)}>삭제</button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
            <li className="library__folder">
              {naming?.mode === 'new' ? (
                <>
                  <img className="library__folder-icon" src={iconFolder} width={24} height={24} alt="" />
                  {nameInput}
                </>
              ) : (
                <button className="library__add-folder" onClick={() => startNaming({ mode: 'new' })}>
                  + 새 폴더
                </button>
              )}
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
                  <button role="menuitem" onClick={() => createDocument()}>새 문서 만들기</button>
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
        {creating && <p className="library__hint" role="status">새 문서를 만드는 중…</p>}
        {docs === null && slow && (
          <p className="library__hint" role="status">서버를 깨우는 중이에요. 첫 접속은 최대 1분 걸릴 수 있어요.</p>
        )}

        {empty ? (
          <p className="library__empty">아직 등록된 문서가 없어요. 첫 문서를 슥삭 만들어보세요!</p>
        ) : (
          <div className="library__grid">
            {shown?.map((doc) => (
              <div className={`doc-card ${popup?.kind === 'move' && popup.id === doc.documentId ? 'doc-card--menu' : ''}`} key={doc.documentId}>
                <button className="doc-card__open" onClick={() => navigate(`/editor/${doc.documentId}`)}>
                  <span className="doc-card__thumb" aria-hidden="true">
                    <Paper background="lined" />
                  </span>
                  <span className="doc-card__title">{doc.title}</span>
                </button>
                <button
                  className="doc-card__tool doc-card__star"
                  onClick={() => toggleFavorite(doc)}
                  aria-label={`${doc.title} 즐겨찾기`}
                  aria-pressed={doc.favorite}
                  title="즐겨찾기"
                >
                  <StarIcon filled={doc.favorite} />
                </button>
                <div className="doc-card__tools">
                  <div className="library__menu-anchor" ref={popup?.kind === 'move' && popup.id === doc.documentId ? popupRef : undefined}>
                    <button
                      className="doc-card__tool"
                      onClick={() => setPopup(popup?.kind === 'move' && popup.id === doc.documentId ? null : { kind: 'move', id: doc.documentId })}
                      aria-label={`${doc.title} 폴더 옮기기`}
                      aria-expanded={popup?.kind === 'move' && popup.id === doc.documentId}
                      title="폴더 옮기기"
                    >
                      <img src={iconFolder} width={18} height={18} alt="" />
                    </button>
                    {popup?.kind === 'move' && popup.id === doc.documentId && (
                      <div className="drop-menu drop-menu--end drop-menu--small" role="menu">
                        {folders
                          .filter((f) => f.folderId !== doc.folderId)
                          .map((f) => (
                            <button key={f.folderId} role="menuitem" onClick={() => move(doc, f.folderId)}>
                              {f.name}
                            </button>
                          ))}
                        {doc.folderId !== null && (
                          <button role="menuitem" onClick={() => move(doc, null)}>폴더에서 빼기</button>
                        )}
                        {folders.length === 0 && (
                          <button role="menuitem" onClick={() => startNaming({ mode: 'new' })}>새 폴더 만들기</button>
                        )}
                      </div>
                    )}
                  </div>
                  <button className="doc-card__tool" onClick={() => remove(doc)} aria-label={`${doc.title} 삭제`} title="삭제">
                    <TrashIcon />
                  </button>
                </div>
              </div>
            ))}
            {shown?.length === 0 &&
              (q ? (
                <p className="library__hint">‘{query}’ 제목의 문서가 없어요.</p>
              ) : current === 'favorite' ? (
                <p className="library__hint">즐겨찾기한 문서가 없어요. 문서 카드의 별을 눌러 추가해 보세요.</p>
              ) : (
                <p className="library__hint">이 폴더에 문서가 없어요. + 버튼으로 새 문서를 만들어보세요.</p>
              ))}
          </div>
        )}
      </main>
      {photo.element}
    </div>
  )
}
