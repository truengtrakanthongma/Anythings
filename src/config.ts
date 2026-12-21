/**
 * ที่อยู่ระบบหลังบ้าน (Google Apps Script Web App) — ได้จากขั้นตอน Deploy ใน README
 * เป็นที่อยู่สาธารณะได้ ไม่ใช่ความลับ (ทุกคำขอต้องเข้าสู่ระบบก่อน และ key อยู่ฝั่งหลังบ้าน)
 * ตั้งผ่านตัวแปร VITE_BACKEND_URL ตอน build ได้ด้วย (ใช้ตอนทดสอบ)
 */
const DEPLOYED_URL = 'https://script.google.com/macros/s/AKfycbxHHVNHAoA-GNtyES1g7_NtEui1o6kNiziQE6z3Dnhr5BZuj0xEiedKHKxd2QJXO4Eb/exec'

export const BACKEND_URL: string = (import.meta.env.VITE_BACKEND_URL as string | undefined) || DEPLOYED_URL
