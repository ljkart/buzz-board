import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import type { BrowserContext, Page, Response } from 'playwright-core'
import { MAX_SCROLLS, PROFILE_DIR } from './config.ts'
import type { Post } from './db.ts'
import { cancelled, setDetail } from './progress.ts'
import { parsePosts } from './xparse.ts'

export type CollectResult =
  | { ok: true; posts: Post[]; threads: Map<string, string[]>; account: Account | null }
  | { ok: false; reason: 'signed-out' | 'error' | 'cancelled'; message: string }

/** The X account the browser profile is signed in to. */
export interface Account {
  name: string
  handle: string
}

/** Already-stored posts seen before a run counts as caught up. */
const CAUGHT_UP_AFTER = 5

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const between = (min: number, max: number) => min + Math.random() * (max - min)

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

/** Whether the profile holds an X sign-in. Only the cookie's name is read; its value stays encrypted. */
function hasSession(): boolean {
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
        .prepare("SELECT 1 AS found FROM cookies WHERE name = 'auth_token' AND host_key IN ('x.com', '.x.com') LIMIT 1")
        .get()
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

/** Signs out of X in Buzz Board's own Chrome profile. Your everyday Chrome is not touched. */
export async function signOut(): Promise<void> {
  const context = await open(true)
  try {
    await context.clearCookies()
  } finally {
    await context.close().catch(() => undefined)
  }
}

/**
 * Opens an ordinary Chrome window so you can sign in to X yourself, by password or with Google or Apple.
 * Nothing controls that window, and Buzz Board never sees your password. It closes by itself once you are signed in.
 * With `fresh`, the current account is signed out first.
 * Returns null when the window was closed before anyone signed in.
 */
export async function connect(fresh: boolean): Promise<Account | null> {
  if (fresh) {
    const context = await open(true)
    await context.clearCookies().catch(() => undefined)
    await context.close().catch(() => undefined)
  }

  if (fresh || !hasSession()) {
    const chrome = spawn(
      chromePath(),
      [`--user-data-dir=${PROFILE_DIR}`, '--no-first-run', '--no-default-browser-check', 'https://x.com/i/flow/login'],
      { stdio: 'ignore' },
    )
    let exited = false
    const gone = new Promise<void>((resolve) =>
      chrome.on('exit', () => {
        exited = true
        resolve()
      }),
    )
    const deadline = Date.now() + 15 * 60_000
    let signedIn = false
    while (!exited && Date.now() < deadline) {
      await pause(2000)
      if (hasSession()) {
        signedIn = true
        // Let X finish loading and Chrome store the session before the window goes.
        await pause(4000)
        break
      }
    }
    if (!exited) chrome.kill('SIGTERM')
    await Promise.race([gone, pause(8000)])
    if (!signedIn && !hasSession()) return null
  }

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

    page.on('response', async (response) => {
      if (!/\/i\/api\/graphql\/[^/]+\/Home(Latest)?Timeline/.test(response.url())) return
      try {
        for (const post of parsePosts(await readJson(response))) {
          posts.set(post.id, post)
          if (isKnown(post.id)) known.add(post.id)
        }
        if (known.size >= CAUGHT_UP_AFTER) reachedKnown = true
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

    // "Following" is the plain, newest-first timeline. If the tab is not there, the default one is used.
    await page.getByRole('tab', { name: 'Following' }).first().click({ timeout: 5000 }).catch(() => undefined)
    await pause(between(2000, 3500))
    const account = await readAccount(page)

    for (let i = 0; i < MAX_SCROLLS && !reachedKnown; i++) {
      await page.mouse.wheel(0, between(1800, 2600))
      await pause(between(1500, 3000))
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
