import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { collect, connect, signOut } from './collector.ts'
import type { Account } from './collector.ts'
import {
  DEFAULT_MODEL,
  INTERVAL_MINUTES,
  MAX_THREADS,
  PORT,
  WRITERS,
  cleanReaderSettings,
  readerSettings,
  saveReaderSettings,
  saveSettings,
  writerSettings,
} from './config.ts'
import type { Writer } from './config.ts'
import type { Post } from './db.ts'
import { clearTimeline, getMeta, hasPost, latestEdition, postsSince, prune, saveEdition, savePosts, saveThread, setMeta } from './db.ts'
import { refusal } from './guard.ts'
import { buildEdition, threadCandidates } from './edition.ts'
import { suggestSections } from './write.ts'
import { Cancelled, begin, cancel, finish, progress } from './progress.ts'

let running = false
let writing = false
let connecting = false

function savedAccount(): Account | null {
  const handle = getMeta('accountHandle')
  return handle ? { handle, name: getMeta('accountName') || handle } : null
}

/** Stores who is connected. A different account starts clean, so two timelines never mix. */
function rememberAccount(account: Account) {
  const before = getMeta('accountHandle')
  if (before && before.toLowerCase() !== account.handle.toLowerCase()) {
    clearTimeline()
    console.log(`Switched from @${before} to @${account.handle}. Stored posts and editions were cleared.`)
  }
  setMeta('accountHandle', account.handle)
  setMeta('accountName', account.name)
}

/** Opens the sign-in window, waits for it, then reads the timeline straight away. */
async function connectAccount(fresh: boolean): Promise<Account | null> {
  connecting = true
  let account: Account | null = null
  try {
    account = await connect(fresh)
    if (account) {
      rememberAccount(account)
      setMeta('signedOut', '0')
      setMeta('leftByChoice', '0')
      setMeta('lastError', '')
      console.log(`Connected to X as @${account.handle}.`)
    } else {
      if (fresh) setMeta('signedOut', '1')
      console.log('The sign-in window was closed before anyone signed in.')
    }
  } catch (error) {
    setMeta('lastError', error instanceof Error ? error.message : String(error))
    console.error('Opening the sign-in window failed:', error instanceof Error ? error.message : error)
  } finally {
    connecting = false
  }
  return account
}

async function rewrite(): Promise<void> {
  if (writing || running) return
  writing = true
  begin('finishing')
  try {
    await publish()
  } catch (error) {
    if (error instanceof Cancelled) console.log('Cancelled. The current edition stays.')
    else console.error('Writing the edition failed:', error instanceof Error ? error.message : error)
  } finally {
    writing = false
    finish()
  }
}

/** One full pass: read the timeline, store it, and publish a new edition. */
async function runOnce(): Promise<void> {
  if (running || connecting || writing) return
  if (!savedAccount()) {
    console.log('No X account is connected yet. Connect one from Settings, or run "npm run login".')
    return
  }
  // Signed out on purpose: nothing to read until someone signs in again.
  if (getMeta('leftByChoice') === '1') return
  running = true
  begin('collecting')
  try {
    console.log(`[${new Date().toLocaleTimeString()}] Collecting…`)
    const result = await collect(hasPost, (posts) => threadCandidates(posts, MAX_THREADS))
    if (!result.ok && result.reason === 'cancelled') {
      console.log('Cancelled. The current edition stays.')
      return
    }
    if (!result.ok) {
      setMeta('signedOut', result.reason === 'signed-out' ? '1' : '0')
      setMeta('lastError', result.message)
      console.error(`Collection failed: ${result.message}`)
      if (result.reason === 'signed-out') console.error('Sign in to X again from Settings, or run "npm run login".')
      return
    }
    setMeta('signedOut', '0')
    setMeta('lastError', '')
    if (result.account) rememberAccount(result.account)
    const added = savePosts(result.posts)
    for (const [rootId, parts] of result.threads) saveThread(rootId, parts)
    console.log(`Read ${result.posts.length} posts, ${added} new, ${result.threads.size} threads.`)
    await publish()
    prune()
  } catch (error) {
    // Nothing that goes wrong in one run may stop the server: it is noted, and the next run tries again.
    if (error instanceof Cancelled) console.log('Cancelled. The current edition stays.')
    else {
      const message = error instanceof Error ? error.message : String(error)
      setMeta('lastError', message)
      console.error('This run failed:', error instanceof Error ? (error.stack ?? message) : message)
    }
  } finally {
    running = false
    finish()
  }
}

