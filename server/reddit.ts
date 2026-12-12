import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import type { Page } from 'playwright-core'
import { asVisitor, redditSignedIn } from './collector.ts'
import type { Post } from './db.ts'

/**
 * Reads Reddit through Reddit's own API, with an app the reader made themself (reddit.com/prefs/apps,
 * type "script"). It is free for personal use and gives threads with their top comments.
 * The app's ID and secret live in the same key file as the other sources.
 */
export const ENV_FILE = process.env.BUZZ_BOARD_LAST30DAYS_ENV ?? path.join(homedir(), '.config', 'last30days', '.env')

const AGENT = 'buzz-board/0.1 (personal news reader)'

function saved(name: string): string {
  if (!existsSync(ENV_FILE)) return ''
  for (const line of readFileSync(ENV_FILE, 'utf8').split('\n').reverse()) {
    const found = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
    if (found?.[1] === name) return found[2].trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

/** The reader's Reddit app, or null when none is saved. */
export function redditApp(): { id: string; secret: string } | null {
  const id = saved('REDDIT_CLIENT_ID')
  const secret = saved('REDDIT_CLIENT_SECRET')
  return id && secret ? { id, secret } : null
}

let token: { value: string; until: number; id: string } | null = null

async function accessToken(app: { id: string; secret: string }): Promise<string> {
  if (token && token.id === app.id && Date.now() < token.until) return token.value
  const response = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': AGENT,
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`Reddit answered ${response.status} to the app's ID and secret.`)
  const body = (await response.json()) as { access_token?: string; expires_in?: number }
  if (!body.access_token) throw new Error('Reddit answered 401 to the app’s ID and secret.')
  token = { value: body.access_token, until: Date.now() + ((body.expires_in ?? 3600) - 60) * 1000, id: app.id }
  return token.value
}

async function get<T>(app: { id: string; secret: string }, pathAndQuery: string): Promise<T> {
  const response = await fetch(`https://oauth.reddit.com${pathAndQuery}`, {
    headers: { authorization: `Bearer ${await accessToken(app)}`, 'user-agent': AGENT },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    // Reddit's own gatekeeper answers 403 with a web page, which is not the same as a refused ID or secret.
    const page = response.status === 403 ? await response.text().catch(() => '') : ''
    if (/blocked by network security/i.test(page)) throw new Error('Reddit blocked the request (network security).')
    throw new Error(`Reddit answered ${response.status}.`)
  }
  return (await response.json()) as T
}

interface Thread {
  id: string
  title: string
  selftext?: string
  subreddit: string
  permalink: string
  url?: string
  is_self?: boolean
  over_18?: boolean
  score: number
  num_comments: number
  created_utc: number
}

interface Listing<T> {
  data?: { children?: { kind: string; data: T }[] }
}

interface Reply {
  author?: string
  body?: string
  score?: number
  stickied?: boolean
}

export type RedditPost = Post & { rank: number }

/** One thread as a post, in the shape the writer already reads. Exported for tests. */
export function threadToPost(thread: Thread, comments: Reply[]): RedditPost {
  const url = `https://www.reddit.com${thread.permalink}`
  const top = comments
    .filter((c) => c.body && !c.stickied && c.author !== 'AutoModerator')
    .slice(0, 3)
    .map((c) => `${c.author ?? 'A commenter'}: ${c.body!.replace(/\s+/g, ' ').slice(0, 320)}`)
  const text = [
    thread.title,
    thread.selftext?.replace(/\s+/g, ' ').slice(0, 700),
    top.length > 0 && `Top comments:\n${top.join('\n')}`,
    `${thread.score.toLocaleString('en')} points, ${thread.num_comments.toLocaleString('en')} comments on Reddit.`,
  ]
    .filter(Boolean)
    .join('\n')
  const id = `reddit:${url}`
  return {
    id,
    name: `r/${thread.subreddit}`,
    handle: 'Reddit',
    createdAt: new Date(thread.created_utc * 1000).toISOString(),
    text,
    url,
    conversationId: id,
    quotedId: null,
    links: !thread.is_self && thread.url && !/redd\.it|reddit\.com/.test(thread.url) ? [thread.url] : [],
    images: [],
    // On the same 0 to 100 scale the other sources use: a thread with thousands of votes ranks near the top.
    rank: Math.min(95, Math.round(35 + 15 * Math.log10(1 + thread.score + 2 * thread.num_comments))),
  }
}

/** One request to Reddit, by whichever way is in use. The path is the same for both. */
type Get = <T>(pathAndQuery: string) => Promise<T>

async function threadsWith(get: Get, topic: string, days: number): Promise<RedditPost[]> {
  const range = days <= 1 ? 'day' : days <= 7 ? 'week' : 'month'
  const query = new URLSearchParams({ q: topic, sort: 'relevance', t: range, limit: '15', type: 'link', raw_json: '1' })
  const listing = await get<Listing<Thread>>(`/search?${query}`)
  const since = Date.now() / 1000 - days * 86_400
  const threads = (listing.data?.children ?? [])
    .map((child) => child.data)
    .filter((thread) => !thread.over_18 && thread.created_utc >= since)
    .sort((a, b) => b.score + b.num_comments - (a.score + a.num_comments))
  const posts: RedditPost[] = []
  for (const [i, thread] of threads.entries()) {
    let comments: Reply[] = []
    // Comments cost one request each, so only the threads most likely to become stories get them.
    if (i < 5 && thread.num_comments > 0) {
      try {
        const page = await get<Listing<Reply>[]>(`/comments/${thread.id}?sort=top&limit=6&depth=1&raw_json=1`)
        comments = (page[1]?.data?.children ?? []).filter((child) => child.kind === 't1').map((child) => child.data)
      } catch {
        comments = []
      }
    }
    posts.push(threadToPost(thread, comments))
  }
  return posts
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const between = (min: number, max: number) => min + Math.random() * (max - min)

/** Loads one Reddit page in the reader's window and says plainly when Reddit will not show it. */
async function visit(page: Page, url: string): Promise<void> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 })
  await pause(between(2200, 3600))
  if (/\/login/.test(page.url())) throw new Error('Reddit asked for a sign-in again.')
  if (response?.status() === 403 || /blocked by network security/i.test(await page.title().catch(() => ''))) {
    throw new Error('Reddit blocked the request (network security).')
  }
  if (response && response.status() >= 400) throw new Error(`Reddit answered ${response.status()}.`)
}

