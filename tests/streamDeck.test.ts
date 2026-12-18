import fs from 'fs'
import path from 'path'
const { ACTION, settings, sendControl } = require('../integrations/streamdeck/control')

test('Stream Deck action grammar and authenticated request are bounded', async () => {
  expect(ACTION.test('cue.next')).toBe(true); expect(ACTION.test('macro.run:42')).toBe(true)
  expect(ACTION.test('output.destroy')).toBe(false); expect(ACTION.test('macro.run:abc')).toBe(false)
  expect(() => settings({ host: 'https://example.com', token: 'token' })).toThrow('host')
  expect(() => settings({ host: '127.0.0.1', port: 1, token: 'token' })).toThrow('Port')
  const callbacks: Record<string, (value?: any) => void> = {}; const request = { on: (event: string, callback: (value?: any) => void) => { callbacks[event] = callback }, end: jest.fn() }
  let options: any
  const transport = { request: (value: any, callback: (response: any) => void) => { options = value; const response = { statusCode: 202, setEncoding: jest.fn(), on: (event: string, handler: (value?: any) => void) => { if (event === 'end') Promise.resolve().then(() => handler()) } }; callback(response); return request } }
  await expect(sendControl({ host: '127.0.0.1', port: 9090, token: 'secret' }, 'cue.next', transport)).resolves.toEqual({ accepted: true })
  expect(options).toMatchObject({ hostname: '127.0.0.1', port: 9090, method: 'POST', path: '/api/v1/control', headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' } })
  expect(request.end).toHaveBeenCalledWith(JSON.stringify({ action: 'cue.next' }))
  await expect(sendControl({ host: '127.0.0.1', port: 9090, token: 'secret' }, 'output.destroy', transport)).rejects.toThrow('supported')
})

test('Stream Deck manifest references shipped assets and a key action', () => {
  const base = path.join(__dirname, '../integrations/streamdeck')
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8'))
  expect(manifest.Actions[0].UUID).toBe('com.worshippresenter.control.action')
  expect(fs.existsSync(path.join(base, manifest.CodePath))).toBe(true)
  expect(fs.existsSync(path.join(base, manifest.PropertyInspectorPath))).toBe(true)
  expect(fs.existsSync(path.join(base, `${manifest.Icon}.png`))).toBe(true)
})

test('Stream Deck inspector separates registration, plugin and action contexts for serialized action info', () => {
  const vm = require('node:vm')
  const html = fs.readFileSync(path.join(__dirname, '../integrations/streamdeck/property-inspector.html'), 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
  const elements: Record<string, any> = {}
  for (const id of ['host', 'port', 'token', 'action', 'customRow', 'custom', 'save', 'status']) elements[id] = { value: '', options: [{ value: 'cue.next' }, { value: 'custom' }] }
  const sent: any[] = []
  class Socket { readyState = 1; onopen?: () => void; onmessage?: (event: any) => void; send(value: string) { sent.push(JSON.parse(value)) } }
  let socket: Socket
  const window: any = {}
  vm.runInNewContext(script, { window, document: { getElementById: (id: string) => elements[id] }, WebSocket: class extends Socket { constructor(_url: string) { super(); socket = this } } })
  window.connectElgatoStreamDeckSocket(1234, 'inspector', 'registerPropertyInspector', JSON.stringify({ plugin: { uuid: 'plugin' } }), JSON.stringify({ context: 'key', payload: { settings: { action: 'cue.next' } } }))
  socket!.onopen?.()
  expect(sent).toEqual([{ event: 'registerPropertyInspector', uuid: 'inspector' }, { event: 'getGlobalSettings', context: 'plugin', payload: undefined }, { event: 'getSettings', context: 'key', payload: undefined }])
  elements.action.value = 'cue.next'; elements.save.onclick()
  expect(sent).toContainEqual({ event: 'setSettings', context: 'key', payload: { action: 'cue.next' } })
})

test('Stream Deck icon sizes include category, action, key and high-density assets', () => {
  const base = path.join(__dirname, '../integrations/streamdeck')
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8'))
  const dimensions = (file: string) => { const data = fs.readFileSync(path.join(base, `${file}.png`)); return [data.readUInt32BE(16), data.readUInt32BE(20)] }
  expect(dimensions(manifest.Icon)).toEqual([256, 256]); expect(dimensions(manifest.CategoryIcon)).toEqual([28, 28]); expect(dimensions(manifest.Actions[0].Icon)).toEqual([20, 20]); expect(dimensions(manifest.Actions[0].States[0].Image)).toEqual([72, 72])
  for (const [asset, size] of [[manifest.Icon, 512], [manifest.CategoryIcon, 56], [manifest.Actions[0].Icon, 40], [manifest.Actions[0].States[0].Image, 144]] as const) expect(dimensions(`${asset}@2x`)).toEqual([size, size])
})