async function publish(): Promise<void> {
  const edition = await buildEdition()
  if (!edition) {
    console.log('Not enough posts for an edition yet.')
    return
  }
  saveEdition(edition)
  const count = 1 + edition.secondaries.length + edition.sections.reduce((sum, s) => sum + s.stories.length, 0)
  const by = edition.model ? `${edition.summariser}, ${edition.model}` : edition.summariser
  console.log(`Published the ${edition.updatedAt.slice(11, 16)} edition: ${count} stories (${by}).`)
}

interface ModelChoice {
  id: string
  name: string
  free: boolean
  /** Short price or size note for the list. */
  note: string
  /** Why this one is suggested for writing editions, when it is. */
  suggested?: string
}

/** Rough size of one edition: the posts going in, the stories coming out. */
// Measured on a real run: 18,600 tokens in, 18,300 out.
const EDITION_TOKENS = { input: 20_000, output: 18_000 }

/** Good fits for this job, best value first. Only those OpenRouter still lists are shown. */
const SUGGESTED: [id: string, why: string][] = [
  ['openrouter/free', 'Free. Picks any free model for you, so quality varies'],
  ['google/gemma-4-26b-a4b-it:free', 'Free, with daily limits'],
  ['deepseek/deepseek-v4.1-flash', 'Very cheap, large context'],
  ['google/gemini-3.1-flash-lite', 'Cheap and fast'],
  ['anthropic/claude-haiku-5.5', 'Cheap, careful with facts'],
  ['openai/gpt-5-mini', 'Cheap, reliable structure'],
]

/** Asks OpenRouter whether the saved key works. The key goes only to OpenRouter. */
async function checkKey(): Promise<{ ok: boolean; note: string }> {
  const key = writerSettings().openrouterKey
  if (!key) return { ok: false, note: 'No key is saved.' }
  try {
    const response = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 401) return { ok: false, note: 'OpenRouter rejected this key.' }
    if (!response.ok) return { ok: false, note: `OpenRouter answered ${response.status}, so the key could not be checked.` }
    const body = (await response.json()) as { data?: { is_free_tier?: boolean; limit_remaining?: number | null } }
    const left = body.data?.limit_remaining
    const credit =
      typeof left === 'number'
        ? ` $${left.toFixed(2)} of its limit is left.`
        : body.data?.is_free_tier
          ? ' The account is on the free tier, so free models have a low daily limit.'
          : ''
    return { ok: true, note: `The key works.${credit}` }
  } catch {
    return { ok: false, note: 'OpenRouter could not be reached to check the key.' }
  }
}

/** A price a person can weigh: what one edition costs, and a month of them. */
function perEdition(dollars: number): string {
  const cents = dollars * 100
  const each = cents < 10 ? `${Number(cents.toFixed(1))}¢` : cents < 100 ? `${cents.toFixed(0)}¢` : `$${dollars.toFixed(2)}`
  const perDay = (24 * 60) / INTERVAL_MINUTES
  return `About ${each} an edition, $${(dollars * perDay * 30).toFixed(0)} a month`
}

