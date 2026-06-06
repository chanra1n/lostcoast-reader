import styles from './Header.module.css'

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <span className={styles.logo}>GO LOCO</span>
          <span className={styles.tagline}>cut the noise.</span>
        </div>
      </div>
    </header>
  )
}
