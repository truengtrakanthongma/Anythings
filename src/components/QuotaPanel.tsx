import { useState } from 'react'
import type { ModelQuota, QuotaSummary } from '../api/backend'
import { formatResetTime } from '../tts/gemini'

const LIMIT_SOURCE: Record<ModelQuota['limitSource'], string> = {
  default: 'ลิมิตโดยประมาณ',
  learned: 'ลิมิตจากการใช้งานจริง',
  teacher: 'ลิมิตที่ครูตั้ง',
  google: 'ลิมิตจริงจาก Google',
}

function barColor(pct: number, exhausted: boolean) {
  if (exhausted || pct >= 90) return 'bg-red-500'
  if (pct >= 60) return 'bg-amber-500'
  return 'bg-emerald-500'
}

function Bar({ pct, exhausted }: { pct: number; exhausted: boolean }) {
  return (
    <div
      className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={`h-full rounded-full transition-all ${barColor(pct, exhausted)}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function ModelQuotaCard({ m }: { m: ModelQuota }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-xs text-slate-600">{m.model}</span>
        <span className="text-sm">
          รวมทุก key: ใช้ไป <b>{m.pct}%</b> · เหลือ <b className="text-emerald-700">{100 - m.pct}%</b>
        </span>
      </div>
      <div className="space-y-1.5">
        {m.keys.map((k) => (
          <div key={k.label} className="grid grid-cols-[4rem_1fr_auto] items-center gap-2 text-xs">
            <span className="font-medium text-slate-600">🔑 {k.label}</span>
            <Bar pct={k.pct} exhausted={k.exhausted} />
            <span className={`text-right sm:w-36 ${k.exhausted ? 'font-medium text-red-600' : 'text-slate-600'}`}>
              {k.exhausted ? 'หมดแล้ววันนี้' : `ใช้ไป ${k.pct}% · เหลือ ${100 - k.pct}%`}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400">
        {LIMIT_SOURCE[m.limitSource]} {m.limit} ครั้ง/วัน ต่อ key
      </p>
    </div>
  )
}

/** โควตาส่วนกลาง — ทุกคนที่ใช้โปรแกรมเห็นตัวเลขเดียวกัน */
export function QuotaPanel({
  quota,
  model,
  auto,
  lastModel,
  updatedAt,
  error,
  onRefresh,
}: {
  quota: QuotaSummary | null
  /** โมเดลที่เลือก (ถ้าเป็นโหมดอัตโนมัติ = โมเดลที่เริ่มใช้ก่อน) */
  model: string
  auto: boolean
  lastModel?: string
  updatedAt: Date | null
  error: string
  onRefresh: () => void
}) {
  const [toggled, setToggled] = useState(false)
  // โหมดอัตโนมัติใช้ทุกโมเดล → แสดงทุกโมเดลเป็นค่าเริ่มต้น
  const showAll = auto !== toggled
  if (!quota) {
    return <p className="text-xs text-slate-500">{error ? `⚠ โหลดโควตาไม่ได้: ${error}` : '⏳ กำลังโหลดโควตา...'}</p>
  }
  const selected = quota.models.find((m) => m.model === model)
  const shown = showAll ? quota.models : selected ? [selected] : []
  const total = quota.total

  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-700">📊 โควตาส่วนกลางวันนี้ (ทุกคนเห็นเหมือนกัน)</h4>
        <div className="flex items-center gap-2 text-xs">
          {quota.models.length > 1 && (
            <button className="text-indigo-600 hover:underline" onClick={() => setToggled((v) => !v)}>
              {showAll ? 'ดูเฉพาะโมเดลแรก' : `ดูทุกโมเดล (${quota.models.length})`}
            </button>
          )}
          <button className="rounded bg-white px-2 py-1 text-slate-600 shadow-sm hover:bg-slate-100" onClick={onRefresh}>
            ↻ รีเฟรช
          </button>
        </div>
      </div>
      {total && total.capacity > 0 && (
        <div className="space-y-1 rounded-lg border border-indigo-200 bg-white p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium text-indigo-900">🔋 โควตารวมทุกโมเดลทุก key</span>
            <span>
              เหลือประมาณ <b className="text-emerald-700">{total.remaining}</b> ครั้ง · ใช้ไป <b>{total.pct}%</b> · เหลือ{' '}
              <b className="text-emerald-700">{100 - total.pct}%</b>
            </span>
          </div>
          <Bar pct={total.pct} exhausted={total.remaining === 0} />
          {auto ? (
            <p className="text-[11px] text-slate-500">
              โหมดอัตโนมัติ: เมื่อโมเดลแรกหมดโควตา ระบบจะสลับไปโมเดลถัดไปให้เอง (โควตาฟรีแยกกันในแต่ละโมเดล)
            </p>
          ) : (
            <p className="text-[11px] text-amber-700">ตอนนี้เลือกใช้โมเดลเดียว — ถ้าโมเดลนี้หมดจะหยุด เลือก "อัตโนมัติ" เพื่อใช้โควตาของทุกโมเดล</p>
          )}
        </div>
      )}
      {lastModel && <p className="text-xs text-slate-500">🤖 เสียงล่าสุดสร้างด้วย: <span className="font-mono">{lastModel}</span></p>}
      {shown.length === 0 ? (
        <p className="text-xs text-slate-500">วันนี้ยังไม่มีการใช้โมเดลนี้ — ยังเหลือ 100%</p>
      ) : (
        shown.map((m) => <ModelQuotaCard key={m.model} m={m} />)
      )}
      <p className="text-sm text-slate-700">
        🙋 ของฉันวันนี้: <b>{quota.me.count}</b> ครั้ง · <b>{quota.me.chars.toLocaleString('th-TH')}</b> ตัวอักษร
      </p>
      <p className="text-[11px] text-slate-400">
        โควตารีเซ็ตเวลา {formatResetTime(quota.resetAt)} น. · อัปเดตอัตโนมัติทุก 20 วินาที
        {updatedAt && ` · ล่าสุด ${updatedAt.toLocaleTimeString('th-TH')}`}
        {error && ` · ⚠ ${error}`}
      </p>
    </div>
  )
}
