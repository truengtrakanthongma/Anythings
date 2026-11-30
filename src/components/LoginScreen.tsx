import { useState } from 'react'
import { isBackendConfigured } from '../api/backend'
import type { Auth } from '../api/auth'

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-indigo-400 focus:outline-none'

/** หน้าเข้าสู่ระบบ: นักเรียนใช้อีเมล+รหัสผ่านตาม Sheet ของโรงเรียน, ครูใช้ชื่อผู้ใช้+รหัสผ่าน */
export function LoginScreen({ auth }: { auth: Auth }) {
  const [role, setRole] = useState<'student' | 'teacher'>('student')
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setBusy(true)
    setError('')
    try {
      if (role === 'student') await auth.loginStudent(id.trim(), password)
      else await auth.loginTeacher(id.trim(), password)
    } catch (e) {
      setError((e as Error).message)
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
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
          <p className="text-sm text-slate-500">Voice-over Studio · เข้าสู่ระบบเพื่อใช้งาน</p>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
          {(
            [
              ['student', '🧑‍🎓 นักเรียน'],
              ['teacher', '👩‍🏫 ครู'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={role === key}
              onClick={() => {
                setRole(key)
                setId('')
                setPassword('')
                setError('')
              }}
              className={`rounded-md py-1.5 font-medium transition-colors ${
                role === key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!isBackendConfigured && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            ⚠ ยังไม่ได้เชื่อมต่อระบบหลังบ้าน — ครูต้องติดตั้ง Google Apps Script ตามขั้นตอนใน README ก่อน
          </p>
        )}
        {auth.expired && !error && (
          <p className="rounded-lg bg-amber-50 p-2 text-center text-sm text-amber-800">หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่</p>
        )}

        <label className="block text-sm text-slate-600">
          {role === 'student' ? 'อีเมล' : 'ชื่อผู้ใช้'}
          <input
            type={role === 'student' ? 'email' : 'text'}
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder={role === 'student' ? 'อีเมลของนักเรียน' : 'ชื่อผู้ใช้ครู'}
            className={`${inputCls} mt-1`}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <label className="block text-sm text-slate-600">
          รหัสผ่าน
          <div className="mt-1 flex gap-2">
            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="รหัสผ่าน"
              className={inputCls}
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="shrink-0 rounded-lg bg-slate-100 px-3 text-sm text-slate-600 hover:bg-slate-200"
            >
              {show ? 'ซ่อน' : 'แสดง'}
            </button>
          </div>
        </label>

        {error && <p className="rounded-lg bg-red-50 p-2 text-center text-sm text-red-700">⚠ {error}</p>}

        <button
          type="submit"
          className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!id.trim() || !password || busy || !isBackendConfigured}
        >
          {busy ? '⏳ กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
        </button>
        {role === 'student' && (
          <p className="text-center text-xs text-slate-400">ใช้อีเมลและรหัสผ่านที่ครูแจกให้ในรายวิชา</p>
        )}
      </form>
    </div>
  )
}
