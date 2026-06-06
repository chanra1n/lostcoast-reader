import { useState } from 'react'
import styles from './UrlInput.module.css'

interface UrlInputProps {
  onSubmit: (url: string) => void
  loading: boolean
}

export function UrlInput({ onSubmit, loading }: UrlInputProps) {
  const [value, setValue] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = value.trim()
    if (trimmed) onSubmit(trimmed)
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <label htmlFor="url-input" className={styles.label}>
        Paste a Lost Coast Outpost URL
      </label>
      <div className={styles.row}>
        <input
          id="url-input"
          className={styles.input}
          type="text"
          placeholder="https://lostcoastoutpost.com/2026/jun/5/slug/ or just /2026/jun/5/slug/"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={loading}
          spellCheck={false}
          autoComplete="off"
        />
        <button className={styles.button} type="submit" disabled={loading || !value.trim()}>
          {loading ? 'Loading…' : 'Read'}
        </button>
      </div>
    </form>
  )
}
