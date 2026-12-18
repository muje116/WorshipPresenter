import type { MidiMessageType } from './midi'

export type MidiOutputMessage = { messageType: MidiMessageType; channel: number; number: number; value: number }
export type MidiOutputConfig = { enabled: boolean; deviceId: string; deviceName: string; message: MidiOutputMessage }
export const DEFAULT_MIDI_OUTPUT_CONFIG: MidiOutputConfig = { enabled: false, deviceId: '', deviceName: '', message: { messageType: 'note', channel: 1, number: 60, value: 127 } }

export function normalizeMidiOutputMessage(value: unknown): MidiOutputMessage {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const messageType = String(source.messageType ?? 'note') as MidiMessageType
  const channel = Number(source.channel ?? 1), number = Number(source.number ?? 60), data = Number(source.value ?? 127)
  if (!['note', 'control-change', 'program-change'].includes(messageType)) throw new Error('MIDI output message type is unsupported.')
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) throw new Error('MIDI output channel must be between 1 and 16.')
  if (!Number.isInteger(number) || number < 0 || number > 127) throw new Error('MIDI output number must be between 0 and 127.')
  if (!Number.isInteger(data) || data < 0 || data > 127) throw new Error('MIDI output value must be between 0 and 127.')
  return { messageType, channel, number, value: data }
}

export function normalizeMidiOutputConfig(value: unknown): MidiOutputConfig {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  if (source.enabled !== undefined && typeof source.enabled !== 'boolean') throw new Error('MIDI output enabled must be a boolean.')
  return { enabled: source.enabled === true, deviceId: String(source.deviceId ?? '').trim().slice(0, 512), deviceName: String(source.deviceName ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120), message: normalizeMidiOutputMessage(source.message) }
}

export function midiOutputBytes(value: unknown): number[] {
  const message = normalizeMidiOutputMessage(value)
  const channel = message.channel - 1
  if (message.messageType === 'program-change') return [0xc0 | channel, message.number]
  return [(message.messageType === 'note' ? 0x90 : 0xb0) | channel, message.number, message.value]
}
