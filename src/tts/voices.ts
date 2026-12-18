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
  narrator: 'calm, warm narration',
  news: 'confident news anchor',
  child: 'cheerful child voice',
  elderly: 'warm, kind grandparent voice, unhurried',
  giant: 'deep, menacing villain voice',
  cartoon: 'squeaky cartoon voice',
  robot: 'flat robotic monotone',
  excited: 'excited',
  soft: 'whispering sadly',
  listening: 'very slowly and clearly',
  fast: 'quickly',
}

/** ที่อยู่ไฟล์ตัวอย่างเสียง (สร้างล่วงหน้าด้วย scripts/generate-voice-samples.mjs — ฟังได้ฟรี ไม่ใช้โควตา) */
export const SAMPLE_DIR = 'voice-samples'
export const voiceSampleFile = (voice: string) => `voice-${voice}.mp3`
export const styleSampleFile = (styleId: string) => `style-${styleId}.mp3`
/** เสียงที่ใช้ทำตัวอย่างรูปแบบเสียง (ใช้เสียงเดียวกันทุกแบบ จะได้เทียบความต่างของสไตล์ได้) */
export const STYLE_SAMPLE_VOICE = 'Kore'

/**
 * แท็กสไตล์สั้น ๆ ในวงเล็บเหลี่ยม เช่น "[whispering sadly]" — ไม่มีประโยคคำสั่ง
 *
 * ประวัติ: เคยส่งคำสั่งเป็นประโยค ("Whisper softly and sadly:" แล้วต่อมาเป็นบล็อก DIRECTOR'S NOTES)
 * แต่ทดสอบแล้วโมเดล (โดยเฉพาะ 3.8-flash) อ่านคำสั่งเหล่านั้นออกเสียงบ่อย ส่วนแท็กในวงเล็บไม่ถูกอ่านเลย
 * (ทดสอบ 3.8-flash / 3.8-flash-lite ทุกแบบ รวมถึงแท็กภาษาไทย) และยังคุมอารมณ์เสียงได้
 * ระบบหลังบ้านจะต่อท้ายด้วย ":\n" + ข้อความ — สไตล์ "ปกติ" ก็ส่งแท็กกลาง ๆ ไป
 * เพื่อไม่ให้หลังบ้านเวอร์ชันเก่าเติมคำว่า "Read aloud" ซึ่งอาจถูกอ่านออกเสียง
 */
export function styleTag(style: string, note = '') {
  const clean = (x: string) => x.replace(/[[\]\n\r]+/g, ' ').replace(/\s+/g, ' ').trim()
  const parts = [clean(style) || 'natural, clear voice', clean(note).slice(0, 60)].filter(Boolean)
  return `[${parts.join(', ')}]`
}

/** prompt เต็มสำหรับส่งให้โมเดลเสียงโดยตรง (รูปแบบเดียวกับที่หลังบ้านสร้าง — ใช้ในสคริปต์สร้างไฟล์ตัวอย่าง) */
export const buildTtsPrompt = (style: string, text: string, note = '') => `${styleTag(style, note)}:\n${text}`
