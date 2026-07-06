import DOMPurify from 'dompurify'
import { fetchViaProxy } from './proxy'

export interface ParsedArticle {
  title: string
  /** Raw <link rel=stylesheet> and <style> tags from the source page, with absolute URLs. */
  headHtml: string
  /** Sanitized body HTML from the source page, with all URLs resolved to absolute. */
  bodyHtml: string
  /** Class attribute of the source <body> element, so LCO's body-level CSS selectors match. */
  bodyClass: string
  url: string
}

export class FetchError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message)
    this.name = 'FetchError'
  }
}

function isLocoUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return hostname === 'lostcoastoutpost.com' || hostname === 'www.lostcoastoutpost.com'
  } catch {
    return false
  }
}

export function normalizeLocoUrl(input: string): string {
  const trimmed = input.trim()
  if (!trimmed.startsWith('http')) {
    return `https://lostcoastoutpost.com${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
  }
  return trimmed
}

// Strip scripts, ads, and LCO's own site chrome (we render our own header/footer).
const STRIP_SELECTORS = [
  'script', 'noscript', 'iframe', 'object', 'embed',
  // Ad networks
  '[id*="admiral"]', '[class*="admiral"]',
  '[id*="taboola"]', '[class*="taboola"]',
  '[id*="outbrain"]', '[class*="outbrain"]',
  // LCO's actual Bootstrap-based site chrome (IDs confirmed from live HTML)
  '#full-header-container', '#header-container', '#header',
  '#main-nav', '.navbar',
  '#leaderboard',
  '#sidebar', '#social',
  '#column1', '#column3',
  '#listen-live', '#featuremap-container', '#featuremap',
  '.skyscraper-left', '.skyscraper-right', '.squaread',
  '.reel-vertise', '.recommendations-container',
  '#mc_embed_signup', '#mc_embed_signup_scroll',
  '#translate-container',
  '#bottom-out',
  '#notifications',
  // Largo/WordPress fallbacks (in case LCO ever changes theme)
  '#site-header', '.site-header', '#topbar', '.topbar-wrapper',
  '#site-footer', '.site-footer', '.site-credits',
  '#secondary', '.sidebar', '.widget-area',
  '#wpadminbar',
]

function resolveUrlAttr(el: Element, attr: string, base: string): void {
  const raw = el.getAttribute(attr)
  if (!raw || raw.startsWith('data:') || raw.startsWith('#') || raw.startsWith('javascript:') || raw.startsWith('mailto:')) return
  try { el.setAttribute(attr, new URL(raw, base).href) } catch { /* leave as-is */ }
}

function resolveAllUrls(doc: Document, base: string): void {
  for (const el of doc.querySelectorAll('[href]')) resolveUrlAttr(el, 'href', base)
  for (const el of doc.querySelectorAll('[src]')) resolveUrlAttr(el, 'src', base)
  for (const el of doc.querySelectorAll('[action]')) resolveUrlAttr(el, 'action', base)
  for (const el of doc.querySelectorAll('[data-src]')) resolveUrlAttr(el, 'data-src', base)
  for (const el of doc.querySelectorAll('[srcset]')) {
    const srcset = el.getAttribute('srcset') || ''
    const resolved = srcset.split(',').map((part) => {
      const t = part.trim()
      const sep = t.search(/\s/)
      if (sep === -1) { try { return new URL(t, base).href } catch { return t } }
      const u = t.slice(0, sep); const rest = t.slice(sep)
      try { return new URL(u, base).href + rest } catch { return t }
    }).join(', ')
    el.setAttribute('srcset', resolved)
  }
}

export async function fetchAndParse(rawUrl: string): Promise<ParsedArticle> {
  const url = normalizeLocoUrl(rawUrl)

  if (!isLocoUrl(url)) {
    throw new FetchError('Only Lost Coast Outpost URLs are supported.')
  }

  let html: string
  try {
    html = await fetchViaProxy(url)
  } catch (err) {
    throw new FetchError(err instanceof Error ? err.message : 'Failed to fetch the page.')
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  const title = doc.title?.trim() || 'Lost Coast Outpost'
  const bodyClass = doc.body?.getAttribute('class') || ''

  // 1. Resolve all relative URLs to absolute so images/links/CSS work when injected.
  resolveAllUrls(doc, url)

  // 2. Remove scripts and known ad-network injections. Nothing else.
  for (const selector of STRIP_SELECTORS) {
    doc.querySelectorAll(selector).forEach((el) => el.remove())
  }

  // 3. Extract head CSS — stylesheet links and inline styles, URLs already absolute.
  const headParts: string[] = []
  for (const el of Array.from(doc.head.children)) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'style') {
      headParts.push(el.outerHTML)
    } else if (tag === 'link' && (el.getAttribute('rel') === 'stylesheet' || el.getAttribute('rel') === 'preload')) {
      headParts.push(el.outerHTML)
    }
  }
  const headHtml = headParts.join('\n')

  // 4. Sanitize body — keep everything, just block script execution as a safety net.
  const bodyHtml = DOMPurify.sanitize(doc.body.innerHTML, {
    ADD_TAGS: [
      'nav', 'header', 'footer', 'main', 'section', 'article', 'aside',
      'figure', 'figcaption', 'picture', 'source',
      'details', 'summary',
      'svg', 'path', 'circle', 'rect', 'g', 'use', 'defs', 'symbol', 'polyline', 'line', 'polygon',
    ],
    ADD_ATTR: [
      'id', 'style',
      'viewBox', 'xmlns', 'fill', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width',
      'd', 'cx', 'cy', 'r', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'transform',
      'aria-label', 'aria-hidden', 'aria-expanded', 'aria-controls', 'aria-describedby', 'aria-live',
      'role', 'colspan', 'rowspan', 'width', 'height', 'align',
      'type', 'name', 'value', 'placeholder',
      'data-src', 'data-srcset', 'data-lazy', 'data-id',
    ],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script', 'noscript', 'iframe', 'object', 'embed'],
    KEEP_CONTENT: true,
    WHOLE_DOCUMENT: false,
    FORCE_BODY: false,
  })

  return { title, headHtml, bodyHtml, bodyClass, url }
}
