import { fetchViaProxy } from './proxy'

const READABLE_PATH_RE =
  /^\/((\d{4}\/[a-z]{3}\/\d+\/)|(polls\/\d{4}\/)|(onair\/\d{4}\/)|(nature\/\d+\/)|(booked\/\d{4}\/))/

const MONTH_MAP: Record<string, string> = {
  jan: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr',
  may: 'May', jun: 'Jun', jul: 'Jul', aug: 'Aug',
  sep: 'Sep', oct: 'Oct', nov: 'Nov', dec: 'Dec',
}

export interface FeedItem {
  url: string
  title: string
  date: string | null
  type: string | null
  readable: boolean
  summary: string | null
  meta: string | null
}

export type FeedWing = 'feed' | 'watch' | 'events' | 'media' | 'records' | 'market' | 'communities' | 'browse'

export interface HomeSection {
  title: string
  wing: FeedWing
  items: FeedItem[]
}

export interface HomeFeed {
  stories: FeedItem[]
  sections: HomeSection[]
}

type SourceMode =
  | 'timeline'
  | 'links'
  | 'comments'
  | 'jobs'
  | 'incidents'
  | 'patrol'
  | 'paragraphs'
  | 'booked'
  | 'community'
  | 'static'

interface SupplementalSource {
  title: string
  wing: FeedWing
  url?: string
  mode: SourceMode
  maxItems?: number
  items?: FeedItem[]
}

const HOME_URL = 'https://lostcoastoutpost.com/'
const MONTH_SLUGS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const

const IGNORED_HEADINGS = new Set([
  'HEADER',
  'ADDITIONAL LINKS',
  'LOOK AHEAD',
  'LOOK AHEAD!',
  'TOP EVENTS',
  'PROMOTED',
  'ALL EVENTS!',
  'LOCAL ADS ARE FUN',
])

const IGNORED_LINK_TEXT = [
  /^more\b/i,
  /^older\b/i,
  /^previous\b/i,
  /^next\b/i,
  /^header$/i,
  /^subscribe$/i,
  /^sign up$/i,
  /^submit your event/i,
  /^post yours/i,
  /^click here for more\.?$/i,
  /^right-click here to download\.?$/i,
  /^audio player$/i,
  /^web site$/i,
  /^listen live$/i,
]

function currentOutagesUrl() {
  const now = new Date()
  const year = now.getFullYear()
  const month = MONTH_SLUGS[now.getMonth()]
  const day = String(now.getDate()).padStart(2, '0')
  return `https://lostcoastoutpost.com/outages/${year}/${month}/${day}/`
}

function makeStaticItem(url: string, title: string, type: string | null = null, meta: string | null = null): FeedItem {
  return {
    url,
    title,
    date: null,
    type,
    readable: false,
    summary: null,
    meta,
  }
}

const RADIO_ITEMS: FeedItem[] = [
  makeStaticItem('https://player.streamguys.com/lostcoast/sgplayer-3-0/player.php', 'Lost Coast Radio Player', 'On Air', 'Live stream'),
  makeStaticItem('https://kslg.com/?page=home', 'KSLG Radio', 'On Air', 'Station home'),
]

