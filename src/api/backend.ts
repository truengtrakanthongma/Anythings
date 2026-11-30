import { BACKEND_URL } from '../config'

export type Role = 'student' | 'teacher'

export interface User {
  role: Role
  email: string
  name: string
  cls: string
}

export interface KeyQuota {
  label: string
  used: number
  exhausted: boolean
  pct: number
}

export interface ModelQuota {
  model: string
  limit: number
  limitSource: 'default' | 'learned' | 'teacher' | 'google'
  keys: KeyQuota[]
  /** เปอร์เซ็นต์ที่ใช้ไปเฉลี่ยทุก key */
  pct: number
}

export interface QuotaSummary {
  day: string
  resetAt: string
  models: ModelQuota[]
  /** โควตารวมทุกโมเดลทุก key (จำนวนครั้งที่ยังสร้างได้วันนี้) */
  total?: { capacity: number; remaining: number; pct: number }
  me: { count: number; chars: number }
}

/** ข้อผิดพลาดจากระบบหลังบ้าน — code บอกประเภท เช่น AUTH, LOGIN, RATE, DAILY */
export class BackendError extends Error {
  code: string
  retryAfter?: number
  quota?: QuotaSummary
  constructor(code: string, message: string, extra: { retryAfter?: number; quota?: QuotaSummary } = {}) {
    super(message)
    this.code = code
    this.retryAfter = extra.retryAfter
    this.quota = extra.quota
  }
}

export const isBackendConfigured = BACKEND_URL.startsWith('https://')

/** อีเวนต์แจ้งว่า token หมดอายุ/ใช้ไม่ได้ → ให้หน้าเว็บออกจากระบบ */
export const AUTH_EXPIRED_EVENT = 'voiceover-auth-expired'
/** อีเวนต์ส่งข้อมูลโควตาล่าสุด (ได้มาพร้อมผลสร้างเสียง) */
export const QUOTA_EVENT = 'voiceover-quota'
/** อีเวนต์บอกว่าเสียงล่าสุดสร้างด้วยโมเดลไหน (กรณีสลับโมเดลอัตโนมัติ) */
export const MODEL_USED_EVENT = 'voiceover-model-used'

/**
 * เรียกระบบหลังบ้าน
 * ใช้ Content-Type text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight (Apps Script ไม่รองรับ OPTIONS)
 */
export async function callBackend<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!isBackendConfigured) throw new BackendError('SETUP', 'ยังไม่ได้ตั้งค่าระบบหลังบ้าน (ดู README)')
  let res: Response
  try {
    res = await fetch(BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload }),
    })
  } catch {
    throw new BackendError('NETWORK', 'เชื่อมต่อระบบไม่ได้ — ตรวจสอบอินเทอร์เน็ต')
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { ok: true })
    | { ok: false; code: string; message: string; retryAfter?: number; quota?: QuotaSummary }
    | null
  if (!body) throw new BackendError('SERVER', `ระบบหลังบ้านตอบกลับผิดรูปแบบ (HTTP ${res.status})`)
  if (!body.ok) {
    if (body.code === 'AUTH') window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    if (body.quota) window.dispatchEvent(new CustomEvent(QUOTA_EVENT, { detail: body.quota }))
    throw new BackendError(body.code, body.message, { retryAfter: body.retryAfter, quota: body.quota })
  }
  return body
}
