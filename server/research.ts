import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { sourcesOff } from './config.ts'
import type { Post } from './db.ts'
import { cancelSignal, checkCancelled, setDetail } from './progress.ts'
import { redditWay, searchReddit } from './reddit.ts'

/**
 * A second collector: asks the last30days skill what was said about a topic across Hacker News, Reddit, X,
 * YouTube and the web, and returns it in the same shape as timeline posts, so the same writer can use it.
 * The skill runs on this computer with its own keys (~/.config/last30days/.env). Buzz Board never reads them.
 */
export const SKILL_DIR = process.env.BUZZ_BOARD_LAST30DAYS ?? path.join(homedir(), '.claude', 'skills', 'last30days')

interface Engagement {
  score?: number
  num_comments?: number
  likes?: number
  reposts?: number
  views?: number
}

interface Comment {
  author?: string
  excerpt?: string
}

/** One found item. Each source fills a different subset of these. */
interface Item {
  title?: string
  text?: string
  question?: string
  url?: string
  hn_url?: string
  date?: string | null
  author?: string
  author_handle?: string
  display_name?: string
  author_name?: string
  channel_name?: string
  subreddit?: string
  source_domain?: string
  snippet?: string
  transcript_snippet?: string
  transcript_highlights?: string[]
  top_comments?: Comment[]
  comment_insights?: string[]
  outcome_prices?: [string, number][]
  price_movement?: string | null
  engagement?: Engagement | null
  score?: number
}

type Report = Record<string, unknown>

/** What is known about a video beyond its post, for the edition's Watch section. */
export interface VideoInfo {
  videoId: string
  title: string
  channel: string
  views?: number
  excerpt?: string
}

type Found = Post & { rank: number; video?: VideoInfo }

const videoId = (url: string) => url.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{6,})/)?.[1]

const SOURCES: [key: string, label: string][] = [
  ['hackernews', 'Hacker News'],
  ['reddit', 'Reddit'],
  ['x', 'X'],
  ['bluesky', 'Bluesky'],
  ['youtube', 'YouTube'],
  ['tiktok', 'TikTok'],
  ['instagram', 'Instagram'],
  ['polymarket', 'Polymarket'],
  ['web', 'Web'],
]

const count = (n: number | undefined, word: string) => (typeof n === 'number' && n > 0 ? `${n.toLocaleString('en')} ${word}` : '')

/** A line saying how much attention an item got, in the source's own terms. */
function attention(label: string, e: Engagement | null | undefined): string {
  if (!e) return ''
  const parts = [
    count(e.score, 'points'),
    count(e.views, 'views'),
    count(e.likes, 'likes'),
    count(e.reposts, 'reposts'),
    count(e.num_comments, 'comments'),
  ].filter(Boolean)
  return parts.length > 0 ? `${parts.join(', ')} on ${label}.` : ''
}

