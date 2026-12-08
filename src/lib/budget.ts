import type { Edition, Story } from '../data/edition'

const WORDS_PER_MINUTE = 200
// A few seconds to find your place on each new story.
const SETTLE_MINUTES = 5 / 60

/** Time to read a story in full: headline, summary, why it matters, detail and both sides. Posts are extra. */
export function storyMinutes(story: Story): number {
  const text = [
    story.headline,
    story.summary,
    story.why,
    story.detail,
    ...(story.debate?.flatMap((side) => [side.label, side.text]) ?? []),
  ].join(' ')
  return text.trim().split(/\s+/).length / WORDS_PER_MINUTE + SETTLE_MINUTES
}

export function totalMinutes(stories: Story[]): number {
  return stories.reduce((sum, story) => sum + storyMinutes(story), 0)
}

/**
 * The stories that fit in `minutes`, most important first.
 * Order: the lead and updates to followed stories (always in), then the other top stories, then each section's first story, then the rest.
 * Within a group, stories that arrived since the last visit come first, then the ones with more posts.
 * It stops at the first story that does not fit, so a low-priority short story never jumps the queue.
 */
export function pickForBudget(
  edition: Edition,
  minutes: number,
  isFresh: (story: Story) => boolean,
  mustInclude: Story[] = [],
): Set<string> {
  const candidates = [
    ...edition.secondaries.map((story) => ({ story, tier: 1 })),
    ...edition.sections.flatMap((section) => section.stories.map((story, i) => ({ story, tier: i === 0 ? 2 : 3 }))),
  ].sort(
    (a, b) =>
      a.tier - b.tier ||
      Number(isFresh(b.story)) - Number(isFresh(a.story)) ||
      b.story.postCount - a.story.postCount,
  )

  const picked = new Set([edition.lead.id])
  let used = storyMinutes(edition.lead)
  // Updates to stories you follow are always in, and they use up budget first.
  for (const story of mustInclude) {
    if (picked.has(story.id)) continue
    picked.add(story.id)
    used += storyMinutes(story)
  }
  for (const { story } of candidates) {
    if (picked.has(story.id)) continue
    const cost = storyMinutes(story)
    if (used + cost > minutes) break
    picked.add(story.id)
    used += cost
  }
  return picked
}

/** "40 sec read" or "2 min read", for the story line. */
export function readingTime(story: Story): string {
  const minutes = storyMinutes(story)
  if (minutes < 0.75) return `${Math.max(10, Math.round((minutes * 60) / 10) * 10)} sec read`
  return `${Math.round(minutes)} min read`
}
