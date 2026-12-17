import type { MidiInputDevice } from '../../../shared/midi'
import { DEFAULT_MIDI_OUTPUT_CONFIG, MidiOutputConfig, MidiOutputMessage, midiOutputBytes, normalizeMidiOutputConfig } from '../../../shared/midiOutput'
import { requestMidiAccess, subscribeMidiAccessState } from './midiAccess'

type Port = { id: string; name?: string; manufacturer?: string; state?: string; open?: () => Promise<unknown>; close?: () => Promise<unknown>; send: (data: number[], timestamp?: number) => void; clear?: () => void }
type Access = { outputs: Map<string, Port>; onstatechange: ((event: unknown) => void) | null; addEventListener?: (type: string, listener: (event: unknown) => void) => void }
export type MidiOutputStatus = { supported: boolean; active: boolean; deviceId: string; deviceName: string; outputCount: number; error?: string }
let access: Access | null = null
let current: MidiOutputConfig = DEFAULT_MIDI_OUTPUT_CONFIG
let active: Port | null = null
let status: MidiOutputStatus = { supported: false, active: false, deviceId: '', deviceName: '', outputCount: 0 }
let operation = Promise.resolve()
let opening = false
let attached = false
const subscribers = new Set<(status: MidiOutputStatus) => void>()

const publish = (next: MidiOutputStatus) => { status = next; subscribers.forEach((listener) => listener({ ...status })) }
const devices = (): MidiInputDevice[] => access ? Array.from(access.outputs.values()).filter((port) => port.state !== 'disconnected').map((port) => ({ id: port.id, name: port.name || 'MIDI output', manufacturer: port.manufacturer || '' })) : []

async function getAccess(): Promise<Access> {
  if (!access) {
    try { access = await requestMidiAccess() as Access } catch (error) { publish({ ...status, supported: false, active: false, error: String(error) }); throw error }
    const handleChange = () => {
      const available = devices()
      if (current.enabled && !available.some((device) => device.id === current.deviceId)) { active = null; publish({ supported: true, active: false, deviceId: current.deviceId, deviceName: current.deviceName, outputCount: available.length, error: 'The selected MIDI output is disconnected.' }) }
      else if (current.enabled && !active && !opening) void connect(current).catch(() => undefined)
      else publish({ ...status, supported: true, outputCount: available.length })
    }
    if (!attached) { subscribeMidiAccessState(handleChange); attached = true }
  }
  return access
}

async function connect(config: MidiOutputConfig): Promise<MidiOutputStatus> {
  if (!config.enabled) return disconnect()
  if (!config.deviceId) throw new Error('Choose a MIDI output device before starting.')
  const midi = await getAccess()
  const port = midi.outputs.get(config.deviceId)
  if (!port || port.state === 'disconnected') { active = null; publish({ supported: true, active: false, deviceId: config.deviceId, deviceName: config.deviceName, outputCount: devices().length, error: 'The selected MIDI output is disconnected.' }); throw new Error(status.error) }
  if (active && active.id !== port.id) await active.close?.().catch(() => undefined)
  opening = true
  try { await port.open?.() } catch (error) { if (current.deviceId === config.deviceId && current.enabled) { active = null; publish({ supported: true, active: false, deviceId: config.deviceId, deviceName: config.deviceName, outputCount: devices().length, error: String(error) }) }; throw error } finally { opening = false }
  if (!current.enabled || current.deviceId !== config.deviceId) return { ...status }
  active = port
  publish({ supported: true, active: true, deviceId: port.id, deviceName: port.name || config.deviceName || 'MIDI output', outputCount: devices().length })
  return { ...status }
}

function disconnect(): MidiOutputStatus {
  if (active) { active.clear?.(); void active.close?.().catch(() => undefined) }
  active = null
  publish({ supported: Boolean(access), active: false, deviceId: current.deviceId, deviceName: current.deviceName, outputCount: devices().length })
  return { ...status }
}

export async function requestMidiOutputs(): Promise<MidiInputDevice[]> {
  await getAccess(); const list = devices(); publish({ ...status, supported: true, outputCount: list.length }); return list
}

export function configureMidiOutput(value: unknown): Promise<MidiOutputStatus> {
  const next = normalizeMidiOutputConfig(value)
  const result = operation.then(async () => { current = next; return connect(next) })
  operation = result.then(() => undefined, () => undefined)
  return result
}

export async function sendMidiOutput(message: unknown): Promise<{ sent: true; bytes: number[] }> {
  const bytes = midiOutputBytes(message)
  if (!current.enabled || !active || active.state === 'disconnected') throw new Error('MIDI output is not connected. Enable an output in Automation first.')
  try { active.send(bytes) } catch (error) { publish({ ...status, active: false, error: String(error) }); active = null; throw error }
  if (bytes[0] >> 4 === 0x9 && bytes[2] > 0) {
    const port = active
    setTimeout(() => { if (port === active && port.state !== 'disconnected') { try { port.send([0x80 | (bytes[0] & 0x0f), bytes[1], 0]) } catch { /* device disconnected */ } } }, 150)
  }
  return { sent: true, bytes }
}

export const getMidiOutputStatus = () => ({ ...status })
export function subscribeMidiOutputStatus(subscriber: (status: MidiOutputStatus) => void): () => void { subscribers.add(subscriber); subscriber({ ...status }); return () => subscribers.delete(subscriber) }
export const testMidiOutput = (message?: MidiOutputMessage) => sendMidiOutput(message || current.message)

const STORAGE_KEY = 'worship-midi-output'
export async function readMidiOutputConfig(): Promise<MidiOutputConfig> {
  const native = (globalThis as any).window?.worship?.devices?.getMidiOutputConfig
  if (native) return native()
  try { return normalizeMidiOutputConfig(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || '{}')) } catch { return { ...DEFAULT_MIDI_OUTPUT_CONFIG, message: { ...DEFAULT_MIDI_OUTPUT_CONFIG.message } } }
}

export async function saveMidiOutputConfig(value: unknown): Promise<MidiOutputConfig> {
  const config = normalizeMidiOutputConfig(value)
  const native = (globalThis as any).window?.worship?.devices?.configureMidiOutput
  if (native) return native(config)
  if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  return config
}

export async function restoreMidiOutput(): Promise<void> {
  const config = await readMidiOutputConfig()
  if (config.enabled) await configureMidiOutput(config)
}
