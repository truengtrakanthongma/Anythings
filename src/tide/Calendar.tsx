import { useMemo, useState } from 'react'
import { clock, DAY, DOW_SHORT, metres, monthName, monthStart, series, startOfDay, type Surge, thaiDate, thaiDow } from './engine.ts'

type Props = { now: number; surge: Surge | null; limit: number | null; onPick: (day: number) => void }

/** ปฏิทินน้ำขึ้นสูงสุดรายวัน */
export default function Calendar({ now, surge, limit, onPick }: Props) {
  const [add, setAdd] = useState(0)
  const start = monthStart(now, add)
  const end = monthStart(now, add + 1)
  const days = useMemo(() => {
    const out: { d: number; max: number; at: number }[] = []
    for (const p of series(start, end, surge)) {
      if (p.t >= end) break
      const i = Math.floor((p.t - start) / DAY)
      if (!out[i]) out[i] = { d: start + i * DAY, max: p.level, at: p.t }
      else if (p.level > out[i].max) Object.assign(out[i], { max: p.level, at: p.t })
    }
    return out
  }, [start, end, surge])

  const today = startOfDay(now)
  const step = (v: number) => (v < 2 ? 0 : v < 2.3 ? 1 : v < 2.6 ? 2 : v < 2.85 ? 3 : 4)

  return (
    <section>
      <div className="head">
        <h2>ปฏิทินน้ำขึ้นสูงสุด</h2>
        <div className="pager">
          <button type="button" onClick={() => setAdd(add - 1)} aria-label="เดือนก่อน">‹</button>
          <b aria-live="polite">{monthName(start)}</b>
          <button type="button" onClick={() => setAdd(add + 1)} aria-label="เดือนถัดไป">›</button>
        </div>
      </div>
      <p>ยิ่งสีเข้ม น้ำยิ่งสูง ตัวเลขคือระดับสูงสุดของวัน (เมตร) และเวลา แตะวันที่เพื่อดูกราฟของวันนั้น</p>
      <div className="cal">
        {DOW_SHORT.map((d) => <span key={d} className="dow">{d}</span>)}
        {days.map(({ d, max, at }, i) => {
          const flood = limit !== null && max > limit
          return (
            <button
              type="button"
              key={d}
              className={`s${step(max)}${flood ? ' floods' : ''}${d === today ? ' today' : ''}`}
              style={i ? undefined : { gridColumnStart: thaiDow(d) + 1 }}
              onClick={() => onPick(d)}
              aria-label={`วันที่ ${thaiDate(d)} น้ำสูงสุด ${metres(max)} เมตร เวลา ${clock(at)}${flood ? ' อาจเข้าโรงเรียน' : ''}`}
            >
              <span>{thaiDate(d)}</span>
              <b>{metres(max)}</b>
              <small>{clock(at)}</small>
              {flood && <em>ท่วม</em>}
            </button>
          )
        })}
      </div>
      <p className="fine">วันที่เกิน 7 วันข้างหน้าใช้ค่าเฉลี่ยของฤดูกาลแทนพยากรณ์ลม จึงคลาดเคลื่อนได้มากกว่า ควรกลับมาดูอีกครั้งเมื่อใกล้ถึงวัน</p>
    </section>
  )
}
