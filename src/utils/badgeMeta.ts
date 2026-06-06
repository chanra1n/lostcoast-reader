export interface BadgeMeta {
  label: string
  icon: string
}

const TYPE_LABELS: Record<string, string> = {
  Poll: 'Poll',
  'On Air': 'On Air',
  Booked: 'Booked',
  Nature: 'Nature',
}

const TYPE_ICONS: Record<string, string> = {
  Poll: 'ri-list-check-3',
  'On Air': 'ri-record-circle-line',
  Booked: 'ri-police-badge-line',
  Nature: 'ri-leaf-line',
}

const FALLBACK_ICON = 'ri-bookmark-3-line'

export function getBadgeMeta(type: string): BadgeMeta {
  const label = TYPE_LABELS[type] ?? type
  const icon = TYPE_ICONS[label] ?? TYPE_ICONS[type] ?? FALLBACK_ICON

  return { label, icon }
}
