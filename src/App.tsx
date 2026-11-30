import { LockScreen } from './components/LockScreen'
import { VoiceOver } from './components/VoiceOver'
import { useSharedKey } from './tts/sharedKey'

function App() {
  const shared = useSharedKey()

  // กำลังตรวจว่าเว็บนี้ตั้งรหัสผ่านไว้หรือไม่
  if (shared.file === undefined) return <div className="min-h-screen bg-slate-50" />
  // ครูฝาก key + ตั้งรหัสไว้ → ต้องใส่รหัสก่อนเข้าใช้
  if (shared.file && !shared.unlocked) return <LockScreen shared={shared} />

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-4">
          <h1 className="text-xl font-bold text-indigo-700">
            🎙️ พากย์เสียง <span className="text-sm font-normal text-slate-400">Voice-over Studio</span>
          </h1>
          {shared.file && (
            <button
              onClick={shared.lock}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-600 transition-colors hover:bg-slate-200"
            >
              🔒 ล็อก
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <VoiceOver shared={shared} />
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-6 text-center text-xs text-slate-400">
        การตั้งค่าและบทพากย์ถูกบันทึกไว้ในเบราว์เซอร์ของเครื่องนี้ (localStorage)
      </footer>
    </div>
  )
}

export default App
