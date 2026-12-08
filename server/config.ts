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
    ollamaUrl: saved.ollamaUrl ?? 'http://127.0.0.1:11434',
    openrouterKey: saved.openrouterKey ?? process.env.OPENROUTER_API_KEY ?? '',
    anthropicKey: saved.anthropicKey ?? '',
  }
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
