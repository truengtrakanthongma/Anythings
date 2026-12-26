import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { clock, DAY, dayShort, type Extreme, HOUR, metres, type Point, startOfDay, thaiDow, thaiHour } from './engine.ts'

type Props = {
  pts: Point[]
  marks: Extreme[]
  now: number
  nowLevel: number
  /** ระดับทะเลที่น้ำเริ่มเข้าโรงเรียน */
  limit: number | null
  long: boolean
}

const TOP = 34
const BOTTOM = 46
const GAUGE = 44

/** กราฟระดับน้ำ โดยใช้ไม้วัดระดับน้ำเป็นแกนตั้ง */
export default function Chart({ pts, marks, now, nowLevel, limit, long }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(720)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])

  const H = w < 560 ? 330 : 400
  const t0 = pts[0].t
  const t1 = pts[pts.length - 1].t
  const levels = pts.map((p) => p.level).concat(limit ?? [], nowLevel)
  const lo = Math.floor(Math.min(...levels) * 5 - 1) / 5
  const hi = Math.ceil(Math.max(...levels) * 5 + 0.5) / 5
  const left = GAUGE + 10
  const X = (t: number) => left + ((t - t0) / (t1 - t0)) * (w - left)
  const Y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM)
  const floor = H - BOTTOM

  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.level).toFixed(1)}`).join('')
  const area = `${line}L${w} ${floor}L${left} ${floor}Z`

  // ช่องละ 10 ซม. สลับดำขาวแบบไม้วัดของชลประทาน
  const blocks: number[] = []
  for (let i = Math.round(lo * 10); i < Math.round(hi * 10); i++) blocks.push(i)

  const days: number[] = []
  for (let d = startOfDay(t0); d < t1; d += DAY) days.push(d)
  const dayW = X(t0 + DAY) - left
  const ticks: number[] = []
  if (!long) for (let t = Math.ceil(t0 / (6 * HOUR)) * 6 * HOUR; t < t1; t += HOUR) if (thaiHour(t) % (w < 560 ? 12 : 6) === 0) ticks.push(t)

  const showNow = now > t0 && now < t1
  const shown = marks.filter((m) => m.t > t0 && m.t < t1 && (!long || (m.high && w >= 560)))

  const move = (e: PointerEvent) => {
    const x = e.clientX - box.current!.getBoundingClientRect().left
    const i = Math.round(((x - left) / (w - left)) * (pts.length - 1))
    setHover(i >= 0 && i < pts.length ? i : null)
  }
  const tip = hover === null ? null : pts[Math.min(hover, pts.length - 1)]
  const clampX = (x: number, half: number) => Math.min(w - half, Math.max(left + half, x))

  return (
    <div className="chart" ref={box} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
      <svg width={w} height={H} role="img" aria-label="กราฟระดับน้ำทะเลหน้าปากน้ำชุมพร ค่าทั้งหมดอยู่ในตารางด้านล่าง">
        <defs>
          <clipPath id="above">
            <rect x={left} y={0} width={w} height={limit === null ? 0 : Math.max(0, Y(limit))} />
          </clipPath>
        </defs>

        {/* เวลาเรียน จันทร์–ศุกร์ 08:00–16:00 */}
        {days.map((d) => {
          const [a, b] = [Math.max(left, X(d + 8 * HOUR)), Math.min(w, X(d + 16 * HOUR))]
          const weekday = thaiDow(d) % 6 !== 0
          return weekday && b > a ? <rect key={d} className="school" x={a} y={TOP} width={b - a} height={floor - TOP} /> : null
        })}

        <path className="water" d={area} />
        <path className="flood" d={area} clipPath="url(#above)" />
        <path className="surface" d={line} />

        {days.map((d) => {
          const a = Math.max(left, X(d))
          const b = Math.min(w, X(d + DAY))
          return (
            <g key={d}>
              {X(d) > left && <line className="day" x1={a} x2={a} y1={TOP} y2={H} />}
              {b - a > 52 && (
                <text className="daylabel" x={long ? (a + b) / 2 : a + 6} y={H - 6} textAnchor={long ? 'middle' : 'start'}>
                  {long && dayW < 74 ? dayShort(d).split(' ').slice(0, 2).join(' ') : dayShort(d)}
                </text>
              )}
            </g>
          )
        })}
        {ticks.map((t) => X(t) > left + 14 && X(t) < w - 14 && (
          <text key={t} className="hour" x={X(t)} y={floor + 18} textAnchor="middle">{clock(t)}</text>
        ))}

        {limit !== null && (
          <g>
            <line className="limit" x1={left} x2={w} y1={Y(limit)} y2={Y(limit)} />
            <text className="limitlabel" x={w - 4} y={TOP - 18} textAnchor="end">เส้นแดง {metres(limit)} ม. น้ำเริ่มเข้าโรงเรียน</text>
          </g>
        )}

        {shown.map((m) => {
          const x = clampX(X(m.t), 30)
          const y = Y(m.level)
          return (
            <g key={m.t}>
              <circle className="dot" cx={X(m.t)} cy={y} r={4} />
              <text className="mark" x={x} y={m.high ? y - 12 : y + 22} textAnchor="middle">
                {clock(m.t)}
              </text>
            </g>
          )
        })}

        {showNow && (
          <g>
            <line className="now" x1={X(now)} x2={X(now)} y1={TOP} y2={floor} />
            <circle className="nowdot" cx={X(now)} cy={Y(nowLevel)} r={6} />
          </g>
        )}
        {tip && <line className="cross" x1={X(tip.t)} x2={X(tip.t)} y1={TOP} y2={floor} />}
        {tip && <circle className="dot" cx={X(tip.t)} cy={Y(tip.level)} r={5} />}

        {/* ไม้วัดระดับน้ำ */}
        <g>
          <rect className="staff" x={0} y={Y(hi)} width={GAUGE} height={floor - Y(hi)} rx={3} />
          {blocks.map((i) => {
            const y = Y((i + 1) / 10)
            const h = Y(i / 10) - y
            return i % 2 ? null : <rect key={i} className="block" x={GAUGE - 12} y={y} width={12} height={h} />
          })}
          {showNow && (
            <>
              <rect className="wet" x={0} y={Y(nowLevel)} width={GAUGE} height={floor - Y(nowLevel)} />
              <line className="surface" x1={0} x2={GAUGE} y1={Y(nowLevel)} y2={Y(nowLevel)} />
            </>
          )}
          {blocks.filter((i) => i % 5 === 0 && Y(i / 10) < floor - 6 && Y(i / 10) > Y(hi) + 8).map((i) => (
            <text key={i} className={i % 10 ? 'num' : 'num metre'} x={GAUGE - 15} y={Y(i / 10) + 5} textAnchor="end">
              {i < 0 ? '−' : ''}{Math.abs(i / 10).toFixed(1)}
            </text>
          ))}
          <text className="hour" x={0} y={floor + 18}>เมตร</text>
        </g>
      </svg>
      {tip && (
        <div className="tip" style={{ left: clampX(X(tip.t), 78) }}>
          <b>{metres(tip.level)} ม.</b> {dayShort(tip.t)} {clock(tip.t)}
        </div>
      )}
    </div>
  )
}
