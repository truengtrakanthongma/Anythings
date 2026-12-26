/**
 * ดึงผลของลมและความกดอากาศจากพยากรณ์ NOAA STOFS-2D-Global (คลังข้อมูลสาธารณะบน AWS เปิด CORS)
 * ไฟล์ละเกือบ 20 GB แต่เป็น NetCDF classic ไม่บีบอัด จึงคำนวณตำแหน่งไบต์แล้วขอเฉพาะจุดหน้าชุมพรครั้งละ 8 ไบต์
 *   ผลของลม = ระดับน้ำรวม (cwl.noanomaly) − น้ำขึ้นน้ำลงล้วน (htp)
 */
import { STOFS_NODE } from './constants.ts'
import { DAY, HOUR, type Point, type Surge } from './engine.ts'

const BUCKET = 'https://noaa-gestofs-pds.s3.amazonaws.com'
/** ก่อนหน้านี้ไฟล์ของ NOAA เป็นแบบบีบอัด อ่านทีละจุดไม่ได้ */
const ARCHIVE_START = Date.UTC(2026, 7, 16)
const SAMPLE_HOURS = 3
const PARALLEL = 12

const two = (n: number) => String(n).padStart(2, '0')
function url(cycle: number, kind: 'htp' | 'cwl.noanomaly') {
  const d = new Date(cycle)
  const ymd = `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`
  return `${BUCKET}/stofs_2d_glo.${ymd}/stofs_2d_glo.t${two(d.getUTCHours())}z.fields.${kind}.nc`
}

async function bytes(u: string, start: number, length: number): Promise<DataView> {
  for (let tries = 0; ; tries++) {
    const res = await fetch(u, { headers: { Range: `bytes=${start}-${start + length - 1}` } }).catch(() => null)
    if (res?.status === 206) return new DataView(await res.arrayBuffer())
    // ถ้าได้ 200 แปลว่ากำลังจะส่งมาทั้งไฟล์ ต้องยกเลิกทันที
    void res?.body?.cancel()
    if (res && res.status < 500) throw new Error(`NOAA ตอบกลับ ${res.status}`)
    if (tries === 2) throw new Error('เชื่อมต่อ NOAA ไม่ได้')
    await new Promise((r) => setTimeout(r, 500 * (tries + 1)))
  }
}

type Var = { begin: number; record: boolean; vsize: number; units: string }
type Layout = { records: number; recSize: number; vars: Record<string, Var> }

/** อ่านหัวไฟล์ NetCDF classic (CDF-1 / CDF-2) */
export function parseHeader(v: DataView): Layout {
  const version = v.getUint8(3)
  if (v.getUint32(0) >>> 8 !== 0x434446 || (version !== 1 && version !== 2)) throw new Error('รูปแบบไฟล์ NOAA เปลี่ยนไป')
  let p = 4
  const int = () => (p += 4, v.getInt32(p - 4))
  const text = (n: number) => {
    let s = ''
    for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(p + i))
    p += Math.ceil(n / 4) * 4
    return s
  }
  const SIZE = [0, 1, 1, 2, 4, 4, 8]
  const attrs = () => {
    const a: Record<string, string> = {}
    int()
    for (let n = int(); n > 0; n--) {
      const name = text(int())
      const type = int()
      const count = int()
      if (type === 2) a[name] = text(count)
      else p += Math.ceil((count * SIZE[type]) / 4) * 4
    }
    return a
  }
  const records = int()
  int()
  const dims: number[] = []
  for (let n = int(); n > 0; n--) {
    text(int())
    dims.push(int())
  }
  attrs()
  int()
  const vars: Record<string, Var> = {}
  let recSize = 0
  for (let n = int(); n > 0; n--) {
    const name = text(int())
    const ids = Array.from({ length: int() }, int)
    const units = attrs().units ?? ''
    int()
    const vsize = int()
    const begin = version === 1 ? int() : int() * 2 ** 32 + (int() >>> 0)
    const record = ids.length > 0 && dims[ids[0]] === 0
    if (record) recSize += vsize
    vars[name] = { begin, record, vsize, units }
  }
  return { records, recSize, vars }
}

