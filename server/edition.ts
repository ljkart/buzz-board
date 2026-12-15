import type { Edition, SourcePost, Story, Video } from '../src/data/types.ts'
import { SECTION_SHORT, TIMELINE_STORIES } from '../src/data/types.ts'
import { fetchArticle, isArticleLink, siteOf } from './articles.ts'
import { INTERVAL_MINUTES, MAX_ARTICLES, WINDOW_HOURS, localIso, writerSettings } from './config.ts'
import type { Post } from './db.ts'
import { nextModel, type Try } from './plan.ts'
import { getArticle, getThread, latestEdition, postsSeenSince, postsSince, saveArticle, setMeta } from './db.ts'
import { cancelled, checkCancelled, setPhase } from './progress.ts'
import { pulseLevel } from './pulse.ts'
import type { VideoInfo } from './research.ts'
import type { Brief, Draft } from './write.ts'
import { timelineBrief, writeBasic, writeWithClaude, writeWithLocal, writeWithOpenRouter } from './write.ts'

/** A name short enough for the phone's section bar. */
const shortName = (id: string, name: string) =>
  name.length <= 14 ? name : (SECTION_SHORT[id] ?? name.split(/\s*[&,/]\s*|\s+/)[0])

function mostShared(links: string[]): string | null {
  const counts = new Map<string, number>()
  for (const link of links) counts.set(link, (counts.get(link) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** A desk's material: what was found on the platforms, the desk's previous edition, and the editor's brief for it. */
export interface Given {
  desk: { id: string; name: string; days: number }
  /** The most stories to show; the rest are listed by headline. */
  limit: number
  /** When the desk's next edition is due. */
  nextAt: Date
  brief: Brief
  posts: Post[]
  videos: Record<string, VideoInfo>
  previous: Edition | null
}

/**
 * Builds the next edition from the stored posts, or from the material given.
 * Returns null when there is nothing to make one from.
 */
export async function buildEdition(now = new Date(), given?: Given, whole = false): Promise<Edition | null> {
  const since = new Date(now.getTime() - WINDOW_HOURS * 3_600_000).toISOString()
  const previous = given ? given.previous : latestEdition()
  const lastDay = given ? [] : postsSince(since, 600)
  // The timeline is written a little at a time: each edition writes only the posts that arrived since the
  // last one and puts those stories first; the earlier stories of the day follow as they were.
  // After a failed or missing edition the whole day is written again.
  const carry =
    !whole &&
    !given &&
    previous !== null &&
    !previous.unwritten &&
    previous.summariser !== 'basic' &&
    now.getTime() - new Date(previous.updatedAt).getTime() < WINDOW_HOURS * 3_600_000
  const posts = given?.posts ?? (carry ? postsSeenSince(new Date(previous!.updatedAt).toISOString(), 600) : lastDay)
  if (posts.length === 0) {
    // Nothing new arrived: the edition stays as it is, only its times move on.
    if (!carry || !previous) return null
    return {
      ...previous,
      updatedAt: localIso(now),
      nextRefreshAt: localIso(new Date(now.getTime() + INTERVAL_MINUTES * 60_000)),
      defaultLastReadAt: previous.updatedAt,
    }
  }
  const byId = new Map(posts.map((post) => [post.id, post]))
  const brief = given?.brief ?? timelineBrief()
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
  // A desk's run says nothing about the timeline's writer, so it leaves that note alone.
  const noteKey = given ? `desk:${given.desk.id}:writerError` : 'writerError'
  setMeta(noteKey, '')
  let fellBack: string | null = null
  let drafts: Draft[] = []
  let summariser: Edition['summariser'] = 'basic'
  let usedModel = settings.model
  if (settings.writer !== 'basic') {
    checkCancelled()
    const write = (model: string) =>
      settings.writer === 'claude'
        ? writeWithClaude(posts, previous, model, settings.anthropicKey, brief)
        : settings.writer === 'openrouter'
          ? writeWithOpenRouter(posts, previous, model, settings.openrouterKey, brief)
          : writeWithLocal(posts, previous, model, settings.ollamaUrl, brief)
    // The chosen model gets two tries, then the backup model one, before the posts are grouped without a model.
    const backup = settings.writer === 'openrouter' ? settings.backupModel : ''
    const tries: Try[] = []
    for (let model = nextModel(tries, settings.model, backup); model !== null; model = nextModel(tries, settings.model, backup)) {
      setPhase('writing', model)
      try {
        drafts = await write(model)
        if (drafts.length === 0) throw new Error('The model returned no stories.')
        summariser = settings.writer
        usedModel = model
        fellBack = null
        if (model !== settings.model) console.log(`Written by the backup model, ${model}.`)
        break
      } catch (error) {
        // A cancelled run publishes nothing; it does not fall back to basic grouping.
        checkCancelled()
        drafts = []
        const message = error instanceof Error ? error.message : String(error)
        console.error(`Writing with ${model} failed: ${message}`)
        tries.push({ model, error: message })
        fellBack = tries.map((t) => `${t.model}: ${t.error}`).filter((line, n, all) => all.indexOf(line) === n).join(' · ').slice(0, 300)
      }
    }
    if (fellBack) setMeta(noteKey, fellBack)
  }
  // A model that fails, or returns nothing usable, never costs you the edition.
  if (drafts.length === 0) {
    drafts = writeBasic(posts, brief)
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
  // A week of material is dated by day; a day of posts by the clock.
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const when = (iso: string) =>
    given ? day(iso) : localIso(new Date(iso)).slice(0, 10) === today ? clock(iso) : 'Yesterday'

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
      time: when(post.createdAt),
      text: post.text,
      url: post.url,
      images: post.images.length > 0 ? post.images : undefined,
    }))

    // An update needs something new: a post that arrived after the previous edition.
    // A desk is only ever given items it has not shown before, so anything it has is news.
    const hasNews = previous !== null && (given !== undefined || carry || localIso(new Date(newest.createdAt)) > previous.updatedAt)
    const update = before && draft.update && hasNews ? draft.update : undefined
    const timeline = before
      ? [
          ...(before.timeline ?? [{ when: 'Earlier', text: before.summary }]),
          ...(update ? [{ when: given ? day(newest.createdAt) : `Today, ${clock(newest.createdAt)}`, text: update }] : []),
        ].slice(-8)
      : undefined

    // A timeline story that continues keeps the posts it already had; the new ones join them.
    const kept = carry && before ? before.posts.filter((post) => !sourcePosts.some((mine) => mine.url === post.url)) : []
    const allVoices = [...new Set([...voices, ...(carry && before ? before.voices : [])])]
    const image = own.find((post) => post.images.length > 0)
    // For a desk, each post's handle is the place it was found.
    const counts = new Map<string, number>()
    if (given) for (const post of own) counts.set(post.handle, (counts.get(post.handle) ?? 0) + 1)
    const places = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
    return {
      pulse: given ? pulseLevel(places.length, own.length) : undefined,
      places: given ? places : undefined,
      id: draft.id,
      section: draft.section,
      headline: draft.headline,
      summary: draft.summary,
      detail: draft.detail,
      points: draft.points?.length ? draft.points : undefined,
      why: draft.why,
      topic: draft.topic ?? before?.topic,
      timeline,
      update,
      concluded: draft.concluded || undefined,
      article: link
        ? {
            title: article?.title ?? siteOf(link),
            publisher: article?.publisher ?? siteOf(link),
            minutes: article?.minutes ?? 0,
            url: link,
            text: article?.paragraphs,
          }
        : undefined,
      thread:
        threadPost && threadParts ? { name: threadPost.name, handle: threadPost.handle, parts: threadParts } : undefined,
      debate: draft.debate ?? undefined,
      voices: allVoices.slice(0, 3),
      voiceCount: Math.max(allVoices.length, carry && before ? before.voiceCount : 0),
      postCount: own.length + (carry && before ? before.postCount : 0),
      updatedAt: localIso(new Date(newest.createdAt)),
      writtenAt: localIso(now),
      posts: [...kept, ...sourcePosts].slice(-30),
      image: image
        ? { credit: `Posted by ${image.name}`, src: image.images[0] }
        : article?.image
          ? { credit: article.publisher, src: article.image }
          : carry
            ? before?.image
            : undefined,
    }
  })

  // A desk's front page is ordered by how widely a story is discussed; the editor's order settles ties.
  if (given) stories.sort((a, b) => (b.pulse ?? 0) - (a.pulse ?? 0) || b.postCount - a.postCount)
  if (carry && previous) {
    const fresh = new Set(stories.map((story) => story.id))
    const cutoff = localIso(new Date(now.getTime() - WINDOW_HOURS * 3_600_000))
    const earlier = [...previousStories.values()]
      .filter((story) => !fresh.has(story.id) && (story.writtenAt ?? story.updatedAt) > cutoff)
      .map((story) => ({ ...story, update: undefined }))
    stories.push(...earlier)
    stories.splice(TIMELINE_STORIES)
  }
  // A desk shows its biggest stories and no more. The others are named at the end, so nothing is hidden.
  const cut = given ? stories.splice(given.limit) : []
  const more = cut.map((story) => ({ headline: story.headline, summary: story.summary, url: story.posts.at(-1)?.url }))
  const kept = new Set(stories.map((story) => story.id))
  // Yesterday's biggest stories that did not continue today: a last chance to save them before they go.
  const earlier = given?.previous
    ? [given.previous.lead, ...given.previous.secondaries, ...given.previous.sections.flatMap((s) => s.stories)]
        .filter((story) => !kept.has(story.id))
        .sort((a, b) => (b.pulse ?? 0) - (a.pulse ?? 0) || b.postCount - a.postCount)
        .slice(0, 3)
    : []

  const videos: Video[] = []
  if (given) {
    const seen = new Set<string>()
    for (const draft of drafts) {
      for (const id of draft.postIds) {
        const video = given.videos[id]
        const post = byId.get(id)
        if (!video || !post || seen.has(video.videoId)) continue
        seen.add(video.videoId)
        videos.push({
          id: video.videoId,
          title: video.title || post.text.split('\n')[0],
          channel: video.channel,
          url: post.url,
          views: video.views,
          storyId: kept.has(draft.id) ? draft.id : undefined,
          excerpt: video.excerpt,
        })
      }
    }
    videos.sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    // The writer only files a few videos under stories. The rest of this period's videos follow, the ones
    // with a transcript first, so Watch is a real shelf and not three leftovers.
    const since = now.getTime() - given.desk.days * 86_400_000
    const extras: Video[] = []
    for (const post of given.posts) {
      const video = given.videos[post.id]
      if (!video || seen.has(video.videoId) || new Date(post.createdAt).getTime() < since) continue
      seen.add(video.videoId)
      extras.push({
        id: video.videoId,
        title: video.title || post.text.split('\n')[0],
        channel: video.channel,
        url: post.url,
        views: video.views,
        excerpt: video.excerpt,
      })
    }
    extras.sort((a, b) => Number(Boolean(b.excerpt)) - Number(Boolean(a.excerpt)) || (b.views ?? 0) - (a.views ?? 0))
    videos.push(...extras)
  }

  const sectionSettings = brief.sections.filter((section) => section.on)
  const [lead, ...rest] = stories
  const secondaries = rest.length >= 5 ? rest.slice(0, 4) : []
  const briefs = rest.slice(secondaries.length)

  return {
    desk: given?.desk,
    videos: given ? videos.slice(0, 6) : undefined,
    more: more.length > 0 ? more : undefined,
    earlier: earlier.length > 0 ? earlier : undefined,
    updatedAt: localIso(now),
    nextRefreshAt: localIso(given ? given.nextAt : new Date(now.getTime() + INTERVAL_MINUTES * 60_000)),
    defaultLastReadAt: previous?.updatedAt ?? localIso(new Date(now.getTime() - 2 * 3_600_000)),
    postCount: (carry ? lastDay : posts).length,
    peopleCount: new Set((carry ? lastDay : posts).map((post) => post.handle)).size,
    lead,
    secondaries,
    sections: sectionSettings
      .map(({ id, name }) => ({
        id,
        name,
        shortName: shortName(id, name),
        stories: briefs.filter((story) => story.section === id),
      }))
      // A section with nothing below the top stories is still listed, so its name is known.
      .filter((section) => section.stories.length > 0 || [lead, ...secondaries].some((s) => s.section === section.id)),
    summariser,
    unwritten: fellBack ?? undefined,
    model: summariser === 'basic' ? undefined : usedModel,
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
