import { createTidePredictor } from '@neaps/tide-predictor'
import { MEAN_LEVEL, NOAA_SEASONAL_SHARE, SEASONAL_CONSTITUENTS, TIDE_CONSTITUENTS } from './constants.ts'

export const MIN = 60_000
export const HOUR = 3_600_000
export const DAY = 86_400_000
/** ไทยใช้ UTC+7 ตลอดปี — คำนวณเองเพื่อไม่ขึ้นกับการตั้งเวลาของเครื่อง */
const TH = 7 * HOUR
const STEP = 10 * MIN
/** จุดสูง/ต่ำที่ต่างจากข้างเคียงไม่ถึงนี้ถือเป็นการกระเพื่อม ไม่ใช่รอบน้ำ */
const MIN_SWING = 0.04

export type Point = { t: number; level: number }
export type Extreme = Point & { high: boolean }
/** ผลของลมและความกดอากาศตามแบบจำลอง NOAA (เมตร) */
export type Surge = { points: Point[]; cycle: number }
export type Span = { start: number; end: number; peak: number; peakT: number; openStart: boolean; openEnd: boolean }

const tide = createTidePredictor(TIDE_CONSTITUENTS, { offset: MEAN_LEVEL })
const season = createTidePredictor(SEASONAL_CONSTITUENTS)

/** น้ำขึ้นน้ำลงอย่างเดียว เหนือระดับน้ำลงต่ำที่สุด */
export const tideAt = (t: number) => tide.getWaterLevelAtTime({ time: new Date(t) }).level
export const seasonAt = (t: number) => season.getWaterLevelAtTime({ time: new Date(t) }).level

const lerp = (a: Point, b: Point, t: number) => a.level + ((b.level - a.level) * (t - a.t)) / (b.t - a.t)

/** น้ำสูงหรือต่ำกว่าปกติของฤดูเท่าไหร่ เมื่อ NOAA บอกว่าลมดันน้ำขึ้น wind เมตร */
export const anomaly = (wind: number, seasonal: number) => wind - NOAA_SEASONAL_SHARE * seasonal

/** ส่วนต่างจากปกติของฤดู ณ เวลา t — พ้นช่วงพยากรณ์แล้วค่อย ๆ กลับสู่ปกติใน 24 ชม. */
export function departureAt(t: number, surge: Surge | null, seasonal = seasonAt(t)): number {
  const p = surge?.points
  if (!p || p.length < 2 || t < p[0].t) return 0
  const last = p[p.length - 1]
  if (t >= last.t) return anomaly(last.level, seasonal) * Math.max(0, 1 - (t - last.t) / DAY)
  const i = p.findIndex((q) => q.t > t)
  return anomaly(lerp(p[i - 1], p[i], t), seasonal)
}

export const levelAt = (t: number, surge: Surge | null) => {
  const s = seasonAt(t)
  return tideAt(t) + s + departureAt(t, surge, s)
}

export function series(start: number, end: number, surge: Surge | null): Point[] {
  const range = { start: new Date(start), end: new Date(end), timeFidelity: STEP / 1000 }
  const s = season.getTimelinePrediction(range)
  return tide.getTimelinePrediction(range).map((p, i) => {
    const t = p.time.getTime()
    return { t, level: p.level + s[i].level + departureAt(t, surge, s[i].level) }
  })
}

/** หาเวลาน้ำขึ้นสูงสุด/ลงต่ำสุด สลับกันไป ตัดการกระเพื่อมเล็ก ๆ ออก */
export function extremes(pts: Point[]): Extreme[] {
  const out: Extreme[] = []
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1].level, pts[i].level, pts[i + 1].level]
    const high = b > a && b >= c
    if (!high && !(b < a && b <= c)) continue
    // จุดยอดของพาราโบลาผ่านสามจุด ให้เวลาละเอียดกว่าช่วงตัวอย่าง
    const k = a - 2 * b + c
    const d = k === 0 ? 0 : (a - c) / (2 * k)
    out.push({ t: pts[i].t + d * STEP, level: b - ((a - c) * d) / 4, high })
  }
  for (;;) {
    let at = -1
    let min = MIN_SWING
    for (let i = 0; i < out.length - 1; i++) {
      const d = Math.abs(out[i].level - out[i + 1].level)
      if (d < min) [min, at] = [d, i]
    }
    if (at < 0) return out
    // ตัดคู่ที่ต่างกันน้อยที่สุดออกทั้งคู่ ลำดับสูง-ต่ำจึงยังสลับกันอยู่
    out.splice(at, 2)
  }
}

