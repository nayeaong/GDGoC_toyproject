import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, DEFAULT_SETTINGS, type DocumentSummary } from '../api'
import { signOut } from '../auth'
import { FontJobBanner, useFontJob } from '../fontJob'
import { HandIcon, LogoutIcon, RefreshIcon, TrashIcon } from '../components/icons'
import { Paper } from '../components/Paper'
import './pages.css'

/** Figma: library / library_empty */
export default function Library() {
  const navigate = useNavigate()
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null)
  const [hasFont, setHasFont] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [slow, setSlow] = useState(false)
  const { job } = useFontJob()
  const jobDone = job?.status === 'DONE'

  const load = useCallback(async () => {
    setError(null)
    try {
      const [list, fonts] = await Promise.all([api.listDocuments(), api.listFonts()])
      setDocs(list)
      setHasFont(fonts.length > 0)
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

  // 플로우차트: 내 손글씨 없으면 → 손글씨 등록 / 있으면 → 새 문서 작성
  const createDocument = async () => {
    if (!hasFont) {
      navigate('/register')
      return
    }
    setCreating(true)
    try {
      const fonts = await api.listFonts()
      const { documentId } = await api.createDocument({
        title: '제목 없는 문서',
        content: '',
        settings: { ...DEFAULT_SETTINGS, fontId: fonts[0]?.fontId ?? null },
      })
      navigate(`/editor/${documentId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '문서를 만들지 못했어요')
      setCreating(false)
    }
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

  return (
    <main className="library">
      <header className="library__header">
        <h1 className="library__title">내 라이브러리</h1>
        <div className="library__actions">
          <button className="icon-btn" onClick={() => navigate('/register')} aria-label="손글씨 등록하기" title="손글씨 등록하기">
            <HandIcon />
          </button>
          <button className="icon-btn" onClick={load} aria-label="새로고침" title="새로고침">
            <RefreshIcon />
          </button>
          <button
            className="icon-btn"
            onClick={async () => {
              await signOut()
              navigate('/login', { replace: true })
            }}
            aria-label="로그아웃"
            title="로그아웃"
          >
            <LogoutIcon />
          </button>
        </div>
      </header>

      <FontJobBanner />
      {error && <p className="library__error" role="alert">{error}</p>}
      {docs === null && slow && (
        <p className="library__hint" role="status">서버를 깨우는 중이에요. 첫 접속은 최대 1분 걸릴 수 있어요.</p>
      )}

      <div className="library__grid">
        <div className="doc-card">
          <button className="doc-card__new" onClick={createDocument} disabled={creating || docs === null}>
            {creating ? '만드는 중…' : '새 문서'}
          </button>
        </div>

        {docs?.map((doc) => (
          <div className="doc-card" key={doc.documentId}>
            <button className="doc-card__open" onClick={() => navigate(`/editor/${doc.documentId}`)} aria-label={`${doc.title} 열기`}>
              <Paper background="lined" />
            </button>
            <button className="doc-card__delete" onClick={() => remove(doc)} aria-label={`${doc.title} 삭제`}>
              <TrashIcon />
            </button>
            <p className="doc-card__title">{doc.title}</p>
          </div>
        ))}

        {docs?.length === 0 && !error && (
          <p className="library__empty">아직 등록된 문서가 없어요. 첫 문서를 슥삭 만들어보세요!</p>
        )}
      </div>
    </main>
  )
}
