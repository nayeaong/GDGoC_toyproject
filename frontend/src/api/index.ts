import { USE_MOCK } from '../config'
import { httpApi } from './client'
import { mockApi } from './mock'
import type { Api } from './types'

export * from './types'

// 2026-12-13: 폰트·PDF·내 정보 API 도 서버에 열림 → 전부 실제 서버 사용
export const api: Api = USE_MOCK ? mockApi : httpApi

/** 화면 표시용: UTC → 한국 시간 */
export function formatKST(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}
