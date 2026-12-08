import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import type { Article } from './db.ts'
import { fetchPublic, readCapped } from './net.ts'

const SKIP = /(youtube\.com|youtu\.be|spotify\.com|instagram\.com|tiktok\.com|github\.com|\.(png|jpe?g|gif|pdf|mp4)(\?|$))/i

export const isArticleLink = (url: string) => /^https?:\/\//.test(url) && URL.canParse(url) && !SKIP.test(url)

/** The site a link points at, for display. Never throws, whatever the link looks like. */
export const siteOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : '')

const BLOCKS = new Set(
  'P DIV SECTION ARTICLE MAIN HEADER FOOTER ASIDE UL OL LI DL DT DD BLOCKQUOTE H1 H2 H3 H4 H5 H6 PRE TABLE TBODY THEAD TR TD TH FIGURE FIGCAPTION HR BR'.split(
    ' ',
  ),
)
const BLOCK_SELECTOR = [...BLOCKS].join(',').toLowerCase()

interface Node {
  nodeType: number
  textContent: string | null
  tagName?: string
  childNodes?: ArrayLike<Node>
  querySelector?: (selector: string) => unknown
}

/**
 * Turns the reader-mode HTML into text blocks, one per paragraph.
 * A block starting "## " is a subheading, "- " a list item and "> " a quotation; anything else is a paragraph.
 */
function toBlocks(root: Node): string[] {
  const blocks: string[] = []
  const emit = (text: string, mark: string) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (clean) blocks.push(mark + clean)
  }
  const walk = (node: Node, mark: string) => {
    const tag = node.tagName ?? ''
    if (tag === 'FIGCAPTION' || tag === 'TABLE' || tag === 'PRE') return
    const own = /^H[1-6]$/.test(tag) ? '## ' : tag === 'LI' ? '- ' : tag === 'BLOCKQUOTE' ? '> ' : mark
    // An element with no blocks inside it is one paragraph.
    // A heading or paragraph is always one block, even when a page breaks its lines with extra markup.
    if (own === '## ' || tag === 'P' || !node.querySelector?.(BLOCK_SELECTOR)) return emit(node.textContent ?? '', own)
    let loose = ''
    const flush = () => {
      emit(loose, own === '- ' ? '- ' : own === '> ' ? '> ' : '')
      loose = ''
    }
    for (const child of Array.from(node.childNodes ?? [])) {
      const isElement = child.nodeType === 1
      if (isElement && (BLOCKS.has(child.tagName ?? '') || child.querySelector?.(BLOCK_SELECTOR))) {
        flush()
        if (child.tagName !== 'BR' && child.tagName !== 'HR') walk(child, own === '> ' ? '> ' : '')
      } else {
        loose += child.textContent ?? ''
      }
    }
    flush()
  }
  walk(root, '')
  // A subheading with nothing under it is dropped.
  return blocks.filter((block, i) => !block.startsWith('## ') || (i + 1 < blocks.length && !blocks[i + 1].startsWith('## ')))
}

/** Fetches a linked page and keeps its readable text, the way a browser's reader mode does. */
export async function fetchArticle(url: string): Promise<Article | null> {
  try {
    // Only public pages are fetched, on every redirect hop, and never more than 3 MB of one.
    const response = await fetchPublic(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; personal-reader/0.1)', accept: 'text/html' },
    })
    if (!response) return null
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('html')) {
      await response.body?.cancel().catch(() => undefined)
      return null
    }
    const html = await readCapped(response, 3_000_000)
    if (html === null) return null
    const { document } = parseHTML(html)
    const meta = (name: string) =>
      document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content') ?? null
    const image = meta('og:image')
    const parsed = new Readability(document as never).parse()
    if (!parsed?.textContent) return null

    const title = (parsed.title ?? '').trim()
    let paragraphs: string[] = []
    if (parsed.content) {
      const { document: readable } = parseHTML(`<html><body><div id="readable">${parsed.content}</div></body></html>`)
      const root = readable.querySelector('#readable')
      if (root) paragraphs = toBlocks(root as unknown as Node)
    }
    // The page's own title is already shown above the text.
    if (paragraphs[0] === `## ${title}`) paragraphs.shift()
    if (paragraphs.length < 3) {
      paragraphs = parsed.textContent
        .split(/\n+/)
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 40)
    }
    const words = paragraphs.join(' ').split(' ').length
    // A paywall or cookie wall leaves only a stub; that is not worth showing as the article.
    if (words < 120) return null

    return {
      url: response.url || url,
      title: title || siteOf(url),
      publisher: (parsed.siteName ?? meta('og:site_name') ?? siteOf(url)).trim(),
      paragraphs,
      image: image && /^https?:\/\//.test(image) ? image : null,
      minutes: Math.max(1, Math.round(words / 200)),
    }
  } catch {
    return null
  }
}
