import { app, dialog, type IpcMainInvokeEvent } from 'electron'
import fs from 'fs'
import path from 'path'
import http from 'http'
import { spawn, type ChildProcess } from 'child_process'
import { db } from './db'
import { ScriptureMatcher, ScriptureVerse, VerseMatch } from '../shared/scriptureMatching'
import { LiveNotesSession, LiveNotesSummary, SpeechEngineStatus, SpeechTranscription, serializeNotes } from '../shared/liveScripture'

const DEFAULT_SPEECH_PORT = 8787
const DEFAULT_SPEECH_ENDPOINT = `http://127.0.0.1:${DEFAULT_SPEECH_PORT}`
const matcherCache = new Map<number, { count: number; matcher: ScriptureMatcher }>()
export const invalidateScriptureMatcher = (translationId?: number) => { if (translationId) matcherCache.delete(translationId); else matcherCache.clear() }
let managedSpeech: ChildProcess | null = null
let managedSpeechError = ''
let setupPromise: Promise<{ success: boolean; message: string }> | null = null
let setupProcess: ChildProcess | null = null

export function getScriptureMatcher(translationId: number): ScriptureMatcher {
  const id = Number(translationId)
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Choose an installed Bible translation.')
  const count = Number((db.prepare('SELECT COUNT(*) AS c FROM verses WHERE bible_id = ?').get(id) as { c: number }).c)
  const cached = matcherCache.get(id)
  if (cached?.count === count) return cached.matcher
  const rows = db.prepare('SELECT book, chapter, verse, text FROM verses WHERE bible_id = ? ORDER BY id').all(id) as ScriptureVerse[]
  const matcher = new ScriptureMatcher(rows)
  matcherCache.set(id, { count, matcher })
  return matcher
}

export function matchScripture(text: string, translationId: number): VerseMatch[] {
  if (typeof text !== 'string' || text.length > 12000) throw new Error('The transcript must contain no more than 12,000 characters.')
  return getScriptureMatcher(translationId).match(text)
}

const getSession = (row: any): LiveNotesSession => ({
  id: row.id, projectId: Number(row.project_id), title: row.title, startedAt: Number(row.started_at),
  ...(row.ended_at == null ? {} : { endedAt: Number(row.ended_at) }),
  transcript: JSON.parse(row.transcript_json), matches: JSON.parse(row.matches_json), notes: row.notes,
})

const boundedString = (value: unknown, max: number): string => typeof value === 'string' ? value.slice(0, max) : ''
const timestamp = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const sessionId = (value: unknown): string => {
  const id = boundedString(value, 100)
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error('Invalid session identifier.')
  return id
}

export function listLiveNotes(projectId: number): LiveNotesSummary[] {
  const rows = db.prepare(`SELECT id, project_id, title, started_at, ended_at, json_array_length(transcript_json) AS transcript_count, json_array_length(matches_json) AS reference_count FROM live_scripture_sessions WHERE project_id = ? ORDER BY started_at DESC LIMIT 100`).all(projectId) as any[]
  return rows.map((row) => ({ id: row.id, projectId: Number(row.project_id), title: row.title, startedAt: Number(row.started_at), ...(row.ended_at == null ? {} : { endedAt: Number(row.ended_at) }), transcriptCount: Number(row.transcript_count), referenceCount: Number(row.reference_count) }))
}

export function getLiveNotes(id: string): LiveNotesSession | null {
  const row = db.prepare('SELECT * FROM live_scripture_sessions WHERE id = ?').get(sessionId(id))
  return row ? getSession(row) : null
}

