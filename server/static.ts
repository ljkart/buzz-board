import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { ServerResponse } from 'node:http'

// The built pages, served by the same local server. The desktop app sets this; `npm run dev` leaves it to Vite.
const ROOT = process.env.BUZZ_BOARD_STATIC ? path.resolve(process.env.BUZZ_BOARD_STATIC) : null

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json',
}

export const servesPages = ROOT !== null

/** The file a page address points to, or null when it would leave the folder of built pages. */
export function pageFile(root: string, pathname: string): string | null {
  let wanted: string
  try {
    wanted = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const file = path.resolve(root, `.${path.posix.normalize(`/${wanted}`)}`)
  return file === root || file.startsWith(root + path.sep) ? file : null
}

/** Answers a page request from the built files. Any address that is not a file gets the app's one page. */
export async function sendPage(pathname: string, response: ServerResponse): Promise<void> {
  if (!ROOT) return
  const index = path.join(ROOT, 'index.html')
  const asked = pageFile(ROOT, pathname)
  const file = asked && path.extname(asked) ? asked : index
  const send = (body: Buffer, name: string) => {
    const hashed = name.includes(`${path.sep}assets${path.sep}`)
    response.writeHead(200, {
      'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream',
      // Built assets carry a hash in their name and never change. The page itself is always asked for again.
      'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    })
    response.end(body)
  }
  try {
    send(await readFile(file), file)
  } catch {
    if (file !== index && !path.extname(file)) {
      try {
        return send(await readFile(index), index)
      } catch {
        // Falls through to the plain answer below.
      }
    }
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(file === index ? 'The app has not been built. Run: npm run build' : 'Not found')
  }
}
