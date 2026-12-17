// 백엔드 코드(origin/feature/backend, 2026-12-13) 기준 타입

export type Background = 'blank' | 'lined' | 'grid'
export type FontVersion = 'v1' | 'v2' | 'v3'
export type SampleSource = 'upload' | 'camera' | 'pen'

/** CROPPING(사진 펴고 칸 자르기) → QUEUED → AI 작업 → DONE / NEEDS_REWRITE / FAILED */
export type FontJobStatus =
  | 'CROPPING'
  | 'QUEUED'
  | 'PREPROCESSING'
  | 'GENERATING'
  | 'BUILDING_FONT'
  | 'NEEDS_REWRITE'
  | 'DONE'
  | 'FAILED'

export type VersionState = 'PENDING' | 'READY' | 'FAILED'

export interface User {
  userId: string
  email: string
  name: string | null
  profileImage: string | null
}

/** AI 가 다시 써 달라고 한 칸. codepoint = 'U+AC00' */
export interface BadCell {
  codepoint: string
  char?: string
  reason?: string
}

export interface FontJob {
  jobId: number
  status: FontJobStatus
  progress: number
  /** NEEDS_REWRITE 일 때 다시 쓸 칸 */
  badCells: BadCell[] | null
  errorMessage: string | null
  /** QUEUED 로 5분 넘게 대기 → "생성 대기 중" 안내 */
  waiting: boolean
}

export interface FontVersionInfo {
  version: FontVersion
  status: VersionState
  /** 폰트 파일 URL(1시간 유효). READY 일 때만 있음 */
  url: string | null
}

/** 폰트 한 벌 = 폰트 작업 하나. 문서 settings.fontId 에는 이 jobId 를 넣는다 */
export interface Font {
  jobId: number
  versions: FontVersionInfo[]
}

export interface DocumentSettings {
  fontId: number | null
  version: FontVersion
  background: Background
  fontSize: number
  lineHeight: number
  letterSpacing: number
}

export interface DocumentBody {
  title: string
  /** 수식은 $...$ (LaTeX) */
  content: string
  settings: DocumentSettings
}

export interface DocumentSummary {
  documentId: number
  title: string
  updatedAt: string
}

export interface DocumentDetail extends DocumentBody {
  documentId: number
  /** UTC. 화면에 보일 땐 한국 시간으로 변환 */
  updatedAt: string
}

/** documentId(저장된 문서) 또는 title·content·settings(지금 화면 그대로) */
export interface PdfBody {
  documentId?: number
  title?: string
  content?: string
  settings?: DocumentSettings
  /** department(학과)는 Figma 12/16 에 추가됨 — 백엔드 Header 에 아직 없어서 무시됨 */
  header?: { department?: string; studentId?: string; name?: string }
}

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'FONT_NOT_READY'
  | 'FILE_TOO_LARGE'
  | 'INTERNAL_ERROR'
  | 'AI_SERVER_ERROR'

export class ApiError extends Error {
  readonly status: number
  readonly code: ErrorCode | string

  constructor(status: number, code: ErrorCode | string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** 화면이 쓰는 API 모음 — 실제 클라이언트와 목업이 같은 모양을 따른다 */
export interface Api {
  getMe(): Promise<User>
  uploadSample(file: Blob, source: SampleSource): Promise<{ sampleId: number }>
  createFontJob(sampleId: number): Promise<{ jobId: number; status: FontJobStatus }>
  getFontJob(jobId: number): Promise<FontJob>
  /** 불량 칸만 다시 쓴 양식(올린 파일의 sampleId) → 불량 칸만 교체해 새 작업 */
  rewriteCells(jobId: number, sampleId: number): Promise<{ jobId: number; status: FontJobStatus }>
  /** jobId 없으면 가장 최근 폰트. 아직 없으면 null */
  getFont(jobId?: number | null): Promise<Font | null>
  listDocuments(): Promise<DocumentSummary[]>
  getDocument(id: number): Promise<DocumentDetail>
  createDocument(body: DocumentBody): Promise<{ documentId: number }>
  updateDocument(id: number, body: DocumentBody): Promise<{ documentId: number }>
  deleteDocument(id: number): Promise<void>
  createPdf(body: PdfBody): Promise<Blob>
}

export const DEFAULT_SETTINGS: DocumentSettings = {
  fontId: null,
  version: 'v1',
  background: 'grid',
  fontSize: 14, // 백엔드 기본값과 맞춤
  lineHeight: 1.8,
  letterSpacing: 0,
}

/** 폰트에서 READY 인 버전의 URL */
export const fontUrl = (font: Font | null, version: FontVersion) =>
  font?.versions.find((v) => v.version === version && v.status === 'READY')?.url ?? null

/** 'U+AC00' → '가' */
export const charOf = (cell: BadCell) =>
  cell.char ?? String.fromCodePoint(parseInt(cell.codepoint.replace(/^U\+/, ''), 16))
