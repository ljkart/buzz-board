import { useSyncExternalStore } from 'react'

/** One line that says what an action just did. Only the latest is shown. */
export interface Notice {
  id: number
  kind: 'ok' | 'error'
  text: string
  /** A way back, such as Undo, or a way on, such as opening what was made. */
  action?: { label: string; run: () => void }
}

let current: Notice | null = null
let count = 0
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())

/** Says what happened. A problem stays until it is dismissed; anything else leaves by itself. */
export function notify(text: string, options: { kind?: Notice['kind']; action?: Notice['action'] } = {}) {
  current = { id: ++count, kind: options.kind ?? 'ok', text, action: options.action }
  tell()
}

/** Takes the notice away. Given an id, only if that notice is still the one showing. */
export function dismissNotice(id?: number) {
  if (!current || (id !== undefined && current.id !== id)) return
  current = null
  tell()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useNotice = (): Notice | null => useSyncExternalStore(subscribe, () => current)

/** What a settings form reports after an action. */
export interface Said {
  kind: 'ok' | 'error'
  text: string
}

/**
 * Reports a form's result. A confirmation goes to the notice alone, so it is seen wherever the page is scrolled.
 * A problem goes there too, and also stays beside the form until the next try.
 */
export function say(keep: (message: Said | null) => void, message: Said) {
  keep(message.kind === 'error' ? message : null)
  notify(message.text, { kind: message.kind })
}
