import { MidiInputConfig, MidiInputDevice, MidiInputMapping, MidiInputStatus } from '../../../shared/midi'
import { MidiTimecodeDecoder, TimecodeFrame } from '../../../shared/timecode'
import { requestMidiAccess, subscribeMidiAccessState } from './midiAccess'

type MidiInputPort = {
  id: string
  name?: string
  manufacturer?: string
  state?: string
  onmidimessage: ((event: { data: Uint8Array }) => void) | null
  open?: () => Promise<unknown>
  close?: () => Promise<unknown>
}

type MidiAccess = {
  inputs: Map<string, MidiInputPort>
  onstatechange: ((event: { port?: MidiInputPort }) => void) | null
  addEventListener?: (type: string, listener: (event: { port?: MidiInputPort }) => void) => void
}

let access: MidiAccess | null = null
let activeInput: MidiInputPort | null = null
let activeConfig: MidiInputConfig | null = null
let attached = false
let inputOpening = false
let actionHandler: ((action: string) => void) | null = null
let status: MidiInputStatus = { supported: false, active: false, deviceId: '', deviceName: '', inputCount: 0 }
const statusSubscribers = new Set<(next: MidiInputStatus) => void>()
const controlChangePressed = new Set<string>()
const lastTriggeredAt = new Map<string, number>()
const timecodeDecoder = new MidiTimecodeDecoder()
const timecodeSubscribers = new Set<(frame: TimecodeFrame) => void>()
let latestTimecode: TimecodeFrame | null = null

function publishStatus(next: MidiInputStatus): void {
  status = next
  statusSubscribers.forEach((subscriber) => subscriber({ ...next }))
}

function availableInputs(): MidiInputDevice[] {
  if (!access) return []
  return Array.from(access.inputs.values())
    .filter((input) => input.state !== 'disconnected')
    .map((input) => ({ id: input.id, name: input.name || 'MIDI input', manufacturer: input.manufacturer || '' }))
}

function matches(mapping: MidiInputMapping, messageType: MidiInputMapping['messageType'], channel: number, number: number): boolean {
  return mapping.messageType === messageType && mapping.number === number && (mapping.channel === 0 || mapping.channel === channel)
}

function dispatchMessage(data: Uint8Array): void {
  if (!activeConfig || data.length < 2) return
  if (data[0] === 0xf1 || data[0] === 0xf0) { const frame = timecodeDecoder.decode(data); if (frame) { latestTimecode = frame; timecodeSubscribers.forEach((listener) => listener(frame)) }; return }
  if (!actionHandler) return
  const statusByte = data[0] & 0xff
  if (statusByte >= 0xf0) return
  const command = statusByte & 0xf0
  const channel = (statusByte & 0x0f) + 1
  const number = data[1] & 0x7f
  let messageType: MidiInputMapping['messageType'] | null = null
  let trigger = true
  let value = data.length > 2 ? data[2] & 0x7f : 0

  if (command === 0x90) {
    messageType = 'note'
    if (value === 0) trigger = false
  } else if (command === 0x80) {
    messageType = 'note'
    trigger = false
  } else if (command === 0xb0) {
    messageType = 'control-change'
    const pressedKey = `${channel}:${number}`
    if (value === 0) {
      controlChangePressed.delete(pressedKey)
      trigger = false
    } else if (controlChangePressed.has(pressedKey)) {
      trigger = false
    } else {
      controlChangePressed.add(pressedKey)
    }
  } else if (command === 0xc0) {
    messageType = 'program-change'
  } else {
    return
  }
  if (!trigger || !messageType) return

  const now = Date.now()
  for (const mapping of activeConfig.mappings) {
    if (!matches(mapping, messageType, channel, number)) continue
    const last = lastTriggeredAt.get(mapping.id) || 0
    if (now - last < 120) continue
    lastTriggeredAt.set(mapping.id, now)
    actionHandler(mapping.action)
  }
}

