/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { BrowserRecordingPanel } from '../src/renderer/app/components/ConsoleWorkspace'
import { BROWSER_RECORDING_MAX_BYTES, BROWSER_RECORDING_MAX_MS, browserRecordingSupported, downloadBrowserRecording, startBrowserRecording } from '../src/renderer/app/services/browserRecording'

const originalRecorder = (globalThis as any).MediaRecorder
const originalDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
let recorder: any
let tracks: Array<{ stop: jest.Mock; addEventListener: jest.Mock }>
let stream: any

beforeEach(() => {
  jest.useFakeTimers()
  tracks = [{ stop: jest.fn(), addEventListener: jest.fn() }]
  stream = { getVideoTracks: () => tracks, getTracks: () => tracks }
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia: jest.fn().mockResolvedValue(stream) } })
  ;(globalThis as any).MediaRecorder = class {
    static isTypeSupported = (type: string) => type.includes('webm')
    state = 'inactive'; mimeType = 'video/webm'; ondataavailable: any; onstop: any; onerror: any
    constructor() { recorder = this }
    start() { this.state = 'recording' }
    stop() { this.state = 'inactive'; setTimeout(() => this.onstop?.(), 0) }
  }
})
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); (globalThis as any).MediaRecorder = originalRecorder; if (originalDevices) Object.defineProperty(navigator, 'mediaDevices', originalDevices); else delete (navigator as any).mediaDevices })

test('records only a chosen output, handles sharing end and recovers partial data on failure', async () => {
  expect(browserRecordingSupported()).toBe(true)
  const session = await startBrowserRecording(2)
  expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({ video: { displaySurface: 'browser', preferCurrentTab: true }, audio: false })
  expect(session.outputId).toBe(2); expect(recorder.state).toBe('recording')
  const ended = jest.fn(); session.onEnded(ended)
  recorder.ondataavailable({ data: new Blob(['partial']) })
  const handler = tracks[0].addEventListener.mock.calls.find(([name]) => name === 'ended')?.[1]
  handler(); jest.runOnlyPendingTimers(); const blob = await session.stop()
  expect(blob.size).toBe(7); expect(ended).toHaveBeenCalledWith(blob, 'sharing ended'); expect(tracks[0].stop).toHaveBeenCalled()
})

test('caps recording at 60 minutes and 500 MB and rejects invalid output IDs', async () => {
  expect(BROWSER_RECORDING_MAX_MS).toBe(3600000); expect(BROWSER_RECORDING_MAX_BYTES).toBe(500 * 1024 * 1024)
  await expect(startBrowserRecording(65)).rejects.toThrow('between 1 and 64')
  const session = await startBrowserRecording(1); const ended = jest.fn(); session.onEnded(ended)
  recorder.ondataavailable({ data: { size: BROWSER_RECORDING_MAX_BYTES } })
  jest.runOnlyPendingTimers(); await session.stop(); expect(ended.mock.calls[0][1]).toBe('size limit')
})

test('recording panel exposes output selection and a stop/download workflow', async () => {
  const create = jest.fn(() => 'blob:test'), revoke = jest.fn(); URL.createObjectURL = create; URL.revokeObjectURL = revoke
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  render(<BrowserRecordingPanel outputIds={[1, 2]} />)
  fireEvent.change(screen.getByRole('combobox', { name: 'Output to record' }), { target: { value: '2' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record output' })); await Promise.resolve() })
  expect(screen.getByText(/Recording output 2/)).toBeTruthy()
  recorder.ondataavailable({ data: new Blob(['recording']) })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop & download' })); jest.runOnlyPendingTimers(); await Promise.resolve() })
  expect(click).toHaveBeenCalled(); expect(create).toHaveBeenCalled(); expect(screen.getByText(/Recording saved/)).toBeTruthy()
  expect(() => downloadBrowserRecording(new Blob(), 1)).toThrow('No recording data')
  click.mockRestore()
})
