import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

/**
 * Everything private lives outside the project folder, so it can never be committed or synced by accident.
 * The browser profile holds your X session: treat that folder like a password.
 */
export const DATA_DIR = process.env.BUZZ_BOARD_HOME ?? path.join(homedir(), '.buzz-board')
export const PROFILE_DIR = path.join(DATA_DIR, 'chrome-profile')
export const DB_PATH = path.join(DATA_DIR, 'buzz-board.sqlite')

mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })
try {
  // A folder made by an older version, or by hand, is closed to other users too.
  chmodSync(DATA_DIR, 0o700)
} catch {
  // Windows has no such permission bits.
}

export const PORT = Number(process.env.BUZZ_BOARD_PORT ?? 8791)
/** Minutes between editions. Never under 15: anything faster is not gentle on X. */
const askedInterval = Number(process.env.BUZZ_BOARD_INTERVAL ?? 60)
export const INTERVAL_MINUTES = Number.isFinite(askedInterval) && askedInterval >= 15 ? askedInterval : 60
/** How far back an edition looks. */
export const WINDOW_HOURS = 24
/** At most this many scrolls of the home timeline per run. */
export const MAX_SCROLLS = 25
/** At most this many threads and articles are opened per run, to stay gentle. */
export const MAX_THREADS = 5
export const MAX_ARTICLES = 8

export type Writer = 'basic' | 'local' | 'openrouter' | 'claude'
export const WRITERS: Writer[] = ['basic', 'local', 'openrouter', 'claude']

export interface WriterSettings {
  writer: Writer
  /** A model id for the chosen writer: an Ollama model name, an OpenRouter id, or a Claude id. */
  model: string
  /** OpenRouter only: a second model, asked when the first fails or is busy. Empty for none. */
  backupModel: string
  ollamaUrl: string
  /** Your own keys. They stay in the settings file on this computer and are sent only to their own provider. */
  openrouterKey: string
  anthropicKey: string
}

export const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json')
export const DEFAULT_MODEL: Record<Writer, string> = {
  basic: '',
  local: 'qwen3.6:27b',
  // Chosen on the Settings page from OpenRouter's own list.
  openrouter: '',
  // The cheapest current Claude model; grouping and summarising posts is well within its reach.
  claude: 'claude-haiku-5-5',
}

