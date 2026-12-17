import { EventEmitter } from 'events'

jest.mock('electron', () => ({ app: {}, dialog: {} }))
jest.mock('../src/main/db', () => ({ db: {} }))
jest.mock('http', () => ({ request: jest.fn() }))
import http from 'http'
import { transcribeSpeech } from '../src/main/liveScripture'

test('a slow local transcription can finish after 15 seconds', async () => {
  jest.useFakeTimers()
  try {
    ;(http.request as jest.Mock).mockImplementation((_url, options, receive) => {
      const request = new EventEmitter() as EventEmitter & { write: jest.Mock; end: jest.Mock; destroy: (error: Error) => void }
      request.write = jest.fn()
      request.destroy = (error) => { request.emit('error', error) }
      request.end = jest.fn(() => {
        setTimeout(() => request.emit('timeout'), options.timeout)
        setTimeout(() => {
          const response = Object.assign(new EventEmitter(), { statusCode: 200 })
          receive(response)
          response.emit('data', Buffer.from('{"text":"John 3:16"}'))
          response.emit('end')
        }, 20000)
      })
      return request
    })
    const result = transcribeSpeech({ audio: new Uint8Array(100) })
    const assertion = expect(result).resolves.toEqual({ text: 'John 3:16' })
    await jest.advanceTimersByTimeAsync(20000)
    await assertion
  } finally { jest.useRealTimers() }
})
