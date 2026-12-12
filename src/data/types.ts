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
  /** The things worth knowing, one short sentence each. Written by a model; absent with basic grouping. */
  points?: string[]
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
  /** When the story was last written or added to. Decides what is new since the last read. */
  writtenAt?: string
  posts: SourcePost[]
  /** Desk editions only: how much the story is being discussed, 1 (quiet) to 5 (everywhere). */
  pulse?: number
  /** Desk editions only: where it is being discussed, and how many items each place gave. */
  places?: { name: string; count: number }[]
  /** An image from the posts. Shown only when `src` is set; the mock uses demo photos from Wikimedia Commons. */
  image?: { credit: string; src?: string }
}

/** A video that belongs to a story in a desk edition. */
export interface Video {
  /** The YouTube video id. */
  id: string
  title: string
  channel: string
  url: string
  views?: number
  /** The story this video was filed under, when the writer filed it under one. */
  storyId?: string
  /** The start of the transcript, when it could be fetched. */
  excerpt?: string
}

/** The most stories a timeline edition holds: the new ones, then the newest of the earlier ones. */
export const TIMELINE_STORIES = 60

export interface Edition {
  /** Set when this edition belongs to a desk (a topic followed across platforms) and not to the X timeline. */
  desk?: { id: string; name: string; days: number }
  /** Desk editions only: the videos found, most watched first. */
  videos?: Video[]
  /** Desk editions only: the day's stories beyond the desk's limit, by headline. */
  more?: { headline: string; summary: string; url?: string }[]
  /** Desk editions only: the biggest stories of the previous edition that did not continue, kept one more day. */
  earlier?: Story[]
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
  /** Set when a model was chosen but failed, so the stories are the posts' own words: the reason. */
  unwritten?: string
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
