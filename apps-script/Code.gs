/**
 * ระบบหลังบ้านของ "พากย์เสียง (Voice-over Studio)" — Google Apps Script
 *
 * หน้าที่:
 *  - ตรวจอีเมล/รหัสผ่านนักเรียนจาก Sheet นี้ (ทุกแท็บที่ไม่ได้ขึ้นต้นด้วย AI_)
 *  - เข้าสู่ระบบครู (ชื่อผู้ใช้/รหัสผ่านเก็บใน Script Properties)
 *  - เก็บ Gemini API key ไว้ฝั่งเซิร์ฟเวอร์ แล้วสร้างเสียงแทนเบราว์เซอร์ (key ไม่เคยถูกส่งไปที่เว็บ)
 *  - บันทึกการใช้งานทุกครั้งลงแท็บ AI_Log (ใคร / กี่ตัวอักษร / โมเดลอะไร)
 *  - นับโควตาส่วนกลางแบบ real-time ต่อ key ต่อโมเดล
 *
 * ไม่มีรหัสผ่านหรือ key อยู่ในไฟล์นี้ — ตั้งค่าครั้งแรกด้วยฟังก์ชัน setupVoiceOver() ในไฟล์ Setup.gs
 * วิธีติดตั้งดู README.md หัวข้อ "ระบบหลังบ้าน (Google Apps Script)"
 */

/* ===================== การตั้งค่า ===================== */

/** แถวแรกที่มีข้อมูลนักเรียน และตำแหน่งคอลัมน์ (เริ่มที่ 1 = คอลัมน์ A) */
const STUDENT_FIRST_ROW = 7
const COL_NO = 1 // A: เลขที่
const COL_PREFIX = 2 // B: คำนำหน้า
const COL_NAME = 3 // C: ชื่อ-สกุล
const COL_EMAIL = 4 // D: อีเมล
const COL_PASSWORD = 5 // E: รหัสผ่าน

const LOG_SHEET = 'AI_Log'
/** Google รีเซ็ตโควตารายวันตอนเที่ยงคืนเวลาแปซิฟิก */
const QUOTA_TZ = 'America/Los_Angeles'
const SESSION_HOURS = 12
/**
 * ลิมิตต่อวันต่อ key ต่อโมเดลที่ใช้คำนวณเปอร์เซ็นต์ — Google แจ้งว่า key ฟรีได้ 10 ครั้ง/วัน/โมเดล
 * ครูแก้ในแดชบอร์ดได้ และระบบจะใช้ค่าจริงที่ Google แจ้งมาเมื่อเจอโควตาหมด
 */
const DEFAULT_DAILY_LIMIT = 10
const MAX_TEXT = 2500
const MAX_STYLE = 600
const LOGIN_MAX_FAILS = 5
const LOGIN_LOCK_SECONDS = 600
const API = 'https://generativelanguage.googleapis.com/v1beta'

/* ===================== จุดรับคำขอ ===================== */

function doGet() {
  return json_({ ok: true, service: 'voice-over-backend', version: 1 })
}

function doPost(e) {
  let req
  try {
    req = JSON.parse(e.postData.contents)
  } catch (err) {
    return json_(fail_('BAD_REQUEST', 'คำขอไม่ถูกต้อง'))
  }
  const handler = ACTIONS_[req && req.action]
  if (!handler) return json_(fail_('BAD_REQUEST', 'ไม่รู้จักคำสั่งนี้'))
  try {
    return json_(handler(req))
  } catch (err) {
    if (err && err.apiBody) return json_(err.apiBody)
    console.error(err && err.stack ? err.stack : err)
    return json_(fail_('SERVER', 'ระบบหลังบ้านขัดข้อง กรุณาลองใหม่'))
  }
}

const ACTIONS_ = {
  login: actionLogin_,
  teacherLogin: actionTeacherLogin_,
  models: actionModels_,
  tts: actionTts_,
  quota: actionQuota_,
  teacherData: actionTeacherData_,
  setLimit: actionSetLimit_,
}

/* ===================== เข้าสู่ระบบ ===================== */

