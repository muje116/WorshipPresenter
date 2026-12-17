/** @jest-environment jsdom */
import { addGeneratedSource, addNetworkSource, getRoutedSource, getSourceSnapshot, publishSourceAudioLevel, registerLiveSource, routeLiveSource, stopLiveSource, subscribeSourceAudioLevels, subscribeSourceFrames, unregisterLiveSource } from '../src/renderer/app/services/liveSources'
import { browserOutputs } from '../src/renderer/app/services/browserOutput'

beforeEach(() => { jest.useFakeTimers(); localStorage.clear(); delete (window as any).worship })
afterEach(() => { for (const source of getSourceSnapshot().sources) unregisterLiveSource(source.id); jest.clearAllTimers(); jest.useRealTimers() })

test('network sources route independently, preserve state, and clear when unregistered', () => {
  browserOutputs.setState(1, { slideTitle: 'Audience', role: 'primary' })
  const source = addNetworkSource(' Network ', 'https://example.com/live.mp4')
  routeLiveSource(1, source.id, 'pip'); routeLiveSource(2, source.id)
  expect(getRoutedSource(1)).toMatchObject({ id: source.id, kind: 'network', label: 'Network', layout: 'pip' })
  expect(getRoutedSource(2)?.layout).toBe('full')
  expect(browserOutputs.getState(1)?.state).toMatchObject({ slideTitle: 'Audience', routedSource: { id: source.id } })
  unregisterLiveSource(source.id)
  expect(getRoutedSource(1)).toBeNull(); expect(browserOutputs.getState(1)?.state.routedSource).toBeNull()
  expect(getSourceSnapshot().routes).toEqual({})
})

test('native routes and captured JPEG frames go only to the selected output', () => {
  const route = jest.fn(), publishFrame = jest.fn(); (window as any).worship = { sources: { route, publishFrame } }
  const realCreate = document.createElement.bind(document)
  const video = { muted: false, playsInline: false, srcObject: null, videoWidth: 1920, videoHeight: 1080, readyState: 2, play: jest.fn().mockResolvedValue(undefined), pause: jest.fn() } as unknown as HTMLVideoElement
  const context = { drawImage: jest.fn() }
  const canvas = { width: 0, height: 0, getContext: jest.fn(() => context), toDataURL: jest.fn(() => 'data:image/jpeg;base64,YQ==') }
  const spy = jest.spyOn(document, 'createElement').mockImplementation(((tag: string) => tag === 'video' ? video : tag === 'canvas' ? canvas : realCreate(tag)) as any)
  const track = { stop: jest.fn() }; const stream = { getTracks: () => [track] } as unknown as MediaStream
  registerLiveSource({ id: 'camera-test', kind: 'camera', label: 'Camera', deviceId: '1' }, stream)
  routeLiveSource(4, 'camera-test', 'pip')
  expect(route).toHaveBeenCalledWith(4, { id: 'camera-test', kind: 'camera', label: 'Camera', layout: 'pip' })
  const listener = jest.fn(); const unsubscribe = subscribeSourceFrames(4, listener)
  jest.advanceTimersByTime(100)
  expect(context.drawImage).toHaveBeenCalledWith(video, 0, 0, 960, 540)
  expect(publishFrame).toHaveBeenCalledWith(expect.objectContaining({ outputId: 4, sourceId: 'camera-test', data: 'data:image/jpeg;base64,YQ==' }))
  expect(listener).toHaveBeenCalledTimes(1)
  stopLiveSource('camera-test'); expect(track.stop).toHaveBeenCalled(); expect(route).toHaveBeenLastCalledWith(4, null)
  unsubscribe(); spy.mockRestore()
})

test('routed composition clamps geometry and preserves opacity, fit and stacking per output', () => {
  const source = addNetworkSource('Network', 'https://example.com/live.mp4')
  routeLiveSource(1, source.id, 'pip', { x: 99, y: -5, width: 40, height: 25, opacity: 75, fit: 'cover', z: 'behind' })
  expect(getRoutedSource(1)?.composition).toEqual({ x: 60, y: 0, width: 40, height: 25, opacity: 75, fit: 'cover', z: 'behind' })
  routeLiveSource(2, source.id, 'full')
  expect(getRoutedSource(2)?.composition).toBeUndefined()
  const { routedSourceStyle } = require('../src/shared/liveSources') as typeof import('../src/shared/liveSources')
  expect(routedSourceStyle(getRoutedSource(1)!)).toEqual({ left: '60%', top: '0%', width: '40%', height: '25%', opacity: .75, zIndex: 1 })
  expect(routedSourceStyle(getRoutedSource(2)!)).toEqual({ left: '0%', top: '0%', width: '100%', height: '100%', opacity: 1, zIndex: 4 })
})

test('generated sources normalize presets, colors and speed and route without a camera or network', () => {
  const { addGeneratedSource } = require('../src/renderer/app/services/liveSources') as typeof import('../src/renderer/app/services/liveSources')
  const { normalizeGeneratedSource } = require('../src/shared/liveSources') as typeof import('../src/shared/liveSources')
  expect(normalizeGeneratedSource({ preset: 'invalid' })).toBeUndefined()
  expect(normalizeGeneratedSource({ preset: 'gradient', color: 'red', secondaryColor: '#ffffff', animate: true, speed: 100 })).toEqual({ preset: 'gradient', color: '#214f9a', secondaryColor: '#ffffff', animate: true, speed: 60 })
  const source = addGeneratedSource('bars')
  routeLiveSource(2, source.id, 'pip')
  expect(getRoutedSource(2)).toMatchObject({ kind: 'generated', generator: { preset: 'bars', animate: false } })
  expect(browserOutputs.getState(2)?.state.routedSource.generator.preset).toBe('bars')
})

test('reactive generated sources publish amplitude only to routed outputs and replay to subscribers', () => {
  const publishAudioLevel = jest.fn(); (window as any).worship = { sources: { route: jest.fn(), publishAudioLevel } }
  const source = addGeneratedSource('gradient', '#214f9a', '#8b5cf6', false, 8, { reactive: true, sensitivity: 2, smoothing: 0.5 })
  routeLiveSource(2, source.id)
  expect(getRoutedSource(2)?.generator).toMatchObject({ reactive: true, sensitivity: 2, smoothing: 0.5 })
  const listener = jest.fn(), other = jest.fn(); const unsubscribe = subscribeSourceAudioLevels(2, listener), unsubscribeOther = subscribeSourceAudioLevels(3, other)
  publishSourceAudioLevel({ outputId: 2, sourceId: source.id, level: .75, sentAt: 100 })
  expect(publishAudioLevel).toHaveBeenCalledWith({ outputId: 2, sourceId: source.id, level: .75, sentAt: 100 })
  expect(listener).toHaveBeenCalledWith(expect.objectContaining({ level: .75 })); expect(other).not.toHaveBeenCalled()
  const replay = jest.fn(); const unsubscribeReplay = subscribeSourceAudioLevels(2, replay); expect(replay).toHaveBeenCalledWith(expect.objectContaining({ level: .75 }))
  unsubscribe(); unsubscribeOther(); unsubscribeReplay()
})
