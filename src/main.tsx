import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Follow the viewer's data-theme, else the system setting.
const mq = matchMedia('(prefers-color-scheme: dark)')
const sync = () => {
  const t = document.documentElement.dataset.theme
  document.documentElement.classList.toggle('dark', t ? t === 'dark' : mq.matches)
}
sync()
mq.addEventListener('change', sync)
new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
