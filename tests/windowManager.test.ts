let mockDisplays: any[] = []
const mockWindows: any[] = []
jest.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  screen: { getAllDisplays: () => mockDisplays, getPrimaryDisplay: () => mockDisplays[0], getDisplayNearestPoint: ({ x, y }: { x: number; y: number }) => mockDisplays.find((display) => x >= display.bounds.x && y >= display.bounds.y && x < display.bounds.x + display.bounds.width && y < display.bounds.y + display.bounds.height) || mockDisplays[0] },
  BrowserWindow: jest.fn().mockImplementation(() => {
    const instance: any = { webContents: { once: jest.fn(), on: jest.fn(), send: jest.fn(), isLoading: jest.fn(() => false) }, callbacks: {}, full: false, destroyed: false, bounds: { x: 0, y: 0, width: 800, height: 600 } }
    instance.once = jest.fn((name, fn) => { instance.callbacks[name] = fn }); instance.on = jest.fn((name, fn) => { instance.callbacks[name] = fn }); instance.loadFile = jest.fn(async () => {}); instance.setBounds = jest.fn((bounds) => { instance.bounds = bounds }); instance.getBounds = jest.fn(() => instance.bounds); instance.setFullScreen = jest.fn((value) => { instance.full = value }); instance.isFullScreen = jest.fn(() => instance.full); instance.show = jest.fn(); instance.isMinimized = jest.fn(() => false); instance.restore = jest.fn(); instance.close = jest.fn(() => { instance.destroyed = true; instance.callbacks.closed?.() }); instance.isDestroyed = jest.fn(() => instance.destroyed)
    mockWindows.push(instance); return instance
  }),
}))
import { assignOutputToDisplay, createOutputWindow, destroyOutputWindow, getOutputWindowList, recoverDisconnectedOutputs } from '../src/main/windowManager'

beforeEach(() => { mockDisplays = [{ id: 1, label: 'Primary', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, label: 'Projector', bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 0, width: 1920, height: 1080 } }] })
afterEach(() => { for (const output of getOutputWindowList()) destroyOutputWindow(output.id); mockWindows.length = 0 })

test('assigns and reports the selected physical display and preserves fullscreen', () => {
  const id = createOutputWindow(1, { outId: 7 }); const output = mockWindows[0]
  output.full = true
  expect(assignOutputToDisplay(id, 2)).toBe(true)
  expect(output.setBounds).toHaveBeenCalledWith(mockDisplays[1].bounds)
  expect(output.setFullScreen.mock.calls).toEqual([[false], [true]])
  expect(getOutputWindowList()[0]).toMatchObject({ id: 7, displayId: 2, isFullScreen: true })
  expect(assignOutputToDisplay(id, 99)).toBe(false)
})

test('opening the same configured output reuses its window instead of allocating another', () => {
  expect(createOutputWindow(1, { outId: 8 })).toBe(8)
  expect(createOutputWindow(2, { outId: 8, fullScreen: true })).toBe(8)
  expect(mockWindows).toHaveLength(1)
  expect(getOutputWindowList()).toHaveLength(1)
  expect(mockWindows[0].full).toBe(true)
})

test('reports native secondary resolution and uses full secondary bounds for fullscreen', () => {
  mockDisplays[1] = { ...mockDisplays[1], size: { width: 1920, height: 1080 }, scaleFactor: 1.5, workArea: { x: 1920, y: 30, width: 1920, height: 1050 } }
  const { getDisplayInfo } = require('../src/main/windowManager') as typeof import('../src/main/windowManager')
  expect(getDisplayInfo()[1]).toMatchObject({ id: 2, isPrimary: false, nativeSize: { width: 2880, height: 1620 } })
  const { BrowserWindow } = require('electron') as typeof import('electron')
  createOutputWindow(2, { fullScreen: true, outId: 9 })
  expect(BrowserWindow).toHaveBeenLastCalledWith(expect.objectContaining({ x: 1920, y: 0, width: 1920, height: 1080 }))
  mockWindows[0].callbacks['ready-to-show']?.()
  expect(mockWindows[0].setBounds).toHaveBeenCalledWith(mockDisplays[1].bounds)
})


test('missing saved display opens a controllable window on the actual primary work area', () => {
  mockDisplays = [{ id: 1, label: 'Primary', bounds: { x: -1600, y: 50, width: 1600, height: 900 }, workArea: { x: -1600, y: 80, width: 1600, height: 870 } }]
  const { BrowserWindow } = require('electron') as typeof import('electron')
  createOutputWindow(99, { fullScreen: true, outId: 1 })
  expect(BrowserWindow).toHaveBeenLastCalledWith(expect.objectContaining({ x: -1440, y: 167, width: 1280, height: 696, frame: true, resizable: true, minimizable: true, closable: true, webPreferences: expect.objectContaining({ autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false }) }))
  expect(mockWindows[0].callbacks['ready-to-show']).toBeUndefined()
})

test('disconnecting a fullscreen projector recovers to a windowed primary display even if the OS already moved it', () => {
  createOutputWindow(2, { fullScreen: true, outId: 1 })
  const win = mockWindows[0]
  win.full = true
  mockDisplays = [mockDisplays[0]]
  win.bounds = { x: 0, y: 0, width: 1920, height: 1080 }
  win.callbacks.moved?.()
  expect(recoverDisconnectedOutputs(2)).toEqual([1])
  expect(win.full).toBe(false)
  expect(win.setBounds).toHaveBeenLastCalledWith({ x: 192, y: 108, width: 1536, height: 864 })
  expect(win.show).toHaveBeenCalled()
})

test('reopening a minimized configured output restores it', () => {
  createOutputWindow(1, { outId: 1 })
  mockWindows[0].isMinimized.mockReturnValue(true)
  createOutputWindow(1, { outId: 1 })
  expect(mockWindows[0].restore).toHaveBeenCalled()
})