export function saveLiveNotes(payload: LiveNotesSession): LiveNotesSession {
  const id = sessionId(payload?.id)
  const projectId = Number(payload?.projectId)
  const startedAt = timestamp(payload?.startedAt)
  if (!Number.isSafeInteger(projectId) || projectId <= 0 || startedAt == null) throw new Error('A valid project and session start time are required.')
  if (!db.prepare('SELECT 1 FROM show_projects WHERE id = ?').get(projectId)) throw new Error('The project no longer exists.')
  const title = boundedString(payload.title, 160).trim() || 'Live Scripture session'
  const transcript = Array.isArray(payload.transcript) ? payload.transcript.slice(-5000).filter((entry) => entry && typeof entry.text === 'string').map((entry) => ({ id: boundedString(entry.id, 100), text: boundedString(entry.text, 4000), at: timestamp(entry.at) ?? startedAt, source: entry.source === 'local' ? 'local' : 'browser', ...(typeof entry.confidence === 'number' ? { confidence: Math.max(0, Math.min(1, entry.confidence)) } : {}) })) : []
  const matches = Array.isArray(payload.matches) ? payload.matches.slice(-500).filter((entry) => entry && typeof entry.reference === 'string').map((entry) => ({ id: boundedString(entry.id, 100), reference: boundedString(entry.reference, 100), book: boundedString(entry.book, 80), chapter: Number(entry.chapter) || 0, verse: Number(entry.verse) || 0, ...(entry.endVerse ? { endVerse: Number(entry.endVerse) } : {}), text: boundedString(entry.text, 8000), kind: entry.kind === 'reference' ? 'reference' : 'quote', confidence: typeof entry.confidence === 'number' ? Math.max(0, Math.min(1, entry.confidence)) : 0, matchedWords: Number(entry.matchedWords) || 0, translation: boundedString(entry.translation, 30), at: timestamp(entry.at) ?? startedAt, displayed: Boolean(entry.displayed), ...(entry.ambiguous ? { ambiguous: true } : {}) })) : []
  const notes = boundedString(payload.notes, 50000)
  const endedAt = timestamp(payload.endedAt)
  db.prepare(`INSERT INTO live_scripture_sessions (id, project_id, title, started_at, ended_at, transcript_json, matches_json, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, ended_at=excluded.ended_at, transcript_json=excluded.transcript_json, matches_json=excluded.matches_json, notes=excluded.notes, updated_at=datetime('now')`).run(id, projectId, title, startedAt, endedAt, JSON.stringify(transcript), JSON.stringify(matches), notes)
  return getLiveNotes(id)!
}

export function deleteLiveNotes(id: string) { db.prepare('DELETE FROM live_scripture_sessions WHERE id = ?').run(sessionId(id)) }

export async function exportLiveNotes(payload: LiveNotesSession, format: 'md' | 'txt' | 'json'): Promise<string | null> {
  if (!['md', 'txt', 'json'].includes(format)) throw new Error('Choose Markdown, plain text, or JSON.')
  const title = boundedString(payload.title, 100).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'Live Scripture'
  const choice = await dialog.showSaveDialog({ title: 'Export live scripture notes', defaultPath: path.join(app.getPath('downloads'), `${title}.${format}`), filters: [{ name: format === 'md' ? 'Markdown' : format === 'json' ? 'JSON' : 'Text', extensions: [format] }] })
  if (choice.canceled || !choice.filePath) return null
  const temp = `${choice.filePath}.${Date.now()}.tmp`
  try {
    fs.writeFileSync(temp, serializeNotes(payload, format), { encoding: 'utf8', flag: 'wx' })
    fs.renameSync(temp, choice.filePath)
    return choice.filePath
  } catch (error) {
    try { fs.rmSync(temp, { force: true }) } catch { /* keep original error */ }
    throw error
  }
}

const speechUrl = (endpoint: string | undefined, suffix: string): URL => {
  const raw = endpoint || DEFAULT_SPEECH_ENDPOINT
  const url = new URL(raw)
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) throw new Error('The local speech endpoint must use HTTP on loopback (127.0.0.1, localhost or ::1). Audio is never sent to a remote service in local mode.')
  if (url.port && (!Number.isSafeInteger(Number(url.port)) || Number(url.port) < 1 || Number(url.port) > 65535)) throw new Error('Invalid local speech port.')
  if (url.pathname !== '/' && url.pathname !== '/v1/audio/transcriptions' && url.pathname !== '/health') throw new Error('Use a local server base URL or its /v1/audio/transcriptions endpoint.')
  url.pathname = suffix
  url.search = ''
  return url
}

