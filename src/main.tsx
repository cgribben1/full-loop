import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Visit counts, only on the hosted site and only if a GoatCounter code is set: no cookies, no personal data.
const goat = import.meta.env.VITE_GOATCOUNTER
if (goat && import.meta.env.PROD) {
  const s = document.createElement('script')
  s.async = true
  s.src = 'https://gc.zgo.at/count.js'
  s.dataset.goatcounter = `https://${goat}.goatcounter.com/count`
  document.head.appendChild(s)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
