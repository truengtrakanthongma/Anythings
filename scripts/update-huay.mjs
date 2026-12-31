// อัปเดตผลสลากกินแบ่งรัฐบาลใน public/huay/draws.json
//   node scripts/update-huay.mjs          ดึงเฉพาะปีนี้และงวดที่ยังไม่ครบ
//   node scripts/update-huay.mjs 2550     ดึงใหม่ตั้งแต่ปี พ.ศ. 2550
// ไทยรัฐ: รางวัลที่ 1 และเลขหน้า/ท้าย ทุกงวด · PPTV: ครบทุกรางวัลของ 2 ปีล่าสุด
// ถ้าสองแหล่งไม่ตรงกัน จะไม่บันทึกงวดนั้นและแจ้งเตือน
import { readFile, writeFile } from 'node:fs/promises'

const FILE = new URL('../public/huay/draws.json', import.meta.url)
const MONTHS = 'มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split(' ')
const DATE = new RegExp(`^(?:งวดประจำวันที่ )?(\\d{1,2}) (${MONTHS.join('|')}) (\\d{4})$`)
const iso = (s) => {
  const m = s.match(DATE)
  return m && `${m[3] - 543}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

async function lines(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return (await res.text())
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
}
// ตัวเลขที่อยู่ติดกันหลังหัวข้อ ข้ามบรรทัดคำอธิบาย "มี n รางวัล…"
function after(a, title, size) {
  const i = a.indexOf(title)
  if (i < 0) return []
  const out = []
  for (const s of a.slice(i + 1)) {
    if (s.startsWith('มี ')) continue
    if (!new RegExp(`^\\d{${size}}$`).test(s)) break
    out.push(s)
  }
  return out
}
const small = (a, p1) => ({ p1, f3: after(a, 'เลขหน้า 3 ตัว', 3), b3: after(a, 'เลขท้าย 3 ตัว', 3), b2: after(a, 'เลขท้าย 2 ตัว', 2)[0] })

async function year(y) {
  const a = await lines(`https://www.thairath.co.th/lottery/archive/${y}`)
  const starts = a.flatMap((s, i) => (s === 'ตรวจหวย' && iso(a[i + 1] ?? '') ? [i + 1] : []))
  return starts
    .map((i, k) => {
      const part = a.slice(i, starts[k + 1] ?? a.length)
      return { d: iso(part[0]), ...small(part, after(part, 'รางวัลที่ 1', 6)[0]) }
    })
    .filter((r) => r.p1 && r.b2 && r.d.startsWith(String(y - 543)))
}
async function full(date) {
  const a = await lines(`https://www.pptvhd36.com/lotto/check?date=${date}`)
  const i = a.findIndex((s) => s.startsWith('งวดประจำวันที่') && iso(s) === date)
  if (i < 0) return null
  const part = a.slice(i)
  const p1 = part.find((s) => /^\d( \d){5}$/.test(s))?.replaceAll(' ', '')
  const r = { d: date, ...small(part, p1), p2: after(part, 'รางวัลที่ 2', 6), p3: after(part, 'รางวัลที่ 3', 6), p4: after(part, 'รางวัลที่ 4', 6), p5: after(part, 'รางวัลที่ 5', 6) }
  return p1 && [r.p2, r.p3, r.p4, r.p5].map((x) => x.length).join() === '5,10,50,100' ? r : null
}
async function pool(items, n, fn) {
  const queue = [...items]
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()) }))
}

const now = new Date()
const thisYear = now.getFullYear() + 543
const from = Number(process.argv[2]) || thisYear - (now.getMonth() === 0 ? 1 : 0)
const draws = new Map(JSON.parse(await readFile(FILE, 'utf8')).map((r) => [r.d, r]))
const warn = []

await pool(Array.from({ length: thisYear - from + 1 }, (_, i) => from + i), 3, async (y) => {
  try {
    const rows = await year(y)
    if (!rows.length) warn.push(`ปี ${y}: ไม่พบข้อมูล (ไทยรัฐมีตั้งแต่ปี 2558)`)
    for (const r of rows) draws.set(r.d, { ...draws.get(r.d), ...r })
  } catch (e) { warn.push(`ปี ${y}: ${e.message}`) }
})

const cutoff = new Date(now.getFullYear() - 2, now.getMonth(), now.getDate()).toISOString().slice(0, 10)
const key = (r) => [r.p1, [...r.f3].sort(), [...r.b3].sort(), r.b2].join()
// งวดที่ไม่มีในหน้าคลังของไทยรัฐ ระบุวันที่เพิ่มได้: node … 2569 2025-01-02
const want = new Set([...process.argv.slice(3), ...[...draws.values()].filter((r) => r.d >= cutoff && !r.p5).map((r) => r.d)])
await pool(want, 4, async (d) => {
  try {
    const r = await full(d)
    if (!r) return warn.push(`${d}: PPTV ยังไม่มีผลครบ`)
    const old = draws.get(d)
    if (old && key(old) !== key(r)) { draws.delete(d); return warn.push(`${d}: สองแหล่งไม่ตรงกัน ${key(old)} / ${key(r)}`) }
    if (!old) warn.push(`${d}: มีจาก PPTV แหล่งเดียว`)
    draws.set(d, r)
  } catch (e) { warn.push(`${d}: ${e.message}`) }
})

const out = [...draws.values()].sort((a, b) => (a.d < b.d ? 1 : -1))
await writeFile(FILE, `[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`)
console.log(`บันทึก ${out.length} งวด (${out.at(-1)?.d} ถึง ${out[0]?.d}) ครบทุกรางวัล ${out.filter((r) => r.p5).length} งวด`)
if (warn.length) console.log(warn.join('\n'))
