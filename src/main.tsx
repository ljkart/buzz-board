import { Component, StrictMode } from 'react'
import type { ReactNode } from 'react'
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

/** If the app fails while drawing, say so and offer a way back, instead of leaving a blank page. */
class Failsafe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page failsafe" role="alert">
        <h1 className="saved__empty-title">Buzz Board hit a problem.</h1>
        <p className="saved__empty-text">Reloading usually fixes it. Your saved stories and settings are untouched.</p>
        <p>
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </p>
      </main>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Failsafe>
      <App />
    </Failsafe>
  </StrictMode>,
)
