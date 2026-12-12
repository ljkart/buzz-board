import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { saveSourcesOff, sourcesOff } from './config.ts'
import { getMeta, setMeta } from './db.ts'
import { ENV_FILE, redditWay } from './reddit.ts'
import { SKILL_DIR, probe } from './research.ts'

/**
 * The places a desk is searched, and whether each one works. Buzz Board connects to them the way the
 * last30days skill does: through the skill's own key file (~/.config/last30days/.env). Keys are written
 * there and never sent back to the page; the page only learns which names have a value.
 */

/** `ready` has what it needs but has not been searched; `empty` was searched and gave nothing. */
export type SourceState = 'working' | 'ready' | 'empty' | 'failing' | 'off'

export interface SourceStatus {
  id: string
  name: string
  state: SourceState
  /** When this source was last searched or tested. */
  checkedAt: string | null
  /** One plain sentence: what happened last time, or what is missing. */
  note: string
  /** How it is connected, in a few words. Null when it is not. */
  via: string | null
  /** The account it reads as, when there is one and it is known. */
  account: string | null
  /** How many items the last search gave. Null when it has not been searched. */
  items: number | null
  /** False when the reader has turned it off: desks do not search it. */
  on: boolean
}

/** What one source gave in the most recent search. */
export interface SourceResult {
  items: number
  error: string | null
  at?: string
}

const NAMES: [id: string, name: string][] = [
  ['reddit', 'Reddit'],
  ['x', 'X search'],
  ['youtube', 'YouTube'],
  ['hackernews', 'Hacker News'],
  ['web', 'News sites'],
  ['bluesky', 'Bluesky'],
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram'],
  ['polymarket', 'Polymarket'],
]

/** The names a reader may save, and nothing else in that file is ever touched. */
const KEYS = new Set([
  'SCRAPECREATORS_API_KEY',
  'REDDIT_CLIENT_ID',
  'REDDIT_CLIENT_SECRET',
  'EXA_API_KEY',
  'BRAVE_API_KEY',
  'XAI_API_KEY',
  'AUTH_TOKEN',
  'CT0',
  'BSKY_HANDLE',
  'BSKY_APP_PASSWORD',
  'FROM_BROWSER',
])

type Diagnosis = Record<string, unknown>

let cached: { at: number; value: Diagnosis | null } | null = null

/** Asks the skill which sources it has what it needs for. Cached briefly: it starts Python each time. */
function diagnose(): Promise<Diagnosis | null> {
  if (cached && Date.now() - cached.at < 30_000) return Promise.resolve(cached.value)
  const script = path.join(SKILL_DIR, 'scripts', 'last30days.py')
  if (!existsSync(script)) return Promise.resolve(null)
  return new Promise((resolve) => {
    execFile('python3', [script, '--diagnose'], { cwd: SKILL_DIR, timeout: 30_000 }, (error, stdout) => {
      let value: Diagnosis | null = null
      if (!error) {
        try {
          value = JSON.parse(stdout.slice(stdout.indexOf('{'))) as Diagnosis
        } catch {
          value = null
        }
      }
      cached = { at: Date.now(), value }
      resolve(value)
    })
  })
}

const connected = (id: string, d: Diagnosis): boolean => {
  if (id === 'reddit') return redditWay() !== null || d.reddit_public === true || d.openai === true
  if (id === 'x') return Boolean(d.x_source) || d.xai === true || d.bird_authenticated === true
  if (id === 'web') return Boolean(d.web_search_backend)
  return d[id] === true
}

const BROWSERS: Record<string, string> = { chrome: 'Chrome', firefox: 'Firefox', safari: 'Safari', edge: 'Edge', brave: 'Brave' }