/** The name of the Reddit account the profile is signed in to, or null when it cannot be read. */
export async function redditUsername(): Promise<string | null> {
  if (!redditSignedIn()) return null
  try {
    return await asVisitor(async (page) => {
      // Reddit sends "me" on to the signed-in account's own page.
      await visit(page, 'https://www.reddit.com/user/me/')
      const name = page.url().match(/\/user\/([A-Za-z0-9_-]{2,30})\/?/)?.[1]
      return name && name !== 'me' ? name : null
    })
  } catch {
    return null
  }
}

/** What the search page shows for one result. */
interface Found {
  id: string
  title: string
  subreddit: string
  permalink: string
  nsfw: boolean
  at: string | null
  score: number
  comments: number
}

/**
 * Searches Reddit the way the reader would: the normal search page, then the busiest few threads for their
 * text and top comments. Everything is read from what the pages show.
 */
async function searchSignedIn(topic: string, days: number): Promise<RedditPost[]> {
  const range = days <= 1 ? 'day' : days <= 7 ? 'week' : 'month'
  return asVisitor(async (page) => {
    await visit(page, `https://www.reddit.com/search/?${new URLSearchParams({ q: topic, type: 'posts', t: range })}`)
    // More results load as the page is scrolled.
    await page.mouse.move(640, 500)
    for (let i = 0; i < 2; i++) {
      await page.mouse.wheel(0, between(1800, 2600))
      await pause(between(1200, 2000))
    }
    const found = await page.evaluate<Found[]>(`[...document.querySelectorAll('[data-testid="search-post-unit"]')].flatMap((unit) => {
      const link = unit.querySelector('a[data-testid="post-title"]')
      let about = {}
      try {
        about = JSON.parse(unit.querySelector('search-telemetry-tracker')?.getAttribute('data-faceplate-tracking-context') ?? '{}')
      } catch {}
      const numbers = [...unit.querySelectorAll('faceplate-number')].map((n) => Number(n.getAttribute('number')) || 0)
      const permalink = link?.getAttribute('href')
      const id = (about.post?.id ?? '').replace(/^t3_/, '')
      if (!permalink || !id) return []
      return [{
        id,
        title: about.post?.title ?? link.getAttribute('aria-label') ?? '',
        subreddit: about.subreddit?.name ?? (permalink.match(/^\\/r\\/([^/]+)/)?.[1] ?? 'reddit'),
        permalink,
        nsfw: about.post?.nsfw === true || about.subreddit?.nsfw === true,
        at: unit.querySelector('faceplate-timeago')?.getAttribute('ts') ?? null,
        score: numbers[0] ?? 0,
        comments: numbers[1] ?? 0,
      }]
    })`)
    const since = Date.now() - days * 86_400_000
    const threads = found
      .filter((item) => item.title && !item.nsfw && (!item.at || new Date(item.at).getTime() >= since))
      .sort((a, b) => b.score + b.comments - (a.score + a.comments))
      .slice(0, 15)
    const posts: RedditPost[] = []
    for (const [i, item] of threads.entries()) {
      let body = ''
      let link: string | undefined
      let comments: Reply[] = []
      // Opening a thread costs a page load, so only the ones most likely to become stories are opened.
      if (i < 3 && item.comments > 0) {
        try {
          await visit(page, `https://www.reddit.com${item.permalink}`)
          const read = await page.evaluate<{ body: string; link: string | null; comments: Reply[] }>(`(() => {
            const post = document.querySelector('shreddit-post')
            const href = post?.getAttribute('content-href') ?? null
            return {
              body: post?.querySelector('[slot="text-body"]')?.innerText ?? '',
              link: post && post.getAttribute('post-type') !== 'text' ? href : null,
              comments: [...document.querySelectorAll('shreddit-comment')]
                .filter((c) => c.getAttribute('depth') === '0')
                .map((c) => ({ author: c.getAttribute('author') ?? undefined, score: Number(c.getAttribute('score')) || 0, body: c.querySelector('[slot="comment"]')?.innerText ?? '' }))
                .sort((a, b) => b.score - a.score)
                .slice(0, 6),
            }
          })()`)
          body = read.body
          link = read.link ?? undefined
          comments = read.comments
        } catch (error) {
          // A block or a lost sign-in ends the run; one thread that will not load is only left without comments.
          if (/blocked|sign-in again/i.test(error instanceof Error ? error.message : '')) throw error
        }
      }
      posts.push(
        threadToPost(
          {
            id: item.id,
            title: item.title,
            selftext: body,
            subreddit: item.subreddit,
            permalink: item.permalink,
            url: link,
            is_self: !link,
            score: item.score,
            num_comments: item.comments,
            created_utc: (item.at ? new Date(item.at).getTime() : Date.now()) / 1000,
          },
          comments,
        ),
      )
    }
    return posts
  })
}

/** How Reddit is read: as the reader signed in to Chrome, through their own Reddit app, or not directly at all. */
export const redditWay = (): 'browser' | 'app' | null => (redditSignedIn() ? 'browser' : redditApp() ? 'app' : null)

/**
 * Searches Reddit for a topic and returns its most discussed threads, the best few with their top comments.
 * The signed-in browser is tried first; the reader's own Reddit app is the fallback.
 */
export async function searchReddit(topic: string, days: number): Promise<RedditPost[]> {
  const app = redditApp()
  if (redditSignedIn()) {
    try {
      return await searchSignedIn(topic, days)
    } catch (error) {
      if (!app) throw error
      console.error(`Reddit in the browser: ${error instanceof Error ? error.message : error} Trying the Reddit app.`)
    }
  }
  return app ? threadsWith((path) => get(app, path), topic, days) : []
}
