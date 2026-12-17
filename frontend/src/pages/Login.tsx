import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { signInWithGoogle, supabase, useSession } from '../auth'
import { LogoEnglish } from '../components/Logo'
import { useSoonToast } from '../components/SoonToast'
import './pages.css'

/** Figma 12/16 login — 로고 + Google/이메일 로그인 + 회원가입 링크 */
export default function Login() {
  const navigate = useNavigate()
  const session = useSession()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const soon = useSoonToast()

  useEffect(() => {
    if (session === 'signedIn') navigate('/library', { replace: true })
  }, [session, navigate])

  const google = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await signInWithGoogle()
      if (!supabase) navigate('/library', { replace: true }) // 목업은 바로 이동
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '로그인하지 못했어요')
      setBusy(false)
    }
  }

  // 백엔드는 구글 로그인만 지원 (이메일은 추후) → Figma 12/16 toast
  const emailNotReady = () => soon.show()

  return (
    <main className="center-screen">
      <div className="login">
        <LogoEnglish width={222} />
        <div className="login__buttons">
          <button className="btn btn--yellow btn--block" onClick={google} disabled={busy}>
            {busy ? '이동 중…' : 'Google로 로그인'}
          </button>
          <button className="btn btn--gray btn--block" onClick={emailNotReady}>
            이메일로 로그인
          </button>
          <button className="login__signup" onClick={google} disabled={busy}>
            아직 회원이 아니신가요? 회원가입
          </button>
          {message && <p className="login__message" role="alert">{message}</p>}
        </div>
      </div>
      {soon.toast}
    </main>
  )
}
