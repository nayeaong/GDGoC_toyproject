import { USE_MOCK } from '../config'
import { httpApi } from './client'
import { mockApi } from './mock'
import type { Api } from './types'

export * from './types'

/**
 * 배포 서버에 아직 없는 API → 목업으로 대신 (백엔드가 열어주면 여기서 지우기)
 * 2026-12-10 기준 서버에 있는 것: samples, documents
 */
const NOT_READY_YET = ['getMe', 'createFontJob', 'getFontJob', 'listFonts', 'createPdf'] as const

function withFallback(): Api {
  const api: Api = { ...httpApi }
  for (const key of NOT_READY_YET) {
    Object.assign(api, { [key]: mockApi[key] })
  }
  return api
}

export const api: Api = USE_MOCK ? mockApi : withFallback()

/** 화면 표시용: UTC → 한국 시간 */
export function formatKST(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}
