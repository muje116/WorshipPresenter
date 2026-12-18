jest.mock('electron', () => {
  const on = jest.fn()
  const handle = jest.fn()
  return {
    ipcMain: { on, handle },
    app: { getPath: jest.fn(() => 'C:/tmp') },
    dialog: { showOpenDialog: jest.fn(async () => ({ canceled: true, filePaths: [] })) },
    BrowserWindow: function MockWindow() {}
  }
})

jest.mock('../src/main/db', () => ({
  db: { prepare: jest.fn(() => ({ all: jest.fn(() => []), run: jest.fn(() => ({ changes: 0, lastInsertRowid: 1 })) })) }
}))

jest.mock('../src/main/sync', () => ({ broadcastState: jest.fn(), broadcastSourceAudioLevel: jest.fn() }))
jest.mock('../src/main/osisLoader', () => ({
  importOsisBibleFromFile: jest.fn(async () => 1),
  loadOsisTranslations: jest.fn(async () => [])
}))

import { ipcMain } from 'electron'
import { registerOperatorWindow, setupIPC } from '../src/main/ipc'

describe('IPC surface', () => {
  test('registers core handlers and listeners once', () => {
    setupIPC()
    setupIPC()
    expect((ipcMain.handle as jest.Mock).mock.calls.length).toBeGreaterThan(3)
    expect((ipcMain.on as jest.Mock).mock.calls.length).toBeGreaterThan(1)
  })

  test('restricts packaged PDF assets to the operator window', async () => {
    setupIPC()
    const handler = (ipcMain.handle as jest.Mock).mock.calls.find(([name]) => name === 'pdf.asset')?.[1]
    expect(handler).toBeDefined()
    await expect(handler({ sender: { id: 999 } }, { category: 'worker', name: 'pdf.worker.min.mjs' })).rejects.toThrow('operator window')
  })

  test('rejects Bible downloads outside the approved catalog before touching the database', async () => {
    setupIPC()
    const handler = (ipcMain.handle as jest.Mock).mock.calls.find(([name]) => name === 'bibles.downloadFromUrl')?.[1]
    expect(handler).toBeDefined()
    expect(await handler({ sender: { send: jest.fn() } }, { code: 'WEB', name: 'WEB', language: 'en', url: 'https://example.invalid/file.json', format: 'getbible-v2' })).toEqual({ error: 'The Bible download URL or format does not match the approved catalog.' })
    expect(await handler({ sender: { send: jest.fn() } }, { code: '../escape', url: 'https://example.invalid', format: 'thiago' })).toEqual({ error: 'Choose a Bible from the approved download catalog.' })
  })
})

test('standby clears cached native content and broadcasts a clean output state', () => {
  const { broadcastState } = require('../src/main/sync') as typeof import('../src/main/sync')
  setupIPC()
  const setState = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-set-state')?.[1]
  const action = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-action')?.[1]
  expect(setState).toBeDefined(); expect(action).toBeDefined()
  setState({ sender: { id: 101 } }, { outId: 5, state: { role: 'primary', slideTitle: 'Secret', scene: { title: 'Private' }, announcementText: 'Overlay', routedSource: { id: 'camera' } } })
  ;(broadcastState as jest.Mock).mockClear()
  action({ sender: { id: 101 } }, { action: 'STANDBY' })
  expect(broadcastState).toHaveBeenCalledWith({ outId: 5, state: { slideTitle: 'Idle', mode: 'standby', role: 'primary' } })
})

test('global panic overrides are broadcast to remote outputs even without a native window', () => {
  const { broadcastState } = require('../src/main/sync') as typeof import('../src/main/sync')
  setupIPC()
  const setState = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-set-state')?.[1]
  const action = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-action')?.[1]
  const base = { role: 'primary', slideTitle: 'Example', scene: { title: 'Example' } }
  setState({ sender: { id: 101 } }, { outId: 6, state: base })
  ;(broadcastState as jest.Mock).mockClear()
  action({ sender: { id: 101 } }, { action: 'BLACK' })
  expect(broadcastState).toHaveBeenCalledWith({ outId: 6, state: { ...base, mode: 'black' } })
  action({ sender: { id: 101 } }, { action: 'LOGO' })
  expect(broadcastState).toHaveBeenCalledWith({ outId: 6, state: { ...base, mode: 'logo', slideTitle: 'Church Logo' } })
  action({ sender: { id: 101 } }, { action: 'CLEAR' })
  expect(broadcastState).toHaveBeenCalledWith({ outId: 6, state: { ...base, mode: undefined } })
})

