/** One try at writing an edition: the model asked, and why it failed. */
export interface Try {
  model: string
  error: string
}

/** A missing or refused key fails the same way for every model, so nothing else is worth trying. */
const hopeless = (error: string) => /^No \S+ (key|model) is |rejected the key/i.test(error)

/** Asking the same model again at once will not help when it is busy or the account cannot pay for it. */
const pointlessToRepeat = (error: string) => /rate limited|no credit/i.test(error)

/**
 * Which model to ask next, or null to give up and group the posts without one.
 * The chosen model gets two tries, because models fail now and then for no lasting reason.
 * Then the backup model, if one is set, gets one.
 */
export function nextModel(tries: Try[], model: string, backup: string): string | null {
  const last = tries[tries.length - 1]
  if (!last) return model
  if (hopeless(last.error)) return null
  const own = tries.filter((t) => t.model === model).length
  if (last.model === model && own < 2 && !pointlessToRepeat(last.error)) return model
  const hasBackup = backup !== '' && backup !== model
  if (hasBackup && !tries.some((t) => t.model === backup)) return backup
  return null
}
