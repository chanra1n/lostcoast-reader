import { useState, useEffect, useCallback } from 'react'
import { fetchFeed, type HomeFeed } from '../utils/parseFeed'

interface UseFeedState {
  home: HomeFeed
  loading: boolean
  error: string | null
  refresh: () => void
}

const EMPTY_HOME: HomeFeed = {
  stories: [],
  sections: [],
}

export function useFeed(): UseFeedState {
  const [home, setHome] = useState<HomeFeed>(EMPTY_HOME)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    fetchFeed()
      .then((data) => {
        if (!cancelled) setHome(data)
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the feed. The proxy may be rate-limited — try refreshing.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  return { home, loading, error, refresh }
}
