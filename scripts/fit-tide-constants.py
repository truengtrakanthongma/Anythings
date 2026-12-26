"""สร้างค่าคงที่ใน src/tide/constants.ts (ใช้เวลาประมาณ 1 นาที)

    pip install numpy utide && python3 scripts/fit-tide-constants.py

1. อ่านน้ำขึ้นน้ำลงรายชั่วโมงจาก NOAA STOFS-2D-Global (ไฟล์ fields.htp.nc) ที่จุดหน้าชุมพรและเกาะหลัก
2. วิเคราะห์ฮาร์มอนิกทั้งสองจุด
3. คูณค่าที่ชุมพรด้วยอัตราส่วน ตรวจวัดจริง ÷ แบบจำลอง ของเกาะหลัก
"""
import cmath, datetime as dt, math, struct, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, utide

URL = 'https://noaa-gestofs-pds.s3.amazonaws.com/stofs_2d_glo.%s/stofs_2d_glo.t00z.fields.htp.nc'
CHUMPHON, KO_LAK = 1585972, 1597304  # ลำดับจุดในโครงข่ายของแบบจำลอง
FIRST, WEEKS = dt.date(2026, 8, 16), 19  # ก่อนวันนี้ไฟล์เป็นแบบบีบอัด อ่านทีละจุดไม่ได้
# ตำแหน่งในไฟล์ (NetCDF classic ไม่บีบอัด หัวไฟล์เหมือนกันทุกวัน)
TIME, ZETA, RECORD, HOURS = 605748500, 605748508, 102280040, 186
EPOCH = dt.datetime(2026, 5, 26, 12, tzinfo=dt.timezone.utc).timestamp()

# ค่าตรวจวัดจริงที่เกาะหลัก 2549–2568: TICON-4 (UHSLC 328) ผ่าน @neaps/tide-database, CC BY 4.0
OBSERVED = {
    'K1': (.50633, 61.05), 'O1': (.33700, 19.50), 'P1': (.15282, 60.37), 'Q1': (.06466, 1.72),
    'M2': (.06199, 294.44), 'S2': (.01474, 344.28), 'N2': (.01256, 266.07), 'K2': (.00727, 317.82),
    'J1': (.02134, 109.27), 'OO1': (.02604, 97.66), '2Q1': (.00839, 345.13), 'RHO1': (.01319, 359.52),
}
MODELLED = ['K1', 'O1', 'P1', 'Q1', 'M2', 'S2', 'N2', 'K2']
INFERRED = {'J1': 'K1', 'OO1': 'K1', '2Q1': 'O1', 'RHO1': 'O1'}


def f64(url, at):
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={'Range': f'bytes={at}-{at + 7}'})
            return struct.unpack('>d', urllib.request.urlopen(req, timeout=60).read())[0]
        except OSError:
            if attempt == 4:
                raise
            time.sleep(1 + attempt)


def fit(node, lat, pool):
    urls = [URL % (FIRST + dt.timedelta(7 * i)).strftime('%Y%m%d') for i in range(WEEKS)]
    starts = list(pool.map(lambda u: f64(u, TIME), urls))
    jobs = [(u, s, i) for u, s in zip(urls, starts) for i in range(HOURS)]
    values = pool.map(lambda j: f64(j[0], ZETA + j[2] * RECORD + node * 8), jobs)
    by_time = {EPOCH + s + i * 3600: z for (_, s, i), z in zip(jobs, values)}
    t = np.array(sorted(by_time))
    c = utide.solve((t * 1e9).astype('datetime64[ns]'), np.array([by_time[k] for k in t]), lat=lat,
                    constit=MODELLED, trend=False, conf_int='none', method='ols', verbose=False)
    return {n: vec(a, g) for n, a, g in zip(c.name, c.A, c.g)}


def vec(amplitude, phase):
    return amplitude * cmath.exp(-1j * math.radians(phase))


with ThreadPoolExecutor(64) as pool:
    chumphon, ko_lak = fit(CHUMPHON, 10.4577, pool), fit(KO_LAK, 11.7878, pool)
obs = {n: vec(*v) for n, v in OBSERVED.items()}
out = {n: chumphon[n] * obs[n] / ko_lak[n] for n in MODELLED}
out |= {n: obs[n] * out[ref] / obs[ref] for n, ref in INFERRED.items()}
for n, z in out.items():
    print(f"  {{ name: '{n}', amplitude: {abs(z):.4f}, phase: {-math.degrees(cmath.phase(z)) % 360:.1f} }},")
