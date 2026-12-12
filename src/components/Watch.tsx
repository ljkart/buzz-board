import { Bookmark, CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Story, Video } from '../data/edition'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 })

function facts(video: Video): string {
  return video.views ? `${video.channel} · ${compact.format(video.views)} views` : video.channel
}

/** A long transcript extract is cut at a word, so the summary stays a paragraph. */
function excerpt(text: string): string {
  return text.length <= 420 ? text : `${text.slice(0, 420).replace(/\s+\S*$/, '')}…`
}

interface Props {
  videos: Video[]
  stories: Story[]
  onOpen: (id: string) => void
  /** Ids of the videos already watched, or marked so. */
  watched: string[]
  /** Whether watched videos stay on the shelf, as read stories do when they are shown. */
  showWatched: boolean
  onWatched: (id: string) => void
  /** Ids of the videos kept for later. */
  saved: string[]
  onSave: (video: Video) => void
  /** The shelf's heading. The Saved view uses its own. */
  title?: string
}

/**
 * The edition's videos. Each shows its thumbnail; pressing one plays it in place, with a summary beside it.
 * Nothing is loaded from YouTube's player until a video is pressed.
 */
export function Watch({ videos: all, stories, onOpen, watched, showWatched, onWatched, saved, onSave, title = 'Watch' }: Props) {
  const videos = all.filter((video) => showWatched || !watched.includes(video.id))
  const [playing, setPlaying] = useState<string | null>(null)
  // The player opens wider than its thumbnail, so the page is moved to keep it in view, and the keyboard goes with it.
  const open = useRef<HTMLLIElement | null>(null)
  useEffect(() => {
    if (!playing || !open.current) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    open.current.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
    open.current.focus({ preventScroll: true })
  }, [playing])
  if (videos.length === 0) return null
  const mark = (video: Video) => {
    const done = watched.includes(video.id)
    return (
      <button
        type="button"
        className="save save--read watch__mark"
        aria-pressed={done}
        aria-label={done ? `Mark as not watched: ${video.title}` : `Mark as watched: ${video.title}`}
        title={done ? 'Mark as not watched' : 'Mark as watched'}
        onClick={() => {
          if (playing === video.id) setPlaying(null)
          onWatched(video.id)
        }}
      >
        <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    )
  }
  const keep = (video: Video) => {
    const kept = saved.includes(video.id)
    return (
      <button
        type="button"
        className="save watch__save"
        aria-pressed={kept}
        aria-label={kept ? `Remove from saved: ${video.title}` : `Save for later: ${video.title}`}
        title={kept ? 'Remove from saved' : 'Save for later'}
        onClick={() => onSave(video)}
      >
        <Bookmark size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    )
  }
  return (
    <section className="section watch" id="section-watch" aria-labelledby="heading-watch">
      <header className="section__head">
        <h2 id="heading-watch">{title}</h2>
        <p>
          {videos.length} {videos.length === 1 ? 'video' : 'videos'}
        </p>
      </header>
      <ul className="watch__list">
        {videos.map((video) => {
          const story = stories.find((s) => s.id === video.storyId)
          if (playing !== video.id) {
            return (
              <li className="watch__item" key={video.id} data-watched={watched.includes(video.id) || undefined}>
                <button type="button" className="watch__thumb" onClick={() => setPlaying(video.id)}>
                  <img
                    src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                  <span className="watch__play" aria-hidden="true" />
                  <span className="visually-hidden">Play: {video.title}</span>
                </button>
                <h3 className="watch__title">{video.title}</h3>
                <p className="watch__facts">{facts(video)}</p>
                {mark(video)}
                {keep(video)}
              </li>
            )
          }
          return (
            <li className="watch__item" data-open key={video.id} ref={open} tabIndex={-1}>
              <div className="watch__frame">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
                  title={video.title}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
              <div className="watch__about">
                <h3 className="watch__title">{video.title}</h3>
                <p className="watch__facts">{facts(video)}</p>
                {(video.excerpt || story) && (
                  <>
                    <p className="label">{video.excerpt ? 'From the transcript' : 'What it is about'}</p>
                    <p className="watch__summary">{video.excerpt ? excerpt(video.excerpt) : story?.summary}</p>
                  </>
                )}
                <p className="watch__actions">
                  {story && (
                    <button type="button" className="button" onClick={() => onOpen(story.id)}>
                      Read the story
                    </button>
                  )}
                  <a className="text-button" href={video.url} target="_blank" rel="noopener noreferrer">
                    Open on YouTube
                    <span className="out" aria-hidden="true">
                      {' '}↗
                    </span>
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                  <button type="button" className="text-button" aria-pressed={saved.includes(video.id)} onClick={() => onSave(video)}>
                    {saved.includes(video.id) ? 'Saved' : 'Save for later'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setPlaying(null)
                      if (!watched.includes(video.id)) onWatched(video.id)
                    }}
                  >
                    Done watching
                  </button>
                  <button type="button" className="text-button" onClick={() => setPlaying(null)}>
                    Close
                  </button>
                </p>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
