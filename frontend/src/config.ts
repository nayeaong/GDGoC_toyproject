// .env.local 값 (없으면 목업으로 동작)
const env = import.meta.env

export const SUPABASE_URL: string | undefined = env.VITE_SUPABASE_URL || undefined
export const SUPABASE_KEY: string | undefined = env.VITE_SUPABASE_PUBLISHABLE_KEY || undefined
export const API_BASE: string = env.VITE_API_BASE || '/api/v1'

/** Supabase 설정이 없거나 VITE_USE_MOCK=true 면 전부 목업 */
export const USE_MOCK = env.VITE_USE_MOCK === 'true' || !SUPABASE_URL || !SUPABASE_KEY
