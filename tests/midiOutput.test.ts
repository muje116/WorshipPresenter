/** @jest-environment jsdom */
import { configureMidiOutput, getMidiOutputStatus, requestMidiOutputs, sendMidiOutput } from '../src/renderer/app/services/midiOutput'
import { getMidiInputStatus, requestMidiInputs, startMidiInput, stopMidiInput } from '../src/renderer/app/services/midiInput'

const port = (id: string) => ({ id, name: id, manufacturer: 'Mock', state: 'connected', open: jest.fn().mockResolvedValue(undefined), close: jest.fn().mockResolvedValue(undefined), clear: jest.fn(), send: jest.fn(), onmidimessage: null as any })

test('input and output share MIDI access, reconnect on state changes and send note-off', async () => {
  jest.useFakeTimers()
  const input = port('input'), output = port('output')
  const access = { inputs: new Map([['input', input]]), outputs: new Map([['output', output]]), onstatechange: null as any }
  const request = jest.fn().mockResolvedValue(access)
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: request })
  const action = jest.fn()
  expect(await requestMidiInputs()).toEqual([{ id: 'input', name: 'input', manufacturer: 'Mock' }])
  expect(await requestMidiOutputs()).toEqual([{ id: 'output', name: 'output', manufacturer: 'Mock' }])
  expect(request).toHaveBeenCalledTimes(1)
  await startMidiInput({ enabled: true, deviceId: 'input', deviceName: 'input', mappings: [{ id: 'm1', messageType: 'note', channel: 1, number: 60, action: 'cue.next' }] }, action)
  await configureMidiOutput({ enabled: true, deviceId: 'output', deviceName: 'output', message: { messageType: 'note', channel: 1, number: 60, value: 127 } })
  expect(getMidiOutputStatus().active).toBe(true); expect(getMidiInputStatus().active).toBe(true)
  input.onmidimessage({ data: new Uint8Array([0x90, 60, 127]) }); input.onmidimessage({ data: new Uint8Array([0x80, 60, 0]) }); expect(action).toHaveBeenCalledTimes(1)
  expect(await sendMidiOutput({ messageType: 'note', channel: 1, number: 60, value: 127 })).toEqual({ sent: true, bytes: [0x90, 60, 127] })
  jest.advanceTimersByTime(150); expect(output.send.mock.calls).toEqual([[[0x90, 60, 127]], [[0x80, 60, 0]]])
  input.state = 'disconnected'; output.state = 'disconnected'; access.onstatechange({})
  expect(getMidiOutputStatus()).toMatchObject({ active: false, error: 'The selected MIDI output is disconnected.' }); expect(getMidiInputStatus().active).toBe(false)
  input.state = 'connected'; output.state = 'connected'; access.onstatechange({}); for (let i = 0; i < 8; i++) await Promise.resolve()
  expect(getMidiOutputStatus().active).toBe(true); expect(getMidiInputStatus().active).toBe(true)
  await stopMidiInput(); await configureMidiOutput({ enabled: false, deviceId: 'output', message: { messageType: 'note', channel: 1, number: 60, value: 127 } })
  expect(getMidiOutputStatus().active).toBe(false); expect(output.close).toHaveBeenCalled()
  jest.useRealTimers()
})
