import { useSyncExternalStore } from 'react'
import { styleSampleFile, voiceSampleFile } from './voices'

/**
 * ตัวอย่างเสียง AI ที่สร้างไว้ล่วงหน้า (scripts/generate-voice-samples.mjs)
 * ฟังได้ฟรีไม่จำกัด ไม่ใช้โควตา — Vite รวมไฟล์ที่มีอยู่จริงให้อัตโนมัติ (ไฟล์ไหนยังไม่มี ปุ่มจะปิดไว้)
 */
const files = import.meta.glob('../assets/voice-samples/*.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const urls = new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop() ?? '', url]))

export const voiceSampleUrl = (voice: string) => urls.get(voiceSampleFile(voice))
export const styleSampleUrl = (styleId: string) => urls.get(styleSampleFile(styleId))

/* ---------- เครื่องเล่นตัวอย่าง (เล่นได้ทีละเสียงทั้งหน้าเว็บ) ---------- */

let audio: HTMLAudioElement | null = null
let current: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function stopSample() {
  audio?.pause()
  audio = null
  current = null
  emit()
}

/** กดครั้งแรก = เล่น, กดซ้ำตอนกำลังเล่น = หยุด */
export function toggleSample(url: string) {
  if (current === url) return stopSample()
  stopSample()
  const a = new Audio(url)
  audio = a
  current = url
  a.onended = () => {
    if (audio === a) stopSample()
  }
  void a.play().catch(() => {
    if (audio === a) stopSample()
  })
  emit()
}

/** url ที่กำลังเล่นอยู่ (null = ไม่มี) */
export function usePlayingSample() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
