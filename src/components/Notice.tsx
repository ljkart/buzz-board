import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { dismissNotice, useNotice, useNoticeHost } from '../lib/notify'

/** How long a notice stays, in milliseconds. A problem stays until dismissed. */
const STAY = 5000
const STAY_WITH_ACTION = 8000

/**
 * The one place the app says what an action did: a single line at the foot of the window.
 * It leaves by itself, waits while the pointer or the keyboard is on it, and is read out by screen readers.
 */
export function NoticeLine() {
  const notice = useNotice()
  const host = useNoticeHost()
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (!notice || notice.kind === 'error' || held) return
    const timer = window.setTimeout(() => dismissNotice(notice.id), notice.action ? STAY_WITH_ACTION : STAY)
    return () => window.clearTimeout(timer)
  }, [notice, held])

  const line = (
    // The region is always in the page, so a screen reader announces what appears in it.
    <div className="said" role="status" aria-live="polite" aria-atomic="true">
      {notice && (
        <p
          className="said__line"
          key={notice.id}
          data-kind={notice.kind}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {notice.kind === 'error' && <span className="said__label">Problem</span>}
          <span className="said__text">{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              className="said__action"
              onClick={() => {
                const { run } = notice.action!
                dismissNotice(notice.id)
                setHeld(false)
                run()
              }}
            >
              {notice.action.label}
            </button>
          )}
          <button
            type="button"
            className="said__close"
            aria-label="Dismiss"
            onClick={() => {
              dismissNotice(notice.id)
              setHeld(false)
            }}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </p>
      )}
    </div>
  )
  // With the reader open, the line is drawn inside it: outside, it would be covered and could not be pressed.
  return host ? createPortal(line, host) : line
}
