export const AGENDA_TIME_ZONE = 'America/Sao_Paulo'

export const AGENDA_VIEWS = [
  { id: 'month', label: 'Mês' },
  { id: 'week', label: 'Semana' },
  { id: 'day', label: 'Dia' },
  { id: 'list', label: 'Lista' },
]

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const SHORT_WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: AGENDA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const TWO_DIGITS = value => String(value).padStart(2, '0')
const toDate = value => (value instanceof Date ? value : new Date(value))
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1)

export function zonedParts(value) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(toDate(value)).map(part => [part.type, part.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

function zoneOffsetMs(value) {
  const date = toDate(value)
  const parts = zonedParts(date)
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return wall - Math.floor(date.getTime() / 1000) * 1000
}

// Converts a wall-clock time in the agenda timezone to an absolute instant.
export function zonedTimeMs(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  let stamp = wall
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const next = wall - zoneOffsetMs(new Date(stamp))
    if (next === stamp) break
    stamp = next
  }
  return stamp
}

export function startOfZonedDay(value) {
  const parts = zonedParts(value)
  return new Date(zonedTimeMs(parts.year, parts.month, parts.day))
}

export function addZonedDays(value, days) {
  const parts = zonedParts(value)
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days))
  return new Date(zonedTimeMs(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()))
}

export function addZonedMonths(value, months) {
  const parts = zonedParts(value)
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1 + months, 1))
  return new Date(zonedTimeMs(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 1))
}

export function dayKey(value) {
  const parts = zonedParts(value)
  return `${parts.year}-${TWO_DIGITS(parts.month)}-${TWO_DIGITS(parts.day)}`
}

export function formatDate(value) {
  const parts = zonedParts(value)
  return `${TWO_DIGITS(parts.day)}/${TWO_DIGITS(parts.month)}/${parts.year}`
}

export function formatTime(value) {
  const parts = zonedParts(value)
  return `${TWO_DIGITS(parts.hour)}:${TWO_DIGITS(parts.minute)}`
}

export function formatDateTime(value) {
  return `${formatDate(value)} ${formatTime(value)}`
}

export function formatLongDay(value) {
  const parts = zonedParts(value)
  return `${WEEKDAYS[weekdayIndex(parts)]}, ${formatDate(value)}`
}

export function formatShortDay(value) {
  const parts = zonedParts(value)
  return `${SHORT_WEEKDAYS[weekdayIndex(parts)]} ${TWO_DIGITS(parts.day)}/${TWO_DIGITS(parts.month)}`
}

export function formatTimeRange(start, end) {
  const first = toDate(start)
  const last = toDate(end)
  if (dayKey(first) !== dayKey(last)) return `${formatDateTime(first)} – ${formatDateTime(last)}`
  return `${formatTime(first)} – ${formatTime(last)}`
}

export function formatZoneOffset(value = new Date()) {
  const minutes = Math.round(zoneOffsetMs(value) / 60000)
  const sign = minutes < 0 ? '−' : '+'
  const absolute = Math.abs(minutes)
  return `UTC${sign}${TWO_DIGITS(Math.floor(absolute / 60))}:${TWO_DIGITS(absolute % 60)}`
}

function weekdayIndex(parts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()
}

function dayInfo(value, inMonth) {
  const start = startOfZonedDay(value)
  const end = addZonedDays(start, 1)
  const parts = zonedParts(start)
  return {
    key: dayKey(start),
    start,
    end,
    day: parts.day,
    month: parts.month,
    long: formatLongDay(start),
    short: formatShortDay(start),
    inMonth,
  }
}

function rangeDays(start, count, inMonth) {
  return Array.from({ length: count }, (_, index) => dayInfo(addZonedDays(start, index), inMonth))
}

export function agendaPeriod(view, cursor) {
  const anchor = toDate(cursor)
  const parts = zonedParts(anchor)
  if (view === 'week') {
    const dayStart = startOfZonedDay(anchor)
    const offset = (weekdayIndex(parts) + 6) % 7
    const start = addZonedDays(dayStart, -offset)
    const days = rangeDays(start, 7)
    return { start, end: addZonedDays(start, 7), days, label: `${formatDate(days[0].start)} – ${formatDate(days[6].start)}` }
  }
  if (view === 'day') {
    const start = startOfZonedDay(anchor)
    const days = rangeDays(start, 1)
    return { start, end: addZonedDays(start, 1), days, label: capitalize(days[0].long) }
  }
  if (view === 'list') {
    const start = startOfZonedDay(anchor)
    const end = addZonedDays(start, 30)
    return { start, end, days: [], label: `${formatDate(start)} – ${formatDate(addZonedDays(end, -1))}` }
  }
  const first = new Date(zonedTimeMs(parts.year, parts.month, 1))
  const offset = (weekdayIndex(zonedParts(first)) + 6) % 7
  const start = addZonedDays(first, -offset)
  return {
    start,
    end: addZonedDays(start, 42),
    days: rangeDays(start, 42, parts.month),
    label: capitalize(`${MONTHS[parts.month - 1]} de ${parts.year}`),
  }
}

export function movePeriod(cursor, view, direction) {
  const anchor = toDate(cursor)
  if (view === 'month') return addZonedMonths(anchor, direction)
  if (view === 'week') return addZonedDays(startOfZonedDay(anchor), direction * 7)
  if (view === 'list') return addZonedDays(startOfZonedDay(anchor), direction * 30)
  return addZonedDays(startOfZonedDay(anchor), direction)
}

export function toInputValue(value) {
  const parts = zonedParts(value)
  return `${parts.year}-${TWO_DIGITS(parts.month)}-${TWO_DIGITS(parts.day)}T${TWO_DIGITS(parts.hour)}:${TWO_DIGITS(parts.minute)}`
}

export function fromInputValue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value || ''))
  if (!match) return null
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  const stamp = zonedTimeMs(year, month, day, hour, minute)
  const check = zonedParts(stamp)
  if (check.year !== year || check.month !== month || check.day !== day || check.hour !== hour || check.minute !== minute) return null
  return new Date(stamp)
}

export function overlaps(item, day) {
  return new Date(item.startsAt) < day.end && new Date(item.endsAt) > day.start
}

export function groupItemsByDay(items) {
  const groups = new Map()
  for (const item of items) {
    const key = dayKey(item.startsAt)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return [...groups.entries()]
    .map(([key, group]) => ({ key, start: group[0].startsAt, items: group.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)) }))
    .sort((a, b) => new Date(a.start) - new Date(b.start))
}
