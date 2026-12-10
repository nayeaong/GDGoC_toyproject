import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSession } from '../auth'
import { LogoEnglish } from '../components/Logo'
import './pages.css'

/** Figma: onboarding — 흰 화면 가운데 로고 */
export default function Splash() {
  const navigate = useNavigate()
  const session = useSession()
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setShown(true), 1200)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (shown && session !== 'loading') {
      navigate(session === 'signedIn' ? '/library' : '/login', { replace: true })
    }
  }, [shown, session, navigate])

  return (
    <main className="center-screen">
      <LogoEnglish width={222} />
    </main>
  )
}
