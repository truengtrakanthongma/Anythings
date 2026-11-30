import { useCallback, useEffect, useState } from 'react'
import { BackendError, QUOTA_EVENT, callBackend, type QuotaSummary } from '../api/backend'
import { encodeWav } from './recorder'
import { splitText } from './speech'

/**
 * เสียง AI ของ Gemini — สร้างผ่านระบบหลังบ้านของโรงเรียน (Google Apps Script)
 * API key อยู่ฝั่งหลังบ้านเท่านั้น เว็บส่งแค่ข้อความ + สไตล์ + token ของผู้ที่เข้าสู่ระบบ
 */

export const GEMINI_RATE = 24000

export class GeminiError extends Error {}
/** โควตารายวันหมด (ครบทุก key) */
export class DailyQuotaError extends GeminiError {}
/** ต้องเข้าสู่ระบบใหม่ */
export class AuthError extends GeminiError {}

/** เสียงสำเร็จรูปของ Gemini (ชื่อ — ลักษณะเสียง) */
export const GEMINI_VOICES: { name: string; desc: string; gender: 'ญ' | 'ช' }[] = [
  { name: 'Kore', desc: 'หนักแน่น มั่นใจ', gender: 'ญ' },
  { name: 'Zephyr', desc: 'สดใส', gender: 'ญ' },
  { name: 'Leda', desc: 'อ่อนเยาว์', gender: 'ญ' },
  { name: 'Aoede', desc: 'สบาย ๆ โปร่ง', gender: 'ญ' },
  { name: 'Callirrhoe', desc: 'ผ่อนคลาย', gender: 'ญ' },
  { name: 'Autonoe', desc: 'สดใส', gender: 'ญ' },
  { name: 'Despina', desc: 'นุ่มนวล', gender: 'ญ' },
  { name: 'Erinome', desc: 'ชัดเจน', gender: 'ญ' },
  { name: 'Laomedeia', desc: 'ร่าเริง', gender: 'ญ' },
  { name: 'Achernar', desc: 'นุ่ม เบา', gender: 'ญ' },
  { name: 'Gacrux', desc: 'เป็นผู้ใหญ่', gender: 'ญ' },
  { name: 'Pulcherrima', desc: 'มั่นใจ ตรงไปตรงมา', gender: 'ญ' },
  { name: 'Vindemiatrix', desc: 'อ่อนโยน', gender: 'ญ' },
  { name: 'Sulafat', desc: 'อบอุ่น', gender: 'ญ' },
  { name: 'Puck', desc: 'ร่าเริง', gender: 'ช' },
  { name: 'Charon', desc: 'ให้ข้อมูล น่าเชื่อถือ', gender: 'ช' },
  { name: 'Fenrir', desc: 'ตื่นเต้น', gender: 'ช' },
  { name: 'Orus', desc: 'หนักแน่น', gender: 'ช' },
  { name: 'Enceladus', desc: 'มีลมหายใจ นุ่ม', gender: 'ช' },
  { name: 'Iapetus', desc: 'ชัดเจน', gender: 'ช' },
  { name: 'Umbriel', desc: 'สบาย ๆ', gender: 'ช' },
  { name: 'Algieba', desc: 'ลื่นไหล', gender: 'ช' },
  { name: 'Algenib', desc: 'แหบ ทุ้ม', gender: 'ช' },
  { name: 'Rasalgethi', desc: 'ให้ข้อมูล', gender: 'ช' },
  { name: 'Alnilam', desc: 'หนักแน่น', gender: 'ช' },
  { name: 'Schedar', desc: 'สม่ำเสมอ', gender: 'ช' },
  { name: 'Achird', desc: 'เป็นมิตร', gender: 'ช' },
  { name: 'Zubenelgenubi', desc: 'เป็นกันเอง', gender: 'ช' },
  { name: 'Sadachbia', desc: 'มีชีวิตชีวา', gender: 'ช' },
  { name: 'Sadaltager', desc: 'รอบรู้', gender: 'ช' },
]