const SUPPLEMENTAL_SOURCES: SupplementalSource[] = [
  { title: 'Article Timeline', url: 'https://lostcoastoutpost.com/articles/', wing: 'feed', mode: 'timeline', maxItems: 18 },
  { title: 'Elsewhere', url: 'https://lostcoastoutpost.com/elsewhere/', wing: 'media', mode: 'links', maxItems: 12 },
  { title: 'Timeline', url: 'https://lostcoastoutpost.com/timeline/', wing: 'watch', mode: 'timeline', maxItems: 18 },
  { title: 'Comments', url: 'https://lostcoastoutpost.com/comments/', wing: 'records', mode: 'comments', maxItems: 16 },
  { title: 'Jobs', url: 'https://lostcoastoutpost.com/jobs/', wing: 'market', mode: 'jobs', maxItems: 12 },
  { title: 'CHP Watch', url: 'https://lostcoastoutpost.com/chpwatch/', wing: 'watch', mode: 'incidents', maxItems: 12 },
  { title: 'Agendizer', url: 'https://lostcoastoutpost.com/agendizer/', wing: 'events', mode: 'links', maxItems: 12 },
  { title: 'Lowdown Today', url: 'https://lostcoastoutpost.com/lowdown/', wing: 'events', mode: 'links', maxItems: 12 },
  { title: 'Lowdown Lookahead', url: 'https://lostcoastoutpost.com/lowdown/lookahead/', wing: 'events', mode: 'links', maxItems: 12 },
  { title: 'Open Houses', url: 'https://lostcoastoutpost.com/openhouse/', wing: 'market', mode: 'links', maxItems: 12 },
  { title: 'On Air', url: 'https://lostcoastoutpost.com/onair/', wing: 'media', mode: 'timeline', maxItems: 12 },
  { title: 'Radio', wing: 'media', mode: 'static', items: RADIO_ITEMS },
  { title: 'Outages', url: currentOutagesUrl(), wing: 'browse', mode: 'timeline', maxItems: 12 },
  { title: 'Booked', url: 'https://lostcoastoutpost.com/booked/', wing: 'records', mode: 'booked', maxItems: 10 },
  { title: 'Quakes', url: 'https://lostcoastoutpost.com/quakes/', wing: 'browse', mode: 'links', maxItems: 10 },
  { title: 'Patrolled', url: 'https://lostcoastoutpost.com/patrolled/', wing: 'watch', mode: 'patrol', maxItems: 16 },
  { title: 'Going Down', url: 'https://lostcoastoutpost.com/going-down/', wing: 'watch', mode: 'paragraphs', maxItems: 8 },
  { title: 'Hazmat', url: 'https://lostcoastoutpost.com/hazmat/', wing: 'watch', mode: 'timeline', maxItems: 10 },
  { title: 'Judged', url: 'https://lostcoastoutpost.com/judged/', wing: 'records', mode: 'links', maxItems: 10 },
  { title: 'Obituaries', url: 'https://lostcoastoutpost.com/categories/obits/', wing: 'records', mode: 'timeline', maxItems: 10 },
  { title: 'Nature', url: 'https://lostcoastoutpost.com/nature/', wing: 'records', mode: 'timeline', maxItems: 10 },
  { title: 'Weather', url: 'https://lostcoastoutpost.com/#weather', wing: 'browse', mode: 'links', maxItems: 8 },
  { title: 'Contractors', url: 'https://lostcoastoutpost.com/contractors/', wing: 'market', mode: 'links', maxItems: 12 },
  { title: 'Classies', url: 'https://lostcoastoutpost.com/classies/', wing: 'market', mode: 'links', maxItems: 12 },
  { title: 'Real Estate', url: 'https://lostcoastoutpost.com/realestate/', wing: 'market', mode: 'links', maxItems: 12 },
  { title: 'East County', url: 'https://lostcoastoutpost.com/communities/east/', wing: 'communities', mode: 'community', maxItems: 8 },
  { title: 'SoHum', url: 'https://lostcoastoutpost.com/communities/sohum/', wing: 'communities', mode: 'community', maxItems: 8 },
  { title: 'McKinleyville', url: 'https://lostcoastoutpost.com/communities/mckinleyville/', wing: 'communities', mode: 'community', maxItems: 8 },
  { title: 'Eel River Valley', url: 'https://lostcoastoutpost.com/communities/eel-river-valley/', wing: 'communities', mode: 'community', maxItems: 8 },
  { title: 'Arcata', url: 'https://lostcoastoutpost.com/communities/arcata/', wing: 'communities', mode: 'community', maxItems: 8 },
  { title: 'Eureka', url: 'https://lostcoastoutpost.com/communities/eureka/', wing: 'communities', mode: 'community', maxItems: 8 },
]

