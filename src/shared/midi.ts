export type MidiMessageType = 'note' | 'control-change' | 'program-change'

export type MidiInputMapping = {
  id: string
  messageType: MidiMessageType
  channel: number
  number: number
  action: string
}

export type MidiInputConfig = {
  enabled: boolean
  deviceId: string
  deviceName: string
  mappings: MidiInputMapping[]
}

export type MidiInputDevice = { id: string; name: string; manufacturer: string }

export type MidiInputStatus = {
  supported: boolean
  active: boolean
  deviceId: string
  deviceName: string
  inputCount: number
  error?: string
}
