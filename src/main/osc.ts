import dgram from 'dgram'
import { isIP } from 'net'
import fs from 'fs'
import path from 'path'
import { app } from 'electron'

export type OscValueType = 'none' | 'string' | 'integer' | 'float' | 'boolean'
export type OscMessageInput = {
  host: string
  port: number
  address: string
  valueType?: OscValueType
  value?: string | number | boolean | null
}

export type OscInputMapping = { id: string; address: string; action: string }
export type OscFeedbackConfig = { enabled: boolean; host: string; port: number; addressPrefix: string }
export type OscInputConfig = { enabled: boolean; port: number; allowLan: boolean; mappings: OscInputMapping[]; feedback: OscFeedbackConfig }
export type OscInputStatus = { enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string }

const DEFAULT_OSC_INPUT_CONFIG: OscInputConfig = {
  enabled: false,
  port: 8001,
  allowLan: false,
  mappings: [{ id: 'cue-next', address: '/worship/cue/next', action: 'cue.next' }],
  feedback: { enabled: false, host: '127.0.0.1', port: 8000, addressPrefix: '/worship' },
}
const OSC_INPUT_ACTION_PATTERN = /^(?:cue\.(?:next|previous|live)|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:.{1,500})$/
let inputSocket: dgram.Socket | null = null
let inputStatus: OscInputStatus = { enabled: false, active: false, port: 8001, host: '127.0.0.1', mappingCount: 0 }
let inputOperation: Promise<unknown> = Promise.resolve()

function serializeInputOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = inputOperation.then(operation, operation)
  inputOperation = result.then(() => undefined, () => undefined)
  return result
}

function oscInputConfigPath(): string {
  return path.join(app.getPath('userData'), 'osc-input.json')
}

export function normalizeOscInputConfig(value: unknown): OscInputConfig {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const port = Number(source.port ?? DEFAULT_OSC_INPUT_CONFIG.port)
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('OSC input port must be between 1024 and 65535.')
  if (source.enabled !== undefined && typeof source.enabled !== 'boolean') throw new Error('OSC input enabled must be a boolean.')
  if (source.allowLan !== undefined && typeof source.allowLan !== 'boolean') throw new Error('OSC LAN access must be a boolean.')
  const rawMappings = source.mappings === undefined ? DEFAULT_OSC_INPUT_CONFIG.mappings : source.mappings
  if (!Array.isArray(rawMappings) || rawMappings.length > 64) throw new Error('OSC input supports up to 64 address mappings.')
  const seenAddresses = new Set<string>()
  const mappings = rawMappings.map((raw, index): OscInputMapping => {
    const row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    const address = String(row.address ?? '').trim()
    const action = String(row.action ?? '').trim()
    if (!/^\/[A-Za-z0-9_./-]{1,127}$/.test(address)) throw new Error(`OSC mapping ${index + 1} needs a simple OSC address beginning with / (128 characters max).`)
    if (seenAddresses.has(address)) throw new Error(`OSC address ${address} is mapped more than once.`)
    if (!OSC_INPUT_ACTION_PATTERN.test(action)) throw new Error(`OSC mapping ${index + 1} uses an unsupported action.`)
    seenAddresses.add(address)
    return { id: String(row.id ?? `mapping-${index + 1}`).slice(0, 120), address, action }
  })
  const rawFeedback = source.feedback && typeof source.feedback === 'object' ? source.feedback as Record<string, unknown> : {}
  const host = String(rawFeedback.host ?? DEFAULT_OSC_INPUT_CONFIG.feedback.host).trim()
  const feedbackPort = Number(rawFeedback.port ?? DEFAULT_OSC_INPUT_CONFIG.feedback.port)
  const addressPrefix = String(rawFeedback.addressPrefix ?? DEFAULT_OSC_INPUT_CONFIG.feedback.addressPrefix).trim().replace(/\/+$/, '')
  if (rawFeedback.enabled !== undefined && typeof rawFeedback.enabled !== 'boolean') throw new Error('OSC feedback enabled must be a boolean.')
  if (!host || host.length > 253 || (isIP(host) === 0 && !/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host))) {
    throw new Error('OSC feedback host must be an IP address or a valid host name.')
  }
  if (!Number.isInteger(feedbackPort) || feedbackPort < 1 || feedbackPort > 65535) throw new Error('OSC feedback port must be between 1 and 65535.')
  if (!/^\/[A-Za-z0-9_/-]{1,63}$/.test(addressPrefix)) throw new Error('OSC feedback prefix must be a simple path beginning with / (64 characters max).')
  return {
    enabled: source.enabled === true,
    port,
    allowLan: source.allowLan === true,
    mappings,
    feedback: { enabled: rawFeedback.enabled === true, host, port: feedbackPort, addressPrefix },
  }
}

