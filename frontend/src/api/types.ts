// docs/API.md 기준 타입

export type Background = 'blank' | 'lined' | 'grid'
export type FontVersion = 'v1' | 'v2' | 'v3'
export type SampleSource = 'upload' | 'camera' | 'pen'

export type FontJobStatus =
  | 'QUEUED'
  | 'PREPROCESSING'
  | 'GENERATING'
  | 'BUILDING_FONT'
  | 'DONE'
  | 'FAILED'

export type VersionState = 'PENDING' | 'READY' | 'FAILED'

export interface User {
  id: string
  email: string
  name: string
}

export interface FontJob {
  jobId: number
  status: FontJobStatus
  progress: number
  versions: Record<FontVersion, VersionState>
}

export interface Font {
  fontId: number
  /** 폰트 파일 URL(1시간 유효). null 이면 아직 생성 중 */
  versions: Record<FontVersion, string | null>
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

export interface PdfBody {
  content: string
  settings: DocumentSettings
  header?: { studentId?: string; name?: string }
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
  listFonts(): Promise<Font[]>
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
  fontSize: 16,
  lineHeight: 1.8,
  letterSpacing: 0,
}
