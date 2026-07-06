import { useEffect, useMemo, useRef, useState } from 'react'
import 'leaflet/dist/leaflet.css'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { FeedItem, FeedWing, HomeFeed, HomeSection } from '../utils/parseFeed'
import { ArticlePreview } from './ArticlePreview'
import { fetchPreview } from '../utils/fetchPreview'
import { fetchTextViaProxy } from '../utils/proxy'
import { getBadgeMeta } from '../utils/badgeMeta'
import styles from './FeedView.module.css'

function isLocoUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h === 'lostcoastoutpost.com' || h === 'www.lostcoastoutpost.com'
  } catch {
    return false
  }
}

interface FeedViewProps {
  home: HomeFeed
  loading: boolean
  error: string | null
  onSelectArticle: (url: string) => void
  onRefresh: () => void
  activeWing?: WingKey
  onWingChange?: (wing: WingKey) => void
}

export type WingKey = FeedWing

const WINGS: Array<{ key: WingKey; label: string; icon: string }> = [
  { key: 'feed', label: 'Feed', icon: 'ri-rss-fill' },
  { key: 'watch', label: 'Watch', icon: 'ri-shield-star-fill' },
  { key: 'events', label: 'Events', icon: 'ri-calendar-event-fill' },
  { key: 'media', label: 'Media', icon: 'ri-broadcast-fill' },
  { key: 'records', label: 'Records', icon: 'ri-archive-stack-fill' },
  { key: 'market', label: 'Market', icon: 'ri-store-3-fill' },
  { key: 'communities', label: 'Towns', icon: 'ri-community-fill' },
  { key: 'browse', label: 'Browse', icon: 'ri-layout-grid-line' },
]

const WING_TITLES: Record<WingKey, string> = {
  feed: 'Latest Highlight',
  watch: 'Cop Watch',
  events: 'Events + Lookahead',
  media: 'Media + On Air',
  records: 'Records + Public Logs',
  market: 'Jobs + Marketplace',
  communities: 'Community Pages',
  browse: 'Browse Sections',
}

const WING_EMPTY: Record<WingKey, string> = {
  feed: 'No feed sections found in this snapshot.',
  watch: 'No law-enforcement watch sections found in this snapshot.',
  events: 'No event sections found in this snapshot.',
  media: 'No media sections found in this snapshot.',
  records: 'No record sections found in this snapshot.',
  market: 'No market sections found in this snapshot.',
  communities: 'No community sections found in this snapshot.',
  browse: 'No browse sections found in this snapshot.',
}

const leadPreviewCache = new Map<string, { imageUrl: string | null; description: string | null }>()
const streamThumbCache = new Map<string, string | null>()

function firstSentence(value: string): string {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return ''
  const match = trimmed.match(/^(.+?[.!?])(?:\s|$)/)
  return (match?.[1] ?? trimmed).trim()
}

function deriveLeadDescription(excerpt: string | null, previewText: string): string | null {
  const fromExcerpt = firstSentence(excerpt ?? '')
  if (fromExcerpt.length >= 24) return fromExcerpt

  const firstLine = previewText
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)

  if (!firstLine) return null
  const fromPreview = firstSentence(firstLine)
  return fromPreview.length > 0 ? fromPreview : null
}

function toSlug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

