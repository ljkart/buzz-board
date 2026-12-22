import { ConfirmButton } from './ConfirmButton'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { DeskInfo } from '../data/edition'
import { when } from '../lib/when.ts'
import { say } from '../lib/notify'
import { source } from '../data/edition'
import { DesksEditor } from './DesksEditor'
import { SectionsEditor } from './SectionsEditor'
import { Sources } from './Sources'

type Writer = 'basic' | 'local' | 'openrouter' | 'claude'

interface Saved {
  writer: Writer
  model: string
  /** OpenRouter only: the model asked when the first one fails. Empty for none. */
  backupModel: string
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
  /** Which of X's home tabs is read. */
  tab?: 'for-you' | 'following'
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
  const [open, setOpen] = useState(false)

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

  const chooseTab = async (tab: 'for-you' | 'following') => {
    setFailed(null)
    try {
      await api('/api/account/tab', asJson('PUT', { tab }))
      setState((now) => (now ? { ...now, tab } : now))
    } catch {
      setFailed('The choice could not be saved.')
    }
  }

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

  if (!state) {
    return failed ? (
      <li className="sources__row" data-state="failing">
        <span className="sources__name">X timeline</span>
        <span className="sources__state">Not working</span>
        <span className="sources__note">{failed}</span>
      </li>
    ) : null
  }

  const { account } = state
  const ready = startedAt !== null && !working && state.updatedAt !== null && state.updatedAt !== startedAt.updatedAt
  const gaveUp = startedAt !== null && !working && !ready
  const rowState = !account ? 'off' : state.signedOut ? 'failing' : 'working'

  return (
    <li className="sources__row" data-state={rowState}>
      <span className="sources__name">
        X timeline
        <small>Your main edition</small>
      </span>
      <span className="sources__account">{account ? <strong>@{account.handle}</strong> : 'None'}</span>
      <span className="sources__state">
        {working ? 'Connecting' : !account ? 'Not connected' : state.signedOut ? 'Signed out' : 'Connected'}
      </span>
      <span className="sources__when">
        {state.updatedAt ? when(state.updatedAt) : 'Never'}
        {account && <small>{state.tab === 'following' ? 'Following' : 'For you'}, hourly</small>}
      </span>
      <span className="sources__actions">
        {!working &&
          (!account || state.signedOut ? (
            <button type="button" className="text-button" onClick={() => void connect(false)}>
              {account ? 'Sign in again' : 'Connect'}
            </button>
          ) : (
            <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Close' : 'Manage'}
            </button>
          ))}
      </span>
      {(working || !account || state.signedOut) && (
        <p className="sources__problem" role="status">
          {state.connecting
            ? 'A Chrome window is open on this computer. Sign in to X there. It closes by itself when you are in.'
            : state.collecting
              ? 'Reading your timeline. The first edition takes a minute or two.'
              : account
                ? `@${account.handle} is signed out, so the main edition is not updating.`
                : 'Sign in to X in a Chrome window on this computer. Buzz Board never sees your password.'}
        </p>
      )}

      {open && account && !working && !confirming && !leaving && (
        <div className="sources__panel">
          <p className="settings__actions">
            <span className="sources__tab" role="group" aria-label="Which X tab to read">
              Read the tab:
              {(['for-you', 'following'] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  className="text-button"
                  aria-pressed={(state.tab ?? 'for-you') === tab}
                  onClick={() => void chooseTab(tab)}
                >
                  {tab === 'for-you' ? 'For you' : 'Following'}
                </button>
              ))}
            </span>
          </p>
          <p className="settings__actions">
            <span className="sources__saved">Signed in as @{account.handle}.</span>
            <button type="button" className="text-button" onClick={() => setConfirming(true)}>
              Use another account
            </button>
            {!state.signedOut && (
              <button type="button" className="text-button" onClick={() => setLeaving(true)}>
                Sign out
              </button>
            )}
          </p>
        </div>
      )}

      {confirming && account && (
        <p className="settings__message sources__wide">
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
        <p className="settings__message sources__wide">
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
        <p className="settings__message sources__wide" role="status">
          Your edition is ready.{' '}
          <button type="button" className="text-button" onClick={() => window.location.reload()}>
            Open it
          </button>
        </p>
      )}
      {gaveUp && (
        <p className="settings__message sources__wide" data-kind="error" role="status">
          {account && !state.signedOut
            ? `No new edition yet. ${state.lastError ?? 'There may not be enough new posts.'}`
            : 'The window was closed before anyone signed in.'}
        </p>
      )}
      {failed && (
        <p className="settings__message sources__wide" data-kind="error" role="status">
          {failed}
        </p>
      )}
    </li>
  )
}

type Filter = 'suggested' | 'free' | 'all'

