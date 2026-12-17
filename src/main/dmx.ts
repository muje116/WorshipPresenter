import dgram from 'dgram'
import { artNetPacket, DmxConfig, normalizeDmxConfig } from '../shared/dmx'

const universes = new Map<string, Uint8Array>()
let sequence = 0

export async function sendDmx(value: unknown): Promise<{ sent: true; host: string; port: number; universe: number; channels: number }> {
  const config: DmxConfig = normalizeDmxConfig(value)
  const key = `${config.host}:${config.port}:${config.universe}`
  const previous = universes.get(key) || new Uint8Array(512)
  const packet = artNetPacket(config, sequence = sequence % 255 + 1, previous)
  const socket = dgram.createSocket('udp4')
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject)
      if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.255$/.test(config.host)) socket.setBroadcast(true)
      socket.send(packet, config.port, config.host, (error) => error ? reject(error) : resolve())
    })
    config.values.forEach((value, index) => { previous[config.startChannel - 1 + index] = value })
    universes.set(key, previous)
    return { sent: true, host: config.host, port: config.port, universe: config.universe, channels: config.values.length }
  } finally { try { socket.close() } catch { /* socket was not started */ } }
}
