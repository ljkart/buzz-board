import { useEffect, useRef, useState } from 'react'

interface Props {
  /** What the button says before it is pressed, such as "Remove key". */
  label: string
  /** What the reader agrees to, such as "Yes, remove the key". */
  confirm: string
  /** How to back out, such as "Keep it". */
  cancel: string
  disabled?: boolean
  onConfirm: () => void
}

/**
 * A text button for something that cannot be undone. The first press asks; the second does it.
 * The keyboard stays where the reader was: on the question when it appears, back on the button when they back out.
 */
export function ConfirmButton({ label, confirm, cancel, disabled, onConfirm }: Props) {
  const [asking, setAsking] = useState(false)
  const yes = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  // Focus moves only after a press here, never when the button first appears on the page.
  const moved = useRef(false)

  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    ;(asking ? yes : trigger).current?.focus()
  }, [asking])

  const set = (next: boolean) => {
    moved.current = true
    setAsking(next)
  }

  if (!asking) {
    return (
      <button type="button" className="text-button" ref={trigger} disabled={disabled} onClick={() => set(true)}>
        {label}
      </button>
    )
  }
  return (
    <>
      <button
        type="button"
        className="text-button"
        ref={yes}
        onClick={() => {
          set(false)
          onConfirm()
        }}
      >
        {confirm}
      </button>
      <button type="button" className="text-button" onClick={() => set(false)}>
        {cancel}
      </button>
    </>
  )
}
