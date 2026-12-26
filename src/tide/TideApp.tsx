import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocalStorage } from '../hooks/useLocalStorage'
import Calendar from './Calendar.tsx'
import Chart from './Chart.tsx'
import { SCHOOL_NAME } from './constants.ts'
import {
  calibrate, clock, cm, DAY, dayFull, dayShort, departureAt, type Entry, extremes, HOUR, levelAt, metres, MIN, relDay, series,
  type Span, spansAbove, startOfDay, type Surge,
} from './engine.ts'
import Log from './Log.tsx'
import { fetchSurge } from './noaa.ts'

/** ต่ำกว่าระดับน้ำเข้าไม่ถึงเท่านี้ถือว่าต้องเฝ้าระวัง (เมตร) */
const NEAR = 0.1
const PREVIEW = import.meta.env.MODE === 'preview'

/** ค่าที่ครูแชร์มากับลิงก์ เช่น tide.html#t=2.85&lag=30 */
function fromLink() {
  const q = new URLSearchParams(location.hash.slice(1))
  const t = Number(q.get('t'))
  const lag = Number(q.get('lag'))
  return q.has('t') && Math.abs(t) < 5 ? { level: t, lag: lag >= 0 && lag <= 360 ? lag : 0 } : null
}

const timeOf = (t: number, now: number) => `${relDay(t, now)} ${clock(t)} น.`