function actionLogin_(req) {
  const email = String(req.email || '').trim().toLowerCase()
  const password = String(req.password || '').trim()
  if (!email || !password) throw apiError_('LOGIN', 'กรุณากรอกอีเมลและรหัสผ่าน')
  checkLoginLock_('s:' + email)
  const student = findStudent_(email)
  if (!student || student.password !== password) {
    recordLoginFail_('s:' + email)
    throw apiError_('LOGIN', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง')
  }
  clearLoginFails_('s:' + email)
  const user = { role: 'student', email: email, name: student.name, cls: student.cls }
  return { ok: true, token: signToken_(user), user: user }
}

function actionTeacherLogin_(req) {
  const username = String(req.username || '').trim()
  const password = String(req.password || '').trim()
  const props = PropertiesService.getScriptProperties()
  const expectedUser = props.getProperty('TEACHER_USER')
  const expectedHash = props.getProperty('TEACHER_PASS_SHA256')
  if (!expectedUser || !expectedHash) throw apiError_('SETUP', 'ยังไม่ได้ตั้งค่าบัญชีครู (รัน setupVoiceOver ใน Apps Script)')
  checkLoginLock_('t:' + username.toLowerCase())
  if (username.toLowerCase() !== expectedUser.toLowerCase() || sha256Hex_(password) !== expectedHash) {
    recordLoginFail_('t:' + username.toLowerCase())
    throw apiError_('LOGIN', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
  }
  clearLoginFails_('t:' + username.toLowerCase())
  const user = { role: 'teacher', email: 'teacher', name: 'ครู (' + expectedUser + ')', cls: '' }
  return { ok: true, token: signToken_(user), user: user }
}

/** อีเมล → ชื่อและชั้น ของนักเรียนทุกคน (ใช้แสดงในแดชบอร์ดครู) */
function studentRoster_() {
  const roster = { teacher: { name: 'ครู (' + (PropertiesService.getScriptProperties().getProperty('TEACHER_USER') || '') + ')', cls: '' } }
  SpreadsheetApp.getActiveSpreadsheet()
    .getSheets()
    .forEach(function (sheet) {
      if (/^AI_/i.test(sheet.getName())) return
      const last = sheet.getLastRow()
      if (last < STUDENT_FIRST_ROW) return
      const width = Math.max(COL_PREFIX, COL_NAME, COL_EMAIL)
      sheet
        .getRange(STUDENT_FIRST_ROW, 1, last - STUDENT_FIRST_ROW + 1, width)
        .getDisplayValues()
        .forEach(function (row) {
          const email = String(row[COL_EMAIL - 1]).trim().toLowerCase()
          if (email.indexOf('@') < 0) return
          roster[email] = { name: (String(row[COL_PREFIX - 1]).trim() + ' ' + String(row[COL_NAME - 1]).trim()).trim(), cls: sheet.getName() }
        })
    })
  return roster
}

/** หาข้อมูลนักเรียนจากอีเมล ในทุกแท็บที่ไม่ได้ขึ้นต้นด้วย AI_ */
function findStudent_(email) {
  const sheets = SpreadsheetApp.getActiveSpreadsheet().getSheets()
  for (let s = 0; s < sheets.length; s++) {
    const sheet = sheets[s]
    if (/^AI_/i.test(sheet.getName())) continue
    const last = sheet.getLastRow()
    if (last < STUDENT_FIRST_ROW) continue
    const width = Math.max(COL_NO, COL_PREFIX, COL_NAME, COL_EMAIL, COL_PASSWORD)
    const rows = sheet.getRange(STUDENT_FIRST_ROW, 1, last - STUDENT_FIRST_ROW + 1, width).getDisplayValues()
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      if (String(row[COL_EMAIL - 1]).trim().toLowerCase() !== email) continue
      return {
        name: (String(row[COL_PREFIX - 1]).trim() + ' ' + String(row[COL_NAME - 1]).trim()).trim(),
        cls: sheet.getName(),
        password: String(row[COL_PASSWORD - 1]).trim(),
      }
    }
  }
  return null
}

function checkLoginLock_(id) {
  const fails = Number(CacheService.getScriptCache().get('fail:' + id) || 0)
  if (fails >= LOGIN_MAX_FAILS)
    throw apiError_('LOCKED', 'ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ ' + Math.round(LOGIN_LOCK_SECONDS / 60) + ' นาทีแล้วลองใหม่')
}

function recordLoginFail_(id) {
  const cache = CacheService.getScriptCache()
  const fails = Number(cache.get('fail:' + id) || 0) + 1
  cache.put('fail:' + id, String(fails), LOGIN_LOCK_SECONDS)
}

function clearLoginFails_(id) {
  CacheService.getScriptCache().remove('fail:' + id)
}

/* ===================== Token (ลงลายเซ็น HMAC) ===================== */

function tokenSecret_() {
  const props = PropertiesService.getScriptProperties()
  let secret = props.getProperty('TOKEN_SECRET')
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid()
    props.setProperty('TOKEN_SECRET', secret)
  }
  return secret
}

