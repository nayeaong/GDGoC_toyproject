import { USE_MOCK } from '../config'
import { httpApi } from './client'
import { mockApi } from './mock'
import type { Api, DocumentSettings } from './types'

export * from './types'

// 2026-12-13: 폰트·PDF·내 정보 API 도 서버에 열림 → 전부 실제 서버 사용
const base: Api = USE_MOCK ? mockApi : httpApi

/** 폰트는 v1 하나뿐 (12/18 확정) → 예전에 v2·v3 로 저장된 문서도 v1 로 읽고 보냄 */
const v1 = <T extends { settings?: DocumentSettings }>(body: T): T =>
  body.settings ? { ...body, settings: { ...body.settings, version: 'v1' } } : body

export const api: Api = {
  ...base,
  getDocument: async (id) => v1(await base.getDocument(id)),
  createDocument: (body) => base.createDocument(v1(body)),
  updateDocument: (id, body) => base.updateDocument(id, v1(body)),
  createPdf: (body) => base.createPdf(v1(body)),
}

/** 화면 표시용: UTC → 한국 시간 */
export function formatKST(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}
