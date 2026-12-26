import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calibrate, clock, DAY, extraAt, extremes, fromInput, HOUR, monthStart, series, spansAbove, startOfDay, tideAt } from '../src/tide/engine.ts'
import { parseHeader } from '../src/tide/noaa.ts'

test('น้ำขึ้นน้ำลงตรงกับ UTide (Python) ที่ใช้ค่าคงที่ชุดเดียวกัน ภายใน 2 ซม.', () => {
  const ref: [string, number][] = [
    ['2026-12-25T04:00Z', 0.976], ['2026-12-26T16:00Z', -1.073], ['2027-03-09T20:00Z', 0.041],
    ['2027-06-20T17:00Z', 0.786], ['2027-09-14T03:00Z', -0.483],
  ]
  for (const [t, v] of ref) assert.ok(Math.abs(tideAt(Date.parse(t)) - v) < 0.02, `${t}: ${tideAt(Date.parse(t))} ≠ ${v}`)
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
  const cal = calibrate([{ id: 'a', t, depth: 10, note: '', extra: 0.2 }], 30)!
  assert.ok(Math.abs(cal.level - (tideAt(t - 30 * 60_000) + 0.2 - 0.1)) < 1e-9)
  assert.equal(calibrate([], 0), null)
})

test('ผลของลม: ในช่วงพยากรณ์ใช้ NOAA พ้นช่วงแล้วเปลี่ยนไปใช้ค่าฤดูกาล', () => {
  const s = { cycle: 0, points: [{ t: 0, level: 0.1 }, { t: HOUR, level: 0.3 }] }
  assert.ok(Math.abs(extraAt(HOUR / 2, s, 0) - 0.2) < 1e-9)
  assert.ok(Math.abs(extraAt(HOUR + DAY / 2, s, 0) - 0.15) < 1e-9)
  assert.equal(extraAt(HOUR + 2 * DAY, s, 0.05), 0.05)
  assert.equal(extraAt(-1, s, 0.05), 0.05)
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
