/**
 * Multi-proxy CORS relay.
 *
 * Fires all configured proxies in parallel. The first one to return a valid
 * HTML response wins; all remaining requests are immediately aborted.
 * Falls back gracefully if any subset fails.
 */

const TIMEOUT_MS = 14_000

interface ProxyDef {
  name: string
  /** Build the full proxy URL for a given target URL */
  buildUrl: (target: string) => string
  /** Extract the HTML body from a successful Response */
  extractHtml: (res: Response) => Promise<string>
}

// prettier-ignore
const PROXIES: readonly ProxyDef[] = [
  {
    name: 'allorigins',
    buildUrl:    (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`,
    extractHtml: async (r) => ((await r.json()) as { contents: string }).contents,
  },
  {
    name: 'corsproxy.io',
    buildUrl:    (u) => `https://corsproxy.io/?${encodeURIComponent(u)}`,
    extractHtml: (r) => r.text(),
  },
  {
    name: 'codetabs',
    buildUrl:    (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
    extractHtml: (r) => r.text(),
  },
  {
    name: 'thingproxy',
    buildUrl:    (u) => `https://thingproxy.freeboard.io/fetch/${u}`,   // raw (not encoded)
    extractHtml: (r) => r.text(),
  },
  {
    name: 'whateverorigin',
    buildUrl:    (u) => `https://www.whateverorigin.com/get?url=${encodeURIComponent(u)}`,
    extractHtml: async (r) => ((await r.json()) as { contents: string }).contents,
  },
  {
    name: 'crossorigin.me',
    buildUrl:    (u) => `https://crossorigin.me/${u}`,                  // raw (not encoded)
    extractHtml: (r) => r.text(),
  },
  {
    name: 'corsproxy.org',
    buildUrl:    (u) => `https://corsproxy.org/?url=${encodeURIComponent(u)}`,
    extractHtml: (r) => r.text(),
  },
  {
    name: 'allorigins.hexlet',
    buildUrl:    (u) => `https://allorigins.hexlet.app/get?url=${encodeURIComponent(u)}`,
    extractHtml: async (r) => ((await r.json()) as { contents: string }).contents,
  },
]

/** Attempt a single proxy and reject if it fails any sanity check. */
async function tryOne(proxy: ProxyDef, targetUrl: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(proxy.buildUrl(targetUrl), { signal })
  if (!res.ok) throw new Error(`${proxy.name}: HTTP ${res.status}`)

  const html = await proxy.extractHtml(res)
  if (!html || html.length < 200) throw new Error(`${proxy.name}: empty response`)

  // Must look like actual HTML, not a proxy error page
  if (!/<(html|body|div|article|p)\b/i.test(html)) {
    throw new Error(`${proxy.name}: response does not appear to be HTML`)
  }

  return html
}

/** Attempt a single proxy for arbitrary text content (JSON, CSV, HTML, etc.). */
async function tryOneText(proxy: ProxyDef, targetUrl: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(proxy.buildUrl(targetUrl), { signal })
  if (!res.ok) throw new Error(`${proxy.name}: HTTP ${res.status}`)

  const text = await proxy.extractHtml(res)
  if (!text || text.length < 2) throw new Error(`${proxy.name}: empty response`)
  return text
}

/**
 * Fetch `targetUrl` through all proxies simultaneously.
 * Resolves with the first successful HTML response.
 * Throws only if every single proxy fails.
 */
export async function fetchViaProxy(targetUrl: string): Promise<string> {
  // Each proxy gets its own abort controller + hard timeout
  const handles = PROXIES.map(() => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(new Error('timeout')), TIMEOUT_MS)
    return { ctrl, timer }
  })

  const races = PROXIES.map((proxy, i) =>
    tryOne(proxy, targetUrl, handles[i].ctrl.signal),
  )

  try {
    // Promise.any: resolves on first fulfillment, rejects only if ALL reject
    return await Promise.any(races)
  } catch {
    throw new Error(
      'All proxy attempts failed. The site may be down or rate-limiting proxies — please try again in a moment.',
    )
  } finally {
    // Cancel every outstanding request and clear timers
    for (const { ctrl, timer } of handles) {
      clearTimeout(timer)
      ctrl.abort()
    }
  }
}

/**
 * Fetch arbitrary text through all proxies simultaneously.
 * Useful for JSON endpoints that don't return HTML markup.
 */
export async function fetchTextViaProxy(targetUrl: string): Promise<string> {
  const handles = PROXIES.map(() => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(new Error('timeout')), TIMEOUT_MS)
    return { ctrl, timer }
  })

  const races = PROXIES.map((proxy, i) =>
    tryOneText(proxy, targetUrl, handles[i].ctrl.signal),
  )

  try {
    return await Promise.any(races)
  } catch {
    throw new Error('All proxy attempts failed for text payload.')
  } finally {
    for (const { ctrl, timer } of handles) {
      clearTimeout(timer)
      ctrl.abort()
    }
  }
}