async function attachConfiguredInput(): Promise<void> {
  if (!access || !activeConfig?.enabled || inputOpening) return
  const nextInput = access.inputs.get(activeConfig.deviceId)
  if (!nextInput || nextInput.state === 'disconnected') {
    if (activeInput) activeInput.onmidimessage = null
    activeInput = null
    publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount: availableInputs().length, error: 'The selected MIDI input is disconnected.' })
    return
  }
  if (activeInput && activeInput.id !== nextInput.id) activeInput.onmidimessage = null
  inputOpening = true
  try {
    await nextInput.open?.()
    if (!activeConfig?.enabled || access.inputs.get(activeConfig.deviceId) !== nextInput) return
    nextInput.onmidimessage = (event) => dispatchMessage(event.data)
    activeInput = nextInput
    publishStatus({ supported: true, active: true, deviceId: nextInput.id, deviceName: nextInput.name || activeConfig.deviceName || 'MIDI input', inputCount: availableInputs().length })
  } catch (error) {
    activeInput = null
    publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount: availableInputs().length, error: String(error) })
    throw error
  } finally { inputOpening = false }
}

function handleAccessStateChange(): void {
  const inputCount = availableInputs().length
  if (!activeConfig?.enabled) {
    publishStatus({ supported: true, active: false, deviceId: status.deviceId, deviceName: status.deviceName, inputCount })
    return
  }
  const found = access?.inputs.get(activeConfig.deviceId)
  if (!found || found.state === 'disconnected') {
    if (activeInput) activeInput.onmidimessage = null
    activeInput = null
    controlChangePressed.clear()
    publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount, error: 'The selected MIDI input is disconnected.' })
    return
  }
  void attachConfiguredInput().catch(() => undefined)
}

export async function requestMidiInputs(): Promise<MidiInputDevice[]> {
  try {
    if (!access) {
      access = await requestMidiAccess() as MidiAccess
      if (!attached) { subscribeMidiAccessState(handleAccessStateChange); attached = true }
    }
  } catch (error) {
    publishStatus({ ...status, supported: false, active: false, error: String(error) })
    throw error
  }
  const inputs = availableInputs()
  publishStatus({ supported: true, active: status.active, deviceId: status.deviceId, deviceName: status.deviceName, inputCount: inputs.length })
  return inputs
}

export async function startMidiInput(config: MidiInputConfig, onAction: (action: string) => void): Promise<MidiInputStatus> {
  if (!config.enabled) throw new Error('Save an enabled MIDI input configuration before starting.')
  if (!config.deviceId) throw new Error('Choose a MIDI input device before starting.')
  if (activeInput) {
    activeInput.onmidimessage = null
    await activeInput.close?.().catch(() => undefined)
  }
  activeInput = null
  controlChangePressed.clear()
  lastTriggeredAt.clear()
  activeConfig = config
  timecodeDecoder.reset(); latestTimecode = null
  actionHandler = onAction
  await requestMidiInputs()
  await attachConfiguredInput()
  if (!status.active) throw new Error(status.error || 'MIDI input could not start.')
  return { ...status }
}

export async function stopMidiInput(): Promise<MidiInputStatus> {
  const input = activeInput
  activeInput = null
  if (input) {
    input.onmidimessage = null
    await input.close?.().catch(() => undefined)
  }
  activeConfig = null
  timecodeDecoder.reset(); latestTimecode = null
  actionHandler = null
  controlChangePressed.clear()
  lastTriggeredAt.clear()
  publishStatus({ supported: Boolean(access), active: false, deviceId: status.deviceId, deviceName: status.deviceName, inputCount: availableInputs().length })
  return { ...status }
}

export function getMidiInputStatus(): MidiInputStatus { return { ...status } }

export function subscribeMidiInputStatus(subscriber: (next: MidiInputStatus) => void): () => void {
  statusSubscribers.add(subscriber)
  subscriber({ ...status })
  return () => statusSubscribers.delete(subscriber)
}

export function subscribeMidiTimecode(listener: (frame: TimecodeFrame) => void): () => void { timecodeSubscribers.add(listener); if (latestTimecode) listener(latestTimecode); return () => timecodeSubscribers.delete(listener) }
