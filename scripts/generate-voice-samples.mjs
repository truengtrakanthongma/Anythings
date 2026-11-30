#!/usr/bin/env node
/**
 * สร้างไฟล์ตัวอย่างเสียง AI ล่วงหน้า (ครั้งเดียว) → src/assets/voice-samples/*.mp3
 * นักเรียนกดฟังตัวอย่างได้ฟรีไม่จำกัด โดยไม่ใช้โควตาเลย
 *
 * ใช้: GEMINI_KEYS="key1,key2" [MODEL=gemini-3.8-flash-tts] NODE_USE_ENV_PROXY=1 node scripts/generate-voice-samples.mjs
 * - ข้ามไฟล์ที่มีอยู่แล้ว (รันซ้ำเพื่อทำต่อจากที่ค้างได้) · ใช้ --force เพื่อสร้างใหม่ทั้งหมด
 * - ต้องมี ffmpeg (แปลงเป็น MP3 และตัดช่วงเงียบหัว-ท้าย)
 * - ใช้โควตา 1 ครั้งต่อไฟล์ (เสียง 30 + รูปแบบ 11 = 41 ครั้ง) และสลับ key เมื่อโควตาของวันหมด
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  GEMINI_STYLE,
  GEMINI_VOICES,
  buildTtsPrompt,
  SAMPLE_DIR,
  STYLE_SAMPLE_VOICE,
  styleSampleFile,
  voiceSampleFile,
} from '../src/tts/voices.ts'

const keys = (process.env.GEMINI_KEYS ?? '').split(/[\s,]+/).filter(Boolean)
// ใส่ได้หลายโมเดลคั่นด้วย , — ถ้าโมเดลแรกหมดโควตาทุก key จะใช้โมเดลถัดไป
const models = (process.env.MODEL || 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts').split(',')
let model = models.shift()
const force = process.argv.includes('--force')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7) // เช่น --only=style
const outDir = join('src', 'assets', SAMPLE_DIR)
const API = 'https://generativelanguage.googleapis.com/v1beta'
if (!keys.length) throw new Error('ตั้งค่า GEMINI_KEYS ก่อน')
mkdirSync(outDir, { recursive: true })

const voiceText = (v) =>
  v.gender === 'ญ'
    ? `สวัสดีค่ะ ฉันชื่อ${v.name} ยินดีที่ได้รู้จักนะคะ Hello! Nice to meet you.`
    : `สวัสดีครับ ผมชื่อ${v.name} ยินดีที่ได้รู้จักครับ Hello! Nice to meet you.`
const STYLE_TEXT = 'วันนี้อากาศดีมาก ไปเที่ยวกันเถอะ Let’s go on an adventure!'

const jobs = [
  ...GEMINI_VOICES.map((v) => ({ file: voiceSampleFile(v.name), voice: v.name, prompt: buildTtsPrompt('', voiceText(v)) })),
  ...Object.entries(GEMINI_STYLE)
    .filter(([id, style]) => id !== 'normal' && style)
    .map(([id, style]) => ({ file: styleSampleFile(id), voice: STYLE_SAMPLE_VOICE, prompt: buildTtsPrompt(style, STYLE_TEXT) })),
]
  .filter((j) => !only || j.file.startsWith(only))
  .filter((j) => force || !existsSync(join(outDir, j.file)))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const tmp = join(tmpdir(), `voice-samples-${process.pid}`)
mkdirSync(tmp, { recursive: true })
const alive = [...keys]
let k = 0
let used = 0

console.log(`ต้องสร้าง ${jobs.length} ไฟล์ · โมเดล ${model} · ${keys.length} key`)
for (const job of jobs) {
  for (;;) {
    if (!alive.length) {
      if (models.length) {
        model = models.shift()
        alive.push(...keys)
        console.log(`  โมเดลเดิมหมดทุก key → ใช้ ${model}`)
        continue
      }
      console.log('⛔ โควตาของวันหมดทุก key ทุกโมเดล — รันใหม่พรุ่งนี้เพื่อทำต่อ')
      process.exit(1)
    }
    const key = alive[k % alive.length]
    const res = await fetch(`${API}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: job.prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: job.voice } } },
        },
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (res.status === 429) {
      const details = body.error?.details ?? []
      if (details.some((d) => d.violations?.some((v) => /day/i.test(v.quotaId ?? '')))) {
        console.log(`  key …${key.slice(-4)} โควตาของวันหมด → ใช้ key ถัดไป`)
        alive.splice(alive.indexOf(key), 1)
        continue
      }
      const wait = Math.ceil(parseFloat(details.find((d) => d.retryDelay)?.retryDelay ?? '20'))
      console.log(`  ติดโควตารายนาที รอ ${wait} วินาที`)
      await sleep((wait + 1) * 1000)
      k++
      continue
    }
    if (!res.ok) throw new Error(`${job.file}: HTTP ${res.status} ${body.error?.message ?? ''}`)
    const audio = (body.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data)?.inlineData
    if (!audio) throw new Error(`${job.file}: ไม่ได้เสียงกลับมา`)
    const raw = Buffer.from(audio.data, 'base64')
    const wav = join(tmp, 'in.wav')
    const isWav = raw.subarray(0, 4).toString() === 'RIFF'
    writeFileSync(wav, raw)
    // แปลงเป็น MP3 mono 48kbps + ตัดช่วงเงียบหัว-ท้าย
    const input = isWav ? ['-i', wav] : ['-f', 's16le', '-ar', String(audio.mimeType?.match(/rate=(\d+)/)?.[1] ?? 24000), '-ac', '1', '-i', wav]
    const trim = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.15'
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...input, '-af', trim, '-ac', '1', '-b:a', '48k', join(outDir, job.file)])
    used++
    k++
    console.log(`  ✓ ${job.file} (${model}, key …${key.slice(-4)})`)
    await sleep(2500)
    break
  }
}
rmSync(tmp, { recursive: true, force: true })
console.log(`เสร็จแล้ว · ใช้โควตา ${used} ครั้ง`)
