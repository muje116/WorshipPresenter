/** @jest-environment jsdom */
import { addNetworkSource, getRoutedSource, getSourceSnapshot, registerLiveSource, routeLiveSource, stopLiveSource, subscribeSourceFrames, unregisterLiveSource } from '../src/renderer/app/services/liveSources'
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
