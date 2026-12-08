import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/**
 * Links in posts are written by strangers. Before the server fetches one, the address it leads to must be
 * on the public internet: never this computer, the home network, or a cloud metadata service.
 */
export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  const ip = mapped ? mapped[1] : address
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    )
  }
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase()
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      /^fe[89ab]/.test(lower) ||
      lower.startsWith('ff') ||
      lower.startsWith('::ffff:')
    )
  }
  return true
}

/** True only for an http(s) address whose host resolves to public addresses. */
export async function isPublicUrl(link: string): Promise<boolean> {
  if (!URL.canParse(link)) return false
  const url = new URL(link)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (url.username || url.password) return false
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host)) return !isPrivateAddress(host)
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false
  }
  try {
    const found = await lookup(host, { all: true })
    return found.length > 0 && found.every((entry) => !isPrivateAddress(entry.address))
  } catch {
    return false
  }
}

/**
 * Fetches a public page, checking every redirect hop the same way as the first address.
 * Returns null when any hop is not public, or after too many redirects.
 */
export async function fetchPublic(link: string, init: RequestInit, maxHops = 5): Promise<Response | null> {
  let current = link
  for (let hop = 0; hop <= maxHops; hop++) {
    if (!(await isPublicUrl(current))) return null
    const response = await fetch(current, { ...init, redirect: 'manual' })
    if (response.status < 300 || response.status >= 400) return response
    const next = response.headers.get('location')
    await response.body?.cancel().catch(() => undefined)
    if (!next || !URL.canParse(next, current)) return null
    current = new URL(next, current).href
  }
  return null
}

/** Reads a response as text, giving up (null) once it passes `limit` bytes. */
export async function readCapped(response: Response, limit: number): Promise<string | null> {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > limit) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }
  if (!response.body) return ''
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}
