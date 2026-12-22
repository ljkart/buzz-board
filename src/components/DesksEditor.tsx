import { useEffect, useState } from 'react'
import type { DeskInfo } from '../data/edition'
import { shortDate } from '../lib/time'
import { say } from '../lib/notify'

interface Draft {
  name: string
  about: string
  /** One search phrase per line. */
  topics: string
  limit: number
  hour: number
  sections: { name: string; about: string }[]
}

const LIMITS = [5, 10, 15, 20]
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

const SUGGESTIONS = ['Formula 1', 'Climate tech', 'Electric cars', 'Indie games']

const asJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

/**
 * Desks: each is one subject followed across Reddit, X, YouTube, Hacker News and news sites, with its own edition.
 * Adding one takes a sentence; Buzz Board drafts the rest, and the reader corrects it before anything is searched.
 */
export function DesksEditor({ hasModel, onChange }: { hasModel: boolean; onChange?: (desks: DeskInfo[]) => void }) {
  const [list, setList] = useState<DeskInfo[] | null>(null)
  // The menu under the masthead shows the same desks, so it hears of every change made here.
  useEffect(() => {
    if (list) onChange?.(list)
    // Only a change to the list should be passed on.
  }, [list]) // eslint-disable-line react-hooks/exhaustive-deps
  const [subject, setSubject] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState<'draft' | 'create' | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [added, setAdded] = useState<DeskInfo | null>(null)

  useEffect(() => {
    fetch('/api/desks')
      .then((response) => response.json())
      .then((body: { desks: DeskInfo[] }) => setList(body.desks))
      .catch(() => say(setMessage, { kind: 'error', text: 'The desks could not be loaded.' }))
  }, [])

  const makeDraft = async (about: string) => {
    const asked = about.trim()
    if (!asked) return
    setBusy('draft')
    setMessage(null)
    setAdded(null)
    try {
      const response = await fetch('/api/desks/draft', asJson('POST', { subject: asked }))
      const body = (await response.json()) as {
        draft: { name: string; about: string; topics: string[]; sections: { name: string; about: string }[] } | null
        error?: string
      }
      if (!body.draft) throw new Error(body.error ?? 'The desk could not be drafted.')
      setDraft({ ...body.draft, topics: body.draft.topics.join('\n'), limit: 10, hour: 6 })
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'The desk could not be drafted.' })
    } finally {
      setBusy(null)
    }
  }

  const create = async () => {
    if (!draft) return
    setBusy('create')
    setMessage(null)
    try {
      const response = await fetch(
        '/api/desks',
        asJson('POST', { ...draft, topics: draft.topics.split('\n').map((line) => line.trim()).filter(Boolean) }),
      )
      const body = (await response.json()) as { desk?: DeskInfo; error?: string }
      if (!response.ok || !body.desk) throw new Error(body.error ?? 'The desk could not be created.')
      setList((current) => [...(current ?? []), body.desk as DeskInfo])
      setAdded(body.desk)
      setDraft(null)
      setSubject('')
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'The desk could not be created.' })
    } finally {
      setBusy(null)
    }
  }

  const remove = async (id: string) => {
    setRemoving(null)
    try {
      const response = await fetch(`/api/desks/${encodeURIComponent(id)}`, asJson('DELETE', {}))
      const body = (await response.json()) as { desks?: DeskInfo[]; error?: string }
      if (!response.ok || !body.desks) throw new Error(body.error ?? 'The desk could not be removed.')
      setList(body.desks)
      setAdded(null)
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'The desk could not be removed.' })
    }
  }

  const rename = async (desk: DeskInfo) => {
    const name = renaming?.name.replace(/\s+/g, ' ').trim() ?? ''
    if (!name || name === desk.name) return setRenaming(null)
    try {
      const response = await fetch(`/api/desks/${encodeURIComponent(desk.id)}`, asJson('PUT', { name }))
      const body = (await response.json()) as { desks?: DeskInfo[]; error?: string }
      if (!response.ok || !body.desks) throw new Error(body.error ?? 'The name could not be saved.')
      setList(body.desks)
      setRenaming(null)
      say(setMessage, { kind: 'ok', text: `${desk.name} is now called ${name}.` })
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'The name could not be saved.' })
    }
  }

  const change = async (desk: DeskInfo, next: { limit?: number; hour?: number }) => {
    try {
      const response = await fetch(`/api/desks/${encodeURIComponent(desk.id)}`, asJson('PUT', next))
      const body = (await response.json()) as { desks?: DeskInfo[]; error?: string }
      if (!response.ok || !body.desks) throw new Error(body.error ?? 'That could not be saved.')
      setList(body.desks)
      say(setMessage, { kind: 'ok', text: `Saved. ${desk.name} uses it from its next edition.` })
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'That could not be saved.' })
    }
  }

  const searchNow = async (desk: DeskInfo) => {
    const response = await fetch(`/api/desks/${encodeURIComponent(desk.id)}/refresh`, asJson('POST', {})).catch(() => null)
    const body = response
      ? ((await response.json().catch(() => ({}))) as { error?: string })
      : { error: 'The local server did not answer.' }
    say(
      setMessage,
      response?.ok
        ? { kind: 'ok', text: `Searching for ${desk.name} now. Its new edition is ready in a few minutes.` }
        : { kind: 'error', text: body.error ?? 'The search could not be started.' },
    )
  }

  return (
    <section className="settings__group desks-editor" aria-labelledby="desks-title">
      <h3 className="settings__title" id="desks-title">
        Desks
      </h3>
      <p className="settings__help">
        A desk follows one subject across Reddit, X, YouTube, Hacker News and news sites. Each day it makes a fresh
        edition of what is new, and yesterday’s goes unless you saved from it.
      </p>

      {list && list.length > 0 && (
        <ul className="desks-editor__list">
          {list.map((desk) => (
            <li className="desks-editor__desk" key={desk.id}>
              {renaming?.id === desk.id && (
                <form
                  className="desks-editor__rename"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void rename(desk)
                  }}
                >
                  <label className="settings__legend" htmlFor={`rename-${desk.id}`}>
                    New name for {desk.name}
                  </label>
                  <input
                    id={`rename-${desk.id}`}
                    className="settings__input"
                    value={renaming.name}
                    maxLength={40}
                    autoFocus
                    onChange={(event) => setRenaming({ id: desk.id, name: event.target.value })}
                    onKeyDown={(event) => event.key === 'Escape' && setRenaming(null)}
                  />
                  <button type="submit" className="button" disabled={!renaming.name.trim()}>
                    Save name
                  </button>
                  <button type="button" className="text-button" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              )}
              <p className="desks-editor__name">
                <a href={`?desk=${encodeURIComponent(desk.id)}`}>{desk.name}</a>
                <span className="desks-editor__facts">
                  Every day ·{' '}
                  {desk.updatedAt ? `last edition ${shortDate(desk.updatedAt)}` : 'no edition yet'}
                </span>
              </p>
              {desk.error && (
                <p className="settings__message" data-kind="error">
                  {desk.error}
                </p>
              )}
              <p className="desks-editor__daily">
                <label>
                  Stories a day{' '}
                  <select value={desk.limit} onChange={(event) => void change(desk, { limit: Number(event.target.value) })}>
                    {LIMITS.map((limit) => (
                      <option key={limit} value={limit}>
                        Up to {limit}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Ready by{' '}
                  <select value={desk.hour} onChange={(event) => void change(desk, { hour: Number(event.target.value) })}>
                    {HOURS.map((hour) => (
                      <option key={hour} value={hour}>
                        {String(hour).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </label>
              </p>
              <p className="desks-editor__tools">
                <button type="button" className="text-button" aria-label={`Search now for ${desk.name}`} onClick={() => void searchNow(desk)}>
                  Search now
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Rename ${desk.name}`}
                  onClick={() => setRenaming({ id: desk.id, name: desk.name })}
                >
                  Rename
                </button>
                {removing === desk.id ? (
                  <>
                    <button type="button" className="text-button" onClick={() => void remove(desk.id)}>
                      Yes, remove {desk.name}
                    </button>
                    <button type="button" className="text-button" onClick={() => setRemoving(null)}>
                      Keep it
                    </button>
                  </>
                ) : (
                  <button type="button" className="text-button" aria-label={`Remove ${desk.name}`} onClick={() => setRemoving(desk.id)}>
                    Remove
                  </button>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}

      {added && (
        <p className="settings__message" data-kind="ok" role="status">
          {added.name} is added. Its first edition is being put together and takes a few minutes.{' '}
          <a href={`?desk=${encodeURIComponent(added.id)}`}>Open the {added.name} desk</a>
        </p>
      )}

      {!draft ? (
        <form
          className="desks-editor__add"
          onSubmit={(event) => {
            event.preventDefault()
            void makeDraft(subject)
          }}
        >
          <label className="settings__legend" htmlFor="desk-subject">
            Add a desk: what do you want to follow?
          </label>
          <div className="settings__row">
            <input
              className="settings__input"
              id="desk-subject"
              value={subject}
              maxLength={200}
              autoComplete="off"
              placeholder="For example: electric cars, Premier League, climate tech"
              onChange={(event) => setSubject(event.target.value)}
            />
            <button type="submit" className="button" disabled={busy !== null || !subject.trim()}>
              {busy === 'draft' ? 'Drafting…' : 'Draft the desk'}
            </button>
          </div>
          <p className="desks-editor__suggest">
            <span>Or start from:</span>
            {SUGGESTIONS.map((idea) => (
              <button
                type="button"
                className="text-button"
                key={idea}
                disabled={busy !== null}
                onClick={() => {
                  setSubject(idea)
                  void makeDraft(idea)
                }}
              >
                {idea}
              </button>
            ))}
          </p>
          {!hasModel && (
            <p className="settings__help">
              Without a model the draft is basic. Choose one under Writer for a better one.
            </p>
          )}
        </form>
      ) : (
        <div className="desks-editor__draft">
          <p className="settings__help">Here is what Buzz Board would set up. Change anything that is wrong.</p>
          <label className="settings__legend" htmlFor="desk-name">
            Name
          </label>
          <input
            className="settings__input"
            id="desk-name"
            value={draft.name}
            maxLength={40}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <label className="settings__legend" htmlFor="desk-about">
            What it covers
          </label>
          <input
            className="settings__input"
            id="desk-about"
            value={draft.about}
            maxLength={200}
            onChange={(event) => setDraft({ ...draft, about: event.target.value })}
          />
          <label className="settings__legend" htmlFor="desk-topics">
            It will search for (one per line)
          </label>
          <textarea
            className="settings__input sections__mute"
            id="desk-topics"
            rows={Math.max(3, draft.topics.split('\n').length)}
            value={draft.topics}
            onChange={(event) => setDraft({ ...draft, topics: event.target.value })}
          />
          {draft.sections.length > 0 && (
            <>
              <p className="settings__legend">Sections</p>
              <p className="settings__help">{draft.sections.map((section) => section.name).join(' · ')}</p>
            </>
          )}
          <p className="settings__actions">
            <button
              type="button"
              className="button"
              disabled={busy !== null || !draft.name.trim() || !draft.topics.trim()}
              onClick={() => void create()}
            >
              {busy === 'create' ? 'Creating…' : 'Create this desk'}
            </button>
            <button type="button" className="text-button" disabled={busy !== null} onClick={() => setDraft(null)}>
              Start again
            </button>
          </p>
        </div>
      )}

      {message && (
        <p className="settings__message" data-kind={message.kind} role="status">
          {message.text}
        </p>
      )}
    </section>
  )
}
