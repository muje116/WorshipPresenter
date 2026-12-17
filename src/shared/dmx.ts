export type DmxConfig = { host: string; port: number; universe: number; startChannel: number; values: number[] }
export const DEFAULT_DMX_CONFIG: DmxConfig = { host: '127.0.0.1', port: 6454, universe: 0, startChannel: 1, values: [255] }

export function normalizeDmxConfig(value: unknown): DmxConfig {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const host = String(source.host || '127.0.0.1').trim()
  const port = Number(source.port ?? 6454), universe = Number(source.universe ?? 0), startChannel = Number(source.startChannel ?? 1)
  if (!host || host.length > 253 || !/^[A-Za-z0-9.-]+$/.test(host)) throw new Error('DMX destination must be a valid host name or IP address.')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('DMX destination port must be between 1 and 65535.')
  if (!Number.isInteger(universe) || universe < 0 || universe > 32767) throw new Error('Art-Net universe must be between 0 and 32767.')
  if (!Number.isInteger(startChannel) || startChannel < 1 || startChannel > 512) throw new Error('DMX start channel must be between 1 and 512.')
  if (!Array.isArray(source.values) || !source.values.length || source.values.length > 512 || source.values.some((item) => !Number.isInteger(Number(item)) || Number(item) < 0 || Number(item) > 255)) throw new Error('DMX values must contain 1–512 integers between 0 and 255.')
  const values = source.values.map(Number)
  if (startChannel - 1 + values.length > 512) throw new Error('DMX values exceed channel 512.')
  return { host, port, universe, startChannel, values }
}

export function artNetPacket(config: DmxConfig, sequence = 0, previous?: Uint8Array): Uint8Array {
  const normalized = normalizeDmxConfig(config)
  const length = Math.max(2, Math.ceil((normalized.startChannel - 1 + normalized.values.length) / 2) * 2)
  const buffer = new Uint8Array(18 + length), view = new DataView(buffer.buffer)
  buffer.set([65, 114, 116, 45, 78, 101, 116, 0]); view.setUint16(8, 0x5000, true); view.setUint16(10, 14, false); buffer[12] = Math.max(0, Math.min(255, sequence)); buffer[13] = 0
  view.setUint16(14, normalized.universe, true); view.setUint16(16, length, false)
  if (previous) buffer.set(previous.subarray(0, Math.min(previous.length, length)), 18)
  normalized.values.forEach((value, index) => { buffer[18 + normalized.startChannel - 1 + index] = value })
  return buffer
}
