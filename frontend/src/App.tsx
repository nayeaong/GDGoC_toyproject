import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useSession } from './auth'
import { FontJobProvider } from './fontJob'
import Editor from './pages/Editor'
import Library from './pages/Library'
import Login from './pages/Login'
import Register from './pages/Register'
import Splash from './pages/Splash'

function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSession()
  if (session === 'loading') return <main className="center-screen center-screen--gray" aria-busy="true" />
  return session === 'signedIn' ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <FontJobProvider>
        <Routes>
          <Route path="/" element={<Splash />} />
          <Route path="/login" element={<Login />} />
          <Route path="/library" element={<RequireAuth><Library /></RequireAuth>} />
          <Route path="/register" element={<RequireAuth><Register /></RequireAuth>} />
          <Route path="/editor/:id" element={<RequireAuth><Editor /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </FontJobProvider>
    </BrowserRouter>
  )
}
