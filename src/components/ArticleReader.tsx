import { useEffect, useMemo, useRef, useState } from 'react'
import type { ParsedArticle } from '../utils/fetchArticle'
import styles from './ArticleReader.module.css'

interface ArticleReaderProps {
  article: ParsedArticle
  onBack: () => void
}

interface HeroImage {
  src: string
  alt: string
}

interface ArticleMetaFallback {
  byline: string | null
  published: string | null
  category: string | null
}

interface KnownMeta {
  byline: string | null
  published: string | null
  category: string | null
}

function formatDate(raw: string | null): string | null {
  if (!raw) return null
  try {
    return new Date(raw).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  } catch {
    return raw
  }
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
    .map((t) => t.trim())
    .filter((t) => t.length > 2)
}

function hasStrongTitleOverlap(candidate: string, title: string): boolean {
  const cand = titleTokens(candidate)
  const base = titleTokens(title)
  if (cand.length === 0 || base.length === 0) return false

  const baseSet = new Set(base)
  const overlap = cand.filter((tok) => baseSet.has(tok)).length
  const ratioCandidate = overlap / cand.length
  const ratioBase = overlap / base.length

  // Catch near-duplicate headline variants with prefixes like (PHOTOS), UPDATED, etc.
  return ratioCandidate >= 0.62 || ratioBase >= 0.62 || overlap >= 7
}

