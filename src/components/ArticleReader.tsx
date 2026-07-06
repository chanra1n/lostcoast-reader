import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ParsedArticle } from '../utils/fetchArticle'
import styles from './ArticleReader.module.css'

interface PageViewerProps {
  page: ParsedArticle
  onNavigate: (url: string) => void
}

function isLocoUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h === 'lostcoastoutpost.com' || h === 'www.lostcoastoutpost.com'
  } catch {
    return false
  }
}

/** Clean, professional reader stylesheet. One serif (Newsreader) dominates. */
const READER_OVERRIDES = `
  html, body { background: #fff !important; }

  /* LAYOUT */
  #lcr-mirror .container, #lcr-mirror .container-fluid {
    max-width: 740px !important; margin: 0 auto !important; padding: 0 !important;
  }
  #lcr-mirror .row { margin: 0 !important; }
  #lcr-mirror [class*="col-"] {
    width: 100% !important; float: none !important;
    padding: 0 !important; margin: 0 !important;
  }
  #lcr-mirror .col-xs-6.featured {
    width: 50% !important; float: left !important;
    padding: 0 8px 24px !important; box-sizing: border-box !important;
  }
  #content, #column2 {
    width: 100% !important; float: none !important;
    padding: 48px 40px 80px !important;
  }
  #lcr-mirror .body, #lcr-mirror #article-text,
  #lcr-mirror .article-text, #lcr-mirror .fullwidth {
    padding: 0 !important; margin: 0 !important;
  }
  #lcr-mirror p { margin-left: 0 !important; padding-left: 0 !important; text-indent: 0 !important; }

  /* HIDE CHROME */
  #full-header-container, #header-container, #header, #main-nav, .navbar,
  #sidebar, #social, #column1, #column3, #listen-live, #top-stories-carousel,
  .recommendations-container, .reel-vertise, #mc_embed_signup,
  .skyscraper-left, .skyscraper-right, .squaread,
  #featuremap-container, #translate-container, #bottom-out,
  footer.site-footer, .site-footer, .well, #wpadminbar { display: none !important; }

  /* GLOBAL TYPE */
  #lcr-mirror, #lcr-mirror * {
    font-family: 'Newsreader', Georgia, serif !important;
    -webkit-font-smoothing: antialiased !important;
  }

  /* HEADINGS — Newsreader Semibold, classic publication style */
  #lcr-mirror h1, #lcr-mirror h2, #lcr-mirror h3,
  #lcr-mirror h4, #lcr-mirror h5, #lcr-mirror h6 {
    font-weight: 600 !important;
    color: #0d0d0d !important;
    letter-spacing: -0.015em !important;
    text-transform: none !important;
  }
  #lcr-mirror h1 { font-size: 48px !important; line-height: 1.1 !important;  margin: 0 0 20px !important; }
  #lcr-mirror h2 { font-size: 30px !important; line-height: 1.2 !important;  margin: 40px 0 12px !important; border-top: 1px solid #ebebeb !important; padding-top: 28px !important; }
  #lcr-mirror h3 { font-size: 24px !important; line-height: 1.25 !important; margin: 32px 0 10px !important; }
  #lcr-mirror h4 { font-size: 20px !important; line-height: 1.3 !important;  margin: 24px 0 8px !important; }
  #lcr-mirror h5 { font-size: 17px !important; line-height: 1.35 !important; margin: 20px 0 6px !important; }

  /* ARTICLE HEADLINE */
  #lcr-mirror h3#headline, #lcr-mirror h3.title {
    font-size: 52px !important; font-weight: 600 !important;
    line-height: 1.08 !important; letter-spacing: -0.02em !important;
    color: #0d0d0d !important; margin: 8px 0 20px !important;
  }
  #lcr-mirror #article-text {
    border-top: 1px solid #ebebeb !important;
    padding-top: 28px !important; margin-top: 8px !important;
  }

  /* CATEGORY / BYLINE */
  #lcr-mirror h6.categories {
    font-family: 'IBM Plex Mono', monospace !important;
    font-size: 11px !important; font-weight: 400 !important;
    letter-spacing: 0.12em !important; text-transform: uppercase !important;
    color: #999 !important; margin: 0 0 14px !important; line-height: 1.5 !important;
  }
  #lcr-mirror h6.categories a { color: #999 !important; text-decoration: none !important; }
  #lcr-mirror h6.categories a:hover { color: #0d0d0d !important; }

  /* BODY TEXT */
  #lcr-mirror p {
    font-size: 19px !important; line-height: 1.72 !important;
    color: #1a1a1a !important; margin: 0 0 1.5em !important; font-weight: 400 !important;
  }
  #lcr-mirror p[style*="font-size"] {
    font-size: 13px !important; line-height: 1.4 !important; margin: 4px 0 !important;
  }
  #lcr-mirror li {
    font-size: 19px !important; line-height: 1.72 !important;
    color: #1a1a1a !important; margin-bottom: 8px !important;
  }

  /* LINKS */
  #lcr-mirror a { color: #0a5c57 !important; text-decoration: none !important; }
  #lcr-mirror a:hover { text-decoration: underline !important; }
  #lcr-mirror #article-text a {
    text-decoration: underline !important;
    text-decoration-color: rgba(10, 92, 87, 0.4) !important;
    text-underline-offset: 3px !important;
  }
  #lcr-mirror #article-text a:hover { text-decoration-color: #0a5c57 !important; }

  /* BLOCKQUOTES */
  #lcr-mirror blockquote {
    font-size: 24px !important; font-style: italic !important;
    font-weight: 400 !important; line-height: 1.5 !important; color: #1a1a1a !important;
    border-left: 3px solid #0d0d0d !important;
    padding: 4px 0 4px 24px !important; margin: 36px 0 !important;
  }

  /* CAPTIONS */
  #lcr-mirror .featurephoto-caption, #lcr-mirror figcaption {
    font-family: 'IBM Plex Mono', monospace !important;
    font-size: 11px !important; line-height: 1.55 !important; color: #999 !important;
    margin-top: 6px !important; padding-top: 6px !important; border-top: 1px solid #ebebeb !important;
  }

  /* IMAGES */
  #lcr-mirror img { max-width: 100% !important; height: auto !important; }
  picture {
    display: block !important;
    margin: 0 -40px 36px !important;
    width: calc(100% + 80px) !important;
  }
  picture img { width: 100% !important; border-radius: 0 !important; display: block !important; }

  /* HOMEPAGE CARDS */
  #lcr-mirror .col-xs-6.featured img {
    width: 100% !important; aspect-ratio: 16/9 !important;
    object-fit: cover !important; border-radius: 0 !important; display: block !important;
  }
  #lcr-mirror .col-xs-6.featured h4 {
    font-family: 'IBM Plex Sans', system-ui, sans-serif !important;
    font-size: 16px !important; font-weight: 600 !important;
    line-height: 1.3 !important; letter-spacing: -0.01em !important;
    color: #0d0d0d !important; margin: 8px 0 6px !important;
  }
  #lcr-mirror .col-xs-6.featured a { text-decoration: none !important; }

  /* MOBILE */
  @media (max-width: 640px) {
    #content, #column2 { padding: 24px 20px 60px !important; }
    picture { margin: 0 -20px 28px !important; width: calc(100% + 40px) !important; }
    #lcr-mirror .col-xs-6.featured { width: 100% !important; float: none !important; padding: 0 0 20px !important; }
    #lcr-mirror h3#headline, #lcr-mirror h3.title, #lcr-mirror h1 { font-size: 36px !important; line-height: 1.1 !important; }
    #lcr-mirror h2 { font-size: 24px !important; padding-top: 20px !important; }
    #lcr-mirror h3 { font-size: 20px !important; }
    #lcr-mirror p, #lcr-mirror li { font-size: 17px !important; }
  }
`