const requestSpeech = (endpoint: string | undefined, suffix: string, options: { method?: string; body?: Buffer; headers?: Record<string, string>; timeout?: number } = {}): Promise<{ status: number; data: string }> => {
  const url = speechUrl(endpoint, suffix)
  return new Promise((resolve, reject) => {
    const request = http.request(url, { method: options.method || 'GET', headers: options.headers, timeout: options.timeout || 8000 }, (response) => {
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > 1024 * 1024) { request.destroy(new Error('The local speech server returned an oversized response.')); return }
        chunks.push(chunk)
      })
      response.on('end', () => resolve({ status: response.statusCode || 0, data: Buffer.concat(chunks).toString('utf8') }))
      response.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error('The local speech engine timed out.')))
    request.on('error', reject)
    if (options.body) request.write(options.body)
    request.end()
  })
}

export async function speechStatus(endpoint?: string): Promise<SpeechEngineStatus> {
  try {
    const response = await requestSpeech(endpoint, '/health', { timeout: 1800 })
    const data = JSON.parse(response.data)
    if (response.status !== 200) return { available: false, running: Boolean(managedSpeech), managed: Boolean(managedSpeech), model: typeof data.model === 'string' ? data.model : undefined, message: typeof data.message === 'string' ? data.message : `HTTP ${response.status}`, ...(data.status === 'error' ? { failed: true } : {}) }
    return { available: true, running: true, managed: Boolean(managedSpeech), model: typeof data.model === 'string' ? data.model : undefined }
  } catch (error) {
    return { available: false, running: Boolean(managedSpeech), managed: Boolean(managedSpeech), message: managedSpeechError || (error instanceof Error ? error.message : String(error)) }
  }
}

const pythonExecutable = () => process.env.WORSHIP_SPEECH_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const speechVenv = () => path.join(app.getPath('userData'), 'speech-venv')
const venvExecutable = (directory: string) => path.join(directory, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const speechRequirements = () => app.isPackaged ? path.join(process.resourcesPath, 'speech', 'speech-requirements.txt') : path.join(app.getAppPath(), 'scripts', 'speech-requirements.txt')

const runSetupCommand = (command: string, args: string[]): Promise<void> => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
  setupProcess = child
  let detail = ''
  child.stderr?.on('data', (chunk) => { detail = (detail + String(chunk)).slice(-1600) })
  child.on('error', (error) => reject(new Error(`Could not run Python. Install Python 3.10+ and retry. ${error.message}`)))
  child.on('close', (code) => { if (setupProcess === child) setupProcess = null; if (code === 0) resolve(); else reject(new Error(detail || `Python setup exited (${code}).`)) })
})

export function setupSpeechEngine(): Promise<{ success: boolean; message: string }> {
  if (setupPromise) return setupPromise
  setupPromise = (async () => {
    try {
      await stopSpeechEngine()
      const venv = speechVenv()
      fs.mkdirSync(path.dirname(venv), { recursive: true })
      const executable = venvExecutable(venv)
      if (!fs.existsSync(executable)) await runSetupCommand(pythonExecutable(), ['-m', 'venv', venv])
      const requirements = speechRequirements()
      if (!fs.existsSync(requirements)) throw new Error('The speech requirements file is missing from this installation.')
      await runSetupCommand(executable, ['-m', 'pip', 'install', '-r', requirements])
      const model = process.env.WORSHIP_WHISPER_MODEL || 'base'
      await runSetupCommand(executable, ['-c', `from faster_whisper import WhisperModel; WhisperModel(${JSON.stringify(model)}, device='cpu', compute_type='int8')`])
      return { success: true, message: 'Local Whisper is installed. Start listening to load it.' }
    } catch (error) { return { success: false, message: error instanceof Error ? error.message : String(error) } }
  })().finally(() => { setupPromise = null })
  return setupPromise
}