function sanitizeDisplayTitle(title: string): string {
  return title
    .replace(/^\s*#{2,}\s*/g, '')
    .replace(/\s*#{2,}\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function sanitizeExcerpt(excerpt: string | null | undefined): string | null {
  if (!excerpt) return null

  const cleaned = excerpt
    .replace(/\s*#{2,}\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return cleaned.length > 0 ? cleaned : null
}

function normalizeMeridiem(value: string | null): string | null {
  if (!value) return null

  return value
    .replace(/\ba\s*\.?\s*m\s*\.?/gi, 'AM')
    .replace(/\bp\s*\.?\s*m\s*\.?/gi, 'PM')
}

function isLikelyImageUrl(value: string): boolean {
  return /\.(avif|webp|jpe?g|png|gif)(\?|#|$)/i.test(value)
}

function resolveUrl(value: string | null | undefined, baseUrl: string): string | null {
  if (!value) return null
  try {
    return new URL(value, baseUrl).toString()
  } catch {
    return null
  }
}

function pickLargestSrcset(srcset: string, baseUrl: string): string | null {
  const candidates = srcset
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [urlPart, descriptor] = part.split(/\s+/)
      const widthMatch = descriptor?.match(/(\d+)w/i)
      return {
        url: resolveUrl(urlPart, baseUrl),
        score: widthMatch ? Number(widthMatch[1]) : 0,
      }
    })
    .filter((c): c is { url: string; score: number } => Boolean(c.url))

  if (candidates.length === 0) return null
  candidates.sort((a, b) => b.score - a.score)
  return candidates[0].url
}

function extractHeroImage(doc: Document, articleUrl: string, fallbackTitle: string): HeroImage | null {
  const firstImg = doc.querySelector('img')
  if (!firstImg) return null

  const anchorHref = resolveUrl(firstImg.closest('a')?.getAttribute('href'), articleUrl)
  const srcsetUrl = pickLargestSrcset(firstImg.getAttribute('srcset') ?? '', articleUrl)
  const imgSrc = resolveUrl(firstImg.getAttribute('src'), articleUrl)

  const preferred = [anchorHref, srcsetUrl, imgSrc].find((candidate) => {
    if (!candidate) return false
    return isLikelyImageUrl(candidate)
  })

  if (!preferred) return null

  return {
    src: preferred,
    alt: firstImg.getAttribute('alt') || fallbackTitle,
  }
}

function removeLeadingDupes(container: HTMLElement, articleTitle: string): void {
  const normalizedTitle = normalizeText(articleTitle)
  const children = Array.from(container.children)

  const isMetaHeading = (text: string): boolean => {
    // Common byline/date/category patterns in source content.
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

  const isDuplicateTitle = (text: string): boolean => (
    text === normalizedTitle ||
    normalizedTitle.includes(text) ||
    text.includes(normalizedTitle) ||
    hasStrongTitleOverlap(text, normalizedTitle)
  )

  for (const el of children) {
    if (!el.textContent?.trim()) {
      el.remove()
      continue
    }

    const tag = el.tagName.toLowerCase()
    const text = normalizeText(el.textContent || '')
    const isHeadline = /^h[1-6]$/.test(tag)
    const isTitleDuplicate = isHeadline && isDuplicateTitle(text)
    const isMetaLine = isHeadline && isMetaHeading(text)

    if (isTitleDuplicate || isMetaLine) {
      el.remove()
      continue
    }

    // Stop after the first substantive non-duplicate block.
    break
  }

  // Some pages place a duplicate title after an H6 metadata line; remove the first top duplicate heading explicitly.
  const topChildren = Array.from(container.children)
  for (let i = 0; i < Math.min(topChildren.length, 8); i += 1) {
    const el = topChildren[i] as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (!/^h[1-4]$/.test(tag)) continue

    const text = normalizeText(el.textContent || '')
    if (!isDuplicateTitle(text)) continue

    const next = el.nextElementSibling
    el.remove()

    // Clean up an empty spacer paragraph commonly left behind.
    if (next && next.tagName.toLowerCase() === 'p' && !next.textContent?.trim()) {
      next.remove()
    }
    break
  }
}

function removeTopDuplicateHeroImage(container: HTMLElement, heroSrc: string | null, articleUrl: string): void {
  if (!heroSrc) return

  const topImg = container.querySelector('img')
  if (!topImg) return

  const resolvedTop = resolveUrl(topImg.getAttribute('src'), articleUrl)
  const resolvedAnchor = resolveUrl(topImg.closest('a')?.getAttribute('href'), articleUrl)
  const sameImage = resolvedTop === heroSrc || resolvedAnchor === heroSrc

  if (!sameImage) return

  let removable: HTMLElement = topImg
  if (topImg.closest('figure')) {
    removable = topImg.closest('figure') as HTMLElement
  } else if (topImg.closest('a') && topImg.closest('a')?.parentElement === container) {
    removable = topImg.closest('a') as HTMLElement
  } else if (topImg.parentElement?.tagName.toLowerCase() === 'p' && topImg.parentElement.parentElement === container) {
    removable = topImg.parentElement
  }

  removable.remove()
}

function isMarkerParagraph(el: Element): boolean {
  if (el.tagName.toLowerCase() !== 'p') return false
  const text = (el.textContent || '').trim()
  return /^#{3,}$/.test(text)
}

function looksLikeEditorialNote(text: string): boolean {
  const t = text.toLowerCase().trim()
  return (
    t.startsWith('correction:') ||
    t.startsWith('update:') ||
    t.startsWith('editor\'s note:') ||
    t.startsWith('editors\' note:') ||
    t.startsWith('note:') ||
    t.startsWith('clarification:')
  )
}

function convertMarkerNotes(
  container: HTMLElement,
  classes: { note: string; noteCorrection: string; noteLabel: string },
): void {
  const children = Array.from(container.children)

  for (let i = 0; i < children.length; i += 1) {
    const current = children[i]
    if (!isMarkerParagraph(current)) continue

    const next = children[i + 1] as HTMLElement | undefined
    current.remove()

    if (!next) continue
    const nextText = (next.textContent || '').trim()
    if (!nextText || !looksLikeEditorialNote(nextText)) continue

    const note = document.createElement('aside')
    note.className = `${classes.note} ${classes.noteCorrection}`

    const label = document.createElement('div')
    label.className = classes.noteLabel
    label.textContent = 'Editor Note'
    note.appendChild(label)

    note.appendChild(next.cloneNode(true))
    next.replaceWith(note)
  }
}

function extractTopMetaFallback(rawContent: string): ArticleMetaFallback {
  try {
    const doc = new DOMParser().parseFromString(rawContent, 'text/html')
    const candidates = Array.from(doc.querySelectorAll('h6, h5, h4, p')).slice(0, 20)
    const topMetaEl = candidates.find((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
      return text.includes('@') && text.includes('/')
    }) ?? null

    if (!topMetaEl) {
      return { byline: null, published: null, category: null }
    }

    const authorLink = topMetaEl.querySelector('a[href*="/author/"]')
    const categoryLink = topMetaEl.querySelector('a[href*="/categories/"]')
    const topText = (topMetaEl.textContent || '').replace(/\s+/g, ' ').trim()
    const parts = topText.split('/').map((p) => p.trim()).filter(Boolean)

    let byline: string | null = (authorLink?.textContent || '').trim() || null
    let published: string | null = null
    let category: string | null = (categoryLink?.textContent || '').trim() || null

    for (const part of parts) {
      const lower = part.toLowerCase()
      if (!byline && /^[a-z][a-z .'-]{2,}$/i.test(part) && !lower.includes('@')) {
        byline = part
        continue
      }
      if (!published && lower.includes('@')) {
        published = part
        continue
      }
      if (!category && /^[a-z][a-z -]{2,}$/i.test(part) && !lower.includes('@') && !lower.includes('today') && !lower.includes('monday') && !lower.includes('tuesday') && !lower.includes('wednesday') && !lower.includes('thursday') && !lower.includes('friday') && !lower.includes('saturday') && !lower.includes('sunday')) {
        category = part
      }
    }

    return { byline, published, category }
  } catch {
    return { byline: null, published: null, category: null }
  }
}

function removeRedundantTopMetaBlocks(container: HTMLElement, knownMeta: KnownMeta): void {
  const bylineNorm = normalizeText(knownMeta.byline ?? '')
  const publishedNorm = normalizeText(knownMeta.published ?? '')
  const categoryNorm = normalizeText(knownMeta.category ?? '')

  // Only inspect the top region where duplicated source metadata typically appears.
  const candidates = Array.from(container.querySelectorAll('h6, h5, p')).slice(0, 28)

  for (const el of candidates) {
    const textRaw = (el.textContent || '').replace(/\s+/g, ' ').trim()
    if (!textRaw) continue

    const text = normalizeText(textRaw)
    const hasAuthorLink = Boolean(el.querySelector('a[href*="/author/"]'))
    const hasCategoryLink = Boolean(el.querySelector('a[href*="/categories/"]'))

    const hasSlashMetaShape = textRaw.includes('/')
    const hasTimeMarker = /@\s*\d{1,2}:\d{2}/i.test(textRaw) || text.includes('today') || text.includes('yesterday')
    const referencesKnownByline = Boolean(bylineNorm) && text.includes(bylineNorm)
    const referencesKnownPublished = Boolean(publishedNorm) && text.includes(publishedNorm)
    const referencesKnownCategory = Boolean(categoryNorm) && text.includes(categoryNorm)

    const looksLikeRedundantMeta =
      (hasAuthorLink && hasSlashMetaShape && (hasCategoryLink || hasTimeMarker)) ||
      (hasSlashMetaShape && hasTimeMarker && (referencesKnownByline || referencesKnownCategory)) ||
      (referencesKnownByline && referencesKnownPublished)

    if (!looksLikeRedundantMeta) continue

    const parent = el.parentElement
    el.remove()

    // Remove empty wrappers left by source markup after stripping the metadata line.
    if (parent && parent !== container && parent.childElementCount === 0 && !(parent.textContent || '').trim()) {
      parent.remove()
    }
  }
}

export function ArticleReader({ article, onBack }: ArticleReaderProps) {
  const date = formatDate(article.publishedTime)
  const displayTitle = sanitizeDisplayTitle(article.title)
  const displayExcerpt = sanitizeExcerpt(article.excerpt)
  const heroRef = useRef<HTMLElement | null>(null)
  const [showCompactBanner, setShowCompactBanner] = useState(false)

  const processed = useMemo(() => {
    try {
      const originalDoc = new DOMParser().parseFromString(article.content, 'text/html')
      const heroImage = extractHeroImage(originalDoc, article.url, displayTitle)
      const fallbackMeta = extractTopMetaFallback(article.content)
      const knownMeta: KnownMeta = {
        byline: article.byline || fallbackMeta.byline,
        published: date || fallbackMeta.published,
        category: fallbackMeta.category,
      }

      const cleanedDoc = new DOMParser().parseFromString(article.content, 'text/html')
      removeLeadingDupes(cleanedDoc.body, displayTitle)
      removeTopDuplicateHeroImage(cleanedDoc.body, heroImage?.src ?? null, article.url)
      convertMarkerNotes(cleanedDoc.body, {
        note: styles.editorNote,
        noteCorrection: styles.editorNoteCorrection,
        noteLabel: styles.editorNoteLabel,
      })
      removeRedundantTopMetaBlocks(cleanedDoc.body, knownMeta)

      const text = (cleanedDoc.body.textContent || '').trim()
      const words = text ? text.split(/\s+/).length : 0
      const minutes = Math.max(1, Math.round(words / 220))

      return {
        heroImage,
        content: cleanedDoc.body.innerHTML,
        stats: { words, minutes },
        fallbackMeta,
      }
    } catch {
      return {
        heroImage: null,
        content: article.content,
        stats: { words: 0, minutes: 1 },
        fallbackMeta: { byline: null, published: null, category: null },
      }
    }
  }, [article.content, article.url, displayTitle])

  const displayByline = article.byline || processed.fallbackMeta.byline
  const displayPublished = normalizeMeridiem(date || processed.fallbackMeta.published)
  const displayCategory = processed.fallbackMeta.category
  const heroKicker = [displayByline, displayPublished].filter(Boolean).join(', ')

  useEffect(() => {
    const heroEl = heroRef.current
    if (!heroEl) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowCompactBanner(!entry.isIntersecting)
      },
      {
        threshold: 0.08,
      },
    )

    observer.observe(heroEl)
    return () => observer.disconnect()
  }, [])

  return (
    <article className={styles.article}>
      <button className={styles.back} onClick={onBack} aria-label="Back to feed">
        <i className="ri-arrow-left-line" aria-hidden="true" />
        <span>Back to feed</span>
      </button>

      <div
        className={`${styles.compactBanner} ${showCompactBanner ? styles.compactBannerVisible : ''}`}
        style={processed.heroImage
          ? {
              backgroundImage: `linear-gradient(to right, rgba(8,8,8,0.7), rgba(8,8,8,0.52)), url(${processed.heroImage.src})`,
            }
          : undefined}
      >
        <span className={styles.compactTitle}>{displayTitle}</span>
      </div>

      <header ref={heroRef} className={styles.heroFrame}>
        <div className={`${styles.heroMedia} ${processed.heroImage ? styles.heroWithImage : styles.heroNoImage}`}>
          {processed.heroImage && <img className={styles.heroImage} src={processed.heroImage.src} alt={processed.heroImage.alt} />}
          <div className={styles.heroScrim} />
        </div>

        <div className={styles.heroTextWrap}>
          <div className={styles.heroContent}>
            {heroKicker && (
              <span className={styles.siteName}>{heroKicker}</span>
            )}
            <h1 className={styles.title}>{displayTitle}</h1>
            {displayExcerpt && (
              <p className={styles.excerpt}>{displayExcerpt}</p>
            )}
          </div>
        </div>
      </header>

      <div className={styles.readingShell}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarCard}>
            <h2 className={styles.sidebarTitle}>Article Info</h2>

            <dl className={styles.metaList}>
              {displayByline && (
                <div className={styles.metaRow}>
                  <dt>By</dt>
                  <dd>{displayByline}</dd>
                </div>
              )}
              {displayPublished && (
                <div className={styles.metaRow}>
                  <dt>Published</dt>
                  <dd>{displayPublished}</dd>
                </div>
              )}
              {displayCategory && (
                <div className={styles.metaRow}>
                  <dt>Section</dt>
                  <dd>{displayCategory}</dd>
                </div>
              )}
              <div className={styles.metaRow}>
                <dt>Reading Time</dt>
                <dd>{processed.stats.minutes} min</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>Word Count</dt>
                <dd>{processed.stats.words.toLocaleString()}</dd>
              </div>
            </dl>

            <a
              className={styles.sourceLink}
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>View original</span>
              <i className="ri-external-link-line" aria-hidden="true" />
            </a>
          </div>
        </aside>

        <section className={styles.storyCol}>
          <div
            className={styles.body}
            /* eslint-disable-next-line react/no-danger */
            dangerouslySetInnerHTML={{ __html: processed.content }}
          />
        </section>
      </div>
    </article>
  )
}
