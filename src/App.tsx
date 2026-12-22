import { Bell, Bookmark, CheckCheck, Eye, EyeOff, Moon, Newspaper, Settings2, Sun, Zap } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditionProgress } from './components/EditionProgress'
import { QuickRead } from './components/QuickRead'
import { Settings } from './components/Settings'
import type { QuickPosition } from './components/QuickRead'
import { Story } from './components/Story'
import { Watch } from './components/Watch'
import { allStories, deskId, desks, edition, isNextEdition, serverDown, signedOut, source } from './data/edition'
import type { Story as StoryData, Video } from './data/edition'
import { pickForBudget, totalMinutes } from './lib/budget'
import { notify } from './lib/notify'
import { store } from './lib/storage'
import { mayLeave } from './lib/unsaved'
import { clock, longDate, relativeTime, shortDate } from './lib/time'

const LAST_READ_KEY = 'buzzboard:lastRead'
const SAVED_KEY = 'buzzboard:saved'
const SAVED_COPIES_KEY = 'buzzboard:savedStories'
const READ_KEY = 'buzzboard:read'
// Videos stay on a desk's shelf across editions, so their marks are kept across editions too.
const WATCHED_KEY = 'buzzboard:watched'
const SAVED_VIDEOS_KEY = 'buzzboard:savedVideos'
const BUDGET_KEY = 'buzzboard:budget'
const FOLLOWING_KEY = 'buzzboard:following'
const THEME_KEY = 'buzzboard:theme'
const LOADED_AT = new Date().toISOString()
/** A desk's edition is on screen, not the X timeline's. */
const ON_DESK = deskId !== null
const DESK = desks.find((desk) => desk.id === deskId) ?? null
const DESK_NAME = DESK?.name ?? edition.desk?.name ?? 'This desk'
const STATUS_URL = deskId !== null ? `/api/status?desk=${encodeURIComponent(deskId)}` : '/api/status'

type Theme = 'light' | 'dark'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

// ---------- The address says which view and which story are open ----------

type View = 'edition' | 'following' | 'saved' | 'settings'

/** The page's address with some of its parameters changed. Null removes one. */
function addressWith(changes: Record<string, string | null>): string {
  const url = new URL(window.location.href)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(key)
    else url.searchParams.set(key, value)
  }
  return `${url.pathname}${url.search}${url.hash}`
}

function viewInAddress(): View {
  const named = new URLSearchParams(window.location.search).get('view')
  return named === 'following' || named === 'saved' || named === 'settings' ? named : 'edition'
}

const storyInAddress = () => new URLSearchParams(window.location.search).get('story')

// A reload with no story in the address but the reader's history marker left behind: the reader starts closed.
if ((window.history.state as { reader?: boolean } | null)?.reader && !storyInAddress()) {
  window.history.replaceState(null, '', addressWith({}))
}

const VIEW_TITLES: Record<View, string> = { edition: '', following: 'Following', saved: 'Saved', settings: 'Settings' }

function loadTheme(): Theme | null {
  const stored = store.get(THEME_KEY)
  return stored === 'light' || stored === 'dark' ? stored : null
}
const BUDGET_CHOICES = [2, 5, 15]

// Preview states for design review: ?demo=empty, ?demo=signed-out, ?demo=reset
const demo = new URLSearchParams(window.location.search).get('demo')

function loadLastRead(): string {
  if (demo === 'reset') store.remove(LAST_READ_KEY)
  return store.get(LAST_READ_KEY) ?? edition.defaultLastReadAt
}

// A saved story is kept whole, so it can still be read after its edition has gone.
/** Enough of a story to draw it. Anything else in storage (an old format, a hand edit) is ignored. */
function isStory(value: unknown): value is StoryData {
  if (!value || typeof value !== 'object') return false
  const story = value as Partial<StoryData>
  return (
    typeof story.id === 'string' &&
    typeof story.headline === 'string' &&
    typeof story.summary === 'string' &&
    typeof story.updatedAt === 'string' &&
    Array.isArray(story.voices) &&
    Array.isArray(story.posts)
  )
}

function savedIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(store.get(SAVED_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function loadSavedCopies(): Record<string, StoryData> {
  if (demo === 'reset') store.remove(SAVED_COPIES_KEY)
  try {
    const parsed: unknown = JSON.parse(store.get(SAVED_COPIES_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    // Only copies of stories that are still saved, and that are whole.
    const wanted = new Set(savedIds())
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, StoryData] => wanted.has(entry[0]) && isStory(entry[1]) && entry[1].id === entry[0],
      ),
    )
  } catch {
    return {}
  }
}

/** When storage is full the story stays saved for as long as its edition is current. */
function storeSavedCopies(copies: Record<string, StoryData>) {
  store.set(SAVED_COPIES_KEY, JSON.stringify(copies))
}

function loadSaved(): string[] {
  if (demo === 'reset') store.remove(SAVED_KEY)
  // Drop marks whose story can no longer be shown.
  const copies = loadSavedCopies()
  const current = new Set(allStories(edition).map((s) => s.id))
  return savedIds().filter((id) => current.has(id) || copies[id] !== undefined)
}

// Read marks belong to one edition; a new edition starts unread.
function loadRead(): string[] {
  if (demo === 'reset') store.remove(READ_KEY)
  try {
    const parsed = JSON.parse(store.get(READ_KEY) ?? 'null') as { edition?: unknown; ids?: unknown } | null
    if (!parsed || parsed.edition !== edition.updatedAt || !Array.isArray(parsed.ids)) return []
    return parsed.ids.filter((id): id is string => typeof id === 'string')
  } catch {
    return []
  }
}

function loadWatched(): string[] {
  try {
    const parsed = JSON.parse(store.get(WATCHED_KEY) ?? '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Saved videos are kept whole, so they can still be played after their edition has gone. */
function loadSavedVideos(): Video[] {
  try {
    const parsed = JSON.parse(store.get(SAVED_VIDEOS_KEY) ?? '[]') as unknown
    return Array.isArray(parsed) ? (parsed as Video[]).filter((video) => typeof video?.id === 'string' && typeof video.title === 'string') : []
  } catch {
    return []
  }
}

function storeRead(ids: string[]) {
  store.set(READ_KEY, JSON.stringify({ edition: edition.updatedAt, ids }))
}

/** Followed stories: the last version the reader saw, and a name to show when the story is not in the edition. */
type Following = Record<string, { seenAt: string; title?: string }>

function loadFollowing(): Following {
  if (demo === 'reset') store.remove(FOLLOWING_KEY)
  try {
    const parsed: unknown = JSON.parse(store.get(FOLLOWING_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const entries = Object.entries(parsed).filter(
      (entry): entry is [string, { seenAt: string; title?: unknown }] =>
        typeof (entry[1] as { seenAt?: unknown })?.seenAt === 'string',
    )
    return Object.fromEntries(
      entries.map(([id, value]) => [
        id,
        { seenAt: value.seenAt, title: typeof value.title === 'string' ? value.title : undefined },
      ]),
    )
  } catch {
    return {}
  }
}

function loadBudget(): number | null {
  if (demo === 'reset') store.remove(BUDGET_KEY)
  const stored = Number(store.get(BUDGET_KEY))
  return BUDGET_CHOICES.includes(stored) ? stored : null
}

/** The most stories a long section shows before the rest are folded away. */
const SECTION_CAP = 12

/**
 * How many of the page's three columns each section takes. A section with four or more stories takes all three.
 * Shorter ones sit side by side, and the last of a run widens to fill its row, so no row ends half empty.
 */
function spansOf(sizes: number[]): (1 | 2 | 3)[] {
  const spans: (1 | 2 | 3)[] = sizes.map((size) => (size >= 4 ? 3 : 1))
  let run: number[] = []
  const close = () => {
    const over = run.length % 3
    if (over === 1) spans[run[run.length - 1]] = 3
    if (over === 2) spans[run[run.length - 1]] = 2
    run = []
  }
  sizes.forEach((size, at) => (size >= 4 ? close() : run.push(at)))
  close()
  return spans
}

/** Roughly how tall a brief story is, in lines of text: enough to balance columns, not to measure them. */
function heightOf(story: StoryData): number {
  const beside = story.image?.src ? 30 : 40
  return 3 + Math.ceil(story.headline.length / 26) * 1.4 + Math.max(Math.ceil(story.summary.length / beside), story.image?.src ? 4 : 0)
}

/** Deals stories into columns, each to the shortest so far: the order still reads across, and columns end level. */
function pack(stories: StoryData[], count: number): StoryData[][] {
  const columns = Array.from({ length: count }, () => ({ height: 0, stories: [] as StoryData[] }))
  for (const story of stories) {
    const shortest = columns.reduce((best, column) => (column.height < best.height ? column : best))
    shortest.stories.push(story)
    shortest.height += heightOf(story)
  }
  return columns.map((column) => column.stories)
}

/** How many columns a full-width section has at this window size. */
function useColumns(): number {
  const read = () => (window.matchMedia('(min-width: 64rem)').matches ? 3 : window.matchMedia('(min-width: 44rem)').matches ? 2 : 1)
  const [columns, setColumns] = useState(read)
  useEffect(() => {
    const update = () => setColumns(read())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return columns
}

/** What a browser says when the local server is not there. Safari says “Load failed”. */
const OFFLINE = /fetch|load failed|network/i

/** The story the page was opened on, from its address. One that is no longer kept leaves the address. */
const OPENED_STORY = (() => {
  const id = storyInAddress()
  if (!id) return null
  if (allStories(edition).some((story) => story.id === id) || id in loadSavedCopies()) {
    // Opened from a link, it counts as read, like a story opened from the page.
    const read = loadRead()
    if (!read.includes(id)) storeRead([...read, id])
    return id
  }
  window.history.replaceState(null, '', addressWith({ story: null }))
  return null
})()

export default function App() {
  const [lastRead, setLastRead] = useState(loadLastRead)
  const [read, setRead] = useState(loadRead)
  const [watched, setWatched] = useState(loadWatched)
  const columns = useColumns()
  // The desks in the menu. Settings changes them, and the menu follows without a reload.
  const [deskList, setDeskList] = useState(desks)
  // Long sections show their first stories; the rest are one press away.
  const [opened, setOpened] = useState<string[]>([])
  const [savedVideos, setSavedVideos] = useState(loadSavedVideos)
  const [undoTo, setUndoTo] = useState<{ lastRead: string; read: string[]; watched: string[] } | null>(null)
  // Read stories leave the edition unless the reader asks to see them.
  const [showRead, setShowRead] = useState(false)
  // The stories the reader steps through, fixed when it opens so the list does not shrink while reading.
  const [readerIds, setReaderIds] = useState<string[] | null>(OPENED_STORY ? [OPENED_STORY] : null)
  const [saved, setSaved] = useState(loadSaved)
  const [savedCopies, setSavedCopies] = useState(loadSavedCopies)
  const [view, setView] = useState<View>(viewInAddress)
  // A new user has a running server but no X account yet.
  const [needsAccount, setNeedsAccount] = useState(false)
  // Whose timeline this is, for the masthead.
  const [accountSignedOut, setAccountSignedOut] = useState(signedOut)
  const loadAccount = useCallback(() => {
    if (source === 'demo') return
    fetch('/api/account')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('The server did not answer.'))))
      .then((body: { account?: unknown; signedOut?: boolean; connecting?: boolean }) => {
        setAccountSignedOut(body.signedOut === true)
        setNeedsAccount(source === 'empty' && !body.account && !body.connecting)
      })
      .catch(() => undefined)
  }, [])
  useEffect(loadAccount, [loadAccount])
  const [budget, setBudget] = useState(loadBudget)
  // null means: follow the system setting.
  const [theme, setTheme] = useState(loadTheme)
  const [systemIsDark, setSystemIsDark] = useState(systemDark.matches)
  const [following, setFollowing] = useState(loadFollowing)
  // What the reader had seen when this visit began. Updates are measured against it, so they stay put while reading.
  const [seenAtLoad] = useState(following)
  const [quick, setQuick] = useState<QuickPosition>({ filter: 'all', index: 0 })
  // A newer edition is waiting on the local server.
  const [newerEdition, setNewerEdition] = useState(false)

  const everyStory = useMemo(() => allStories(edition), [])
  const fullMinutes = Math.ceil(totalMinutes(everyStory))
  // Only offer budgets shorter than the whole edition.
  const budgetChoices = BUDGET_CHOICES.filter((minutes) => minutes < fullMinutes)
  const activeBudget = budget !== null && budgetChoices.includes(budget) ? budget : null
  // Followed stories that changed since the reader last saw them.
  const updates = everyStory.filter(
    (story) =>
      story.update !== undefined &&
      following[story.id] !== undefined &&
      seenAtLoad[story.id] !== undefined &&
      story.updatedAt > seenAtLoad[story.id].seenAt,
  )
  const followed = everyStory.filter((story) => following[story.id] !== undefined)
  const followCount = Object.keys(following).length
  const followedQuiet = followed.filter((story) => !updates.includes(story))
  // Followed stories that are not part of this edition.
  const followedAway = Object.entries(following).filter(([id]) => !everyStory.some((story) => story.id === id))
  // A desk edition holds only what it has not shown before, so its stories are as new as the edition itself.
  const freshAt = (story: StoryData) => (edition.desk ? edition.updatedAt : (story.writtenAt ?? story.updatedAt))
  const picked =
    activeBudget === null
      ? null
      : pickForBudget(edition, activeBudget, (story) => freshAt(story) > lastRead, updates)
  const inBudget = (story: StoryData) => picked === null || picked.has(story.id)

  // Everything below works on the stories that fit the time budget.
  const stories = everyStory.filter(inBudget)
  const numberOf = new Map(stories.map((s, i) => [s.id, i + 1]))
  const total = stories.length
  const secondaries = edition.secondaries.filter(inBudget)
  const sections = edition.sections
    .map((section) => ({ ...section, stories: section.stories.filter(inBudget) }))
    .filter((section) => section.stories.length > 0)
  // "New" means it arrived since your last visit and you have not opened it yet.
  const isNew = (story: StoryData) => freshAt(story) > lastRead && !read.includes(story.id)
  const newCount = stories.filter(isNew).length
  const videos = edition.videos ?? []
  const readCount =
    stories.filter((s) => read.includes(s.id)).length + videos.filter((video) => watched.includes(video.id)).length
  // Most recently saved first
  const findStory = (id: string) => everyStory.find((s) => s.id === id) ?? savedCopies[id]
  const savedStories = saved.flatMap((id) => findStory(id) ?? [])
  const isHidden = (story: StoryData) => !showRead && read.includes(story.id)
  const visible = stories.filter((s) => !isHidden(s))
  // The front page re-forms around what is left: the first unread top story leads.
  const topStories = [edition.lead, ...secondaries].filter((s) => !isHidden(s))
  const visibleSections = sections
    .map((section) => ({ ...section, stories: section.stories.filter((s) => !isHidden(s)) }))
    .filter((section) => section.stories.length > 0)
  const sectionSpans = spansOf(visibleSections.map((section) => section.stories.length))
  const readerStories = readerIds
    ? readerIds.flatMap((id) => findStory(id) ?? [])
    : stories

  const markStoryRead = useCallback(
    (id: string) => {
      setRead((current) => {
        if (current.includes(id)) return current
        const next = [...current, id]
        storeRead(next)
        return next
      })
      // Reading a followed story means its latest update has been seen.
      const story = everyStory.find((s) => s.id === id)
      setFollowing((current) => {
        if (!story || !current[id] || current[id].seenAt === story.updatedAt) return current
        const next = { ...current, [id]: { ...current[id], seenAt: story.updatedAt } }
        store.set(FOLLOWING_KEY, JSON.stringify(next))
        return next
      })
    },
    [everyStory],
  )

  // An Undo pressed later must act on the lists as they are then, not as they were when the notice appeared.
  const latest = useRef<{ toggleFollow: (id: string, quiet?: boolean) => void; toggleSaved: (id: string, quiet?: boolean) => void } | null>(
    null,
  )

  const toggleFollow = useCallback(
    (id: string, quiet = false) => {
      const story = everyStory.find((s) => s.id === id) ?? savedCopies[id]
      const was = following[id]
      if (!was && !story) return
      const next = { ...following }
      if (was) delete next[id]
      else if (story) next[id] = { seenAt: story.updatedAt, title: story.topic ?? story.headline }
      store.set(FOLLOWING_KEY, JSON.stringify(next))
      setFollowing(next)
      if (quiet) return
      const restore = () =>
        setFollowing((current) => {
          if (!was || current[id]) return current
          const back = { ...current, [id]: was }
          store.set(FOLLOWING_KEY, JSON.stringify(back))
          return back
        })
      // A followed story may no longer be in any edition, so stopping is undone from the record itself.
      const undo = { label: 'Undo', run: was ? restore : () => latest.current?.toggleFollow(id, true) }
      notify(was ? 'No longer following this story.' : 'Following. Its updates appear under Following.', { action: undo })
    },
    [everyStory, savedCopies, following],
  )

  const toggleSaved = useCallback(
    (id: string, quiet = false) => {
      const saving = !saved.includes(id)
      const next = saving ? [id, ...saved] : saved.filter((s) => s !== id)
      store.set(SAVED_KEY, JSON.stringify(next))
      setSaved(next)
      const copies = { ...savedCopies }
      const story = everyStory.find((s) => s.id === id) ?? edition.earlier?.find((s) => s.id === id) ?? savedCopies[id]
      if (saving && story) copies[id] = story
      // While a story is open in the reader its copy stays, so unsaving it there neither closes it
      // nor makes it impossible to save again. Unneeded copies are cleared on the next visit.
      const beingRead = readerIds?.includes(id) === true
      if (!saving && !beingRead) delete copies[id]
      storeSavedCopies(copies)
      setSavedCopies(copies)
      if (quiet) return
      const undo = { label: 'Undo', run: () => latest.current?.toggleSaved(id, true) }
      notify(saving ? 'Saved. It is kept under Saved.' : 'Removed from Saved.', { action: undo })
    },
    [saved, savedCopies, everyStory, readerIds],
  )
  useEffect(() => {
    latest.current = { toggleFollow, toggleSaved }
  }, [toggleFollow, toggleSaved])

  useEffect(() => {
    const onChange = () => setSystemIsDark(systemDark.matches)
    systemDark.addEventListener('change', onChange)
    return () => systemDark.removeEventListener('change', onChange)
  }, [])

  const shownTheme: Theme = theme ?? (systemIsDark ? 'dark' : 'light')

  const switchTheme = () => {
    const next: Theme = shownTheme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    store.set(THEME_KEY, next)
    document.documentElement.style.colorScheme = next
    // The browser's own bar follows the chosen theme, not the system's.
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.removeAttribute('media')
      meta.content = next === 'dark' ? '#12110c' : '#f8f6ee'
    })
  }

  const show = (next: View) => {
    // Leaving Settings with unsaved section edits asks first.
    if (view === 'settings' && next !== 'settings' && !mayLeave()) return
    // Each view has its own address, so Back steps between views and a reload stays where you were.
    if (next !== viewInAddress() || storyInAddress()) {
      window.history.pushState(null, '', addressWith({ view: next === 'edition' ? null : next, story: null }))
    }
    setView(next)
    setReaderIds(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  useEffect(() => {
    const base = 'Buzz Board'
    document.title = VIEW_TITLES[view] ? `${VIEW_TITLES[view]} · ${base}` : base
  }, [view])

  // Escape leaves Settings. In a field it first lets go of the field, so a slip does not lose the page.
  useEffect(() => {
    if (view !== 'settings') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      const focused = document.activeElement
      if (focused instanceof HTMLElement && focused.matches('input, textarea, select')) {
        focused.blur()
        return
      }
      if (!mayLeave()) return
      window.history.pushState(null, '', addressWith({ view: null, story: null }))
      setView('edition')
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  // The reader opens over the page you were on, which stays where you left it.
  const enterReader = (list: StoryData[], index: number) => {
    readerOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setReaderIds(list.map((s) => s.id))
    setQuick({ filter: 'all', index })
    // The browser's Back button closes the reader, and the open story has its own address.
    window.history.pushState({ reader: true }, '', addressWith({ story: list[index]?.id ?? null }))
  }

  // The reader moves on to another story: the address follows, without adding a step to Back.
  const followStory = useCallback((id: string) => {
    if (storyInAddress() === id) return
    window.history.replaceState(window.history.state, '', addressWith({ story: id }))
  }, [])

  // Where the keyboard was when the reader opened, so closing it puts you back there.
  const readerOpener = useRef<HTMLElement | null>(null)
  const leaveReader = useCallback(() => {
    setReaderIds(null)
    const opener = readerOpener.current
    readerOpener.current = null
    requestAnimationFrame(() => {
      // The story may have left the page once read; then the current view's tab takes the focus.
      const target =
        opener && opener.isConnected && opener.getClientRects().length > 0
          ? opener
          : [...document.querySelectorAll<HTMLElement>('.views button[aria-current]')].find(
              (button) => button.getClientRects().length > 0,
            )
      target?.focus({ preventScroll: true })
    })
  }, [])

  const exitReader = () => {
    if (readerIds === null) return
    leaveReader()
    if ((window.history.state as { reader?: boolean } | null)?.reader) window.history.back()
    // Opened from a link, there is no step to go back to: the story just leaves the address.
    else window.history.replaceState(null, '', addressWith({ story: null }))
  }

  // Quick read runs through what you have not read yet.
  const enterQuick = () => {
    const unread = stories.filter((s) => !read.includes(s.id))
    enterReader(unread.length > 0 ? unread : stories, 0)
  }

  // Opening a story puts it alone on the page; Next carries on through the list it came from.
  const openStory = (id: string) => {
    const story = findStory(id)
    if (!story) return
    const from = view === 'saved' ? savedStories : view === 'following' ? followed : visible
    const list = from.includes(story) ? from : [story]
    markStoryRead(id)
    enterReader(list, list.indexOf(story))
  }

  const chooseBudget = (minutes: number | null) => {
    setBudget(minutes)
    setQuick({ filter: 'all', index: 0 })
    if (minutes === null) store.remove(BUDGET_KEY)
    else store.set(BUDGET_KEY, String(minutes))
  }

  const keepWatched = (next: string[]) => {
    setWatched(next)
    store.set(WATCHED_KEY, JSON.stringify(next.slice(-300)))
  }
  const toggleSavedVideo = (video: Video) => {
    const had = savedVideos.some((other) => other.id === video.id)
    const next = had ? savedVideos.filter((other) => other.id !== video.id) : [video, ...savedVideos]
    setSavedVideos(next)
    store.set(SAVED_VIDEOS_KEY, JSON.stringify(next))
    const undo = () =>
      setSavedVideos((current) => {
        const rest = current.filter((other) => other.id !== video.id)
        const back = had ? [video, ...rest] : rest
        store.set(SAVED_VIDEOS_KEY, JSON.stringify(back))
        return back
      })
    notify(had ? 'Video removed from Saved.' : 'Video saved. It is kept under Saved.', { action: { label: 'Undo', run: undo } })
  }
  const savedVideoIds = savedVideos.map((video) => video.id)
  const toggleWatched = (id: string) =>
    keepWatched(watched.includes(id) ? watched.filter((other) => other !== id) : [...watched, id])

  /** From a story card: read without opening it, or unread again. */
  const toggleRead = (id: string) => {
    const unread = () =>
      setRead((current) => {
        const next = current.filter((other) => other !== id)
        storeRead(next)
        return next
      })
    if (read.includes(id)) return unread()
    markStoryRead(id)
    // The card leaves the page at once, so a slip needs a way back in reach.
    notify('Marked as read.', { action: { label: 'Undo', run: unread } })
  }

  const markRead = () => {
    const all = everyStory.map((s) => s.id)
    const before = { lastRead, read, watched }
    notify('Edition marked as read.', {
      action: {
        label: 'Undo',
        run: () => {
          setLastRead(before.lastRead)
          setRead(before.read)
          keepWatched(before.watched)
          store.set(LAST_READ_KEY, before.lastRead)
          storeRead(before.read)
          setUndoTo(null)
        },
      },
    })
    setUndoTo(before)
    keepWatched([...new Set([...watched, ...videos.map((video) => video.id)])])
    setLastRead(edition.updatedAt)
    setRead(all)
    store.set(LAST_READ_KEY, edition.updatedAt)
    storeRead(all)
  }

  const readerOpen = readerIds !== null
  // Back and Forward: the page follows the address.
  const followAddress = useRef<() => void>(() => undefined)
  useEffect(() => {
    followAddress.current = () => {
      setView(viewInAddress())
      const id = storyInAddress()
      const story = id ? findStory(id) : undefined
      if (story && !readerOpen) {
        setReaderIds([story.id])
        setQuick({ filter: 'all', index: 0 })
      } else if (!story && readerOpen) leaveReader()
    }
  })
  useEffect(() => {
    const onPop = () => followAddress.current()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])


  // Ask the local server now and then whether a newer edition is out. It is offered, never swapped in mid-read.
  useEffect(() => {
    if (source === 'demo') return
    const check = async () => {
      try {
        const response = await fetch(STATUS_URL)
        const status = (await response.json()) as { updatedAt: string | null }
        if (!status.updatedAt) return
        if (source === 'empty') window.location.reload()
        else if (status.updatedAt > edition.updatedAt) {
          // The new edition comes in by itself when that cannot interrupt reading: the page is in the
          // background, or still at the top with no story open. Otherwise it is offered.
          const reading = document.querySelector('.quick, dialog[open], [class^="settings"], [class^="saved"]') !== null || window.scrollY > 200
          if (document.hidden || !reading) window.location.reload()
          else setNewerEdition(true)
        }
      } catch {
        // The server is not reachable right now; try again next time.
      }
    }
    const timer = window.setInterval(check, 60_000)
    // Coming back to the tab checks at once, so a stale page never waits a minute.
    const onShow = () => {
      if (!document.hidden) void check()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])

  const undoMarkRead = () => {
    if (!undoTo) return
    setLastRead(undoTo.lastRead)
    setRead(undoTo.read)
    keepWatched(undoTo.watched)
    store.set(LAST_READ_KEY, undoTo.lastRead)
    storeRead(undoTo.read)
    setUndoTo(null)
  }

  const storyProps = (story: StoryData) => ({
    number: numberOf.get(story.id) ?? 0,
    total,
    isNew: isNew(story),
    isRead: read.includes(story.id),
    isSaved: saved.includes(story.id),
    isFollowed: following[story.id] !== undefined,
    hasUpdate: updates.includes(story),
    editionTime: edition.updatedAt,
    onOpen: openStory,
    onSave: toggleSaved,
    onRead: toggleRead,
  })

  const readToggle =
    readCount > 0 ? (
      <button
        type="button"
        className="text-button status__read"
        aria-pressed={showRead}
        onClick={() => setShowRead((current) => !current)}
      >
        {showRead ? (
          <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Eye size={16} strokeWidth={2} aria-hidden="true" />
        )}
        {showRead ? 'Hide read' : `Show ${readCount} read`}
      </button>
    ) : null

  const isEmpty = demo === 'empty' || source === 'empty'
  const isSignedOut = demo === 'signed-out' || accountSignedOut
  const [searching, setSearching] = useState(false)
  const [rewriting, setRewriting] = useState(false)
  // What the server is making right now: a desk's name, 'timeline', null when idle, undefined until it has answered.
  const [making, setMaking] = useState<string | null | undefined>(undefined)
  const makingThis = making !== null && making !== undefined && making === (ON_DESK ? DESK_NAME : 'timeline')
  const makingOther = making !== null && making !== undefined && !makingThis
  const searchDeskNow = async () => {
    if (deskId === null) return
    setSearching(true)
    try {
      const response = await fetch(`/api/desks/${encodeURIComponent(deskId)}/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error ?? 'The search could not be started.')
      }
      setMaking(DESK_NAME)
      notify(`Searching for ${DESK_NAME} now. Progress is shown at the top of the page.`)
    } catch (error) {
      notify(error instanceof Error && !OFFLINE.test(error.message) ? error.message : 'The local server did not answer.', {
        kind: 'error',
      })
    } finally {
      setSearching(false)
    }
  }

  const viewTabs = (className: string) => (
    <nav className={className} aria-label="Views" key="views">
      <button type="button" aria-current={view === 'edition' ? 'page' : undefined} onClick={() => show('edition')}>
        <Newspaper size={18} strokeWidth={2} aria-hidden="true" />
        Edition
      </button>
      <button type="button" onClick={enterQuick}>
        <Zap size={18} strokeWidth={2} aria-hidden="true" />
        Quick read
      </button>
      <button
        type="button"
        aria-current={view === 'following' ? 'page' : undefined}
        onClick={() => show('following')}
      >
        <Bell size={18} strokeWidth={2} aria-hidden="true" />
        <span>
          Following{followCount > 0 && <span className="jump__count"> {followCount}</span>}
        </span>
      </button>
      <button type="button" aria-current={view === 'saved' ? 'page' : undefined} onClick={() => show('saved')}>
        <Bookmark size={18} strokeWidth={2} aria-hidden="true" />
        <span>
          Saved{saved.length + savedVideos.length > 0 && <span className="jump__count"> {saved.length + savedVideos.length}</span>}
        </span>
      </button>
    </nav>
  )

  // Before the first edition exists there is no edition date to show, so the masthead carries today's.
  const mastheadDate = source === 'empty' ? LOADED_AT : edition.updatedAt

  return (
    <div className="page" id="top">
      <a
        className="skip-link"
        href="#stories"
        onClick={(event) => {
          event.preventDefault()
          const main = document.querySelector<HTMLElement>('main')
          if (!main) return
          main.tabIndex = -1
          main.focus({ preventScroll: true })
          main.scrollIntoView({ block: 'start' })
        }}
      >
        Skip to the stories
      </a>
      <header className="masthead">
        <p className="masthead__date">
          <time dateTime={mastheadDate.slice(0, 10)}>
            <span className="masthead__date-long">{longDate(mastheadDate)}</span>
            <span className="masthead__date-short" aria-hidden="true">
              {shortDate(mastheadDate)}
            </span>
          </time>
        </p>
        <div className="masthead__edition">
          <span>
            {isEmpty
              ? makingThis
                ? 'First edition in progress'
                : 'No edition yet'
              : `${source === 'demo' ? 'Demo edition · ' : ''}${ON_DESK ? `${DESK_NAME} desk · ` : ''}Updated ${clock(edition.updatedAt)}`}
          </span>
          <div className="masthead__tools">
            <button
              type="button"
              className="icon-button"
              aria-label="Settings"
              title="Settings"
              aria-current={view === 'settings' ? 'page' : undefined}
              onClick={() => show(view === 'settings' ? 'edition' : 'settings')}
            >
              <Settings2 size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={shownTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={shownTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              onClick={switchTheme}
            >
              {shownTheme === 'dark' ? (
                <Sun size={18} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Moon size={18} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        <h1 className="nameplate">
          <span className="nameplate__mark">Buzz</span> Board
        </h1>
        {!isEmpty && view !== 'settings' && budgetChoices.length > 0 && (
          <div className="budget">
            <span className="budget__label" id="budget-label">
              I have
            </span>
            <div className="budget__options" role="group" aria-labelledby="budget-label">
              {budgetChoices.map((minutes) => (
                <button
                  type="button"
                  key={minutes}
                  aria-pressed={activeBudget === minutes}
                  onClick={() => chooseBudget(minutes)}
                >
                  {minutes} min
                </button>
              ))}
              <button type="button" aria-pressed={activeBudget === null} onClick={() => chooseBudget(null)}>
                All<span className="budget__all-time"> · {fullMinutes} min</span>
              </button>
            </div>
            <span className="budget__fit">
              {activeBudget === null ? `${total} stories` : `${total} of ${everyStory.length} stories`}
            </span>
          </div>
        )}
        {!isEmpty && view !== 'settings' && (
          <p className="status">
            {newerEdition && (
              <button type="button" className="button status__newer" onClick={() => window.location.reload()}>
                New edition ready
              </button>
            )}
            {newCount > 0 ? (
              <>
                {/* Only the count is announced when it changes, not the buttons beside it. */}
                <span className="status__live" role="status">
                  <mark className="new new--count">{newCount} new</mark>
                  <span className="status__long">since you last read at {clock(lastRead)}</span>
                </span>
                {readToggle}
                <button type="button" className="text-button status__mark" onClick={markRead}>
                  <CheckCheck size={16} strokeWidth={2.25} aria-hidden="true" />
                  Mark all as read
                </button>
              </>
            ) : (
              <>
                <span role="status">
                  Nothing new<span className="status__long"> since you read at {clock(lastRead)}</span>.
                </span>
                {readToggle}
                {readCount < total && !undoTo && (
                  <button type="button" className="text-button" onClick={markRead}>
                    Mark all as read
                  </button>
                )}
                {undoTo && (
                  <button type="button" className="text-button" onClick={undoMarkRead}>
                    Undo
                  </button>
                )}
              </>
            )}
          </p>
        )}
      </header>

      {deskList.length > 0 && (
        <nav className="desks" aria-label="Desks">
          <a href="./" aria-current={ON_DESK ? undefined : 'page'}>
            Your timeline
          </a>
          {deskList.map((desk) => (
            <a href={`?desk=${encodeURIComponent(desk.id)}`} key={desk.id} aria-current={desk.id === deskId ? 'page' : undefined}>
              {desk.name}
            </a>
          ))}
        </nav>
      )}

      {source !== 'demo' && (
        <EditionProgress
          desk={deskId}
          onMaking={setMaking}
          onFinished={(updatedAt) => {
            if (!updatedAt) return
            if (source === 'empty') window.location.reload()
            else if (updatedAt > edition.updatedAt) {
              setNewerEdition(true)
              notify('A new edition is ready.', { action: { label: 'Show it', run: () => window.location.reload() } })
            }
          }}
        />
      )}

      {isSignedOut && !ON_DESK && view === 'edition' && (
        <p className="notice">
          Your X timeline is signed out, so this edition is not updating.
          <button type="button" className="text-button" onClick={() => show('settings')}>
            Sources
          </button>
        </p>
      )}

      {serverDown && view !== 'settings' && (
        <p className="notice" role="alert">
          Buzz Board’s server is not running, so this is the demo edition, not yours. Your own saved stories are
          untouched. Start the server with <code>npm run serve</code>, then try again.
          <button type="button" className="text-button" onClick={() => window.location.reload()}>
            Try again
          </button>
        </p>
      )}

      {edition.unwritten && view === 'edition' && source !== 'demo' && (
        <p className="notice">
          This edition is not summarised. The model failed, so each story shows its posts’ own words.
          <button
            type="button"
            className="text-button"
            disabled={rewriting || searching}
            onClick={() => {
              if (ON_DESK) return void searchDeskNow()
              setRewriting(true)
              fetch('/api/publish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
                .then(async (response) => {
                  if (response.ok) return notify('Writing the edition again. Progress is shown at the top of the page.')
                  const body = (await response.json().catch(() => ({}))) as { error?: string }
                  notify(body.error ?? 'The edition could not be started.', { kind: 'error' })
                })
                .catch(() => notify('The local server did not answer.', { kind: 'error' }))
                .finally(() => setRewriting(false))
            }}
          >
            {rewriting ? 'Starting…' : 'Write it again'}
          </button>
        </p>
      )}

      {view === 'settings' ? (
        <Settings
          onBack={() => show('edition')}
          signedOutHint={accountSignedOut}
          onAccount={(_account, isOut) => setAccountSignedOut(isOut)}
          onDesks={setDeskList}
        />
      ) : isEmpty ? (
        <main className="empty">
          {ON_DESK ? (
            <>
              <h2 className="empty__title">
                {makingThis
                  ? `The first ${DESK_NAME} edition is being put together.`
                  : `There is no ${DESK_NAME} edition yet.`}
              </h2>
              <p className="empty__text">
                {makingThis
                  ? 'Buzz Board is searching Reddit, X, YouTube, Hacker News and news sites for this desk, then writes the stories. The line at the top of the page shows each step. It takes a few minutes, and the edition appears here by itself.'
                  : makingOther
                    ? `Buzz Board is making ${making === 'timeline' ? 'your timeline’s edition' : `the ${making} edition`} right now, one at a time. Search for this desk when that is done.`
                    : (DESK?.error ??
                      `Nothing is being made for this desk right now.${
                        DESK ? ` Its edition is made once a day, by ${String(DESK.hour).padStart(2, '0')}:00.` : ''
                      } Search now to make it straight away; it takes a few minutes.`)}
              </p>
              {!makingThis && (
                <p>
                  <button
                    type="button"
                    className="button"
                    disabled={searching || makingOther}
                    onClick={() => void searchDeskNow()}
                  >
                    {searching ? 'Starting…' : 'Search now'}
                  </button>
                </p>
              )}
            </>
          ) : needsAccount ? (
            <>
              <h2 className="empty__title">Connect your X account to get your first edition.</h2>
              <p className="empty__text">
                You sign in to X once, in a Chrome window on this computer. Buzz Board then reads your timeline every
                hour and turns it into stories.
              </p>
              <p>
                <button type="button" className="button" onClick={() => show('settings')}>
                  Connect X account
                </button>
              </p>
            </>
          ) : (
            <>
          <h2 className="empty__title">
            {makingThis || making === undefined ? 'Your first edition is being put together.' : 'There is no edition yet.'}
          </h2>
          <p className="empty__text">
            {!makingThis && making !== undefined
              ? 'Nothing is being made right now. Buzz Board reads your timeline every hour, and the first edition appears here by itself.'
              : source === 'empty'
              ? 'Buzz Board is reading your timeline now. The first edition appears here by itself in a few minutes, and a new one arrives every hour after that.'
              : `Buzz Board is reading your timeline now. It needs about an hour of posts to group them into stories, so the first edition will be ready at ${clock(edition.nextRefreshAt)}. After that, a new one arrives every 30 minutes.`}
          </p>
            </>
          )}
        </main>
      ) : view === 'following' ? (
        <>
          <div className="jump">{viewTabs('views views--inline')}</div>

          <main className="saved">
            {followCount === 0 ? (
              <>
                <header className="section__head">
                  <h2>Following</h2>
                  <p>0 stories</p>
                </header>
                <div className="saved__empty">
                  <p className="saved__empty-title">You’re not following any stories.</p>
                  <p className="saved__empty-text">
                    Open a story that will run for days, such as a strike or an outage, and press Follow. Later
                    editions then show you only what changed.
                  </p>
                  <button type="button" className="button" onClick={() => show('edition')}>
                    Back to the edition
                  </button>
                </div>
              </>
            ) : (
              <>
                {updates.length > 0 && (
                  <section className="saved__group" aria-labelledby="following-updated">
                    <header className="section__head">
                      <h2 id="following-updated">Updated in this edition</h2>
                      <p>
                        {updates.length} {updates.length === 1 ? 'story' : 'stories'}
                      </p>
                    </header>
                    <div className="saved__list">
                      {updates.map((story) => (
                        <Story key={story.id} story={story} variant="brief" showSection {...storyProps(story)} />
                      ))}
                    </div>
                  </section>
                )}

                {followedQuiet.length > 0 && (
                  <section className="saved__group" aria-labelledby="following-quiet">
                    <header className="section__head">
                      <h2 id="following-quiet">No change in this edition</h2>
                      <p>
                        {followedQuiet.length} {followedQuiet.length === 1 ? 'story' : 'stories'}
                      </p>
                    </header>
                    <div className="saved__list">
                      {followedQuiet.map((story) => (
                        <Story key={story.id} story={story} variant="brief" showSection {...storyProps(story)} />
                      ))}
                    </div>
                  </section>
                )}

                {followedAway.length > 0 && (
                  <section className="saved__group" aria-labelledby="following-away">
                    <header className="section__head">
                      <h2 id="following-away">Not in this edition</h2>
                      <p>
                        {followedAway.length} {followedAway.length === 1 ? 'story' : 'stories'}
                      </p>
                    </header>
                    <ul className="away">
                      {followedAway.map(([id, record]) => (
                        <li className="away__item" key={id}>
                          <span className="away__title">{record.title ?? 'A story you followed'}</span>
                          <button type="button" className="text-button" onClick={() => toggleFollow(id)}>
                            Stop following
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </main>
        </>
      ) : view === 'saved' ? (
        <>
          <div className="jump">{viewTabs('views views--inline')}</div>

          <main className="saved">
            <header className="section__head">
              <h2>Saved</h2>
              <p>
                {savedStories.length} {savedStories.length === 1 ? 'story' : 'stories'}
                {savedVideos.length > 0 && ` · ${savedVideos.length} ${savedVideos.length === 1 ? 'video' : 'videos'}`}
              </p>
            </header>
            {savedStories.length === 0 && savedVideos.length === 0 ? (
              <div className="saved__empty">
                <p className="saved__empty-title">Nothing saved yet.</p>
                <p className="saved__empty-text">
                  Use the bookmark on any story or video to keep it here after today’s edition has gone. Saved
                  items stay until you remove them.
                </p>
                <button type="button" className="button" onClick={() => show('edition')}>
                  Back to the edition
                </button>
              </div>
            ) : (
              <div className="saved__list">
                {savedStories.map((story) => (
                  <Story
                    key={story.id}
                    story={story}
                    variant="brief"
                    showSection
                    {...storyProps(story)}
                  />
                ))}
              </div>
            )}
            {savedVideos.length > 0 && (
              <Watch
                title="Saved videos"
                videos={savedVideos}
                stories={everyStory}
                onOpen={openStory}
                watched={watched}
                showWatched
                onWatched={toggleWatched}
                saved={savedVideoIds}
                onSave={toggleSavedVideo}
              />
            )}
          </main>
        </>
      ) : (
        <>
          <div className="jump">
            <nav className="jump__sections" aria-label="Sections" key="sections">
              {topStories.length > 0 && (
                <a href="#top-stories">Top</a>
              )}
              {visibleSections.map((section) => {
                const fresh = section.stories.filter(isNew).length
                return (
                  <a href={`#section-${section.id}`} key={section.id}>
                    <span className="jump__long">{section.name}</span>
                    <span className="jump__short">{section.shortName}</span>{' '}
                    {fresh === 0 && <span className="jump__count">{section.stories.length}</span>}
                    {fresh > 0 && (
                      <mark className="new">
                        {fresh}
                        <span className="jump__new-word"> new</span>
                      </mark>
                    )}
                  </a>
                )
              })}
            </nav>
            {viewTabs('views views--inline')}
          </div>

          {followCount > 0 && (
            <section className="following" aria-labelledby="following-title">
              <div className="following__head">
                <h2 className="following__title" id="following-title">
                  Following
                </h2>
                <button type="button" className="text-button" onClick={() => show('following')}>
                  See all {followCount}
                </button>
              </div>
              {updates.length === 0 ? (
                <p className="following__quiet">
                  {followCount === 1 ? '1 story' : `${followCount} stories`}. No updates in this edition.
                </p>
              ) : (
                <ul className="following__list">
                  {updates.map((story) => (
                    <li className="following__item" key={story.id} data-read={read.includes(story.id) || undefined}>
                      <button type="button" className="following__open" onClick={() => openStory(story.id)}>
                        <span className="following__topic">
                          <mark className="new">Update</mark> {story.topic ?? story.headline}
                        </span>
                        <span className="following__text">{story.update}</span>
                      </button>
                      <p className="following__meta">
                        <time dateTime={story.updatedAt}>{relativeTime(story.updatedAt, edition.updatedAt)}</time>
                        {story.concluded && (
                          <>
                            <span>Concluded</span>
                            <button type="button" className="text-button" onClick={() => toggleFollow(story.id)}>
                              Stop following
                            </button>
                          </>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <main>
            {visible.length === 0 && (
              <div className="saved__empty">
                <p className="saved__empty-title">Nothing left to read.</p>
                <p className="saved__empty-text">
                  You have read all {total} stories in this edition. They are hidden, not gone.
                </p>
                <button type="button" className="button" onClick={() => setShowRead(true)}>
                  Show read stories
                </button>
              </div>
            )}

            {topStories.length > 0 && (
              <section
                className="top"
                id="top-stories"
                aria-label="Top stories"
                data-solo={topStories.length === 1 || undefined}
              >
                <div className="top__lead">
                  <Story story={topStories[0]} variant="lead" showSection {...storyProps(topStories[0])} />
                </div>
                {topStories.length > 1 && (
                  <div className="top__side">
                    {topStories.slice(1).map((story) => (
                      <Story key={story.id} story={story} variant="secondary" showSection {...storyProps(story)} />
                    ))}
                  </div>
                )}
              </section>
            )}

            <div className="sections" data-count={visibleSections.length}>
              {visibleSections.map((section, at) => {
                const span = sectionSpans[at]
                const long = section.stories.length > SECTION_CAP + 3 && !opened.includes(section.id)
                const shown = long ? section.stories.slice(0, SECTION_CAP) : section.stories
                const hidden = section.stories.length - shown.length
                const across = Math.min(columns, shown.length)
                return (
                <section
                  className="section"
                  data-size={span === 3 ? 'wide' : undefined}
                  data-span={span === 2 ? '2' : undefined}
                  id={`section-${section.id}`}
                  key={section.id}
                  aria-labelledby={`heading-${section.id}`}
                >
                  <header className="section__head">
                    <h2 id={`heading-${section.id}`}>{section.name}</h2>
                    <p>
                      {section.stories.length} {section.stories.length === 1 ? 'story' : 'stories'}
                    </p>
                  </header>
                  {span === 3 && across > 1 ? (
                    // Stories are packed into columns of even height, so no row is left with gaps.
                    <div className="section__list section__list--packed" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
                      {pack(shown, across).map((column, i) => (
                        <div className="section__col" key={i}>
                          {column.map((story) => (
                            <Story key={story.id} story={story} variant="brief" {...storyProps(story)} />
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="section__list">
                      {shown.map((story) => (
                        <Story key={story.id} story={story} variant="brief" {...storyProps(story)} />
                      ))}
                    </div>
                  )}
                  {hidden > 0 && (
                    <p className="section__more">
                      <button type="button" className="text-button" onClick={() => setOpened((now) => [...now, section.id])}>
                        Show {hidden} more in {section.name}
                      </button>
                      {(() => {
                        const fresh = section.stories.slice(SECTION_CAP).filter(isNew).length
                        return fresh > 0 ? <span>{fresh} of them new</span> : null
                      })()}
                    </p>
                  )}
                </section>
                )
              })}
            </div>

            {activeBudget === null && edition.videos && edition.videos.length > 0 && (
              <Watch
                videos={edition.videos}
                stories={everyStory}
                onOpen={openStory}
                watched={watched}
                showWatched={showRead}
                onWatched={toggleWatched}
                saved={savedVideoIds}
                onSave={toggleSavedVideo}
              />
            )}

            {activeBudget === null && edition.more && edition.more.length > 0 && (
              <details className="more">
                <summary className="more__summary">
                  {edition.more.length} more {edition.more.length === 1 ? 'story' : 'stories'} today
                </summary>
                <ul className="more__list">
                  {edition.more.map((item) => (
                    <li className="more__item" key={item.headline}>
                      {item.url ? (
                        <a className="more__headline" href={item.url} target="_blank" rel="noreferrer">
                          {item.headline}
                        </a>
                      ) : (
                        <span className="more__headline">{item.headline}</span>
                      )}
                      <span className="more__text">{item.summary}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {activeBudget === null && edition.earlier && edition.earlier.length > 0 && (
              <section className="more more--earlier" aria-labelledby="earlier-title">
                <h2 className="more__title" id="earlier-title">
                  From the last edition
                </h2>
                <p className="more__note">Gone tomorrow unless you save them.</p>
                <ul className="more__list">
                  {edition.earlier.map((story) => (
                    <li className="more__item" key={story.id}>
                      <span className="more__headline">{story.headline}</span>
                      <span className="more__text">{story.summary}</span>
                      <button
                        type="button"
                        className="text-button more__save"
                        aria-pressed={saved.includes(story.id)}
                        onClick={() => toggleSaved(story.id)}
                      >
                        {saved.includes(story.id) ? 'Saved' : 'Save for later'}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </main>

          <footer className="end">
            <p className="end__count" aria-hidden="true">
              {total}/{total}
            </p>
            <div className="end__body">
              <h2 className="end__title">You’re caught up.</h2>
              <p className="end__text">
                {activeBudget !== null
                  ? `That was your ${activeBudget}-minute edition: the ${total} biggest of ${everyStory.length} stories.`
                  : ON_DESK
                    ? `That was today’s ${total === 1 ? 'story' : `${total} stories`} from ${edition.postCount} new items across ${edition.peopleCount} ${edition.peopleCount === 1 ? 'platform' : 'platforms'}.`
                    : `That was every story from ${edition.postCount} posts by ${edition.peopleCount} people you follow.`}{' '}
                {ON_DESK
                  ? `The next edition arrives ${longDate(edition.nextRefreshAt)} at ${clock(edition.nextRefreshAt)}.`
                  : `The next edition arrives at ${clock(edition.nextRefreshAt)}.`}
              </p>
              <p className="end__actions">
                {activeBudget !== null && (
                  <button type="button" className="button" onClick={() => chooseBudget(null)}>
                    Show all {everyStory.length} · {fullMinutes} min
                  </button>
                )}
                {newCount > 0 && (
                  <button
                    type="button"
                    className={activeBudget === null ? 'button' : 'text-button'}
                    onClick={markRead}
                  >
                    Mark all as read
                  </button>
                )}
                <a href="#top" className="text-button">
                  Back to the top
                </a>
                {source === 'demo' && (
                  <a href={isNextEdition ? './' : '?demo=next'} className="text-button">
                    {isNextEdition ? 'Back to the 08:40 edition (demo)' : 'Preview the 09:10 edition (demo)'}
                  </a>
                )}
              </p>
            </div>
          </footer>
        </>
      )}

      {!isEmpty && viewTabs('views views--bar')}

      {readerOpen && !isEmpty && (
        <QuickRead
          stories={readerStories}
          editionTotal={everyStory.length}
          numberOf={numberOf}
          lastRead={lastRead}
          editionTime={edition.updatedAt}
          saved={saved}
          following={Object.keys(following)}
          position={quick}
          onPosition={setQuick}
          onSave={toggleSaved}
          onFollow={toggleFollow}
          onRead={markStoryRead}
          onExit={exitReader}
          onStory={followStory}
          onShowSaved={() => {
            window.history.replaceState(null, '', addressWith({ story: null }))
            show('saved')
          }}
        />
      )}
    </div>
  )
}
