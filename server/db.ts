import { DatabaseSync } from 'node:sqlite'
import type { Edition } from '../src/data/types.ts'
import { DB_PATH } from './config.ts'

export interface Post {
  id: string
  name: string
  handle: string
  /** ISO, UTC */
  createdAt: string
  text: string
  url: string
  conversationId: string
  quotedId: string | null
  links: string[]
  images: string[]
}

export interface Article {
  url: string
  title: string
  publisher: string
  paragraphs: string[]
  image: string | null
  minutes: number
}

const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY, name TEXT, handle TEXT, created_at TEXT, text TEXT, url TEXT,
    conversation_id TEXT, quoted_id TEXT, links TEXT, images TEXT, seen_at TEXT
  );
  CREATE INDEX IF NOT EXISTS posts_created ON posts (created_at);
  CREATE TABLE IF NOT EXISTS threads (root_id TEXT PRIMARY KEY, parts TEXT, fetched_at TEXT);
  CREATE TABLE IF NOT EXISTS articles (url TEXT PRIMARY KEY, data TEXT, fetched_at TEXT);
  CREATE TABLE IF NOT EXISTS editions (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT, data TEXT);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`)

export function savePosts(posts: Post[]): number {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO posts (id, name, handle, created_at, text, url, conversation_id, quoted_id, links, images, seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  let added = 0
  const now = new Date().toISOString()
  for (const p of posts) {
    const result = insert.run(
      p.id, p.name, p.handle, p.createdAt, p.text, p.url, p.conversationId, p.quotedId,
      JSON.stringify(p.links), JSON.stringify(p.images), now,
    )
    added += Number(result.changes)
  }
  return added
}

interface PostRow {
  id: string; name: string; handle: string; created_at: string; text: string; url: string
  conversation_id: string; quoted_id: string | null; links: string; images: string
}

export function postsSince(sinceIso: string, limit: number): Post[] {
  const rows = db
    // "For you" shows posts older than a day. One first seen in the window counts too, if it is under a week old.
    .prepare(
      'SELECT * FROM posts WHERE created_at >= ? OR (seen_at >= ? AND created_at >= ?) ORDER BY created_at DESC LIMIT ?',
    )
    .all(sinceIso, sinceIso, new Date(Date.parse(sinceIso) - 6 * 86_400_000).toISOString(), limit) as unknown as PostRow[]
  return rows.map((r) => ({
    id: r.id, name: r.name, handle: r.handle, createdAt: r.created_at, text: r.text, url: r.url,
    conversationId: r.conversation_id, quotedId: r.quoted_id,
    links: JSON.parse(r.links) as string[], images: JSON.parse(r.images) as string[],
  }))
}

/** Posts first seen after a moment, newest first: what a read brought in that was not there before. */
export function postsSeenSince(sinceIso: string, limit: number): Post[] {
  const rows = db
    .prepare('SELECT * FROM posts WHERE seen_at > ? ORDER BY created_at DESC LIMIT ?')
    .all(sinceIso, limit) as unknown as PostRow[]
  return rows.map((r) => ({
    id: r.id, name: r.name, handle: r.handle, createdAt: r.created_at, text: r.text, url: r.url,
    conversationId: r.conversation_id, quotedId: r.quoted_id,
    links: JSON.parse(r.links) as string[], images: JSON.parse(r.images) as string[],
  }))
}

/** Whether a post is already stored. */
export function hasPost(id: string): boolean {
  return db.prepare('SELECT 1 AS found FROM posts WHERE id = ?').get(id) !== undefined
}

/** Old material is dropped so the database does not grow for ever. An edition only looks back a day. */
export function prune() {
  const before = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  db.prepare('DELETE FROM posts WHERE seen_at < ?').run(before(14))
  db.prepare('DELETE FROM threads WHERE fetched_at < ?').run(before(30))
  db.prepare('DELETE FROM articles WHERE fetched_at < ?').run(before(30))
  // Only the newest edition is shown; two more are kept in case one has to be looked at again.
  db.prepare('DELETE FROM editions WHERE id NOT IN (SELECT id FROM editions ORDER BY id DESC LIMIT 3)').run()
}

export function newestPostTime(): string | null {
  const row = db.prepare('SELECT MAX(created_at) AS t FROM posts').get() as { t: string | null } | undefined
  return row?.t ?? null
}

export function saveThread(rootId: string, parts: string[]) {
  db.prepare('INSERT OR REPLACE INTO threads (root_id, parts, fetched_at) VALUES (?, ?, ?)').run(
    rootId, JSON.stringify(parts), new Date().toISOString(),
  )
}

export function getThread(rootId: string): string[] | null {
  const row = db.prepare('SELECT parts FROM threads WHERE root_id = ?').get(rootId) as { parts: string } | undefined
  return row ? (JSON.parse(row.parts) as string[]) : null
}

/** `null` data records a page that could not be read, so it is not tried again every run. */
export function saveArticle(url: string, article: Article | null) {
  db.prepare('INSERT OR REPLACE INTO articles (url, data, fetched_at) VALUES (?, ?, ?)').run(
    url, JSON.stringify(article), new Date().toISOString(),
  )
}

export function getArticle(url: string): { tried: boolean; article: Article | null } {
  const row = db.prepare('SELECT data FROM articles WHERE url = ?').get(url) as { data: string } | undefined
  return row ? { tried: true, article: JSON.parse(row.data) as Article | null } : { tried: false, article: null }
}

export function saveEdition(edition: Edition) {
  db.prepare('INSERT INTO editions (created_at, data) VALUES (?, ?)').run(edition.updatedAt, JSON.stringify(edition))
  // Keep a week of editions.
  db.exec('DELETE FROM editions WHERE id NOT IN (SELECT id FROM editions ORDER BY id DESC LIMIT 400)')
}

export function latestEdition(): Edition | null {
  const row = db.prepare('SELECT data FROM editions ORDER BY id DESC LIMIT 1').get() as { data: string } | undefined
  return row ? (JSON.parse(row.data) as Edition) : null
}

export function getMeta(key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function setMeta(key: string, value: string) {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value)
}

/** Forgets everything read from X. Used when a different account is connected. Settings and keys are kept. */
export function clearTimeline() {
  db.exec('DELETE FROM posts; DELETE FROM threads; DELETE FROM editions;')
}