export function readOscInputConfig(): OscInputConfig {
  try {
    return normalizeOscInputConfig(JSON.parse(fs.readFileSync(oscInputConfigPath(), 'utf8')))
  } catch {
    return { ...DEFAULT_OSC_INPUT_CONFIG, mappings: DEFAULT_OSC_INPUT_CONFIG.mappings.map((mapping) => ({ ...mapping })), feedback: { ...DEFAULT_OSC_INPUT_CONFIG.feedback } }
  }
}

export function writeOscInputConfig(value: unknown): OscInputConfig {
  const config = normalizeOscInputConfig(value)
  const target = oscInputConfigPath()
  const temporary = `${target}.tmp`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8')
  fs.renameSync(temporary, target)
  return config
}

function readOscString(packet: Buffer, offset: number): { value: string; next: number } {
  const terminator = packet.indexOf(0, offset)
  if (terminator < 0) throw new Error('OSC string is not null terminated.')
  const value = packet.toString('utf8', offset, terminator)
  const next = Math.ceil((terminator + 1) / 4) * 4
  if (next > packet.length) throw new Error('OSC string padding is invalid.')
  return { value, next }
}

function parseOscMessage(packet: Buffer): { address: string; args: Array<string | number | boolean | null> } {
  if (!packet.length || packet.length > 8192) throw new Error('OSC input packet size is invalid.')
  const address = readOscString(packet, 0)
  if (!address.value.startsWith('/')) throw new Error('OSC address is invalid.')
  const tags = readOscString(packet, address.next)
  if (!tags.value.startsWith(',')) throw new Error('OSC type tag string is invalid.')
  const args: Array<string | number | boolean | null> = []
  let offset = tags.next
  for (const tag of tags.value.slice(1)) {
    if (tag === 'i' || tag === 'f') {
      if (offset + 4 > packet.length) throw new Error('OSC numeric argument is truncated.')
      args.push(tag === 'i' ? packet.readInt32BE(offset) : packet.readFloatBE(offset))
      offset += 4
    } else if (tag === 's' || tag === 'S') {
      const argument = readOscString(packet, offset)
      args.push(argument.value)
      offset = argument.next
    } else if (tag === 'T' || tag === 'F' || tag === 'N' || tag === 'I') {
      args.push(tag === 'T' ? true : tag === 'F' ? false : null)
    } else {
      throw new Error(`Unsupported OSC argument type: ${tag}`)
    }
  }
  if (offset !== packet.length) throw new Error('OSC message has unexpected trailing data.')
  return { address: address.value, args }
}

function isOscButtonPress(args: Array<string | number | boolean | null>): boolean {
  if (!args.length) return true
  const first = args[0]
  if (first === true || first === 1) return true
  return typeof first === 'string' && ['1', 'true', 'on', 'press', 'pressed'].includes(first.trim().toLowerCase())
}

export function getOscInputStatus(): OscInputStatus { return { ...inputStatus } }

async function stopOscInputNow(): Promise<OscInputStatus> {
  const socket = inputSocket
  inputSocket = null
  if (socket) await new Promise<void>((resolve) => {
    try { socket.close(() => resolve()) } catch { resolve() }
  })
  inputStatus = { enabled: false, active: false, port: inputStatus.port, host: inputStatus.host, mappingCount: inputStatus.mappingCount }
  return getOscInputStatus()
}

export function stopOscInput(): Promise<OscInputStatus> {
  return serializeInputOperation(stopOscInputNow)
}

