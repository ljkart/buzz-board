/** The parts of a request the local API looks at before doing anything. */
export interface RequestFacts {
  method: string
  host: string
  origin?: string
  secFetchSite?: string
  contentType?: string
}

const isLocal = (host: string) => {
  const name = host.replace(/:\d+$/, '')
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]'
}

/**
 * Only pages served from this computer may talk to the server.
 * - A local Host header stops a foreign domain that was pointed at 127.0.0.1 (DNS rebinding).
 * - A local Origin, when the browser sends one, stops scripts on other sites.
 * - Sec-Fetch-Site stops another site's plain image or link from triggering a request at all.
 * - Changes must be JSON, which a cross-site form cannot send.
 * Returns null when the request may go ahead.
 */
export function refusal(request: RequestFacts): { status: number; error: string } | null {
  if (!isLocal(request.host)) return { status: 403, error: 'Local requests only' }
  if (request.origin !== undefined) {
    if (!URL.canParse(request.origin) || !isLocal(new URL(request.origin).host)) {
      return { status: 403, error: 'Local requests only' }
    }
  }
  if (request.secFetchSite === 'cross-site' || request.secFetchSite === 'same-site') {
    return { status: 403, error: 'Local requests only' }
  }
  if (request.method !== 'GET') {
    const type = (request.contentType ?? '').split(';')[0].trim().toLowerCase()
    if (type !== 'application/json') return { status: 415, error: 'JSON only' }
  }
  return null
}
