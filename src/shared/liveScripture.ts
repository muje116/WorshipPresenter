import { VerseMatch } from './scriptureMatching'

export type SpeechEngine = 'local' | 'browser'
export type TranscriptEntry = { id: string; text: string; at: number; source: SpeechEngine; confidence?: number }
export type DetectedScripture = VerseMatch & { id: string; translation: string; at: number; displayed: boolean }
export type LiveNotesSession = {
  id: string
  projectId: number
  title: string
  startedAt: number
  endedAt?: number
  transcript: TranscriptEntry[]
  matches: DetectedScripture[]
  notes: string
}
export type LiveNotesSummary = Pick<LiveNotesSession, 'id' | 'projectId' | 'title' | 'startedAt' | 'endedAt'> & { transcriptCount: number; referenceCount: number }
export type SpeechTranscription = { text: string; confidence?: number; language?: string }
export type SpeechEngineStatus = { available: boolean; running: boolean; managed: boolean; model?: string; message?: string; failed?: boolean }

export const createSessionId = (): string => typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export const formatElapsed = (milliseconds: number): string => {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const seconds = total % 60
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(hours ? 2 : 1, '0')}:${String(seconds).padStart(2, '0')}`
}

const clean = (text: string) => String(text || '').replace(/\s+/g, ' ').trim()
const normalized = (text: string) => clean(text).toLowerCase().replace(/[.,!?;:"“”‘’]/g, '').replace(/\s+/g, ' ').trim()
const tokenize = (text: string) => clean(text).split(/\s+/).filter(Boolean)

export const overlapLength = (left: string, right: string): number => {
  const a = tokenize(normalized(left))
  const b = tokenize(normalized(right))
  for (let size = Math.min(a.length, b.length, 35); size >= 2; size--) {
    if (a.slice(-size).every((word, index) => word === b[index])) return size
  }
  if (a.length && b.length && a[a.length - 1] === b[0] && a[a.length - 1].length > 3) return 1
  return 0
}

/** Converts overlapping ASR windows into stable final text plus a current interim tail. */
export class LocalTranscriptAssembler {
  private pending = ''

  push(raw: string): { final: string; interim: string } {
    const current = clean(raw)
    if (!current) return { final: '', interim: this.pending }
    if (!this.pending) { this.pending = current; return { final: '', interim: current } }
    const overlap = overlapLength(this.pending, current)
    const previous = tokenize(this.pending)
    const next = tokenize(current)
    if (overlap === previous.length && overlap === next.length) return { final: '', interim: current }
    if (overlap) {
      const final = previous.slice(0, previous.length - overlap).join(' ')
      this.pending = current
      return { final, interim: current }
    }
    const final = this.pending
    this.pending = current
    return { final, interim: current }
  }

  flush(): string {
    const value = this.pending
    this.pending = ''
    return value
  }

  reset() { this.pending = '' }
}

/** Extractive notes are deterministic and never send transcript data to another service. */
export const buildAutomaticNotes = (session: Pick<LiveNotesSession, 'startedAt' | 'transcript' | 'matches'>, limit = 6): string[] => {
  const notes: string[] = []
  const seen = new Set<string>()
  const references = session.matches.filter((item) => {
    if (seen.has(item.reference)) return false
    seen.add(item.reference)
    return true
  })
  for (const match of references) notes.push(`${formatElapsed(match.at - session.startedAt)} · ${match.reference} (${match.translation}) — ${match.text.replace(/\s+/g, ' ')}`)
  const all = session.transcript.map((entry) => ({ text: entry.text, at: entry.at }))
  const sentences = all.flatMap((entry) => entry.text.split(/(?<=[.!?])\s+|\n+/).map((text) => ({ text: clean(text), at: entry.at })))
    .filter((entry) => entry.text.length >= 35 && entry.text.split(/\s+/).length >= 6)
  const keywords = /\b(remember|important|because|therefore|today|promise|faith|prayer|forgive|love|grace|purpose|hope|God|Jesus|church|kingdom|message|lesson|first|second|finally)\b/i
  const selected = sentences.filter((entry) => keywords.test(entry.text)).sort((a, b) => b.text.length - a.text.length).slice(0, limit)
  const fallback = sentences.slice(0, Math.max(0, limit - selected.length))
  for (const entry of [...selected, ...fallback]) {
    if (notes.length >= limit + references.length) break
    const key = normalized(entry.text)
    if (seen.has(key)) continue
    seen.add(key)
    notes.push(`${formatElapsed(entry.at - session.startedAt)} · ${entry.text.length > 240 ? `${entry.text.slice(0, 237)}…` : entry.text}`)
  }
  return notes
}

export const serializeNotes = (session: LiveNotesSession, format: 'md' | 'txt' | 'json'): string => {
  if (format === 'json') return JSON.stringify({ ...session, automaticNotes: buildAutomaticNotes(session) }, null, 2)
  const markdown = format === 'md'
  const heading = (value: string) => markdown ? `## ${value}` : value
  const lines = [markdown ? `# ${session.title}` : session.title, `Started: ${new Date(session.startedAt).toISOString()}`, '']
  if (session.endedAt) lines.push(`Ended: ${new Date(session.endedAt).toISOString()}`, '')
  lines.push(heading('Automatic notes'))
  const automatic = buildAutomaticNotes(session)
  lines.push(...(automatic.length ? automatic.map((item) => `${markdown ? '- ' : ''}${item}`) : ['No notes yet.']), '')
  if (session.notes.trim()) lines.push(heading('Operator notes'), session.notes.trim(), '')
  lines.push(heading('Transcript'))
  lines.push(...(session.transcript.length ? session.transcript.map((entry) => `[${formatElapsed(entry.at - session.startedAt)}] ${entry.text}`) : ['No finalized transcript.']))
  return lines.join('\n')
}