async function startOscInputNow(value: unknown, onAction: (action: string, address: string) => void): Promise<OscInputStatus> {
  const config = normalizeOscInputConfig(value)
  await stopOscInputNow()
  const host = config.allowLan ? '0.0.0.0' : '127.0.0.1'
  inputStatus = { enabled: config.enabled, active: false, port: config.port, host, mappingCount: config.mappings.length }
  if (!config.enabled) return getOscInputStatus()
  if (!config.mappings.length) throw new Error('Add at least one OSC address mapping before starting the listener.')

  const mappings = new Map(config.mappings.map((mapping) => [mapping.address, mapping.action]))
  const lastTriggeredAt = new Map<string, number>()
  const socket = dgram.createSocket('udp4')
  inputSocket = socket
  await new Promise<void>((resolve, reject) => {
    const onListening = () => { socket.off('error', onInitialError); resolve() }
    const onInitialError = (error: Error) => {
      socket.off('listening', onListening)
      inputSocket = null
      try { socket.close() } catch { /* socket was never bound */ }
      reject(error)
    }
    socket.once('listening', onListening)
    socket.once('error', onInitialError)
    socket.bind(config.port, host)
  }).catch(async (error) => {
    await stopOscInputNow()
    const detail = error instanceof Error ? error.message : String(error)
    inputStatus = { enabled: config.enabled, active: false, port: config.port, host, mappingCount: config.mappings.length, error: detail }
    throw new Error(`Could not listen for OSC on ${host}:${config.port}. ${detail}`)
  })
  socket.on('message', (packet) => {
    try {
      const message = parseOscMessage(packet)
      const action = mappings.get(message.address)
      if (!action || !isOscButtonPress(message.args)) return
      const now = Date.now()
      if (now - (lastTriggeredAt.get(message.address) || 0) < 120) return
      lastTriggeredAt.set(message.address, now)
      onAction(action, message.address)
    } catch {
      // Malformed or unsupported datagrams are ignored; configured addresses remain the only trigger surface.
    }
  })
  socket.on('error', (error) => {
    if (inputSocket !== socket) return
    inputSocket = null
    inputStatus = { ...inputStatus, active: false, error: error.message }
    try { socket.close() } catch { /* socket already closed */ }
  })
  inputStatus = { enabled: config.enabled, active: true, port: config.port, host, mappingCount: config.mappings.length }
  return getOscInputStatus()
}

export function startOscInput(value: unknown, onAction: (action: string, address: string) => void): Promise<OscInputStatus> {
  return serializeInputOperation(() => startOscInputNow(value, onAction))
}

function paddedOscString(value: string): Buffer {
  const raw = Buffer.from(`${value}\0`, 'utf8')
  const padded = Buffer.alloc(Math.ceil(raw.length / 4) * 4)
  raw.copy(padded)
  return padded
}

function normalizeInput(input: OscMessageInput) {
  const host = String(input?.host || '').trim()
  const port = Number(input?.port)
  const address = String(input?.address || '').trim()
  const valueType = input?.valueType || 'none'
  if (!host || host.length > 253 || (isIP(host) === 0 && !/^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host))) {
    throw new Error('OSC destination host must be an IP address or a valid host name.')
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('OSC destination port must be between 1 and 65535.')
  if (!address.startsWith('/') || address.includes('\0') || address.length > 1024) throw new Error('OSC address must start with / and be at most 1024 characters.')
  if (!['none', 'string', 'integer', 'float', 'boolean'].includes(valueType)) throw new Error('OSC argument type is unsupported.')
  const value = input.value
  if (valueType === 'string' && (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value, 'utf8') > 4096)) throw new Error('OSC string arguments must be text up to 4 KB and cannot contain a null character.')
  if (valueType === 'integer' && (!Number.isInteger(Number(value)) || Number(value) < -2147483648 || Number(value) > 2147483647)) throw new Error('OSC integer arguments must fit in a signed 32-bit value.')
  if (valueType === 'float' && (!Number.isFinite(Number(value)) || Math.abs(Number(value)) > 3.4028234e38)) throw new Error('OSC float arguments must be finite 32-bit numbers.')
  if (valueType === 'boolean' && typeof value !== 'boolean' && value !== 'true' && value !== 'false') throw new Error('OSC boolean arguments must be true or false.')
  return { host, port, address, valueType, value }
}

function encodeOscMessage(input: OscMessageInput): { host: string; port: number; address: string; packet: Buffer } {
  const { host, port, address, valueType, value } = normalizeInput(input)
  let typeTag = ''
  let valueBuffer: Buffer = Buffer.alloc(0)
  if (valueType === 'string') {
    typeTag = 's'
    valueBuffer = paddedOscString(String(value))
  } else if (valueType === 'integer') {
    typeTag = 'i'
    valueBuffer = Buffer.alloc(4)
    valueBuffer.writeInt32BE(Number(value), 0)
  } else if (valueType === 'float') {
    typeTag = 'f'
    valueBuffer = Buffer.alloc(4)
    valueBuffer.writeFloatBE(Number(value), 0)
  } else if (valueType === 'boolean') {
    typeTag = value === true || value === 'true' ? 'T' : 'F'
  }

  return { host, port, address, packet: Buffer.concat([paddedOscString(address), paddedOscString(`,${typeTag}`), valueBuffer]) }
}

