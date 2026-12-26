import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tide.css'
import TideApp from './TideApp.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TideApp />
  </StrictMode>,
)