/** The models you can pick for a writer, asked from the provider itself where it has a list. */
async function modelsFor(writer: Writer): Promise<ModelChoice[]> {
  const settings = writerSettings()
  if (writer === 'local') {
    const response = await fetch(`${settings.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(4000) })
    const body = (await response.json()) as { models?: { name: string; details?: { parameter_size?: string } }[] }
    return (body.models ?? []).map((m) => ({
      id: m.name,
      name: m.name,
      free: true,
      note: m.details?.parameter_size ?? '',
    }))
  }
  if (writer === 'openrouter') {
    // A public list; no key is sent.
    const response = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(10_000) })
    const body = (await response.json()) as {
      data?: {
        id: string
        name: string
        pricing?: { prompt?: string; completion?: string }
        architecture?: { output_modalities?: string[] }
        context_length?: number
        supported_parameters?: string[]
      }[]
    }
    const perMillion = (price?: string) => Number(price ?? 0) * 1_000_000
    return (body.data ?? [])
      .filter((m) => {
        // Only models that write text and can be held to a JSON answer.
        const out = m.architecture?.output_modalities ?? ['text']
        const params = m.supported_parameters ?? []
        return (
          // Batch and other special variants answer hours later or need extra set-up.
          !/:(batch|tee|extended)$/.test(m.id) &&
          !/image|codex|banana/.test(m.id) &&
          (m.context_length ?? 0) >= 60_000 &&
          out.includes('text') &&
          !out.includes('audio') &&
          !out.includes('video') &&
          (params.includes('structured_outputs') || params.includes('response_format'))
        )
      })
      .map((m) => {
        const input = perMillion(m.pricing?.prompt)
        const output = perMillion(m.pricing?.completion)
        const free = input === 0 && output === 0
        // A router that picks a model for you reports a negative price.
        const varies = input < 0 || output < 0
        return {
          cost: varies ? Infinity : input + output,
          choice: {
            id: m.id,
            name: m.name,
            free,
            note: free
              ? SUGGESTED.some(([id]) => id === m.id)
                ? ''
                : 'Free'
              : varies
                ? 'Price depends on the model it picks'
                : perEdition((input * EDITION_TOKENS.input + output * EDITION_TOKENS.output) / 1_000_000),
            suggested: SUGGESTED.find(([id]) => id === m.id)?.[1],
          },
        }
      })
      .sort((a, b) => (a.cost === b.cost ? a.choice.name.localeCompare(b.choice.name) : a.cost - b.cost))
      .map((entry) => entry.choice)
  }
  if (writer === 'claude') {
    const cost = (input: number, output: number) =>
      (input * EDITION_TOKENS.input + output * EDITION_TOKENS.output) / 1_000_000
    return [
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', free: false, note: perEdition(cost(0.1, 0.5)), suggested: 'Cheapest, and plenty for this job' },
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', free: false, note: perEdition(cost(2, 10)) },
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', free: false, note: perEdition(cost(4, 20)) },
    ]
  }
  return []
}

/** What the Settings page may see. Keys never leave the server: only whether one is saved, and its last four characters. */
function publicSettings() {
  const settings = writerSettings()
  const hint = (key: string) => (key ? `…${key.slice(-4)}` : null)
  return {
    writer: settings.writer,
    model: settings.model,
    openrouterKey: hint(settings.openrouterKey),
    anthropicKey: hint(settings.anthropicKey),
    writerError: getMeta('writerError') || null,
    lastWriter: latestEdition()?.summariser ?? null,
  }
}

/** The request itself was wrong, as opposed to the server failing. */
class BadRequest extends Error {}

function readBody(request: import('node:http').IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = ''
    request.on('error', reject)
    request.on('data', (chunk: Buffer) => {
      raw += chunk.toString()
      if (raw.length > 20_000) {
        reject(new BadRequest('Too large'))
        request.destroy()
      }
    })
    request.on('end', () => {
      try {
        const parsed: unknown = JSON.parse(raw || '{}')
        resolve(typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {})
      } catch (error) {
        reject(new BadRequest(error instanceof Error ? error.message : 'Bad JSON'))
      }
    })
  })
}

function serve() {
  const send = (response: import('node:http').ServerResponse, status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    response.end(JSON.stringify(body))
  }

  createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost')
      // Only pages served from this computer may talk to the server; another website cannot read or change settings.
      const fetchSite = request.headers['sec-fetch-site']
      const refused = refusal({
        method: request.method ?? 'GET',
        host: request.headers.host ?? '',
        origin: request.headers.origin,
        secFetchSite: typeof fetchSite === 'string' ? fetchSite : undefined,
        contentType: request.headers['content-type'],
      })
      if (refused) return send(response, refused.status, { error: refused.error })

      const signedOut = getMeta('signedOut') === '1'
      const route = `${request.method} ${url.pathname}`
      if (route === 'GET /api/edition') {
        const edition = latestEdition()
        send(response, 200, { edition: edition ? { ...edition, signedOut } : null, signedOut })
      } else if (route === 'GET /api/status') {
        send(response, 200, {
          updatedAt: latestEdition()?.updatedAt ?? null,
          signedOut,
          collecting: running,
          writing,
          progress: progress(),
          writerError: getMeta('writerError') || null,
        })
      } else if (route === 'POST /api/cancel') {
        cancel()
        send(response, 202, { cancelled: true })
      } else if (route === 'GET /api/key-check') {
        send(response, 200, await checkKey())
      } else if (route === 'POST /api/refresh') {
        void runOnce()
        send(response, 202, { started: true })
      } else if (route === 'POST /api/publish') {
        // Writes a new edition from the posts already stored, to try a writer without visiting X.
        void rewrite()
        send(response, 202, { started: true })
      } else if (route === 'GET /api/account') {
        send(response, 200, {
          account: savedAccount(),
          signedOut,
          connecting,
          collecting: running,
          updatedAt: latestEdition()?.updatedAt ?? null,
          lastError: getMeta('lastError') || null,
        })
      } else if (route === 'POST /api/account/signout') {
        // Ends the X session in Buzz Board's own Chrome profile. Editions already made stay on this computer.
        if (connecting) return send(response, 409, { error: 'A sign-in window is open. Close it first.' })
        if (running) return send(response, 409, { error: 'Buzz Board is reading your timeline. Try again in a minute.' })
        connecting = true
        try {
          await signOut()
          setMeta('signedOut', '1')
          setMeta('leftByChoice', '1')
          setMeta('lastError', '')
          console.log('Signed out of X.')
          send(response, 200, { account: savedAccount(), signedOut: true })
        } catch (error) {
          send(response, 500, { error: 'Signing out failed. Is another Buzz Board window of Chrome open?' })
          console.error('Signing out failed:', error instanceof Error ? error.message : error)
        } finally {
          connecting = false
        }
      } else if (route === 'POST /api/account/connect') {
        // Opens a Chrome window on this computer. The person signs in there themself.
        const body = await readBody(request)
        if (connecting) return send(response, 202, { started: true })
        if (running) return send(response, 409, { error: 'Buzz Board is reading your timeline. Try again in a minute.' })
        void connectAccount(body.switch === true).then((account) => {
          if (account) void runOnce()
        })
        send(response, 202, { started: true })
      } else if (route === 'GET /api/reader') {
        send(response, 200, readerSettings())
      } else if (route === 'PUT /api/reader') {
        const next = cleanReaderSettings(await readBody(request))
        saveReaderSettings(next)
        send(response, 200, next)
      } else if (route === 'POST /api/sections/suggest') {
        // One short request to the chosen model, about the last few days of posts.
        const posts = postsSince(new Date(Date.now() - 4 * 86_400_000).toISOString(), 120)
        if (posts.length < 10) return send(response, 200, { sections: [], error: 'There are not enough posts yet. Try after the first edition.' })
        try {
          send(response, 200, { sections: await suggestSections(posts) })
        } catch (error) {
          send(response, 200, { sections: [], error: error instanceof Error ? error.message : 'The model did not answer.' })
        }
      } else if (route === 'GET /api/settings') {
        send(response, 200, publicSettings())
      } else if (route === 'PUT /api/settings') {
        const body = await readBody(request)
        const change: Parameters<typeof saveSettings>[0] = {}
        const writer = WRITERS.find((w) => w === body.writer)
        if (writer) {
          change.writer = writer
          change.model = typeof body.model === 'string' && body.model ? body.model.slice(0, 200) : DEFAULT_MODEL[writer]
        }
        // A key is replaced only when a new one is typed; an empty string removes it.
        if (typeof body.openrouterKey === 'string') change.openrouterKey = body.openrouterKey.trim().slice(0, 300)
        if (typeof body.anthropicKey === 'string') change.anthropicKey = body.anthropicKey.trim().slice(0, 300)
        saveSettings(change)
        send(response, 200, publicSettings())
      } else if (route === 'GET /api/models') {
        const writer = WRITERS.find((w) => w === url.searchParams.get('writer')) ?? 'basic'
        try {
          send(response, 200, { models: await modelsFor(writer) })
        } catch {
          const error = writer === 'local' ? 'Ollama is not running.' : 'The model list could not be loaded.'
          send(response, 200, { models: [], error })
        }
      } else {
        send(response, 404, { error: 'Not found' })
      }
    } catch (error) {
      if (error instanceof BadRequest) return send(response, 400, { error: 'Bad request' })
      console.error('A request failed:', error instanceof Error ? (error.stack ?? error.message) : error)
      if (!response.headersSent) send(response, 500, { error: 'The server hit an error. See its log.' })
    }
    // Only this computer can reach the server.
  })
    .on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Is Buzz Board already running? Set BUZZ_BOARD_PORT to use another.`)
      } else {
        console.error('The server could not start:', error.message)
      }
      process.exit(1)
    })
    .listen(PORT, '127.0.0.1', () => {
      console.log(`Buzz Board server on http://127.0.0.1:${PORT}, a new edition every ${INTERVAL_MINUTES} minutes.`)
      console.log(`Stories are written by: ${describeWriter()}.`)
    })

  // A stray failure in the background is logged, never fatal.
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled failure:', reason instanceof Error ? (reason.stack ?? reason.message) : reason)
  })

  // Stop cleanly when asked, even while a browser or model is busy.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0))

  // For trying the app on stored posts without opening X.
  if (process.env.BUZZ_BOARD_NO_COLLECT) return

  const latest = latestEdition()
  const age = latest ? Date.now() - new Date(latest.updatedAt).getTime() : Infinity
  if (age > INTERVAL_MINUTES * 60_000) void runOnce()
  // A little variation, so runs do not land on the exact same minute every time.
  const schedule = () =>
    setTimeout(() => {
      void runOnce().finally(schedule)
    }, (INTERVAL_MINUTES + (Math.random() * 4 - 2)) * 60_000)
  schedule()
}

