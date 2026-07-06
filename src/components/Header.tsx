import styles from './Header.module.css'

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <span className={styles.wordmark}>GO LOCO</span>
        <span className={styles.eyebrow}>Lost Coast Reader</span>
      </div>
    </header>
  )
}
