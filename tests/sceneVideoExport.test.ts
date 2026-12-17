/** @jest-environment jsdom */
import { drawSceneVideoFrame, renderSceneVideo, sceneVideoFilename } from '../src/renderer/app/services/sceneVideoExport'

const scene = (): any => ({ version: 1, projectId: 1, title: 'Service', canvas: { width: 1920, height: 1080 }, theme: { bg: '#000000' }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'text', x: 0, y: 0, width: 1920, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1, content: { text: 'Hello <b>world</b>', color: '#ffffff', fontSize: 72 } }] }, { name: 'Hidden', visible: false, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 2, type: 'text', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { text: 'Hidden' } }] }] })
const context = () => ({ clearRect: jest.fn(), fillRect: jest.fn(), save: jest.fn(), restore: jest.fn(), setTransform: jest.fn(), translate: jest.fn(), rotate: jest.fn(), beginPath: jest.fn(), rect: jest.fn(), clip: jest.fn(), measureText: jest.fn((text: string) => ({ width: text.length * 8 })), fillText: jest.fn() })
const originalRecorder = (globalThis as any).MediaRecorder
const originalCapture = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'captureStream')

afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); (globalThis as any).MediaRecorder = originalRecorder; if (originalCapture) Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', originalCapture); else delete (HTMLCanvasElement.prototype as any).captureStream; jest.restoreAllMocks() })

test('renders visible scene text to a canvas and sanitizes export filenames', () => {
  const ctx = context(); drawSceneVideoFrame(ctx as any, scene())
  expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 1920, 1080)
  expect(ctx.fillText).toHaveBeenCalledWith('Hello world', 960, expect.any(Number))
  expect(ctx.fillText).not.toHaveBeenCalledWith('Hidden', expect.anything(), expect.anything())
  expect(sceneVideoFilename('  Sunday: service?. ', 'video/webm')).toBe('Sunday_ service_.webm')
})

test('scene video applies media LUTs and the ordered effect filter to the canvas', () => {
  const ctx = context(); const scratch = { drawImage: jest.fn(), getImageData: jest.fn(() => ({ data: new Uint8ClampedArray([64, 128, 192, 255]) })), putImageData: jest.fn() }
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => scratch as any)
  const asset = new Image(); Object.defineProperties(asset, { naturalWidth: { value: 100 }, naturalHeight: { value: 100 } })
  const input = scene(); input.layers[0].elements = [{ id: 1, type: 'image', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: 'data:image/png;base64,YQ==', lut: { size: 2, data: [1,1,1, 0,1,1, 1,0,1, 0,0,1, 1,1,0, 0,1,0, 1,0,0, 0,0,0], domainMin: [0,0,0], domainMax: [1,1,1] }, effectChain: [{ type: 'grayscale', value: 50 }] } }]
  ;(ctx as any).drawImage = jest.fn()
  drawSceneVideoFrame(ctx as any, input, new Map([['data:image/png;base64,YQ==', asset]]))
  expect(scratch.putImageData).toHaveBeenCalledWith(expect.objectContaining({ data: new Uint8ClampedArray([191,127,63,255]) }), 0, 0)
  expect((ctx as any).filter).toBe('grayscale(50%)'); expect((ctx as any).drawImage).toHaveBeenCalled()
})

test('exports a bounded silent scene video and reports progress', async () => {
  jest.useFakeTimers()
  const ctx = context(); jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx as any)
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { configurable: true, value: jest.fn(() => ({ getTracks: () => [{ stop: jest.fn() }] })) })
  ;(globalThis as any).MediaRecorder = class {
    static isTypeSupported = (type: string) => type.includes('webm')
    state = 'inactive'; mimeType = 'video/webm'; ondataavailable: any; onstop: any; onerror: any
    start() { this.state = 'recording' }
    stop() { this.state = 'inactive'; setTimeout(() => { this.ondataavailable?.({ data: new Blob(['video']) }); this.onstop?.() }, 0) }
  }
  const progress = jest.fn(); const pending = renderSceneVideo(scene(), { durationSeconds: 1, fps: 15, onProgress: progress })
  await Promise.resolve(); await Promise.resolve(); jest.advanceTimersByTime(1000); jest.runOnlyPendingTimers()
  const blob = await pending
  expect(blob.size).toBe(5); expect(progress).toHaveBeenLastCalledWith(100); expect(ctx.fillText).toHaveBeenCalled()
  await expect(renderSceneVideo(scene(), { durationSeconds: 301 })).rejects.toThrow('1 and 300')
})