export function startSpeechEngine(endpoint?: string): Promise<SpeechEngineStatus> {
  const target = speechUrl(endpoint, '/health')
  if (target.port && Number(target.port) !== DEFAULT_SPEECH_PORT) return Promise.resolve({ available: false, running: false, managed: false, message: 'The app can only start its bundled local engine on port 8787. Start a custom endpoint yourself.' })
  if (managedSpeech) return speechStatus(endpoint)
  const venvPython = venvExecutable(path.join(app.getAppPath(), '.venv'))
  const userVenv = venvExecutable(speechVenv())
  const executable = process.env.WORSHIP_SPEECH_PYTHON || (fs.existsSync(userVenv) ? userVenv : fs.existsSync(venvPython) ? venvPython : pythonExecutable())
  const script = app.isPackaged ? path.join(process.resourcesPath, 'speech', 'whisper_server.py') : path.join(app.getAppPath(), 'scripts', 'whisper_server.py')
  if (!fs.existsSync(script)) return Promise.resolve({ available: false, running: false, managed: false, message: 'The local speech server script is missing from this installation.' })
  managedSpeechError = ''
  try {
    const child = spawn(executable, [script], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: '1' } })
    managedSpeech = child
    child.stderr?.on('data', (chunk) => { managedSpeechError = String(chunk).trim().slice(-500) })
    child.on('error', (error) => { managedSpeechError = error.message; if (managedSpeech === child) managedSpeech = null })
    child.on('exit', (code) => { if (code && !managedSpeechError) managedSpeechError = `Local speech engine exited (${code}).`; if (managedSpeech === child) managedSpeech = null })
  } catch (error) {
    managedSpeechError = error instanceof Error ? error.message : String(error)
  }
  return speechStatus(endpoint)
}

export async function stopSpeechEngine(): Promise<void> {
  const child = managedSpeech
  managedSpeech = null
  if (child && !child.killed) child.kill()
  if (setupProcess && !setupProcess.killed) setupProcess.kill()
}

export async function transcribeSpeech(payload: { audio: ArrayBuffer | Uint8Array; language?: string; endpoint?: string }): Promise<SpeechTranscription> {
  if (!payload?.audio) throw new Error('No microphone audio was received.')
  const audio = Buffer.from(payload.audio instanceof ArrayBuffer ? new Uint8Array(payload.audio) : payload.audio)
  if (audio.length > 2 * 1024 * 1024 || audio.length < 100) throw new Error('Audio chunk is invalid or too large.')
  const boundary = `worship-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const language = typeof payload.language === 'string' && /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(payload.language) ? payload.language : 'en'
  const parts = [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n`), audio, Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\n${language}\r\n--${boundary}--\r\n`)]
  // CPU inference can take longer than 15 seconds, especially on the first chunk.
  const response = await requestSpeech(payload.endpoint, '/v1/audio/transcriptions', { method: 'POST', body: Buffer.concat(parts), headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': String(parts.reduce((sum, part) => sum + part.length, 0)) }, timeout: 90000 })
  if (response.status !== 200) throw new Error(`Local speech engine returned HTTP ${response.status}. ${response.data.slice(0, 200)}`)
  const data = JSON.parse(response.data)
  if (typeof data.text !== 'string') throw new Error('The local speech engine did not return text.')
  return { text: data.text.trim(), ...(typeof data.confidence === 'number' ? { confidence: Math.max(0, Math.min(1, data.confidence)) } : {}), ...(typeof data.language === 'string' ? { language: data.language } : {}) }
}

export const assertSpeechOperator = (event: IpcMainInvokeEvent, operatorWindow: Electron.BrowserWindow | null) => {
  if (!operatorWindow || operatorWindow.isDestroyed() || event.sender !== operatorWindow.webContents) throw new Error('Live Scripture is available only in the operator window.')
}