/** Who writes the stories, with which model, and the keys for it. Every choice is saved as it is made. */
export function Settings({
  onBack,
  onAccount,
  onDesks,
  signedOutHint,
}: {
  onBack: () => void
  onDesks?: (desks: DeskInfo[]) => void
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
  // The writer is chosen once and rarely changed, so its choices stay folded away until asked for.
  const [changing, setChanging] = useState(false)
  const offline = source === 'demo'
  // The server stopped answering after the page loaded: one message for the whole page, with a way to try again.
  const [unreachable, setUnreachable] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (offline) return
    api<Saved>('/api/settings')
      .then((loaded) => {
        setSaved(loaded)
        setWriter(loaded.writer)
      })
      .catch(() => setUnreachable(true))
  }, [offline, attempt])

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
      say(setMessage, { kind: 'ok', text: done })
      return next
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'Saving failed.' })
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

  const chooseBackup = (id: string) =>
    void put(
      { backupModel: id },
      id ? 'Backup model saved. It is asked only when the first model fails.' : 'No backup model. A failed edition is grouped without a model.',
    )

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
      say(setMessage, { kind: 'ok', text: 'Started. Progress is shown at the top of the page.' })
    } catch (error) {
      say(setMessage, { kind: 'error', text: error instanceof Error ? error.message : 'Could not start.' })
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
  const nameOf = (id: string) => (models?.writer === 'openrouter' && models.list.find((m) => m.id === id)?.name) || id
  const backup = saved?.writer === 'openrouter' && saved.backupModel !== saved.model ? saved.backupModel : ''
  // The suggested models, and whichever one is saved, so the choice never vanishes from its own list.
  const backupChoices = list.filter((m) => m.id !== inUse && (m.suggested || m.id === backup))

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
            <ConfirmButton label="Remove key" confirm="Yes, remove the key" cancel="Keep it" onConfirm={() => void removeKey(which)} />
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
      ) : unreachable ? (
        <div className="saved__empty" role="alert">
          <p className="saved__empty-title">The local server did not answer.</p>
          <p className="saved__empty-text">
            Settings are kept by the server on this computer. Check that <code>npm run serve</code> is still running in
            the project folder, then try again. Nothing you saved is lost.
          </p>
          <button
            type="button"
            className="button"
            onClick={() => {
              setUnreachable(false)
              setAttempt(attempt + 1)
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <Fragment key={attempt}>
          {!saved && (
            <p className="settings__help" role="status">
              Loading your settings…
            </p>
          )}
          <nav className="settings__jump" aria-label="Settings sections">
            <a href="#sources-title">Sources</a>
            <a href="#desks-title">Desks</a>
            <a href="#sections-title">Timeline sections</a>
            <a href="#writer-title">Writer</a>
          </nav>
          <Sources timeline={<XAccount onAccount={onAccount} signedOutHint={signedOutHint} />} />
          <DesksEditor hasModel={saved !== null && saved.writer !== 'basic'} onChange={onDesks} />
          <SectionsEditor hasModel={saved !== null && saved.writer !== 'basic'} />
          <div className="settings__form">
            <fieldset className="settings__group">
              <legend className="settings__title" id="writer-title">Writer</legend>
              <p className="settings__help">What turns the posts into headlines and summaries.</p>
              {saved && (
                <p className="settings__inuse">
                  {inUseName}
                  {backup && `, then ${nameOf(backup)} if that fails`}{' '}
                  <button type="button" className="text-button" aria-expanded={changing} onClick={() => setChanging(!changing)}>
                    {changing ? 'Done' : 'Change'}
                  </button>
                </p>
              )}
              {changing &&
                WRITERS.map((option) => (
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

            {changing &&
              writer === 'openrouter' &&
              keyField(
                'openrouterKey',
                'Step 1 · OpenRouter key',
                openrouterKey,
                setOpenrouterKey,
                'sk-or-…',
                'Paste your own key. It is stored only on this computer and sent only to OpenRouter.',
              )}
            {changing &&
              writer === 'claude' &&
              keyField(
                'anthropicKey',
                'Anthropic key (optional)',
                anthropicKey,
                setAnthropicKey,
                'sk-ant-…',
                'Without a key here, the server uses the sign-in from “ant auth login” on this computer.',
              )}

            {changing && writer !== 'basic' && (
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

            {changing && writer === 'openrouter' && saved?.writer === 'openrouter' && inUse && loaded && (
              <div className="settings__group">
                <label className="settings__legend" htmlFor="backup-model">
                  Step 3 · Backup model
                </label>
                <p className="settings__help">
                  Asked only when the first model fails or is busy, so the edition is still written. If the first model
                  is free, a cheap paid one here costs nothing on most days.
                </p>
                <select
                  id="backup-model"
                  className="settings__input settings__select"
                  value={backup}
                  onChange={(event) => chooseBackup(event.target.value)}
                >
                  <option value="">None: group the posts without a model</option>
                  {backupChoices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {[choice.name, choice.suggested, choice.note].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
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
              <button type="button" className="text-button" onClick={() => void writeNow()}>
                Write a timeline edition now
              </button>
            </p>
          </div>
        </Fragment>
      )}
    </main>
  )
}
