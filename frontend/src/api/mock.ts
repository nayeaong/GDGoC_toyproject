// 백엔드 연동 전까지 쓰는 목업. localStorage 에 저장해서 새로고침해도 유지된다.
import { ApiError, type Api, type DocumentDetail, type FontJob } from './types'

const KEY = 'spuksak-mock'

interface MockDb {
  nextId: number
  documents: DocumentDetail[]
  /** jobId -> 시작 시각(ms) */
  jobs: Record<number, number>
  fontReady: boolean
}

const JOB_DURATION_MS = 20000 // 실제는 10~30분

function load(): MockDb {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as MockDb
  } catch {
    // 저장소를 못 쓰면 빈 상태로 시작
  }
  return { nextId: 1, documents: [], jobs: {}, fontReady: false }
}

let db = load()

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db))
  } catch {
    // 무시
  }
}

const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toISOString()

function findDoc(id: number) {
  const doc = db.documents.find((d) => d.documentId === id)
  if (!doc) throw new ApiError(404, 'NOT_FOUND', '없는 문서예요')
  return doc
}

export const mockApi: Api = {
  async getMe() {
    await delay()
    return { userId: 'mock-user', email: 'student@example.com', name: '테스트', profileImage: null }
  },

  async uploadSample(file) {
    await delay(500)
    if (file.size > 10 * 1024 * 1024) throw new ApiError(413, 'FILE_TOO_LARGE', '10MB 초과')
    return { sampleId: db.nextId++ }
  },

  async createFontJob() {
    await delay()
    const jobId = db.nextId++
    db.jobs[jobId] = Date.now()
    save()
    return { jobId, status: 'QUEUED' }
  },

  async getFontJob(jobId) {
    await delay(100)
    const started = db.jobs[jobId]
    if (!started) throw new ApiError(404, 'NOT_FOUND', '없는 작업이에요')
    const progress = Math.min(100, Math.round(((Date.now() - started) / JOB_DURATION_MS) * 100))
    const done = progress >= 100
    if (done && !db.fontReady) {
      db.fontReady = true
      save()
    }
    const job: FontJob = {
      jobId,
      progress,
      status: done ? 'DONE' : progress < 15 ? 'PREPROCESSING' : progress < 85 ? 'GENERATING' : 'BUILDING_FONT',
      badCells: null,
      errorMessage: null,
      waiting: false,
    }
    return job
  },

  async rewriteCells() {
    await delay()
    const jobId = db.nextId++
    db.jobs[jobId] = Date.now()
    save()
    return { jobId, status: 'QUEUED' }
  },

  async getFont() {
    await delay()
    // 목업에는 실제 ttf 가 없으므로 URL 은 null → 화면은 기본 글꼴로 표시
    if (!db.fontReady) return null
    return {
      jobId: 1,
      versions: (['v1', 'v2', 'v3'] as const).map((version) => ({ version, status: 'PENDING' as const, url: null })),
    }
  },

  async listDocuments() {
    await delay()
    return [...db.documents]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ documentId, title, updatedAt }) => ({ documentId, title, updatedAt }))
  },

  async getDocument(id) {
    await delay()
    return structuredClone(findDoc(id))
  },

  async createDocument(body) {
    await delay()
    const documentId = db.nextId++
    db.documents.push({ ...structuredClone(body), documentId, updatedAt: now() })
    save()
    return { documentId }
  },

  async updateDocument(id, body) {
    await delay(100)
    Object.assign(findDoc(id), structuredClone(body), { updatedAt: now() })
    save()
    return { documentId: id }
  },

  async deleteDocument(id) {
    await delay()
    findDoc(id)
    db.documents = db.documents.filter((d) => d.documentId !== id)
    save()
  },

  async createPdf() {
    await delay(800)
    throw new ApiError(500, 'INTERNAL_ERROR', 'PDF 생성은 백엔드 연결 후 사용할 수 있어요')
  },
}
