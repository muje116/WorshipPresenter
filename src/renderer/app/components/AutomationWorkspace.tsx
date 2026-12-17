import React from 'react'
import { AutomationScheduling } from './AutomationScheduling'
import { presentationService } from '../services/presentations'
import { ShowCue, ShowMacro, ShowTimer } from '../../../shared/presentation'
import { MidiInputConfig, MidiInputDevice, MidiInputMapping, MidiInputStatus } from '../../../shared/midi'
import { getMidiInputStatus, requestMidiInputs, startMidiInput, stopMidiInput, subscribeMidiInputStatus } from '../services/midiInput'
import { DEFAULT_DMX_CONFIG } from '../../../shared/dmx'
import { DEFAULT_MIDI_OUTPUT_CONFIG, MidiOutputConfig } from '../../../shared/midiOutput'
import { configureMidiOutput, getMidiOutputStatus, readMidiOutputConfig, requestMidiOutputs, saveMidiOutputConfig, subscribeMidiOutputStatus, testMidiOutput } from '../services/midiOutput'

declare const window: any

type MacroAction = Record<string, unknown> & { type: string; value?: unknown }
type Props = { projectId: number | null; cues: ShowCue[]; onRun: (macro: ShowMacro) => Promise<void>; onTimerChange: (timer: ShowTimer | null) => void }
type OscInputRule = { id: string; address: string; action: string }
type OscFeedbackConfig = { enabled: boolean; host: string; port: number; addressPrefix: string }
type OscInputConfig = { enabled: boolean; port: number; allowLan: boolean; mappings: OscInputRule[]; feedback: OscFeedbackConfig }

const INITIAL_OSC_INPUT_CONFIG: OscInputConfig = {
  enabled: false,
  port: 8001,
  allowLan: false,
  mappings: [{ id: 'cue-next', address: '/worship/cue/next', action: 'cue.next' }],
  feedback: { enabled: false, host: '127.0.0.1', port: 8000, addressPrefix: '/worship' },
}

const INITIAL_MIDI_INPUT_CONFIG: MidiInputConfig = { enabled: false, deviceId: '', deviceName: '', mappings: [] }

const ACTIONS = [
  { type: 'cue.select', label: 'Select cue' },
  { type: 'cue.live', label: 'Take current preview live' },
  { type: 'cue.next', label: 'Go live to next cue' },
  { type: 'cue.previous', label: 'Go live to previous cue' },
  { type: 'macro.run', label: 'Run another macro' },
  { type: 'osc.send', label: 'Send OSC message' },
  { type: 'midi.send', label: 'Send MIDI message' },
  { type: 'dmx.send', label: 'Send DMX (Art-Net)' },
  { type: 'output.black', label: 'Black outputs' },
  { type: 'output.logo', label: 'Show logo' },
  { type: 'output.clear', label: 'Clear output override' },
  { type: 'layer.visibility', label: 'Set scene layer visibility' },
  { type: 'media.play', label: 'Play output media' },
  { type: 'media.pause', label: 'Pause output media' },
  { type: 'media.stop', label: 'Stop output media' },
  { type: 'media.seek', label: 'Seek output media (seconds)' },
  { type: 'media.mute', label: 'Mute output media' },
  { type: 'media.unmute', label: 'Unmute output media' },
  { type: 'stage.message', label: 'Stage message' },
  { type: 'timer.start', label: 'Start countdown (seconds)' },
  { type: 'timer.stop', label: 'Stop countdown' },
  { type: 'delay', label: 'Wait (milliseconds)' },
]

const describeAction = (action: MacroAction, cues: ShowCue[], macros: ShowMacro[]) => {
  if (action.type === 'cue.select') return `Select ${cues.find((cue) => cue.id === Number(action.value))?.title || 'cue'}`
  if (action.type === 'macro.run') return `Run ${macros.find((macro) => macro.id === Number(action.value))?.name || 'macro'}`
  if (action.type === 'dmx.send') return `Send Art-Net universe ${String(action.universe ?? 0)} from channel ${String(action.startChannel ?? 1)}`
  if (action.type === 'osc.send') return `Send OSC ${String(action.address || '/address')} to ${String(action.host || 'host')}:${String(action.port || 8000)}`
  const label = ACTIONS.find((item) => item.type === action.type)?.label || action.type
  return action.value == null || action.value === '' ? label : `${label}: ${String(action.value)}`
}

