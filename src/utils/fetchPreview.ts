import { Readability } from '@mozilla/readability'
import { fetchViaProxy } from './proxy'

export interface ArticlePreviewData {
  title: string
  byline: string | null
  publishedTime: string | null
  excerpt: string | null
  previewText: string
  leadPreviewText: string
  leadImageUrl: string | null
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim()
}

function titleTokens(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .map((token) => token.trim())
    .filter((token) => token.length > 2)
}

function hasStrongTitleOverlap(candidate: string, title: string): boolean {
  const cand = titleTokens(candidate)
  const base = titleTokens(title)
  if (cand.length === 0 || base.length === 0) return false

  const baseSet = new Set(base)
  const overlap = cand.filter((tok) => baseSet.has(tok)).length
  const ratioCandidate = overlap / cand.length
  const ratioBase = overlap / base.length

  return ratioCandidate >= 0.62 || ratioBase >= 0.62 || overlap >= 7
}

function isLikelyMetaHeading(text: string): boolean {
  return (
    text.includes('@') ||
    text.includes('today') ||
    text.includes('friday') ||
    text.includes('monday') ||
    text.includes('tuesday') ||
    text.includes('wednesday') ||
    text.includes('thursday') ||
    text.includes('saturday') ||
    text.includes('sunday') ||
    text.includes('author') ||
    text.includes('category') ||
    text.includes('public safety') ||
    text.includes('environment') ||
    text.includes('tribes')
  )
}

function removeLeadingDupes(container: HTMLElement, articleTitle: string): void {
  const normalizedTitle = normalizeText(articleTitle)
  const children = Array.from(container.children)

  const isDuplicateTitle = (text: string): boolean => (
    text === normalizedTitle ||
    normalizedTitle.includes(text) ||
    text.includes(normalizedTitle) ||
    hasStrongTitleOverlap(text, normalizedTitle)
  )

  for (const el of children) {
    const raw = (el.textContent || '').trim()
    if (!raw) {
      el.remove()
      continue
    }

    const tag = el.tagName.toLowerCase()
    const text = normalizeText(raw)
    const isHeadline = /^h[1-6]$/.test(tag)

    if (isHeadline && (isDuplicateTitle(text) || isLikelyMetaHeading(text))) {
      el.remove()
      continue
    }

    break
  }
}

function extractLeadImage(doc: Document, articleContent: string): string | null {
  const og = doc.querySelector('meta[property="og:image"]')?.getAttribute('content')
  if (og?.trim()) return og.trim()

  const temp = document.createElement('div')
  temp.innerHTML = articleContent
  const firstImg = temp.querySelector('img')?.getAttribute('src')
  return firstImg?.trim() || null
}

function extractPreviewText(articleContent: string, articleTitle: string): string {
  const temp = document.createElement('div')
  temp.innerHTML = articleContent

  removeLeadingDupes(temp, articleTitle)

  const paragraphs = Array.from(temp.querySelectorAll('p'))
    .map((p) => p.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .filter((p) => p.length > 0)
    .filter((p) => !/^#{3,}$/.test(p))
    .filter((p) => !hasStrongTitleOverlap(p, articleTitle))

  if (paragraphs.length === 0) {
    return (temp.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 800)
  }

  return paragraphs.slice(0, 6).join('\n\n')
}

// Legacy extraction path used by Latest Highlight before preview cleanup was added.
function extractPreviewTextLegacy(articleContent: string): string {
  const temp = document.createElement('div')
  temp.innerHTML = articleContent

  const paragraphs = Array.from(temp.querySelectorAll('p'))
    .map((p) => p.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .filter((p) => p.length > 0)

  if (paragraphs.length === 0) {
    return (temp.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 800)
  }

  return paragraphs.slice(0, 6).join('\n\n')
}

export async function fetchPreview(rawUrl: string): Promise<ArticlePreviewData> {
  const html = await fetchViaProxy(rawUrl)
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const legacyDoc = parser.parseFromString(html, 'text/html')

  const base = doc.createElement('base')
  base.href = rawUrl
  doc.head.prepend(base)

  const legacyBase = legacyDoc.createElement('base')
  legacyBase.href = rawUrl
  legacyDoc.head.prepend(legacyBase)

  const legacyReader = new Readability(legacyDoc, {
    charThreshold: 80,
    keepClasses: false,
  })

  const legacyArticle = legacyReader.parse()

  // Mirror article-mode cleanup so preview extraction doesn't include rail/nav noise.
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
  for (const selector of noiseSelectors) {
    doc.querySelectorAll(selector).forEach((el) => el.remove())
  }

  const reader = new Readability(doc, {
    charThreshold: 100,
    keepClasses: false,
  })

  const article = reader.parse()
  if (!article) {
    throw new Error('Unable to prepare preview for this page.')
  }

  return {
    title: article.title,
    byline: article.byline,
    publishedTime: article.publishedTime,
    excerpt: article.excerpt,
    previewText: extractPreviewText(article.content, article.title),
    leadPreviewText: legacyArticle ? extractPreviewTextLegacy(legacyArticle.content) : extractPreviewTextLegacy(article.content),
    leadImageUrl: extractLeadImage(doc, article.content),
  }
}