function canonicalItemUrl(url: string) {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}`.toLowerCase()
  } catch {
    return url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase()
  }
}

function itemKey(item: FeedItem) {
  return canonicalItemUrl(item.url)
}

function mergeFeedItems(primary: FeedItem, secondary: FeedItem): FeedItem {
  return {
    ...primary,
    title: primary.title.length >= secondary.title.length ? primary.title : secondary.title,
    date: primary.date ?? secondary.date,
    type: primary.type ?? secondary.type,
    readable: primary.readable || secondary.readable,
    summary: primary.summary ?? secondary.summary,
    meta: primary.meta ?? secondary.meta,
  }
}

function parseMetaTimestamp(item: FeedItem): number | null {
  const raw = item.meta?.trim()
  if (!raw) return null

  const parts = raw.split('·').map((part) => part.trim()).filter(Boolean)
  const timePart = parts.length > 0 ? parts[parts.length - 1] : undefined
  if (!timePart || !/[ap]\.m\./i.test(timePart) && !/[ap]\.m/i.test(timePart)) return null

  const now = new Date()
  let baseDate: Date | null = null
  const heading = parts[0]?.toLowerCase()

  if (heading === 'today') {
    baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  } else if (heading === 'yesterday') {
    baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  } else if (item.date) {
    const parsed = new Date(item.date)
    if (!Number.isNaN(parsed.getTime())) {
      baseDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
    }
  }

  if (!baseDate) return null

  const match = timePart.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.m\.?/i)
  if (!match) return null

  let hours = parseInt(match[1], 10)
  const minutes = match[2] ? parseInt(match[2], 10) : 0
  const meridiem = match[3].toLowerCase()

  if (meridiem === 'p' && hours !== 12) hours += 12
  if (meridiem === 'a' && hours === 12) hours = 0

  baseDate.setHours(hours, minutes, 0, 0)
  return baseDate.getTime()
}

function formatTimeLabel(timestamp: number | null): string | null {
  if (timestamp === null) return null
  const date = new Date(timestamp)
  let hours = date.getHours()
  const minutes = date.getMinutes()
  const meridiem = hours >= 12 ? 'PM' : 'AM'

  if (hours === 0) hours = 12
  else if (hours > 12) hours -= 12

  return `${hours}:${String(minutes).padStart(2, '0')} ${meridiem}`
}

function ordinalSuffix(value: number): string {
  const remainder = value % 100
  if (remainder >= 11 && remainder <= 13) return 'th'
  if (value % 10 === 1) return 'st'
  if (value % 10 === 2) return 'nd'
  if (value % 10 === 3) return 'rd'
  return 'th'
}

function formatDayLabel(timestamp: number | null, fallbackDate: string | null): string {
  if (timestamp !== null) {
    const date = new Date(timestamp)
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const itemDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
    const diffDays = Math.round((today - itemDay) / 86400000)

    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'

    const month = date.toLocaleString('en-US', { month: 'long' })
    const day = date.getDate()
    return `${month} ${day}${ordinalSuffix(day)}`
  }

  return fallbackDate ?? 'Earlier'
}

function groupStreamStories(items: FeedItem[]) {
  const groups: Array<{ label: string; items: FeedItem[] }> = []

  for (const item of items) {
    const timestamp = parseMetaTimestamp(item)
    const label = formatDayLabel(timestamp, item.date)
    const current = groups[groups.length - 1]

    if (current?.label === label) {
      current.items.push(item)
      continue
    }

    groups.push({ label, items: [item] })
  }

  return groups
}

type DashboardSort = 'priority' | 'recent'

interface DashboardRow {
  item: FeedItem
  wing: WingKey
  sectionTitle: string
  timestamp: number | null
  category: string
  location: string
  recordKind: 'Article' | 'Report'
  severity: number
  searchBlob: string
}

interface ServiceGeoPoint {
  canonicalUrl: string
  incidentHashId: string | null
  lat: number
  lon: number
}

const SEARCH_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'near', 'over', 'under', 'after', 'before', 'this', 'that', 'there', 'here',
  'report', 'incident', 'update', 'live', 'county', 'humboldt', 'watch',
])

const PLACE_LOOKUP: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Eureka', pattern: /\beureka\b/i },
  { label: 'Arcata', pattern: /\barcata\b/i },
  { label: 'McKinleyville', pattern: /\bmckinleyville\b/i },
  { label: 'Fortuna', pattern: /\bfortuna\b/i },
  { label: 'Ferndale', pattern: /\bferndale\b/i },
  { label: 'Trinidad', pattern: /\btrinidad\b/i },
  { label: 'Blue Lake', pattern: /\bblue lake\b/i },
  { label: 'Rio Dell', pattern: /\brio dell\b/i },
  { label: 'Garberville', pattern: /\bgarberville\b/i },
  { label: 'Willow Creek', pattern: /\bwillow creek\b/i },
  { label: 'Samoa', pattern: /\bsamoa\b/i },
  { label: 'SoHum', pattern: /\bsohum\b|\bsouthern humboldt\b/i },
  { label: 'East County', pattern: /\beast county\b/i },
  { label: 'Countywide', pattern: /\bhumboldt county\b/i },
]

const LOCATION_COORDS: Record<string, { lat: number; lon: number }> = {
  Eureka: { lat: 40.8021, lon: -124.1637 },
  Arcata: { lat: 40.8665, lon: -124.0828 },
  McKinleyville: { lat: 40.9465, lon: -124.1006 },
  Fortuna: { lat: 40.5982, lon: -124.1573 },
  Ferndale: { lat: 40.5762, lon: -124.2639 },
  Trinidad: { lat: 41.0593, lon: -124.1439 },
  'Blue Lake': { lat: 40.8793, lon: -123.9837 },
  'Rio Dell': { lat: 40.4993, lon: -124.1062 },
  Garberville: { lat: 40.1008, lon: -123.7956 },
  'Willow Creek': { lat: 40.9396, lon: -123.6317 },
  Samoa: { lat: 40.7932, lon: -124.2145 },
  SoHum: { lat: 40.1037, lon: -123.7893 },
  'East County': { lat: 40.9107, lon: -123.6993 },
  Countywide: { lat: 40.745, lon: -123.95 },
  Unspecified: { lat: 40.745, lon: -123.95 },
}

function mapHrefForLocation(label: string): string {
  const query = `${label}, Humboldt County, CA`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

function extractIncidentHashId(url: string): string | null {
  const match = url.match(/#incident-\d+/i)
  return match ? match[0].toLowerCase() : null
}

function safeNumber(value: unknown): number | null {
  if (typeof value !== 'number' || Number.isNaN(value)) return null
  return value
}

function parseServiceGeoJson(raw: string): ServiceGeoPoint[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { features?: unknown[] }).features)) {
    return []
  }

  const features = (parsed as { features: unknown[] }).features
  const points: ServiceGeoPoint[] = []

  for (const feature of features) {
    const geometry = (feature as { geometry?: { type?: unknown; coordinates?: unknown[] } }).geometry
    const props = (feature as { properties?: { url?: unknown } }).properties
    if (!geometry || geometry.type !== 'Point' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) continue

    const lon = safeNumber(geometry.coordinates[0])
    const lat = safeNumber(geometry.coordinates[1])
    if (lat === null || lon === null) continue

    const url = typeof props?.url === 'string' ? props.url : null
    if (!url) continue

    points.push({
      canonicalUrl: canonicalItemUrl(url),
      incidentHashId: extractIncidentHashId(url),
      lat,
      lon,
    })
  }

  return points
}

function WatchMapRecenter({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap()

  useEffect(() => {
    map.flyTo([lat, lon], Math.max(map.getZoom(), 10), { duration: 0.5 })
  }, [lat, lon, map])

  return null
}

function inferCategory(wing: WingKey, sectionTitle: string, item: FeedItem): string {
  const text = `${sectionTitle} ${item.title} ${item.summary ?? ''} ${item.meta ?? ''}`.toLowerCase()
  if (/\b(booked|arrest|jail|warrant|suspect|chp|patrol|law enforcement|sheriff|police)\b/.test(text)) return 'Enforcement'
  if (/\b(fire|hazmat|smoke|evacuation)\b/.test(text)) return 'Fire/Hazmat'
  if (/\b(collision|traffic|road|highway|vehicle|lane|closure|crash)\b/.test(text)) return 'Traffic'
  if (/\b(medical|ambulance|ems|hospital)\b/.test(text)) return 'Medical'
  if (/\b(agenda|meeting|council|board|hearing|judge|court)\b/.test(text)) return 'Civic/Legal'
  if (/\b(weather|rain|wind|storm|flood|quake|earthquake)\b/.test(text)) return 'Environment'
  if (/\b(job|hiring|open house|real estate|classies|contractor)\b/.test(text)) return 'Market'
  if (/\b(radio|on air|media|timeline|elsewhere|comment)\b/.test(text)) return 'Media'
  if (wing === 'events') return 'Events'
  if (wing === 'communities') return 'Community'
  if (wing === 'records') return 'Records'
  return 'General'
}

function inferSeverity(category: string, item: FeedItem): number {
  const text = `${item.title} ${item.summary ?? ''} ${item.meta ?? ''}`.toLowerCase()
  let score = 0

  if (category === 'Enforcement' || category === 'Fire/Hazmat' || category === 'Traffic') score += 3
  if (/\b(urgent|major|fatal|armed|stolen|pursuit|closure|hazmat|evacuation)\b/.test(text)) score += 3
  if (/\b(incident|collision|fire|arrest|booked|warrant)\b/.test(text)) score += 2
  if ((item.meta ?? '').length > 0) score += 1
  if ((item.summary ?? '').length > 0) score += 1

  return score
}

function inferLocation(sectionTitle: string, item: FeedItem): string {
  const text = `${sectionTitle} ${item.title} ${item.summary ?? ''} ${item.meta ?? ''}`
  for (const place of PLACE_LOOKUP) {
    if (place.pattern.test(text)) return place.label
  }
  return 'Unspecified'
}

function inferRecordKind(wing: WingKey, sectionTitle: string, item: FeedItem): 'Article' | 'Report' {
  const section = sectionTitle.toLowerCase()
  const url = item.url.toLowerCase()

  const explicitReportSection = /chp watch|patrolled|booked|judged|hazmat|timeline/.test(section)
  const explicitReportPath = /\/chpwatch\/|\/patrolled\/|\/booked\/|\/judged\/|\/hazmat\//.test(url)
  const articlePath = /\/\d{4}\/[a-z]{3}\/\d+\//.test(url)

  if (explicitReportSection || explicitReportPath) return 'Report'
  if (item.readable && articlePath) return 'Article'
  if (!item.readable) return 'Report'
  if (wing === 'feed' || wing === 'media' || wing === 'events') return 'Article'
  return 'Report'
}

function buildDashboardRows(home: HomeFeed, integratedSections: HomeSection[]): DashboardRow[] {
  const merged = new Map<string, { item: FeedItem; wing: WingKey; sectionTitle: string; order: number }>()
  let order = 0

  const push = (item: FeedItem, wing: WingKey, sectionTitle: string) => {
    const key = itemKey(item)
    const existing = merged.get(key)

    if (!existing) {
      merged.set(key, { item, wing, sectionTitle, order })
      order += 1
      return
    }

    const nextItem = mergeFeedItems(existing.item, item)
    const preferNextWing = wing === 'watch' && existing.wing !== 'watch'

    merged.set(key, {
      item: nextItem,
      wing: preferNextWing ? wing : existing.wing,
      sectionTitle: preferNextWing ? sectionTitle : existing.sectionTitle,
      order: existing.order,
    })
  }

  for (const story of home.stories) {
    push(story, 'feed', 'Home Stories')
  }

  for (const section of integratedSections) {
    for (const item of section.items) {
      push(item, section.wing, section.title)
    }
  }

  const rows: DashboardRow[] = []

  for (const value of merged.values()) {
    const timestamp = parseMetaTimestamp(value.item)
    const category = inferCategory(value.wing, value.sectionTitle, value.item)
    const location = inferLocation(value.sectionTitle, value.item)
    const recordKind = inferRecordKind(value.wing, value.sectionTitle, value.item)
    const severity = inferSeverity(category, value.item)
    const searchBlob = [
      value.item.title,
      value.item.summary,
      value.item.meta,
      value.sectionTitle,
      value.wing,
      category,
      location,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    rows.push({
      item: value.item,
      wing: value.wing,
      sectionTitle: value.sectionTitle,
      timestamp,
      category,
      location,
      recordKind,
      severity,
      searchBlob,
    })
  }

  return rows
}

function renderBadge(type: string) {
  const { label, icon } = getBadgeMeta(type)

  return (
    <span className={styles.badge}>
      <i className={icon} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

function SectionList({
  title,
  items,
  onSelectArticle,
  id,
  maxItems = 6,
}: {
  title: string
  items: FeedItem[]
  onSelectArticle: (url: string) => void
  id?: string
  maxItems?: number
}) {
  if (items.length === 0) return null
  const visibleItems = items.slice(0, maxItems)
  const hiddenCount = items.length - visibleItems.length

  return (
    <section className={styles.sectionCard}>
      {id && <div id={id} className={styles.anchorOffset} />}
      <h3 className={styles.sectionTitle}>{title}</h3>
      <ul className={styles.sectionList}>
        {visibleItems.map((item) => (
          <li key={`${title}-${item.url}-${item.title}`}>
            <button
              className={styles.sectionItem}
              onClick={() => {
                if (isLocoUrl(item.url)) onSelectArticle(item.url)
                else window.open(item.url, '_blank', 'noopener,noreferrer')
              }}
            >
              <span className={styles.sectionItemBody}>
                {item.meta && <span className={styles.sectionItemMeta}>{item.meta}</span>}
                <span className={styles.sectionItemTitle}>{item.title}</span>
                {item.summary && <span className={styles.sectionItemSummary}>{item.summary}</span>}
              </span>
              <i className="ri-external-link-line" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {hiddenCount > 0 && <p className={styles.sectionMore}>+{hiddenCount} more links</p>}
    </section>
  )
}

function renderSectionGrid({
  wing,
  sections,
  onSelectArticle,
  maxItems,
}: {
  wing: WingKey
  sections: HomeSection[]
  onSelectArticle: (url: string) => void
  maxItems: number
}) {
  return (
    <div key={`wing-${wing}`} className={`${styles.wingPane} ${styles.wingGrid}`}>
      {sections.length > 0 ? sections.map((section) => (
        <SectionList
          key={`${wing}-${section.title}`}
          id={`section-${toSlug(section.title)}`}
          title={section.title}
          items={section.items}
          maxItems={maxItems}
          onSelectArticle={onSelectArticle}
        />
      )) : <p className={styles.emptyWing}>{WING_EMPTY[wing]}</p>}
    </div>
  )
}

export function FeedView({ home, loading, error, onSelectArticle, onRefresh, activeWing: externalWing, onWingChange }: FeedViewProps) {
  const [previewItem, setPreviewItem] = useState<FeedItem | null>(null)
  const [activeWing, setActiveWing] = useState<WingKey>(externalWing ?? 'feed')
  const [leadImageUrl, setLeadImageUrl] = useState<string | null>(null)
  const [leadDescription, setLeadDescription] = useState<string | null>(null)
  const [streamThumbs, setStreamThumbs] = useState<Record<string, string | null>>({})
  const [watchQuery, setWatchQuery] = useState('')
  const [watchIncidentFilter, setWatchIncidentFilter] = useState('all')
  const [watchLocationFilter, setWatchLocationFilter] = useState('all')
  const [watchSort, setWatchSort] = useState<DashboardSort>('priority')
  const [watchFocusUrl, setWatchFocusUrl] = useState<string | null>(null)
  const [serviceGeoPoints, setServiceGeoPoints] = useState<ServiceGeoPoint[]>([])
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const integratedSections = useMemo(
    () => home.sections.filter((section) => section.items.length > 0 && section.title !== 'HOME'),
    [home.sections],
  )
  const feedSections = useMemo(() => integratedSections.filter((section) => section.wing === 'feed'), [integratedSections])
  const eventSections = useMemo(() => integratedSections.filter((section) => section.wing === 'events'), [integratedSections])
  const mediaSections = useMemo(() => integratedSections.filter((section) => section.wing === 'media'), [integratedSections])
  const recordSections = useMemo(() => integratedSections.filter((section) => section.wing === 'records'), [integratedSections])
  const marketSections = useMemo(() => integratedSections.filter((section) => section.wing === 'market'), [integratedSections])
  const communitySections = useMemo(() => integratedSections.filter((section) => section.wing === 'communities'), [integratedSections])
  const browseSections = useMemo(() => integratedSections.filter((section) => section.wing === 'browse'), [integratedSections])
  const dashboardRows = useMemo(() => buildDashboardRows(home, integratedSections), [home, integratedSections])
  const reportRows = useMemo(() => dashboardRows.filter((row) => row.recordKind === 'Report'), [dashboardRows])
  const incidentTypeOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of reportRows) {
      counts.set(row.category, (counts.get(row.category) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1])
  }, [reportRows])
  const locationOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of reportRows) {
      if (watchIncidentFilter !== 'all' && row.category !== watchIncidentFilter) continue
      counts.set(row.location, (counts.get(row.location) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1])
  }, [reportRows, watchIncidentFilter])
  const watchRows = useMemo(() => {
    const query = watchQuery.trim().toLowerCase()
    return reportRows
      .filter((row) => {
        if (watchIncidentFilter !== 'all' && row.category !== watchIncidentFilter) return false
        if (watchLocationFilter !== 'all' && row.location !== watchLocationFilter) return false
        if (query.length > 0 && !row.searchBlob.includes(query)) return false
        return true
      })
      .sort((left, right) => {
        if (watchSort === 'priority') {
          if (left.severity !== right.severity) return right.severity - left.severity
        }
        if (left.timestamp !== null && right.timestamp !== null && left.timestamp !== right.timestamp) {
          return right.timestamp - left.timestamp
        }
        if (left.timestamp !== null && right.timestamp === null) return -1
        if (left.timestamp === null && right.timestamp !== null) return 1
        return right.item.title.localeCompare(left.item.title)
      })
  }, [reportRows, watchIncidentFilter, watchLocationFilter, watchQuery, watchSort])
  const focusedWatch = (() => {
    if (watchRows.length === 0) return null
    if (!watchFocusUrl) return watchRows[0]
    return watchRows.find((row) => row.item.url === watchFocusUrl) ?? watchRows[0]
  })()
  const mapPoints = useMemo(() => {
    const byUrl = new Map<string, ServiceGeoPoint>()
    const byIncidentHash = new Map<string, ServiceGeoPoint>()

    for (const point of serviceGeoPoints) {
      byUrl.set(point.canonicalUrl, point)
      if (point.incidentHashId) byIncidentHash.set(point.incidentHashId, point)
    }

    return watchRows.map((row) => {
      const urlKey = canonicalItemUrl(row.item.url)
      const hashKey = extractIncidentHashId(row.item.url)
      const match = byUrl.get(urlKey) ?? (hashKey ? byIncidentHash.get(hashKey) : undefined)

      if (match) {
        return {
          key: `${row.item.url}-svc`,
          lat: match.lat,
          lon: match.lon,
          row,
          source: 'service' as const,
        }
      }

      const fallback = LOCATION_COORDS[row.location] ?? LOCATION_COORDS.Unspecified
      return {
        key: `${row.item.url}-fallback`,
        lat: fallback.lat,
        lon: fallback.lon,
        row,
        source: 'fallback' as const,
      }
    })
  }, [serviceGeoPoints, watchRows])
  const mapCenter = (() => {
    if (focusedWatch) {
      const focusedPoint = mapPoints.find((point) => point.row.item.url === focusedWatch.item.url)
      if (focusedPoint) return { lat: focusedPoint.lat, lon: focusedPoint.lon }
      return LOCATION_COORDS[focusedWatch.location] ?? LOCATION_COORDS.Unspecified
    }
    if (mapPoints.length > 0) {
      return { lat: mapPoints[0].lat, lon: mapPoints[0].lon }
    }
    return LOCATION_COORDS.Unspecified
  })()
  const linkedRows = useMemo(() => {
    if (!focusedWatch) return []

    const sameLocation = watchRows.filter(
      (row) => row.item.url !== focusedWatch.item.url && row.location === focusedWatch.location,
    )

    if (sameLocation.length > 0) {
      return sameLocation.slice(0, 8)
    }

    return watchRows.filter((row) => row.item.url !== focusedWatch.item.url).slice(0, 8)
  }, [focusedWatch, watchRows])
  const relatedArticle = useMemo(() => {
    if (!focusedWatch) return null

    const titleKeywords = focusedWatch.item.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 3 && !SEARCH_STOP_WORDS.has(token))

    let best: { row: DashboardRow; score: number } | null = null

    for (const row of dashboardRows) {
      if (row.recordKind !== 'Article') continue

      let score = 0
      if (row.location === focusedWatch.location) score += 4
      if (row.category === focusedWatch.category) score += 3

      const text = row.searchBlob
      for (const token of titleKeywords) {
        if (text.includes(token)) score += 1
      }

      if (score === 0) continue
      if (!best || score > best.score) {
        best = { row, score }
      }
    }

    return best?.row.item ?? null
  }, [dashboardRows, focusedWatch])

  useEffect(() => {
    if (watchRows.length === 0) {
      setWatchFocusUrl(null)
      return
    }
    if (!watchFocusUrl || !watchRows.some((row) => row.item.url === watchFocusUrl)) {
      setWatchFocusUrl(watchRows[0].item.url)
    }
  }, [watchRows, watchFocusUrl])

  useEffect(() => {
    let cancelled = false

    const services = [
      'https://lostcoastoutpost.com/chpwatch/service/?nocache=1',
      'https://lostcoastoutpost.com/patrolled/service/?nocache=1',
      'https://lostcoastoutpost.com/hazmat/service/?nocache=1',
    ]

    Promise.allSettled(services.map((url) => fetchTextViaProxy(url)))
      .then((results) => {
        if (cancelled) return
        const points = results.flatMap((result) =>
          result.status === 'fulfilled' ? parseServiceGeoJson(result.value) : [],
        )
        setServiceGeoPoints(points)
      })
      .catch(() => {
        if (!cancelled) setServiceGeoPoints([])
      })

    return () => {
      cancelled = true
    }
  }, [])

  const leadStory = home.stories[0] ?? null
  const streamStories = (() => {
    const merged = new Map<string, { item: FeedItem; sourceOrder: number }>()
    let order = 0

    const push = (item: FeedItem) => {
      const key = itemKey(item)
      if (leadStory && key === itemKey(leadStory)) return

      const existing = merged.get(key)
      if (existing) {
        merged.set(key, {
          item: mergeFeedItems(existing.item, item),
          sourceOrder: existing.sourceOrder,
        })
        return
      }

      merged.set(key, { item, sourceOrder: order })
      order += 1
    }

    for (const item of home.stories.slice(1)) {
      push(item)
    }

    for (const item of feedSections.flatMap((section) => section.items)) {
      push(item)
    }

    return Array.from(merged.values())
      .sort((left, right) => {
        const leftTime = parseMetaTimestamp(left.item)
        const rightTime = parseMetaTimestamp(right.item)

        if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
          return rightTime - leftTime
        }

        if (leftTime !== null && rightTime === null) return -1
        if (leftTime === null && rightTime !== null) return 1

        return left.sourceOrder - right.sourceOrder
      })
      .map((entry) => entry.item)
  })()
  const streamGroups = groupStreamStories(streamStories)

  function openItem(item: FeedItem) {
    if (isLocoUrl(item.url)) onSelectArticle(item.url)
    else window.open(item.url, '_blank', 'noopener,noreferrer')
  }

  function renderWingNav() {
    return (
      <aside className={styles.navCol}>
        <nav className={styles.iconNav} aria-label="Content wings">
          {WINGS.map((wing) => (
            <button
              key={`nav-${wing.key}`}
              type="button"
              className={`${styles.navBtn} ${wing.key === activeWing ? styles.navBtnActive : ''}`}
              onClick={() => handleWingSelect(wing.key)}
              aria-label={wing.label}
              title={wing.label}
            >
              <span className={styles.navBtnIcon} aria-hidden="true">
                <i className={wing.icon} aria-hidden="true" />
              </span>
              <span className={styles.navBtnLabel}>{wing.label}</span>
            </button>
          ))}
        </nav>
      </aside>
    )
  }

  useEffect(() => {
    return () => {
      if (showTimer.current) clearTimeout(showTimer.current)
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [])

  useEffect(() => {
    if (externalWing && externalWing !== activeWing) {
      setActiveWing(externalWing)
    }
  }, [activeWing, externalWing])

  useEffect(() => {
    let cancelled = false

    if (!leadStory || !isLocoUrl(leadStory.url)) {
      setLeadImageUrl(null)
      setLeadDescription(null)
      return
    }

    const cached = leadPreviewCache.get(leadStory.url)
    if (cached !== undefined) {
      setLeadImageUrl(cached.imageUrl)
      setLeadDescription(cached.description)
      return
    }

    setLeadImageUrl(null)
    setLeadDescription(null)

    fetchPreview(leadStory.url)
      .then((data) => {
        if (cancelled) return
        const next = {
          imageUrl: data.leadImageUrl ?? null,
          description: deriveLeadDescription(data.excerpt, data.leadPreviewText ?? data.previewText),
        }
        leadPreviewCache.set(leadStory.url, next)
        setLeadImageUrl(next.imageUrl)
        setLeadDescription(next.description)
      })
      .catch(() => {
        if (cancelled) return
        leadPreviewCache.set(leadStory.url, { imageUrl: null, description: null })
      })

    return () => {
      cancelled = true
    }
  }, [leadStory?.url])

  useEffect(() => {
    let cancelled = false

    if (activeWing !== 'feed' || streamStories.length === 0) return () => {
      cancelled = true
    }

    const prime = streamStories.slice(0, 12)
    const initial: Record<string, string | null> = {}
    const toFetch = prime.filter((item) => {
      const cached = streamThumbCache.get(item.url)
      if (cached !== undefined) {
        initial[item.url] = cached
        return false
      }
      return isLocoUrl(item.url)
    })

    if (Object.keys(initial).length > 0) {
      setStreamThumbs((prev) => ({ ...initial, ...prev }))
    }

    if (toFetch.length === 0) return () => {
      cancelled = true
    }

    const load = async () => {
      for (const item of toFetch) {
        if (cancelled) return
        try {
          const data = await fetchPreview(item.url)
          const imageUrl = data.leadImageUrl ?? null
          streamThumbCache.set(item.url, imageUrl)
          if (!cancelled) {
            setStreamThumbs((prev) => ({ ...prev, [item.url]: imageUrl }))
          }
        } catch {
          streamThumbCache.set(item.url, null)
          if (!cancelled) {
            setStreamThumbs((prev) => ({ ...prev, [item.url]: null }))
          }
        }
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [activeWing, streamStories])

  function handleWingSelect(wing: WingKey) {
    setActiveWing(wing)
    onWingChange?.(wing)
  }

  function handleCardEnter(item: FeedItem) {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    showTimer.current = setTimeout(() => {
      setPreviewItem(item)
    }, 80)
  }

  function handleCardLeave() {
    if (showTimer.current) clearTimeout(showTimer.current)
    hideTimer.current = setTimeout(() => setPreviewItem(null), 180)
  }

  function handlePreviewEnter() {
    if (hideTimer.current) clearTimeout(hideTimer.current)
  }

  if (loading) {
    return (
      <div className={styles.layout}>
        {renderWingNav()}
        <div className={styles.stateWrap}>
          <div className={styles.skeletons}>
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className={styles.skeleton}>
                <div className={styles.skeletonMeta} />
                <div className={styles.skeletonTitle} style={{ width: `${70 + (i % 4) * 7}%` }} />
              </div>
            ))}
          </div>
        </div>
        <aside className={styles.previewCol}>
          <ArticlePreview item={null} onOpen={onSelectArticle} />
        </aside>
      </div>
    )
  }

  if (error) {
    return (
      <div className={styles.layout}>
        {renderWingNav()}
        <div className={styles.stateWrap}>
          <div className={styles.errorBox} role="alert">
            <p>{error}</p>
            <button className={styles.retryBtn} onClick={onRefresh}>Try again</button>
          </div>
        </div>
        <aside className={styles.previewCol}>
          <ArticlePreview item={null} onOpen={onSelectArticle} />
        </aside>
      </div>
    )
  }

  return (
    <div className={styles.layout}>
      {renderWingNav()}

      <div className={styles.feed}>
        <div className={styles.feedHeader}>
          <div className={styles.feedTitleRow}>
            <h2 className={styles.feedTitle}>
              {WING_TITLES[activeWing]}
            </h2>
          </div>
          <button className={styles.refreshBtn} onClick={onRefresh} title="Refresh feed" aria-label="Refresh feed">
            <i className="ri-refresh-line" aria-hidden="true" />
          </button>
        </div>

        {activeWing === 'feed' && (
          <div key="wing-feed" className={styles.wingPane}>
            {leadStory && (
              <section className={styles.leadCard}>
                <div className={styles.leadThumbWrap}>
                  {leadImageUrl ? (
                    <img className={styles.leadThumb} src={leadImageUrl} alt="Lead story" />
                  ) : (
                    <div className={styles.leadThumbFallback} aria-hidden="true">
                      <i className="ri-image-line" aria-hidden="true" />
                    </div>
                  )}
                </div>

                <div className={styles.leadBody}>
                  <div className={styles.leadMeta}>
                    {leadStory.type && renderBadge(leadStory.type)}
                    {leadStory.date && <span className={styles.cardDate}>{leadStory.date}</span>}
                    <span className={styles.leadTag}></span>
                  </div>
                  <h3 className={styles.leadTitle}>{leadStory.title}</h3>
                  {leadDescription && <p className={styles.leadDescription}>{leadDescription}</p>}

                  <button
                    className={styles.leadBtn}
                    onClick={() => openItem(leadStory)}
                    onMouseEnter={() => isLocoUrl(leadStory.url) && handleCardEnter(leadStory)}
                    onFocus={() => isLocoUrl(leadStory.url) && handleCardEnter(leadStory)}
                    onMouseLeave={handleCardLeave}
                    onBlur={handleCardLeave}
                  >
                    Open Story
                    <i className="ri-arrow-right-line" aria-hidden="true" />
                  </button>
                </div>
              </section>
            )}

            <section className={styles.streamBlock}>
              {streamGroups.map((group) => (
                <section key={group.label} className={styles.streamGroup}>
                  <div className={styles.streamHeader}>
                    <h3 className={styles.streamTitle}>{group.label}</h3>
                  </div>

                  <ol className={styles.list}>
                    {group.items.map((item) => {
                      const timeLabel = formatTimeLabel(parseMetaTimestamp(item))

                      return (
                        <li key={item.url}>
                          <button
                            className={styles.card}
                            onClick={() => openItem(item)}
                            onMouseEnter={() => isLocoUrl(item.url) && handleCardEnter(item)}
                            onFocus={() => isLocoUrl(item.url) && handleCardEnter(item)}
                            onMouseLeave={handleCardLeave}
                            onBlur={handleCardLeave}
                          >
                            <div className={styles.cardMain}>
                              <div className={styles.cardText}>
                                <div className={styles.cardMeta}>
                                  {item.type && renderBadge(item.type)}
                                  {timeLabel && (
                                    <span className={`${styles.cardDate} ${styles.cardTime}`}>{timeLabel}</span>
                                  )}
                                </div>
                                <span className={styles.cardTitle}>{item.title}</span>
                              </div>

                              {streamThumbs[item.url] && (
                                <span className={styles.cardThumbWrap} aria-hidden="true">
                                  <img className={styles.cardThumb} src={streamThumbs[item.url] ?? ''} alt="" />
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              ))}
            </section>

            <p className={styles.feedFooter}>Use the left rail to pivot across feed, watch, events, media, records, market, communities, and browse views.</p>
          </div>
        )}

        {activeWing === 'watch' && (
          <div className={styles.watchPane}>
            <section className={styles.watchControls}>
              <label className={styles.watchSearchWrap}>
                <i className="ri-search-line" aria-hidden="true" />
                <input
                  className={styles.watchSearch}
                  value={watchQuery}
                  onChange={(event) => setWatchQuery(event.target.value)}
                  placeholder="Search incidents, summaries, sections, places"
                />
              </label>

              <div className={styles.watchSortWrap}>
                <span>Sort</span>
                <select className={styles.watchSortSelect} value={watchSort} onChange={(event) => setWatchSort(event.target.value as DashboardSort)}>
                  <option value="priority">Priority</option>
                  <option value="recent">Most Recent</option>
                </select>
              </div>

              <div className={styles.watchFilterRow}>
                <div className={styles.watchSortWrap}>
                  <span>Incident</span>
                  <select
                    className={styles.watchSortSelect}
                    value={watchIncidentFilter}
                    onChange={(event) => {
                      setWatchIncidentFilter(event.target.value)
                      setWatchLocationFilter('all')
                    }}
                  >
                    <option value="all">All Types</option>
                    {incidentTypeOptions.map(([label, count]) => (
                      <option key={`incident-type-${label}`} value={label}>{label} ({count})</option>
                    ))}
                  </select>
                </div>

                <div className={styles.watchSortWrap}>
                  <span>Where</span>
                  <select
                    className={styles.watchSortSelect}
                    value={watchLocationFilter}
                    onChange={(event) => setWatchLocationFilter(event.target.value)}
                  >
                    <option value="all">All Areas</option>
                    {locationOptions.map(([label, count]) => (
                      <option key={`incident-area-${label}`} value={label}>{label} ({count})</option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {focusedWatch ? (
              <section className={styles.watchDashboard}>
                <article className={styles.watchMapStage}>
                  <MapContainer
                    center={[mapCenter.lat, mapCenter.lon]}
                    zoom={10}
                    scrollWheelZoom
                    className={styles.watchMapFrameHero}
                  >
                    <TileLayer
                      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <WatchMapRecenter lat={mapCenter.lat} lon={mapCenter.lon} />
                    {mapPoints.map((point) => {
                      const active = focusedWatch.item.url === point.row.item.url
                      return (
                        <CircleMarker
                          key={`map-point-${point.key}`}
                          center={[point.lat, point.lon]}
                          radius={active ? 9 : point.source === 'service' ? 6 : 5}
                          pathOptions={{
                            color: active ? '#c0392b' : '#4b5f75',
                            fillColor: active ? '#c0392b' : '#5f7388',
                            fillOpacity: active ? 0.72 : point.source === 'service' ? 0.5 : 0.35,
                            weight: active ? 2 : 1,
                          }}
                          eventHandlers={{
                            click: () => setWatchFocusUrl(point.row.item.url),
                          }}
                        >
                          <Tooltip direction="top" offset={[0, -2]} opacity={0.95}>
                            {point.row.location}: {point.row.category}
                          </Tooltip>
                        </CircleMarker>
                      )
                    })}
                  </MapContainer>
                  <div className={styles.watchMapOverlay}>
                    <p className={styles.watchMapKicker}>{focusedWatch.sectionTitle} · {focusedWatch.wing.toUpperCase()}</p>
                    <h3 className={styles.watchMapTitle}>{focusedWatch.item.title}</h3>
                    <div className={styles.watchFocusMetaRow}>
                      <span className={styles.watchFocusBadge}>{focusedWatch.recordKind}</span>
                      <span className={styles.watchFocusBadge}>{focusedWatch.category}</span>
                      <span className={styles.watchFocusBadge}>Area: {focusedWatch.location}</span>
                      <span className={styles.watchFocusBadge}>Severity: {focusedWatch.severity}</span>
                      {focusedWatch.timestamp !== null && <span className={styles.watchFocusBadge}>{formatTimeLabel(focusedWatch.timestamp)}</span>}
                    </div>
                    <div className={styles.watchMapActions}>
                      <a className={styles.watchMapAction} href={mapHrefForLocation(focusedWatch.location)} target="_blank" rel="noopener noreferrer">
                        Open Map
                        <i className="ri-map-pin-line" aria-hidden="true" />
                      </a>
                      <button className={styles.watchMapAction} type="button" onClick={() => openItem(focusedWatch.item)}>
                        Open Source
                        <i className="ri-external-link-line" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>

                <aside className={styles.watchRail}>
                  <h3 className={styles.watchRailTitle}>Live Queue</h3>
                  <ul className={styles.watchRailList}>
                    {watchRows.slice(0, 12).map((row) => {
                      const isActive = focusedWatch.item.url === row.item.url
                      return (
                        <li key={`${row.sectionTitle}-${row.item.url}`}>
                          <button
                            type="button"
                            className={`${styles.watchRailItem} ${isActive ? styles.watchRailItemActive : ''}`}
                            onClick={() => setWatchFocusUrl(row.item.url)}
                          >
                            <span className={styles.watchRailSection}>{row.recordKind} · {row.category} · {row.location}</span>
                            <span className={styles.watchRailHeadline}>{row.item.title}</span>
                            {row.item.meta && <span className={styles.watchRailMeta}>{row.item.meta}</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </aside>
              </section>
            ) : (
              <p className={styles.emptyWing}>No records match this search.</p>
            )}

            {focusedWatch && (
              <section className={styles.watchLinkedPanel}>
                <h3 className={styles.watchLinkedTitle}>Linked Activity Near {focusedWatch.location}</h3>
                <ul className={styles.watchLinkedList}>
                  {linkedRows.map((row) => (
                    <li key={`linked-${row.item.url}`}>
                      <button
                        type="button"
                        className={styles.watchLinkedItem}
                        onClick={() => setWatchFocusUrl(row.item.url)}
                      >
                        <span className={styles.watchLinkedMeta}>{row.recordKind} · {row.category} · {row.wing}</span>
                        <span className={styles.watchLinkedHeadline}>{row.item.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {activeWing === 'events' && (
          renderSectionGrid({ wing: 'events', sections: eventSections, onSelectArticle, maxItems: 12 })
        )}

        {activeWing === 'media' && (
          renderSectionGrid({ wing: 'media', sections: mediaSections, onSelectArticle, maxItems: 12 })
        )}

        {activeWing === 'records' && (
          renderSectionGrid({ wing: 'records', sections: recordSections, onSelectArticle, maxItems: 10 })
        )}

        {activeWing === 'market' && (
          renderSectionGrid({ wing: 'market', sections: marketSections, onSelectArticle, maxItems: 12 })
        )}

        {activeWing === 'communities' && (
          renderSectionGrid({ wing: 'communities', sections: communitySections, onSelectArticle, maxItems: 8 })
        )}

        {activeWing === 'browse' && (
          renderSectionGrid({ wing: 'browse', sections: browseSections, onSelectArticle, maxItems: 8 })
        )}
      </div>

      <aside
        className={`${styles.previewCol} ${activeWing === 'feed' || activeWing === 'watch' ? '' : styles.previewColMuted}`}
        onMouseEnter={activeWing === 'feed' ? handlePreviewEnter : undefined}
        onMouseLeave={activeWing === 'feed' ? handleCardLeave : undefined}
      >
        <div className={styles.previewStack}>
          <ArticlePreview item={activeWing === 'feed' ? previewItem : activeWing === 'watch' ? relatedArticle : null} onOpen={onSelectArticle} />
        </div>
      </aside>
    </div>
  )
}
