// Shapes shared by the app and the local server.

/** A section's id. The reader chooses the sections in Settings; "other" is the catch-all. */
export type SectionId = string

export interface SourcePost {
  name: string
  handle: string
  time: string // "HH:MM" on the edition day
  text: string
  /** The post on X. Missing in the demo edition. */
  url?: string
  images?: string[]
}

export interface TimelineEntry {
  when: string
  text: string
}

export interface Side {
  label: string
  text: string
}

export interface Story {
  id: string
  section: SectionId
  headline: string
  summary: string
  detail: string
  why: string
  /** Short name for a story that runs over several editions. */
  topic?: string
  /** The story so far, oldest first. */
  timeline?: TimelineEntry[]
  /** What changed in this edition, for people following the story. */
  update?: string
  concluded?: boolean
  /** The article the posts link to, when there is one. */
  article?: { title: string; publisher: string; minutes: number; url: string; /** The article's readable text, when it could be fetched. */ text?: string[] }
  /** A long thread by one author, stitched together in order. */
  thread?: { name: string; handle: string; parts: string[] }
  debate?: [Side, Side]
  voices: string[]
  voiceCount: number
  postCount: number
  updatedAt: string // ISO
  posts: SourcePost[]
  /** An image from the posts. Shown only when `src` is set; the mock uses demo photos from Wikimedia Commons. */
  image?: { credit: string; src?: string }
}

export interface Edition {
  updatedAt: string
  nextRefreshAt: string
  defaultLastReadAt: string
  postCount: number
  peopleCount: number
  lead: Story
  secondaries: Story[]
  sections: { id: SectionId; name: string; shortName: string; stories: Story[] }[]
  /** X ended the collector's session, so nothing new is arriving. */
  signedOut?: boolean
  /** How stories were written: by Claude, by a model on this computer, or by the basic grouping that needs no model. */
  summariser?: 'claude' | 'openrouter' | 'local' | 'basic'
  /** The model that wrote them, when one did. */
  model?: string
}

export const SECTION_NAMES: Record<SectionId, string> = {
  ai: 'AI & Tech',
  business: 'Business & Markets',
  world: 'World & Politics',
  other: 'Everything else',
}

export const SECTION_SHORT: Record<SectionId, string> = {
  ai: 'AI & Tech',
  business: 'Business',
  world: 'World',
  other: 'More',
}
