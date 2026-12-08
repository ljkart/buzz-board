import type { Post } from './db.ts'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null

function dig(value: unknown, ...keys: string[]): unknown {
  let current = value
  for (const key of keys) {
    if (!isObject(current)) return undefined
    current = current[key]
  }
  return current
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Turns one post object from X's timeline data into our shape. Returns null for anything unexpected. */
function toPost(raw: Json): Post | null {
  // Some posts arrive wrapped ("TweetWithVisibilityResults").
  const tweet = isObject(raw.tweet) ? raw.tweet : raw
  const legacy = tweet.legacy
  const id = text(tweet.rest_id)
  if (!isObject(legacy) || !id) return null

  const user = dig(tweet, 'core', 'user_results', 'result')
  const name = text(dig(user, 'core', 'name')) || text(dig(user, 'legacy', 'name'))
  const screenName = text(dig(user, 'core', 'screen_name')) || text(dig(user, 'legacy', 'screen_name'))
  if (!screenName) return null

  // X changes its shapes without notice: anything that is not a list counts as empty.
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
  const urls = [
    ...list(dig(legacy, 'entities', 'urls')),
    ...list(dig(tweet, 'note_tweet', 'note_tweet_results', 'result', 'entity_set', 'urls')),
  ].filter(isObject)
  const media = list(dig(legacy, 'extended_entities', 'media')).filter(isObject)

  // Long posts keep their full text in note_tweet; full_text is cut at 280 characters.
  let body = text(dig(tweet, 'note_tweet', 'note_tweet_results', 'result', 'text')) || text(legacy.full_text)
  const links: string[] = []
  for (const url of urls) {
    const short = text(url.url)
    const expanded = text(url.expanded_url)
    if (!short || !expanded) continue
    body = body.split(short).join(expanded)
    if (!links.includes(expanded)) links.push(expanded)
  }
  // Attached media leaves a short link at the end of the text.
  for (const item of media) body = body.split(text(item.url)).join('')
  body = body.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()

  const created = new Date(text(legacy.created_at))
  if (Number.isNaN(created.getTime())) return null

  return {
    id,
    name: name || screenName,
    handle: `@${screenName}`,
    createdAt: created.toISOString(),
    text: body,
    url: `https://x.com/${screenName}/status/${id}`,
    conversationId: text(legacy.conversation_id_str) || id,
    quotedId: text(legacy.quoted_status_id_str) || null,
    links: links.filter((link) => !/^https?:\/\/(x|twitter)\.com\//.test(link)),
    images: media.filter((item) => item.type === 'photo').map((item) => text(item.media_url_https)).filter(Boolean),
  }
}

/**
 * Finds every post in a timeline or thread response from X.
 * It walks the whole document instead of following one fixed path, because X moves things around.
 * Adverts are skipped. A repost is stored as the original post.
 */
export function parsePosts(payload: unknown): Post[] {
  const found = new Map<string, Post>()

  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item)
      return
    }
    if (!isObject(node)) return
    if ('promotedMetadata' in node) return

    const result = dig(node, 'tweet_results', 'result')
    if (isObject(result)) {
      const inner = isObject(result.tweet) ? result.tweet : result
      const reposted = dig(inner, 'legacy', 'retweeted_status_result', 'result')
      const post = toPost(isObject(reposted) ? reposted : result)
      if (post && post.text) found.set(post.id, post)
      const quoted = dig(inner, 'quoted_status_result', 'result')
      if (isObject(quoted)) {
        const quotedPost = toPost(quoted)
        if (quotedPost && quotedPost.text && !found.has(quotedPost.id)) found.set(quotedPost.id, quotedPost)
      }
      return
    }
    for (const value of Object.values(node)) visit(value)
  }

  visit(payload)
  return [...found.values()]
}
