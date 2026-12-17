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