function b64url_(data) {
  // ข้อความต้องเข้ารหัสเป็น UTF-8 เอง — ถ้าไม่ระบุ Apps Script จะทำให้ตัวอักษรไทยกลายเป็น "?"
  const encoded = typeof data === 'string' ? Utilities.base64EncodeWebSafe(data, Utilities.Charset.UTF_8) : Utilities.base64EncodeWebSafe(data)
  return encoded.replace(/=+$/, '')
}

function signToken_(user) {
  const payload = { r: user.role, e: user.email, n: user.name, c: user.cls, x: Date.now() + SESSION_HOURS * 3600 * 1000 }
  const body = b64url_(JSON.stringify(payload))
  const sig = b64url_(Utilities.computeHmacSha256Signature(body, tokenSecret_()))
  return body + '.' + sig
}

function verifyToken_(token, role) {
  const parts = String(token || '').split('.')
  if (parts.length !== 2) throw apiError_('AUTH', 'กรุณาเข้าสู่ระบบใหม่')
  const expected = b64url_(Utilities.computeHmacSha256Signature(parts[0], tokenSecret_()))
  if (expected !== parts[1]) throw apiError_('AUTH', 'กรุณาเข้าสู่ระบบใหม่')
  let p
  try {
    const padded = parts[0] + '==='.slice((parts[0].length + 3) % 4)
    p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8'))
  } catch (err) {
    throw apiError_('AUTH', 'กรุณาเข้าสู่ระบบใหม่')
  }
  if (!p.x || p.x < Date.now()) throw apiError_('AUTH', 'หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่')
  if (role && p.r !== role) throw apiError_('FORBIDDEN', 'ไม่มีสิทธิ์ใช้งานส่วนนี้')
  return { role: p.r, email: p.e, name: p.n, cls: p.c }
}

/* ===================== Gemini ===================== */

function getKeys_() {
  try {
    const keys = JSON.parse(PropertiesService.getScriptProperties().getProperty('GEMINI_KEYS') || '[]')
    return Array.isArray(keys) ? keys.filter(function (k) { return typeof k === 'string' && k.trim() }) : []
  } catch (err) {
    return []
  }
}

/** รหัสอ้างอิง key แบบสั้น (ไม่เปิดเผยตัว key) */
function keyId_(key) {
  return sha256Hex_(key).slice(0, 10)
}

function actionModels_(req) {
  verifyToken_(req.token)
  const cached = CacheService.getScriptCache().get('models')
  if (cached) return { ok: true, models: JSON.parse(cached) }
  return { ok: true, models: fetchModels_() }
}

