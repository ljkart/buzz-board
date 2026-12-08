import { useEffect, useRef, useState } from 'react'
import { source } from '../data/edition'
import { SectionsEditor } from './SectionsEditor'

type Writer = 'basic' | 'local' | 'openrouter' | 'claude'

interface Saved {
  writer: Writer
  model: string
  /** Last four characters of a saved key, or null. The key itself never reaches the page. */
  openrouterKey: string | null
  anthropicKey: string | null
  writerError: string | null
  lastWriter: string | null
}

interface ModelChoice {
  id: string
  name: string
  free: boolean
  note: string
  suggested?: string
}

const WRITERS: { id: Writer; name: string; text: string }[] = [
  {
    id: 'basic',
    name: 'Basic grouping',
    text: 'No model. Headlines are the first sentence of a post. Free, and no post text is sent to any provider.',
  },
  {
    id: 'local',
    name: 'A model on this computer',
    text: 'Runs in Ollama. Free, and no post text is sent to any provider. Slower, and it keeps the machine busy.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    text: 'Any model on OpenRouter, free or paid, with your own key. The text of your timeline’s posts is sent to OpenRouter.',
  },
  {
    id: 'claude',
    name: 'Claude',
    text: 'Paid per edition. The text of your timeline’s posts is sent to the Anthropic API.',
  },
]

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) throw new Error(`The local server answered ${response.status}.`)
  return (await response.json()) as T
}

const asJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

interface AccountState {
  account: { name: string; handle: string } | null
  signedOut: boolean
  connecting: boolean
  collecting: boolean
  updatedAt: string | null
  lastError: string | null
}

