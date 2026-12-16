import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// After a redeploy, an open tab may ask for a file that no longer exists: reload once to get the new build.
addEventListener('vite:preloadError', e => {
  if (sessionStorage.getItem('reloaded-for-chunk')) return
  sessionStorage.setItem('reloaded-for-chunk', '1')
  e.preventDefault()
  location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