function readSaved(): Partial<WriterSettings> {
  if (!existsSync(SETTINGS_PATH)) return {}
  try {
    const parsed: unknown = JSON.parse(readFileSync(SETTINGS_PATH, 'utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Partial<WriterSettings>
    throw new Error('not an object')
  } catch {
    // A damaged file is set aside, not overwritten, so keys in it can still be recovered by hand.
    const aside = `${SETTINGS_PATH}.damaged-${Date.now()}`
    try {
      renameSync(SETTINGS_PATH, aside)
      console.error(`The settings file could not be read. It was moved to ${aside} and defaults are in use.`)
    } catch {
      // Nothing more to do: carry on with defaults.
    }
    return {}
  }
}

/**
 * Who writes the stories. Read before every edition, so a change takes effect on the next one.
 * - basic: posts are grouped on this computer with no model. Nothing is sent anywhere. The default.
 * - local: a model running in Ollama on this computer. Free, and nothing leaves the machine.
 * - openrouter: any model on OpenRouter, with your own key. Post text is sent to OpenRouter.
 * - claude: post text is sent to the Anthropic API.
 * Change it on the app's Settings page, or with `npm run writer -- <writer> [model]`.
 */
export function writerSettings(): WriterSettings {
  const saved = readSaved()
  const asked = process.env.BUZZ_BOARD_WRITER ?? saved.writer
  const writer = WRITERS.find((w) => w === asked) ?? 'basic'
  return {
    writer,
    model: process.env.BUZZ_BOARD_MODEL ?? (saved.writer === writer && saved.model ? saved.model : DEFAULT_MODEL[writer]),
    backupModel: typeof saved.backupModel === 'string' ? saved.backupModel : '',
    ollamaUrl: saved.ollamaUrl ?? 'http://127.0.0.1:11434',
    openrouterKey: saved.openrouterKey ?? process.env.OPENROUTER_API_KEY ?? '',
    anthropicKey: saved.anthropicKey ?? '',
  }
}

/** Which of X's two home tabs is read: the algorithm's pick, or only the people followed, newest first. */
export type TimelineTab = 'for-you' | 'following'

export function timelineTab(): TimelineTab {
  return (readSaved() as { timelineTab?: unknown }).timelineTab === 'following' ? 'following' : 'for-you'
}

export function saveTimelineTab(tab: TimelineTab) {
  saveSettings({ timelineTab: tab } as unknown as Partial<WriterSettings>)
}

/** The desk sources the reader has turned off, by id. Desk searches leave them out. */
export function sourcesOff(): string[] {
  const saved = (readSaved() as { sourcesOff?: unknown }).sourcesOff
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
}

export function saveSourcesOff(ids: string[]) {
  saveSettings({ sourcesOff: [...new Set(ids)] } as unknown as Partial<WriterSettings>)
}

/** A section of the magazine, described in the reader's own words. */
export interface SectionSetting {
  id: string
  name: string
  /** One line saying what belongs here. The writer sorts stories by it. */
  about: string
  on: boolean
}

export interface ReaderSettings {
  /** In front-page order. "other" is always last and catches what fits nowhere else. */
  sections: SectionSetting[]
  /** Subjects never to show, in plain words. */
  mute: string[]
}

export const OTHER_SECTION = 'other'
export const DEFAULT_SECTIONS: SectionSetting[] = [
  { id: 'ai', name: 'AI & Tech', about: 'Artificial intelligence, software, gadgets and the companies that make them', on: true },
  { id: 'business', name: 'Business & Markets', about: 'Companies, deals, stocks, crypto and the economy', on: true },
  { id: 'world', name: 'World & Politics', about: 'World news, governments, elections and policy', on: true },
  { id: OTHER_SECTION, name: 'Everything else', about: 'Stories that fit no other section', on: true },
]

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** Tidies sections from the Settings page or the file: sane lengths, unique ids, and the catch-all kept last. */
export function cleanReaderSettings(input: { sections?: unknown; mute?: unknown }): ReaderSettings {
  const used = new Set<string>([OTHER_SECTION])
  const sections: SectionSetting[] = []
  let other: SectionSetting = { ...DEFAULT_SECTIONS[DEFAULT_SECTIONS.length - 1] }
  for (const raw of Array.isArray(input.sections) ? input.sections.slice(0, 13) : DEFAULT_SECTIONS) {
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    const name = text(item.name, 40)
    const on = item.on !== false
    if (item.id === OTHER_SECTION) {
      other = { ...other, name: name || other.name, on }
      continue
    }
    if (!name) continue
    const base = (text(item.id, 40) || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    sections.push({ id, name, about: text(item.about, 200), on })
  }
  const mute = (Array.isArray(input.mute) ? input.mute : [])
    .map((line) => text(line, 80))
    .filter(Boolean)
    .slice(0, 20)
  return { sections: [...sections, other], mute }
}

/** The reader's sections and mute list. Read before every edition. */
export function readerSettings(): ReaderSettings {
  const saved = readSaved() as { sections?: unknown; mute?: unknown }
  return cleanReaderSettings(saved)
}

/**
 * A desk is one topic followed across platforms, with its own edition.
 * The timeline is not a desk: it is the people you follow on X.
 */
export interface Desk {
  id: string
  name: string
  /** One line, in the reader's words, saying what the desk covers. */
  about: string
  /** What to search each platform for. */
  topics: string[]
  /** The most stories one edition shows. The rest of the day's stories are listed by headline only. */
  limit: number
  /** The hour of the day, 0 to 23, by which the day's edition is made. */
  hour: number
  sections: SectionSetting[]
}

export const DESK_LIMITS = [5, 10, 15, 20]

/** A desk searches two days back, so nothing falls between two daily runs. Only what was not shown before is kept. */
export const DESK_SEARCH_DAYS = 2

/** The latest moment a desk's edition was due: today at its hour, or yesterday's if that hour is still ahead. */
export function lastSlot(hour: number, now = new Date()): Date {
  const slot = new Date(now)
  slot.setHours(hour, 0, 0, 0)
  if (slot.getTime() > now.getTime()) slot.setDate(slot.getDate() - 1)
  return slot
}

export const DEFAULT_DESKS: Desk[] = [
  {
    id: 'ai',
    name: 'AI',
    about: 'What is happening in artificial intelligence: models, tools, research, policy and the companies involved',
    topics: ['AI model releases', 'AI coding agents', 'AI regulation and policy', 'AI research papers'],
    limit: 10,
    hour: 6,
    sections: [
      { id: 'releases', name: 'Releases & tools', about: 'New models, products, tools and updates', on: true },
      { id: 'research', name: 'Research', about: 'Papers, benchmarks and technical findings', on: true },
      { id: 'policy', name: 'Policy', about: 'Laws, regulation, safety and governments', on: true },
      { id: 'business', name: 'Business', about: 'Companies, funding, deals and people', on: true },
      { id: OTHER_SECTION, name: 'Everything else', about: 'Stories that fit no other section', on: true },
    ],
  },
]

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

/** Tidies a desk from the Settings page or the file. Returns null when it has no name or nothing to search for. */
export function cleanDesk(input: unknown, taken: Set<string>): Desk | null {
  const item = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const name = text(item.name, 40)
  const topics = [...new Set((Array.isArray(item.topics) ? item.topics : [])
    // A search phrase is handed to a command, so it may not begin like one of its options.
    .map((topic) => text(topic, 80).replace(/^-+\s*/, '')).filter(Boolean))].slice(0, 6)
  if (!name || topics.length === 0) return null
  const base = slug(text(item.id, 40) || name) || 'desk'
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  return {
    id,
    name,
    about: text(item.about, 200),
    topics,
    limit: DESK_LIMITS.includes(Number(item.limit)) ? Number(item.limit) : 10,
    hour: Number.isInteger(item.hour) && Number(item.hour) >= 0 && Number(item.hour) <= 23 ? Number(item.hour) : 6,
    sections: cleanReaderSettings({ sections: Array.isArray(item.sections) ? item.sections : [] }).sections,
  }
}

/** The reader's desks. Until they change them, there is one: AI. */
export function desks(): Desk[] {
  const saved = (readSaved() as { desks?: unknown }).desks
  if (!Array.isArray(saved)) return DEFAULT_DESKS
  const taken = new Set<string>()
  return saved.flatMap((raw) => {
    const desk = cleanDesk(raw, taken)
    if (!desk) return []
    taken.add(desk.id)
    return [desk]
  })
}

export function saveDesks(next: Desk[]) {
  saveSettings({ desks: next } as unknown as Partial<WriterSettings>)
}

export function saveReaderSettings(next: ReaderSettings) {
  saveSettings(next as unknown as Partial<WriterSettings>)
}

/** Saves only the fields given. The file is readable by you alone, because it can hold keys. */
export function saveSettings(change: Partial<WriterSettings>) {
  const next = { ...readSaved(), ...change }
  // Written whole to a second file, then swapped in, so a crash never leaves half a file.
  const draft = `${SETTINGS_PATH}.tmp`
  writeFileSync(draft, JSON.stringify(next, null, 2), { mode: 0o600 })
  try {
    chmodSync(draft, 0o600)
  } catch {
    // Windows has no such permission bits.
  }
  renameSync(draft, SETTINGS_PATH)
}

export function localIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}