function describeWriter(): string {
  const { writer, model } = writerSettings()
  if (writer === 'claude') return `Claude (${model}); post text is sent to the Anthropic API`
  if (writer === 'openrouter') return `${model || 'no model chosen'} on OpenRouter; post text is sent to OpenRouter`
  if (writer === 'local') return `${model} on this computer; post text is not sent to any provider`
  return 'basic grouping, no model; post text is not sent to any provider'
}

const command = process.argv[2]
if (command === 'login') {
  console.log('A Chrome window is open. Sign in to X there; it closes by itself when you are in.')
  if (await connectAccount(process.argv[3] === 'switch')) console.log('You can now run: npm run serve')
} else if (command === 'collect') {
  await runOnce()
} else if (command === 'serve') {
  serve()
} else if (command === 'writer') {
  const kind = process.argv[3]
  const writer = WRITERS.find((w) => w === kind)
  if (writer) saveSettings({ writer, model: process.argv[4] || DEFAULT_MODEL[writer] })
  else if (kind) console.log('Choose one of: basic, local, openrouter, claude. Optionally add a model name.')
  console.log(`Stories are written by: ${describeWriter()}.`)
} else if (command === 'publish') {
  // Writes a new edition from the posts already stored, without visiting X.
  await publish()
} else if (command === 'sample') {
  // Loads posts from a file and publishes an edition from them, without touching X.
  const file = process.argv[3]
  if (!file) throw new Error('Usage: node server/main.ts sample <posts.json>')
  const sample = JSON.parse(readFileSync(file, 'utf8')) as { posts: Post[]; threads?: Record<string, string[]> }
  console.log(`Loaded ${savePosts(sample.posts)} sample posts.`)
  for (const [rootId, parts] of Object.entries(sample.threads ?? {})) saveThread(rootId, parts)
  await publish()
} else {
  console.log('Commands: login | collect | serve | publish | writer [basic|local|openrouter|claude] [model] | sample <posts.json>')
}
