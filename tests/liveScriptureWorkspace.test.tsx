/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LiveScriptureWorkspace } from '../src/renderer/app/components/LiveScriptureWorkspace'

const mockStart = jest.fn()
const mockStop = jest.fn()
const mockRefresh = jest.fn(async () => [])
let mockSpeechCallbacks: any
jest.mock('../src/renderer/app/services/liveSpeech', () => ({
  browserSpeechAvailable: () => true,
  LiveSpeechService: class { constructor(callbacks: unknown) { mockSpeechCallbacks = callbacks }; start = mockStart; stop = mockStop; refreshDevices = mockRefresh },
}))

const verse = { reference: 'John 3:16', book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world.', kind: 'reference', confidence: 1, matchedWords: 0 }
const setup = () => {
  const match = jest.fn(async () => [verse])
  const save = jest.fn(async (session: unknown) => session)
  const setupSpeech = jest.fn(async () => ({ success: true, message: 'Local Whisper is installed.' }))
  ;(window as any).worship = { bibles: { listTranslations: jest.fn(async () => [{ id: 1, code: 'KJV', name: 'King James Version', verseCount: 31102 }]), matchScripture: match }, speech: { status: jest.fn(async () => ({ available: true, running: true, managed: false })), setup: setupSpeech, notes: { list: jest.fn(async () => []), save } } }
  return { match, save, setupSpeech }
}

beforeEach(() => { localStorage.clear(); jest.clearAllMocks() })

test('analyzes typed text without sending it live and saves notes', async () => {
  const { match, save } = setup()
  const onPresent = jest.fn(() => true)
  render(<LiveScriptureWorkspace projectId={1} onPreview={jest.fn()} onPresent={onPresent} />)
  await screen.findByText('KJV · King James Version')
  const input = screen.getByPlaceholderText('Try: John chapter three verse sixteen')
  fireEvent.change(input, { target: { value: 'John 3:16' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  await waitFor(() => expect(match).toHaveBeenCalledWith('John 3:16', 1))
  await screen.findByRole('button', { name: 'Send live' })
  expect(onPresent).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Send live' }))
  expect(onPresent).toHaveBeenCalledWith(verse, 'KJV')
  await waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 3000 })
  expect(screen.getByText('For God so loved the world.')).toBeTruthy()
})

test('manual approval is available when automatic display is disabled', async () => {
  setup()
  const onPresent = jest.fn(() => true)
  render(<LiveScriptureWorkspace projectId={1} onPreview={jest.fn()} onPresent={onPresent} />)
  await screen.findByText('KJV · King James Version')
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.change(screen.getByPlaceholderText('Try: John chapter three verse sixteen'), { target: { value: 'John 3:16' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  await screen.findByRole('button', { name: 'Send live' })
  expect(onPresent).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Send live' }))
  expect(onPresent).toHaveBeenCalledWith(verse, 'KJV')
})

test('a paused presentation never auto-displays', async () => {
  setup()
  const onPresent = jest.fn(() => true)
  render(<LiveScriptureWorkspace projectId={1} presentationPaused onPreview={jest.fn()} onPresent={onPresent} />)
  await screen.findByText('KJV · King James Version')
  fireEvent.change(screen.getByPlaceholderText('Try: John chapter three verse sixteen'), { target: { value: 'John 3:16' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  await screen.findByRole('button', { name: 'Send live' })
  expect(onPresent).not.toHaveBeenCalled()
  expect(screen.getByText(/Presentation is paused/)).toBeTruthy()
})

test('offers an explicit local engine setup when it is unavailable', async () => {
  const { setupSpeech } = setup()
  ;(window as any).worship.speech.status = jest.fn(async () => ({ available: false, running: false, managed: false, failed: true, message: 'Missing faster-whisper' }))
  render(<LiveScriptureWorkspace projectId={1} onPreview={jest.fn()} onPresent={jest.fn()} />)
  const button = await screen.findByRole('button', { name: 'Install local engine' })
  fireEvent.click(button)
  await waitFor(() => expect(setupSpeech).toHaveBeenCalledTimes(1))
  await screen.findByText('Local Whisper is installed.')
})

test('an identical spoken quote can auto-display after a separated repetition', async () => {
  const { match } = setup()
  const quote = { reference: 'Psalms 23:1', book: 'Psalms', chapter: 23, verse: 1, text: 'The LORD is my shepherd.', kind: 'quote', confidence: 0.9, matchedWords: 2 }
  match.mockResolvedValue([quote] as any)
  let now = Date.now()
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now)
  const onPresent = jest.fn(() => true)
  try {
    render(<LiveScriptureWorkspace projectId={1} onPreview={jest.fn()} onPresent={onPresent} />)
    await screen.findByText('KJV · King James Version')
    await act(async () => { mockSpeechCallbacks.onText({ final: 'The Lord is my shepherd', engine: 'local' }) })
    await waitFor(() => expect(match).toHaveBeenCalledTimes(1))
    expect(onPresent).not.toHaveBeenCalled()
    now += 4000
    await act(async () => { mockSpeechCallbacks.onText({ final: 'The Lord is my shepherd', engine: 'local' }) })
    await waitFor(() => expect(onPresent).toHaveBeenCalledWith(quote, 'KJV'))
  } finally { clock.mockRestore() }
})
