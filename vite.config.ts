import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  // ใช้ path แบบ relative เพื่อให้เปิดได้ทั้งบน GitHub Pages (/Anythings/) และเครื่องตัวเอง
  base: './',
  plugins: [react(), tailwindcss()],
  // index.html = พากย์เสียง · tide.html = น้ำทะเลหนุน
  build: { rollupOptions: { input: [page('index.html'), page('tide.html')] } },
})
