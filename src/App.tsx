import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Header } from './components/Header'
import { Footer } from './components/Footer'
import { FeedView, type WingKey } from './components/FeedView'
import { ArticleReader } from './components/ArticleReader'
import { useArticle } from './hooks/useArticle'
import { useFeed } from './hooks/useFeed'
import { normalizeLocoUrl } from './utils/fetchArticle'
import styles from './App.module.css'

const WINGS: WingKey[] = ['feed', 'watch', 'events', 'media', 'records', 'market', 'communities', 'browse']

function normalizeBasePath(base: string): string {
  const cleaned = base.trim()
  if (!cleaned || cleaned === '/') return ''
  return cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned
}

function toWing(value: string | null): WingKey {
  if (!value) return 'feed'
  if (value === 'alerts') return 'watch'
  if (value === 'calendar') return 'events'
  return WINGS.includes(value as WingKey) ? (value as WingKey) : 'feed'
}

function looksLikeLocoArticlePath(path: string): boolean {
  return path !== '/' && !/^\/index\.html$/i.test(path)
}

function stripBase(pathname: string, basePath: string): string {
  if (!basePath) return pathname || '/'
  if (pathname === basePath) return '/'
  if (pathname.startsWith(`${basePath}/`)) {
    return pathname.slice(basePath.length)
  }
  return pathname || '/'
}

export default function App() {
  const feed = useFeed()
  const { article, loading: articleLoading, error: articleError, fetch: fetchArticle, clear } = useArticle()
  const basePath = useMemo(() => normalizeBasePath(import.meta.env.BASE_URL || '/'), [])
  const [feedWing, setFeedWing] = useState<WingKey>(() => {
    if (typeof window === 'undefined') return 'feed'
    return toWing(new URLSearchParams(window.location.search).get('wing'))
  })
  const syncingRoute = useRef(false)

  // true while the reader pane is open (even while loading)
  const readerOpen = articleLoading || !!article || !!articleError
  const rootHref = basePath ? `${basePath}/` : '/'
  const repoUrl = import.meta.env.VITE_REPO_URL || 'https://github.com/nerdt/lostcoast-reader'

  const buildFeedHref = useCallback((wing: WingKey): string => {
    const root = basePath ? `${basePath}/` : '/'
    return wing === 'feed' ? root : `${root}?wing=${wing}`
  }, [basePath])

  const buildArticleHref = useCallback((rawUrl: string): string => {
    const normalized = normalizeLocoUrl(rawUrl)
    const path = (() => {
      try {
        const url = new URL(normalized)
        return `${url.pathname}${url.search}${url.hash}`
      } catch {
        return '/'
      }
    })()
    return basePath ? `${basePath}${path}` : path
  }, [basePath])

  const syncFromLocation = useCallback(() => {
    if (typeof window === 'undefined') return

    syncingRoute.current = true
    const params = new URLSearchParams(window.location.search)
    const wingFromUrl = toWing(params.get('wing'))
    setFeedWing(wingFromUrl)

    const appPath = stripBase(window.location.pathname, basePath)
    if (looksLikeLocoArticlePath(appPath)) {
      fetchArticle(appPath).finally(() => {
        syncingRoute.current = false
      })
      return
    }

    clear()
    syncingRoute.current = false
  }, [basePath, clear, fetchArticle])

  useEffect(() => {
    syncFromLocation()
  }, [syncFromLocation])

  useEffect(() => {
    const onPopState = () => {
      syncFromLocation()
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [syncFromLocation])

  // Scroll to top when entering reader view
  useEffect(() => {
    if (readerOpen) window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [readerOpen])

  function handleSelectArticle(url: string) {
    const href = buildArticleHref(url)
    window.history.pushState({}, '', href)
    fetchArticle(url)
  }

  function handleBack() {
    window.history.pushState({}, '', buildFeedHref(feedWing))
    clear()
  }

  function handleWingChange(wing: WingKey) {
    setFeedWing(wing)
    if (!readerOpen && !syncingRoute.current) {
      window.history.replaceState({}, '', buildFeedHref(wing))
    }
  }

  return (
    <div className={styles.app}>
      <Header />

      <main className={styles.main}>
        {/* Feed — always mounted so it doesn't reload when going back */}
        <section className={readerOpen ? styles.hidden : undefined}>
          <FeedView
            home={feed.home}
            loading={feed.loading}
            error={feed.error}
            onSelectArticle={handleSelectArticle}
            onRefresh={feed.refresh}
            activeWing={feedWing}
            onWingChange={handleWingChange}
          />
        </section>

        {/* Reader */}
        {readerOpen && (
          <section className={styles.reader}>
            {articleLoading && (
              <div className={styles.articleLoading}>
                <button className={styles.backBtn} onClick={handleBack}>
                  <i className="ri-arrow-left-line" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <div className={styles.loadingWrap}>
                  <div className={styles.spinner} role="status" aria-label="Loading article" />
                  <span>Fetching article…</span>
                </div>
              </div>
            )}
            {articleError && !articleLoading && (
              <div className={styles.articleError}>
                <button className={styles.backBtn} onClick={handleBack}>
                  <i className="ri-arrow-left-line" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <div className={styles.errorBox} role="alert">
                  <strong>Could not load article</strong>
                  <p>{articleError}</p>
                </div>
              </div>
            )}
            {article && !articleLoading && (
              <ArticleReader article={article} onBack={handleBack} />
            )}
          </section>
        )}
      </main>

      <Footer baseHref={rootHref} repoUrl={repoUrl} />
    </div>
  )
}
