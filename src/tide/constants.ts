/**
 * ค่าคงที่ฮาร์มอนิกของสถานีเกาะมัตโพน (ชุมพร) 10°26'58"N 99°15'12"E
 * คำนวณย้อนกลับจากตารางน้ำทำนาย พ.ศ. 2570 ของกรมอุทกศาสตร์ กองทัพเรือ (800 รอบน้ำ)
 * ด้วย scripts/fit-tide-constants.mjs — คลาดจากตาราง 1.4 ซม. เมื่อทดสอบกับช่วงที่ไม่ได้ใช้คำนวณ
 * แอมพลิจูดเป็นเมตร เฟสเป็นองศาเทียบกรีนิช (UTC)
 */
export const TIDE_CONSTITUENTS = [
  { name: 'K1', amplitude: 0.4626, phase: 64.3 },
  { name: 'O1', amplitude: 0.3141, phase: 21.2 },
  { name: 'P1', amplitude: 0.1379, phase: 65.4 },
  { name: 'Q1', amplitude: 0.0610, phase: 9.9 },
  { name: 'J1', amplitude: 0.0170, phase: 125.9 },
  { name: 'OO1', amplitude: 0.0231, phase: 102.7 },
  { name: 'M1', amplitude: 0.0158, phase: 182.0 },
  { name: '2Q1', amplitude: 0.0109, phase: 324.7 },
  { name: 'RHO1', amplitude: 0.0109, phase: 354.9 },
  { name: 'S1', amplitude: 0.0054, phase: 212.3 },
  { name: 'M2', amplitude: 0.0990, phase: 109.0 },
  { name: 'S2', amplitude: 0.0777, phase: 174.7 },
  { name: 'N2', amplitude: 0.0112, phase: 76.9 },
  { name: 'K2', amplitude: 0.0318, phase: 171.6 },
  { name: 'NU2', amplitude: 0.0014, phase: 112.0 },
  { name: 'MU2', amplitude: 0.0042, phase: 188.3 },
  { name: 'L2', amplitude: 0.0063, phase: 89.6 },
  { name: 'T2', amplitude: 0.0049, phase: 117.0 },
  { name: 'MM', amplitude: 0.0064, phase: 333.8 },
  { name: 'MF', amplitude: 0.0189, phase: 235.6 },
  { name: 'MSF', amplitude: 0.0118, phase: 195.9 },
  { name: 'SO1', amplitude: 0.0105, phase: 262.0 },
  { name: 'PI1', amplitude: 0.0081, phase: 52.9 },
  { name: 'PHI1', amplitude: 0.0093, phase: 50.1 },
  { name: 'M3', amplitude: 0.0037, phase: 159.3 },
  { name: 'MK3', amplitude: 0.0026, phase: 263.3 },
  { name: '2MK3', amplitude: 0.0046, phase: 196.0 },
  { name: 'SK3', amplitude: 0.0024, phase: 202.5 },
  { name: 'SO3', amplitude: 0.0029, phase: 155.1 },
  { name: 'M4', amplitude: 0.0077, phase: 58.7 },
  { name: 'MS4', amplitude: 0.0104, phase: 89.9 },
  { name: 'MN4', amplitude: 0.0023, phase: 41.0 },
  { name: 'S4', amplitude: 0.0032, phase: 135.8 },
  { name: 'MK4', amplitude: 0.0035, phase: 146.9 },
  { name: 'M6', amplitude: 0.0007, phase: 228.7 },
]

/** ระดับทะเลตามฤดูกาล สูงสุดช่วง ธ.ค.–ม.ค. */
export const SEASONAL_CONSTITUENTS = [
  { name: 'SA', amplitude: 0.3036, phase: 279.8 },
  { name: 'SSA', amplitude: 0.0496, phase: 135.4 },
]

/** ระดับทะเลปานกลาง เหนือระดับน้ำลงต่ำที่สุด (ศูนย์ของตารางน้ำกรมอุทกศาสตร์) */
export const MEAN_LEVEL = 1.663

/**
 * แบบจำลอง NOAA มีผลของลมมรสุมตามฤดูกาลอยู่แล้วส่วนหนึ่ง (ถดถอยกับช่วง ส.ค.–ธ.ค. 2569 ที่จุดนี้ได้ 0.51)
 * ต้องหักออกก่อนบวกกับค่าฤดูกาลข้างบน ไม่อย่างนั้นจะนับซ้ำ
 */
export const NOAA_SEASONAL_SHARE = 0.51

/** จุดคำนวณของ NOAA STOFS-2D-Global ที่ใช้ดึงผลของลมและความกดอากาศ (ห่างเกาะมัตโพนประมาณ 1.5 กม.) */
export const STOFS_NODE = { index: 1585972, lon: 99.2613, lat: 10.4577 }

export const SCHOOL_NAME = 'โรงเรียนบ้านหัวถนน'