export const AutomationWorkspace: React.FC<Props> = ({ projectId, cues, onRun, onTimerChange }) => {
  const [macros, setMacros] = React.useState<ShowMacro[]>([])
  const [timers, setTimers] = React.useState<ShowTimer[]>([])
  const [selectedTimerId, setSelectedTimerId] = React.useState<number | null>(null)
  const [timerName, setTimerName] = React.useState('New Timer')
  const [timerMode, setTimerMode] = React.useState<'countdown' | 'elapsed'>('countdown')
  const [timerSeconds, setTimerSeconds] = React.useState(300)
  const [timerBusy, setTimerBusy] = React.useState(false)
  const [timerMessage, setTimerMessage] = React.useState('')
  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [name, setName] = React.useState('New Macro')
  const [actions, setActions] = React.useState<MacroAction[]>([])
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState('')
  const [oscInputConfig, setOscInputConfig] = React.useState<OscInputConfig>(INITIAL_OSC_INPUT_CONFIG)
  const [oscInputStatus, setOscInputStatus] = React.useState<{ enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string }>({ enabled: false, active: false, port: 8001, host: '127.0.0.1', mappingCount: 0 })
  const [oscInputBusy, setOscInputBusy] = React.useState(false)
  const [oscInputMessage, setOscInputMessage] = React.useState('')
  const [oscFeedbackBusy, setOscFeedbackBusy] = React.useState(false)
  const [oscFeedbackMessage, setOscFeedbackMessage] = React.useState('')
  const [midiInputConfig, setMidiInputConfig] = React.useState<MidiInputConfig>(INITIAL_MIDI_INPUT_CONFIG)
  const [midiInputDevices, setMidiInputDevices] = React.useState<MidiInputDevice[]>([])
  const [midiInputStatus, setMidiInputStatus] = React.useState<MidiInputStatus>(() => getMidiInputStatus())
  const [midiInputBusy, setMidiInputBusy] = React.useState(false)
  const [midiInputMessage, setMidiInputMessage] = React.useState('')
  const [midiOutputConfig, setMidiOutputConfig] = React.useState<MidiOutputConfig>(DEFAULT_MIDI_OUTPUT_CONFIG)
  const [midiOutputDevices, setMidiOutputDevices] = React.useState<MidiInputDevice[]>([])
  const [midiOutputStatus, setMidiOutputStatus] = React.useState(getMidiOutputStatus)
  const [midiOutputBusy, setMidiOutputBusy] = React.useState(false)
  const [midiOutputMessage, setMidiOutputMessage] = React.useState('')
  const selectedMacro = macros.find((item) => item.id === selectedId)
  const selectedTimer = timers.find((item) => item.id === selectedTimerId)
  const activeTimer = timers.find((item) => item.active)

  const updateAction = (index: number, patch: Partial<MacroAction>) => {
    setActions((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item))
  }

  const projectGeneration = React.useRef(0)
  const refresh = React.useCallback(async () => {
    const generation = ++projectGeneration.current
    if (!projectId) { setMacros([]); setTimers([]); return }
    try {
      const [macroRows, timerRows] = await Promise.all([presentationService.listMacros(projectId), presentationService.listTimers(projectId)])
      if (generation !== projectGeneration.current) return
      setMacros(macroRows); setTimers(timerRows)
    } catch (error) { if (generation === projectGeneration.current) setMessage(String(error)) }
  }, [projectId])

  React.useEffect(() => {
    setSelectedId(null)
    setName('New Macro')
    setActions([])
    setSelectedTimerId(null)
    setTimerName('New Timer')
    setTimerMode('countdown')
    setTimerSeconds(300)
    setMacros([]); setTimers([])
    void refresh()
  }, [projectId, refresh])

  React.useEffect(() => {
    let cancelled = false
    if (!window.worship?.devices?.getOscInputConfig) return
    Promise.all([window.worship.devices.getOscInputConfig(), window.worship.devices.getOscInputStatus()])
      .then(([config, status]: [OscInputConfig, typeof oscInputStatus]) => {
        if (cancelled) return
        setOscInputConfig(config)
        setOscInputStatus(status)
      })
      .catch((error: unknown) => { if (!cancelled) setOscInputMessage(`OSC input settings could not load: ${String(error)}`) })
    return () => { cancelled = true }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const unsubscribe = subscribeMidiInputStatus((status) => { if (!cancelled) setMidiInputStatus(status) })
    window.worship?.devices?.getMidiInputConfig?.()
      ?.then((config: MidiInputConfig) => { if (!cancelled) setMidiInputConfig(config) })
      ?.catch((error: unknown) => { if (!cancelled) setMidiInputMessage(`MIDI settings could not load: ${String(error)}`) })
    return () => { cancelled = true; unsubscribe() }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const unsubscribe = subscribeMidiOutputStatus((next) => { if (!cancelled) setMidiOutputStatus(next) })
    readMidiOutputConfig().then((config) => { if (!cancelled) setMidiOutputConfig(config) }).catch((error) => { if (!cancelled) setMidiOutputMessage(String(error)) })
    return () => { cancelled = true; unsubscribe() }
  }, [])

  const discoverMidiOutputs = async () => {
    setMidiOutputBusy(true)
    try { const devices = await requestMidiOutputs(); setMidiOutputDevices(devices); setMidiOutputConfig((current) => !devices.length || devices.some((device) => device.id === current.deviceId) ? current : { ...current, deviceId: devices[0].id, deviceName: devices[0].name }); setMidiOutputMessage(devices.length ? `Found ${devices.length} MIDI output${devices.length === 1 ? '' : 's'}` : 'No MIDI output devices are connected.') }
    catch (error) { setMidiOutputMessage(String(error)) } finally { setMidiOutputBusy(false) }
  }

  const applyMidiOutput = async (enabled: boolean) => {
    setMidiOutputBusy(true)
    try { const saved = await saveMidiOutputConfig({ ...midiOutputConfig, enabled }); setMidiOutputConfig(saved); const status = await configureMidiOutput(saved); setMidiOutputStatus(status); setMidiOutputMessage(enabled ? `Connected to ${status.deviceName}` : 'MIDI output stopped.') }
    catch (error) { setMidiOutputMessage(String(error)) } finally { setMidiOutputBusy(false) }
  }

  const sendMidiTest = async () => {
    setMidiOutputBusy(true)
    try { const result = await testMidiOutput(midiOutputConfig.message); setMidiOutputMessage(`MIDI test sent: ${result.bytes.join(', ')}`) }
    catch (error) { setMidiOutputMessage(String(error)) } finally { setMidiOutputBusy(false) }
  }

  const midiFields = (message: MidiOutputConfig['message'], change: (patch: Partial<MidiOutputConfig['message']>) => void, prefix: string) => <div className="automation-midi-fields">
    <select aria-label={`${prefix} message type`} value={message.messageType} onChange={(event) => change({ messageType: event.target.value as MidiOutputConfig['message']['messageType'] })}><option value="note">Note-on</option><option value="control-change">Control change</option><option value="program-change">Program change</option></select>
    <label>Channel<input aria-label={`${prefix} channel`} type="number" min={1} max={16} value={message.channel} onChange={(event) => change({ channel: Number(event.target.value) })} /></label>
    <label>Number<input aria-label={`${prefix} number`} type="number" min={0} max={127} value={message.number} onChange={(event) => change({ number: Number(event.target.value) })} /></label>
    {message.messageType !== 'program-change' && <label>Value<input aria-label={`${prefix} value`} type="number" min={0} max={127} value={message.value} onChange={(event) => change({ value: Number(event.target.value) })} /></label>}
  </div>

  const selectMacro = (macro: ShowMacro) => {
    setSelectedId(macro.id)
    setName(macro.name)
    setActions(macro.actions as MacroAction[])
    setMessage('')
  }

  const createNew = () => {
    setSelectedId(null)
    setName('New Macro')
    setActions([])
    setMessage('Unsaved macro')
  }

  const save = async () => {
    if (!projectId) return
    setBusy(true)
    try {
      const saved = await presentationService.saveMacro({ projectId, id: selectedId ?? undefined, name, actions })
      await refresh()
      selectMacro(saved)
      setMessage('Macro saved')
    } catch (error) { setMessage(`Save failed: ${String(error)}`) }
    finally { setBusy(false) }
  }

  const remove = async () => {
    if (!projectId || selectedId == null) return
    setBusy(true)
    try {
      await presentationService.deleteMacro(projectId, selectedId)
      setSelectedId(null)
      setName('New Macro')
      setActions([])
      await refresh()
      setMessage('Macro deleted')
    } catch (error) { setMessage(`Delete failed: ${String(error)}`) }
    finally { setBusy(false) }
  }

  const newTimer = () => {
    if (!projectId) return
    setSelectedTimerId(null)
    setTimerName('New Timer')
    setTimerMode('countdown')
    setTimerSeconds(300)
    setTimerMessage('Unsaved timer')
  }

  const editTimer = (timer: ShowTimer) => {
    setSelectedTimerId(timer.id)
    setTimerName(timer.name)
    setTimerMode(timer.mode)
    setTimerSeconds(timer.durationSeconds)
    setTimerMessage('')
  }

  const saveTimer = async () => {
    if (!projectId) return
    setTimerBusy(true)
    try {
      const saved = await presentationService.saveTimer({ projectId, id: selectedTimerId ?? undefined, name: timerName, mode: timerMode, durationSeconds: timerSeconds })
      if (selectedTimer?.active) onTimerChange(null)
      setSelectedTimerId(saved.id)
      await refresh()
      setTimerMessage('Timer saved')
    } catch (error) { setTimerMessage(`Save failed: ${String(error)}`) }
    finally { setTimerBusy(false) }
  }

  const removeTimer = async () => {
    if (!projectId || selectedTimerId == null) return
    setTimerBusy(true)
    try {
      await presentationService.deleteTimer(projectId, selectedTimerId)
      if (selectedTimer?.active) onTimerChange(null)
      setSelectedTimerId(null)
      setTimerName('New Timer')
      await refresh()
      setTimerMessage('Timer deleted')
    } catch (error) { setTimerMessage(`Delete failed: ${String(error)}`) }
    finally { setTimerBusy(false) }
  }

  const startTimer = async (timer: ShowTimer) => {
    if (!projectId) return
    setTimerBusy(true)
    try {
      const active = await presentationService.startTimer(projectId, timer.id)
      onTimerChange(active)
      await refresh()
      setTimerMessage(`${active.name} started`)
    } catch (error) { setTimerMessage(`Timer could not start: ${String(error)}`) }
    finally { setTimerBusy(false) }
  }

  const stopTimer = async () => {
    if (!projectId) return
    setTimerBusy(true)
    try {
      await presentationService.stopTimers(projectId)
      onTimerChange(null)
      await refresh()
      setTimerMessage('Timer stopped')
    } catch (error) { setTimerMessage(`Timer could not stop: ${String(error)}`) }
    finally { setTimerBusy(false) }
  }

  const updateOscRule = (index: number, patch: Partial<OscInputRule>) => {
    setOscInputConfig((current) => ({ ...current, mappings: current.mappings.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule) }))
  }

  const applyOscInputConfig = async (enabled: boolean) => {
    setOscInputBusy(true)
    setOscInputMessage('')
    try {
      const result = enabled
        ? await window.worship.devices.configureOscInput({ ...oscInputConfig, enabled: true })
        : await window.worship.devices.stopOscInput()
      setOscInputConfig(result.config)
      setOscInputStatus(result.status)
      setOscInputMessage(enabled ? `Listening on ${result.status.host}:${result.status.port}` : 'OSC input stopped. Unsaved edits were discarded.')
    } catch (error) {
      setOscInputMessage(`OSC input could not ${enabled ? 'start' : 'stop'}: ${String(error)}`)
      const [config, status] = await Promise.all([
        window.worship.devices.getOscInputConfig().catch(() => oscInputConfig),
        window.worship.devices.getOscInputStatus().catch(() => oscInputStatus),
      ])
      setOscInputConfig(config)
      setOscInputStatus(status)
    } finally { setOscInputBusy(false) }
  }

  const saveOscFeedbackConfig = async () => {
    setOscFeedbackBusy(true)
    setOscFeedbackMessage('')
    try {
      const feedback = await window.worship.devices.configureOscFeedback(oscInputConfig.feedback)
      setOscInputConfig((current) => ({ ...current, feedback }))
      setOscFeedbackMessage(feedback.enabled ? 'Feedback settings saved' : 'Feedback disabled and settings saved')
    } catch (error) { setOscFeedbackMessage(`Feedback settings could not save: ${String(error)}`) }
    finally { setOscFeedbackBusy(false) }
  }

  const sendOscFeedbackTest = async () => {
    setOscFeedbackBusy(true)
    setOscFeedbackMessage('')
    try {
      const feedback = await window.worship.devices.configureOscFeedback(oscInputConfig.feedback)
      setOscInputConfig((current) => ({ ...current, feedback }))
      const result = await window.worship.devices.testOscFeedback()
      setOscFeedbackMessage(`Test sent to ${result.host}:${result.port}${result.address}`)
    } catch (error) { setOscFeedbackMessage(`Test message failed: ${String(error)}`) }
    finally { setOscFeedbackBusy(false) }
  }

  const updateMidiRule = (index: number, patch: Partial<MidiInputMapping>) => {
    setMidiInputConfig((current) => ({ ...current, mappings: current.mappings.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule) }))
  }

  const discoverMidiInputs = async () => {
    setMidiInputBusy(true)
    setMidiInputMessage('')
    try {
      const devices = await requestMidiInputs()
      setMidiInputDevices(devices)
      setMidiInputConfig((current) => {
        if (devices.some((device) => device.id === current.deviceId) || !devices.length) return current
        return { ...current, deviceId: devices[0].id, deviceName: devices[0].name }
      })
      setMidiInputMessage(devices.length ? `Found ${devices.length} MIDI input${devices.length === 1 ? '' : 's'}` : 'No MIDI input devices are connected.')
    } catch (error) {
      setMidiInputDevices([])
      setMidiInputMessage(`MIDI access could not open: ${String(error)}`)
    } finally { setMidiInputBusy(false) }
  }

  const applyMidiInputConfig = async (enabled: boolean) => {
    setMidiInputBusy(true)
    setMidiInputMessage('')
    try {
      if (!enabled) {
        const status = await stopMidiInput()
        const config = await window.worship.devices.configureMidiInput({ ...midiInputConfig, enabled: false })
        setMidiInputConfig(config)
        setMidiInputStatus(status)
        setMidiInputMessage('MIDI input stopped.')
        return
      }
      const selectedDevice = midiInputDevices.find((device) => device.id === midiInputConfig.deviceId)
      const requestedConfig = { ...midiInputConfig, enabled: true, deviceName: selectedDevice?.name || midiInputConfig.deviceName }
      const savedConfig = await window.worship.devices.configureMidiInput(requestedConfig)
      setMidiInputConfig(savedConfig)
      const status = await startMidiInput(savedConfig, (action) => {
        void window.worship.devices.triggerMidiAction(action).catch((error: unknown) => console.warn('MIDI mapped action was rejected:', error))
      })
      setMidiInputStatus(status)
      setMidiInputMessage(`Listening to ${status.deviceName}`)
    } catch (error) {
      await stopMidiInput().catch(() => undefined)
      const config = await window.worship.devices.configureMidiInput({ ...midiInputConfig, enabled: false }).catch(() => ({ ...midiInputConfig, enabled: false }))
      setMidiInputConfig(config)
      setMidiInputStatus(getMidiInputStatus())
      setMidiInputMessage(`MIDI input could not start: ${String(error)}`)
    } finally { setMidiInputBusy(false) }
  }

  const oscInputActions = [
    { value: 'cue.next', label: 'Go live to next cue' },
    { value: 'cue.previous', label: 'Go live to previous cue' },
    { value: 'cue.live', label: 'Take current preview live' },
    { value: 'output.black', label: 'Black outputs' },
    { value: 'output.logo', label: 'Show logo' },
    { value: 'output.clear', label: 'Clear output override' },
    { value: 'timer.start:300', label: 'Start 5 minute timer' },
    { value: 'timer.stop', label: 'Stop timer' },
    ...macros.map((macro) => ({ value: `macro.run:${macro.id}`, label: `Run macro · ${macro.name}` })),
  ]
  const midiInputActions = oscInputActions


  return <div className="automation-workspace">
    <header className="automation-header"><div><span className="panel-eyebrow">AUTOMATION</span><h2>Macros and cue actions</h2><p>Build repeatable sequences for cue navigation, stage messages, timers, output controls, and OSC/MIDI device messages. OSC uses UDP and does not receive confirmation from the device.</p></div><button className="soft-button" disabled={!projectId} onClick={createNew}>+ New Macro</button></header>
    {!projectId && <div className="scene-status">Create or select a desktop project to save macros and timers. MIDI output and device controls remain available.</div>}
    <div className="automation-grid">
      <aside className="automation-list panel">
        <div className="panel-header"><h3>Saved macros</h3><small>{macros.length}</small></div>
        {macros.map((macro) => <button key={macro.id} className={`automation-macro-button ${selectedId === macro.id ? 'active' : ''}`} onClick={() => selectMacro(macro)}><strong>{macro.name}</strong><small>{macro.actions.length} action{macro.actions.length === 1 ? '' : 's'}</small></button>)}
        {!macros.length && <div className="scene-inspector-empty">No macros saved for this project.</div>}
      </aside>
      <section className="automation-editor panel">
        <div className="panel-header"><h3>{selectedMacro ? 'Edit macro' : 'Create macro'}</h3><span className="scene-status">{message}</span></div>
        <label className="scene-field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} /></label>
        <div className="panel-header automation-actions-heading"><h3>Ordered actions</h3><button className="soft-button" onClick={() => setActions((current) => [...current, { type: 'output.clear' }])}>+ Add action</button></div>
        <div className="automation-action-list">
          {actions.map((action, index) => <div key={`${index}-${action.type}`} className="automation-action-row">
            <span className="automation-action-index">{String(index + 1).padStart(2, '0')}</span>
            <select value={action.type} onChange={(event) => {
              const type = event.target.value
              updateAction(index, type === 'osc.send'
                ? { type, host: '127.0.0.1', port: 8000, address: '/worship', valueType: 'none', value: '' }
                : type === 'midi.send' ? { type, messageType: 'note', channel: 1, number: 60, value: 127 } : type === 'dmx.send' ? { type, ...DEFAULT_DMX_CONFIG } : { type, value: undefined })
            }}>
              {ACTIONS.map((entry) => <option key={entry.type} value={entry.type}>{entry.label}</option>)}
            </select>
            {action.type === 'cue.select'
              ? <select value={String(action.value ?? '')} onChange={(event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: Number(event.target.value) } : item))}><option value="">Choose cue</option>{cues.map((cue) => <option key={cue.id} value={cue.id}>{cue.title}</option>)}</select>
              : action.type === 'macro.run'
                ? <select value={String(action.value ?? '')} onChange={(event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: Number(event.target.value) } : item))}><option value="">Choose macro</option>{macros.map((macro) => <option key={macro.id} value={macro.id}>{macro.name}</option>)}</select>
                : action.type === 'osc.send'
                  ? <div className="automation-osc-fields">
                    <input aria-label="OSC destination host" placeholder="Host or IP" value={String(action.host ?? '127.0.0.1')} onChange={(event) => updateAction(index, { host: event.target.value })} />
                    <input aria-label="OSC destination port" type="number" min={1} max={65535} placeholder="Port" value={String(action.port ?? 8000)} onChange={(event) => updateAction(index, { port: event.target.value })} />
                    <input aria-label="OSC address" placeholder="/address" value={String(action.address ?? '/worship')} onChange={(event) => updateAction(index, { address: event.target.value })} />
                    <select aria-label="OSC argument type" value={String(action.valueType ?? 'none')} onChange={(event) => updateAction(index, { valueType: event.target.value, value: event.target.value === 'boolean' ? 'true' : '' })}>
                      <option value="none">No value</option><option value="string">Text</option><option value="integer">Integer</option><option value="float">Float</option><option value="boolean">Boolean</option>
                    </select>
                    {action.valueType === 'boolean'
                      ? <select aria-label="OSC boolean value" value={String(action.value ?? 'true')} onChange={(event) => updateAction(index, { value: event.target.value })}><option value="true">True</option><option value="false">False</option></select>
                      : action.valueType && action.valueType !== 'none'
                        ? <input aria-label="OSC argument value" type={action.valueType === 'integer' || action.valueType === 'float' ? 'number' : 'text'} step={action.valueType === 'integer' ? 1 : 'any'} placeholder="Value" value={String(action.value ?? '')} onChange={(event) => updateAction(index, { value: event.target.value })} />
                        : null}
                  </div>
              : action.type === 'dmx.send' ? <div className="automation-osc-fields"><input aria-label="DMX destination host" value={String(action.host ?? '127.0.0.1')} onChange={(event) => updateAction(index, { host: event.target.value })} /><input aria-label="DMX destination port" type="number" min={1} max={65535} value={String(action.port ?? 6454)} onChange={(event) => updateAction(index, { port: Number(event.target.value) })} /><input aria-label="DMX universe" type="number" min={0} max={32767} value={String(action.universe ?? 0)} onChange={(event) => updateAction(index, { universe: Number(event.target.value) })} /><input aria-label="DMX start channel" type="number" min={1} max={512} value={String(action.startChannel ?? 1)} onChange={(event) => updateAction(index, { startChannel: Number(event.target.value) })} /><input aria-label="DMX channel values" placeholder="255, 128, 0" value={Array.isArray(action.values) ? action.values.join(', ') : ''} onChange={(event) => updateAction(index, { values: event.target.value.split(',').filter((item) => item.trim()).map(Number) })} /></div>
              : action.type === 'midi.send' ? midiFields({ messageType: action.messageType as MidiOutputConfig['message']['messageType'] || 'note', channel: Number(action.channel ?? 1), number: Number(action.number ?? 60), value: Number(action.value ?? 127) }, (patch) => updateAction(index, patch), `Macro MIDI ${index + 1}`)
              : action.type === 'layer.visibility' ? <div className="automation-osc-fields"><input aria-label="Macro layer name" placeholder="Layer name" value={String(action.layer || '')} onChange={(event) => updateAction(index, { layer: event.target.value })} /><select aria-label="Macro layer visibility" value={action.visible === false ? 'hide' : 'show'} onChange={(event) => updateAction(index, { visible: event.target.value === 'show' })}><option value="show">Show</option><option value="hide">Hide</option></select></div>
              : ['stage.message', 'timer.start', 'delay', 'media.seek'].includes(action.type)
                ? <input value={String(action.value ?? (action.type === 'timer.start' ? 300 : action.type === 'delay' ? 250 : action.type === 'media.seek' ? 0 : ''))} placeholder={action.type === 'media.seek' ? 'Seconds' : 'Value'} onChange={(event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} />
                : <span className="automation-action-summary">{describeAction(action, cues, macros)}</span>}
            <button className="text-button" disabled={index === 0} onClick={() => setActions((current) => { const next = current.slice(); const [item] = next.splice(index, 1); next.splice(index - 1, 0, item); return next })}>↑</button>
            <button className="text-button" disabled={index === actions.length - 1} onClick={() => setActions((current) => { const next = current.slice(); const [item] = next.splice(index, 1); next.splice(index + 1, 0, item); return next })}>↓</button>
            <button className="text-button danger" onClick={() => setActions((current) => current.filter((_, i) => i !== index))}>Remove</button>
          </div>)}
          {!actions.length && <div className="automation-empty">Add an action to begin. Actions run from top to bottom.</div>}
        </div>
        <div className="automation-footer">
          <button className="soft-button" disabled={busy || !selectedMacro} onClick={() => { void remove() }}>Delete</button>
          <div />
          <button className="soft-button" disabled={busy || !selectedMacro || !actions.length} onClick={() => { if (selectedMacro) void onRun(selectedMacro) }}>Run</button>
          <button className="action-button live" disabled={busy || !projectId || !name.trim() || !actions.length} onClick={() => { void save() }}>{busy ? 'Saving…' : 'Save Macro'}</button>
        </div>
      </section>
    </div>
    <AutomationScheduling macros={macros} projectId={projectId} />
    <section className="timer-manager panel">
      <header className="timer-manager-header">
        <div><span className="panel-eyebrow">PROJECT TIMERS</span><h3>Saved timers</h3><p>Countdown and elapsed timers persist with this project. Only one project timer can run at a time.</p></div>
        <div className="timer-manager-actions">{activeTimer && <button className="soft-button danger" disabled={timerBusy} onClick={() => { void stopTimer() }}>Stop {activeTimer.name}</button>}<button className="soft-button" disabled={!projectId} onClick={newTimer}>+ New Timer</button></div>
      </header>
      <div className="timer-manager-grid">
        <div className="timer-preset-list">
          {timers.map((timer) => <div key={timer.id} className={`timer-preset-row ${timer.active ? 'active' : ''}`}>
            <button className="timer-preset-select" onClick={() => editTimer(timer)}><strong>{timer.name}</strong><small>{timer.mode === 'elapsed' ? 'Elapsed' : `Countdown · ${timer.durationSeconds}s`}{timer.active ? ' · Running' : ''}</small></button>
            <button className="soft-button" disabled={timerBusy || timer.active} onClick={() => { void startTimer(timer) }}>{timer.active ? 'Running' : 'Start'}</button>
          </div>)}
          {!timers.length && <div className="scene-inspector-empty">No saved timers in this project.</div>}
        </div>
        <div className="timer-preset-editor">
          <div className="panel-header"><h3>{selectedTimer ? 'Edit timer' : 'Create timer'}</h3><span className="scene-status">{timerMessage}</span></div>
          <label className="scene-field"><span>Name</span><input value={timerName} onChange={(event) => setTimerName(event.target.value)} maxLength={120} /></label>
          <label className="scene-field"><span>Mode</span><select value={timerMode} onChange={(event) => setTimerMode(event.target.value as 'countdown' | 'elapsed')}><option value="countdown">Countdown</option><option value="elapsed">Elapsed</option></select></label>
          {timerMode === 'countdown' && <label className="scene-field"><span>Duration · seconds</span><input type="number" min={1} max={86400} value={timerSeconds} onChange={(event) => setTimerSeconds(Number(event.target.value))} /></label>}
          <div className="timer-preset-footer"><button className="soft-button danger" disabled={timerBusy || !selectedTimer} onClick={() => { void removeTimer() }}>Delete</button><button className="action-button live" disabled={timerBusy || !projectId || !timerName.trim()} onClick={() => { void saveTimer() }}>{timerBusy ? 'Working…' : 'Save Timer'}</button></div>
        </div>
      </div>
    </section>
    <section className="osc-input-panel panel">
      <header className="osc-input-header">
        <div><span className="panel-eyebrow">DEVICE CONTROL</span><h3>OSC Input</h3><p>Map incoming OSC button messages to cue actions or saved macros.</p></div>
        <span className={`output-tile-status ${oscInputStatus.active ? 'online' : oscInputStatus.error ? 'warning' : 'offline'}`}><span className={`connected-dot ${oscInputStatus.active ? 'online' : oscInputStatus.error ? 'warning' : 'offline'}`} />{oscInputStatus.active ? `Listening · ${oscInputStatus.host}:${oscInputStatus.port}` : oscInputStatus.error ? 'Listener error' : 'Stopped'}</span>
      </header>
      <div className="osc-input-options">
        <label className="scene-field"><span>UDP port</span><input type="number" min={1024} max={65535} value={oscInputConfig.port} onChange={(event) => setOscInputConfig((current) => ({ ...current, port: Number(event.target.value) }))} /></label>
        <label className="settings-stage-toggle"><input type="checkbox" checked={oscInputConfig.allowLan} onChange={(event) => setOscInputConfig((current) => ({ ...current, allowLan: event.target.checked }))} /><span>Allow OSC from this local network</span></label>
      </div>
      <div className="osc-input-mappings">
        <div className="panel-header"><h3>Address mappings</h3><button className="soft-button" disabled={oscInputConfig.mappings.length >= 64} onClick={() => setOscInputConfig((current) => ({ ...current, mappings: [...current.mappings, { id: `osc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, address: `/worship/custom${current.mappings.length + 1}`, action: 'cue.next' }] }))}>+ Add mapping</button></div>
        {oscInputConfig.mappings.map((rule, index) => <div className="osc-input-mapping" key={rule.id}>
          <input aria-label={`OSC address ${index + 1}`} value={rule.address} placeholder="/worship/cue/next" onChange={(event) => updateOscRule(index, { address: event.target.value })} />
          <select aria-label={`OSC action ${index + 1}`} value={rule.action} onChange={(event) => updateOscRule(index, { action: event.target.value })}>
            {!oscInputActions.some((action) => action.value === rule.action) && <option value={rule.action}>Unavailable action · {rule.action}</option>}
            {oscInputActions.map((action) => <option key={action.value} value={action.value}>{action.label}</option>)}
          </select>
          <button className="text-button danger" aria-label={`Remove OSC mapping ${index + 1}`} onClick={() => setOscInputConfig((current) => ({ ...current, mappings: current.mappings.filter((_, ruleIndex) => ruleIndex !== index) }))}>Remove</button>
        </div>)}
        {!oscInputConfig.mappings.length && <div className="automation-empty">Add an OSC address before starting the listener.</div>}
      </div>
      <div className="osc-input-footer">
        <span className="scene-status">{oscInputMessage || (oscInputStatus.active ? `${oscInputStatus.mappingCount} active mapping${oscInputStatus.mappingCount === 1 ? '' : 's'}` : 'OSC input is disabled until started.')}</span>
        <div><button className="soft-button" disabled={oscInputBusy || !oscInputConfig.mappings.length} onClick={() => { void applyOscInputConfig(true) }}>{oscInputBusy ? 'Applying…' : oscInputStatus.active ? 'Apply & Restart' : 'Save & Start'}</button><button className="soft-button danger" disabled={oscInputBusy || (!oscInputConfig.enabled && !oscInputStatus.active)} onClick={() => { void applyOscInputConfig(false) }}>Stop Listener</button></div>
      </div>
      <small className="osc-input-security-note">OSC uses unauthenticated UDP. It binds to this computer only by default; enabling local-network access exposes mapped actions to devices on your LAN. No-argument messages or first-argument values 1, true, on, or press trigger. Release/zero and other numeric values are ignored, with a 120 ms per-address repeat limit.</small>
    </section>
    <section className="osc-feedback-panel panel">
      <header className="osc-input-header">
        <div><span className="panel-eyebrow">DEVICE STATUS</span><h3>OSC Feedback</h3><p>Send output title, mode, role, and cue changes to an OSC receiver.</p></div>
        <label className="settings-stage-toggle"><input type="checkbox" checked={oscInputConfig.feedback.enabled} onChange={(event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, enabled: event.target.checked } }))} /><span>Enable feedback</span></label>
      </header>
      <div className="osc-feedback-fields">
        <label className="scene-field"><span>Receiver host</span><input value={oscInputConfig.feedback.host} onChange={(event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, host: event.target.value } }))} placeholder="127.0.0.1" /></label>
        <label className="scene-field"><span>UDP port</span><input type="number" min={1} max={65535} value={oscInputConfig.feedback.port} onChange={(event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, port: Number(event.target.value) } }))} /></label>
        <label className="scene-field"><span>Address prefix</span><input value={oscInputConfig.feedback.addressPrefix} onChange={(event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, addressPrefix: event.target.value } }))} placeholder="/worship" /></label>
      </div>
      <div className="osc-input-footer">
        <span className="scene-status">{oscFeedbackMessage || (oscInputConfig.feedback.enabled ? 'Feedback sends only when output status changes.' : 'OSC feedback is disabled.')}</span>
        <div><button className="soft-button" disabled={oscFeedbackBusy} onClick={() => { void saveOscFeedbackConfig() }}>{oscFeedbackBusy ? 'Saving…' : 'Save Feedback'}</button><button className="soft-button" disabled={oscFeedbackBusy || !oscInputConfig.feedback.enabled} onClick={() => { void sendOscFeedbackTest() }}>{oscFeedbackBusy ? 'Sending…' : 'Save & Send Test'}</button></div>
      </div>
      <small className="osc-input-security-note">Addresses: {oscInputConfig.feedback.addressPrefix || '/worship'}/output/&lt;id&gt;/&#123;title,mode,role,cue&#125;. The test message uses {oscInputConfig.feedback.addressPrefix || '/worship'}/test.</small>
    </section>
    <section className="midi-input-panel panel">
      <header className="osc-input-header">
        <div><span className="panel-eyebrow">DEVICE CONTROL</span><h3>MIDI Input</h3><p>Map a connected controller’s notes, control changes, or program changes to cue actions and saved macros.</p></div>
        <span className={`output-tile-status ${midiInputStatus.active ? 'online' : midiInputStatus.error ? 'warning' : 'offline'}`}><span className={`connected-dot ${midiInputStatus.active ? 'online' : midiInputStatus.error ? 'warning' : 'offline'}`} />{midiInputStatus.active ? `Listening · ${midiInputStatus.deviceName}` : midiInputStatus.error ? 'Input unavailable' : midiInputConfig.enabled ? 'Saved · stopped' : 'Stopped'}</span>
      </header>
      <div className="midi-input-device-row">
        <label className="scene-field"><span>Input device</span><select value={midiInputConfig.deviceId} onChange={(event) => {
          const device = midiInputDevices.find((item) => item.id === event.target.value)
          setMidiInputConfig((current) => ({ ...current, deviceId: event.target.value, deviceName: device?.name || '' }))
        }}>
          <option value="">Select a MIDI input</option>
          {midiInputConfig.deviceId && !midiInputDevices.some((device) => device.id === midiInputConfig.deviceId) && <option value={midiInputConfig.deviceId}>{midiInputConfig.deviceName || 'Saved MIDI input'} · not connected</option>}
          {midiInputDevices.map((device) => <option key={device.id} value={device.id}>{device.name}{device.manufacturer ? ` · ${device.manufacturer}` : ''}</option>)}
        </select></label>
        <button className="soft-button" disabled={midiInputBusy} onClick={() => { void discoverMidiInputs() }}>{midiInputBusy ? 'Connecting…' : midiInputDevices.length ? 'Refresh Inputs' : 'Connect MIDI'}</button>
      </div>
      <div className="midi-input-mappings">
        <div className="panel-header"><h3>Button mappings</h3><button className="soft-button" disabled={midiInputConfig.mappings.length >= 64} onClick={() => setMidiInputConfig((current) => ({ ...current, mappings: [...current.mappings, { id: `midi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, messageType: 'note', channel: 1, number: 60, action: 'cue.next' }] }))}>+ Add mapping</button></div>
        {midiInputConfig.mappings.map((rule, index) => <div className="midi-input-mapping" key={rule.id}>
          <select aria-label={`MIDI message type ${index + 1}`} value={rule.messageType} onChange={(event) => updateMidiRule(index, { messageType: event.target.value as MidiInputMapping['messageType'] })}><option value="note">Note-on</option><option value="control-change">Control change</option><option value="program-change">Program change</option></select>
          <label><span>Channel</span><input aria-label={`MIDI channel ${index + 1}`} type="number" min={0} max={16} value={rule.channel} onChange={(event) => updateMidiRule(index, { channel: Number(event.target.value) })} /></label>
          <label><span>Number</span><input aria-label={`MIDI number ${index + 1}`} type="number" min={0} max={127} value={rule.number} onChange={(event) => updateMidiRule(index, { number: Number(event.target.value) })} /></label>
          <select aria-label={`MIDI action ${index + 1}`} value={rule.action} onChange={(event) => updateMidiRule(index, { action: event.target.value })}>
            {!midiInputActions.some((action) => action.value === rule.action) && <option value={rule.action}>Unavailable action · {rule.action}</option>}
            {midiInputActions.map((action) => <option key={action.value} value={action.value}>{action.label}</option>)}
          </select>
          <button className="text-button danger" aria-label={`Remove MIDI mapping ${index + 1}`} onClick={() => setMidiInputConfig((current) => ({ ...current, mappings: current.mappings.filter((_, ruleIndex) => ruleIndex !== index) }))}>Remove</button>
        </div>)}
        {!midiInputConfig.mappings.length && <div className="automation-empty">Connect a MIDI device to monitor quarter-frame timecode, or add a note, CC, or program-change mapping.</div>}
      </div>
      <div className="osc-input-footer">
        <span className="scene-status">{midiInputMessage || (midiInputStatus.active ? `${midiInputConfig.mappings.length} active mapping${midiInputConfig.mappings.length === 1 ? '' : 's'}` : 'MIDI input remains stopped until you start it.')}</span>
        <div><button className="soft-button" disabled={midiInputBusy || !midiInputConfig.deviceId} onClick={() => { void applyMidiInputConfig(true) }}>{midiInputBusy ? 'Starting…' : midiInputStatus.active ? 'Apply & Restart' : 'Save & Start'}</button><button className="soft-button danger" disabled={midiInputBusy || (!midiInputConfig.enabled && !midiInputStatus.active)} onClick={() => { void applyMidiInputConfig(false) }}>Stop Input</button></div>
      </div>
      <small className="osc-input-security-note">Web MIDI access is requested only after Connect MIDI is clicked. System Exclusive messages are not enabled; quarter-frame MIDI timecode is supported. Note-off and zero-velocity note-on events are ignored; control changes trigger only when a value rises from zero, with a 120 ms repeat limit. Channel 0 matches all channels.</small>
    </section>
    <section className="midi-input-panel panel">
      <header className="osc-input-header"><div><span className="panel-eyebrow">DEVICE CONTROL</span><h3>MIDI Output</h3><p>Send notes, control changes and program changes from macros, or test a message directly.</p></div><span className={`output-tile-status ${midiOutputStatus.active ? 'online' : 'offline'}`}><span className={`connected-dot ${midiOutputStatus.active ? 'online' : 'offline'}`} />{midiOutputStatus.active ? `Connected · ${midiOutputStatus.deviceName}` : 'Stopped'}</span></header>
      <div className="midi-input-device-row"><label className="scene-field"><span>Output device</span><select aria-label="MIDI output device" value={midiOutputConfig.deviceId} onChange={(event) => { const device = midiOutputDevices.find((item) => item.id === event.target.value); setMidiOutputConfig((current) => ({ ...current, deviceId: event.target.value, deviceName: device?.name || '' })) }}><option value="">Select a MIDI output</option>{midiOutputConfig.deviceId && !midiOutputDevices.some((device) => device.id === midiOutputConfig.deviceId) && <option value={midiOutputConfig.deviceId}>{midiOutputConfig.deviceName || 'Saved MIDI output'} · not connected</option>}{midiOutputDevices.map((device) => <option key={device.id} value={device.id}>{device.name}{device.manufacturer ? ` · ${device.manufacturer}` : ''}</option>)}</select></label><button className="soft-button" disabled={midiOutputBusy} onClick={() => { void discoverMidiOutputs() }}>Connect MIDI Output</button></div>
      {midiFields(midiOutputConfig.message, (patch) => setMidiOutputConfig((current) => ({ ...current, message: { ...current.message, ...patch } })), 'MIDI output')}
      <div className="osc-input-footer"><span className="scene-status" role="status">{midiOutputMessage || midiOutputStatus.error || 'Web MIDI access is requested only when Connect MIDI Output is clicked.'}</span><div><button className="soft-button" disabled={midiOutputBusy || !midiOutputConfig.deviceId} onClick={() => { void applyMidiOutput(true) }}>Save & Connect</button><button className="soft-button" disabled={midiOutputBusy || !midiOutputStatus.active} onClick={() => { void sendMidiTest() }}>Send MIDI Test</button><button className="soft-button danger" disabled={midiOutputBusy || !midiOutputStatus.active} onClick={() => { void applyMidiOutput(false) }}>Stop Output</button></div></div>
      <small className="osc-input-security-note">Channels 1–16; note and control-change values 0–127. Notes automatically send note-off 150 ms after note-on. System Exclusive is disabled.</small>
    </section>
  </div>
}
