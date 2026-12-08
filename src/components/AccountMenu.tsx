import { CircleUser } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

export interface XAccount {
  name: string
  handle: string
}

export type AccountStatus = 'connected' | 'signed-out' | 'none' | 'demo'

const STATUS_WORD: Record<AccountStatus, string> = {
  connected: 'Connected',
  'signed-out': 'Signed out',
  none: 'Not connected',
  demo: 'Demo edition',
}

/** Who Buzz Board is reading for, in the masthead. Opens to the account's state, Settings and Sign out. */
export function AccountMenu({
  account,
  status,
  onSettings,
  onSignedOut,
}: {
  account: XAccount | null
  status: AccountStatus
  onSettings: () => void
  onSignedOut: () => void
}) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const close = (refocus = false) => {
    setOpen(false)
    setConfirming(false)
    setFailed(null)
    if (refocus) button.current?.focus()
  }

  // A press anywhere else closes the menu.
  useEffect(() => {
    if (!open) return
    const onPress = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }
    // Escape closes it wherever the focus is: some browsers do not focus a button on click.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close(true)
    }
    document.addEventListener('pointerdown', onPress)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const signOut = async () => {
    setBusy(true)
    setFailed(null)
    try {
      const response = await fetch('/api/account/signout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        setFailed(body.error ?? 'Signing out failed.')
        return
      }
      onSignedOut()
      close(true)
    } catch {
      setFailed('The local server did not answer.')
    } finally {
      setBusy(false)
    }
  }

  const label =
    status === 'connected' && account
      ? `@${account.handle}`
      : status === 'signed-out'
        ? 'Signed out'
        : status === 'none'
          ? 'Connect X'
          : 'Demo'

  return (
    <div
      className="account"
      ref={root}
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) close()
      }}
    >
      <button
        type="button"
        className="account__button"
        ref={button}
        data-status={status}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Account: ${account ? `@${account.handle}, ` : ''}${STATUS_WORD[status].toLowerCase()}`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="account__icon">
          <CircleUser size={18} strokeWidth={2} aria-hidden="true" />
          <span className="account__dot" aria-hidden="true" />
        </span>
        <span className="account__label" aria-hidden="true">
          {label}
        </span>
      </button>

      {open && (
        <div className="account__panel" id={panelId} role="group" aria-label="Account">
          <div className="account__who">
            <p className="account__state" data-status={status}>
              {STATUS_WORD[status]}
            </p>
            {account ? (
              <>
                <p className="account__name">{account.name}</p>
                <p className="account__handle">@{account.handle} on X</p>
              </>
            ) : (
              <p className="account__note">
                {status === 'demo'
                  ? 'These are sample stories. Start the Buzz Board server to read your own timeline.'
                  : 'Connect your X account to get your first edition.'}
              </p>
            )}
            {status === 'signed-out' && (
              <p className="account__note">No new editions arrive until you sign in again.</p>
            )}
          </div>

          {confirming && account ? (
            <div className="account__confirm" role="alert">
              <p>
                Sign out of @{account.handle}? The editions already made stay on this computer. No new ones arrive until
                you sign in again.
              </p>
              {failed && <p className="account__error">{failed}</p>}
              <p className="account__confirm-actions">
                <button type="button" className="button" autoFocus disabled={busy} onClick={() => void signOut()}>
                  {busy ? 'Signing out…' : 'Sign out'}
                </button>
                <button type="button" className="text-button" disabled={busy} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </p>
            </div>
          ) : (
            <ul className="account__list">
              {status !== 'connected' && status !== 'demo' && (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      close()
                      onSettings()
                    }}
                  >
                    {status === 'signed-out' ? 'Sign in again' : 'Connect X account'}
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    close()
                    onSettings()
                  }}
                >
                  Settings
                </button>
              </li>
              {status === 'connected' && (
                <li>
                  <button type="button" onClick={() => setConfirming(true)}>
                    Sign out
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