export default function TideApp() {
  const [now, setNow] = useState(Date.now)
  const [entries, setEntries] = useLocalStorage<Entry[]>('tide-log', [])
  const [lag, setLag] = useLocalStorage('tide-lag', 0)
  const [shared, setShared] = useLocalStorage<number | null>('tide-shared', null)
  const [surge, setSurge] = useLocalStorage<Surge | null>('tide-surge', null)
  const [load, setLoad] = useState<{ ratio: number; error: boolean }>({ ratio: 0, error: false })
  const [long, setLong] = useState(false)
  const [anchor, setAnchor] = useState<number | null>(null)
  const [copied, setCopied] = useState('')
  const top = useRef<HTMLElement>(null)

  useEffect(() => {
    const read = () => {
      const link = fromLink()
      if (!link) return
      setShared(link.level)
      setLag(link.lag)
    }
    read()
    addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
    // อ่านจากลิงก์ครั้งเดียวตอนเปิด และเมื่อลิงก์เปลี่ยน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), MIN)
    return () => clearInterval(id)
  }, [])

  // NOAA ออกรอบใหม่ทุก 6 ชั่วโมง ตรวจทุกชั่วโมงพอ
  const hour = Math.floor(now / HOUR)
  useEffect(() => {
    if (PREVIEW) return
    let live = true
    fetchSurge(Date.now(), (ratio) => live && setLoad({ ratio, error: false }))
      .then((s) => live && (setSurge(s), setLoad({ ratio: 1, error: false })))
      .catch(() => live && setLoad({ ratio: 0, error: true }))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hour])

  // พยากรณ์ที่เก็บไว้ใช้ได้จนกว่าจะพ้นช่วงของมัน
  const wind = surge && surge.points.at(-1)!.t > now ? surge : null
  const limit = calibrate(entries, lag)?.level ?? shared
  const today = startOfDay(now)

  const week = useMemo(() => series(today - DAY, today + 9 * DAY, wind), [today, wind])
  const turns = useMemo(() => extremes(week), [week])
  const level = levelAt(now, wind)
  const rate = levelAt(now + 30 * MIN, wind) - levelAt(now - 30 * MIN, wind)
  const next = turns.filter((x) => x.t > now)
  const high = next.find((x) => x.high)!
  const low = next.find((x) => !x.high)!
  const lowAfter = next.find((x) => !x.high && x.t > high.t)!

  // เวลาที่โรงเรียน = เวลาที่เกาะมัตโพน + เวลาเดินทางของน้ำ
  const floods = useMemo<Span[]>(
    () => (limit === null ? [] : spansAbove(week, limit).map((s) => ({ ...s, start: s.start + lag * MIN, end: s.end + lag * MIN, peakT: s.peakT + lag * MIN }))),
    [week, limit, lag],
  )
  const flood = floods.find((s) => s.end > now && s.start < today + 8 * DAY)
  const after = flood && floods.find((s) => s.start > flood.end && s.start < today + 8 * DAY)
  const weekHigh = turns.filter((x) => x.high && x.t > now && x.t < today + 8 * DAY).reduce((a, b) => (b.level > a.level ? b : a))

  const depthOf = (s: Span) => Math.max(1, cm(s.peak - limit!))
  const flooding = !!flood && flood.start <= now
  const near = !flood && limit !== null && limit - weekHigh.level < NEAR

  const title = flood
    ? flooding ? 'ตอนนี้น้ำน่าจะถึงโรงเรียนแล้ว' : `น้ำจะเข้าโรงเรียน ${timeOf(flood.start, now)}`
    : limit === null ? `น้ำจะขึ้นสูงสุด ${timeOf(high.t, now)}`
      : near ? `เฝ้าระวัง ${timeOf(weekHigh.t + lag * MIN, now)}` : 'น้ำทะเลยังไม่ถึงโรงเรียนใน 7 วันนี้'
  const detail = flood
    ? `${flood.peakT > now ? `สูงสุด ${timeOf(flood.peakT, now)}` : 'ผ่านจุดสูงสุดแล้ว'} ลึกสุดประมาณ ${depthOf(flood)} ซม. ที่จุดวัด และจะลดพ้นโรงเรียนประมาณ ${timeOf(flood.end, now)}${after ? ` รอบต่อไป${timeOf(after.start, now)} ลึกประมาณ ${depthOf(after)} ซม.` : ''}`
    : limit === null
      ? `${high.t < low.t ? `จะขึ้นอีกประมาณ ${cm(high.level - level)} ซม.` : `จะลงต่ำสุด ${timeOf(low.t, now)} แล้วขึ้นอีกประมาณ ${cm(high.level - low.level)} ซม.`} จนสูง ${metres(high.level)} ม. จากนั้นลงจนต่ำสุด ${timeOf(lowAfter.t, now)}`
      : `สูงสุดในช่วงนี้คือ ${timeOf(weekHigh.t, now)} ยังต่ำกว่าระดับที่น้ำเข้าโรงเรียน ${cm(limit - weekHigh.level)} ซม.`

  const from = anchor ?? now - 6 * HOUR
  const to = from + (long ? 7 : 2) * DAY
  const pts = useMemo(() => series(from, to, wind), [from, to, wind])
  const marks = useMemo(() => extremes(series(from - 6 * HOUR, to + 6 * HOUR, wind)), [from, to, wind])

  const rows = Array.from({ length: 7 }, (_, i) => {
    const d = today + i * DAY
    const of = turns.filter((x) => x.t >= d && x.t < d + DAY)
    return { d, highs: of.filter((x) => x.high), lows: of.filter((x) => !x.high), floods: floods.filter((s) => s.end > d && s.start < d + DAY) }
  })

  const message = () => [
    `แจ้งระดับน้ำทะเลหนุน ${SCHOOL_NAME}`,
    `ข้อมูล ${dayFull(now)} เวลา ${clock(now)} น.`,
    '',
    title,
    detail,
    '',
    ...rows.slice(0, 3).map((r) => `${dayShort(r.d)}: น้ำขึ้นสูงสุด ${r.highs.map((x) => `${clock(x.t)} น. (${metres(x.level)} ม.)`).join(', ') || 'ไม่มีรอบเด่นชัด'}`),
    '',
    'เป็นค่าคาดการณ์ ถ้ามีฝนตกหนักหรือน้ำหลาก น้ำอาจสูงกว่านี้',
    ...(wind ? [] : ['ยังไม่รวมพยากรณ์ลมล่าสุด']),
  ].join('\n')

  async function copy(what: string, text: string) {
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false)
    setCopied(ok ? what : 'คัดลอกไม่ได้ เบราว์เซอร์ไม่อนุญาต')
    setTimeout(() => setCopied(''), 4000)
  }
  const link = () => `${location.origin}${location.pathname}#t=${limit!.toFixed(3)}&lag=${lag}`

  function pick(d: number) {
    setAnchor(d)
    setLong(false)
    top.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  const windNow = wind ? departureAt(now, wind) : null
  return (
    <>
      <header className={flood ? 'alarm' : near ? 'near' : ''}>
        <div className="wrap">
          <p className="brand">น้ำทะเลหนุน <b>{SCHOOL_NAME}</b> จ.ชุมพร</p>
          <h1>{title}</h1>
          <p className="lead">{detail}</p>
          {limit === null && <p className="lead"><a href="#measure" onClick={(e) => { e.preventDefault(); document.getElementById('measure')?.scrollIntoView() }}>บันทึกวันที่น้ำเคยเข้าโรงเรียน</a> เพื่อให้แอปเตือนได้ว่าครั้งต่อไปน้ำจะเข้าเมื่อไหร่</p>}
        </div>
      </header>

      <main>
        <section className="sea" ref={top}>
          <div className="wrap">
            <dl className="facts">
              <div><dt>ตอนนี้ {clock(now)} น.</dt><dd>{metres(level)} ม.</dd><dd>{Math.abs(rate) < 0.01 ? 'น้ำทรงตัว' : `${rate > 0 ? 'กำลังขึ้น' : 'กำลังลง'} ชั่วโมงละ ${cm(rate)} ซม.`}</dd></div>
              <div><dt>สูงสุดรอบหน้า</dt><dd>{clock(high.t)} น.</dd><dd>{relDay(high.t, now)} ที่ {metres(high.level)} ม.</dd></div>
              <div><dt>ต่ำสุดรอบหน้า</dt><dd>{clock(low.t)} น.</dd><dd>{relDay(low.t, now)} ที่ {metres(low.level)} ม.</dd></div>
            </dl>
            <div className="tools">
              <div role="group" aria-label="ช่วงเวลาของกราฟ">
                <button type="button" aria-pressed={!long} onClick={() => setLong(false)}>2 วัน</button>
                <button type="button" aria-pressed={long} onClick={() => setLong(true)}>7 วัน</button>
              </div>
              {anchor !== null && <button type="button" onClick={() => setAnchor(null)}>กลับมาตอนนี้</button>}
            </div>
            <Chart pts={pts} marks={marks} now={now} nowLevel={level} limit={limit} long={long} />
            <p className="fine">
              ระดับที่เกาะมัตโพน เหนือระดับน้ำลงต่ำที่สุด (เทียบกับตารางน้ำกรมอุทกศาสตร์ได้ตรง ๆ) แถบสว่างคือเวลาเรียน 08:00–16:00{' '}
              {windNow !== null
                ? <>ตอนนี้ลมและความกดอากาศทำให้น้ำ{windNow >= 0 ? 'สูง' : 'ต่ำ'}กว่าปกติของช่วงนี้ {cm(windNow)} ซม. (พยากรณ์ NOAA รอบ {dayShort(surge!.cycle)} {clock(surge!.cycle)} น.)</>
                : PREVIEW
                  ? 'หน้าตัวอย่างนี้ใช้ค่าลมปกติของฤดู เว็บจริงใช้พยากรณ์ลมล่าสุดจาก NOAA'
                : load.error
                  ? 'ดึงพยากรณ์ลมไม่ได้ จึงใช้ค่าปกติของฤดูแทน ลมแรงอาจทำให้น้ำต่างไปได้ราว 20 ซม.'
                  : `กำลังดึงพยากรณ์ลม ${Math.round(load.ratio * 100)}%`}
              {windNow !== null && load.error && ' ยังอัปเดตรอบใหม่ไม่ได้'}
            </p>
          </div>
        </section>

        <div className="wrap">
          <section>
            <div className="head">
              <h2>7 วันข้างหน้า</h2>
              <div className="tools">
                <button type="button" onClick={() => copy('คัดลอกข้อความแล้ว นำไปวางใน LINE ได้เลย', message())}>คัดลอกข้อความแจ้งผู้ปกครอง</button>
                {limit !== null && !PREVIEW && <button type="button" onClick={() => copy('คัดลอกลิงก์แล้ว คนที่เปิดจะเห็นคำเตือนเดียวกัน', link())}>คัดลอกลิงก์ให้ครูคนอื่น</button>}
              </div>
            </div>
            <p role="status">{copied}</p>
            <table>
              <thead><tr><th>วัน</th><th>ขึ้นสูงสุด</th><th>ลงต่ำสุด</th>{limit !== null && <th>ที่โรงเรียน</th>}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.d} className={r.floods.length ? 'floods' : ''}>
                    <th scope="row">{relDay(r.d, now)}</th>
                    <td>{r.highs.map((x) => <span key={x.t}><b>{clock(x.t)}</b> {metres(x.level)} ม.</span>)}{!r.highs.length && '–'}</td>
                    <td>{r.lows.map((x) => <span key={x.t}><b>{clock(x.t)}</b> {metres(x.level)} ม.</span>)}{!r.lows.length && '–'}</td>
                    {limit !== null && <td>
                      {r.floods.length
                        ? r.floods.map((s) => <span key={s.start}><b>น้ำเข้า {s.start < r.d ? 'ตั้งแต่คืนก่อน' : clock(s.start)}–{s.end > r.d + DAY ? 'ข้ามคืน' : clock(s.end)}</b> ลึก ~{depthOf(s)} ซม.</span>)
                        : r.highs.some((x) => limit - x.level < NEAR) ? 'เฝ้าระวัง' : 'น้ำไม่ถึง'}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <Calendar now={now} surge={wind} limit={limit} onPick={pick} />
          <div id="measure"><Log entries={entries} setEntries={setEntries} lag={lag} setLag={setLag} shared={shared} limit={limit} /></div>

          <section>
            <h2>เชื่อถือได้แค่ไหน</h2>
            <div className="two">
              <p>
                น้ำขึ้นน้ำลงคำนวณตามตารางน้ำสถานีเกาะมัตโพน พ.ศ. 2570 ของกรมอุทกศาสตร์ กองทัพเรือ
                รอบน้ำสูงมากต่างจากตารางไม่เกินประมาณ 20 นาที ส่วนช่วงน้ำนิ่งเวลาคลาดได้มากกว่านั้น แล้วบวกผลของลมจากพยากรณ์ NOAA <b>ส่วนที่บวกลมยังไม่ได้เทียบกับน้ำจริงที่โรงเรียน</b> การบันทึกระดับน้ำจะช่วยให้รู้ว่าแม่นแค่ไหน
              </p>
              <p>
                แอปนี้<b>ไม่รวมน้ำฝน น้ำหลากจากคลอง และคลื่น</b> ถ้าฝนตกหนักตรงกับเวลาน้ำขึ้นสูง น้ำอาจท่วมมากและนานกว่าที่แสดง
                ให้ติดตามประกาศของกรมอุตุนิยมวิทยา และโทรสายด่วน ปภ. 1784 เมื่อต้องการความช่วยเหลือ
              </p>
            </div>
          </section>
        </div>
      </main>
    </>
  )
}
