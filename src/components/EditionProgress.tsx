import { useEffect, useRef, useState } from 'react'
import { notify } from '../lib/notify'

interface Status {
  updatedAt: string | null
  progress?: {
    phase: 'idle' | 'collecting' | 'articles' | 'writing' | 'finishing'
    detail: string
    startedAt: string | null
    /** The desk being made, by name. Null for the timeline. */
    desk?: string | null
  }
  writerError?: string | null
}

const PHASES = {
  collecting: 'Reading your timeline',
  articles: 'Reading linked articles',
  writing: 'Writing the stories',
  finishing: 'Putting the edition together',
} as const

const STEPS = ['collecting', 'articles', 'writing', 'finishing'] as const

function elapsed(startedAt: string | null, now: number): string {
  if (!startedAt) return ''
  const seconds = Math.max(0, Math.round((now - new Date(startedAt).getTime()) / 1000))
  return seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} sec`
}

/**
 * One quiet line while the server makes an edition: what it is doing, for how long, and a way to stop it.
 * Shows nothing the rest of the time.
 */
export function EditionProgress({
  desk,
  onFinished,
  onMaking,
}: {
  /** Told what the server is making: a desk's name, 'timeline', or null when it is idle. */
  onMaking?: (making: string | null) => void
  /** The desk this page shows, so "finished" reports that desk's edition. Null for the timeline. */
  desk: string | null
  onFinished: (updatedAt: string | null) => void
}) {
  const [status, setStatus] = useState<Status | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [stopping, setStopping] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const wasBusy = useRef(false)
  const stoppingRef = useRef(false)
  const finished = useRef(onFinished)
  const makingNow = useRef(onMaking)
  useEffect(() => {
    finished.current = onFinished
    makingNow.current = onMaking
  }, [onFinished, onMaking])

  const busy = Boolean(status?.progress && status.progress.phase !== 'idle')

  useEffect(() => {
    let alive = true
    const check = async () => {
      try {
        const query = desk === null ? '' : `?desk=${encodeURIComponent(desk)}`
        const next = (await (await fetch(`/api/status${query}`)).json()) as Status
        if (!alive) return
        const isBusy = Boolean(next.progress && next.progress.phase !== 'idle')
        if (wasBusy.current && !isBusy) {
          setNote(
            stoppingRef.current
              ? 'Cancelled. The current edition stays.'
              : next.writerError
                ? `The model failed, so basic grouping was used. ${next.writerError}`
                : null,
          )
          stoppingRef.current = false
          setStopping(false)
          finished.current(next.updatedAt)
        }
        if (isBusy) setNote(null)
        makingNow.current?.(isBusy ? (next.progress?.desk ?? 'timeline') : null)
        wasBusy.current = isBusy
        setStatus(next)
        setNow(Date.now())
      } catch {
        // The server is not reachable right now; try again next time.
      }
    }
    void check()
    // Look often while something is being made, rarely otherwise.
    const timer = window.setInterval(check, busy ? 2000 : 20_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [busy, desk])

  const cancel = async () => {
    stoppingRef.current = true
    setStopping(true)
    const stopped = await fetch('/api/cancel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
      .then((response) => response.ok)
      .catch(() => false)
    if (stopped) return
    // The line must not stay on "Stopping…" with no way to try again.
    stoppingRef.current = false
    setStopping(false)
    notify('The edition could not be cancelled. Try again.', { kind: 'error' })
  }

  if (!busy || !status?.progress) {
    return note ? (
      <p className="progress" role="status">
        <span className="progress__text">{note}</span>
        <button type="button" className="text-button" onClick={() => setNote(null)}>
          Dismiss
        </button>
      </p>
    ) : null
  }

  const { phase, detail, startedAt, desk: making } = status.progress
  const step = STEPS.indexOf(phase as (typeof STEPS)[number])
  return (
    <p className="progress">
      <span className="progress__label">{making ? `New ${making} edition` : 'New edition'}</span>
      <span className="progress__steps" aria-hidden="true">
        {STEPS.map((name, i) => (
          <span key={name} data-state={i < step ? 'done' : i === step ? 'now' : 'next'} />
        ))}
      </span>
      <span className="progress__text">
        {/* Only the step is announced. The clock changes every two seconds and would be read out each time. */}
        <span role="status">
          {stopping ? 'Stopping…' : making && phase === 'collecting' ? 'Searching the platforms' : PHASES[phase as keyof typeof PHASES]}
        </span>
        {!stopping && detail && <span className="progress__detail"> · {detail}</span>}
        <span className="progress__detail" aria-hidden="true">
          {' '}
          · {elapsed(startedAt, now)}
        </span>
      </span>
      {!stopping && (
        <button type="button" className="text-button" onClick={() => void cancel()}>
          Cancel
        </button>
      )}
    </p>
  )
}
