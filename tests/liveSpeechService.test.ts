/** @jest-environment jsdom */
import { LiveSpeechService } from '../src/renderer/app/services/liveSpeech'

const callbacks = () => ({ onState: jest.fn(), onText: jest.fn(), onLevel: jest.fn(), onDevices: jest.fn() })
const stream = () => {
  const track = { stop: jest.fn(), onended: null }
  return { track, value: { getTracks: () => [track], getAudioTracks: () => [track] } }
}

beforeEach(() => {
  ;(window as any).worship = undefined
  ;(window as any).SpeechRecognition = undefined
  ;(window as any).webkitSpeechRecognition = undefined
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
})

test('requests the selected microphone only for local capture and reports a missing desktop bridge', async () => {
  const source = stream()
  const getUserMedia = jest.fn(async (_constraints: unknown) => source.value)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices: jest.fn(async () => []) } })
  const cb = callbacks()
  const service = new LiveSpeechService(cb)
  await service.start({ engine: 'local', deviceId: 'usb-mic', language: 'en-US' })
  expect(getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false, deviceId: { exact: 'usb-mic' } }, video: false })
  expect(cb.onState).toHaveBeenLastCalledWith('error', 'Local Whisper requires the desktop app. Use browser speech or run WorshipPresenter in Electron.')
  expect(source.track.stop).toHaveBeenCalled()
})

test('browser speech uses the default microphone and flushes an interim result when stopped', async () => {
  const source = stream()
  const getUserMedia = jest.fn(async (_constraints: unknown) => source.value)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, enumerateDevices: jest.fn(async () => []) } })
  let recognition: any
  ;(window as any).SpeechRecognition = class {
    onstart?: () => void
    constructor() { recognition = this }
    start() { this.onstart?.() }
    abort() {}
  }
  const cb = callbacks()
  const service = new LiveSpeechService(cb)
  await service.start({ engine: 'browser', deviceId: 'ignored', language: 'en-GB' })
  expect(getUserMedia.mock.calls[0][0]).toEqual({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false }, video: false })
  expect(recognition.lang).toBe('en-GB')
  recognition.onresult({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: 'John three sixteen' } }] })
  expect(cb.onText).toHaveBeenCalledWith({ final: '', interim: 'John three sixteen', confidence: undefined, engine: 'browser' })
  service.stop()
  expect(cb.onText).toHaveBeenCalledWith({ final: 'John three sixteen', interim: '', engine: 'browser' })
  expect(source.track.stop).toHaveBeenCalled()
})