function fetchModels_() {
  const cache = CacheService.getScriptCache()
  const keys = getKeys_()
  if (!keys.length) throw apiError_('NOKEY', 'ครูยังไม่ได้ตั้งค่า API key ในระบบหลังบ้าน')
  let lastMessage = ''
  for (let i = 0; i < keys.length; i++) {
    const res = UrlFetchApp.fetch(API + '/models?pageSize=1000', {
      headers: { 'x-goog-api-key': keys[i] },
      muteHttpExceptions: true,
    })
    const body = parseJson_(res.getContentText())
    if (res.getResponseCode() !== 200) {
      lastMessage = (body.error && body.error.message) || 'HTTP ' + res.getResponseCode()
      continue
    }
    const models = (body.models || [])
      .filter(function (m) {
        return /tts/i.test(m.name) && (m.supportedGenerationMethods || ['generateContent']).indexOf('generateContent') >= 0
      })
      .map(function (m) {
        const id = String(m.name).replace(/^models\//, '')
        return { id: id, label: m.displayName || id }
      })
    const score = function (m) {
      return (/flash/i.test(m.id) ? 2 : 0) + (/pro/i.test(m.id) ? -1 : 0)
    }
    models.sort(function (a, b) {
      return score(b) - score(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
    })
    cache.put('models', JSON.stringify(models), 6 * 3600)
    return models
  }
  throw apiError_('GEMINI', 'โหลดรายชื่อโมเดลไม่ได้: ' + lastMessage)
}

function actionTts_(req) {
  const user = verifyToken_(req.token)
  const text = String(req.text || '').trim()
  if (!text) throw apiError_('BAD_REQUEST', 'ไม่มีข้อความ')
  if (text.length > MAX_TEXT) throw apiError_('BAD_REQUEST', 'ข้อความยาวเกินไป (สูงสุด ' + MAX_TEXT + ' ตัวอักษรต่อครั้ง)')
  const style = String(req.style || '').trim().slice(0, MAX_STYLE)
  const voice = /^[A-Za-z]{2,20}$/.test(String(req.voice)) ? String(req.voice) : 'Kore'
  const preferred = String(req.model || '')
  if (!/^[a-z0-9.\-]+$/i.test(preferred) || !/tts/i.test(preferred)) throw apiError_('BAD_REQUEST', 'โมเดลไม่ถูกต้อง')
  const keys = getKeys_()
  if (!keys.length) throw apiError_('NOKEY', 'ครูยังไม่ได้ตั้งค่า API key ในระบบหลังบ้าน')

  // โควตาฟรีแยกตาม "โมเดล" — ถ้าเปิดสลับอัตโนมัติ เมื่อโมเดลแรกหมดทุก key จะลองโมเดลถัดไป
  const models = [preferred]
  if (req.autoModel)
    ttsModelIds_().forEach(function (m) {
      if (models.indexOf(m) < 0) models.push(m)
    })
  // แยก "บันทึกผู้กำกับ" กับ "บทพูด" ให้ชัด — ถ้าใช้แค่ "สไตล์:\nข้อความ" โมเดลมักอ่านคำสั่งออกเสียงไปด้วย
  // (เว็บส่งบล็อก ### DIRECTOR'S NOTES ... ### TRANSCRIPT มาเอง ถ้าไม่ใช่ก็ห่อให้ในรูปแบบเดียวกัน)
  const notes = /^###/.test(style)
    ? style
    : "### DIRECTOR'S NOTES\nStyle: " + (style || 'natural, clear and friendly') +
      '.\nSpeak only the transcript below. Never say these notes out loud.\n\n### TRANSCRIPT'
  const prompt = notes + ':\n' + text
  const usage = loadUsage_()
  const keyItems = keys.map(function (k, i) {
    return { key: k, index: i, id: keyId_(k) }
  })

  let rateWait = null
  let dailyCount = 0
  let lastMessage = ''
  for (let m = 0; m < models.length; m++) {
    const model = models[m]
    for (let i = 0; i < keyItems.length; i++) {
      const item = keyItems[i]
      // ข้าม key ที่รู้แล้วว่าโมเดลนี้หมดโควตาวันนี้ (ไม่เปลืองเวลาเรียกซ้ำ)
      if (isExhausted_(usage, item.id, model)) {
        dailyCount++
        continue
      }
      const result = callGemini_(item.key, model, voice, prompt)
      if (result.ok) {
        const quota = recordSuccess_(user, item, model, voice, text.length)
        return { ok: true, audio: result.audio, model: model, keyLabel: 'Key ' + (item.index + 1), quota: quota }
      }
      lastMessage = result.message
      if (result.kind === 'DAILY') {
        markExhausted_(item.id, model, result.limit)
        dailyCount++
      } else if (result.kind === 'RATE') {
        rateWait = rateWait === null ? result.retryAfter : Math.min(rateWait, result.retryAfter)
      } else if (result.kind === 'OTHER') {
        // โมเดลนี้ใช้กับคำขอนี้ไม่ได้ (เช่น ไม่รองรับเสียงนี้) → ลองโมเดลถัดไป หรือแจ้งข้อผิดพลาดถ้าไม่ได้เปิดสลับโมเดล
        if (!req.autoModel) throw apiError_('GEMINI', result.message)
        break
      }
    }
  }
  if (rateWait !== null)
    throw apiError_('RATE', 'ส่งคำขอถี่เกินโควตาฟรี ต้องรอ ' + rateWait + ' วินาที', { retryAfter: rateWait })
  if (dailyCount > 0)
    throw apiError_(
      'DAILY',
      'โควตาฟรีของวันนี้หมดแล้ว' + (req.autoModel ? 'ทุกโมเดล' : 'ของโมเดลนี้') + 'ทุก key — ใช้ได้อีกครั้งเวลา ' + resetTimeText_() + ' น.' +
        (req.autoModel ? '' : ' (ลองเลือก "อัตโนมัติ" เพื่อใช้โมเดลอื่น)'),
      { quota: quotaSummary_(user) },
    )
  throw apiError_('GEMINI', 'สร้างเสียงไม่สำเร็จ: ' + lastMessage)
}

/** รายชื่อโมเดล TTS เรียงตามที่แนะนำ (จาก cache หรือโหลดใหม่) */
function ttsModelIds_() {
  let models = parseJson_(CacheService.getScriptCache().get('models'))
  if (!models) {
    try {
      models = fetchModels_()
    } catch (err) {
      models = []
    }
  }
  return models.map(function (m) {
    return m.id
  })
}

function callGemini_(key, model, voice, prompt) {
  const res = UrlFetchApp.fetch(API + '/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      },
    }),
    muteHttpExceptions: true,
  })
  const code = res.getResponseCode()
  const body = parseJson_(res.getContentText())
  if (code === 200) {
    const candidate = (body.candidates || [])[0] || {}
    const parts = (candidate.content && candidate.content.parts) || []
    const audio = parts
      .map(function (p) {
        return p.inlineData
      })
      .filter(function (d) {
        return d && d.data
      })
      .map(function (d) {
        return { mimeType: d.mimeType || '', data: d.data }
      })
    if (!audio.length) return { ok: false, kind: 'OTHER', message: 'AI ไม่ได้ส่งเสียงกลับมา — ลองปรับข้อความหรือสไตล์ใหม่' }
    return { ok: true, audio: audio }
  }
  const err = body.error || {}
  const details = err.details || []
  const message = err.message || 'HTTP ' + code
  const reason = details
    .map(function (d) {
      return d.reason || ''
    })
    .join(' ')
  if (/API_KEY_INVALID/.test(reason) || /api key not valid|api key expired/i.test(message))
    return { ok: false, kind: 'INVALID', message: message }
  if (code === 429) {
    let perDay = null
    details.forEach(function (d) {
      ;(d.violations || []).forEach(function (v) {
        if (/day/i.test(v.quotaId || '')) perDay = v
      })
    })
    // Google บอกลิมิตจริงมาใน quotaValue (ถ้ามี) — ใช้คำนวณเปอร์เซ็นต์ให้ตรง
    if (perDay) return { ok: false, kind: 'DAILY', limit: Number(perDay.quotaValue) || 0, message: message }
    const retry = details.filter(function (d) {
      return d.retryDelay
    })[0]
    return { ok: false, kind: 'RATE', retryAfter: retry ? Math.ceil(parseFloat(retry.retryDelay)) : 30, message: message }
  }
  if (code >= 500) return { ok: false, kind: 'RATE', retryAfter: 5, message: message }
  return { ok: false, kind: 'OTHER', message: message }
}

