/** Whether Settings holds edits that have not been saved, so leaving can ask first. */
let unsaved = false

export const setUnsaved = (value: boolean) => {
  unsaved = value
}

/** True when it is fine to leave: nothing is unsaved, or the reader agreed to drop the edits. */
export function mayLeave(): boolean {
  if (!unsaved) return true
  const agreed = window.confirm('Leave Settings? Your changes to sections have not been saved.')
  if (agreed) unsaved = false
  return agreed
}
