import { useState } from 'react'
import { WrongPasswordError, type SharedKey } from '../tts/sharedKey'

/** หน้าล็อก: ต้องใส่รหัสผ่านก่อนเข้าใช้เว็บ (รหัสเดียวกันใช้ปลดล็อก key ของเสียง AI) */
export function LockScreen({ shared }: { shared: SharedKey }) {
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!password) return
    setBusy(true)
    setError('')
    try {
      await shared.unlock(password, remember)
    } catch (e) {
      setError(e instanceof WrongPasswordError ? 'รหัสผ่านไม่ถูกต้อง ลองใหม่อีกครั้ง' : 'ปลดล็อกไม่สำเร็จ กรุณาลองใหม่')
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="text-center">
          <div className="text-4xl">🎙️</div>
          <h1 className="mt-2 text-xl font-bold text-indigo-700">พากย์เสียง</h1>
          <p className="text-sm text-slate-500">ใส่รหัสผ่านเพื่อเข้าใช้งาน</p>
        </div>
        <input
          type="password"
          inputMode="numeric"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="รหัสผ่าน"
          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center text-lg tracking-widest focus:border-indigo-400 focus:outline-none"
          autoFocus
          autoComplete="off"
          aria-label="รหัสผ่าน"
        />
        {error && <p className="rounded-lg bg-red-50 p-2 text-center text-sm text-red-700">⚠ {error}</p>}
        <button
          type="submit"
          className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!password || busy}
        >
          {busy ? '⏳ กำลังตรวจสอบ...' : '🔓 เข้าใช้งาน'}
        </button>
        <label className="flex items-center justify-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          จำไว้ในเครื่องนี้ (ครั้งต่อไปไม่ต้องใส่รหัส)
        </label>
      </form>
    </div>
  )
}