/* ===================== โควตาและสถิติ ===================== */

function quotaDay_(date) {
  return Utilities.formatDate(date || new Date(), QUOTA_TZ, 'yyyy-MM-dd')
}

function nextReset_() {
  const now = new Date()
  const hms = Utilities.formatDate(now, QUOTA_TZ, 'HH:mm:ss').split(':').map(Number)
  return new Date(now.getTime() + (86400 - (hms[0] * 3600 + hms[1] * 60 + hms[2])) * 1000)
}

function resetTimeText_() {
  return Utilities.formatDate(nextReset_(), 'Asia/Bangkok', 'HH:mm')
}

function loadUsage_() {
  const today = quotaDay_()
  const u = parseJson_(PropertiesService.getScriptProperties().getProperty('USAGE'))
  if (u && u.day === today) return u
  return { day: today, keys: {}, students: {}, models: {} }
}

function saveUsage_(u) {
  PropertiesService.getScriptProperties().setProperty('USAGE', JSON.stringify(u))
}

function loadLimits_() {
  return parseJson_(PropertiesService.getScriptProperties().getProperty('LIMITS')) || {}
}

function isExhausted_(usage, id, model) {
  const k = usage.keys[id + '|' + model]
  return k && k.exhausted ? 1 : 0
}

function withLock_(fn) {
  const lock = LockService.getScriptLock()
  lock.waitLock(15000)
  try {
    return fn()
  } finally {
    lock.releaseLock()
  }
}

