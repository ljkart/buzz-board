import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/faustina/wght.css'
import './index.css'
import { setLiveEdition } from './data/edition'
import type { Edition } from './data/edition'

// Use the real edition when the local server is running. Without it, or with ?demo=…, the demo edition is shown.
async function loadEdition() {
  if (new URLSearchParams(window.location.search).has('demo')) return
  try {
    const response = await fetch('/api/edition', { signal: AbortSignal.timeout(4000) })
    if (!response.ok) return
    const body = (await response.json()) as { edition: Edition | null; signedOut: boolean }
    setLiveEdition(body.edition, body.signedOut)
  } catch {
    // No server: stay on the demo edition.
  }
}

await loadEdition()
const { default: App } = await import('./App.tsx')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