/** คำสั่งสไตล์การพูดของแต่ละรูปแบบเสียง (ภาษาอังกฤษ — โมเดลเข้าใจแม่นกว่า) */
export const GEMINI_STYLE: Record<string, string> = {
  normal: '',
  narrator: 'Read aloud as a calm, warm documentary narrator, at a slightly slow pace',
  news: 'Read aloud as a clear, confident TV news anchor',
  child: 'Read aloud in the voice of a cheerful young child',
  elderly: 'Read aloud in the slow, gentle voice of an elderly person',
  giant: 'Read aloud as a deep, menacing giant villain',
  cartoon: 'Read aloud as a squeaky, hyperactive cartoon character',
  robot: 'Read aloud as a flat, monotone robot',
  excited: 'Read aloud with great excitement and energy',
  soft: 'Whisper softly and sadly',
  listening: 'Read aloud very slowly and clearly, pausing between phrases, for language learners',
  fast: 'Read aloud quickly',
}

export interface GeminiSettings {
  geminiVoice?: string
  /** id ของรูปแบบเสียงสำเร็จรูป (จาก STYLE_PRESETS) */
  styleId?: string
  /** คำอธิบายสไตล์เพิ่มเติมที่ผู้ใช้พิมพ์เอง เช่น "พูดเหมือนครูใจดี" */
  styleNote?: string
}

export interface GeminiModel {
  id: string
  label: string
}

function styleOf(s: GeminiSettings) {
  return [GEMINI_STYLE[s.styleId ?? ''] ?? '', s.styleNote?.trim() ? `Style: ${s.styleNote.trim()}` : '']
    .filter(Boolean)
    .join('. ')
}

function base64ToBytes(b64: string) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** แปลงเสียงที่ได้ (PCM 16-bit หรือ WAV) เป็น Float32 mono ที่ GEMINI_RATE */
export function decodeAudio(bytes: Uint8Array, mimeType: string): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let start = 0
  let length = bytes.length
  let rate = Number(mimeType.match(/rate=(\d+)/)?.[1] ?? GEMINI_RATE)
  let channels = 1
  if (/wav/i.test(mimeType) || String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF') {
    let o = 12
    while (o + 8 <= bytes.length) {
      const id = String.fromCharCode(...bytes.subarray(o, o + 4))
      const size = view.getUint32(o + 4, true)
      if (id === 'fmt ') {
        channels = view.getUint16(o + 10, true)
        rate = view.getUint32(o + 12, true)
      } else if (id === 'data') {
        start = o + 8
        length = Math.min(size, bytes.length - start)
        break
      }
      o += 8 + size + (size % 2)
    }
  }
  const frames = Math.floor(length / 2 / channels)
  const pcm = new Float32Array(frames)
  for (let i = 0; i < frames; i++) pcm[i] = view.getInt16(start + i * channels * 2, true) / 0x8000
  if (rate === GEMINI_RATE) return pcm
  const out = new Float32Array(Math.round((frames * GEMINI_RATE) / rate))
  for (let i = 0; i < out.length; i++) {
    const x = (i * rate) / GEMINI_RATE
    const i0 = Math.min(Math.floor(x), frames - 1)
    const i1 = Math.min(i0 + 1, frames - 1)
    out[i] = pcm[i0] + (pcm[i1] - pcm[i0]) * (x - i0)
  }
  return out
}

const cache = new Map<string, Promise<Float32Array>>()
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

/** แปลงข้อผิดพลาดจากหลังบ้านเป็นประเภทที่หน้าเว็บเข้าใจ */
function toGeminiError(e: unknown): Error {
  if (!(e instanceof BackendError)) return e as Error
  if (e.code === 'DAILY') return new DailyQuotaError(e.message)
  if (e.code === 'AUTH') return new AuthError(e.message)
  return new GeminiError(e.message)
}

async function synthesizeChunk(
  token: string,
  model: string,
  text: string,
  s: GeminiSettings,
  onWait?: (sec: number) => void,
): Promise<Float32Array> {
  // ลองใหม่อัตโนมัติเมื่อติดโควตารายนาที (รอไม่เกิน 70 วินาที, สูงสุด 3 ครั้ง)
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await callBackend<{ audio: { mimeType: string; data: string }[]; quota: QuotaSummary }>('tts', {
        token,
        model,
        voice: s.geminiVoice || 'Kore',
        text,
        style: styleOf(s),
      })
      window.dispatchEvent(new CustomEvent(QUOTA_EVENT, { detail: r.quota }))
      return concatFloat(r.audio.map((a) => decodeAudio(base64ToBytes(a.data), a.mimeType)))
    } catch (e) {
      const retry = e instanceof BackendError && e.code === 'RATE' ? (e.retryAfter ?? 30) : null
      if (retry === null || attempt >= 3 || retry > 70) throw toGeminiError(e)
      onWait?.(retry)
      await sleep(retry * 1000 + 500)
      onWait?.(0)
    }
  }
}

