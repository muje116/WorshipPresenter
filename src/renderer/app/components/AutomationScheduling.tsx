import React from 'react'
import { AutomationSchedule, AutomationTimeline, CalendarEvent } from '../../../shared/automationSchedule'
import { ShowMacro } from '../../../shared/presentation'
import { formatTimecode, parseTimecode, TimecodeFrame } from '../../../shared/timecode'
import { subscribeMidiTimecode } from '../services/midiInput'
import { getAutomationRuntime, saveAutomationSchedule, startAutomationTimeline, stopAutomationTimeline, subscribeAutomationRuntime, toggleAutomationTimeline } from '../services/automationScheduler'

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const toLocal = (date: string) => { const time = new Date(date); return Number.isFinite(time.getTime()) ? new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '' }
const localNow = () => toLocal(new Date().toISOString())

export const AutomationScheduling: React.FC<{ macros: ShowMacro[]; projectId: number | null }> = ({ macros, projectId }) => {
  const [runtime, setRuntime] = React.useState(getAutomationRuntime)
  const [error, setError] = React.useState('')
  const [eventName, setEventName] = React.useState('')
  const [eventAt, setEventAt] = React.useState(localNow)
  const [eventMacro, setEventMacro] = React.useState('')
  const [timelineName, setTimelineName] = React.useState('')
  const [timecodeStart, setTimecodeStart] = React.useState('')
  const [timecodeRate, setTimecodeRate] = React.useState<TimecodeFrame['rate']>(30)
  const [timecode, setTimecode] = React.useState<TimecodeFrame | null>(null)
  const [timelineId, setTimelineId] = React.useState('')
  const [offset, setOffset] = React.useState('0')
  const [timelineMacro, setTimelineMacro] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => subscribeAutomationRuntime(setRuntime), [])
  React.useEffect(() => subscribeMidiTimecode(setTimecode), [])
  React.useEffect(() => { setTimelineId(''); setEventMacro(''); setTimelineMacro(''); setError('') }, [projectId])
  React.useEffect(() => { if (eventMacro && !macros.some((macro) => macro.id === Number(eventMacro))) setEventMacro(''); if (timelineMacro && !macros.some((macro) => macro.id === Number(timelineMacro))) setTimelineMacro('') }, [macros, eventMacro, timelineMacro])
  const macroOptions = () => macros.map((macro) => <option key={macro.id} value={macro.id}>{macro.name}</option>)
  const save = async (next: AutomationSchedule) => { setBusy(true); setError(''); try { await saveAutomationSchedule(next) } catch (error) { setError(String(error)) } finally { setBusy(false) } }
  const currentTimeline = runtime.config.timelines.find((timeline) => timeline.id === timelineId)
  React.useEffect(() => { setTimecodeStart(currentTimeline?.timecodeStart || ''); setTimecodeRate(currentTimeline?.timecodeRate || 30) }, [currentTimeline?.id, currentTimeline?.timecodeStart, currentTimeline?.timecodeRate])
  const updateEvent = (event: CalendarEvent, patch: Partial<CalendarEvent>) => { void save({ ...runtime.config, calendar: runtime.config.calendar.map((item) => item.id === event.id ? { ...item, ...patch } : item) }) }
  const addEvent = async () => {
    if (!projectId) { setError("Select a desktop project before scheduling."); return }
    if (!eventName.trim() || !eventAt || !eventMacro) { setError('Enter an event name, date/time and a saved macro.'); return }
    const date = new Date(eventAt)
    if (!Number.isFinite(date.getTime())) { setError('Choose a valid date and time.'); return }
    if (date.getTime() <= Date.now()) { setError('Choose a future date and time.'); return }
    await save({ ...runtime.config, calendar: [...runtime.config.calendar, { id: makeId(), name: eventName.trim(), at: date.toISOString(), macroId: Number(eventMacro), enabled: true, status: 'pending' }] })
    setEventName('')
  }
  const addTimeline = async () => {
    if (!projectId) { setError("Select a desktop project before scheduling."); return }
    if (!timelineName.trim()) { setError('Enter a timeline name.'); return }
    if (timecodeStart && !parseTimecode(timecodeStart, timecodeRate)) { setError('Enter valid timecode for the selected frame rate.'); return }
    const timeline: AutomationTimeline = { id: makeId(), name: timelineName.trim(), events: [], ...(timecodeStart ? { timecodeStart, timecodeRate } : {}) }
    await save({ ...runtime.config, timelines: [...runtime.config.timelines, timeline] }); setTimelineId(timeline.id); setTimelineName('')
  }
  const addAction = async () => {
    if (!projectId || !currentTimeline || !timelineMacro || !offset.trim()) { setError('Choose a timeline, macro and offset.'); return }
    const atSeconds = Number(offset)
    if (!Number.isFinite(atSeconds) || atSeconds < 0 || atSeconds > 86400) { setError('Offsets must be between 0 and 86400 seconds.'); return }
    await save({ ...runtime.config, timelines: runtime.config.timelines.map((item) => item.id === currentTimeline.id ? { ...item, events: [...item.events, { id: makeId(), atSeconds, macroId: Number(timelineMacro) }] } : item) })
  }
  const saveTimecode = async () => {
    if (!currentTimeline) return
    if (timecodeStart && !parseTimecode(timecodeStart, timecodeRate)) { setError('Enter valid timecode for the selected frame rate.'); return }
    await save({ ...runtime.config, timelines: runtime.config.timelines.map((timeline) => timeline.id === currentTimeline.id ? { ...timeline, timecodeStart: timecodeStart || undefined, timecodeRate: timecodeStart ? timecodeRate : undefined } : timeline) })
  }
  return <section className="automation-scheduling panel">
    <header className="osc-input-header"><div><span className="panel-eyebrow">SCHEDULED AUTOMATION</span><h3>Calendar & timelines</h3><p>Run saved macros at a local date/time or at offsets on a multi-action timeline. The operator app must remain open. {!projectId && "Select a desktop project to create a schedule."}</p></div><span className="scene-status" role="status">{error || runtime.message || (timecode ? `MIDI timecode ${formatTimecode(timecode)} · ${timecode.rate} fps` : "MIDI timecode: waiting")}</span></header>
    <div className="automation-scheduling-grid">
      <section><h4>Calendar events</h4><div className="automation-schedule-form"><label className="scene-field"><span>Event name</span><input aria-label="Calendar event name" value={eventName} onChange={(event) => setEventName(event.target.value)} maxLength={200} /></label><label className="scene-field"><span>Local date and time</span><input aria-label="Calendar event date and time" type="datetime-local" value={eventAt} onChange={(event) => setEventAt(event.target.value)} /></label><label className="scene-field"><span>Macro</span><select aria-label="Calendar event macro" value={eventMacro} onChange={(event) => setEventMacro(event.target.value)}><option value="">Select macro</option>{macroOptions()}</select></label><button className="soft-button" disabled={busy || !projectId || !macros.length} onClick={() => { void addEvent() }}>Add calendar event</button></div>
        <div className="automation-schedule-list">{runtime.config.calendar.map((event) => <div key={event.id}><label><input type="checkbox" aria-label={`Enable ${event.name}`} checked={event.enabled} onChange={(change) => updateEvent(event, { enabled: change.target.checked })} /><strong>{event.name}</strong></label><small>{new Date(event.at).toLocaleString()} · {macros.find((macro) => macro.id === event.macroId)?.name || `Missing macro ${event.macroId}`} · {event.status || 'pending'}</small><button className="text-button" disabled={busy || !projectId || event.status === 'pending'} onClick={() => updateEvent(event, { status: 'pending', firedAt: undefined })}>Reset</button><button className="text-button danger" disabled={busy || !projectId} onClick={() => { void save({ ...runtime.config, calendar: runtime.config.calendar.filter((item) => item.id !== event.id) }) }}>Remove</button></div>)}{!runtime.config.calendar.length && <small>No scheduled events.</small>}</div>
      </section>
      <section><h4>Multi-action timelines</h4><div className="automation-schedule-form"><label className="scene-field"><span>Timeline name</span><input aria-label="Timeline name" value={timelineName} onChange={(event) => setTimelineName(event.target.value)} maxLength={200} /></label><button className="soft-button" disabled={busy || !projectId} onClick={() => { void addTimeline() }}>Add timeline</button><label className="scene-field"><span>Optional MIDI timecode start</span><input aria-label="Timeline timecode start" placeholder="00:00:10:00" value={timecodeStart} onChange={(event) => setTimecodeStart(event.target.value)} /></label><label className="scene-field"><span>Timecode frame rate</span><select aria-label="Timeline timecode rate" value={timecodeRate} onChange={(event) => setTimecodeRate(Number(event.target.value) as TimecodeFrame['rate'])}><option value={24}>24 fps</option><option value={25}>25 fps</option><option value={29.97}>29.97 drop-frame</option><option value={30}>30 fps</option></select></label>{currentTimeline && <button className="soft-button" disabled={busy || !projectId} onClick={() => { void saveTimecode() }}>Save timecode</button>}<label className="scene-field"><span>Timeline</span><select aria-label="Select timeline" value={timelineId} onChange={(event) => setTimelineId(event.target.value)}><option value="">Select timeline</option>{runtime.config.timelines.map((timeline) => <option key={timeline.id} value={timeline.id}>{timeline.name}</option>)}</select></label></div>
        {currentTimeline && <><div className="automation-schedule-form"><label className="scene-field"><span>Offset (seconds)</span><input aria-label="Timeline action offset" type="number" min={0} max={86400} step={0.1} value={offset} onChange={(event) => setOffset(event.target.value)} /></label><label className="scene-field"><span>Macro</span><select aria-label="Timeline action macro" value={timelineMacro} onChange={(event) => setTimelineMacro(event.target.value)}><option value="">Select macro</option>{macroOptions()}</select></label><button className="soft-button" disabled={busy || !projectId || !macros.length} onClick={() => { void addAction() }}>Add timeline action</button></div><div className="automation-schedule-list">{currentTimeline.events.map((event) => <div key={event.id}><strong>{event.atSeconds}s</strong><small>{macros.find((macro) => macro.id === event.macroId)?.name || `Missing macro ${event.macroId}`}</small><button className="text-button danger" disabled={busy || !projectId || Boolean(runtime.running)} onClick={() => { void save({ ...runtime.config, timelines: runtime.config.timelines.map((item) => item.id === currentTimeline.id ? { ...item, events: item.events.filter((entry) => entry.id !== event.id) } : item) }) }}>Remove</button></div>)}</div><div className="automation-timeline-controls"><button className="soft-button" disabled={busy || !projectId || Boolean(runtime.running) || !currentTimeline.events.length} onClick={() => { try { startAutomationTimeline(currentTimeline) } catch (error) { setError(String(error)) } }}>Start timeline</button><button className="soft-button" disabled={!projectId || !runtime.running} onClick={toggleAutomationTimeline}>{runtime.running?.paused ? 'Resume' : 'Pause'}</button><button className="soft-button danger" disabled={!projectId || !runtime.running} onClick={stopAutomationTimeline}>Stop timeline</button><button className="text-button danger" disabled={busy || !projectId || Boolean(runtime.running)} onClick={() => { void save({ ...runtime.config, timelines: runtime.config.timelines.filter((item) => item.id !== currentTimeline.id) }); setTimelineId('') }}>Delete timeline</button></div></>}
        {runtime.running && <small role="status">Running {runtime.running.name} · {(runtime.running.elapsedMs / 1000).toFixed(1)}s · {runtime.running.paused ? 'paused' : 'active'}</small>}
      </section>
    </div>
    <small className="osc-input-security-note">Calendar events fire once, with a 60-second grace period if the app was closed. Events missed beyond that window are marked missed, never replayed. Timelines continue when switching workspaces; stopping a timeline does not interrupt a macro already running. MIDI quarter-frame timecode can auto-start and synchronize timelines; use a matching frame rate.</small>
  </section>
}
