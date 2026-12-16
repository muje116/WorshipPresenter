let mockDisplays: any[] = []
const mockWindows: any[] = []
jest.mock('electron', () => ({
  app: { getPath: () => '/tmp' },
  screen: { getAllDisplays: () => mockDisplays, getPrimaryDisplay: () => mockDisplays[0], getDisplayNearestPoint: ({ x, y }: { x: number; y: number }) => mockDisplays.find((display) => x >= display.bounds.x && y >= display.bounds.y && x < display.bounds.x + display.bounds.width && y < display.bounds.y + display.bounds.height) || mockDisplays[0] },
  BrowserWindow: jest.fn().mockImplementation(() => {
    const instance: any = { webContents: { once: jest.fn(), on: jest.fn(), send: jest.fn(), isLoading: jest.fn(() => false) }, callbacks: {}, full: false, destroyed: false, bounds: { x: 0, y: 0, width: 800, height: 600 } }
    instance.once = jest.fn((name, fn) => { instance.callbacks[name] = fn }); instance.on = jest.fn((name, fn) => { instance.callbacks[name] = fn }); instance.loadFile = jest.fn(async () => {}); instance.setBounds = jest.fn((bounds) => { instance.bounds = bounds }); instance.getBounds = jest.fn(() => instance.bounds); instance.setFullScreen = jest.fn((value) => { instance.full = value }); instance.isFullScreen = jest.fn(() => instance.full); instance.show = jest.fn(); instance.close = jest.fn(() => { instance.destroyed = true; instance.callbacks.closed?.() }); instance.isDestroyed = jest.fn(() => instance.destroyed)
    mockWindows.push(instance); return instance
  }),
}))
import { assignOutputToDisplay, createOutputWindow, destroyOutputWindow, getOutputWindowList } from '../src/main/windowManager'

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