export async function sendOscMessages(inputs: OscMessageInput[]): Promise<Array<{ sent: true; host: string; port: number; address: string; bytes: number }>> {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 16) throw new Error('Send between 1 and 16 OSC messages at a time.')
  const encoded = inputs.map(encodeOscMessage)
  const destination = encoded[0]
  if (encoded.some((entry) => entry.host !== destination.host || entry.port !== destination.port)) throw new Error('OSC message batches must share one destination.')
  const family = isIP(destination.host) === 6 ? 'udp6' : 'udp4'
  const socket = dgram.createSocket(family)
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const timeout = setTimeout(() => finish(new Error('OSC destination lookup timed out.')), 3000)
    const finish = (error?: Error | null) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      socket.removeAllListeners('error')
      try { socket.close() } catch { /* already closed */ }
      if (error) reject(error)
      else resolve()
    }
    socket.once('error', (error) => finish(error))
    let remaining = encoded.length
    let failed = false
    for (const entry of encoded) {
      socket.send(entry.packet, entry.port, entry.host, (error) => {
        if (failed) return
        if (error) { failed = true; finish(error); return }
        remaining -= 1
        if (remaining === 0) finish()
      })
    }
  })
  return encoded.map(({ host, port, address, packet }) => ({ sent: true as const, host, port, address, bytes: packet.length }))
}

export async function sendOscMessage(input: OscMessageInput): Promise<{ sent: true; host: string; port: number; address: string; bytes: number }> {
  const [result] = await sendOscMessages([input])
  return result
}

const lastFeedbackByOutput = new Map<string, string>()

export function invalidateOscOutputFeedback(): void { lastFeedbackByOutput.clear() }

function outputFeedbackMessages(outId: number, state: Record<string, any>, config: OscFeedbackConfig): OscMessageInput[] {
  const outputPath = `${config.addressPrefix}/output/${outId}`
  const title = String(state.slideTitle || 'Idle').slice(0, 256)
  const mode = state.mode === 'black' || state.mode === 'logo' || state.mode === 'fade-to-black' ? state.mode : 'live'
  const role = String(state.role || 'audience').slice(0, 64)
  const rawCueId = state.cueId ?? state.scene?.cueId
  const numericCueId = rawCueId == null ? 0 : Number(rawCueId)
  const cueId = Number.isSafeInteger(numericCueId) && numericCueId > 0 ? numericCueId : 0
  const messages: OscMessageInput[] = [
    { host: config.host, port: config.port, address: `${outputPath}/title`, valueType: 'string', value: title },
    { host: config.host, port: config.port, address: `${outputPath}/mode`, valueType: 'string', value: mode },
    { host: config.host, port: config.port, address: `${outputPath}/role`, valueType: 'string', value: role },
  ]
  messages.push({ host: config.host, port: config.port, address: `${outputPath}/cue`, valueType: 'integer', value: cueId })
  return messages
}

export function sendOscOutputFeedback(outId: number, state: Record<string, any>): void {
  try {
    const config = readOscInputConfig().feedback
    if (!config.enabled || !Number.isSafeInteger(outId) || outId < 0) return
    const messages = outputFeedbackMessages(outId, state || {}, config)
    const values = messages.map((message) => `${message.address}:${String(message.value)}`).join('|')
    const key = `${config.host}:${config.port}:${config.addressPrefix}:${outId}`
    if (lastFeedbackByOutput.get(key) === values) return
    lastFeedbackByOutput.set(key, values)
    void sendOscMessages(messages).catch(() => { lastFeedbackByOutput.delete(key) })
  } catch {
    // Invalid or unavailable settings should not interrupt live output delivery.
  }
}

export async function sendOscFeedbackTest(): Promise<{ sent: true; host: string; port: number; address: string; bytes: number }> {
  const config = readOscInputConfig().feedback
  if (!config.enabled) throw new Error('Enable and save OSC feedback before sending a test message.')
  return sendOscMessage({ host: config.host, port: config.port, address: `${config.addressPrefix}/test`, valueType: 'string', value: 'WorshipPresenter OSC feedback ready' })
}
