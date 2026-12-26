/**
 * สร้างค่าคงที่ใน src/tide/constants.ts จากตารางน้ำทำนายของกรมอุทกศาสตร์ กองทัพเรือ (PDF รายปี สถานีเกาะมัตโพน)
 *
 *   node scripts/fit-tide-constants.mjs MP2027.pdf 2027
 *
 * ต้องมีโปรแกรม pdftotext (poppler-utils) · ไฟล์ปี 2570: https://www.saltwater-dreaming.com/news-weather/thailand-tide-charts.htm
 * หาแอมพลิจูดและเฟสที่ทำให้ระดับตรงกับตาราง และให้น้ำหยุดนิ่ง (ความชัน 0) ตรงเวลาน้ำขึ้นสูงสุด/ลงต่ำสุด
 */
import { execFileSync } from 'node:child_process'
import { createTidePredictor } from '@neaps/tide-predictor'

const SEASON = ['SA', 'SSA']
const TIDE = [
  'K1', 'O1', 'P1', 'Q1', 'J1', 'OO1', 'M1', '2Q1', 'RHO1', 'S1', 'M2', 'S2', 'N2', 'K2', 'NU2', 'MU2', 'L2', 'T2',
  'MM', 'MF', 'MSF', 'SO1', 'PI1', 'PHI1', 'M3', 'MK3', '2MK3', 'SK3', 'SO3', 'M4', 'MS4', 'MN4', 'S4', 'MK4', 'M6',
]
const NAMES = [...SEASON, ...TIDE]
const [pdf, year] = [process.argv[2], Number(process.argv[3])]

function readTable() {
  const html = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8', maxBuffer: 2 ** 26 })
  const out = []
  html.split('<page ').slice(1).forEach((page, pageNo) => {
    const words = [...page.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x: +m[1], y: +m[2], s: m[3] }))
    const heightOf = (t) => words.find((w) => /^-?\d\.\d\d$/.test(w.s) && Math.abs(w.y - t.y) < 3 && w.x - t.x > 10 && w.x - t.x < 60)
    const times = words.filter((w) => /^\d{4}$/.test(w.s) && heightOf(w))
    // หน้าละ 3 เดือน เดือนละ 2 คอลัมน์
    const cols = []
    for (const x of times.map((t) => t.x).sort((a, b) => a - b)) if (!cols.length || x - cols.at(-1) > 25) cols.push(x)
    if (cols.length !== 6) throw new Error(`หน้า ${pageNo + 1}: พบ ${cols.length} คอลัมน์ คาดว่า 6`)
    for (const t of times) {
      const col = cols.findLastIndex((x) => x <= t.x + 0.01)
      const day = words.filter((w) => /^\d{1,2}$/.test(w.s) && cols[col] - w.x > 5 && cols[col] - w.x < 45 && w.y <= t.y + 4).reduce((a, b) => (b.y > a.y ? b : a))
      const time = Date.UTC(year, pageNo * 3 + (col >> 1), +day.s, +t.s.slice(0, 2) - 7, +t.s.slice(2))
      out.push({ time, level: +heightOf(t).s })
    }
  })
  return out.sort((a, b) => a.time - b.time)
}

const obs = readTable()
const wrong = obs.filter((o, i) => i && i < obs.length - 1 && (o.level - obs[i - 1].level) * (obs[i + 1].level - o.level) > 0)
if (wrong.length) throw new Error(`อ่านตารางผิด: น้ำขึ้น-ลงไม่สลับกัน ${wrong.length} แห่ง`)

const unit = NAMES.flatMap((name) => [0, 90].map((phase) => {
  const p = createTidePredictor([{ name, amplitude: 1, phase }])
  return (t) => p.getWaterLevelAtTime({ time: new Date(t) }).level
}))
const HALF = 1_800_000
const rows = obs.map((o) => ({
  ...o,
  block: Math.floor((o.time - obs[0].time) / 864e6) % 2, // สลับทุก 10 วัน
  value: [1, ...unit.map((f) => f(o.time))],
  slope: [0, ...unit.map((f) => f(o.time + HALF) - f(o.time - HALF))],
}))

function solve(data) {
  const n = rows[0].value.length
  const m = Array.from({ length: n }, () => new Array(n + 1).fill(0))
  for (const r of data) for (const [x, y] of [[r.value, r.level], [r.slope, 0]]) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i][j] += x[i] * x[j]
      m[i][n] += x[i] * y
    }
  }
  for (let i = 0; i < n; i++) {
    let p = i
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k
    ;[m[i], m[p]] = [m[p], m[i]]
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = m[k][i] / m[i][i]
      for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j]
    }
  }
  return m.map((r, i) => r[n] / r[i])
}
const rms = (data, c) => Math.sqrt(data.reduce((s, r) => s + (r.value.reduce((a, x, i) => a + x * c[i], 0) - r.level) ** 2, 0) / data.length)

const c = solve(rows)
console.log(`// ${obs.length} รอบน้ำ · คลาดเคลื่อน ${(rms(rows, c) * 100).toFixed(1)} ซม. · ทดสอบกับช่วงที่ไม่ได้ใช้คำนวณ ${[0, 1].map((b) => (rms(rows.filter((r) => r.block === b), solve(rows.filter((r) => r.block !== b))) * 100).toFixed(1)).join(' / ')} ซม.`)
console.log(`MEAN_LEVEL = ${c[0].toFixed(3)}`)
NAMES.forEach((name, i) => {
  const [a, b] = [c[1 + 2 * i], c[2 + 2 * i]]
  console.log(`  { name: '${name}', amplitude: ${Math.hypot(a, b).toFixed(4)}, phase: ${((Math.atan2(b, a) * 180 / Math.PI + 360) % 360).toFixed(1)} },`)
})
