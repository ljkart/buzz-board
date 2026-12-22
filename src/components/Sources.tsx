import { ConfirmButton } from './ConfirmButton'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { notify } from '../lib/notify'
import { when } from '../lib/when.ts'

type State = 'working' | 'ready' | 'empty' | 'failing' | 'off'

interface Source {
  id: string
  name: string
  state: State
  note: string
  checkedAt: string | null
  /** How it is connected, in a few words. */
  via: string | null
  /** The account it reads as, when known. */
  account: string | null
  /** How many items the last search gave. */
  items: number | null
  /** False when turned off: desks do not search it. */
  on: boolean
}

interface Answer {
  sources: Source[]
  checkedAt: string | null
  /** Names of the keys that have a value on this computer. Never the values. */
  saved: string[]
  skill: boolean
  /** Ids of the sources being tested right now. */
  checking: string[]
  /** The site whose sign-in window is open in Chrome, if any. */
  signingIn?: string | null
  /** Which sites Buzz Board's own Chrome is signed in to. */
  browser?: Record<string, boolean>
  error?: string
}

const STATE_WORD: Record<State, string> = {
  working: 'Connected',
  empty: 'Connected',
  ready: 'Not checked yet',
  failing: 'Problem',
  off: 'Not connected',
}

/** What a source is used for, where its name alone does not say. */
const USED_FOR: Record<string, string> = { x: 'Posts about a desk’s topic' }

interface Field {
  key: string
  label: string
  placeholder: string
}

interface Setup {
  /** What connecting takes, in one or two sentences. */
  text: string
  fields?: Field[]
  /** A command to run in a terminal, when that is the way in. */
  command?: string
  browser?: boolean
  /** Signing in once, in Buzz Board's own Chrome window, is the main way in. */
  signIn?: { intro: string; other: string }
}

const SCRAPECREATORS: Field = { key: 'SCRAPECREATORS_API_KEY', label: 'ScrapeCreators key', placeholder: 'Paste the key' }

const SETUP: Record<string, Setup> = {
  reddit: {
    signIn: {
      intro:
        'Sign in to Reddit once, in a Chrome window Buzz Board opens for you. It then reads Reddit as you, at a person’s pace. Buzz Board never sees your password.',
      other: 'Other ways to connect',
    },
    text: 'Free: make your own Reddit app. At reddit.com/prefs/apps choose “create another app”, pick the type “script”, and put http://localhost:8080 as the redirect uri. The ID is the short code under the app’s name; the secret is beside it. A ScrapeCreators key works instead, but is paid after 100 searches.',
    fields: [
      { key: 'REDDIT_CLIENT_ID', label: 'Reddit app ID', placeholder: 'The short code under the app name' },
      { key: 'REDDIT_CLIENT_SECRET', label: 'Reddit app secret', placeholder: 'Paste the secret' },
      { key: 'SCRAPECREATORS_API_KEY', label: 'ScrapeCreators key (instead)', placeholder: 'Paste the key' },
    ],
  },
  x: {
    text: 'The simplest way: sign in to x.com in Chrome, Firefox or Safari on this computer, then let Buzz Board use that sign-in. It replaces any X cookies saved earlier. An xAI key works too.',
    browser: true,
    fields: [{ key: 'XAI_API_KEY', label: 'xAI key (instead)', placeholder: 'xai-…' }],
  },
  youtube: {
    text: 'YouTube needs no account. It needs yt-dlp, a free program, on this computer. Run this in a terminal:',
    command: 'brew install yt-dlp',
  },
  hackernews: { text: 'Hacker News is open to everyone. There is nothing to connect.' },
  polymarket: { text: 'Polymarket is open to everyone. There is nothing to connect.' },
  web: {
    text: 'News sites are found through a search service. Exa gives 1,000 free searches a month at exa.ai. A Brave Search key works too.',
    fields: [
      { key: 'EXA_API_KEY', label: 'Exa key', placeholder: 'Paste the key' },
      { key: 'BRAVE_API_KEY', label: 'Brave key (instead)', placeholder: 'Paste the key' },
    ],
  },
  bluesky: {
    text: 'Use an app password, not your main one. In Bluesky: Settings, Privacy and security, App passwords.',
    fields: [
      { key: 'BSKY_HANDLE', label: 'Handle', placeholder: 'you.bsky.social' },
      { key: 'BSKY_APP_PASSWORD', label: 'App password', placeholder: 'xxxx-xxxx-xxxx-xxxx' },
    ],
  },
  tiktok: { text: 'TikTok comes through ScrapeCreators: 100 free searches at scrapecreators.com.', fields: [SCRAPECREATORS] },
  instagram: {
    text: 'Instagram comes through ScrapeCreators: 100 free searches at scrapecreators.com.',
    fields: [SCRAPECREATORS],
  },
}

