import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { MidiInputConfig, MidiInputMapping, MidiMessageType } from '../shared/midi'
import { DEFAULT_MIDI_OUTPUT_CONFIG, MidiOutputConfig, normalizeMidiOutputConfig } from '../shared/midiOutput'

const DEFAULT_MIDI_INPUT_CONFIG: MidiInputConfig = {
  enabled: false,
  deviceId: '',
  deviceName: '',
  mappings: [],
}

const MIDI_ACTION_PATTERN = /^(?:cue\.(?:next|previous|live)|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:.{1,500})$/

export function isApprovedMidiAction(action: unknown): action is string {
  return typeof action === 'string' && MIDI_ACTION_PATTERN.test(action)
}

function midiInputConfigPath(): string {
  return path.join(app.getPath('userData'), 'midi-input.json')
}

export function normalizeMidiInputConfig(value: unknown): MidiInputConfig {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  if (source.enabled !== undefined && typeof source.enabled !== 'boolean') throw new Error('MIDI input enabled must be a boolean.')
  const deviceId = String(source.deviceId ?? '').trim().slice(0, 512)
  const deviceName = String(source.deviceName ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120)
  const rawMappings = source.mappings === undefined ? [] : source.mappings
  if (!Array.isArray(rawMappings) || rawMappings.length > 64) throw new Error('MIDI input supports up to 64 mappings.')
  const seen = new Map<string, Set<number>>()
  const mappings = rawMappings.map((raw, index): MidiInputMapping => {
    const row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    const messageType = String(row.messageType ?? '') as MidiMessageType
    const channel = Number(row.channel)
    const number = Number(row.number)
    const action = String(row.action ?? '').trim()
    if (!['note', 'control-change', 'program-change'].includes(messageType)) throw new Error(`MIDI mapping ${index + 1} has an unsupported message type.`)
    if (!Number.isInteger(channel) || channel < 0 || channel > 16) throw new Error(`MIDI mapping ${index + 1} channel must be 0 (all) or 1–16.`)
    if (!Number.isInteger(number) || number < 0 || number > 127) throw new Error(`MIDI mapping ${index + 1} number must be between 0 and 127.`)
    if (!isApprovedMidiAction(action)) throw new Error(`MIDI mapping ${index + 1} uses an unsupported action.`)
    const key = `${messageType}:${number}`
    const channels = seen.get(key) || new Set<number>()
    if (channels.has(channel) || channels.has(0) || (channel === 0 && channels.size > 0)) throw new Error(`MIDI ${messageType} ${channel || 'all'}:${number} is mapped more than once.`)
    channels.add(channel)
    seen.set(key, channels)
    return { id: String(row.id ?? `midi-${index + 1}`).slice(0, 120), messageType, channel, number, action }
  })
  return { enabled: source.enabled === true, deviceId, deviceName, mappings }
}

export function readMidiInputConfig(): MidiInputConfig {
  try {
    return normalizeMidiInputConfig(JSON.parse(fs.readFileSync(midiInputConfigPath(), 'utf8')))
  } catch {
    return { ...DEFAULT_MIDI_INPUT_CONFIG, mappings: [] }
  }
}

export function writeMidiInputConfig(value: unknown): MidiInputConfig {
  const config = normalizeMidiInputConfig(value)
  const target = midiInputConfigPath()
  const temporary = `${target}.tmp`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8')
  fs.renameSync(temporary, target)
  return config
}

const midiOutputConfigPath = () => path.join(app.getPath('userData'), 'midi-output.json')

export function readMidiOutputConfig(): MidiOutputConfig {
  try { return normalizeMidiOutputConfig(JSON.parse(fs.readFileSync(midiOutputConfigPath(), 'utf8'))) } catch { return { ...DEFAULT_MIDI_OUTPUT_CONFIG, message: { ...DEFAULT_MIDI_OUTPUT_CONFIG.message } } }
}

export function writeMidiOutputConfig(value: unknown): MidiOutputConfig {
  const config = normalizeMidiOutputConfig(value)
  const target = midiOutputConfigPath(), temporary = `${target}.tmp`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8')
  fs.renameSync(temporary, target)
  return config
}