/** ช่วงเวลาที่น้ำสูงกว่าระดับที่กำหนด */
export function spansAbove(pts: Point[], limit: number): Span[] {
  const out: Span[] = []
  let cur: Span | null = null
  const cross = (a: Point, b: Point) => a.t + ((limit - a.level) / (b.level - a.level)) * (b.t - a.t)
  pts.forEach((p, i) => {
    if (p.level > limit) {
      if (!cur) {
        const start = i ? cross(pts[i - 1], p) : p.t
        cur = { start, end: p.t, peak: p.level, peakT: p.t, openStart: i === 0, openEnd: false }
      }
      if (p.level > cur.peak) [cur.peak, cur.peakT] = [p.level, p.t]
      cur.end = p.t
    } else if (cur) {
      cur.end = cross(pts[i - 1], p)
      out.push(cur)
      cur = null
    }
  })
  if (cur) out.push({ ...(cur as Span), openEnd: true })
  return out
}

/* ---------- บันทึกน้ำที่โรงเรียน → ระดับทะเลที่น้ำเริ่มเข้าโรงเรียน ---------- */

/** depth = ความลึกที่จุดวัดของโรงเรียน (ซม.) 0 คือน้ำเพิ่งมาถึง · wind = ผลของลมจาก NOAA ตอนนั้น (null = ไม่มีข้อมูล ถือว่าปกติของฤดู) */
export type Entry = { id: string; t: number; depth: number; note: string; wind: number | null }

export const seaDuring = (e: Entry, lagMin: number) => {
  const t = e.t - lagMin * MIN
  const s = seasonAt(t)
  return tideAt(t) + s + (e.wind === null ? 0 : anomaly(e.wind, s))
}

/** ค่ากลางของทุกบันทึก และครึ่งหนึ่งของช่วงที่บันทึกต่างกัน (เมตร) */
export function calibrate(entries: Entry[], lagMin: number): { level: number; spread: number } | null {
  if (!entries.length) return null
  const v = entries.map((e) => seaDuring(e, lagMin) - e.depth / 100).sort((a, b) => a - b)
  const m = v.length >> 1
  return { level: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, spread: (v[v.length - 1] - v[0]) / 2 }
}

/* ---------- วันเวลาแบบไทย ---------- */

const DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
export const DOW_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const MON_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']

const th = (t: number) => new Date(t + TH)
export const startOfDay = (t: number) => Math.floor((t + TH) / DAY) * DAY - TH
export const thaiHour = (t: number) => th(t).getUTCHours()
export const thaiDow = (t: number) => th(t).getUTCDay()
export const thaiDate = (t: number) => th(t).getUTCDate()
export const clock = (t: number) => th(Math.round(t / MIN) * MIN).toISOString().slice(11, 16)
export const dayShort = (t: number) => `${DOW_SHORT[thaiDow(t)]} ${thaiDate(t)} ${MON[th(t).getUTCMonth()]}`
export const dayFull = (t: number) => `วัน${DOW[thaiDow(t)]}ที่ ${thaiDate(t)} ${MON[th(t).getUTCMonth()]} ${th(t).getUTCFullYear() + 543}`
export const monthName = (t: number) => `${MON_FULL[th(t).getUTCMonth()]} ${th(t).getUTCFullYear() + 543}`
export const monthStart = (t: number, add = 0) => Date.UTC(th(t).getUTCFullYear(), th(t).getUTCMonth() + add, 1) - TH
export const relDay = (t: number, now: number) => {
  const d = Math.round((startOfDay(t) - startOfDay(now)) / DAY)
  return d === 0 ? 'วันนี้' : d === 1 ? 'พรุ่งนี้' : d === -1 ? 'เมื่อวาน' : dayShort(t)
}
/** ค่าจาก <input type="datetime-local"> ถือเป็นเวลาไทยเสมอ */
export const fromInput = (s: string) => Date.parse(`${s}:00+07:00`)

export const metres = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`
export const cm = (v: number) => Math.round(Math.abs(v) * 100)
