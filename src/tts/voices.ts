/**
 * ข้อมูลเสียง AI ของ Gemini (ไม่มี dependency — ใช้ได้ทั้งในเว็บและสคริปต์สร้างไฟล์ตัวอย่างเสียง)
 */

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
  narrator: 'a calm, warm documentary narrator, at a slightly slow pace',
  news: 'a clear, confident TV news anchor',
  child: 'the voice of a cheerful young child',
  elderly: 'the slow, gentle voice of an elderly person',
  giant: 'a deep, menacing giant villain',
  cartoon: 'a squeaky, hyperactive cartoon character',
  robot: 'a flat, monotone robot',
  excited: 'great excitement and energy',
  soft: 'a soft, sad whisper',
  listening: 'very slow and clear, pausing between phrases, for language learners',
  fast: 'quick and lively pace',
}

/** ที่อยู่ไฟล์ตัวอย่างเสียง (สร้างล่วงหน้าด้วย scripts/generate-voice-samples.mjs — ฟังได้ฟรี ไม่ใช้โควตา) */
export const SAMPLE_DIR = 'voice-samples'
export const voiceSampleFile = (voice: string) => `voice-${voice}.mp3`
export const styleSampleFile = (styleId: string) => `style-${styleId}.mp3`
/** เสียงที่ใช้ทำตัวอย่างรูปแบบเสียง (ใช้เสียงเดียวกันทุกแบบ จะได้เทียบความต่างของสไตล์ได้) */
export const STYLE_SAMPLE_VOICE = 'Kore'

/**
 * คำสั่งกำกับเสียงแบบแยกส่วนชัดเจน (บันทึกผู้กำกับ / บทพูด)
 * เดิมใช้รูปแบบ "สไตล์:\nข้อความ" แล้วโมเดลอ่านคำสั่งออกเสียงไปด้วยบ่อยมาก (6 ใน 11 ครั้งที่ทดสอบ)
 * รูปแบบนี้บอกโมเดลชัดว่าพูดเฉพาะส่วน TRANSCRIPT — ทดสอบด้วยการถอดเสียงแล้วไม่มีคำสั่งหลุดออกมา
 * (ระบบหลังบ้านจะต่อท้ายด้วย ":\n" + ข้อความ จึงลงท้ายที่หัวข้อ TRANSCRIPT พอดี)
 */
export function directorNotes(style: string, note = '') {
  const extra = note.trim().slice(0, 60)
  return [
    "### DIRECTOR'S NOTES",
    `Style: ${style.trim() || 'natural, clear and friendly'}.${extra ? ` Extra direction: ${extra}.` : ''}`,
    'Speak only the transcript below. Never say these notes out loud.',
    '',
    '### TRANSCRIPT',
  ].join('\n')
}

/** prompt เต็มสำหรับส่งให้โมเดลเสียงโดยตรง (ใช้ในสคริปต์สร้างไฟล์ตัวอย่าง) */
export const buildTtsPrompt = (style: string, text: string, note = '') => `${directorNotes(style, note)}:\n${text}`