function toPost(key: string, label: string, item: Item): Found | null {
  // The discussion page where there is one; the article it points to goes in `links`, so it can be read.
  const url = item.hn_url ?? item.url
  if (!url || !item.date || !/^\d{4}-\d{2}-\d{2}/.test(item.date)) return null
  const name =
    key === 'reddit' && item.subreddit
      ? `r/${item.subreddit.replace(/^r\//, '')}`
      : (item.display_name ?? item.channel_name ?? item.author_name ?? item.author ?? item.source_domain) ||
        (item.author_handle ? `@${item.author_handle.replace(/^@/, '')}` : label)
  const comments = (item.top_comments ?? [])
    .filter((c) => c.excerpt)
    .slice(0, 3)
    .map((c) => `${c.author ?? 'A commenter'}: ${c.excerpt}`)
  const odds = (item.outcome_prices ?? []).map(([outcome, price]) => `${outcome} ${Math.round(price * 100)}%`).join(', ')
  const text = [
    item.title ?? item.question,
    item.text,
    item.snippet,
    item.transcript_snippet && `From the transcript: ${item.transcript_snippet}`,
    ...(item.transcript_highlights ?? []),
    ...(item.comment_insights ?? []),
    comments.length > 0 && `Top comments:\n${comments.join('\n')}`,
    odds && `Market odds: ${odds}${item.price_movement ? ` (${item.price_movement})` : ''}`,
    attention(label, item.engagement),
  ]
    .filter(Boolean)
    .join('\n')
    .trim()
  if (!text) return null
  const id = `${key}:${url}`
  const linked = item.hn_url ? item.url : key === 'web' ? item.url : undefined
  const watch = key === 'youtube' ? videoId(url) : undefined
  return {
    video: watch
      ? {
          videoId: watch,
          title: item.title ?? '',
          channel: item.channel_name ?? name,
          views: item.engagement?.views,
          excerpt: item.transcript_snippet?.trim() || undefined,
        }
      : undefined,
    id,
    name,
    // Where it was posted stands in for the handle, so the writer and the reader both see the source.
    handle: label,
    createdAt: `${item.date.slice(0, 10)}T12:00:00.000Z`,
    text,
    url,
    conversationId: id,
    quotedId: null,
    links: linked ? [linked] : [],
    images: [],
    rank: item.score ?? 0,
  }
}

/** Turns one of the skill's reports into posts. Exported for tests. */
export function reportToPosts(report: Report): Found[] {
  return SOURCES.flatMap(([key, label]) => {
    const items = Array.isArray(report[key]) ? (report[key] as Item[]) : []
    return items.flatMap((item) => toPost(key, label, item) ?? [])
  })
}

const LOG_TAGS: Record<string, string> = {
  reddit: 'reddit',
  bird: 'x',
  x: 'x',
  youtube: 'youtube',
  tiktok: 'tiktok',
  instagram: 'instagram',
  bluesky: 'bluesky',
  web: 'web',
  hn: 'hackernews',
  polymarket: 'polymarket',
}

/**
 * The skill does not put every failure in its report: some only reach its log, such as a refused key.
 * Reads them from there, by source key. Exported for tests.
 */
export function logErrors(log: string): Record<string, string> {
  const found: Record<string, string> = {}
  // eslint-disable-next-line no-control-regex
  for (const line of log.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').split(/[\r\n]/)) {
    const tagged = line.match(/\[(\w+)\]\s+(.*)$/)
    const flagged = line.match(/Error:\s+(\w+)\s+(.*)$/)
    const key = LOG_TAGS[(tagged?.[1] ?? flagged?.[1] ?? '').toLowerCase()]
    const text = tagged?.[2] ?? (flagged ? `${flagged[1]} ${flagged[2]}` : '')
    if (key && !found[key] && /\b[45]\d\d\b[^,]*(error|required|unauthor|forbidden|too many)|HTTP [45]\d\d|failed|timed out|unauthor/i.test(text)) found[key] = text.trim().slice(0, 200)
  }
  return found
}

/** The names the skill's --search flag takes, by source key. */
const SEARCH_NAMES: Record<string, string> = {
  reddit: 'reddit',
  x: 'x',
  youtube: 'youtube',
  hackernews: 'hn',
  polymarket: 'polymarket',
  tiktok: 'tiktok',
  instagram: 'instagram',
  bluesky: 'bluesky',
  web: 'web',
}

/** The sources that got as far as an answer, good or bad, before the log ended. Exported for tests. */
export function answered(log: string): Set<string> {
  const done = new Set<string>()
  // eslint-disable-next-line no-control-regex
  for (const line of log.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').split(/[\r\n]/)) {
    const name = line.match(/✓\s+(\w+)\s+Found/)?.[1] ?? line.match(/Error:\s+(\w+)\s/)?.[1] ?? line.match(/\[(web)\] \d+ results/)?.[1]
    const key = name && LOG_TAGS[name.toLowerCase()]
    if (key) done.add(key)
  }
  return done
}

