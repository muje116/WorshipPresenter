import { AutomationSchedule, AutomationTimeline, calendarDue, EMPTY_AUTOMATION_SCHEDULE, normalizeAutomationSchedule, timelineEventsDue } from '../../../shared/automationSchedule'
import { formatTimecode, parseTimecode, TimecodeFrame, timecodeMilliseconds } from '../../../shared/timecode'
import { presentationService } from './presentations'

type Runtime = { projectId: number | null; config: AutomationSchedule; running: { timelineId: string; name: string; startedAt: number; elapsedMs: number; paused: boolean; fired: string[] } | null; message: string }
let runtime: Runtime = { projectId: null, config: EMPTY_AUTOMATION_SCHEDULE, running: null, message: '' }
let timer: ReturnType<typeof setInterval> | undefined
let runner: (macroId: number) => Promise<void> = async () => { throw new Error('No automation runner is available.') }
let projectLoad = 0
let timelineRun = 0
let timelineFailed = false
const triggeredTimecode = new Set<string>()
let executionQueue = Promise.resolve()
let persistQueue = Promise.resolve()
const subscribers = new Set<(state: Runtime) => void>()
const firedTimeline = new Set<string>()
const timelinePending = new Set<string>()
const inFlight = new Set<string>()
const publish = () => subscribers.forEach((subscriber) => subscriber(getAutomationRuntime()))
const key = (id: number | null) => `worship-automation-${id ?? 'browser'}`
const message = (value: string) => { runtime = { ...runtime, message: value }; publish() }

export const getAutomationRuntime = (): Runtime => ({ ...runtime, config: { calendar: runtime.config.calendar.map((event) => ({ ...event })), timelines: runtime.config.timelines.map((timeline) => ({ ...timeline, events: timeline.events.map((event) => ({ ...event })) })) }, running: runtime.running ? { ...runtime.running, fired: [...runtime.running.fired] } : null })
export function subscribeAutomationRuntime(subscriber: (state: Runtime) => void): () => void { subscribers.add(subscriber); subscriber(getAutomationRuntime()); return () => subscribers.delete(subscriber) }
export function setAutomationRunner(next: (macroId: number) => Promise<void>): void { runner = next }

export async function setAutomationProject(projectId: number | null): Promise<void> {
  const generation = ++projectLoad
  stopAutomationTimeline()
  runtime = { projectId, config: EMPTY_AUTOMATION_SCHEDULE, running: null, message: '' }
  inFlight.clear(); firedTimeline.clear(); timelinePending.clear(); triggeredTimecode.clear(); executionQueue = Promise.resolve(); publish()
  if (timer) { clearInterval(timer); timer = undefined }
  if (projectId == null) return
  try {
    let config = EMPTY_AUTOMATION_SCHEDULE
    if ((globalThis as any).window?.worship?.presentations?.getAutomation) config = await presentationService.getAutomation(projectId)
    else if (typeof localStorage !== 'undefined') config = normalizeAutomationSchedule(JSON.parse(localStorage.getItem(key(projectId)) || '{}'))
    if (generation === projectLoad) runtime = { ...runtime, config }
  } catch (error) { if (generation === projectLoad) message(String(error)) }
  if (generation === projectLoad) { publish(); ensureTimer() }
}

function persist(config: AutomationSchedule): Promise<AutomationSchedule> {
  const projectId = runtime.projectId
  if (projectId == null) return Promise.reject(new Error('Select a desktop project before saving a schedule.'))
  const operation = persistQueue.catch(() => undefined).then(() => {
    if ((globalThis as any).window?.worship?.presentations?.saveAutomation) return presentationService.saveAutomation(projectId, config)
    if (typeof localStorage !== 'undefined') localStorage.setItem(key(projectId), JSON.stringify(config))
    return config
  })
  persistQueue = operation.then(() => undefined, () => undefined)
  return operation
}

export async function saveAutomationSchedule(value: AutomationSchedule): Promise<void> {
  const config = normalizeAutomationSchedule(value)
  const projectId = runtime.projectId
  if (projectId == null) throw new Error('Select a desktop project before saving a schedule.')
  const base = runtime.config
  runtime = { ...runtime, config }; publish()
  let saved: AutomationSchedule
  try { saved = await persist(config) } catch (error) { if (runtime.projectId === projectId && runtime.config === config) { runtime = { ...runtime, config: base }; publish() } throw error }
  if (runtime.projectId !== projectId) return
  const latest = runtime.config
  const calendar = saved.calendar.map((event) => {
    const before = base.calendar.find((item) => item.id === event.id && item.at === event.at)
    const current = latest.calendar.find((item) => item.id === event.id && item.at === event.at)
    return before && current && before.status === event.status && current.status !== before.status ? { ...event, status: current.status, firedAt: current.firedAt } : event
  })
  runtime = { ...runtime, config: { ...saved, calendar } }; publish()
}

