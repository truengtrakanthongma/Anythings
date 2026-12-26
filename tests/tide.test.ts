import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calibrate, clock, DAY, departureAt, extremes, fromInput, HOUR, levelAt, monthStart, series, spansAbove, startOfDay } from '../src/tide/engine.ts'
import { parseHeader } from '../src/tide/noaa.ts'

// ตารางน้ำเกาะมัตโพน พ.ศ. 2570 ของกรมอุทกศาสตร์
const OFFICIAL: [string, number][] = [
  ['2027-01-07T10:17', 2.9], ['2027-01-21T09:27', 3.01], ['2027-01-22T10:26', 3.07], ['2027-01-22T22:08', 0.95],
  ['2027-02-19T09:16', 2.78], ['2027-03-03T19:07', 1.11], ['2027-06-06T10:54', 0.55], ['2027-06-18T22:31', 2.32],
]

test('ระดับน้ำตรงกับตารางทางการภายใน 5 ซม.', () => {
  for (const [when, level] of OFFICIAL) {
    const got = levelAt(fromInput(when), null)
    assert.ok(Math.abs(got - level) <= 0.05, `${when}: ได้ ${got.toFixed(2)} ตาราง ${level}`)
  }
})

test('เวลาของรอบน้ำสูงมาก (เสี่ยงท่วม) ตรงกับตารางทางการภายใน 20 นาที', () => {
  const highs = extremes(series(fromInput('2027-01-01T00:00'), fromInput('2027-03-01T00:00'), null)).filter((x) => x.high)
  for (const [when] of OFFICIAL.filter(([, level]) => level > 2.6)) {
    const t = fromInput(when)
    const near = highs.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
    assert.ok(Math.abs(near.t - t) <= 20 * 60_000, `${when}: ได้ ${clock(near.t)}`)
  }
})

test('จุดสูงสุดและต่ำสุดสลับกันเสมอตลอดปี', () => {
  const x = extremes(series(Date.UTC(2027, 0, 1), Date.UTC(2028, 0, 1), null))
  assert.ok(x.length > 600)
  x.slice(1).forEach((e, i) => {
    assert.notEqual(e.high, x[i].high)
    assert.ok(e.t > x[i].t)
    assert.ok(e.high ? e.level > x[i].level : e.level < x[i].level)
  })
})

test('ช่วงน้ำเข้าโรงเรียน: เวลาเริ่ม จบ และจุดสูงสุด', () => {
  const pts = [0, 1, 2, 1, 0].map((level, i) => ({ t: i * HOUR, level }))
  assert.deepEqual(spansAbove(pts, 0.5), [{ start: 0.5 * HOUR, end: 3.5 * HOUR, peak: 2, peakT: 2 * HOUR, openStart: false, openEnd: false }])
  assert.deepEqual(spansAbove(pts, 3), [])
})

test('บันทึกหนึ่งครั้งคำนวณระดับน้ำเข้าได้ และรวมเวลาที่น้ำเดินทาง', () => {
  const t = Date.parse('2026-12-25T11:00:00+07:00')
  const cal = calibrate([{ id: 'a', t, depth: 10, note: '', wind: null }], 30)!
  assert.ok(Math.abs(cal.level - (levelAt(t - 30 * 60_000, null) - 0.1)) < 1e-9)
  assert.equal(calibrate([], 0), null)
})

test('ผลของลม: ในช่วงพยากรณ์ใช้ NOAA ไม่นับฤดูกาลซ้ำ พ้นช่วงแล้วกลับสู่ปกติ', () => {
  const s = { cycle: 0, points: [{ t: 0, level: 0.1 }, { t: HOUR, level: 0.3 }] }
  assert.ok(Math.abs(departureAt(HOUR / 2, s, 0) - 0.2) < 1e-9)
  assert.ok(Math.abs(departureAt(HOUR / 2, s, 0.2) - (0.2 - 0.51 * 0.2)) < 1e-9)
  assert.ok(Math.abs(departureAt(HOUR + DAY / 2, s, 0) - 0.15) < 1e-9)
  assert.equal(departureAt(HOUR + 2 * DAY, s, 0.05), 0)
  assert.equal(departureAt(-1, s, 0.05), 0)
})

test('วันเวลาเป็นเวลาไทยไม่ว่าเครื่องตั้งเขตเวลาใด', () => {
  const t = fromInput('2027-01-01T00:30')
  assert.equal(new Date(t).toISOString(), '2026-12-31T17:30:00.000Z')
  assert.equal(clock(t), '00:30')
  assert.equal(t - startOfDay(t), HOUR / 2)
  assert.equal(monthStart(t, -1), fromInput('2026-12-01T00:00'))
})

test('ไฟล์ที่ไม่ใช่ NetCDF classic ต้องไม่ถูกอ่านเป็นตัวเลข', () => {
  const hdf5 = new DataView(new Uint8Array([0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a]).buffer)
  assert.throws(() => parseHeader(hdf5))
})
