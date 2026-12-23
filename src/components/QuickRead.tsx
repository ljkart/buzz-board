import { Bookmark, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import type { Story } from '../data/edition'
import { postUrl, sectionName, source } from '../data/edition'
import { readingTime } from '../lib/budget'
import { setNoticeHost } from '../lib/notify'
import { clock, relativeTime } from '../lib/time'
import { ExplainSimply } from './ExplainSimply'
import { Plate } from './Plate'
import { FollowRow, Timeline } from './StoryExtras'

export interface QuickPosition {
  filter: 'all' | 'new'
  index: number
}

interface Props {
  stories: Story[]
  /** Total in the edition, for the end line. */
  editionTotal: number
  numberOf: Map<string, number>
  lastRead: string
  editionTime: string
  saved: string[]
  following: string[]
  position: QuickPosition
  onPosition: (next: QuickPosition) => void
  onSave: (id: string) => void
  onFollow: (id: string) => void
  onRead: (id: string) => void
  onExit: () => void
  /** The story on screen changed. */
  onStory?: (id: string) => void
  onShowSaved: () => void
}

const SWIPE_DISTANCE = 56

/** Reading time for the whole Story tab: the brief plus the article or thread shown under it. */
function fullReadingTime(story: Story): string {
  const extra = [...(story.thread?.parts ?? []), ...(story.article?.text ?? [])].join(' ').trim()
  if (!extra) return readingTime(story)
  return `${Math.max(1, Math.round(extra.split(/\s+/).length / 200))} min read`
}

/** An article as paragraphs, subheadings, lists and quotations. Blocks are marked the way the server stores them. */
function ArticleText({ blocks }: { blocks: string[] }) {
  const out: ReactNode[] = []
  let items: string[] = []
  const flushList = () => {
    if (items.length === 0) return
    out.push(
      <ul className="full__list" key={`list-${out.length}`}>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>,
    )
    items = []
  }
  blocks.forEach((block, i) => {
    if (block.startsWith('- ')) {
      items.push(block.slice(2))
      return
    }
    flushList()
    if (block.startsWith('## ')) {
      out.push(
        <h4 className="full__sub" key={i}>
          {block.slice(3)}
        </h4>,
      )
    } else if (block.startsWith('> ')) {
      out.push(
        <blockquote className="full__quote" key={i}>
          {block.slice(2)}
        </blockquote>,
      )
    } else {
      out.push(
        <p className="full__text" key={i}>
          {block}
        </p>,
      )
    }
  })
  flushList()
  return <>{out}</>
}

/** One story per screen: Next, Back and Save under the thumb, with a visible end. */
export function QuickRead({
  stories,
  editionTotal,
  numberOf,
  lastRead,
  editionTime,
  saved,
  following,
  position,
  onPosition,
  onSave,
  onFollow,
  onRead,
  onExit,
  onStory,
  onShowSaved,
}: Props) {
  const [direction, setDirection] = useState<'next' | 'back'>('next')
  // The chosen tab belongs to one story; the next story opens on the story itself again.
  const [tabChoice, setTabChoice] = useState<{ id: string; tab: 'story' | 'posts' } | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  const fresh = stories.filter((s) => s.updatedAt > lastRead)
  const filter = position.filter === 'new' && fresh.length > 0 ? 'new' : 'all'
  const list = filter === 'new' ? fresh : stories
  const index = Math.min(position.index, list.length)
  const atEnd = index >= list.length
  const story = atEnd ? null : list[index]
  const storyId = story?.id
  useEffect(() => {
    if (storyId) onStory?.(storyId)
  }, [storyId, onStory])
  const isSaved = story ? saved.includes(story.id) : false

  const go = useCallback(
    (delta: 1 | -1) => {
      const next = Math.max(0, Math.min(list.length, index + delta))
      if (next === index) return
      // Moving on from a story counts as having read it.
      if (delta === 1 && story) onRead(story.id)
      setDirection(delta === 1 ? 'next' : 'back')
      onPosition({ filter, index: next })
    },
    [filter, index, list.length, onPosition, onRead, story],
  )

  const setFilter = (next: 'all' | 'new') => {
    setDirection('next')
    onPosition({ filter: next, index: 0 })
  }

  // Each story starts at its top, with focus on the headline for keyboard and screen-reader users.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'instant' })
    headingRef.current?.focus({ preventScroll: true })
  }, [index, filter])

  // A modal dialog: the page behind is inert, focus stays inside, and Esc closes it.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  // While the reader is open, what an action did is said inside it. Outside, the line would be covered and inert.
  useEffect(() => {
    setNoticeHost(dialogRef.current)
    return () => setNoticeHost(null)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'ArrowRight') go(1)
      else if (event.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }

  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    // Only clear sideways swipes count, so reading scrolls are never hijacked.
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return
    go(dx < 0 ? 1 : -1)
  }

  const shown = atEnd ? list.length : index + 1
  const remaining = story ? story.postCount - story.posts.length : 0
  const articleText = story?.article?.text ?? []
  const hasFull = Boolean(story?.thread) || articleText.length > 0
  const shownTab = story && tabChoice?.id === story.id ? tabChoice.tab : 'story'
  const tabs = [
    // The tab says what it holds: a summary written from the posts, beside the posts themselves.
    { id: 'story' as const, label: 'Summary' },
    // A desk's story is built from items on several platforms, not from posts by people you follow.
    { id: 'posts' as const, label: `${story?.places ? 'Sources' : 'Posts'} ${story?.postCount ?? 0}` },
  ]

  return (
    <dialog
      className="quick"
      ref={dialogRef}
      aria-label="Story reader"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onCancel={(event) => {
        event.preventDefault()
        onExit()
      }}
      onClick={(event) => {
        // A click on the dimmed page around the panel closes it.
        if (event.target === event.currentTarget) onExit()
      }}
    >
      <header className="quick__bar">
        <button type="button" className="icon-button" aria-label="Close" title="Close" onClick={onExit}>
          <X size={22} strokeWidth={2} aria-hidden="true" />
        </button>

        <p className="quick__count" aria-live="polite">
          <span className="visually-hidden">Story </span>
          {shown}
          <span aria-hidden="true"> / </span>
          <span className="visually-hidden"> of </span>
          {list.length}
        </p>

        {fresh.length > 0 ? (
          <div className="quick__filter" role="group" aria-label="Stories to read">
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              All {stories.length}
            </button>
            <button type="button" aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>
              New {fresh.length}
            </button>
          </div>
        ) : (
          <span />
        )}

        <div className="quick__progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${shown / list.length})` }} />
        </div>
      </header>

      <div className="quick__scroll" ref={scrollRef}>
        {story ? (
          <article className="quick__story" key={story.id} data-dir={direction}>
            <p className="story__kicker quick__kicker">
              <span className="story__no">{String(numberOf.get(story.id) ?? 0).padStart(2, '0')}</span>
              <span>{sectionName(story.section)}</span>
              {story.updatedAt > lastRead && <mark className="new">New</mark>}
              <time className="quick__time" dateTime={story.updatedAt}>
                {relativeTime(story.updatedAt, editionTime)} · {fullReadingTime(story)}
              </time>
            </p>

            <h2 className="quick__headline" ref={headingRef} tabIndex={-1}>
              {story.headline}
            </h2>

            {(() => {
              const tabSet = (
                <div
                  className="reader-tabs__set"
                  role="group"
                  aria-label={story?.places ? 'Show the story or its sources' : 'Show the story or its posts'}
                >
                  {tabs.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={shownTab === item.id}
                      onClick={() => {
                        setTabChoice({ id: story.id, tab: item.id })
                        scrollRef.current?.scrollTo({ top: 0 })
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )
              // The demo edition has no server, so nothing could write the plain version.
              return source === 'demo' ? (
                <div className="reader-tabs">{tabSet}</div>
              ) : (
                <ExplainSimply story={story} tabs={tabSet} key={`${story.id}@${story.writtenAt ?? story.updatedAt}`} />
              )
            })()}

            {shownTab === 'story' && (
              <>
                <p className="quick__summary">{story.summary}</p>

                {story.image?.src && <Plate credit={story.image.credit} src={story.image.src} />}

                {story.why && (
                  <p className="story__why">
                    <span className="label">Why it matters</span>
                    {story.why}
                  </p>
                )}

                {story.points && story.points.length > 0 && (
                  <div className="story__points">
                    <span className="label">Key points</span>
                    <ul>
                      {story.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {story.detail &&
                  story.detail
                    .split(/\n{2,}/)
                    .filter((part) => part.trim())
                    .map((part) => (
                      <p className="story__detail" key={part}>
                        {part}
                      </p>
                    ))}

                {hasFull && (
                  <div className="full">
                    {story.thread && (
                      <section className="full__part">
                        <p className="label">
                          Thread by {story.thread.name} · {story.thread.parts.length} posts
                        </p>
                        {story.thread.parts.map((part, i) => (
                          <p className="full__text" key={i}>
                            {part}
                          </p>
                        ))}
                      </section>
                    )}
                    {story.article && articleText.length > 0 && (
                      <section className="full__part">
                        <p className="label">
                          {story.article.publisher} · {story.article.minutes} min read
                        </p>
                        <h3 className="full__title">{story.article.title}</h3>
                        <ArticleText blocks={articleText} />
                        <p className="full__source">
                          <a href={story.article.url} target="_blank" rel="noopener noreferrer">
                            Read on {story.article.publisher}
                            <span className="out" aria-hidden="true">
                              {'\u00A0'}↗
                            </span>
                            <span className="visually-hidden"> (opens in a new tab)</span>
                          </a>
                        </p>
                      </section>
                    )}
                  </div>
                )}

                <Timeline story={story} />

                {story.debate && (
                  <div className="debate">
                    <p className="label">{story.places ? 'Two views' : 'Where your timeline splits'}</p>
                    <div className="debate__sides">
                      {story.debate.map((side) => (
                        <div className="debate__side" key={side.label}>
                          <p className="debate__label">{side.label}</p>
                          <p className="debate__text">{side.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {story.article && articleText.length === 0 && (
                  <p className="original">
                    <span className="label">Original article</span>
                    <a href={story.article.url} target="_blank" rel="noopener noreferrer">
                      {story.article.title}
                      <span className="out" aria-hidden="true">
                        {' '}↗
                      </span>
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                    {story.article.minutes > 0 && (
                      <span className="original__meta">
                        {story.article.publisher} · {story.article.minutes} min read
                      </span>
                    )}
                  </p>
                )}

                {story.places && story.places.length > 0 && (
                  <p className="places">
                    <span className="label">Being discussed on</span>
                    {story.places.map((place) => `${place.name} ${place.count}`).join(' · ')}
                  </p>
                )}

                <FollowRow isFollowed={following.includes(story.id)} onFollow={() => onFollow(story.id)} />
              </>
            )}

            {shownTab === 'posts' && (
              <>
              <ul className="posts">
                {story.posts.map((post, index) => (
                  <li className="post" key={`${post.handle}-${index}`}>
                    <p className="post__by">
                      <span className="post__name">{post.name}</span>
                      <span>{post.handle}</span>
                      <span>{post.time}</span>
                      <a className="post__link" href={postUrl(post)} target="_blank" rel="noopener noreferrer">
                        {story.places ? (post.handle === 'Web' ? 'Open the page' : `Open on ${post.handle}`) : 'Open on X'}
                        <span className="out" aria-hidden="true">
                          {' '}↗
                        </span>
                        <span className="visually-hidden"> (opens in a new tab)</span>
                      </a>
                    </p>
                    <p className="post__text">{post.text}</p>
                    {post.images?.map((src) => (
                      <img className="post__image" key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    ))}
                  </li>
                ))}
              </ul>
                {remaining > 0 && (
                  <p className="quick__posts-more">
                    {remaining} more {story.places ? (remaining === 1 ? 'source' : 'sources') : remaining === 1 ? 'post' : 'posts'} in this story
                  </p>
                )}
              </>
            )}
          </article>
        ) : (
          <div className="quick__story quick__end" data-dir={direction}>
            <p className="end__count" aria-hidden="true">
              {list.length}/{list.length}
            </p>
            <h2 className="end__title" ref={headingRef} tabIndex={-1}>
              You’re caught up.
            </h2>
            <p className="end__text">
              {filter === 'new'
                ? `That was everything new since ${clock(lastRead)}.`
                : list.length === editionTotal
                  ? `That was all ${list.length} stories in this edition.`
                  : `That was the ${list.length} ${list.length === 1 ? 'story' : 'stories'} you had left.`}
              {saved.length > 0 && ` You have ${saved.length} saved for later.`}
            </p>
            <p className="end__actions">
              {filter === 'new' && (
                <button type="button" className="text-button" onClick={() => setFilter('all')}>
                  Read all {stories.length}
                </button>
              )}
              {saved.length > 0 && (
                <button type="button" className="text-button" onClick={onShowSaved}>
                  Open Saved
                </button>
              )}
            </p>
          </div>
        )}
      </div>

      <footer className="quick__foot">
        <div className="quick__controls">
          <button type="button" className="quick__btn" disabled={index === 0} onClick={() => go(-1)}>
            <ChevronLeft size={18} strokeWidth={2.25} aria-hidden="true" />
            Back
          </button>
          {story ? (
            <>
              <button type="button" className="quick__btn" aria-pressed={isSaved} onClick={() => onSave(story.id)}>
                <Bookmark size={16} strokeWidth={2} aria-hidden="true" />
                {isSaved ? 'Saved' : 'Save'}
              </button>
              <button type="button" className="quick__btn quick__btn--next" onClick={() => go(1)}>
                {index === list.length - 1 ? 'Finish' : 'Next'}
                <ChevronRight size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </>
          ) : (
            <button type="button" className="quick__btn quick__btn--next quick__btn--wide" onClick={onExit}>
              Close the reader
            </button>
          )}
        </div>
        <p className="quick__hint">← → to move · Esc to close</p>
      </footer>
    </dialog>
  )
}