export function setAutomationTimecode(frame: TimecodeFrame): void {
  if (runtime.projectId == null) return
  for (const timeline of runtime.config.timelines) {
    const start = timeline.timecodeStart ? parseTimecode(timeline.timecodeStart, timeline.timecodeRate || 30) : null
    if (start && timeline.timecodeRate === frame.rate && Math.abs(timecodeMilliseconds(frame) - timecodeMilliseconds(start)) > 1000) triggeredTimecode.delete(timeline.id)
  }
  if (runtime.running) {
    const timeline = runtime.config.timelines.find((item) => item.id === runtime.running?.timelineId)
    const start = timeline?.timecodeStart ? parseTimecode(timeline.timecodeStart, timeline.timecodeRate || 30) : null
    if (start && timeline?.timecodeRate === frame.rate && !runtime.running.paused) {
      const day = 24 * 60 * 60 * 1000
      const elapsed = (timecodeMilliseconds(frame) - timecodeMilliseconds(start) + day) % day
      runtime.running = { ...runtime.running, elapsedMs: elapsed, startedAt: Date.now() - elapsed }
      tick()
    }
    return
  }
  const timeline = runtime.config.timelines.find((item) => item.timecodeStart && item.timecodeRate === frame.rate && formatTimecode(frame) === item.timecodeStart)
  if (timeline?.events.length && !triggeredTimecode.has(timeline.id)) { triggeredTimecode.add(timeline.id); startAutomationTimeline(timeline) }
}

function ensureTimer(): void {
  if (timer) return
  timer = setInterval(tick, 250)
  if (typeof timer === 'object' && 'unref' in timer) (timer as any).unref()
}

function completeTimeline(): void {
  if (!runtime.running) return
  const timeline = runtime.config.timelines.find((item) => item.id === runtime.running?.timelineId)
  if (timeline?.events.length && timeline.events.every((event) => firedTimeline.has(event.id)) && !timelinePending.size) { message(`Timeline “${timeline.name}” ${timelineFailed ? "completed with errors" : "completed"}.`); runtime.running = null; publish() }
}

function tick(): void {
  const now = Date.now()
  if (runtime.projectId == null) return
  const { due, missed } = calendarDue(runtime.config.calendar, now)
  if (due.length || missed.length) {
    const dueIds = new Set(due.map((event) => event.id)), missedIds = new Set(missed.map((event) => event.id))
    const config = { ...runtime.config, calendar: runtime.config.calendar.map((event) => dueIds.has(event.id) ? { ...event, status: 'fired' as const, firedAt: new Date(now).toISOString() } : missedIds.has(event.id) ? { ...event, status: 'missed' as const } : event) }
    runtime = { ...runtime, config }; publish()
    void persist(config).catch((error) => message(`Calendar status could not be saved: ${String(error)}`))
    if (missed.length) message(`Missed ${missed.length} calendar event${missed.length === 1 ? '' : 's'} while the app was closed or paused.`)
    due.forEach((event) => { void runMacro(event.macroId, `calendar:${event.id}`, event.name) })
  }
  if (runtime.running && !runtime.running.paused) {
    const timeline = runtime.config.timelines.find((item) => item.id === runtime.running?.timelineId)
    if (!timeline) { stopAutomationTimeline(); return }
    const elapsed = now - runtime.running.startedAt
    const previousSecond = Math.floor(runtime.running.elapsedMs / 1000)
    runtime.running = { ...runtime.running, elapsedMs: elapsed }
    if (Math.floor(elapsed / 1000) !== previousSecond) publish()
    const events = timelineEventsDue(timeline.events, elapsed, firedTimeline)
    for (const event of events) {
      firedTimeline.add(event.id); runtime.running.fired = [...firedTimeline]
      const eventKey = `timeline:${timelineRun}:${timeline.id}:${event.id}`
      timelinePending.add(eventKey)
      const run = timelineRun
      void runMacro(event.macroId, eventKey, timeline.name, () => run === timelineRun).finally(() => { timelinePending.delete(eventKey); if (run === timelineRun) completeTimeline() })
    }
    if (events.length) publish()
    completeTimeline()
  }
}

async function runMacro(macroId: number, key: string, name: string, isCurrent = () => true): Promise<void> {
  if (inFlight.has(key)) return
  inFlight.add(key)
  const projectId = runtime.projectId
  const execute = executionQueue.catch(() => undefined).then(async () => {
    if (runtime.projectId !== projectId || !isCurrent()) return
    try { await runner(macroId); if (runtime.projectId === projectId && isCurrent()) message(`Triggered “${name}”.`) }
    catch (error) { if (runtime.projectId === projectId && isCurrent()) { if (key.startsWith("timeline:")) timelineFailed = true; message(`Automation “${name}” failed: ${String(error)}`) } }
  })
  executionQueue = execute
  try { await execute } finally { inFlight.delete(key) }
}

export function startAutomationTimeline(timeline: AutomationTimeline): void {
  if (runtime.projectId == null) throw new Error('Select a desktop project before starting a timeline.')
  if (!timeline.events.length) throw new Error('Add at least one action to this timeline.')
  if (runtime.running) throw new Error('Stop the current timeline before starting another.')
  if (timeline.timecodeStart) triggeredTimecode.add(timeline.id)
  timelineRun += 1; timelineFailed = false; firedTimeline.clear(); timelinePending.clear(); runtime = { ...runtime, running: { timelineId: timeline.id, name: timeline.name, startedAt: Date.now(), elapsedMs: 0, paused: false, fired: [] }, message: '' }; ensureTimer(); publish(); tick()
}

export function stopAutomationTimeline(): void { if (!runtime.running) return; timelineRun += 1; runtime = { ...runtime, running: null }; firedTimeline.clear(); timelinePending.clear(); publish() }
export function toggleAutomationTimeline(): void { if (!runtime.running) return; if (runtime.running.paused) runtime.running = { ...runtime.running, paused: false, startedAt: Date.now() - runtime.running.elapsedMs }; else runtime.running = { ...runtime.running, paused: true, elapsedMs: Date.now() - runtime.running.startedAt }; publish() }