/** The value saved under a name that is not a secret, such as a handle. */
function savedValue(name: string): string {
  for (const line of lines().reverse()) {
    if (keyOf(line) === name) return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

/** How a source is connected and as whom. Exported for tests. */
export function connectionOf(id: string, d: Diagnosis, saved: string[]): { via: string | null; account: string | null } {
  const has = (name: string) => saved.includes(name)
  if (id === 'reddit') {
    const way = redditWay()
    if (way === 'browser') return { via: 'Signed in, in Buzz Board’s Chrome', account: getMeta('reddit:account') ? `u/${getMeta('reddit:account')}` : null }
    if (way === 'app') return { via: 'Your Reddit app', account: null }
    if (has('SCRAPECREATORS_API_KEY')) return { via: 'ScrapeCreators key', account: null }
    return d.reddit_public === true ? { via: 'No account needed', account: null } : { via: null, account: null }
  }
  if (id === 'x') {
    if (d.x_source === 'bird' || d.bird_authenticated === true) {
      const browser = BROWSERS[String(d.x_method ?? '').replace(/^browser-/, '')]
      const name = typeof d.bird_username === 'string' && !/^env\b/.test(d.bird_username) ? `@${d.bird_username.replace(/^@/, '')}` : null
      return {
        via: has('AUTH_TOKEN') ? 'Saved X sign-in' : `Your X sign-in, from ${browser ?? 'your browser'}`,
        account: name,
      }
    }
    return d.xai === true ? { via: 'xAI key', account: null } : { via: null, account: null }
  }
  if (id === 'youtube') return d.youtube === true ? { via: 'No account needed', account: null } : { via: null, account: null }
  if (id === 'web') {
    const backend = String(d.web_search_backend ?? '')
    return backend ? { via: `${backend.charAt(0).toUpperCase()}${backend.slice(1)} key`, account: null } : { via: null, account: null }
  }
  if (id === 'bluesky') {
    const handle = savedValue('BSKY_HANDLE')
    return d.bluesky === true ? { via: 'App password', account: handle ? `@${handle.replace(/^@/, '')}` : null } : { via: null, account: null }
  }
  if (id === 'tiktok' || id === 'instagram') return d[id] === true ? { via: 'ScrapeCreators key', account: null } : { via: null, account: null }
  return d[id] === true ? { via: 'No account needed', account: null } : { via: null, account: null }
}

const MISSING: Record<string, string> = {
  x: 'Needs your X sign-in from a browser, or an xAI key.',
  youtube: 'Needs yt-dlp installed on this computer.',
  web: 'Needs a search key from Exa or Brave.',
  bluesky: 'Needs your Bluesky handle and an app password.',
  tiktok: 'Needs a ScrapeCreators key.',
  instagram: 'Needs a ScrapeCreators key.',
}

/** The skill's own error, said in a way that tells the reader what to do. */
export function plainError(id: string, error: string): string {
  if (/\b402\b|payment|credit/i.test(error)) return 'The ScrapeCreators key has no credits left. Add credits or save another key.'
  if (/browser is busy/i.test(error)) return 'Buzz Board’s browser was busy reading something else. Test again in a minute.'
  if (/sign-in again|instead of data/i.test(error)) return 'Reddit wants you to sign in again. Use Connect to open the sign-in window.'
  if (/blocked/i.test(error)) {
    return 'Reddit blocked the search from this computer. That is Reddit’s network filter, not your sign-in or key. Signing in to Reddit in Chrome may get past it; otherwise try again later.'
  }
  if (/\b(401|403)\b|unauthor|forbidden/i.test(error)) {
    return id === 'reddit' ? 'Reddit refused the app ID or secret. Check both and save them again.' : 'The saved key or sign-in was refused. Save it again.'
  }
  if (/timed? ?out/i.test(error)) return 'It did not answer in time. This is usually on its side: test again later.'
  if (id === 'x') return 'X refused the saved sign-in. Sign in to x.com in your browser, then connect again.'
  if (id === 'bluesky') return 'Bluesky refused the handle or app password. Save them again.'
  if (/\b429\b|rate/i.test(error)) return 'It asked Buzz Board to slow down. It should work again at the next search.'
  return `The last search failed: ${error.slice(0, 140)}`
}

const lastRun = (): { at: string; results: Record<string, SourceResult> } | null => {
  const saved = getMeta('sources:last')
  return saved ? (JSON.parse(saved) as { at: string; results: Record<string, SourceResult> }) : null
}

/** Remembers what each source gave, so Settings can say which ones really work. */
export function recordRun(results: Record<string, SourceResult>) {
  const at = new Date().toISOString()
  const stamped = Object.fromEntries(Object.entries(results).map(([id, result]) => [id, { ...result, at }]))
  setMeta('sources:last', JSON.stringify({ at, results: { ...lastRun()?.results, ...stamped } }))
}

const checking = new Set<string>()

/** The sources being tested right now. */
export const checkingNow = (): string[] => [...checking]

/** Tests the given sources, three at a time, each on its own so a slow one holds nothing else up. */
export function testSources(ids: string[], topic: string) {
  const queue = ids.filter((id) => NAMES.some(([known]) => known === id) && !checking.has(id))
  for (const id of queue) checking.add(id)
  const next = async (): Promise<void> => {
    const id = queue.shift()
    if (!id) return
    try {
      recordRun({ [id]: await probe(id, topic) })
    } catch (error) {
      recordRun({ [id]: { items: 0, error: error instanceof Error ? error.message : String(error) } })
    } finally {
      checking.delete(id)
    }
    return next()
  }
  for (let i = 0; i < 3; i++) void next()
}

export const sourceIds = (): string[] => NAMES.map(([id]) => id)

/** The sources desks search: every one the reader has not turned off. */
export const sourcesOn = (): string[] => sourceIds().filter((id) => !sourcesOff().includes(id))

/** Turns one source on or off. Returns false for an unknown id. */
export function setSourceOn(id: string, on: boolean): boolean {
  if (!sourceIds().includes(id)) return false
  saveSourcesOff(on ? sourcesOff().filter((other) => other !== id) : [...sourcesOff(), id])
  return true
}

/** Works out one source's state. Exported for tests. */
export function statusOf(
  id: string,
  name: string,
  isConnected: boolean,
  last: SourceResult | undefined,
): Omit<SourceStatus, 'via' | 'account' | 'items' | 'on'> {
  const checkedAt = last?.at ?? null
  if (!isConnected) return { id, name, state: 'off', checkedAt, note: MISSING[id] ?? 'Not set up yet.' }
  if (last?.error) return { id, name, state: 'failing', checkedAt, note: plainError(id, last.error) }
  if (last && last.items > 0) {
    return { id, name, state: 'working', checkedAt, note: `${last.items} ${last.items === 1 ? 'item' : 'items'} in the last search.` }
  }
  if (last) return { id, name, state: 'empty', checkedAt, note: 'It answered, but found nothing in the last search.' }
  return { id, name, state: 'ready', checkedAt, note: 'Set up, but not searched yet. Test the sources to see if it works.' }
}

export async function sourceStatuses(): Promise<{
  sources: SourceStatus[]
  checkedAt: string | null
  saved: string[]
  skill: boolean
}> {
  const diagnosis = await diagnose()
  const last = lastRun()
  const off = new Set(sourcesOff())
  return {
    skill: diagnosis !== null,
    checkedAt: last?.at ?? null,
    saved: savedKeys(),
    sources: NAMES.map(([id, name]) => ({
      ...statusOf(id, name, diagnosis ? connected(id, diagnosis) : false, last?.results[id]),
      ...(diagnosis ? connectionOf(id, diagnosis, savedKeys()) : { via: null, account: null }),
      items: last?.results[id]?.items ?? null,
      on: !off.has(id),
    })),
  }
}

const lines = (): string[] => (existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8').split('\n') : [])

const keyOf = (line: string) => (line.trim().startsWith('#') ? null : (line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1] ?? null))

/** Which of the allowed names have a value. Only the names leave this file, never the values. */
function savedKeys(): string[] {
  const found = new Set<string>()
  for (const line of lines()) {
    const key = keyOf(line)
    if (key && KEYS.has(key) && line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')) found.add(key)
  }
  return [...found]
}

/**
 * Saves or clears values in the skill's key file. An empty value removes the name.
 * Returns an error sentence, or null when it is saved.
 */
export function saveKeys(input: Record<string, unknown>): string | null {
  const changes = new Map<string, string>()
  for (const [name, raw] of Object.entries(input)) {
    if (!KEYS.has(name)) return `${name} is not something Buzz Board saves.`
    const value = String(raw ?? '').trim()
    if (/[\r\n"'\\\s#]/.test(value) || value.length > 600) return 'That does not look like a key. Paste it without spaces or quotes.'
    if (name === 'FROM_BROWSER' && !['', 'auto', 'chrome', 'firefox', 'safari', 'off'].includes(value)) return 'Unknown browser.'
    changes.set(name, value)
  }
  if (changes.size === 0) return 'Nothing to save.'
  const kept = lines().filter((line) => {
    const key = keyOf(line)
    return !(key && (changes.has(key) || key === 'SETUP_COMPLETE'))
  })
  while (kept.length > 0 && kept[kept.length - 1].trim() === '') kept.pop()
  for (const [name, value] of changes) if (value) kept.push(`${name}=${value}`)
  kept.push('SETUP_COMPLETE=true', '')
  mkdirSync(path.dirname(ENV_FILE), { recursive: true })
  writeFileSync(ENV_FILE, kept.join('\n'), { mode: 0o600 })
  chmodSync(ENV_FILE, 0o600)
  cached = null
  return null
}
