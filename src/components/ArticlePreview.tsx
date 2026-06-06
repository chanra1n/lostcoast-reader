import { useEffect, useMemo, useState } from 'react'
import type { FeedItem } from '../utils/parseFeed'
import { fetchPreview } from '../utils/fetchPreview'
import { getBadgeMeta } from '../utils/badgeMeta'
import styles from './ArticlePreview.module.css'

interface ArticlePreviewProps {
  item: FeedItem | null
  onOpen: (url: string) => void
}

const previewCache = new Map<string, {
  title: string
  byline: string | null
  publishedTime: string | null
  excerpt: string | null
  previewText: string
  leadImageUrl: string | null
}>()

function renderBadge(type: string) {
  const { label, icon } = getBadgeMeta(type)

  return (
    <span className={styles.badge}>
      <i className={icon} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

function actionLabel(type: string | null): string {
  if (type === 'Poll') return 'View poll'
  if (type === 'On Air') return 'Open segment'
  if (type === 'Nature') return 'View entry'
  if (type === 'Booked') return 'View booking'
  return 'Read article'
}

export function ArticlePreview({ item, onOpen }: ArticlePreviewProps) {
  const [loading, setLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewBody, setPreviewBody] = useState<{
    title: string
    byline: string | null
    publishedTime: string | null
    excerpt: string | null
    previewText: string
    leadImageUrl: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false

    if (!item) {
      setPreviewBody(null)
      setPreviewError(null)
      setLoading(false)
      return
    }
    setPreviewError(null)

    const cached = previewCache.get(item.url)
    if (cached) {
      setPreviewBody(cached)
      setLoading(false)
      return
    }

    setLoading(true)
    setPreviewBody(null)

    fetchPreview(item.url)
      .then((data) => {
        if (cancelled) return
        previewCache.set(item.url, data)
        setPreviewBody(data)
      })
      .catch(() => {
        if (cancelled) return
        setPreviewError('Preview unavailable right now.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [item])

  const paragraphs = useMemo(() => {
    if (!previewBody?.previewText) return []
    return previewBody.previewText.split(/\n\n+/).slice(0, 8)
  }, [previewBody])

  const panelClassName = [
    styles.panel,
    !item ? styles.panelEmpty : '',
    item ? styles.panelActive : '',
  ].filter(Boolean).join(' ')

  const innerClassName = [
    styles.inner,
    item && (previewBody || previewError) ? styles.innerPopulated : '',
  ].filter(Boolean).join(' ')

  return (
    <div className={panelClassName}>
      {!item && (
        <div className={styles.placeholder}>
          <span className={styles.placeholderIcon} aria-hidden="true">
            <i className="ri-file-list-3-line" aria-hidden="true" />
          </span>
          <h3 className={styles.placeholderTitle}>Content<br />Preview</h3>
        </div>
      )}

      {item && (
        <div className={innerClassName}>
          {previewBody?.leadImageUrl && (
            <div className={styles.mediaWrap}>
              <img className={styles.media} src={previewBody.leadImageUrl} alt="Article preview" />
            </div>
          )}

          <div className={styles.content}>
            <div className={styles.meta}>
              {item.type && (
                renderBadge(item.type)
              )}
              {item.date && (
                <span className={styles.date}>{item.date}</span>
              )}
            </div>

            <h3 className={styles.title}>{previewBody?.title ?? item.title}</h3>

            {(previewBody?.byline || previewBody?.publishedTime) && (
              <p className={styles.byline}>
                {previewBody?.byline ?? ''}
                {previewBody?.byline && previewBody?.publishedTime ? ' · ' : ''}
                {previewBody?.publishedTime ?? ''}
              </p>
            )}

            <div className={styles.body}>
              {loading && <p className={styles.loading}>Loading preview…</p>}
              {!loading && previewError && <p className={styles.error}>{previewError}</p>}
              {!loading && !previewError && previewBody?.excerpt && (
                <p className={styles.excerpt}>{previewBody.excerpt}</p>
              )}
              {!loading && !previewError && paragraphs.map((p, idx) => (
                <p key={`${item.url}-${idx}`}>{p}</p>
              ))}
            </div>
          </div>

          <div className={styles.fadeCta}>
            <button className={styles.cta} onClick={() => onOpen(item.url)}>
              <span>{actionLabel(item.type)}</span>
              <i className={`ri-arrow-right-line ${styles.ctaIcon}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