function runOnce(
  topic: string,
  days: number,
  only: string[] | null,
  limit: { timeout: number; signal?: AbortSignal } = { timeout: 4 * 60_000, signal: cancelSignal() },
): Promise<{ stdout: string; log: string; failed: string | null }> {
  const script = path.join(SKILL_DIR, 'scripts', 'last30days.py')
  const args = [script, topic, '--days', String(days), '--quick', '--include-web', '--emit', 'json']
  if (only) args.push('--search', only.map((key) => SEARCH_NAMES[key]).join(','))
  return new Promise((resolve) => {
    execFile(
      'python3',
      args,
      { cwd: SKILL_DIR, maxBuffer: 32 * 1024 * 1024, ...limit },
      (error, stdout, stderr) => resolve({ stdout, log: stderr, failed: error ? error.message.split('\n')[0] : null }),
    )
  })
}

/**
 * Asks one source alone, so it can say whether it works without waiting on the others.
 * It is a small real search: the only honest test of a key or a sign-in.
 */
export async function probe(key: string, topic: string): Promise<{ items: number; error: string | null }> {
  if (key === 'reddit' && redditWay()) {
    try {
      return { items: (await searchReddit(topic, 7)).length, error: null }
    } catch (error) {
      return { items: 0, error: error instanceof Error ? error.message : String(error) }
    }
  }
  if (!SEARCH_NAMES[key]) return { items: 0, error: 'Unknown source.' }
  const run = await runOnce(topic, 7, [key], { timeout: 100_000 })
  const said = logErrors(run.log)[key] ?? null
  if (run.failed) return { items: 0, error: said ?? 'timed out' }
  try {
    const report = JSON.parse(run.stdout.slice(run.stdout.indexOf('{'))) as Report
    const items = Array.isArray(report[key]) ? (report[key] as unknown[]).length : 0
    const reported = report[`${key}_error`]
    return { items, error: items > 0 ? null : typeof reported === 'string' && reported ? reported : said }
  } catch {
    return { items: 0, error: 'It returned something unreadable.' }
  }
}

async function runSkill(topic: string, days: number, skip: Set<string>): Promise<{ report: Report; errors: Record<string, string> }> {
  if (!existsSync(path.join(SKILL_DIR, 'scripts', 'last30days.py'))) {
    throw new Error(`The last30days skill was not found in ${SKILL_DIR}. Set BUZZ_BOARD_LAST30DAYS to its folder.`)
  }
  // A source that hung for one topic is left out for the next ones, so each does not wait for it again.
  const first = skip.size > 0 ? Object.keys(SEARCH_NAMES).filter((key) => !skip.has(key)) : null
  let run = await runOnce(topic, days, first)
  const errors = logErrors(run.log)
  for (const key of skip) errors[key] ??= 'timed out'
  if (run.failed) {
    checkCancelled()
    // The skill gives nothing at all when one source never answers. Ask again, without the ones that hung.
    const done = answered(run.log)
    // A source that says it timed out can still hold the whole search up, so it counts as stuck too.
    const stuck = (key: string) => !done.has(key) || /timed out/i.test(errors[key] ?? '')
    const hung = Object.keys(SEARCH_NAMES).filter((key) => stuck(key) && !skip.has(key))
    const rest = Object.keys(SEARCH_NAMES).filter((key) => !stuck(key) && !skip.has(key))
    if (rest.length === 0 || hung.length === 0) throw new Error(`last30days failed for "${topic}": ${run.failed}`)
    for (const key of hung) {
      errors[key] ??= 'timed out'
      skip.add(key)
    }
    console.log(`No answer from ${hung.join(', ')}. Searching again without them.`)
    run = await runOnce(topic, days, rest)
    if (run.failed) throw new Error(`last30days failed for "${topic}": ${run.failed}`)
    Object.assign(errors, { ...logErrors(run.log), ...errors })
  }
  try {
    return { report: JSON.parse(run.stdout.slice(run.stdout.indexOf('{'))) as Report, errors }
  } catch {
    throw new Error(`last30days returned something unreadable for "${topic}".`)
  }
}

