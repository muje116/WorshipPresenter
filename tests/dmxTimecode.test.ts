import dgram from 'dgram'
import { artNetPacket, normalizeDmxConfig } from '../src/shared/dmx'
import { MidiTimecodeDecoder, formatTimecode, parseTimecode, timecodeMilliseconds } from '../src/shared/timecode'
import { sendDmx } from '../src/main/dmx'

test('Art-Net packet includes padded start channel and preserves existing universe values', () => {
  const config = normalizeDmxConfig({ host: '127.0.0.1', port: 6454, universe: 7, startChannel: 3, values: [255, 128] })
  const previous = new Uint8Array(512); previous[0] = 42
  const packet = artNetPacket(config, 2, previous)
  expect(Buffer.from(packet.subarray(0, 8)).toString()).toBe('Art-Net\0')
  expect(Buffer.from(packet).readUInt16LE(8)).toBe(0x5000)
  expect(Buffer.from(packet).readUInt16LE(14)).toBe(7)
  expect(Buffer.from(packet).readUInt16BE(16)).toBe(4)
  expect(Array.from(packet.slice(18))).toEqual([42, 0, 255, 128])
  expect(() => normalizeDmxConfig({ startChannel: 512, values: [1, 2] })).toThrow('512')
})

test('native Art-Net sender emits a UDP packet to an explicit receiver', async () => {
  const receiver = dgram.createSocket('udp4')
  await new Promise<void>((resolve) => receiver.bind(0, '127.0.0.1', resolve))
  const port = (receiver.address() as { port: number }).port
  const received = new Promise<Buffer>((resolve) => receiver.once('message', resolve))
  await expect(sendDmx({ host: '127.0.0.1', port, universe: 1, startChannel: 2, values: [127] })).resolves.toMatchObject({ sent: true, port, universe: 1 })
  const packet = await received
  expect(packet[19]).toBe(127); expect(packet.readUInt16LE(14)).toBe(1)
  receiver.close()
})

test('MIDI quarter-frame timecode decodes all pieces and rejects invalid frames', () => {
  const decoder = new MidiTimecodeDecoder()
  const pieces = [0, 0x10, 0x25, 0x30, 0x42, 0x50, 0x61, 0x76]
  pieces.forEach((piece, index) => { const frame = decoder.decode([0xf1, piece]); if (index < 7) expect(frame).toBeNull(); else expect(frame).toEqual({ hours: 1, minutes: 2, seconds: 5, frames: 0, rate: 30 }) })
  expect(formatTimecode({ hours: 1, minutes: 2, seconds: 5, frames: 0, rate: 30 })).toBe('01:02:05:00')
  expect(parseTimecode('00:01:00;00', 29.97)).toBeNull(); expect(parseTimecode('00:01:00;02', 29.97)).not.toBeNull()
  expect(timecodeMilliseconds({ hours: 0, minutes: 1, seconds: 0, frames: 2, rate: 29.97 })).toBeCloseTo(60060, 0)
  expect(decoder.decode([0xf0, 0x7f, 0x7f, 0x01, 0x01, 0x21, 2, 3, 4, 0xf7])).toEqual({ hours: 1, minutes: 2, seconds: 3, frames: 4, rate: 25 })
})
