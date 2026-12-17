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

jest.mock('../src/main/sync', () => ({ broadcastState: jest.fn() }))
jest.mock('../src/main/osisLoader', () => ({
  importOsisBibleFromFile: jest.fn(async () => 1),
  loadOsisTranslations: jest.fn(async () => [])
}))

import { ipcMain } from 'electron'
import { setupIPC } from '../src/main/ipc'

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
