import { useCallback, useEffect, useState } from 'react'
import { callBackend, type QuotaSummary } from '../api/backend'
import { formatResetTime } from '../tts/gemini'
import { ModelQuotaCard } from './QuotaPanel'

interface StudentStat {
  email: string
  name: string
  cls: string
  count: number
  chars: number
  todayCount: number
  todayChars: number
  models: Record<string, number>
  lastUsed: string
}

interface LogRow {
  time: string
  email: string
  name: string
  cls: string
  model: string
  voice: string
  chars: number
  key: string
}

interface TeacherData {
  quota: QuotaSummary
  keyCount: number
  students: StudentStat[]
  recent: LogRow[]
}

const card = 'rounded-xl bg-white p-5 shadow-sm'
const fmtTime = (iso: string) =>
  iso ? new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'
const num = (n: number) => n.toLocaleString('th-TH')

function LimitEditor({ token, model, current, onSaved }: { token: string; model: string; current: number; onSaved: (q: QuotaSummary) => void }) {
  const [value, setValue] = useState(String(current))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function save() {
    setBusy(true)
    setMsg('')
    try {
      const r = await callBackend<{ quota: QuotaSummary }>('setLimit', { token, model, limit: Number(value) })
      onSaved(r.quota)
      setMsg('✓ บันทึกแล้ว')
    } catch (e) {
      setMsg(`⚠ ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
      <span>ลิมิตต่อวันต่อ key:</span>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-24 rounded border border-slate-300 px-2 py-1"
        aria-label={`ลิมิตของ ${model}`}
      />
      <button
        className="rounded bg-indigo-600 px-3 py-1 font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        onClick={() => void save()}
        disabled={busy}
      >
        บันทึก
      </button>
      <span className="text-slate-400">(ใส่ 0 = ให้ระบบเรียนรู้เอง)</span>
      {msg && <span>{msg}</span>}
    </div>
  )
}

/** แดชบอร์ดครู: โควตาทุก key/โมเดล, สถิติรายนักเรียน, ประวัติการใช้งานล่าสุด */
export function TeacherDashboard({ token }: { token: string }) {
  const [data, setData] = useState<TeacherData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await callBackend<TeacherData>('teacherData', { token }))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0)
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 30_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [load])

  if (!data) return <div className={card}>{error ? `⚠ ${error}` : '⏳ กำลังโหลดข้อมูล...'}</div>

  const todayCount = data.students.reduce((n, s) => n + s.todayCount, 0)
  const todayChars = data.students.reduce((n, s) => n + s.todayChars, 0)
  const activeToday = data.students.filter((s) => s.todayCount > 0).length
  const q = filter.trim().toLowerCase()
  const students = q
    ? data.students.filter((s) => `${s.name} ${s.email} ${s.cls}`.toLowerCase().includes(q))
    : data.students

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">👩‍🏫 แดชบอร์ดครู</h2>
          <p className="text-sm text-slate-500">
            สถิติการใช้เสียง AI ของนักเรียน · ข้อมูลทั้งหมดอยู่ในแท็บ AI_Log ของ Google Sheet ด้วย
          </p>
        </div>
        <button
          className="rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 disabled:opacity-40"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? '⏳ กำลังโหลด...' : '↻ รีเฟรช'}
        </button>
      </div>
      {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">⚠ {error}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['ใช้วันนี้ (ครั้ง)', num(todayCount)],
          ['ตัวอักษรวันนี้', num(todayChars)],
          ['นักเรียนที่ใช้วันนี้', `${num(activeToday)} คน`],
          ['API key ในระบบ', `${data.keyCount} key`],
        ].map(([label, value]) => (
          <div key={label} className={`${card} !p-4`}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-2xl font-bold text-slate-800">{value}</p>
          </div>
        ))}
      </div>

      <div className={`${card} space-y-3`}>
        <h3 className="font-semibold text-slate-700">📊 โควตาส่วนกลางวันนี้ (นักเรียนเห็นตัวเลขเดียวกัน)</h3>
        <p className="text-xs text-slate-500">
          โควตารีเซ็ตเวลา {formatResetTime(data.quota.resetAt)} น. · เปอร์เซ็นต์คำนวณจาก "ลิมิตต่อวันต่อ key" — ค่าเริ่มต้นเป็นค่าประมาณ
          ครูตั้งเองได้ (ดูลิมิตจริงได้ในหน้า Rate limits ของ AI Studio) และระบบจะปรับเองเมื่อเจอโควตาหมดจริง
        </p>
        {data.quota.models.length === 0 && <p className="text-sm text-slate-500">ยังไม่มีข้อมูลโมเดล</p>}
        {data.quota.models.map((m) => (
          <div key={m.model} className="space-y-2">
            <ModelQuotaCard m={m} />
            <LimitEditor
              token={token}
              model={m.model}
              current={m.limitSource === 'default' ? 0 : m.limit}
              onSaved={(quota) => setData((d) => (d ? { ...d, quota } : d))}
            />
          </div>
        ))}
      </div>

      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-700">🧑‍🎓 การใช้งานรายนักเรียน ({data.students.length} คน)</h3>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="ค้นหาชื่อ / อีเมล / ชั้น"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:w-64"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-2">ชื่อ</th>
                <th className="pr-2">ชั้น</th>
                <th className="pr-2 text-right">วันนี้ (ครั้ง / ตัวอักษร)</th>
                <th className="pr-2 text-right">ทั้งหมด (ครั้ง / ตัวอักษร)</th>
                <th className="pr-2">โมเดล AI</th>
                <th>ใช้ล่าสุด</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.email} className="border-b border-slate-100">
                  <td className="py-2 pr-2">
                    <div className="font-medium text-slate-700">{s.name}</div>
                    <div className="text-xs text-slate-400">{s.email}</div>
                  </td>
                  <td className="pr-2">{s.cls}</td>
                  <td className="pr-2 text-right">
                    {num(s.todayCount)} / {num(s.todayChars)}
                  </td>
                  <td className="pr-2 text-right">
                    {num(s.count)} / {num(s.chars)}
                  </td>
                  <td className="pr-2 text-xs">
                    {Object.entries(s.models)
                      .map(([m, n]) => `${m} (${n})`)
                      .join(', ')}
                  </td>
                  <td className="text-xs">{fmtTime(s.lastUsed)}</td>
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-400">
                    ยังไม่มีการใช้งาน
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className={`${card} space-y-3`}>
        <h3 className="font-semibold text-slate-700">🕒 ประวัติล่าสุด ({data.recent.length} รายการ)</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-2">เวลา</th>
                <th className="pr-2">ชื่อ</th>
                <th className="pr-2">โมเดล AI</th>
                <th className="pr-2">เสียง</th>
                <th className="pr-2 text-right">ตัวอักษร</th>
                <th>Key</th>
              </tr>
            </thead>
            <tbody>
              {data.recent.map((r, i) => (
                <tr key={`${r.time}-${i}`} className="border-b border-slate-100">
                  <td className="py-1.5 pr-2 text-xs">{fmtTime(r.time)}</td>
                  <td className="pr-2">
                    {r.name} <span className="text-xs text-slate-400">{r.cls}</span>
                  </td>
                  <td className="pr-2 font-mono text-xs">{r.model}</td>
                  <td className="pr-2">{r.voice}</td>
                  <td className="pr-2 text-right">{num(r.chars)}</td>
                  <td className="text-xs">{r.key}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
