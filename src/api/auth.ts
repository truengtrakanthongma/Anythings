import { useCallback, useEffect, useState } from 'react'
import { AUTH_EXPIRED_EVENT, callBackend, type User } from './backend'

export interface Session {
  token: string
  user: User
}

const SESSION_KEY = 'voiceover-session'

function readSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    if (!s?.token || !s.user) return null
    // token มีวันหมดอายุฝังอยู่ (ระบบหลังบ้านตรวจซ้ำอีกชั้น) — ถ้าหมดแล้วไม่ต้องรอให้หลังบ้านปฏิเสธ
    const payload = JSON.parse(atob(s.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))) as { x?: number }
    return payload.x && payload.x > Date.now() ? s : null
  } catch {
    return null
  }
}

/** สถานะการเข้าสู่ระบบ (นักเรียน/ครู) */
export function useAuth() {
  const [session, setSession] = useState<Session | null>(readSession)
  const [expired, setExpired] = useState(false)

  const save = (s: Session | null) => {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
      else localStorage.removeItem(SESSION_KEY)
    } catch {
      // เก็บไม่ได้ก็ยังใช้งานได้จนปิดหน้า
    }
    setSession(s)
  }

  const logout = useCallback(() => save(null), [])

  useEffect(() => {
    const onExpired = () => {
      save(null)
      setExpired(true)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [])

  async function loginStudent(email: string, password: string) {
    const r = await callBackend<Session>('login', { email, password })
    setExpired(false)
    save({ token: r.token, user: r.user })
  }

  async function loginTeacher(username: string, password: string) {
    const r = await callBackend<Session>('teacherLogin', { username, password })
    setExpired(false)
    save({ token: r.token, user: r.user })
  }

  return { session, expired, loginStudent, loginTeacher, logout }
}

export type Auth = ReturnType<typeof useAuth>