type Source = { u: string; layout: Layout; t0: number; dt: number }

async function open(u: string): Promise<Source> {
  const layout = parseHeader(await bytes(u, 0, 8192))
  const { x, y, time, zeta } = layout.vars
  const num = async (at: number) => (await bytes(u, at, 8)).getFloat64(0)
  const [lon, lat, a, b] = await Promise.all([
    num(x.begin + STOFS_NODE.index * 8),
    num(y.begin + STOFS_NODE.index * 8),
    num(time.begin),
    num(time.begin + layout.recSize),
  ])
  // ถ้า NOAA เปลี่ยนโครงข่าย ลำดับจุดจะเลื่อน ค่าที่ได้จะเป็นของที่อื่น
  if (!zeta || Math.hypot(lon - STOFS_NODE.lon, lat - STOFS_NODE.lat) > 0.02) throw new Error('จุดคำนวณของ NOAA เปลี่ยนไป')
  const base = /since (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)/.exec(time.units)
  if (!base) throw new Error('อ่านเวลาในไฟล์ NOAA ไม่ได้')
  return { u, layout, t0: Date.parse(`${base[1]}T${base[2]}Z`) + a * 1000, dt: (b - a) * 1000 }
}

async function level(s: Source, i: number) {
  const { zeta } = s.layout.vars
  const v = (await bytes(s.u, zeta.begin + i * s.layout.recSize + STOFS_NODE.index * 8, 8)).getFloat64(0)
  if (!(Math.abs(v) < 5)) throw new Error('ค่าจาก NOAA ผิดปกติ')
  return v
}

const openPair = (cycle: number) => Promise.all([open(url(cycle, 'cwl.noanomaly')), open(url(cycle, 'htp'))])
const surgeAt = async ([all, tide]: [Source, Source], i: number): Promise<Point> => {
  const [a, b] = await Promise.all([level(all, i), level(tide, i)])
  return { t: all.t0 + i * all.dt, level: a - b }
}

/** พยากรณ์รอบล่าสุด (ออกทุก 6 ชั่วโมง ล่วงหน้าประมาณ 7 วัน) */
export async function fetchSurge(now: number, onProgress: (ratio: number) => void): Promise<Surge> {
  let cycle = Math.floor(now / (6 * HOUR)) * 6 * HOUR
  let pair: [Source, Source] | null = null
  let error: unknown
  for (let i = 0; i < 6 && !pair; i++, cycle -= 6 * HOUR) {
    pair = await openPair(cycle).catch((e) => ((error = e), null))
    if (pair) break
  }
  if (!pair) throw error
  const every = Math.max(1, Math.round((SAMPLE_HOURS * HOUR) / pair[0].dt))
  const last = Math.min(pair[0].layout.records, pair[1].layout.records) - 1
  const want: number[] = []
  for (let i = 0; i < last; i += every) want.push(i)
  want.push(last)
  const points: Point[] = new Array(want.length)
  let next = 0
  let done = 0
  await Promise.all(
    Array.from({ length: PARALLEL / 2 }, async () => {
      while (next < want.length) {
        const k = next++
        points[k] = await surgeAt(pair, want[k])
        onProgress(++done / want.length)
      }
    }),
  )
  return { points, cycle }
}

/** ผลของลม ณ เวลาหนึ่งในอดีต — null ถ้าเก่าเกินคลังข้อมูล */
export async function fetchPastSurge(t: number): Promise<number | null> {
  if (t < ARCHIVE_START) return null
  const day = Math.floor(t / DAY) * DAY
  for (const cycle of [day, day - DAY]) {
    const pair = await openPair(cycle).catch(() => null)
    if (!pair) continue
    const i = Math.round((t - pair[0].t0) / pair[0].dt)
    if (i >= 0 && i < pair[0].layout.records) return (await surgeAt(pair, i)).level
  }
  return null
}
