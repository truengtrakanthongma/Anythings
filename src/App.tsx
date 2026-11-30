import { useState } from 'react'
import { useAuth } from './api/auth'
import { LoginScreen } from './components/LoginScreen'
import { TeacherDashboard } from './components/TeacherDashboard'
import { VoiceOver } from './components/VoiceOver'

function App() {
  const auth = useAuth()
  const [view, setView] = useState<'dashboard' | 'voice'>('dashboard')

  if (!auth.session) return <LoginScreen auth={auth} />
  const { user, token } = auth.session
  const isTeacher = user.role === 'teacher'

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h1 className="text-xl font-bold text-indigo-700">
            🎙️ พากย์เสียง <span className="text-sm font-normal text-slate-400">Voice-over Studio</span>
          </h1>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-600">
              {isTeacher ? '👩‍🏫' : '🧑‍🎓'} {user.name}
              {user.cls && <span className="text-slate-400"> · {user.cls}</span>}
            </span>
            <button
              onClick={auth.logout}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-600 transition-colors hover:bg-slate-200"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
        {isTeacher && (
          <nav className="mx-auto flex max-w-6xl gap-1 px-4">
            {(
              [
                ['dashboard', '📊 แดชบอร์ดครู'],
                ['voice', '🎙️ พากย์เสียง'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setView(key)}
                className={`rounded-t-lg px-4 py-2 text-sm font-medium transition-colors ${
                  view === key ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {isTeacher && view === 'dashboard' ? <TeacherDashboard token={token} /> : <VoiceOver token={token} />}
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-6 text-center text-xs text-slate-400">
        บทพากย์และการตั้งค่าเสียงถูกบันทึกไว้ในเบราว์เซอร์ของเครื่องนี้ · การใช้เสียง AI ถูกบันทึกในระบบของโรงเรียน
      </footer>
    </div>
  )
}

export default App