function recordSuccess_(user, item, model, voice, chars) {
  withLock_(function () {
    const u = loadUsage_()
    const slot = u.keys[item.id + '|' + model] || { used: 0, exhausted: false }
    slot.used++
    slot.exhausted = false
    u.keys[item.id + '|' + model] = slot
    u.models[model] = true
    const me = u.students[user.email] || { count: 0, chars: 0 }
    me.count++
    me.chars += chars
    u.students[user.email] = me
    saveUsage_(u)
  })
  logSheet_().appendRow([new Date(), user.email, user.name, user.cls, model, voice, chars, 'Key ' + (item.index + 1)])
  return quotaSummary_(user)
}

function markExhausted_(id, model, googleLimit) {
  withLock_(function () {
    const u = loadUsage_()
    const slot = u.keys[id + '|' + model] || { used: 0, exhausted: false }
    slot.exhausted = true
    u.keys[id + '|' + model] = slot
    u.models[model] = true
    saveUsage_(u)
    // เรียนรู้ลิมิตจริง: ถ้าหมดโควตาตอนใช้ไป n ครั้ง ใช้ n เป็นลิมิต (เฉพาะเมื่อครูไม่ได้ตั้งเอง,
    // ใช้ไปแล้วอย่างน้อย 5 ครั้ง และเก็บค่าสูงสุดที่เคยเห็น — key ที่ถูกใช้นอกระบบจะได้ไม่ดึงลิมิตให้ต่ำเกินจริง)
    const limits = loadLimits_()
    const current = limits[model]
    if (googleLimit > 0 && (!current || current.source !== 'teacher')) {
      limits[model] = { limit: googleLimit, source: 'google' }
      PropertiesService.getScriptProperties().setProperty('LIMITS', JSON.stringify(limits))
      return
    }
    const learnable = !current || current.source === 'default' || (current.source === 'learned' && slot.used > current.limit)
    if (slot.used >= 5 && learnable) {
      limits[model] = { limit: slot.used, source: 'learned' }
      PropertiesService.getScriptProperties().setProperty('LIMITS', JSON.stringify(limits))
    }
  })
}

function limitFor_(limits, model) {
  const l = limits[model]
  return l && l.limit > 0 ? l : { limit: DEFAULT_DAILY_LIMIT, source: 'default' }
}

