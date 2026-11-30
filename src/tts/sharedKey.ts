import { useEffect, useState } from 'react'

/**
 * "ฝาก key ไว้ในเว็บ" แบบปลอดภัย
 *
 * เว็บนี้เป็นเว็บสาธารณะ (ใครก็อ่านโค้ดได้) จึงห้ามเก็บ API key ตรง ๆ
 * ครูเข้ารหัส key ด้วยรหัสผ่าน (PBKDF2 → AES-256-GCM) ในเบราว์เซอร์ของตัวเอง
 * แล้วเก็บเฉพาะข้อความที่เข้ารหัสแล้วไว้ที่ public/shared-key.json
 * ผู้ใช้ต้องรู้รหัสผ่านจึงจะถอดรหัสได้ — คนที่เปิดดูโค้ดได้แค่ข้อความที่อ่านไม่ออก
 */

export interface SharedKeyFile {
  v: 1
  iter: number
  salt: string
  iv: string
  ct: string
}

export class WrongPasswordError extends Error {}

/** จำนวนรอบ PBKDF2 — ยิ่งมากยิ่งเดารหัสผ่านยาก (ใช้เวลาปลดล็อกประมาณ 0.5–1 วินาที) */
const ITERATIONS = 600_000
const FILE_NAME = 'shared-key.json'
const REMEMBER_KEY = 'tts-shared-key-unlocked'

const encoder = new TextEncoder()
const toB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFC')), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** เข้ารหัส key (ใส่ได้หลายตัว — ถ้าตัวแรกโควตาหมด โปรแกรมจะใช้ตัวถัดไปให้อัตโนมัติ) */
export async function encryptKeys(apiKeys: string[], password: string): Promise<SharedKeyFile> {
  const keys = apiKeys.map((k) => k.trim()).filter(Boolean)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt, ITERATIONS)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(keys))))
  return { v: 1, iter: ITERATIONS, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) }
}

/** ข้อความที่ถอดรหัสแล้ว → รายการ key (รองรับไฟล์แบบเก่าที่มี key เดียว) */
export function parseKeys(plain: string): string[] {
  if (plain.trim().startsWith('[')) {
    try {
      const arr: unknown = JSON.parse(plain)
      if (Array.isArray(arr)) return arr.filter((k): k is string => typeof k === 'string' && k.trim() !== '')
    } catch {
      // ไม่ใช่ JSON → ถือเป็น key เดียว
    }
  }
  return plain.trim() ? [plain.trim()] : []
}

export async function decryptKey(file: SharedKeyFile, password: string): Promise<string> {
  const key = await deriveKey(password, fromB64(file.salt), file.iter)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) }, key, fromB64(file.ct))
    return new TextDecoder().decode(plain)
  } catch {
    // AES-GCM ตรวจความถูกต้องในตัว: รหัสผ่านผิด = ถอดรหัสไม่ผ่าน
    throw new WrongPasswordError('รหัสผ่านไม่ถูกต้อง')
  }
}

export function isSharedKeyFile(x: unknown): x is SharedKeyFile {
  const f = x as Partial<SharedKeyFile> | null
  return (
    !!f &&
    f.v === 1 &&
    typeof f.iter === 'number' &&
    f.iter >= 100_000 &&
    [f.salt, f.iv, f.ct].every((s) => typeof s === 'string' && s.length > 0)
  )
}

/** โหลดไฟล์ key ที่ครูฝากไว้ (ไม่มีไฟล์ = null) */
export async function loadSharedKey(): Promise<SharedKeyFile | null> {
  try {
    const res = await fetch(new URL(FILE_NAME, document.baseURI), { cache: 'no-cache' })
    if (!res.ok) return null
    const data: unknown = await res.json()
    return isSharedKeyFile(data) ? data : null
  } catch {
    return null
  }
}

/** ใช้แยกว่าครูเปลี่ยน key/รหัสผ่านแล้วหรือยัง (ถ้าเปลี่ยน เครื่องที่เคยปลดล็อกต้องใส่รหัสใหม่) */
const fingerprint = (f: SharedKeyFile) => f.ct.slice(0, 24)

function readRemembered(f: SharedKeyFile): string[] {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const saved = JSON.parse(store.getItem(REMEMBER_KEY) ?? 'null') as { fp?: string; key?: string } | null
      if (saved?.fp === fingerprint(f) && saved.key) return parseKeys(saved.key)
    } catch {
      // อ่านไม่ได้ → ถือว่ายังไม่ได้ปลดล็อก
    }
  }
  return []
}

function forget() {
  for (const store of [sessionStorage, localStorage]) {
    try {
      store.removeItem(REMEMBER_KEY)
    } catch {
      // ไม่เป็นไร
    }
  }
}

/** สถานะของ key ที่ครูฝากไว้: โหลดไฟล์, ปลดล็อกด้วยรหัสผ่าน, ล็อกกลับ */
export function useSharedKey() {
  // undefined = กำลังโหลด, null = ไม่มีไฟล์
  const [file, setFile] = useState<SharedKeyFile | null | undefined>(undefined)
  const [unlockedKeys, setUnlockedKeys] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    void loadSharedKey().then((f) => {
      if (cancelled) return
      setFile(f)
      if (f) setUnlockedKeys(readRemembered(f))
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function unlock(password: string, remember: boolean) {
    if (!file) return
    const plain = await decryptKey(file, password)
    forget()
    try {
      ;(remember ? localStorage : sessionStorage).setItem(REMEMBER_KEY, JSON.stringify({ fp: fingerprint(file), key: plain }))
    } catch {
      // เก็บไม่ได้ก็ยังใช้ได้จนปิดหน้า
    }
    setUnlockedKeys(parseKeys(plain))
  }

  function lock() {
    forget()
    setUnlockedKeys([])
  }

  return { file, unlockedKeys, unlocked: unlockedKeys.length > 0, unlock, lock }
}

export type SharedKey = ReturnType<typeof useSharedKey>
