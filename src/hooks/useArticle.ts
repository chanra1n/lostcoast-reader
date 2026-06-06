import { useState, useCallback } from 'react'
import { fetchAndParse, type ParsedArticle, FetchError } from '../utils/fetchArticle'

interface UseArticleState {
  article: ParsedArticle | null
  loading: boolean
  error: string | null
  fetch: (url: string) => Promise<void>
  clear: () => void
}

export function useArticle(): UseArticleState {
  const [article, setArticle] = useState<ParsedArticle | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async (url: string) => {
    setLoading(true)
    setError(null)
    setArticle(null)
    try {
      const result = await fetchAndParse(url)
      setArticle(result)
    } catch (err) {
      if (err instanceof FetchError) {
        setError(err.message)
      } else {
        setError('An unexpected error occurred.')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  const clear = useCallback(() => {
    setArticle(null)
    setError(null)
  }, [])

  return { article, loading, error, fetch, clear }
}