export interface Research {
  posts: Post[]
  /** The videos among the posts, by post id. */
  videos: Record<string, VideoInfo>
  /** How many items each source gave, by its label. */
  bySource: Record<string, number>
  /** Sources the skill said it could not reach, with its reason. */
  failed: string[]
  /** What each source gave or said, by its key, for the Sources list in Settings. */
  sources: Record<string, { items: number; error: string | null }>
}

/** Runs each topic in turn and returns everything found, best first, without duplicates. */
export async function research(topics: string[], days: number): Promise<Research> {
  const found = new Map<string, Found>()
  const failed = new Set<string>()
  const sources: Research['sources'] = {}
  // With the reader's own Reddit app, Reddit is read directly and the skill is told to leave it out.
  // Sources the reader turned off are never asked, and nothing is recorded for them.
  const off = new Set(sourcesOff())
  const direct = redditWay() !== null && !off.has('reddit')
  const reddit = { items: 0, error: null as string | null }
  const hung = new Set<string>([...off, ...(direct ? ['reddit'] : [])])
  // A search that could not run at all is not the same as one that found nothing.
  let ran = 0
  let broke: unknown = null
  for (const [i, topic] of topics.entries()) {
    checkCancelled()
    setDetail(`${topic} (${i + 1} of ${topics.length})`)
    console.log(`Researching "${topic}"…`)
    try {
      const { report, errors } = await runSkill(topic, days, hung)
      ran++
      for (const [key] of SOURCES) {
        if (off.has(key)) continue
        const items = Array.isArray(report[key]) ? (report[key] as unknown[]).length : 0
        const said = report[`${key}_error`]
        const error = typeof said === 'string' && said ? said : (errors[key] ?? null)
        const before = sources[key]
        // A source that gave something for any topic is working; its error only stands when it never did.
        sources[key] = { items: (before?.items ?? 0) + items, error: (before?.items ?? 0) + items > 0 ? null : (error ?? before?.error ?? null) }
      }
      for (const post of reportToPosts(report)) {
        const before = found.get(post.id)
        if (!before || post.rank > before.rank) found.set(post.id, post)
      }
      for (const [key, value] of Object.entries(report)) {
        if (key.endsWith('_error') && typeof value === 'string' && value) failed.add(`${key.replace(/_error$/, '')}: ${value}`)
      }
    } catch (error) {
      checkCancelled()
      // One topic failing never costs the others.
      broke = error
      console.error(error instanceof Error ? error.message : error)
    }
    if (direct) {
      try {
        const posts = await searchReddit(topic, days)
        reddit.items += posts.length
        for (const post of posts) {
          const before = found.get(post.id)
          if (!before || post.rank > before.rank) found.set(post.id, post)
        }
      } catch (error) {
        checkCancelled()
        reddit.error = error instanceof Error ? error.message : String(error)
        console.error(`Reddit: ${reddit.error}`)
      }
    }
  }
  // Nothing ran and nothing came back: say so, so the desk is tried again soon and not put off a day.
  if (ran === 0 && found.size === 0 && broke) throw broke instanceof Error ? broke : new Error(String(broke))
  if (direct) sources.reddit = { items: reddit.items, error: reddit.items > 0 ? null : reddit.error }
  const ranked = [...found.values()].sort((a, b) => b.rank - a.rank)
  const bySource: Record<string, number> = {}
  for (const post of ranked) bySource[post.handle] = (bySource[post.handle] ?? 0) + 1
  const videos: Record<string, VideoInfo> = {}
  for (const post of ranked) if (post.video) videos[post.id] = post.video
  return { posts: ranked.map(({ rank: _rank, video: _video, ...post }) => post), videos, bySource, failed: [...failed], sources }
}
