import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { setUnsaved } from '../lib/unsaved'
import { say } from '../lib/notify'
import { useEffect, useState } from 'react'

interface Section {
  id: string
  name: string
  about: string
  on: boolean
}

interface Reader {
  sections: Section[]
  mute: string[]
}

const OTHER = 'other'

const asJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

/**
 * The magazine's sections, in the reader's own words: what each one is for, which are on, and in what order.
 * Plus a list of subjects never to show. Nothing changes until Save; it applies from the next edition.
 */
export function SectionsEditor({ hasModel }: { hasModel: boolean }) {
  const [sections, setSections] = useState<Section[] | null>(null)
  const [mute, setMute] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  // Reloading, closing the tab or following a desk link asks first too.
  useEffect(() => {
    if (!dirty) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [suggesting, setSuggesting] = useState(false)
  const [suggested, setSuggested] = useState<{ name: string; about: string }[] | null>(null)

  // Leaving Settings asks first while there are unsaved edits.
  useEffect(() => {
    setUnsaved(dirty)
    return () => setUnsaved(false)
  }, [dirty])

  useEffect(() => {
    fetch('/api/reader')
      .then((response) => response.json())
      .then((reader: Reader) => {
        setSections(reader.sections)
        setMute(reader.mute.join('\n'))
      })
      .catch(() => say(setMessage, { kind: 'error', text: 'The sections could not be loaded.' }))
  }, [])

  if (!sections) {
    return message ? (
      <p className="settings__message" data-kind="error">
        {message.text}
      </p>
    ) : null
  }

  const own = sections.filter((section) => section.id !== OTHER)
  const other = sections.find((section) => section.id === OTHER)

  const change = (next: Section[]) => {
    setSections(next)
    setDirty(true)
    setMessage(null)
  }
  const edit = (id: string, part: Partial<Section>) =>
    change(sections.map((section) => (section.id === id ? { ...section, ...part } : section)))
  const move = (index: number, by: 1 | -1) => {
    const next = [...own]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    change([...next, ...(other ? [other] : [])])
  }
  const add = () =>
    change([...own, { id: `new-${Date.now()}`, name: '', about: '', on: true }, ...(other ? [other] : [])])

  const save = async () => {
    if (saving) return
    if (own.some((section) => !section.name.trim())) {
      say(setMessage, { kind: 'error', text: 'Give every section a name, or remove the empty one.' })
      // The problem is at a field, so the reader is taken to it.
      const empty = [...document.querySelectorAll<HTMLInputElement>('.sections__name')].find((field) => !field.value.trim())
      empty?.focus()
      return
    }
    setSaving(true)
    try {
      const response = await fetch(
        '/api/reader',
        asJson('PUT', {
          // New sections get their id from their name on the server.
          sections: sections.map((section) => (section.id.startsWith('new-') ? { ...section, id: '' } : section)),
          mute: mute.split('\n'),
        }),
      )
      if (!response.ok) throw new Error()
      const reader = (await response.json()) as Reader
      setSections(reader.sections)
      setMute(reader.mute.join('\n'))
      setDirty(false)
      say(setMessage, { kind: 'ok', text: 'Saved. It applies from the next edition.' })
    } catch {
      say(setMessage, { kind: 'error', text: 'The sections could not be saved. Check that the local server is running, then try again.' })
    } finally {
      setSaving(false)
    }
  }

  const suggest = async () => {
    setSuggesting(true)
    setSuggested(null)
    setMessage(null)
    try {
      const response = await fetch('/api/sections/suggest', asJson('POST', {}))
      const body = (await response.json()) as { sections: { name: string; about: string }[]; error?: string }
      if (body.sections.length > 0) setSuggested(body.sections)
      else say(setMessage, { kind: 'error', text: body.error ?? 'The model had no suggestions.' })
    } catch {
      say(setMessage, { kind: 'error', text: 'The suggestions could not be loaded.' })
    } finally {
      setSuggesting(false)
    }
  }

  const useSuggested = () => {
    if (!suggested) return
    change([
      ...suggested.map((section, i) => ({ id: `new-${Date.now()}-${i}`, ...section, on: true })),
      ...(other ? [other] : []),
    ])
    setSuggested(null)
  }

  return (
    <section className="settings__group settings__sections" aria-labelledby="sections-title">
      <h3 className="settings__title" id="sections-title">
        Timeline sections
      </h3>
      <p className="settings__help">
        Name a section and say in plain words what belongs there. Only sections that are on appear in your edition, in
        this order.
        {!hasModel && ' With basic grouping, stories are sorted by matching words only; a model sorts far better.'}
      </p>

      <ul className="section-list">
        {own.map((section, index) => (
          <li className="sections__row" key={section.id} data-off={!section.on || undefined}>
            <label className="sections__on">
              <input
                type="checkbox"
                checked={section.on}
                onChange={(event) => edit(section.id, { on: event.target.checked })}
              />
              <span className="visually-hidden">Show {section.name || 'this section'}</span>
            </label>
            <input
              className="settings__input sections__name"
              aria-label="Section name"
              placeholder="Name, such as Football"
              maxLength={40}
              value={section.name}
              onChange={(event) => edit(section.id, { name: event.target.value })}
            />
            <textarea
              className="settings__input sections__about"
              rows={1}
              aria-label={`What belongs in ${section.name || 'this section'}`}
              placeholder="What belongs here, such as Premier League, transfers, results"
              maxLength={200}
              value={section.about}
              onChange={(event) => edit(section.id, { about: event.target.value.replace(/\s*\n\s*/g, ' ') })}
            />
            <span className="sections__tools">
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${section.name || 'section'} up`}
                title="Move up"
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Move ${section.name || 'section'} down`}
                title="Move down"
                disabled={index === own.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${section.name || 'section'}`}
                title="Remove"
                onClick={() => change(sections.filter((s) => s.id !== section.id))}
              >
                <X size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          </li>
        ))}
        {other && (
          <li className="sections__row sections__row--other" data-off={!other.on || undefined}>
            <label className="sections__on">
              <input type="checkbox" checked={other.on} onChange={(event) => edit(OTHER, { on: event.target.checked })} />
              <span className="visually-hidden">Show {other.name}</span>
            </label>
            <span className="sections__fixed">
              <span className="settings__choice-name">{other.name}</span>
              <span className="settings__choice-text">
                Stories that fit none of your sections. Turn it off to see only the sections above.
              </span>
            </span>
          </li>
        )}
      </ul>

      <p className="settings__actions">
        <button type="button" className="text-button" disabled={own.length >= 12} onClick={add}>
          Add a section
        </button>
        <button type="button" className="text-button" disabled={suggesting || !hasModel} onClick={() => void suggest()}>
          {suggesting ? 'Reading your timeline…' : 'Suggest from your timeline'}
        </button>
      </p>
      {!hasModel && (
        <p className="settings__help">Suggestions need a model. Choose one under Writer.</p>
      )}

      {suggested && (
        <div className="settings__message" role="status">
          <p className="settings__choice-name">Your timeline is mostly about:</p>
          <ul className="sections__suggested">
            {suggested.map((section) => (
              <li key={section.name}>
                <strong>{section.name}.</strong> {section.about}
              </li>
            ))}
          </ul>
          <p className="settings__actions">
            <button type="button" className="button" onClick={useSuggested}>
              Use these sections
            </button>
            <button type="button" className="text-button" onClick={() => setSuggested(null)}>
              Keep these
            </button>
          </p>
        </div>
      )}

      <label className="settings__legend sections__mute-label" htmlFor="mute">
        Never show
      </label>
      <p className="settings__help">
        Subjects to leave out of every section, one per line. For example: crypto giveaways, celebrity gossip.
      </p>
      <textarea
        id="mute"
        className="settings__input sections__mute"
        rows={3}
        value={mute}
        onChange={(event) => {
          setMute(event.target.value)
          setDirty(true)
          setMessage(null)
        }}
      />

      {message && (
        <p className="settings__message" data-kind={message.kind} role="status">
          {message.text}
        </p>
      )}
      <p className="settings__actions">
        <button type="button" className="button" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save sections'}
        </button>
        {dirty && <span className="settings__help">Not saved yet.</span>}
      </p>
    </section>
  )
}
