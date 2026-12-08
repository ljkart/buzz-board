import { Bell } from 'lucide-react'
import type { Story } from '../data/edition'

/** The story so far, for stories that run over several editions. */
export function Timeline({ story }: { story: Story }) {
  if (!story.timeline || story.timeline.length < 2) return null
  return (
    <div className="timeline">
      <p className="label">The story so far</p>
      <ol className="timeline__list">
        {story.timeline.map((entry) => (
          <li className="timeline__entry" key={entry.when + entry.text}>
            <span className="timeline__when">{entry.when}</span>
            <span className="timeline__text">{entry.text}</span>
          </li>
        ))}
      </ol>
      {story.concluded && <p className="timeline__done">This story has concluded.</p>}
    </div>
  )
}

interface FollowRowProps {
  isFollowed: boolean
  onFollow: () => void
}

/** Follow control, with one line that says what following does. */
export function FollowRow({ isFollowed, onFollow }: FollowRowProps) {
  return (
    <p className="follow-row">
      <span className="follow-row__text">
        {isFollowed
          ? 'You follow this story. Later editions show you only what changed.'
          : 'Follow this story to see only what changes in later editions.'}
      </span>
      <button type="button" className="follow-row__button" aria-pressed={isFollowed} onClick={onFollow}>
        <Bell size={13} strokeWidth={2.25} aria-hidden="true" />
        {isFollowed ? 'Following' : 'Follow'}
      </button>
    </p>
  )
}
