import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import type { BrowserContext, Page, Response } from 'playwright-core'
import { MAX_SCROLLS, PROFILE_DIR } from './config.ts'
import type { TimelineTab } from './config.ts'
import type { Post } from './db.ts'
import { cancelled, setDetail } from './progress.ts'
import { parsePosts } from './xparse.ts'

export type CollectResult =
  | { ok: true; posts: Post[]; threads: Map<string, string[]>; account: Account | null }
  | { ok: false; reason: 'signed-out' | 'error' | 'cancelled' | 'busy'; message: string }

/** The X account the browser profile is signed in to. */
export interface Account {
  name: string
  handle: string
}

/** Already-stored posts seen before a run counts as caught up. */
const CAUGHT_UP_AFTER = 5

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const between = (min: number, max: number) => min + Math.random() * (max - min)

/**
 * Chrome lets one browser use a profile at a time, so everything that opens it takes this lock first.
 * `holder` says, in the reader's words, what has it.
 */
let holder: string | null = null

/** What is using Buzz Board's browser right now, or null. */
export const browserBusy = (): string | null => holder

async function holding<T>(what: string, work: () => Promise<T>): Promise<T> {
  if (holder) throw new Error(`The browser is busy (${holder}).`)
  holder = what
  try {
    return await work()
  } finally {
    holder = null
  }
}

/**
 * Ends a background Chrome that was left on the profile: one whose read was cut short, or that started too
 * slowly to be reached. It is only ever called with the lock held or on the way out, so it never ends a read
 * in progress. A sign-in window and the timeline reader are started differently and are not matched.
 */
// How a background Chrome looks in the process list. "--" before it ends pkill's own options.
const BACKGROUND_CHROME = `--user-data-dir=${PROFILE_DIR} --remote-debugging-port=0`

export function endBackgroundChrome() {
  if (process.platform !== 'darwin') return
  try {
    execFileSync('pkill', ['-f', '--', BACKGROUND_CHROME], { stdio: 'ignore' })
  } catch {
    // pkill exits 1 when there was nothing to end.
  }
}

const backgroundChromeRuns = (): boolean => {
  try {
    execFileSync('pgrep', ['-f', '--', BACKGROUND_CHROME], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** Your own Chrome, with a profile kept only for Buzz Board. No stealth plug-ins: it is an ordinary browser. */
function open(headless: boolean): Promise<BrowserContext> {
  return chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chrome',
    headless,
    viewport: { width: 1280, height: 900 },
    // Keep the sign-in readable by both this reader and the ordinary Chrome window used for signing in:
    // both must use the system keychain, not the test one.
    ignoreDefaultArgs: ['--use-mock-keychain', '--password-store=basic'],
  })
}

const isSignedOut = (page: Page) => /\/(login|i\/flow\/login|logout)|\/\?logout/.test(page.url())

/** Reads who is signed in from X's own side menu. */
async function readAccount(page: Page): Promise<Account | null> {
  try {
    const found = await page.evaluate<{ href: string | null; label: string } | null>(`(() => {
      const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')
      const button = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]')
      if (!link && !button) return null
      return { href: link ? link.getAttribute('href') : null, label: button ? button.textContent || '' : '' }
    })()`)
    if (!found) return null
    const handle =
      found.href?.match(/^\/([A-Za-z0-9_]{1,15})$/)?.[1] ?? found.label.match(/@([A-Za-z0-9_]{1,15})\s*$/)?.[1]
    if (!handle) return null
    const at = found.label.lastIndexOf(`@${handle}`)
    const name = (at > 0 ? found.label.slice(0, at) : '').trim() || handle
    return { name, handle }
  } catch {
    return null
  }
}

function chromePath(): string {
  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
        ]
      : process.platform === 'win32'
        ? ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA']
            .map((name) => process.env[name])
            .filter((folder): folder is string => Boolean(folder))
            .map((folder) => `${folder}\\Google\\Chrome\\Application\\chrome.exe`)
        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/snap/bin/google-chrome']
  // BUZZ_BOARD_CHROME names the program directly when Chrome lives somewhere unusual.
  const found = [process.env.BUZZ_BOARD_CHROME, ...candidates].find((path) => path && existsSync(path))
  if (!found) {
    throw new Error('Google Chrome was not found on this computer. Set BUZZ_BOARD_CHROME to the path of the Chrome program.')
  }
  return found
}