/** The X account whose timeline becomes the edition: connect one, see which it is, or switch. */
function XAccount({
  onAccount,
  signedOutHint,
}: {
  onAccount: (account: AccountState['account'], signedOut: boolean) => void
  /** What the masthead believes. When it disagrees with this section, the server is asked again. */
  signedOutHint: boolean
}) {
  const [state, setState] = useState<AccountState | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [leaving, setLeaving] = useState(false)

  // The masthead shows the same account, so it hears about every change made here, and only then.
  const tellMasthead = useRef(onAccount)
  useEffect(() => {
    tellMasthead.current = onAccount
  })
  useEffect(() => {
    if (state) tellMasthead.current(state.account, state.signedOut)
  }, [state])

  // A sign-out from the masthead menu while this page is open: fetch the truth again.
  const known = state?.signedOut
  useEffect(() => {
    if (known === undefined || known === signedOutHint) return
    api<AccountState>('/api/account')
      .then(setState)
      .catch(() => undefined)
    // Only a change in what the masthead believes should ask again.
  }, [signedOutHint]) // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = async () => {
    setLeaving(false)
    setFailed(null)
    try {
      const response = await fetch('/api/account/signout', asJson('POST', {}))
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        setFailed(body.error ?? 'Signing out failed.')
        return
      }
      setState(await api<AccountState>('/api/account'))
    } catch {
      setFailed('The local server did not answer.')
    }
  }
  // The edition time when a sign-in was started here, to tell when a new one has arrived.
  const [startedAt, setStartedAt] = useState<{ updatedAt: string | null } | null>(null)

  useEffect(() => {
    api<AccountState>('/api/account')
      .then(setState)
      .catch(() => setFailed('The local server did not answer.'))
  }, [])

  const working = Boolean(state?.connecting || state?.collecting)
  useEffect(() => {
    if (!working) return
    const timer = window.setInterval(() => {
      api<AccountState>('/api/account')
        .then(setState)
        .catch(() => undefined)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [working])

  const connect = async (fresh: boolean) => {
    setConfirming(false)
    setFailed(null)
    try {
      const response = await fetch('/api/account/connect', asJson('POST', { switch: fresh }))
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        setFailed(body.error ?? 'The sign-in window could not be opened.')
        return
      }
      setStartedAt({ updatedAt: state?.updatedAt ?? null })
      setState((now) => (now ? { ...now, connecting: true } : now))
    } catch {
      setFailed('The local server did not answer.')
    }
  }

  if (!state) return failed ? <p className="settings__message" data-kind="error">{failed}</p> : null

  const { account } = state
  const ready = startedAt !== null && !working && state.updatedAt !== null && state.updatedAt !== startedAt.updatedAt
  const gaveUp = startedAt !== null && !working && !ready

  return (
    <section className="settings__group settings__account" aria-labelledby="x-account">
      <h3 className="settings__legend" id="x-account">
        X account
      </h3>

      {account ? (
        <p className="settings__account-name">
          <span className="settings__account-state">{state.signedOut ? 'Signed out' : 'Connected'}</span>
          {account.name} <span className="settings__account-handle">@{account.handle}</span>
        </p>
      ) : (
        <p className="settings__account-name">No account connected</p>
      )}

      <p className="settings__help" role="status">
        {state.connecting
          ? 'A Chrome window is open on this computer. Sign in to X there. It closes by itself when you are in.'
          : state.collecting
            ? 'Reading your timeline. The first edition takes a minute or two.'
            : account && state.signedOut
              ? 'Buzz Board is signed out of X, so no new posts are being collected. Sign in again to resume.'
              : account
                ? 'Buzz Board reads this account’s timeline every hour. To use a different X account, connect another one below.'
                : 'Connecting opens a Chrome window on this computer, where you sign in to X yourself. Buzz Board never sees your password.'}
      </p>

      {confirming && account && (
        <p className="settings__message">
          Switching signs @{account.handle} out here. Once another account signs in, the posts and editions stored
          from @{account.handle} are removed from this computer.{' '}
          <button type="button" className="text-button" onClick={() => void connect(true)}>
            Switch
          </button>{' '}
          <button type="button" className="text-button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </p>
      )}
      {leaving && account && (
        <p className="settings__message">
          Sign out of @{account.handle}? The editions already made stay on this computer. No new ones arrive until you
          sign in again.{' '}
          <button type="button" className="text-button" onClick={() => void signOut()}>
            Sign out
          </button>{' '}
          <button type="button" className="text-button" onClick={() => setLeaving(false)}>
            Cancel
          </button>
        </p>
      )}
      {ready && (
        <p className="settings__message" role="status">
          Your edition is ready.{' '}
          <button type="button" className="text-button" onClick={() => window.location.reload()}>
            Open it
          </button>
        </p>
      )}
      {gaveUp && (
        <p className="settings__message" data-kind="error" role="status">
          {account && !state.signedOut
            ? `No new edition yet. ${state.lastError ?? 'There may not be enough new posts.'}`
            : 'The window was closed before anyone signed in.'}
        </p>
      )}
      {failed && (
        <p className="settings__message" data-kind="error" role="status">
          {failed}
        </p>
      )}

      {!working && !confirming && !leaving && (
        <p className="settings__actions">
          {(!account || state.signedOut) && (
            <button type="button" className="button" onClick={() => void connect(false)}>
              {account ? 'Sign in again' : 'Connect X account'}
            </button>
          )}
          {account && (
            <button
              type="button"
              className="text-button"
              onClick={() => setConfirming(true)}
            >
              Connect another account
            </button>
          )}
          {account && !state.signedOut && (
            <button type="button" className="text-button" onClick={() => setLeaving(true)}>
              Sign out
            </button>
          )}
        </p>
      )}
    </section>
  )
}

type Filter = 'suggested' | 'free' | 'all'

/** Who writes the stories, with which model, and the keys for it. Every choice is saved as it is made. */
export function Settings({
  onBack,
  onAccount,
  signedOutHint,
}: {
  onBack: () => void
  onAccount: (account: { name: string; handle: string } | null, signedOut: boolean) => void
  signedOutHint: boolean
}) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const [writer, setWriter] = useState<Writer>('basic')
  const [models, setModels] = useState<{ writer: Writer; list: ModelChoice[]; error?: string } | null>(null)
  const [filter, setFilter] = useState<Filter>('suggested')
  const [search, setSearch] = useState('')
  const [openrouterKey, setOpenrouterKey] = useState('')
  const [anthropicKey, setAnthropicKey] = useState('')
  const [keyCheck, setKeyCheck] = useState<{ ok: boolean; note: string } | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const offline = source === 'demo'

  useEffect(() => {
    if (offline) return
    api<Saved>('/api/settings')
      .then((loaded) => {
        setSaved(loaded)
        setWriter(loaded.writer)
      })
      .catch(() => setMessage({ kind: 'error', text: 'The local server did not answer. Is “npm run serve” running?' }))
  }, [offline])

  useEffect(() => {
    if (offline || writer === 'basic') return
    let current = true
    api<{ models: ModelChoice[]; error?: string }>(`/api/models?writer=${writer}`)
      .then((body) => current && setModels({ writer, list: body.models, error: body.error }))
      .catch(() => current && setModels({ writer, list: [], error: 'The model list could not be loaded.' }))
    return () => {
      current = false
    }
  }, [writer, offline])

  const put = async (body: Record<string, string>, done: string) => {
    try {
      const next = await api<Saved>('/api/settings', asJson('PUT', body))
      setSaved(next)
      setMessage({ kind: 'ok', text: done })
      return next
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Saving failed.' })
      return null
    }
  }

  const chooseWriter = (next: Writer) => {
    setWriter(next)
    setSearch('')
    setFilter('suggested')
    setMessage(null)
    // Basic grouping needs nothing else, so it applies at once. The others apply when a model is picked.
    if (next === 'basic') void put({ writer: 'basic', model: '' }, 'Now using basic grouping. It applies from the next edition.')
  }

  const chooseModel = (choice: ModelChoice) =>
    void put({ writer, model: choice.id }, `Now using ${choice.name}. It applies from the next edition.`)

  const checkKey = async () => {
    setKeyCheck(null)
    try {
      setKeyCheck(await api<{ ok: boolean; note: string }>('/api/key-check'))
    } catch {
      setKeyCheck({ ok: false, note: 'The key could not be checked.' })
    }
  }

  const saveKey = async (which: 'openrouterKey' | 'anthropicKey', value: string) => {
    if (!value.trim()) return
    const next = await put({ [which]: value.trim() }, 'Key saved on this computer.')
    if (!next) return
    setOpenrouterKey('')
    setAnthropicKey('')
    if (which === 'openrouterKey') void checkKey()
  }

  const removeKey = async (which: 'openrouterKey' | 'anthropicKey') => {
    setKeyCheck(null)
    await put({ [which]: '' }, 'Key removed.')
  }

  const writeNow = async () => {
    try {
      await api('/api/publish', asJson('POST', {}))
      setMessage({ kind: 'ok', text: 'Started. Progress is shown at the top of the page.' })
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Could not start.' })
    }
  }

  const loaded = models?.writer === writer
  const list = loaded ? models.list : []
  const hasSuggested = list.some((m) => m.suggested)
  const shownFilter: Filter = writer !== 'openrouter' ? 'all' : filter === 'suggested' && !hasSuggested ? 'free' : filter
  const words = search.trim().toLowerCase()
  const shown = list.filter((m) =>
    words
      ? m.name.toLowerCase().includes(words) || m.id.toLowerCase().includes(words)
      : shownFilter === 'suggested'
        ? Boolean(m.suggested)
        : shownFilter === 'free'
          ? m.free
          : true,
  )
  const inUse = saved && saved.writer === writer ? saved.model : ''
  const inUseName = saved
    ? saved.writer === 'basic'
      ? 'Basic grouping'
      : `${WRITERS.find((w) => w.id === saved.writer)?.name}: ${
          (models?.writer === saved.writer && models.list.find((m) => m.id === saved.model)?.name) ||
          saved.model ||
          'no model chosen yet'
        }`
    : ''
  const needsKey = writer === 'openrouter' && saved !== null && !saved.openrouterKey

  const keyField = (
    which: 'openrouterKey' | 'anthropicKey',
    label: string,
    value: string,
    onValue: (next: string) => void,
    placeholder: string,
    help: string,
  ) => {
    const hint = saved?.[which] ?? null
    return (
      <form
        className="settings__group"
        onSubmit={(event) => {
          event.preventDefault()
          void saveKey(which, value)
        }}
      >
        <label className="settings__legend" htmlFor={which}>
          {label}
        </label>
        <p className="settings__help">{hint ? `A key ending ${hint} is saved. Paste a new one to replace it.` : help}</p>
        <div className="settings__row">
          <input
            id={which}
            className="settings__input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            placeholder={hint ? 'Saved' : placeholder}
            onChange={(event) => onValue(event.target.value)}
          />
          <button type="submit" className="button" disabled={!value.trim()}>
            Save key
          </button>
        </div>
        {hint && (
          <p className="settings__row">
            {which === 'openrouterKey' && (
              <button type="button" className="text-button" onClick={() => void checkKey()}>
                Check key
              </button>
            )}
            <button type="button" className="text-button" onClick={() => void removeKey(which)}>
              Remove key
            </button>
          </p>
        )}
        {which === 'openrouterKey' && keyCheck && (
          <p className="settings__message" data-kind={keyCheck.ok ? 'ok' : 'error'} role="status">
            {keyCheck.note}
          </p>
        )}
      </form>
    )
  }

  return (
    <main className="saved settings">
      <header className="section__head">
        <h2>Settings</h2>
        <p>
          <button type="button" className="text-button" onClick={onBack}>
            Back to the edition
          </button>
          <kbd className="settings__esc" aria-hidden="true">
            Esc
          </kbd>
        </p>
      </header>

      {offline ? (
        <div className="saved__empty">
          <p className="saved__empty-title">Settings need the local server.</p>
          <p className="saved__empty-text">
            You are looking at the demo edition. Start the server with <code>npm run serve</code> in the project folder,
            then reload this page.
          </p>
        </div>
      ) : (
        <>
          <XAccount onAccount={onAccount} signedOutHint={signedOutHint} />
          <SectionsEditor hasModel={saved !== null && saved.writer !== 'basic'} />
          <div className="settings__form">
            <fieldset className="settings__group">
              <legend className="settings__legend">Who writes the stories</legend>
              {saved && (
                <p className="settings__inuse">
                  <span className="settings__account-state">In use</span>
                  {inUseName}
                </p>
              )}
              {WRITERS.map((option) => (
                <label className="settings__choice" key={option.id}>
                  <input
                    type="radio"
                    name="writer"
                    checked={writer === option.id}
                    onChange={() => chooseWriter(option.id)}
                  />
                  <span>
                    <span className="settings__choice-name">{option.name}</span>
                    <span className="settings__choice-text">{option.text}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            {writer === 'openrouter' &&
              keyField(
                'openrouterKey',
                'Step 1 · OpenRouter key',
                openrouterKey,
                setOpenrouterKey,
                'sk-or-…',
                'Paste your own key. It is stored only on this computer and sent only to OpenRouter.',
              )}
            {writer === 'claude' &&
              keyField(
                'anthropicKey',
                'Anthropic key (optional)',
                anthropicKey,
                setAnthropicKey,
                'sk-ant-…',
                'Without a key here, the server uses the sign-in from “ant auth login” on this computer.',
              )}

            {writer !== 'basic' && (
              <div className="settings__group">
                <p className="settings__legend" id="model-label">
                  {writer === 'openrouter' ? 'Step 2 · Model' : 'Model'}
                </p>
                {needsKey && <p className="settings__help">Save a key first; the model is used once a key is there.</p>}
                {loaded && models.error && <p className="settings__help">{models.error}</p>}

                {writer === 'openrouter' && (
                  <div className="settings__row">
                    <input
                      className="settings__input"
                      type="search"
                      aria-label="Search all models"
                      placeholder={`Search all ${list.length} models`}
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                    <div className="quick__filter" role="group" aria-label="Models to list">
                      {(['suggested', 'free', 'all'] as const).map((id) => (
                        <button
                          type="button"
                          key={id}
                          aria-pressed={!words && shownFilter === id}
                          disabled={id === 'suggested' && !hasSuggested}
                          onClick={() => {
                            setSearch('')
                            setFilter(id)
                          }}
                        >
                          {id === 'suggested' ? 'Suggested' : id === 'free' ? 'Free' : 'All'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!loaded ? (
                  <p className="settings__help">Loading models…</p>
                ) : shown.length === 0 ? (
                  <p className="settings__help">
                    {list.length === 0 ? 'No models to choose from.' : 'No model matches. Try another word.'}
                  </p>
                ) : (
                  <ul className="models" aria-labelledby="model-label">
                    {shown.map((choice) => (
                      <li key={choice.id}>
                        <button
                          type="button"
                          className="models__row"
                          aria-pressed={choice.id === inUse}
                          onClick={() => chooseModel(choice)}
                        >
                          <span className="models__name">
                            {choice.name}
                            {choice.id === inUse && <span className="settings__account-state models__tag">In use</span>}
                          </span>
                          <span className="models__note">
                            {[choice.suggested, choice.note].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {writer !== 'local' && (
                  <p className="settings__help">
                    Prices are estimates for an edition of about 150 posts, with a new edition every hour.
                  </p>
                )}
              </div>
            )}

            {saved?.writerError && !message && (
              <p className="settings__message" data-kind="error">
                The last edition fell back to basic grouping. {saved.writerError}
              </p>
            )}
            {message && (
              <p className="settings__message" data-kind={message.kind} role="status">
                {message.text}
              </p>
            )}

            <p className="settings__actions">
              <button type="button" className="button" onClick={() => void writeNow()}>
                Write an edition now
              </button>
            </p>
          </div>
        </>
      )}
    </main>
  )
}
