import { Readability } from '@mozilla/readability'
import DOMPurify from 'dompurify'
import { fetchViaProxy } from './proxy'

export interface ParsedArticle {
  title: string
  byline: string | null
  publishedTime: string | null
  content: string
  excerpt: string | null
  siteName: string | null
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
    // Treat bare paths like /2026/jun/5/slug/ as full URLs
    return `https://lostcoastoutpost.com${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
  }
  return trimmed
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

  // Parse HTML with DOMParser so Readability can work on it
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  // Set base so relative URLs resolve correctly
  const base = doc.createElement('base')
  base.href = url
  doc.head.prepend(base)

  // Remove known noise before Readability runs
  const noiseSelectors = [
    '.ad',
    '[class*="ad-"]',
    '[id*="admiral"]',
    '[class*="admiral"]',
    '.share',
    '#share',
    '[class*="share"]',
    '.sidebar',
    '#sidebar',
    '.lately',
    '.nav',
    'nav',
    'header',
    'footer',
    '.footer',
    '.header',
    '[class*="newsletter"]',
    '[class*="subscribe"]',
    'script',
    'style',
    'iframe',
    'object',
    'embed',
  ]
  for (const sel of noiseSelectors) {
    doc.querySelectorAll(sel).forEach((el) => el.remove())
  }

  const reader = new Readability(doc, {
    charThreshold: 100,
    keepClasses: false,
  })

  const article = reader.parse()
  if (!article) {
    throw new FetchError('Could not extract article content from this page.')
  }

  // Sanitize the extracted HTML — allow images and links but strip scripts/events
  const clean = DOMPurify.sanitize(article.content, {
    ALLOWED_TAGS: [
      'p', 'br', 'b', 'strong', 'i', 'em', 'u', 'a', 'img',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li', 'blockquote', 'figure', 'figcaption',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'target', 'rel'],
    ALLOW_DATA_ATTR: false,
    FORCE_BODY: true,
  })

  return {
    title: article.title,
    byline: article.byline,
    publishedTime: article.publishedTime,
    content: clean,
    excerpt: article.excerpt,
    siteName: article.siteName,
    url,
  }
}
