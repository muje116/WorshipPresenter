import { formatTimecode, parseTimecode, TimecodeFrame } from './timecode'

export type CalendarEvent = { id: string; name: string; at: string; macroId: number; enabled: boolean; status?: 'pending' | 'fired' | 'missed'; firedAt?: string }
export type TimelineEvent = { id: string; atSeconds: number; macroId: number }
export type AutomationTimeline = { id: string; name: string; events: TimelineEvent[]; timecodeStart?: string; timecodeRate?: TimecodeFrame['rate'] }
export type AutomationSchedule = { calendar: CalendarEvent[]; timelines: AutomationTimeline[] }
export const EMPTY_AUTOMATION_SCHEDULE: AutomationSchedule = { calendar: [], timelines: [] }

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const text = (value: unknown, max = 200) => String(value || '').trim().slice(0, max)
const id = (value: unknown, index: number) => text(value, 100) || `item-${index + 1}`
const macroId = (value: unknown) => { const n = Number(value); if (!Number.isSafeInteger(n) || n < 1) throw new Error('Choose a saved macro.'); return n }

export function normalizeAutomationSchedule(value: unknown): AutomationSchedule {
  const source = record(value)
  const calendarInput = source.calendar ?? [], timelinesInput = source.timelines ?? []
  if (!Array.isArray(calendarInput) || calendarInput.length > 200) throw new Error('A project can contain at most 200 calendar events.')
  if (!Array.isArray(timelinesInput) || timelinesInput.length > 100) throw new Error('A project can contain at most 100 timelines.')
  const seenCalendar = new Set<string>(), seenTimelines = new Set<string>()
  const calendar = calendarInput.map((raw, index): CalendarEvent => {
    const item = record(raw), eventId = id(item.id, index), name = text(item.name), at = text(item.at, 100)
    if (seenCalendar.has(eventId)) throw new Error('Calendar event IDs must be unique.')
    seenCalendar.add(eventId)
    if (!name) throw new Error('Calendar events need a name.')
    if (!Number.isFinite(Date.parse(at))) throw new Error(`Calendar event “${name}” needs a valid date and time.`)
    const status = item.status === 'fired' || item.status === 'missed' ? item.status : 'pending'
    const firedAt = typeof item.firedAt === 'string' && Number.isFinite(Date.parse(item.firedAt)) ? item.firedAt : undefined
    return { id: eventId, name, at: new Date(at).toISOString(), macroId: macroId(item.macroId), enabled: item.enabled !== false, status, ...(firedAt ? { firedAt } : {}) }
  })
  const timelines = timelinesInput.map((raw, index): AutomationTimeline => {
    const item = record(raw), timelineId = id(item.id, index), name = text(item.name)
    if (seenTimelines.has(timelineId)) throw new Error('Timeline IDs must be unique.')
    seenTimelines.add(timelineId)
    if (!name) throw new Error('Timelines need a name.')
    const rawTimecodeStart = typeof item.timecodeStart === 'string' ? item.timecodeStart.trim() : ''
    const rate = Number(item.timecodeRate ?? 30) as TimecodeFrame['rate']
    if (![24, 25, 29.97, 30].includes(rate)) throw new Error('Timeline timecode rate must be 24, 25, 29.97 or 30 fps.')
    const parsedStart = rawTimecodeStart ? parseTimecode(rawTimecodeStart, rate) : null
    if (rawTimecodeStart && !parsedStart) throw new Error('Timeline start timecode is invalid for the selected frame rate.')
    const timecodeStart = parsedStart ? formatTimecode(parsedStart) : ''
    if (!Array.isArray(item.events) || item.events.length > 100) throw new Error(`Timeline “${name}” can contain at most 100 actions.`)
    const seenEvents = new Set<string>()
    const events = item.events.map((rawEvent, eventIndex): TimelineEvent => {
      const event = record(rawEvent), eventId = id(event.id, eventIndex), atSeconds = Number(event.atSeconds)
      if (seenEvents.has(eventId)) throw new Error('Timeline action IDs must be unique.')
      seenEvents.add(eventId)
      if (!Number.isFinite(atSeconds) || atSeconds < 0 || atSeconds > 86400) throw new Error('Timeline offsets must be between 0 and 86400 seconds.')
      return { id: eventId, atSeconds, macroId: macroId(event.macroId) }
    }).sort((a, b) => a.atSeconds - b.atSeconds)
    return { id: timelineId, name, events, ...(timecodeStart ? { timecodeStart, timecodeRate: rate } : {}) }
  })
  return { calendar, timelines }
}

export function calendarDue(events: CalendarEvent[], now: number, graceMs = 60_000): { due: CalendarEvent[]; missed: CalendarEvent[] } {
  const due: CalendarEvent[] = [], missed: CalendarEvent[] = []
  for (const event of events) {
    if (!event.enabled || event.status === 'fired' || event.status === 'missed') continue
    const at = Date.parse(event.at)
    if (!Number.isFinite(at) || at > now) continue
    if (now - at > graceMs) missed.push(event); else due.push(event)
  }
  return { due, missed }
}

export function timelineEventsDue(events: TimelineEvent[], elapsedMs: number, fired: Set<string>): TimelineEvent[] {
  return events.filter((event) => !fired.has(event.id) && elapsedMs >= event.atSeconds * 1000).sort((a, b) => a.atSeconds - b.atSeconds)
}