export function PageViewer({ page, onNavigate }: PageViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  // Inject LCO's own stylesheets into the real document <head> so their CSS
  // applies to the mirrored body content we render below.
  useLayoutEffect(() => {
    const injected: HTMLElement[] = []
    const tmp = document.createElement('div')
    tmp.innerHTML = page.headHtml
    for (const el of Array.from(tmp.children)) {
      const node = el.cloneNode(true) as HTMLElement
      node.setAttribute('data-lcr-injected', '1')
      document.head.appendChild(node)
      injected.push(node)
    }
    // Override LCO's body/html background after their CSS so we control the page chrome
    const bg = document.createElement('style')
    bg.setAttribute('data-lcr-injected', '1')
    bg.textContent = READER_OVERRIDES
    document.head.appendChild(bg)
    injected.push(bg)
    return () => { injected.forEach((el) => el.remove()) }
  }, [page.headHtml])

  // Intercept all link clicks: LCO links stay in the mirror, external links open in new tab
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    function handleClick(e: MouseEvent) {
      const anchor = (e.target as Element).closest('a[href]') as HTMLAnchorElement | null
      if (!anchor) return
      const href = anchor.getAttribute('href') || ''
      if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) return
      let resolved: URL
      try { resolved = new URL(href, page.url) } catch { return }
      e.preventDefault()
      if (isLocoUrl(resolved.href)) {
        onNavigate(resolved.href)
      } else {
        window.open(resolved.href, '_blank', 'noopener,noreferrer')
      }
    }

    container.addEventListener('click', handleClick)
    return () => container.removeEventListener('click', handleClick)
  }, [page.url, onNavigate])

  return (
    <>
      <div className={styles.navBar}>
        <button className={styles.navBtn} onClick={() => window.history.back()}>
          <i className="ri-arrow-left-line" aria-hidden="true" />
          Back
        </button>
        <a className={styles.navLink} href={page.url} target="_blank" rel="noopener noreferrer">
          Open original
          <i className="ri-external-link-line" aria-hidden="true" />
        </a>
      </div>
      <div
        ref={containerRef}
        id="lcr-mirror"
        className={[styles.mirror, page.bodyClass].filter(Boolean).join(' ')}
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: page.bodyHtml }}
      />
    </>
  )
}
