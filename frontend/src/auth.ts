// 로그인 상태. 실제: Supabase 구글 로그인 / 목업: localStorage 토큰
import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { SUPABASE_KEY, SUPABASE_URL, USE_MOCK } from './config'

export const supabase = USE_MOCK ? null : createClient(SUPABASE_URL!, SUPABASE_KEY!)

const MOCK_TOKEN_KEY = 'spuksak-token'

function mockToken(): string | null {
  try {
    return localStorage.getItem(MOCK_TOKEN_KEY)
  } catch {
    return null
  }
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return mockToken()
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export async function signInWithGoogle() {
  if (!supabase) {
    try {
      localStorage.setItem(MOCK_TOKEN_KEY, 'mock-token')
    } catch {
      // 무시
    }
    return
  }
  // 구글 로그인 후 /library 로 돌아옴 (Supabase Redirect URLs 에 이 주소가 등록돼 있어야 함)
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/library` },
  })
  if (error) throw error
}

export async function signOut() {
  if (!supabase) {
    try {
      localStorage.removeItem(MOCK_TOKEN_KEY)
    } catch {
      // 무시
    }
    return
  }
  await supabase.auth.signOut()
}

export type SessionState = 'loading' | 'signedIn' | 'signedOut'

export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>(() =>
    supabase ? 'loading' : mockToken() ? 'signedIn' : 'signedOut',
  )

  useEffect(() => {
    if (!supabase) return
    let alive = true
    supabase.auth.getSession().then(({ data }) => alive && setState(data.session ? 'signedIn' : 'signedOut'))
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setState(session ? 'signedIn' : 'signedOut'),
    )
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [])

  return state
}
