import { buildAutomaticNotes, formatElapsed, LiveNotesSession, LocalTranscriptAssembler, overlapLength, serializeNotes } from '../src/shared/liveScripture'
import { downsample, encodeWav } from '../src/renderer/app/services/liveSpeech'

const session: LiveNotesSession = {
  id: 'session-1', projectId: 1, title: 'Sunday service', startedAt: 1000,
  transcript: [{ id: 't1', text: 'Today we remember that faith and hope matter to our church.', at: 61000, source: 'local' }],
  matches: [{ id: 'm1', reference: 'John 3:16', book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world.', kind: 'reference', confidence: 1, matchedWords: 0, translation: 'KJV', at: 31000, displayed: true }], notes: 'Follow up with the prayer team.',
}

describe('live transcript assembly', () => {
  test('merges overlapping local windows without duplicating committed words', () => {
    const assembler = new LocalTranscriptAssembler()
    expect(assembler.push('For God so loved the world')).toEqual({ final: '', interim: 'For God so loved the world' })
    expect(assembler.push('the world that he gave')).toEqual({ final: 'For God so loved', interim: 'the world that he gave' })
    expect(assembler.flush()).toBe('the world that he gave')
    expect(assembler.flush()).toBe('')
  })

  test('commits disjoint windows and ignores repeated identical windows', () => {
    const assembler = new LocalTranscriptAssembler()
    assembler.push('Jesus wept')
    expect(assembler.push('Jesus wept')).toEqual({ final: '', interim: 'Jesus wept' })
    expect(assembler.push('The Lord is my shepherd')).toEqual({ final: 'Jesus wept', interim: 'The Lord is my shepherd' })
    expect(overlapLength('The Lord is my shepherd', 'my shepherd I shall not want')).toBe(2)
  })
})

describe('notes and audio', () => {
  test('generates extractive notes, timestamps, and export formats', () => {
    expect(formatElapsed(61000)).toBe('1:01')
    const notes = buildAutomaticNotes(session)
    expect(notes.some((note) => note.includes('John 3:16'))).toBe(true)
    expect(notes.some((note) => note.includes('faith and hope'))).toBe(true)
    const markdown = serializeNotes(session, 'md')
    expect(markdown).toContain('## Automatic notes')
    expect(markdown).toContain('Follow up with the prayer team.')
    expect(markdown).toContain('[1:00] Today')
    expect(JSON.parse(serializeNotes(session, 'json')).automaticNotes).toEqual(notes)
  })

  test('encodes mono 16 kHz PCM WAV and downsamples input', () => {
    const samples = new Float32Array([0, 0.5, -0.5])
    const wav = encodeWav(samples)
    const view = new DataView(wav)
    expect(String.fromCharCode(...new Uint8Array(wav, 0, 4))).toBe('RIFF')
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint16(34, true)).toBe(16)
    expect(downsample(new Float32Array([0, 1, 0, 1, 0, 1]), 48000)).toEqual(new Float32Array([0, 1]))
  })
})