function parseDateFromUrl(url: string): string | null {
  const match = url.match(/\/(\d{4})\/([a-z]{3})\/(\d+)\//)
  if (!match) return null
  const [, year, mon, day] = match
  return `${MONTH_MAP[mon.toLowerCase()] ?? mon} ${parseInt(day)}, ${year}`
}

function parseTypeFromUrl(url: string): string | null {
  if (/\/polls\//.test(url)) return 'Poll'
  if (/\/onair\//.test(url)) return 'On Air'
  if (/\/booked\//.test(url)) return 'Booked'
  if (/\/nature\//.test(url)) return 'Nature'
  return null
}

function isInternalLoco(hostname: string): boolean {
  return hostname === 'lostcoastoutpost.com' || hostname === 'www.lostcoastoutpost.com'
}

function isReadablePath(pathname: string): boolean {
  return READABLE_PATH_RE.test(pathname)
}

function cleanHeading(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\s/&'\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function truncateTitle(value: string, maxLength = 160): string {
  const normalized = normalizeSpace(value)
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`
}

function truncateSummary(value: string, maxLength = 220): string {
  const normalized = normalizeSpace(value)
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`
}

function shouldIgnoreLink(title: string, url: URL): boolean {
  if (title.length < 6) return true
  if (IGNORED_LINK_TEXT.some((pattern) => pattern.test(title))) return true
  if (url.protocol.startsWith('mailto')) return true
  if (/\/(notifications|search|faq|about|offers|users\/login)\/?$/i.test(url.pathname)) return true
  return false
}

function makeFeedItem(
  url: string,
  title: string,
  options: {
    meta?: string | null
    summary?: string | null
    readable?: boolean
    type?: string | null
  } = {},
): FeedItem {
  let readable = false
  let parsedType = options.type ?? parseTypeFromUrl(url)

  try {
    const parsed = new URL(url)
    readable = options.readable ?? isInternalLoco(parsed.hostname)
    parsedType = options.type ?? parseTypeFromUrl(parsed.href)
  } catch {
    readable = options.readable ?? false
  }

  return {
    url,
    title: truncateTitle(title),
    date: parseDateFromUrl(url),
    type: parsedType,
    readable,
    summary: options.summary ? truncateSummary(options.summary) : null,
    meta: options.meta ? truncateSummary(options.meta, 100) : null,
  }
}

function pushUnique(items: FeedItem[], seen: Set<string>, item: FeedItem, key?: string) {
  const itemKey = key ?? `${item.url.replace(/\/$/, '')}|${item.title.toLowerCase()}`
  if (seen.has(itemKey)) return
  seen.add(itemKey)
  items.push(item)
}

function parseDoc(html: string, baseUrl: string): Document {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const base = doc.createElement('base')
  base.href = baseUrl
  doc.head.prepend(base)
  return doc
}

function resolveUrl(href: string, baseUrl: string): string | null {
  try {
    return new URL(href, baseUrl).href
  } catch {
    return null
  }
}

function collectLinks(doc: ParentNode, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const anchor of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = anchor.getAttribute('href') ?? ''
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue

    const resolved = resolveUrl(href, baseUrl)
    if (!resolved) continue

    const url = new URL(resolved)
    const title = normalizeSpace(anchor.textContent ?? '')
    if (shouldIgnoreLink(title, url)) continue

    pushUnique(items, seen, makeFeedItem(url.href, title), `${url.href.replace(/\/$/, '')}|${title.toLowerCase()}`)
    if (items.length >= maxItems) break
  }

  return items
}

function collectTimelineEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()
  let currentHeading: string | null = null

  for (const node of doc.querySelectorAll('h2, h3, p')) {
    if (items.length >= maxItems) break

    if (node.matches('h2, h3')) {
      currentHeading = normalizeSpace(node.textContent ?? '')
      continue
    }

    const anchor = node.querySelector('a[href]')
    if (!anchor) continue

    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const title = normalizeSpace(anchor.textContent ?? '')
    if (title.length < 10) continue

    const time = normalizeSpace(node.querySelector('span')?.textContent ?? '') || null
    const meta = [currentHeading, time].filter(Boolean).join(' · ') || null
    pushUnique(items, seen, makeFeedItem(resolved, title, { meta }))
  }

  return items
}

function collectParagraphEntries(doc: Document, baseUrl: string, maxItems = 8): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const paragraph of doc.querySelectorAll('p')) {
    const text = normalizeSpace(paragraph.textContent ?? '')
    if (text.length < 60) continue
    const title = truncateTitle(text, 140)
    pushUnique(items, seen, makeFeedItem(baseUrl, title, { readable: false }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectCommentEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const box of doc.querySelectorAll('div.elsewhere-box')) {
    const anchor = box.querySelector<HTMLAnchorElement>('a[href]')
    if (!anchor) continue

    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const header = normalizeSpace(anchor.textContent ?? '')
    const summary = normalizeSpace(box.nextElementSibling?.matches('p.comment') ? box.nextElementSibling.textContent ?? '' : '')
    const split = header.split(/\s+[—-]\s+Re:\s+/)
    const meta = split.length > 1 ? split[0] : null
    const title = split.length > 1 ? split[1] : header
    if (title.length < 8 || !summary) continue

    pushUnique(items, seen, makeFeedItem(resolved, title, { meta, summary }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectJobEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const row of doc.querySelectorAll('tr.listing')) {
    const anchor = row.querySelector<HTMLAnchorElement>('td:last-child a[href]')
    if (!anchor) continue

    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const strong = row.querySelectorAll('td:last-child p strong')
    const title = normalizeSpace(strong[0]?.textContent ?? '')
    const employer = normalizeSpace(strong[1]?.textContent ?? '')
    const paragraphs = Array.from(row.querySelectorAll('td:last-child > p')).map((node) => normalizeSpace(node.textContent ?? '')).filter(Boolean)
    const summary = paragraphs.find((text) => text !== title && text !== employer && !/^Posted:/i.test(text)) ?? null
    const posted = paragraphs.find((text) => /^Posted:/i.test(text)) ?? null
    if (title.length < 6) continue

    pushUnique(items, seen, makeFeedItem(resolved, title, { meta: [employer, posted].filter(Boolean).join(' · ') || null, summary }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectIncidentEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const incident of doc.querySelectorAll('div.incident')) {
    const anchor = incident.querySelector<HTMLAnchorElement>('a[href]')
    if (!anchor) continue

    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const title = normalizeSpace(incident.querySelector('.type')?.textContent ?? '')
    const time = normalizeSpace(incident.querySelector('.time')?.textContent ?? '')
    const updates = normalizeSpace(incident.querySelector('.update-count')?.textContent ?? '')
    if (title.length < 8) continue

    pushUnique(items, seen, makeFeedItem(resolved, title, { meta: [time, updates ? `${updates} updates` : null].filter(Boolean).join(' · ') || null }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectPatrolEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const row of doc.querySelectorAll('tr.incident-row')) {
    const id = row.getAttribute('id')
    const cells = Array.from(row.querySelectorAll('td')).map((cell) => normalizeSpace(cell.textContent ?? ''))
    const [time, title, location] = cells
    if (!title || title.length < 4) continue

    const resolved = id ? `${baseUrl.replace(/\/$/, '')}/#${id}` : baseUrl
    pushUnique(items, seen, makeFeedItem(resolved, title, { meta: time || null, summary: location || null }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectBookedEntries(doc: Document, baseUrl: string, maxItems = 12): FeedItem[] {
  const items: FeedItem[] = []
  const seen = new Set<string>()

  for (const row of doc.querySelectorAll('tr[id^="arrestee-"]')) {
    const id = row.getAttribute('id')
    const cells = Array.from(row.querySelectorAll('td')).map((cell) => normalizeSpace(cell.textContent ?? ''))
    const [name, agency, category, charges, bookedAt] = cells
    if (!name || name.length < 4) continue

    const resolved = id ? `${baseUrl.replace(/\/$/, '')}/#${id}` : baseUrl
    const meta = [agency, bookedAt].filter(Boolean).join(' · ') || null
    const summary = [category, charges].filter(Boolean).join(' · ') || null
    pushUnique(items, seen, makeFeedItem(resolved, name, { meta, summary, type: 'Booked' }))
    if (items.length >= maxItems) break
  }

  return items
}

function collectCommunitySections(doc: Document, baseUrl: string, title: string, maxItems = 8): HomeSection[] {
  const storyItems: FeedItem[] = []
  const bookedItems: FeedItem[] = []
  const patrolItems: FeedItem[] = []
  const storySeen = new Set<string>()
  const bookedSeen = new Set<string>()
  const patrolSeen = new Set<string>()

  for (const card of doc.querySelectorAll('.opengraph-card a[href]')) {
    const anchor = card as HTMLAnchorElement
    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const itemTitle = normalizeSpace(anchor.querySelector('h6')?.textContent ?? anchor.textContent ?? '')
    if (itemTitle.length < 8) continue
    pushUnique(storyItems, storySeen, makeFeedItem(resolved, itemTitle))
    if (storyItems.length >= maxItems) break
  }

  for (const heading of doc.querySelectorAll('h6')) {
    const headingText = normalizeSpace(heading.textContent ?? '').toLowerCase()
    const scope = heading.parentElement ?? heading
    const links = scope.querySelectorAll<HTMLAnchorElement>('li a[href]')

    if (headingText.includes('booked')) {
      for (const anchor of links) {
        const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
        if (!resolved) continue

        const text = normalizeSpace(anchor.textContent ?? '')
        const match = text.match(/^(.*?)\s*\((.*?)\)$/)
        const itemTitle = match?.[1] ?? text
        const meta = match?.[2] ?? null
        pushUnique(bookedItems, bookedSeen, makeFeedItem(resolved, itemTitle, { meta, type: 'Booked' }))
        if (bookedItems.length >= maxItems) break
      }
    }

    if (headingText.includes('law enforcement calls for service')) {
      for (const anchor of links) {
        const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
        if (!resolved) continue

        const strong = normalizeSpace(anchor.querySelector('strong')?.textContent ?? '')
        const whole = normalizeSpace(anchor.textContent ?? '')
        const summary = whole.replace(strong, '').trim() || null
        pushUnique(patrolItems, patrolSeen, makeFeedItem(resolved, strong || whole, { summary }))
        if (patrolItems.length >= maxItems) break
      }
    }
  }

  const sections: HomeSection[] = [
    { title: `${title} · Stories`, wing: 'communities', items: storyItems },
    { title: `${title} · Booked`, wing: 'communities', items: bookedItems },
    { title: `${title} · Calls`, wing: 'communities', items: patrolItems },
  ]

  return sections.filter((section) => section.items.length > 0)
}

export function parseFeedItems(html: string, baseUrl: string): FeedItem[] {
  const doc = parseDoc(html, baseUrl)
  const seen = new Set<string>()
  const items: FeedItem[] = []

  for (const anchor of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const resolved = resolveUrl(anchor.getAttribute('href') ?? '', baseUrl)
    if (!resolved) continue

    const parsed = new URL(resolved)
    if (!isInternalLoco(parsed.hostname)) continue
    if (!isReadablePath(parsed.pathname)) continue

    const title = normalizeSpace(anchor.textContent ?? '')
    if (title.length < 12) continue
    pushUnique(items, seen, makeFeedItem(parsed.href, title, { readable: true }))
  }

  return items
}

function collectHeadingSections(doc: Document, baseUrl: string, wing: FeedWing, maxItems = 12): HomeSection[] {
  const headingOrder: string[] = []
  const sections = new Map<string, FeedItem[]>()
  const seenBySection = new Map<string, Set<string>>()
  let currentHeading = 'HOME'

  headingOrder.push(currentHeading)
  sections.set(currentHeading, [])
  seenBySection.set(currentHeading, new Set<string>())

  const walker = document.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT)
  let node = walker.nextNode()
  while (node) {
    const el = node as Element

    if (/^H[1-6]$/.test(el.tagName)) {
      const heading = cleanHeading(el.textContent ?? '').toUpperCase()
      if (heading.length >= 2 && !IGNORED_HEADINGS.has(heading)) {
        currentHeading = heading
        if (!sections.has(currentHeading)) {
          headingOrder.push(currentHeading)
          sections.set(currentHeading, [])
          seenBySection.set(currentHeading, new Set<string>())
        }
      }
      node = walker.nextNode()
      continue
    }

    if (el.tagName === 'A') {
      const resolved = resolveUrl(el.getAttribute('href') ?? '', baseUrl)
      if (!resolved) {
        node = walker.nextNode()
        continue
      }

      const url = new URL(resolved)
      const itemTitle = normalizeSpace(el.textContent ?? '')
      if (shouldIgnoreLink(itemTitle, url)) {
        node = walker.nextNode()
        continue
      }

      const sectionSeen = seenBySection.get(currentHeading)
      if (!sectionSeen) {
        node = walker.nextNode()
        continue
      }

      const item = makeFeedItem(url.href, itemTitle)
      const key = `${item.url.replace(/\/$/, '')}|${item.title.toLowerCase()}`
      if (!sectionSeen.has(key)) {
        sectionSeen.add(key)
        sections.get(currentHeading)?.push(item)
      }
    }

    node = walker.nextNode()
  }

  return headingOrder
    .map((title) => ({ title, wing, items: (sections.get(title) ?? []).slice(0, maxItems) }))
    .filter((section) => section.items.length > 0)
}

export function parseHomepage(html: string, baseUrl: string): HomeFeed {
  const doc = parseDoc(html, baseUrl)

  return {
    stories: parseFeedItems(html, baseUrl).slice(0, 40),
    sections: collectHeadingSections(doc, baseUrl, 'browse'),
  }
}

function parseSupplementalSource(source: SupplementalSource, html?: string): HomeSection[] {
  if (source.mode === 'static') {
    return [{ title: source.title, wing: source.wing, items: source.items ?? [] }]
  }

  if (!source.url || !html) return []
  const doc = parseDoc(html, source.url)
  const maxItems = source.maxItems ?? 12

  if (source.mode === 'community') {
    return collectCommunitySections(doc, source.url, source.title, maxItems)
  }

  let items: FeedItem[] = []

  if (source.mode === 'timeline') items = collectTimelineEntries(doc, source.url, maxItems)
  if (source.mode === 'links') items = collectLinks(doc, source.url, maxItems)
  if (source.mode === 'comments') items = collectCommentEntries(doc, source.url, maxItems)
  if (source.mode === 'jobs') items = collectJobEntries(doc, source.url, maxItems)
  if (source.mode === 'incidents') items = collectIncidentEntries(doc, source.url, maxItems)
  if (source.mode === 'patrol') items = collectPatrolEntries(doc, source.url, maxItems)
  if (source.mode === 'paragraphs') items = collectParagraphEntries(doc, source.url, maxItems)
  if (source.mode === 'booked') items = collectBookedEntries(doc, source.url, maxItems)

  if (items.length === 0) return []
  return [{ title: source.title, wing: source.wing, items }]
}

export async function fetchFeed(): Promise<HomeFeed> {
  const homeHtml = await fetchViaProxy(HOME_URL)
  const home = parseHomepage(homeHtml, HOME_URL)

  const supplemental = await Promise.allSettled(
    SUPPLEMENTAL_SOURCES.map(async (source) => {
      if (source.mode === 'static') return parseSupplementalSource(source)
      const html = await fetchViaProxy(source.url ?? HOME_URL)
      return parseSupplementalSource(source, html)
    }),
  )

  return {
    stories: home.stories,
    sections: [
      ...home.sections,
      ...supplemental.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])),
    ],
  }
}