/** One sentence on how a test ended, for the row that asked for it. */
const outcome = (source: Source): { kind: 'ok' | 'error'; text: string } =>
  source.state === 'working'
    ? { kind: 'ok', text: `${source.name} is connected and working. ${source.note}` }
    : source.state === 'empty'
      ? { kind: 'ok', text: `${source.name} answered, but found nothing this time. It is connected.` }
      : { kind: 'error', text: `${source.name} has a problem. ${source.note}` }

/** Saving a ScrapeCreators key changes what three sources can do, so all three are tested. */
const affected = (id: string, keys: string[]): string[] =>
  keys.includes('SCRAPECREATORS_API_KEY') ? [...new Set([id, 'tiktok', 'instagram'])] : [id]

async function ask(path: string, init?: RequestInit): Promise<Answer> {
  const response = await fetch(path, init)
  const body = (await response.json().catch(() => ({}))) as Answer
  if (!response.ok) throw new Error(body.error ?? `The local server answered ${response.status}.`)
  return body
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

/** Where the news comes from: every source, whether it works, and how to connect the ones that do not. */
export function Sources({ timeline }: { timeline: ReactNode }) {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  // What happened last, said beside the row it is about. `id` is null for the list as a whole.
  const [message, setMessage] = useState<{ id: string | null; kind: 'ok' | 'error' | 'wait'; text: string } | null>(null)
  // Rows whose test has just ended, marked for a few seconds so the eye finds them.
  const [fresh, setFresh] = useState<string[]>([])
  const wasChecking = useRef<string[]>([])

  useEffect(() => {
    ask('/api/sources')
      .then(setAnswer)
      .catch(() => setMessage({ id: null, kind: 'error', text: 'The list of sources could not be loaded.' }))
  }, [])

  // While any source is being tested, ask again often, so each row changes as soon as its own test ends.
  const checking = answer?.checking ?? []
  const isChecking = checking.length > 0
  const signingIn = answer?.signingIn ?? null
  const wasSigningIn = useRef<string | null>(null)
  useEffect(() => {
    if (!isChecking && !signingIn) return
    const timer = window.setInterval(() => {
      ask('/api/sources')
        .then(setAnswer)
        .catch(() => undefined)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [isChecking, signingIn])

  // When a sign-in window closes, say how it ended in that source's row.
  useEffect(() => {
    if (!answer) return
    const was = wasSigningIn.current
    wasSigningIn.current = answer.signingIn ?? null
    if (!was || answer.signingIn) return
    const name = answer.sources.find((s) => s.id === was)?.name ?? 'It'
    if (answer.browser?.[was]) {
      wasChecking.current = [...new Set([...wasChecking.current, was])]
      setMessage({ id: was, kind: 'wait', text: `Signed in. Checking ${name} now…` })
    } else {
      setMessage({ id: was, kind: 'error', text: 'The sign-in window was closed before anyone signed in.' })
    }
  }, [answer])

  // A test that has just ended reports its outcome where it was asked for.
  useEffect(() => {
    if (!answer) return
    const done = wasChecking.current.filter((id) => !answer.checking.includes(id))
    wasChecking.current = answer.checking
    if (done.length === 0) return
    setFresh((now) => [...new Set([...now, ...done])])
    const timer = window.setTimeout(() => setFresh((now) => now.filter((id) => !done.includes(id))), 6000)
    setMessage((now) => {
      if (now?.id && done.includes(now.id)) {
        const source = answer.sources.find((s) => s.id === now.id)
        return source ? { id: source.id, ...outcome(source) } : now
      }
      if (now?.id === null && now.kind === 'wait' && answer.checking.length === 0) {
        const used = answer.sources.filter((s) => s.on)
        const working = used.filter((s) => s.state === 'working' || s.state === 'empty').length
        return { id: null, kind: 'ok', text: `Checked. ${working} of ${used.length} sources are connected and working.` }
      }
      return now
    })
    return () => window.clearTimeout(timer)
  }, [answer])

  // A finished action is also said in the notice line, which is seen wherever the page is scrolled.
  useEffect(() => {
    if (message && message.kind !== 'wait') notify(message.text, { kind: message.kind })
  }, [message])

  const toggle = (id: string) => {
    setOpen((now) => (now === id ? null : id))
    setValues({})
    setMessage((now) => (now?.kind === 'wait' ? now : null))
  }

  const test = async (ids: string[] | null, about: string | null, waiting: string) => {
    setMessage({ id: about, kind: 'wait', text: waiting })
    try {
      const started = await ask('/api/sources/test', json('POST', ids ? { ids } : {}))
      wasChecking.current = [...new Set([...wasChecking.current, ...started.checking])]
      setAnswer((now) => (now ? { ...now, checking: started.checking } : now))
    } catch (error) {
      setMessage({ id: about, kind: 'error', text: error instanceof Error ? error.message : 'The check could not start.' })
    }
  }

  const save = async (source: Source, changes: Record<string, string>) => {
    setBusy(true)
    setMessage({ id: source.id, kind: 'wait', text: 'Saving…' })
    try {
      setAnswer(await ask('/api/sources/keys', json('PUT', changes)))
      setValues({})
      // Saved is not the same as working, so the source is tried at once and says how it went.
      await test(affected(source.id, Object.keys(changes)), source.id, `Saved. Checking ${source.name} now…`)
    } catch (error) {
      setMessage({ id: source.id, kind: 'error', text: error instanceof Error ? error.message : 'Saving failed.' })
    } finally {
      setBusy(false)
    }
  }

  const signIn = async (source: Source, another = false) => {
    setMessage({ id: source.id, kind: 'wait', text: `A Chrome window is open. Sign in to ${source.name} there; it closes by itself when you are in.` })
    try {
      await ask(`/api/sources/${source.id}/connect`, json('POST', { switch: another }))
      wasSigningIn.current = source.id
      setAnswer((now) => (now ? { ...now, signingIn: source.id } : now))
    } catch (error) {
      setMessage({ id: source.id, kind: 'error', text: error instanceof Error ? error.message : 'The window could not be opened.' })
    }
  }

  const turn = async (source: Source, on: boolean) => {
    setBusy(true)
    try {
      setAnswer(await ask(`/api/sources/${source.id}/on`, json('PUT', { on })))
      setOpen(null)
      setMessage({
        id: source.id,
        kind: 'ok',
        text: on ? `${source.name} is on. Desks search it from their next edition.` : `${source.name} is off. Desks no longer search it.`,
      })
    } catch (error) {
      setMessage({ id: source.id, kind: 'error', text: error instanceof Error ? error.message : 'That could not be saved.' })
    } finally {
      setBusy(false)
    }
  }

  const signOutOf = async (source: Source) => {
    setBusy(true)
    try {
      setAnswer(await ask(`/api/sources/${source.id}/signout`, json('POST', {})))
      setMessage({ id: source.id, kind: 'ok', text: `Signed out of ${source.name} in Buzz Board’s Chrome.` })
    } catch (error) {
      setMessage({ id: source.id, kind: 'error', text: error instanceof Error ? error.message : 'Signing out failed.' })
    } finally {
      setBusy(false)
    }
  }

  const said = (id: string | null) =>
    message && message.id === id ? (
      <p className="settings__message sources__said" data-kind={message.kind} role="status">
        {message.text}
      </p>
    ) : null

  const panel = (source: Source) => {
    const setup = SETUP[source.id]
    if (!setup) return null
    const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()))
    const waiting = busy || checking.includes(source.id)
    return (
      <form
        className="sources__panel"
        onSubmit={(event) => {
          event.preventDefault()
          if (Object.keys(filled).length > 0) void save(source, filled)
        }}
      >
        {source.state !== 'off' && (
          <p className="settings__actions">
            <button
              type="button"
              className="button"
              disabled={waiting}
              onClick={() => void test([source.id], source.id, `Checking ${source.name} now…`)}
            >
              {checking.includes(source.id) ? 'Checking…' : 'Check now'}
            </button>
            <span className="settings__help">Runs one small search to confirm {source.name} is connected and answering.</span>
          </p>
        )}
        {setup.signIn && (
          <>
            <p className="settings__help">{setup.signIn.intro}</p>
            <p className="settings__actions">
              {answer?.browser?.[source.id] ? (
                <>
                  <span className="sources__saved">Signed in{source.account ? ` as ${source.account}` : ''}.</span>
                  <button type="button" className="text-button" disabled={waiting || signingIn !== null} onClick={() => void signIn(source, true)}>
                    Use another account
                  </button>
                  <ConfirmButton
                    label="Sign out"
                    confirm={`Yes, sign out of ${source.name}`}
                    cancel="Stay signed in"
                    disabled={waiting}
                    onConfirm={() => void signOutOf(source)}
                  />
                </>
              ) : (
                <button type="button" className="button" disabled={waiting || signingIn !== null} onClick={() => void signIn(source)}>
                  {signingIn === source.id ? 'Waiting for you to sign in…' : `Sign in to ${source.name}`}
                </button>
              )}
            </p>
            <p className="settings__legend sources__other">{setup.signIn.other}</p>
          </>
        )}
        <p className="settings__help">{setup.text}</p>
        {setup.command && <code className="sources__command">{setup.command}</code>}
        {setup.browser && (
          <p>
            <button
              type="button"
              className="button"
              disabled={waiting}
              onClick={() => void save(source, { FROM_BROWSER: 'auto', AUTH_TOKEN: '', CT0: '' })}
            >
              Use your browser’s X sign-in
            </button>
          </p>
        )}
        {setup.fields?.map((field) => {
          const has = answer?.saved.includes(field.key)
          return (
            <label className="sources__field" key={field.key}>
              <span className="settings__legend">
                {field.label}
                {has && <span className="sources__saved"> · saved</span>}
              </span>
              <input
                className="settings__input"
                type={field.key === 'BSKY_HANDLE' || field.key === 'REDDIT_CLIENT_ID' ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                placeholder={has ? 'Paste a new one to replace it' : field.placeholder}
                value={values[field.key] ?? ''}
                onChange={(event) => setValues((now) => ({ ...now, [field.key]: event.target.value }))}
              />
            </label>
          )
        })}
        {setup.fields && (
          <p className="settings__actions">
            <button type="submit" className="button" disabled={waiting || Object.keys(filled).length === 0}>
              {busy ? 'Saving…' : checking.includes(source.id) ? 'Checking…' : 'Save and check'}
            </button>
            <span className="settings__help">Kept on this computer, in the same file the last30days skill reads.</span>
          </p>
        )}
        {setup.fields?.some((field) => answer?.saved.includes(field.key)) && (
          <p className="settings__actions">
            {removing === source.id ? (
              <>
                <button
                  type="button"
                  className="text-button"
                  disabled={waiting}
                  onClick={() => {
                    setRemoving(null)
                    void save(source, Object.fromEntries((setup.fields ?? []).filter((f) => answer?.saved.includes(f.key)).map((f) => [f.key, ''])))
                  }}
                >
                  Yes, remove {(setup.fields ?? []).filter((f) => answer?.saved.includes(f.key)).length === 1 ? 'it' : 'them'}
                </button>
                <button type="button" className="text-button" onClick={() => setRemoving(null)}>
                  Keep
                </button>
              </>
            ) : (
              <button type="button" className="text-button" onClick={() => setRemoving(source.id)}>
                Disconnect: remove the saved {setup.fields.filter((f) => answer?.saved.includes(f.key)).length === 1 ? 'key' : 'keys'}
              </button>
            )}
            {setup.fields.some((f) => f.key === 'SCRAPECREATORS_API_KEY' && answer?.saved.includes(f.key)) && (
              <span className="settings__help">The ScrapeCreators key is shared by Reddit, TikTok and Instagram.</span>
            )}
          </p>
        )}
        <p className="settings__actions sources__off">
          <button type="button" className="text-button" disabled={waiting} onClick={() => void turn(source, false)}>
            Turn off {source.name}
          </button>
          <span className="settings__help">Desks stop searching it. Its sign-in or keys are kept, so you can turn it on again.</span>
        </p>
      </form>
    )
  }

  const total = answer?.sources.filter((source) => source.on).length ?? 0
  return (
    <section className="settings__group sources" aria-labelledby="sources-title">
      <h3 className="settings__title" id="sources-title">
        Sources
      </h3>
      <p className="settings__help">
        Where the news comes from. Your X timeline makes the main edition; the rest are searched for each desk. Use
        Manage to check a source, switch account or disconnect it.
      </p>
      <div className="sources__head" aria-hidden="true">
        <span>Source</span>
        <span>Account</span>
        <span>Status</span>
        <span>Last read</span>
      </div>

      <ul className="sources__list" aria-busy={isChecking}>
        {timeline}
        {/* Sources that are off sit at the foot, out of the way. */}
        {[...(answer?.sources ?? [])].sort((a, b) => Number(!a.on) - Number(!b.on)).map((source) => {
          const isOpen = open === source.id
          const beingChecked = checking.includes(source.id)
          if (!source.on) {
            return (
              <li className="sources__row" key={source.id} data-state="off" data-turned-off>
                <span className="sources__name">{source.name}</span>
                <span className="sources__account">Not used</span>
                <span className="sources__state">Off</span>
                <span className="sources__when">–</span>
                <span className="sources__actions">
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Turn on ${source.name}`}
                    disabled={busy}
                    onClick={() => void turn(source, true)}
                  >
                    Turn on
                  </button>
                </span>
                {said(source.id)}
              </li>
            )
          }
          return (
            <li
              className="sources__row"
              key={source.id}
              data-state={beingChecked ? 'checking' : source.state}
              data-fresh={fresh.includes(source.id) || undefined}
            >
              <span className="sources__name">
                {source.name}
                {USED_FOR[source.id] && <small>{USED_FOR[source.id]}</small>}
              </span>
              <span className="sources__account">
                {source.account ? <strong>{source.account}</strong> : (source.via ?? 'None')}
                {source.account && source.via && <small>{source.via}</small>}
              </span>
              <span className="sources__state">{beingChecked ? 'Checking' : STATE_WORD[source.state]}</span>
              <span className="sources__when">
                {source.checkedAt ? when(source.checkedAt) : 'Never'}
                {source.checkedAt && source.items !== null && source.state !== 'failing' && (
                  <small>
                    {source.items} {source.items === 1 ? 'item' : 'items'}
                  </small>
                )}
              </span>
              <span className="sources__actions">
                <button
                  type="button"
                  className="text-button"
                  aria-label={`${isOpen ? 'Close' : source.state === 'off' ? 'Connect' : 'Manage'} ${source.name}`}
                  aria-expanded={isOpen}
                  onClick={() => toggle(source.id)}
                >
                  {isOpen ? 'Close' : source.state === 'off' ? 'Connect' : 'Manage'}
                </button>
              </span>
              {beingChecked ? (
                <p className="sources__problem">Running one small search. This can take up to a minute.</p>
              ) : (
                (source.state === 'failing' || source.state === 'off') && <p className="sources__problem">{source.note}</p>
              )}
              {said(source.id)}
              {isOpen && panel(source)}
            </li>
          )
        })}
      </ul>

      {answer && !answer.skill && (
        <p className="settings__message" data-kind="error">
          The last30days skill was not found on this computer, so desks cannot be searched.
        </p>
      )}
      {said(null)}
      {answer?.skill && (
        <p className="settings__actions sources__foot">
          <button
            type="button"
            className="text-button"
            disabled={isChecking}
            onClick={() => void test(null, null, 'Checking every source. Each row updates as its own check ends.')}
          >
            {isChecking ? `Checking ${checking.length} of ${total}…` : 'Check all sources now'}
          </button>
        </p>
      )}
    </section>
  )
}