const CHUNK_MAX = 2000

function chunkId(model: string, chunk: string, s: GeminiSettings) {
  return JSON.stringify([model, chunk, s.geminiVoice, s.styleId, s.styleNote?.trim()])
}

/** จำนวนคำขอที่ต้องส่งจริง (ไม่นับส่วนที่สร้างไว้แล้ว) — ใช้บอกว่าจะใช้โควตากี่ครั้ง */
export function pendingRequests(model: string, text: string, s: GeminiSettings) {
  return splitText(text, CHUNK_MAX).filter((chunk) => !cache.has(chunkId(model, chunk, s))).length
}

/** สร้างเสียงจากข้อความ (ข้อความซ้ำจะใช้ผลเดิม ไม่เปลืองโควตา) */
export async function geminiSpeak(
  token: string,
  model: string,
  text: string,
  s: GeminiSettings,
  onWait?: (sec: number) => void,
): Promise<Float32Array> {
  const parts: Float32Array[] = []
  for (const [i, chunk] of splitText(text, CHUNK_MAX).entries()) {
    if (i > 0) parts.push(new Float32Array(Math.round(GEMINI_RATE * 0.15)))
    const id = chunkId(model, chunk, s)
    let p = cache.get(id)
    if (!p) {
      p = synthesizeChunk(token, model, chunk, s, onWait)
      cache.set(id, p)
      p.catch(() => cache.delete(id))
    }
    parts.push(await p)
  }
  return concatFloat(parts)
}

export function concatFloat(parts: Float32Array[]) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

export function silenceFloat(ms: number) {
  return new Float32Array(Math.round((GEMINI_RATE * ms) / 1000))
}

export function toWav(pcm: Float32Array) {
  return encodeWav(pcm, GEMINI_RATE)
}

/** โหลดรายชื่อโมเดลเสียง AI ที่ระบบหลังบ้านใช้ได้ */
export function useGeminiModels(token: string, enabled: boolean) {
  const [state, setState] = useState<{
    token: string
    status: 'idle' | 'loading' | 'ok' | 'error'
    models: GeminiModel[]
    error: string
  }>({ token: '', status: 'idle', models: [], error: '' })
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    if (!enabled || !token) return
    let cancelled = false
    callBackend<{ models: GeminiModel[] }>('models', { token })
      .then((r) => {
        if (cancelled) return
        if (r.models.length === 0) setState({ token, status: 'error', models: [], error: 'ยังไม่มีโมเดลสร้างเสียง (TTS) ให้ใช้งาน' })
        else setState({ token, status: 'ok', models: r.models, error: '' })
      })
      .catch((e: Error) => !cancelled && setState({ token, status: 'error', models: [], error: e.message }))
    return () => {
      cancelled = true
    }
  }, [token, enabled, reloadToken])

  // ยังไม่มีผลของ token นี้ = กำลังโหลด
  const current = state.token === token && !!token
  return {
    models: current ? state.models : [],
    status: current ? state.status : enabled && token ? ('loading' as const) : ('idle' as const),
    error: current ? state.error : '',
    reload: () => {
      setState((s) => ({ ...s, token: '' }))
      setReloadToken((t) => t + 1)
    },
  }
}

/** โควตาส่วนกลางแบบ real-time: โหลดเป็นระยะ + อัปเดตทันทีหลังสร้างเสียงทุกครั้ง */
export function useQuota(token: string, enabled: boolean, intervalMs = 20_000) {
  const [quota, setQuota] = useState<QuotaSummary | null>(null)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  const refresh = useCallback(async () => {
    if (!token) return
    try {
      const r = await callBackend<{ quota: QuotaSummary }>('quota', { token })
      setQuota(r.quota)
      setUpdatedAt(new Date())
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [token])

  useEffect(() => {
    if (!enabled || !token) return
    const first = window.setTimeout(() => void refresh(), 0)
    // ดึงข้อมูลเฉพาะตอนที่เปิดหน้านี้อยู่ ลดภาระระบบหลังบ้าน
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, intervalMs)
    const onQuota = (e: Event) => {
      setQuota((e as CustomEvent<QuotaSummary>).detail)
      setUpdatedAt(new Date())
    }
    window.addEventListener(QUOTA_EVENT, onQuota)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
      window.removeEventListener(QUOTA_EVENT, onQuota)
    }
  }, [token, enabled, intervalMs, refresh])

  return { quota, error, updatedAt, refresh }
}

export function formatResetTime(iso?: string) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
}
