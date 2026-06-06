import styles from './Footer.module.css'

interface FooterProps {
  baseHref: string
  repoUrl: string
}

function withWing(baseHref: string, wing: string): string {
  return wing === 'feed' ? baseHref : `${baseHref}?wing=${wing}`
}

export function Footer({ baseHref, repoUrl }: FooterProps) {
  const year = new Date().getFullYear()

  return (
    <footer className={styles.footer} aria-label="Site footer">
      <div className={styles.inner}>
        <section className={styles.brandBlock} aria-label="Project identity">
          <a href={baseHref} className={styles.brandLink}>
            <span className={styles.logo}>GO LOCO</span>
            <span className={styles.tagline}>cut the noise.</span>
          </a>
          <p className={styles.blurb}>
            Unofficial Lost Coast Outpost reader focused on clean longform reading.
          </p>
          <a href={repoUrl} target="_blank" rel="noopener noreferrer" className={styles.repoLink}>
            View on GitHub
            <i className="ri-external-link-line" aria-hidden="true" />
          </a>
        </section>

        <div className={styles.linksWrap}>
          <nav className={styles.group} aria-label="Primary navigation">
            <h2 className={styles.groupTitle}>Navigation</h2>
            <ul className={styles.linkList}>
              <li><a href={withWing(baseHref, 'feed')}>Feed</a></li>
              <li><a href={withWing(baseHref, 'watch')}>Watch</a></li>
              <li><a href={withWing(baseHref, 'events')}>Events</a></li>
              <li><a href={withWing(baseHref, 'media')}>Media</a></li>
              <li><a href={withWing(baseHref, 'records')}>Records</a></li>
              <li><a href={withWing(baseHref, 'market')}>Market</a></li>
              <li><a href={withWing(baseHref, 'communities')}>Towns</a></li>
              <li><a href={withWing(baseHref, 'browse')}>Browse</a></li>
            </ul>
          </nav>

          <nav className={styles.group} aria-label="Source links">
            <h2 className={styles.groupTitle}>Sources</h2>
            <ul className={styles.linkList}>
              <li><a href="https://lostcoastoutpost.com/" target="_blank" rel="noopener noreferrer">Lost Coast Outpost</a></li>
              <li><a href="https://lostcoastoutpost.com/about/" target="_blank" rel="noopener noreferrer">About the Source</a></li>
            </ul>
          </nav>
        </div>
      </div>

      <div className={styles.legalWrap}>
        <div className={styles.legal}>
          <small>© {year} Lost Coast Reader</small>
          <span className={styles.legalDot} aria-hidden="true">•</span>
          <small>Built for readability, not affiliation.</small>
          <a href={baseHref}>Back to top</a>
          <a href={repoUrl} target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
    </footer>
  )
}
