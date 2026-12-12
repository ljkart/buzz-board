import { Bell, Bookmark, Check, CircleCheck } from 'lucide-react'
import type { Story as StoryData } from '../data/edition'
import { sectionName } from '../data/edition'
import { readingTime } from '../lib/budget'
import { relativeTime } from '../lib/time'
import { Plate } from './Plate'
import { Pulse } from './Pulse'

interface Props {
  story: StoryData
  number: number
  total: number
  variant: 'lead' | 'secondary' | 'brief'
  isNew: boolean
  isRead: boolean
  isSaved: boolean
  isFollowed: boolean
  /** A followed story that changed since the reader last saw it. */
  hasUpdate: boolean
  editionTime: string
  showSection?: boolean
  onOpen: (id: string) => void
  onSave: (id: string) => void
  /** Marks the story read, or unread again, without opening it. */
  onRead: (id: string) => void
}

function voicesLine(story: StoryData) {
  const extra = story.voiceCount - story.voices.length
  return story.voices.join(', ') + (extra > 0 ? ` +${extra}` : '')
}

export function Story({
  story,
  number,
  total,
  variant,
  isNew,
  isRead,
  isSaved,
  isFollowed,
  hasUpdate,
  editionTime,
  showSection = false,
  onOpen,
  onSave,
  onRead,
}: Props) {
  const Heading = variant === 'lead' ? 'h2' : 'h3'

  return (
    <article
      className={`story story--${variant}`}
      id={`story-${story.id}`}
      data-read={isRead || undefined}
      data-saved={isSaved || undefined}
      data-weight={story.postCount >= 4 ? 'heavy' : story.postCount === 1 && !story.image?.src ? 'light' : undefined}
    >
      <div className="story__head">
        <p className="story__kicker">
          <span className="story__no" aria-label={`Story ${number} of ${total}`}>
            {String(number).padStart(2, '0')}
          </span>
          {showSection && <span className="story__section">{sectionName(story.section)}</span>}
          {isNew && <mark className="new">New</mark>}
          {isRead && (
            <span className="story__flag" title="Read">
              <Check size={14} strokeWidth={2.5} aria-hidden="true" />
              <span className="visually-hidden">Read</span>
            </span>
          )}
          {isFollowed && (
            <span className="story__flag" title="Following">
              <Bell size={13} strokeWidth={2.25} aria-hidden="true" />
              <span className="visually-hidden">Following</span>
            </span>
          )}
        </p>

        <Heading className="story__headline">
          <button
            type="button"
            className="story__toggle"
            onClick={() => onOpen(story.id)}
          >
            {story.headline}
          </button>
        </Heading>

        <div className="story__body">
          {story.image?.src && <Plate credit={story.image.credit} src={story.image.src} />}
          <div className="story__text">
            {hasUpdate && story.update && (
              <p className="story__update">
                <mark className="new">Update</mark> {story.update}
              </p>
            )}
            <p className="story__summary">{story.summary}</p>
            <p className="story__meta">
              {story.pulse ? (
                <Pulse level={story.pulse} />
              ) : (
                <>
                  <span className="story__voices">{voicesLine(story)}</span>
                  <span>
                    {story.postCount} {story.postCount === 1 ? 'post' : 'posts'}
                  </span>
                </>
              )}
              <time dateTime={story.updatedAt}>{relativeTime(story.updatedAt, editionTime)}</time>
              <span>{readingTime(story)}</span>
            </p>
          </div>
          {variant === 'lead' && !story.image?.src && ((story.points?.length ?? 0) > 0 || story.why) && (
            // With no picture, the lead's second column carries what is worth knowing.
            <div className="story__know">
              <p className="label">{story.points?.length ? 'What to know' : 'Why it matters'}</p>
              {story.points?.length ? (
                <ul>
                  {story.points.slice(0, 3).map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              ) : (
                <p>{story.why}</p>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="save save--read"
          aria-pressed={isRead}
          aria-label={isRead ? `Mark as unread: ${story.headline}` : `Mark as read: ${story.headline}`}
          title={isRead ? 'Mark as unread' : 'Mark as read'}
          onClick={() => onRead(story.id)}
        >
          <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="save"
          aria-pressed={isSaved}
          aria-label={isSaved ? `Remove from saved: ${story.headline}` : `Save for later: ${story.headline}`}
          title={isSaved ? 'Remove from saved' : 'Save for later'}
          onClick={() => onSave(story.id)}
        >
          <Bookmark size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

    </article>
  )
}