/** สรุปโควตาส่วนกลาง (ทุกคนเห็นเหมือนกัน) + การใช้งานของผู้ใช้คนนี้วันนี้ */
function quotaSummary_(user) {
  const u = loadUsage_()
  const limits = loadLimits_()
  const keys = getKeys_()
  const cachedModels = parseJson_(CacheService.getScriptCache().get('models')) || []
  const modelIds = cachedModels.map(function (m) {
    return m.id
  })
  Object.keys(u.models).forEach(function (m) {
    if (modelIds.indexOf(m) < 0) modelIds.push(m)
  })
  const models = modelIds.map(function (model) {
    const l = limitFor_(limits, model)
    const perKey = keys.map(function (k, i) {
      const slot = u.keys[keyId_(k) + '|' + model] || { used: 0, exhausted: false }
      const pct = slot.exhausted ? 100 : Math.min(100, Math.round((slot.used / l.limit) * 100))
      return { label: 'Key ' + (i + 1), used: slot.used, exhausted: !!slot.exhausted, pct: pct }
    })
    const total = perKey.reduce(function (n, k) {
      return n + k.pct
    }, 0)
    return {
      model: model,
      limit: l.limit,
      limitSource: l.source,
      keys: perKey,
      pct: perKey.length ? Math.round(total / perKey.length) : 0,
    }
  })
  // โควตารวมทุกโมเดลทุก key: key ที่หมดแล้วนับเท่าที่ใช้ได้จริง (โมเดลที่ไม่มีโควตาฟรีจะเป็น 0)
  let capacity = 0
  let remaining = 0
  models.forEach(function (m) {
    m.keys.forEach(function (k) {
      capacity += k.exhausted ? k.used : m.limit
      remaining += k.exhausted ? 0 : Math.max(0, m.limit - k.used)
    })
  })
  const total = { capacity: capacity, remaining: remaining, pct: capacity ? Math.round(((capacity - remaining) / capacity) * 100) : 0 }
  const me = (user && u.students[user.email]) || { count: 0, chars: 0 }
  return { day: u.day, resetAt: nextReset_().toISOString(), models: models, total: total, me: me }
}

function actionQuota_(req) {
  const user = verifyToken_(req.token)
  return { ok: true, quota: quotaSummary_(user) }
}

/* ===================== ส่วนครู ===================== */

function actionTeacherData_(req) {
  verifyToken_(req.token, 'teacher')
  const sheet = logSheet_()
  const last = sheet.getLastRow()
  const rows = last > 1 ? sheet.getRange(2, 1, last - 1, 8).getValues() : []
  const today = quotaDay_()
  const students = {}
  // ชื่อ/ชั้นล่าสุดจาก Sheet รายชื่อ (แถวเก่าใน AI_Log อาจบันทึกชื่อไทยเป็น "???" จากบัคเวอร์ชันก่อน)
  const roster = studentRoster_()
  const nameOf = function (r) {
    const info = roster[String(r[1]).trim().toLowerCase()]
    return info ? info : { name: String(r[2]), cls: String(r[3]) }
  }
  rows.forEach(function (r) {
    const email = String(r[1])
    const who = nameOf(r)
    const s = students[email] || {
      email: email,
      name: who.name,
      cls: who.cls,
      count: 0,
      chars: 0,
      todayCount: 0,
      todayChars: 0,
      models: {},
      lastUsed: '',
    }
    const when = r[0] instanceof Date ? r[0] : new Date(r[0])
    s.count++
    s.chars += Number(r[6]) || 0
    if (quotaDay_(when) === today) {
      s.todayCount++
      s.todayChars += Number(r[6]) || 0
    }
    s.models[String(r[4])] = (s.models[String(r[4])] || 0) + 1
    s.lastUsed = when.toISOString()
    students[email] = s
  })
  const recent = rows
    .slice(-40)
    .reverse()
    .map(function (r) {
      const when = r[0] instanceof Date ? r[0] : new Date(r[0])
      const who = nameOf(r)
      return { time: when.toISOString(), email: String(r[1]), name: who.name, cls: who.cls, model: String(r[4]), voice: String(r[5]), chars: Number(r[6]) || 0, key: String(r[7]) }
    })
  return {
    ok: true,
    quota: quotaSummary_(null),
    keyCount: getKeys_().length,
    students: Object.keys(students)
      .map(function (k) {
        return students[k]
      })
      .sort(function (a, b) {
        return a.lastUsed < b.lastUsed ? 1 : -1
      }),
    recent: recent,
  }
}

