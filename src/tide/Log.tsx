import { type FormEvent, useState } from 'react'
import { calibrate, clock, dayShort, type Entry, fromInput, metres, seaDuring } from './engine.ts'
import { newId } from '../hooks/useLocalStorage'
import { fetchPastSurge } from './noaa.ts'

const PREVIEW = import.meta.env.MODE === 'preview'

type Props = {
  entries: Entry[]
  setEntries: (e: Entry[]) => void
  lag: number
  setLag: (n: number) => void
  shared: number | null
  limit: number | null
}

/** บันทึกระดับน้ำที่วัดได้จริงในโรงเรียน เพื่อหาว่าทะเลสูงเท่าไหร่น้ำจึงเข้า */
export default function Log({ entries, setEntries, lag, setLag, shared, limit }: Props) {
  const [when, setWhen] = useState('')
  const [depth, setDepth] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const cal = calibrate(entries, lag)

  async function save(e: FormEvent) {
    e.preventDefault()
    // เว้นเวลาว่าง = ตอนนี้
    const t = when ? fromInput(when) : Date.now()
    if (t > Date.now() + 60_000) return setMsg('เวลานี้ยังมาไม่ถึง เลือกเวลาที่วัดน้ำจริง')
    setBusy(true)
    setMsg('')
    const wind = PREVIEW ? null : await fetchPastSurge(t - lag * 60_000).catch(() => null)
    setEntries([...entries, { id: newId(), t, depth: Number(depth), note: note.trim(), wind }].sort((a, b) => b.t - a.t))
    setBusy(false)
    setWhen('')
    setDepth('')
    setNote('')
    setMsg('บันทึกแล้ว คำเตือนด้านบนปรับตามค่านี้แล้ว')
  }

  return (
    <section>
      <h2>วัดน้ำที่โรงเรียน</h2>
      <div className="two">
        <div>
          <p>
            เลือก<b>จุดวัดจุดเดียว</b>ที่น้ำเข้าก่อนที่อื่น เช่น ประตูโรงเรียน แล้ววัดความลึกตรงนั้นทุกครั้ง
            แอปจะเทียบกับระดับทะเลเวลาเดียวกัน เพื่อรู้ว่าทะเลสูงเท่าไหร่น้ำจึงเข้าโรงเรียน ยิ่งบันทึกหลายครั้งยิ่งแม่น
          </p>
          <form onSubmit={save}>
            <label>วันและเวลาที่วัด <small>เว้นว่างไว้ถ้าวัดตอนนี้</small>
              <input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </label>
            <label>ความลึกที่จุดวัด (ซม.) <small>ใส่ 0 ถ้าน้ำเพิ่งมาถึง</small>
              <input id="depth" type="number" inputMode="decimal" min={0} max={300} step="any" required value={depth} onChange={(e) => setDepth(e.target.value)} />
            </label>
            <label>หมายเหตุ <small>ไม่ใส่ก็ได้</small>
              <input id="note" value={note} maxLength={80} placeholder="เช่น ฝนตกหนักด้วย" onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="submit" className="main" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกระดับน้ำ'}</button>
            <p role="status">{msg}</p>
          </form>
        </div>
        <div>
          <h3>น้ำเริ่มเข้าโรงเรียนเมื่อทะเลสูง</h3>
          <p className="big">{limit === null ? 'ยังไม่ทราบ' : `${metres(limit)} เมตร`}</p>
          <p>
            {cal
              ? entries.length === 1
                ? 'คิดจากบันทึก 1 ครั้ง ควรบันทึกเพิ่มเพื่อตรวจสอบ'
                : `คิดจากบันทึก ${entries.length} ครั้ง ต่างกันประมาณ ±${Math.round(cal.spread * 100)} ซม.`
              : shared !== null
                ? 'ใช้ค่าจากลิงก์ที่ครูแชร์มา'
                : 'บันทึกครั้งที่น้ำเข้าโรงเรียนอย่างน้อย 1 ครั้ง ย้อนหลังก็ได้'}
          </p>
          <label>น้ำถึงโรงเรียนช้ากว่าเกาะมัตโพนกี่นาที
            <input id="lag" type="number" inputMode="numeric" min={0} max={360} step={5} value={lag} onChange={(e) => setLag(Math.min(360, Math.max(0, Number(e.target.value) || 0)))} />
          </label>
          {entries.length > 0 && (
            <ul className="log">
              {entries.map((e) => (
                <li key={e.id}>
                  <span><b>{e.depth} ซม.</b> {dayShort(e.t)} {clock(e.t)}{e.note && ` ${e.note}`}
                    <small>ทะเลสูง {metres(seaDuring(e, lag))} ม.{e.wind === null && ' (ไม่มีข้อมูลลมของวันนั้น)'}</small>
                  </span>
                  <button type="button" onClick={() => setEntries(entries.filter((x) => x.id !== e.id))} aria-label={`ลบบันทึก ${dayShort(e.t)} ${clock(e.t)}`}>ลบ</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
