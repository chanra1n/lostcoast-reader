import styles from './Footer.module.css'

interface FooterProps {
  baseHref: string
  repoUrl: string
}

export function Footer({ baseHref, repoUrl }: FooterProps) {
  const year = new Date().getFullYear()
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <a href={baseHref} className={styles.brand}>GO LOCO</a>
        <nav className={styles.links} aria-label="Footer links">
          <a href="https://lostcoastoutpost.com/" target="_blank" rel="noopener noreferrer">
            Lost Coast Outpost
          </a>
          <a href={repoUrl} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </nav>
        <small className={styles.legal}>© {year} · Unofficial · Not affiliated</small>
      </div>
    </footer>
  )
}

