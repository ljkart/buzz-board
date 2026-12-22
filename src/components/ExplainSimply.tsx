import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Story } from '../data/edition'
import { store } from '../lib/storage'

interface Explanation {
  what: string
  terms: { term: string; meaning: string }[]
  why: string
}

const KEY = 'buzzboard:explained'
/** Explanations kept on this computer, so opening a story again does not ask the model twice. */
const KEPT = 40

/** Keyed by the story and when it was last written, so an updated story is explained afresh. */
const keyOf = (story: Story) => `${story.id}@${story.writtenAt ?? story.updatedAt}`

function loadKept(): Record<string, Explanation> {
  try {
    const parsed: unknown = JSON.parse(store.get(KEY) ?? '{}')
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, Explanation>) : {}
  } catch {
    return {}
  }
}

function keep(key: string, explanation: Explanation) {
  const entries = Object.entries({ ...loadKept(), [key]: explanation })
  store.set(KEY, JSON.stringify(Object.fromEntries(entries.slice(-KEPT))))
}

/** What the model needs to explain the story: its own text, and a little of what it was written from. */
function material(story: Story) {
  return {
    headline: story.headline,
    summary: story.summary,
    why: story.why,
    detail: story.detail.slice(0, 3000),
    points: (story.points ?? []).slice(0, 8),
    posts: story.posts.slice(0, 8).map((post) => `${post.name}: ${post.text}`.slice(0, 500)),
    article: (story.article?.text ?? []).join(' ').slice(0, 4000),
  }
}

/**
 * One story explained in plain words, on request: what happened, the terms a newcomer would not know, and why
 * people care. Written by the chosen model when asked, never ahead of time.
 *
 * It draws the reader's tab row with its button at the right end, and the explanation directly under the row.
 */
export function ExplainSimply({ story, tabs }: { story: Story; tabs: ReactNode }) {
  const key = keyOf(story)
  const [explanation, setExplanation] = useState<Explanation | null>(() => loadKept()[key] ?? null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const ask = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const response = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(material(story)),
      })
      const body = (await response.json().catch(() => ({}))) as { explanation?: Explanation; error?: string }
      if (!response.ok || !body.explanation) throw new Error(body.error ?? 'The story could not be explained.')
      keep(key, body.explanation)
      setExplanation(body.explanation)
      setOpen(true)
    } catch (error) {
      setProblem(
        error instanceof Error && !/fetch|load failed|network/i.test(error.message) ? error.message : 'The local server did not answer.',
      )
    } finally {
      setBusy(false)
    }
  }

  const press = () => {
    if (open) return setOpen(false)
    if (explanation) return setOpen(true)
    void ask()
  }

  return (
    <>
      <div className="reader-tabs">
        {tabs}
        {/* Marked until this story has been explained; after that it is an ordinary control. */}
        <button
          type="button"
          className="plain__button"
          data-fresh={explanation ? undefined : ''}
          aria-expanded={open}
          aria-busy={busy}
          disabled={busy}
          onClick={press}
        >
          {busy ? 'Writing…' : open ? 'Hide plain version' : explanation ? 'Plain version' : 'Explain simply'}
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {busy ? 'Writing a plain version.' : ''}
      </span>

      {problem && (
        <p className="plain__problem" role="alert">
          {problem}
        </p>
      )}

      {open && explanation && (
        <section className="plain__text" aria-label="In plain words">
          <p className="label">In plain words</p>
          <p className="plain__what">{explanation.what}</p>
          {explanation.terms.length > 0 && (
            <dl className="plain__terms">
              {explanation.terms.map((item) => (
                <div key={item.term}>
                  <dt>{item.term}</dt>
                  <dd>{item.meaning}</dd>
                </div>
              ))}
            </dl>
          )}
          {explanation.why && (
            <p className="plain__why">
              <span className="label">Why people care</span>
              {explanation.why}
            </p>
          )}
        </section>
      )}
    </>
  )
}