test('native reactive amplitude requires an operator, matching reactive route and unlocked output', () => {
  const { broadcastSourceAudioLevel } = require('../src/main/sync') as typeof import('../src/main/sync')
  setupIPC(); const sender = { id: 202 }; registerOperatorWindow({ isDestroyed: () => false, webContents: sender } as any)
  const setState = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-set-state')?.[1]
  const audio = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'sources.audioLevel')?.[1]
  const lock = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-set-locked')?.[1]
  const level = { outputId: 7, sourceId: 'reactive', level: .6, sentAt: 1000 }
  setState({ sender }, { outId: 7, state: { role: 'primary', routedSource: { id: 'reactive', kind: 'generated', generator: { reactive: true } } } })
  ;(broadcastSourceAudioLevel as jest.Mock).mockClear()
  audio({ sender: { id: 999 } }, level); audio({ sender }, { ...level, sourceId: 'wrong' }); expect(broadcastSourceAudioLevel).not.toHaveBeenCalled()
  audio({ sender }, level); expect(broadcastSourceAudioLevel).toHaveBeenCalledWith(level)
  lock({ sender }, { outId: 7, locked: true }); audio({ sender }, { ...level, sentAt: 1200 }); expect(broadcastSourceAudioLevel).toHaveBeenCalledTimes(1)
  lock({ sender }, { outId: 7, locked: false }); registerOperatorWindow(null)
})

test('canvas media bridge reads bounded local media as a same-origin blob payload', async () => {
  const fs = require('fs') as typeof import('fs'), os = require('os') as typeof import('os'), path = require('path') as typeof import('path')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-canvas-')), file = path.join(dir, 'photo #1.png')
  fs.writeFileSync(file, Buffer.from([137,80,78,71,1,2,3]))
  setupIPC(); const handler = (ipcMain.handle as jest.Mock).mock.calls.find(([name]) => name === 'media.readCanvasAsset')?.[1]
  const sender = { id: 204 }; registerOperatorWindow({ isDestroyed: () => false, webContents: sender } as any)
  try { const asset = await handler({ sender }, `file://${encodeURI(file).replace(/#/g, '%23')}`); expect(asset.mime).toBe('image/png'); expect(Buffer.from(asset.data)).toEqual(Buffer.from([137,80,78,71,1,2,3])) } finally { registerOperatorWindow(null); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('canvas media bridge rejects untrusted senders, remote URLs and unsupported files', async () => {
  setupIPC(); const handler = (ipcMain.handle as jest.Mock).mock.calls.find(([name]) => name === 'media.readCanvasAsset')?.[1]
  await expect(handler({ sender: { id: 999 } }, '/tmp/photo.png')).rejects.toThrow('local presentation windows')
  await expect(handler({ sender: { id: 999 }, senderFrame: { url: 'file:///untrusted/renderer/app/print.html' } }, '/tmp/photo.png')).rejects.toThrow('local presentation windows')
  const sender = { id: 203 }; registerOperatorWindow({ isDestroyed: () => false, webContents: sender } as any)
  await expect(handler({ sender }, 'https://example.test/image.png')).rejects.toThrow('local file path')
  await expect(handler({ sender }, '/tmp/private.txt')).rejects.toThrow('image and video')
  registerOperatorWindow(null)
})

test('canvas media bridge handles short reads and rejects a file that shrinks', async () => {
  const fs = require('fs') as typeof import('fs'), os = require('os') as typeof import('os'), path = require('path') as typeof import('path')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-canvas-')), file = path.join(dir, 'short.png')
  fs.writeFileSync(file, Buffer.from([1, 2, 3, 4, 5]))
  setupIPC(); const handler = (ipcMain.handle as jest.Mock).mock.calls.find(([name]) => name === 'media.readCanvasAsset')?.[1]
  const sender = { id: 205 }; registerOperatorWindow({ isDestroyed: () => false, webContents: sender } as any)
  const open = fs.promises.open.bind(fs.promises)
  let truncate = false
  const spy = jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
    const handle = await open(...args), read = handle.read.bind(handle)
    handle.read = (async (buffer: Buffer, offset: number, length: number, position: number) => {
      if (truncate && position === 2) return { bytesRead: 0, buffer }
      return read(buffer, offset, Math.min(length, 2), position)
    }) as typeof handle.read
    return handle
  })
  try {
    const asset = await handler({ sender }, file); expect(Buffer.from(asset.data)).toEqual(Buffer.from([1, 2, 3, 4, 5]))
    truncate = true; await expect(handler({ sender }, file)).rejects.toThrow('changed while being read')
  } finally { spy.mockRestore(); registerOperatorWindow(null); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('native output controls restore minimized windows and exit fullscreen before resizing', () => {
  setupIPC()
  const handler = (ipcMain.on as jest.Mock).mock.calls.find(([name]) => name === 'output-window-control')?.[1]
  const { getOutputWindows } = require('../src/main/windowManager') as typeof import('../src/main/windowManager')
  const target = { isDestroyed: () => false, isMinimized: () => true, restore: jest.fn(), show: jest.fn(), minimize: jest.fn(), isFullScreen: () => true, setFullScreen: jest.fn(), getPosition: () => [25, 50], setBounds: jest.fn() }
  getOutputWindows().set(64, target as any)
  try {
    handler({}, { outId: 64, action: 'show' }); expect(target.restore).toHaveBeenCalled(); expect(target.show).toHaveBeenCalled()
    handler({}, { outId: 64, action: 'minimize' }); expect(target.minimize).toHaveBeenCalled()
    handler({}, { outId: 64, action: 'resize', bounds: { width: 1280, height: 720 } })
    expect(target.setFullScreen).toHaveBeenCalledWith(false)
    expect(target.setBounds).toHaveBeenCalledWith({ x: 25, y: 50, width: 1280, height: 720 })
  } finally { getOutputWindows().delete(64) }
})
