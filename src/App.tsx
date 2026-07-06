import { useCallback, useEffect, useMemo } from 'react'
import { Header } from './components/Header'
import { Footer } from './components/Footer'
import { PageViewer } from './components/ArticleReader'
import { useArticle } from './hooks/useArticle'
import { normalizeLocoUrl } from './utils/fetchArticle'
import styles from './App.module.css'

function normalizeBasePath(base: string): string {
  const cleaned = base.trim()
  if (!cleaned || cleaned === '/') return ''
  return cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned
}

function stripBase(pathname: string, basePath: string): string {
  if (!basePath) return pathname || '/'
  if (pathname === basePath) return '/'
  if (pathname.startsWith(`${basePath}/`)) return pathname.slice(basePath.length)
  return pathname || '/'
}

export default function App() {
  const { article: page, loading, error, fetch: fetchPage } = useArticle()
  const basePath = useMemo(() => normalizeBasePath(import.meta.env.BASE_URL || '/'), [])

  const locoUrlFromLocation = useCallback(() => {
    const appPath = stripBase(window.location.pathname, basePath)
    const path = !appPath || appPath === '/' ? '/' : appPath
    return `https://lostcoastoutpost.com${path}${window.location.search}`
  }, [basePath])

  const navigate = useCallback((locoUrl: string) => {
    const normalized = normalizeLocoUrl(locoUrl)
    try {
      const { pathname, search, hash } = new URL(normalized)
      const appPath = basePath
        ? `${basePath}${pathname}${search}${hash}`
        : `${pathname}${search}${hash}`
      window.history.pushState({}, '', appPath)
    } catch { /* ignore */ }
    fetchPage(normalized)
  }, [basePath, fetchPage])

  useEffect(() => {
    const sync = () => { fetchPage(locoUrlFromLocation()) }
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [fetchPage, locoUrlFromLocation])

  const rootHref = basePath ? `${basePath}/` : '/'
  const repoUrl = import.meta.env.VITE_REPO_URL || 'https://github.com/nerdt/lostcoast-reader'

  return (
    <div className={styles.app}>
      <Header />
      <main className={styles.main}>
        {loading && (
          <div className={styles.loading}>
            <div className={styles.spinner} role="status" aria-label="Loading" />
            <span>Fetching…</span>
          </div>
        )}
        {error && !loading && (
          <div className={styles.error} role="alert">
            <strong>Could not load page</strong>
            <p>{error}</p>
          </div>
        )}
        {page && !loading && (
          <PageViewer page={page} onNavigate={navigate} />
        )}
      </main>
      <Footer baseHref={rootHref} repoUrl={repoUrl} />
    </div>
  )
}