function actionSetLimit_(req) {
  verifyToken_(req.token, 'teacher')
  const model = String(req.model || '')
  const limit = Math.floor(Number(req.limit))
  if (!model) throw apiError_('BAD_REQUEST', 'ไม่ได้ระบุโมเดล')
  withLock_(function () {
    const limits = loadLimits_()
    if (limit > 0) limits[model] = { limit: limit, source: 'teacher' }
    else delete limits[model]
    PropertiesService.getScriptProperties().setProperty('LIMITS', JSON.stringify(limits))
  })
  return { ok: true, quota: quotaSummary_(null) }
}

/* ===================== ตั้งค่าครั้งแรก / ตรวจระบบ ===================== */

/**
 * เรียกจาก Setup.gs ครั้งเดียว: บันทึก key และบัญชีครูไว้ใน Script Properties (ไม่อยู่ในโค้ดหรือใน Sheet)
 * เรียกซ้ำได้เมื่อต้องการเปลี่ยน key หรือรหัสครู
 */
function saveSettings_(settings) {
  const props = PropertiesService.getScriptProperties()
  const keys = (settings.geminiKeys || []).map(function (k) {
    return String(k).trim()
  }).filter(String)
  if (keys.length) {
    props.setProperty('GEMINI_KEYS', JSON.stringify(keys))
    CacheService.getScriptCache().remove('models')
  }
  if (settings.teacherUser && settings.teacherPassword) {
    props.setProperty('TEACHER_USER', String(settings.teacherUser).trim())
    props.setProperty('TEACHER_PASS_SHA256', sha256Hex_(String(settings.teacherPassword).trim()))
  }
  tokenSecret_()
  logSheet_()
  checkSetup()
}

/** กด Run ฟังก์ชันนี้เพื่อตรวจว่าระบบพร้อมหรือยัง (ผลอยู่ใน Execution log) */
function checkSetup() {
  const props = PropertiesService.getScriptProperties()
  const keys = getKeys_()
  let students = 0
  SpreadsheetApp.getActiveSpreadsheet()
    .getSheets()
    .forEach(function (sheet) {
      if (/^AI_/i.test(sheet.getName()) || sheet.getLastRow() < STUDENT_FIRST_ROW) return
      sheet
        .getRange(STUDENT_FIRST_ROW, COL_EMAIL, sheet.getLastRow() - STUDENT_FIRST_ROW + 1, 1)
        .getDisplayValues()
        .forEach(function (r) {
          if (String(r[0]).indexOf('@') > 0) students++
        })
    })
  const report = {
    geminiKeys: keys.length,
    teacherAccount: !!props.getProperty('TEACHER_USER'),
    studentsFound: students,
  }
  console.log(JSON.stringify(report))
  return report
}

/* ===================== เครื่องมือ ===================== */

function logSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet()
  let sheet = ss.getSheetByName(LOG_SHEET)
  if (!sheet) {
    sheet = ss.insertSheet(LOG_SHEET)
    sheet.appendRow(['เวลา', 'อีเมล', 'ชื่อ', 'ชั้น', 'โมเดล AI', 'เสียง', 'จำนวนตัวอักษร', 'Key'])
    sheet.setFrozenRows(1)
  }
  return sheet
}

function sha256Hex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) {
      return ('0' + (b & 0xff).toString(16)).slice(-2)
    })
    .join('')
}

function parseJson_(text) {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch (err) {
    return null
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

function fail_(code, message, extra) {
  const out = { ok: false, code: code, message: message }
  if (extra) Object.keys(extra).forEach(function (k) {
    out[k] = extra[k]
  })
  return out
}

function apiError_(code, message, extra) {
  const err = new Error(message)
  err.apiBody = fail_(code, message, extra)
  return err
}
