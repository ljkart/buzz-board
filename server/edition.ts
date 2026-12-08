import type { Edition, SourcePost, Story } from '../src/data/types.ts'
import { SECTION_SHORT } from '../src/data/types.ts'
import { fetchArticle, isArticleLink } from './articles.ts'
import { INTERVAL_MINUTES, MAX_ARTICLES, WINDOW_HOURS, localIso, readerSettings, writerSettings } from './config.ts'
import type { Post } from './db.ts'
import { getArticle, getThread, latestEdition, postsSince, saveArticle, setMeta } from './db.ts'
import { cancelled, checkCancelled, setPhase } from './progress.ts'
import type { Draft } from './write.ts'
import { writeBasic, writeWithClaude, writeWithLocal, writeWithOpenRouter } from './write.ts'

/** A name short enough for the phone's section bar. */
const shortName = (id: string, name: string) =>
  name.length <= 14 ? name : (SECTION_SHORT[id] ?? name.split(/\s*[&,/]\s*|\s+/)[0])

function mostShared(links: string[]): string | null {
  const counts = new Map<string, number>()
  for (const link of links) counts.set(link, (counts.get(link) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Builds the next edition from the stored posts. Returns null when there is nothing to make one from. */
export async function buildEdition(now = new Date()): Promise<Edition | null> {
  const since = new Date(now.getTime() - WINDOW_HOURS * 3_600_000).toISOString()
  const posts = postsSince(since, 400)
  if (posts.length === 0) return null
  const byId = new Map(posts.map((post) => [post.id, post]))
  const previous = latestEdition()
  const previousStories = new Map(
    previous
      ? [previous.lead, ...previous.secondaries, ...previous.sections.flatMap((s) => s.stories)].map((s) => [s.id, s])
      : [],
  )

  const settings = writerSettings()
  let fetched = 0
  if (settings.writer !== 'basic') {
    // Read the most shared links first, so the writer can report what the articles say.
    const counts = new Map<string, number>()
    for (const link of posts.flatMap((post) => post.links).filter(isArticleLink)) {
      counts.set(link, (counts.get(link) ?? 0) + 1)
    }
    const wanted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([link]) => link)
    setPhase('articles', 'Reading linked articles')
    for (const link of wanted) {
      checkCancelled()
      if (fetched >= MAX_ARTICLES) break
      if (getArticle(link).tried) continue
      saveArticle(link, await fetchArticle(link))
      fetched++
    }
  }
  setMeta('writerError', '')
  let drafts: Draft[] = []
  let summariser: Edition['summariser'] = 'basic'
  if (settings.writer !== 'basic') {
    checkCancelled()
    setPhase('writing', settings.model)
    try {
      drafts =
        settings.writer === 'claude'
          ? await writeWithClaude(posts, previous, settings.model, settings.anthropicKey)
          : settings.writer === 'openrouter'
            ? await writeWithOpenRouter(posts, previous, settings.model, settings.openrouterKey)
            : await writeWithLocal(posts, previous, settings.model, settings.ollamaUrl)
      summariser = settings.writer
    } catch (error) {
      // A cancelled run publishes nothing; it does not fall back to basic grouping.
      checkCancelled()
      const message = error instanceof Error ? error.message : String(error)
      console.error(`Writing with ${settings.model} failed, using basic grouping: ${message}`)
      setMeta('writerError', `${settings.model}: ${message}`.slice(0, 300))
    }
  }
  // A model that fails, or returns nothing usable, never costs you the edition.
  if (drafts.length === 0) {
    drafts = writeBasic(posts)
    summariser = 'basic'
  }
  if (drafts.length === 0) return null

  // Read the article behind the biggest stories, a few per run.
  setPhase('finishing', 'Reading linked articles')
  const articleFor = new Map<string, string>()
  for (const draft of drafts) {
    const links = draft.postIds.flatMap((id) => byId.get(id)?.links ?? []).filter(isArticleLink)
    const link = mostShared(links)
    if (!link) continue
    articleFor.set(draft.id, link)
    if (cancelled()) break
    if (getArticle(link).tried || fetched >= MAX_ARTICLES * 2) continue
    saveArticle(link, await fetchArticle(link))
    fetched++
  }

  checkCancelled()
  const clock = (iso: string) => localIso(new Date(iso)).slice(11, 16)
  const today = localIso(now).slice(0, 10)

  const stories: Story[] = drafts.map((draft) => {
    const own = draft.postIds
      .flatMap((id) => byId.get(id) ?? [])
      .sort((a: Post, b: Post) => a.createdAt.localeCompare(b.createdAt))
    const voices = [...new Set(own.map((post) => post.name))]
    const newest = own[own.length - 1]
    const before = previousStories.get(draft.id)
    const link = articleFor.get(draft.id)
    const article = link ? getArticle(link).article : null

    const threadPost = own.find((post) => getThread(post.conversationId))
    const threadParts = threadPost ? getThread(threadPost.conversationId) : null

    const sourcePosts: SourcePost[] = own.slice(-30).map((post) => ({
      name: post.name,
      handle: post.handle,
      time: localIso(new Date(post.createdAt)).slice(0, 10) === today ? clock(post.createdAt) : 'Yesterday',
      text: post.text,
      url: post.url,
      images: post.images.length > 0 ? post.images : undefined,
    }))

    // An update needs something new: a post that arrived after the previous edition.
    const hasNews = previous !== null && localIso(new Date(newest.createdAt)) > previous.updatedAt
    const update = before && draft.update && hasNews ? draft.update : undefined
    const timeline = before
      ? [
          ...(before.timeline ?? [{ when: 'Earlier', text: before.summary }]),
          ...(update ? [{ when: `Today, ${clock(newest.createdAt)}`, text: update }] : []),
        ].slice(-8)
      : undefined

    const image = own.find((post) => post.images.length > 0)
    return {
      id: draft.id,
      section: draft.section,
      headline: draft.headline,
      summary: draft.summary,
      detail: draft.detail,
      why: draft.why,
      topic: draft.topic ?? before?.topic,
      timeline,
      update,
      concluded: draft.concluded || undefined,
      article: link
        ? {
            title: article?.title ?? new URL(link).hostname.replace(/^www\./, ''),
            publisher: article?.publisher ?? new URL(link).hostname.replace(/^www\./, ''),
            minutes: article?.minutes ?? 0,
            url: link,
            text: article?.paragraphs,
          }
        : undefined,
      thread:
        threadPost && threadParts ? { name: threadPost.name, handle: threadPost.handle, parts: threadParts } : undefined,
      debate: draft.debate ?? undefined,
      voices: voices.slice(0, 3),
      voiceCount: voices.length,
      postCount: own.length,
      updatedAt: localIso(new Date(newest.createdAt)),
      posts: sourcePosts,
      image: image
        ? { credit: `Posted by ${image.name}`, src: image.images[0] }
        : article?.image
          ? { credit: article.publisher, src: article.image }
          : undefined,
    }
  })

  const [lead, ...rest] = stories
  const secondaries = rest.length >= 5 ? rest.slice(0, 4) : []
  const briefs = rest.slice(secondaries.length)

  return {
    updatedAt: localIso(now),
    nextRefreshAt: localIso(new Date(now.getTime() + INTERVAL_MINUTES * 60_000)),
    defaultLastReadAt: previous?.updatedAt ?? localIso(new Date(now.getTime() - 2 * 3_600_000)),
    postCount: posts.length,
    peopleCount: new Set(posts.map((post) => post.handle)).size,
    lead,
    secondaries,
    sections: readerSettings()
      .sections.filter((section) => section.on)
      .map(({ id, name }) => ({
        id,
        name,
        shortName: shortName(id, name),
        stories: briefs.filter((story) => story.section === id),
      }))
      // A section with nothing below the top stories is still listed, so its name is known.
      .filter((section) => section.stories.length > 0 || [lead, ...secondaries].some((s) => s.section === section.id)),
    summariser,
    model: summariser === 'basic' ? undefined : settings.model,
  }
}

/** Conversations where one author posted several times: likely threads worth reading in full. */
export function threadCandidates(posts: Post[], limit: number): string[] {
  const counts = new Map<string, number>()
  for (const post of posts) {
    const key = `${post.conversationId}|${post.handle}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const roots = new Set<string>()
  for (const post of posts) {
    const several = (counts.get(`${post.conversationId}|${post.handle}`) ?? 0) >= 2
    const marked = post.conversationId === post.id && /(🧵|\b1\/(\d+)?(\s|$)|\bthread\b)/i.test(post.text)
    if ((several || marked) && !getThread(post.conversationId)) roots.add(post.conversationId)
  }
  return [...roots].slice(0, limit)
}