/** Whether the profile holds a named cookie for a site. Only the name is read; the value stays encrypted. */
function hasCookie(name: string, hosts: string[]): boolean {
  const file = ['Default/Cookies', 'Default/Network/Cookies'].map((p) => join(PROFILE_DIR, p)).find((p) => existsSync(p))
  if (!file) return false
  const folder = mkdtempSync(join(tmpdir(), 'buzz-board-'))
  try {
    // Chrome keeps the file locked while it runs, so a copy is read.
    const copy = join(folder, 'cookies')
    copyFileSync(file, copy)
    const cookies = new DatabaseSync(copy, { readOnly: true })
    try {
      const row = cookies
        .prepare(`SELECT 1 AS found FROM cookies WHERE name = ? AND host_key IN (${hosts.map(() => '?').join(', ')}) LIMIT 1`)
        .get(name, ...hosts)
      return Boolean(row)
    } finally {
      cookies.close()
    }
  } catch {
    return false
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** Whether the profile holds an X sign-in. */
const hasSession = () => hasCookie('auth_token', ['x.com', '.x.com'])

/** Whether the profile holds a Reddit sign-in. */
export const redditSignedIn = () => hasCookie('reddit_session', ['.reddit.com', 'reddit.com', 'www.reddit.com'])

// Each site is signed out on its own: the profile is shared, so ending one session must leave the others.
const X_COOKIES = /(^|\.)(x|twitter)\.com$/
const REDDIT_COOKIES = /(^|\.)reddit\.com$/

async function forget(domain: RegExp): Promise<void> {
  const context = await open(true)
  try {
    await context.clearCookies({ domain })
  } finally {
    await context.close().catch(() => undefined)
  }
}

/** Signs out of X in Buzz Board's own Chrome profile. Your everyday Chrome is not touched. */
export const signOut = () => holding('signing out', () => forget(X_COOKIES))

/** Signs out of Reddit in Buzz Board's own Chrome profile. */
export const signOutReddit = () => holding('signing out', () => forget(REDDIT_COOKIES))

/**
 * Opens an ordinary Chrome window at a site's sign-in page and waits until the session is there.
 * Nothing controls that window, and Buzz Board never sees a password. It closes by itself once signed in.
 * Returns false when the window was closed first.
 */
async function signInWindow(url: string, signedIn: () => boolean): Promise<boolean> {
  const chrome = spawn(chromePath(), [`--user-data-dir=${PROFILE_DIR}`, '--no-first-run', '--no-default-browser-check', url], {
    stdio: 'ignore',
  })
  let exited = false
  const gone = new Promise<void>((resolve) =>
    chrome.on('exit', () => {
      exited = true
      resolve()
    }),
  )
  const deadline = Date.now() + 15 * 60_000
  let done = false
  while (!exited && Date.now() < deadline) {
    await pause(2000)
    if (signedIn()) {
      done = true
      // Let the site finish loading and Chrome store the session before the window goes.
      await pause(4000)
      break
    }
  }
  if (!exited) chrome.kill('SIGTERM')
  await Promise.race([gone, pause(8000)])
  return done || signedIn()
}

/** Opens Chrome so you can sign in to Reddit yourself. Returns whether a session is there afterwards. */
export async function connectReddit(): Promise<boolean> {
  if (redditSignedIn()) return true
  return holding('a sign-in window is open', () => signInWindow('https://www.reddit.com/login/', redditSignedIn))
}

/**
 * Starts the profile's Chrome behind your other windows on a Mac and minimises its window at once, so it
 * leaves the screen within about a second. It is the same ordinary Chrome as a window you could see, so
 * sites that refuse a headless browser still serve it. Returns null where that is not possible.
 */
async function openInBackground(): Promise<{ page: Page; quit: () => Promise<void> } | null> {
  if (process.platform !== 'darwin') return null
  const app = chromePath().match(/^(.*?\.app)\//)?.[1]
  if (!app) return null
  const portFile = join(PROFILE_DIR, 'DevToolsActivePort')
  // The lock is held, so any background Chrome still on the profile is a stray from an earlier read.
  if (backgroundChromeRuns()) {
    endBackgroundChrome()
    await pause(1500)
  }
  rmSync(portFile, { force: true })
  // -n: its own instance, apart from your everyday Chrome. -g: stay behind your other windows.
  // The three flags keep a minimised window loading and scrolling as a visible one does.
  const started = spawn(
    'open',
    [
      '-n', '-g', '-a', app, '--args',
      `--user-data-dir=${PROFILE_DIR}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  await new Promise((resolve) => started.on('exit', resolve))
  let port = ''
  for (let i = 0; i < 150 && !port; i++) {
    await pause(100)
    if (existsSync(portFile)) port = readFileSync(portFile, 'utf8').split('\n')[0].trim()
  }
  // No port means another Chrome already has this profile: the timeline reader or a sign-in window.
  if (!port) {
    endBackgroundChrome()
    throw new Error('The browser is busy (the profile is in use).')
  }
  let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>
  let context: BrowserContext
  let page: Page
  try {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
    context = browser.contexts()[0]
    page = context.pages()[0] ?? (await context.newPage())
  } catch (error) {
    // Started but not reachable: do not leave it holding the profile.
    endBackgroundChrome()
    throw error
  }
  // Off the screen before anything is read. If Chrome refuses, the read goes on in a visible window.
  try {
    const control = await browser.newBrowserCDPSession()
    const { targetInfo } = await (await context.newCDPSession(page)).send('Target.getTargetInfo')
    const { windowId } = await control.send('Browser.getWindowForTarget', { targetId: targetInfo.targetId })
    await control.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } })
  } catch {
    // Visible is still correct, only less quiet.
  }
  return {
    page,
    quit: async () => {
      const session = await browser.newBrowserCDPSession().catch(() => null)
      await session?.send('Browser.close').catch(() => undefined)
      await browser.close().catch(() => undefined)
      // Wait until Chrome has really gone and let go of the profile; end it if it will not go.
      for (let i = 0; i < 40 && backgroundChromeRuns(); i++) await pause(250)
      if (backgroundChromeRuns()) {
        endBackgroundChrome()
        await pause(500)
      }
    },
  }
}

/**
 * Opens the profile in an ordinary Chrome and hands the page to `work`, which browses a site as the signed-in
 * reader would: its normal pages, at a person's pace. On a Mac that Chrome runs in the background; elsewhere
 * its window is visible. Some sites refuse a headless browser, and Buzz Board does not disguise one.
 */
export function asVisitor<T>(work: (page: Page) => Promise<T>): Promise<T> {
  // Reads of different sources wait their turn; anything else on the profile makes them say it is busy.
  const turn = visits.then(() => holding('reading a source', () => visit(work)))
  visits = turn.catch(() => undefined)
  return turn
}

let visits: Promise<unknown> = Promise.resolve()

async function visit<T>(work: (page: Page) => Promise<T>): Promise<T> {
  const background = await openInBackground()
  if (background) {
    try {
      return await work(background.page)
    } finally {
      await background.quit()
    }
  }
  let context: BrowserContext | null = null
  try {
    context = await open(false)
  } catch (error) {
    // Chrome allows one window per profile: the timeline reader or a sign-in window has it.
    throw new Error(`The browser is busy (${error instanceof Error ? error.message.split('\n')[0].slice(0, 80) : 'in use'}).`)
  }
  try {
    return await work(context.pages()[0] ?? (await context.newPage()))
  } finally {
    await context.close().catch(() => undefined)
  }
}

/**
 * Opens an ordinary Chrome window so you can sign in to X yourself, by password or with Google or Apple.
 * With `fresh`, the current account is signed out first.
 * Returns null when the window was closed before anyone signed in.
 */
export function connect(fresh: boolean): Promise<Account | null> {
  return holding('a sign-in window is open', () => connectNow(fresh))
}

async function connectNow(fresh: boolean): Promise<Account | null> {
  if (fresh) await forget(X_COOKIES).catch(() => undefined)
  if ((fresh || !hasSession()) && !(await signInWindow('https://x.com/i/flow/login', hasSession))) return null

  // Ask X who is signed in.
  const context = await open(true)
  try {
    const page = context.pages()[0] ?? (await context.newPage())
    await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 45_000 })
    for (let i = 0; i < 8; i++) {
      await pause(1500)
      if (isSignedOut(page)) return null
      const account = await readAccount(page)
      if (account) return account
    }
    return null
  } finally {
    await context.close().catch(() => undefined)
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

/**
 * Reads the home timeline the way the page itself receives it: by listening to the data X sends its own web app.
 * Stops scrolling once it reaches posts it has already stored.
 */
export async function collect(
  isKnown: (id: string) => boolean,
  pickThreads: (posts: Post[]) => string[] = () => [],
  tab: TimelineTab = 'for-you',
): Promise<CollectResult> {
  if (holder) return { ok: false, reason: 'busy', message: `The browser was busy (${holder}). The timeline is read again next time.` }
  return holding('reading your timeline', () => collectNow(isKnown, pickThreads, tab))
}

async function collectNow(
  isKnown: (id: string) => boolean,
  pickThreads: (posts: Post[]) => string[],
  tab: TimelineTab,
): Promise<CollectResult> {
  let context: BrowserContext | null = null
  try {
    context = await open(true)
    const page = context.pages()[0] ?? (await context.newPage())
    const posts = new Map<string, Post>()
    // Caught up once several posts on screen are ones already stored. One alone proves nothing:
    // a repost or a quote brings an old post back to the top of the timeline.
    const known = new Set<string>()
    let reachedKnown = false
    // Each tab has its own feed. Only the chosen one is kept, so the other never leaks in while the page opens.
    const feed = tab === 'following' ? /\/i\/api\/graphql\/[^/]+\/HomeLatestTimeline/ : /\/i\/api\/graphql\/[^/]+\/HomeTimeline/

    page.on('response', async (response) => {
      if (!feed.test(response.url())) return
      try {
        for (const post of parsePosts(await readJson(response))) {
          posts.set(post.id, post)
          if (isKnown(post.id)) known.add(post.id)
        }
        // "Following" is in time order, so known posts mean the rest is known too. "For you" is not: it mixes
        // old and new, so it is read until it stops giving anything new.
        if (tab === 'following' && known.size >= CAUGHT_UP_AFTER) reachedKnown = true
      } catch (error) {
        // One unreadable response must not end the run.
        console.error('A timeline response could not be read:', error instanceof Error ? error.message : error)
      }
    })

    await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 45_000 })
    await pause(between(3000, 5000))
    if (isSignedOut(page)) {
      return { ok: false, reason: 'signed-out', message: 'X is asking for a sign-in.' }
    }

    // X reopens whichever tab was used last, so the wanted one is always chosen by name.
    const wanted = page.getByRole('tab', { name: tab === 'following' ? 'Following' : 'For you' }).first()
    if ((await wanted.getAttribute('aria-selected', { timeout: 5000 }).catch(() => null)) !== 'true') {
      await wanted.click({ timeout: 5000 }).catch(() => undefined)
    }
    await pause(between(2000, 3500))
    const account = await readAccount(page)

    // The pointer sits over the timeline, so the wheel moves the page and not a side column.
    await page.mouse.move(640, 500)
    // "For you" has no order and no end, so it is read much further down than "Following" needs.
    // One batch of posts is a dozen screens tall; X sends the next only near the bottom of the page.
    const most = tab === 'for-you' ? MAX_SCROLLS * 3 : MAX_SCROLLS
    let stuck = 0
    for (let i = 0; i < most && !reachedKnown && stuck < 4; i++) {
      const before = posts.size
      await page.mouse.wheel(0, between(2200, 3200))
      await pause(between(1200, 2400))
      const atEnd = await page
        .evaluate<boolean>('window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 200')
        .catch(() => false)
      // Ended only when the page is at its bottom and X keeps sending nothing more.
      stuck = atEnd && posts.size === before ? stuck + 1 : 0
      if (isSignedOut(page)) return { ok: false, reason: 'signed-out', message: 'X ended the session.' }
      if (cancelled()) return { ok: false, reason: 'cancelled', message: 'Cancelled.' }
      setDetail(`${posts.size} posts read`)
    }

    // Open a few long threads to read every part.
    const threads = new Map<string, string[]>()
    for (const rootId of pickThreads([...posts.values()])) {
      if (cancelled()) return { ok: false, reason: 'cancelled', message: 'Cancelled.' }
      setDetail(`${posts.size} posts read, opening threads`)
      const parts = await readThread(page, rootId)
      if (parts.length > 1) threads.set(rootId, parts)
      await pause(between(2000, 4000))
    }

    return { ok: true, posts: [...posts.values()], threads, account }
  } catch (error) {
    return { ok: false, reason: 'error', message: error instanceof Error ? error.message : String(error) }
  } finally {
    await context?.close().catch(() => undefined)
  }
}

/** The author's own posts in one conversation, in order. */
async function readThread(page: Page, rootId: string): Promise<string[]> {
  const seen = new Map<string, Post>()
  const onResponse = async (response: Response) => {
    if (!/\/i\/api\/graphql\/[^/]+\/TweetDetail/.test(response.url())) return
    try {
      for (const post of parsePosts(await readJson(response))) seen.set(post.id, post)
    } catch (error) {
      console.error('A thread response could not be read:', error instanceof Error ? error.message : error)
    }
  }
  page.on('response', onResponse)
  try {
    await page.goto(`https://x.com/i/status/${rootId}`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await pause(between(3000, 4500))
    for (let i = 0; i < 3; i++) {
      await page.mouse.wheel(0, 2200)
      await pause(between(1200, 2000))
    }
  } catch {
    // A thread that will not load is simply left out.
  } finally {
    page.off('response', onResponse)
  }
  const root = seen.get(rootId)
  if (!root) return []
  return [...seen.values()]
    .filter((post) => post.conversationId === root.conversationId && post.handle === root.handle)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((post) => post.text)
}
