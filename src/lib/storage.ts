import { source } from '../data/edition'

const THEME = 'buzzboard:theme'

/**
 * The demo edition keeps its own marks, so trying the demo (or resetting it) never touches a real reader's
 * saved stories, follows or read marks. The light/dark choice is shared.
 */
const name = (key: string) =>
  source === 'demo' && key !== THEME ? key.replace('buzzboard:', 'buzzboard:demo:') : key

/** Browser storage that never throws: with storage blocked or full, the app carries on without remembering. */
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(name(key))
    } catch {
      return null
    }
  },
  set(key: string, value: string): boolean {
    try {
      localStorage.setItem(name(key), value)
      return true
    } catch {
      return false
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(name(key))
    } catch {
      // Nothing to remove from storage that cannot be reached.
    }
  },
}
