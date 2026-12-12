/** What the server is doing right now, for the app to show, and the switch that stops it. */

export type Phase = 'idle' | 'collecting' | 'articles' | 'writing' | 'finishing'

interface Progress {
  phase: Phase
  /** A short note for the phase, such as how many posts were read. */
  detail: string
  startedAt: string | null
  /** The desk being made, by name. Null for the timeline. */
  desk: string | null
}

let state: Progress = { phase: 'idle', detail: '', startedAt: null, desk: null }
let controller = new AbortController()

export class Cancelled extends Error {
  constructor() {
    super('Cancelled')
  }
}

export const progress = (): Progress => ({ ...state })

/** Starts a run. Every run gets its own cancel switch. */
export function begin(phase: Phase, desk: string | null = null) {
  controller = new AbortController()
  state = { phase, detail: '', startedAt: new Date().toISOString(), desk }
}

export function setPhase(phase: Phase, detail = '') {
  if (state.phase === 'idle') return
  state = { ...state, phase, detail }
}

export function setDetail(detail: string) {
  if (state.phase !== 'idle') state = { ...state, detail }
}

export function finish() {
  state = { phase: 'idle', detail: '', startedAt: null, desk: null }
}

/** Asks the current run to stop. Model requests are dropped at once; the browser stops at its next step. */
export function cancel() {
  if (state.phase !== 'idle') controller.abort(new Cancelled())
}

/** Clears an old cancel, for work that runs outside an edition. */
export function resetCancel() {
  if (state.phase === 'idle') controller = new AbortController()
}

export const cancelSignal = (): AbortSignal => controller.signal
export const cancelled = (): boolean => controller.signal.aborted

/** Stops the run here if it was cancelled. */
export function checkCancelled() {
  if (cancelled()) throw new Cancelled()
}
