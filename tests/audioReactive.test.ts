/** @jest-environment jsdom */
import { audioReactiveStatus, audioRms, listAudioInputs, startAudioReactive, stopAudioReactive, subscribeAudioReactive } from '../src/renderer/app/services/audioReactive'
import { audioReactiveLevel, normalizeGeneratedSource, validSourceAudioLevel } from '../src/shared/liveSources'

const originalAudio = (globalThis as any).AudioContext
const originalMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
const makeAudio = () => {
  const stop = jest.fn(); let ended = () => {}
  const track = { stop, getSettings: () => ({ deviceId: 'mic-1' }), addEventListener: (_name: string, callback: () => void) => { ended = callback } }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  const getUserMedia = jest.fn().mockResolvedValue(stream)
  const enumerateDevices = jest.fn().mockResolvedValue([{ kind: 'audioinput', deviceId: 'mic-1', label: 'Microphone' }, { kind: 'videoinput', deviceId: 'camera' }])
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices } })
  const close = jest.fn().mockResolvedValue(undefined)
  ;(globalThis as any).AudioContext = class { state = 'running'; close = close; createAnalyser = () => ({ fftSize: 512, getFloatTimeDomainData: (data: Float32Array) => data.fill(.125) }); createMediaStreamSource = () => ({ connect: jest.fn() }) }
  return { stop, ended: () => ended(), getUserMedia, close }
}

afterEach(() => { stopAudioReactive(); jest.clearAllTimers(); jest.useRealTimers(); if (originalAudio) (globalThis as any).AudioContext = originalAudio; else delete (globalThis as any).AudioContext; if (originalMedia) Object.defineProperty(navigator, 'mediaDevices', originalMedia); else delete (navigator as any).mediaDevices })

test('normalizes reactive generator options and validates lightweight amplitude messages', () => {
  expect(normalizeGeneratedSource({ preset: 'grid', color: '#ffffff', secondaryColor: '#000000', reactive: true, sensitivity: 9, smoothing: -1 })).toEqual({ preset: 'grid', color: '#ffffff', secondaryColor: '#000000', reactive: true, sensitivity: 4, smoothing: 0 })
  expect(validSourceAudioLevel({ outputId: 1, sourceId: 'generated', level: .5, sentAt: 10 })).toBe(true)
  expect(validSourceAudioLevel({ outputId: 1, sourceId: 'generated', level: 2, sentAt: 10 })).toBe(false)
  expect(audioReactiveLevel(.5, .2, 2, .5)).toBe(.6)
  expect(audioRms(new Float32Array([.125, -.125]))).toBe(.5)
  expect(audioRms(new Uint8Array([160, 96]), true)).toBe(1)
})

test('requests audio only explicitly, reports RMS, stops tracks and handles disconnects', async () => {
  jest.useFakeTimers(); const fake = makeAudio(); const listener = jest.fn(); const unsubscribe = subscribeAudioReactive(listener)
  expect(audioReactiveStatus().active).toBe(false); expect(fake.getUserMedia).not.toHaveBeenCalled()
  expect(await listAudioInputs()).toEqual([{ id: 'mic-1', label: 'Microphone' }])
  await startAudioReactive('mic-1'); expect(fake.getUserMedia).toHaveBeenCalledWith({ video: false, audio: { deviceId: { exact: 'mic-1' }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
  expect(audioReactiveStatus()).toMatchObject({ active: true, deviceId: 'mic-1' })
  jest.advanceTimersByTime(100); expect(audioReactiveStatus().level).toBe(.5); expect(listener).toHaveBeenCalledWith(expect.objectContaining({ active: true, level: .5 }))
  fake.ended(); expect(audioReactiveStatus()).toMatchObject({ active: false, level: 0, error: 'The audio input disconnected.' }); expect(fake.stop).toHaveBeenCalledTimes(1); expect(fake.close).toHaveBeenCalledTimes(1)
  unsubscribe()
})

test('permission failures are actionable and do not leave an active input', async () => {
  const fake = makeAudio(); fake.getUserMedia.mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
  await expect(startAudioReactive()).rejects.toThrow('permission was denied')
  expect(audioReactiveStatus()).toMatchObject({ active: false, level: 0, error: expect.stringContaining('privacy settings') })
})
