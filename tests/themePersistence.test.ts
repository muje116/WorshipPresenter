import fs from 'fs'
import os from 'os'
import path from 'path'

let mockUserData = ''
jest.mock('electron', () => ({
  app: { getPath: () => mockUserData, getAppPath: () => process.cwd() },
  ipcMain: { on: jest.fn(), handle: jest.fn() },
  dialog: { showOpenDialog: jest.fn(), showSaveDialog: jest.fn() },
  BrowserWindow: function MockWindow() {},
}))
jest.mock('../src/main/sync', () => ({ broadcastState: jest.fn() }))

import { ipcMain } from 'electron'
import { db, initDB } from '../src/main/db'
import { setupIPC } from '../src/main/ipc'

beforeAll(async () => { mockUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-themes-')); await initDB(); setupIPC() })
afterAll(() => { if (db?.open) db.close(); fs.rmSync(mockUserData, { recursive: true, force: true }) })

const handler = (name: string) => (ipcMain.handle as jest.Mock).mock.calls.find(([registered]) => registered === name)?.[1]

test('native template settings survive a read and repeated saves update the same row', async () => {
  const create = handler('themes.create'); const getAll = handler('themes.getAll')
  const settings = { bg: '#123456', color: '#abcdef', fontSize: 68, fontFamily: 'Inter', fontWeight: 600, textAlign: 'right', verticalAlign: 'bottom', textBoxWidth: 75, textBoxHeight: 40, textBoxX: 8, textBoxY: 14, opacity: 75, blur: 3, gradient: 'linear-gradient(#000,#fff)', backgroundType: 'video', backgroundImage: '/tmp/video #1.webm' }
  const first = await create({}, { name: 'Audit Theme', bg: settings.bg, textStyle: 'bold', textColor: settings.color, fontSize: settings.fontSize, backgroundImage: settings.backgroundImage, settings })
  const second = await create({}, { name: 'Audit Theme', bg: '#111111', textStyle: 'bold', textColor: '#ffffff', fontSize: 42, settings: { ...settings, fontSize: 42 } })
  expect(second.id).toBe(first.id)
  const rows = (await getAll()).filter((row: any) => row.name === 'Audit Theme')
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ background: '#111111', text_color: '#ffffff', font_size: 42 })
  expect(JSON.parse(rows[0].settings_json)).toMatchObject({ ...settings, name: 'Audit Theme', fontSize: 42 })
  const legacy = (await getAll()).find((row: any) => row.name === 'Default')
  expect(legacy).toMatchObject({ settings_json: '{}' })
  await expect(create({}, { name: ' ', bg: '#000000', textStyle: 'bold' })).rejects.toThrow('Enter a template name')
  await expect(create({}, { name: 'Too large', bg: '#000000', textStyle: 'bold', settings: { data: 'x'.repeat(200_001) } })).rejects.toThrow('200 KB')
})
