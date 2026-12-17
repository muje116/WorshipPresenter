import React from 'react'
import { AppIcon } from './ui'
import { canAutomaticallyPresent, ScriptureMatcher, VerseMatch } from '../../../shared/scriptureMatching'
import { buildAutomaticNotes, createSessionId, DetectedScripture, formatElapsed, LiveNotesSession, LiveNotesSummary, serializeNotes, SpeechEngine, SpeechEngineStatus } from '../../../shared/liveScripture'
import { browserSpeechAvailable, LiveSpeechService, SpeechState } from '../services/liveSpeech'

declare const window: any

type Translation = { id: number; code: string; name: string; language?: string; verseCount?: number }
type Settings = { engine: SpeechEngine; language: string; deviceId: string; endpoint: string; auto: boolean }
type Props = {
  projectId: number | null
  presentationPaused?: boolean
  onPreview: (match: VerseMatch, translation: string) => boolean | void
  onPresent: (match: VerseMatch, translation: string) => boolean | void
  onQueue?: (match: VerseMatch, translation: string) => void | Promise<void>
  onStatusChange?: (state: SpeechState) => void
  onNotify?: (title: string, detail?: string, tone?: 'info' | 'success' | 'warn') => void
}
const SETTINGS_KEY = 'worship-live-scripture-settings'
const defaultEngine = (): SpeechEngine => window?.worship?.speech ? 'local' : 'browser'
const loadSettings = (): Settings => {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
    return { engine: raw.engine === 'browser' || raw.engine === 'local' ? raw.engine : defaultEngine(), language: typeof raw.language === 'string' ? raw.language : 'en-US', deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : '', endpoint: typeof raw.endpoint === 'string' ? raw.endpoint : '', auto: raw.auto !== false }
  } catch { return { engine: defaultEngine(), language: 'en-US', deviceId: '', endpoint: '', auto: true } }
}
const newSession = (projectId: number | null): LiveNotesSession => ({ id: createSessionId(), projectId: projectId || 1, title: `Live Scripture ${new Date().toLocaleDateString()}`, startedAt: Date.now(), transcript: [], matches: [], notes: '' })
const normalize = (value: string) => value.toLowerCase().replace(/[.,!?;:"“”‘’]/g, '').replace(/\s+/g, ' ').trim()
let browserMatcher: Promise<ScriptureMatcher> | null = null
const getBrowserMatcher = (): Promise<ScriptureMatcher> => {
  if (!browserMatcher) browserMatcher = fetch('/assets/bibles/kjv.json').then((response) => {
    if (!response.ok) throw new Error('The offline Bible is unavailable in this browser preview.')
    return response.json()
  }).then((rows: Array<[string, number, number, string]>) => new ScriptureMatcher(rows.map(([book, chapter, verse, text]) => ({ book, chapter, verse, text })))).catch((error) => { browserMatcher = null; throw error })
  return browserMatcher
}

export const LiveScriptureWorkspace: React.FC<Props> = ({ projectId, presentationPaused = false, onPreview, onPresent, onQueue, onStatusChange, onNotify }) => {
  const [settings, setSettings] = React.useState<Settings>(loadSettings)
  const [state, setState] = React.useState<SpeechState>('idle')
  const [message, setMessage] = React.useState('')
  const [level, setLevel] = React.useState(0)
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([])
  const [translations, setTranslations] = React.useState<Translation[]>([])
  const [translationId, setTranslationId] = React.useState<number>(0)
  const [session, setSession] = React.useState<LiveNotesSession>(() => newSession(projectId))
  const [interim, setInterim] = React.useState('')
  const [suggestions, setSuggestions] = React.useState<VerseMatch[]>([])
  const [selectedReference, setSelectedReference] = React.useState('')
  const [history, setHistory] = React.useState<LiveNotesSummary[]>([])
  const [historyOpen, setHistoryOpen] = React.useState(false)
  const [manualText, setManualText] = React.useState('')
  const [engineStatus, setEngineStatus] = React.useState<SpeechEngineStatus | null>(null)
  const [setupBusy, setSetupBusy] = React.useState(false)
  const [saveStatus, setSaveStatus] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [now, setNow] = React.useState(Date.now())
  const service = React.useRef<LiveSpeechService | null>(null)
  const sessionRef = React.useRef(session)
  const settingsRef = React.useRef(settings)
  const translationRef = React.useRef<Translation | undefined>(undefined)
  const callbacks = React.useRef({ onPreview, onPresent, onQueue, onStatusChange, onNotify, presentationPaused })
  const observations = React.useRef(new Map<string, { count: number; at: number; text: string }>())
  const lastPresented = React.useRef<{ key: string; at: number } | null>(null)
  const lastMatched = React.useRef('')
  const lastMatchedAt = React.useRef(0)
  const matchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const matchSequence = React.useRef(0)
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const logRef = React.useRef<HTMLDivElement | null>(null)
  const initializedProject = React.useRef(projectId)
  const mounted = React.useRef(true)
  const selected = suggestions.find((item) => item.reference === selectedReference) || suggestions[0]
  const translation = translations.find((item) => item.id === translationId)
  const listening = state === 'listening' || state === 'starting' || state === 'reconnecting'
  const automaticNotes = buildAutomaticNotes(session)
  translationRef.current = translation
  settingsRef.current = settings
  callbacks.current = { onPreview, onPresent, onQueue, onStatusChange, onNotify, presentationPaused }

  const updateSession = React.useCallback((update: (current: LiveNotesSession) => LiveNotesSession) => {
    const next = update(sessionRef.current)
    sessionRef.current = next
    setSession(next)
  }, [])

  const persist = React.useCallback(async (value = sessionRef.current) => {
    if (!value.transcript.length && !value.matches.length && !value.notes.trim()) return
    setSaveStatus('saving')
    try {
      if (window.worship?.speech?.notes?.save) await window.worship.speech.notes.save(value)
      else localStorage.setItem(`worship-live-notes-${value.id}`, JSON.stringify(value))
      if (mounted.current) setSaveStatus('saved')
    } catch (error) { if (mounted.current) setSaveStatus('error'); console.error('Could not save live scripture notes', error) }
  }, [])

  const refreshHistory = React.useCallback(async (id: number | null) => {
    if (!id && !window.worship) id = 1
    if (!id) return
    try {
      if (window.worship?.speech?.notes?.list) setHistory(await window.worship.speech.notes.list(id))
      else {
        const items: LiveNotesSummary[] = []
        for (let index = 0; index < localStorage.length; index++) {
          const key = localStorage.key(index)
          if (!key?.startsWith('worship-live-notes-')) continue
          const parsed = JSON.parse(localStorage.getItem(key) || 'null')
          if (parsed?.projectId === id) items.push({ id: parsed.id, projectId: id, title: parsed.title, startedAt: parsed.startedAt, endedAt: parsed.endedAt, transcriptCount: parsed.transcript?.length || 0, referenceCount: parsed.matches?.length || 0 })
        }
        setHistory(items.sort((a, b) => b.startedAt - a.startedAt))
      }
    } catch { setHistory([]) }
  }, [])

  const markDisplayed = React.useCallback((match: VerseMatch, displayed: boolean) => {
    updateSession((current) => ({ ...current, matches: current.matches.map((item) => item.reference === match.reference && item.translation === translationRef.current?.code ? { ...item, displayed: displayed || item.displayed } : item) }))
  }, [updateSession])

  const present = React.useCallback((match: VerseMatch, automatic = false) => {
    const code = translationRef.current?.code
    if (!code) return
    if (callbacks.current.presentationPaused) { if (!automatic) callbacks.current.onNotify?.('Presentation paused', 'Resume presentation before sending scripture live.', 'warn'); return }
    if (automatic && lastPresented.current?.key === `${code}:${match.reference}` && Date.now() - lastPresented.current.at < 20000) return
    const result = callbacks.current.onPresent(match, code)
    if (result === false) return
    lastPresented.current = { key: `${code}:${match.reference}`, at: Date.now() }
    markDisplayed(match, true)
    if (!automatic) callbacks.current.onNotify?.('Scripture sent live', `${match.reference} · ${code}`, 'success')
  }, [markDisplayed])

  const analyze = React.useCallback(async (text: string, allowAutomatic = true) => {
    const target = translationRef.current
    if (!target || !text.trim()) return
    const sequence = ++matchSequence.current
    try {
      let matches: VerseMatch[] = []
      if (window.worship?.bibles?.matchScripture) matches = await window.worship.bibles.matchScripture(text, target.id)
      else if (target.code === 'KJV') matches = (await getBrowserMatcher()).match(text)
      if (!mounted.current || sequence !== matchSequence.current) return
      setSuggestions(matches)
      setSelectedReference(matches[0]?.reference || '')
      const at = Date.now()
      for (const match of matches) {
        if (match.kind === 'quote' && match.confidence < 0.65) continue
        const key = `${target.code}:${match.reference}`
        const prior = observations.current.get(key)
        const count = prior && at - prior.at < 15000 && (normalize(prior.text) !== normalize(text) || at - prior.at >= 3000) ? prior.count + 1 : prior && at - prior.at < 15000 ? prior.count : 1
        if (allowAutomatic) observations.current.set(key, { count, at, text })
        updateSession((current) => {
          const existing = current.matches.find((item) => item.reference === match.reference && item.translation === target.code)
          if (existing) return current
          const detection: DetectedScripture = { ...match, id: createSessionId(), translation: target.code, at, displayed: false }
          return { ...current, matches: [...current.matches, detection].slice(-500) }
        })
        if (allowAutomatic && match === matches[0] && settingsRef.current.auto && canAutomaticallyPresent(match, count)) present(match, true)
      }
    } catch (error) { if (sequence === matchSequence.current) setMessage((error as Error)?.message || 'Could not match scripture.') }
  }, [present, updateSession])

  const queueMatch = React.useCallback((extra = '') => {
    if (matchTimer.current) clearTimeout(matchTimer.current)
    matchTimer.current = setTimeout(() => {
      const entries = sessionRef.current.transcript.slice(-4).map((entry) => entry.text).join(' ')
      const text = `${entries} ${extra}`.trim().slice(-1200)
      const normalized = normalize(text)
      const at = Date.now()
      if (!text || (normalized === lastMatched.current && at - lastMatchedAt.current < 3000)) return
      lastMatched.current = normalized; lastMatchedAt.current = at
      void analyze(text)
    }, 180)
  }, [analyze])

  React.useEffect(() => {
    mounted.current = true
    service.current = new LiveSpeechService({
      onState: (next, detail) => { setState(next); setMessage(detail || ''); callbacks.current.onStatusChange?.(next) },
      onLevel: setLevel,
      onDevices: setDevices,
      onText: ({ final, interim: pending, confidence, engine }) => {
        setInterim(pending || '')
        if (final.trim()) {
          updateSession((current) => {
            const previous = current.transcript[current.transcript.length - 1]
            if (previous && normalize(previous.text) === normalize(final)) return current
            return { ...current, transcript: [...current.transcript, { id: createSessionId(), text: final.trim(), at: Date.now(), source: engine, ...(confidence != null ? { confidence } : {}) }].slice(-5000) }
          })
        }
        queueMatch(pending || '')
      },
    })
    void service.current.refreshDevices().catch(() => undefined)
    const onDevices = () => { void service.current?.refreshDevices().catch(() => undefined) }
    navigator.mediaDevices?.addEventListener?.('devicechange', onDevices)
    return () => {
      mounted.current = false
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDevices)
      service.current?.stop(false)
      if (matchTimer.current) clearTimeout(matchTimer.current)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      void persist()
    }
  }, [persist, queueMatch, updateSession])

  React.useEffect(() => {
    if (initializedProject.current === projectId) return
    initializedProject.current = projectId
    if (projectId) {
      service.current?.stop()
      if (matchTimer.current) clearTimeout(matchTimer.current)
      void persist()
      const next = newSession(projectId)
      sessionRef.current = next
      setSession(next); setInterim(''); setSuggestions([]); setSelectedReference(''); setSaveStatus('idle')
      observations.current.clear(); lastPresented.current = null; lastMatched.current = ''; lastMatchedAt.current = 0; matchSequence.current++
      void refreshHistory(projectId)
    }
  }, [projectId, persist, refreshHistory])

  React.useEffect(() => { void refreshHistory(projectId) }, [projectId, refreshHistory])
  React.useEffect(() => {
    if (!listening) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [listening])
  React.useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch { /* optional preference persistence */ }
  }, [settings])
  React.useEffect(() => {
    if (!session.transcript.length && !session.matches.length && !session.notes.trim()) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => { void persist(session) }, 1000)
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [session, persist])
  React.useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [session.transcript.length, interim])
  React.useEffect(() => {
    const load = async () => {
      try {
        const rows: Translation[] = window.worship?.bibles?.listTranslations ? await window.worship.bibles.listTranslations() : [{ id: 1, code: 'KJV', name: 'King James Version', verseCount: 31102 }]
        const available = (Array.isArray(rows) ? rows : []).filter((item) => item.verseCount == null || item.verseCount > 0)
        setTranslations(available)
        setTranslationId((current) => available.some((item) => item.id === current) ? current : available.find((item) => item.code === 'KJV')?.id || available[0]?.id || 0)
      } catch { setTranslations([]) }
    }
    void load()
  }, [])
  React.useEffect(() => {
    if (settings.engine !== 'local' || !window.worship?.speech?.status) return
    let cancelled = false
    const check = async () => { try { const result = await window.worship.speech.status(settings.endpoint || undefined); if (!cancelled) setEngineStatus(result) } catch { if (!cancelled) setEngineStatus({ available: false, running: false, managed: false, message: 'Local engine is unavailable.' }) } }
    void check()
    const timer = setInterval(() => { void check() }, 5000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [settings.engine, settings.endpoint])

  const start = () => {
    if (listening) { service.current?.stop(); updateSession((current) => ({ ...current, endedAt: Date.now() })); return }
    if (!translation) { setMessage('Install or import a Bible translation before listening. KJV is bundled offline.'); return }
    updateSession((current) => ({ ...current, endedAt: undefined }))
    void service.current?.start({ engine: settings.engine, deviceId: settings.engine === 'local' ? settings.deviceId : '', language: settings.language, endpoint: settings.endpoint || undefined })
  }
  const setupEngine = async () => {
    if (!window.worship?.speech?.setup) { setMessage('Install Python 3.10+ and run npm run speech:setup, or choose browser speech in this preview.'); return }
    setSetupBusy(true); setMessage('Installing the local engine and downloading its model. This may take several minutes; audio stays private.')
    try {
      const result = await window.worship.speech.setup()
      setMessage(result.message)
      if (result.success) callbacks.current.onNotify?.('Local speech installed', 'Start listening to load the model.', 'success')
    } catch (error) { setMessage((error as Error)?.message || 'Could not install local speech.') }
    finally { setSetupBusy(false) }
  }
  const manualAnalyze = () => {
    if (!manualText.trim()) return
    const text = manualText.trim()
    updateSession((current) => ({ ...current, transcript: [...current.transcript, { id: createSessionId(), text, at: Date.now(), source: settings.engine }] }))
    setManualText('')
    void analyze(text, false)
  }
  const newNotes = () => {
    service.current?.stop(); if (matchTimer.current) clearTimeout(matchTimer.current); void persist(); const next = newSession(projectId); sessionRef.current = next; setSession(next); setInterim(''); setSuggestions([]); setSelectedReference(''); setSaveStatus('idle'); observations.current.clear(); lastPresented.current = null; lastMatched.current = ''; lastMatchedAt.current = 0; matchSequence.current++; void refreshHistory(projectId)
  }
  const loadSession = async (id: string) => {
    service.current?.stop(); if (matchTimer.current) clearTimeout(matchTimer.current); void persist()
    try {
      const next = window.worship?.speech?.notes?.get ? await window.worship.speech.notes.get(id) : JSON.parse(localStorage.getItem(`worship-live-notes-${id}`) || 'null')
      if (next) { sessionRef.current = next; setSession(next); setInterim(''); setSuggestions([]); setSelectedReference(''); setHistoryOpen(false); setSaveStatus('saved'); observations.current.clear(); lastPresented.current = null; lastMatched.current = ''; lastMatchedAt.current = 0; matchSequence.current++ }
    } catch (error) { setMessage((error as Error)?.message || 'Could not load this session.') }
  }
  const deleteSession = async (id: string) => {
    if (id === session.id) { setMessage('Create a new session before deleting the active session.'); return }
    try { if (window.worship?.speech?.notes?.delete) await window.worship.speech.notes.delete(id); else localStorage.removeItem(`worship-live-notes-${id}`); void refreshHistory(projectId) } catch (error) { setMessage((error as Error)?.message || 'Could not delete this session.') }
  }
  const exportNotes = async (format: 'md' | 'txt' | 'json') => {
    try {
      if (window.worship?.speech?.notes?.export) { const path = await window.worship.speech.notes.export(session, format); if (path) callbacks.current.onNotify?.('Notes exported', path, 'success') }
      else {
        const blob = new Blob([serializeNotes(session, format)], { type: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' })
        const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${session.title.replace(/[^a-z0-9_-]/gi, '_')}.${format}`; anchor.click(); URL.revokeObjectURL(url)
      }
    } catch (error) { setMessage((error as Error)?.message || 'Could not export notes.') }
  }
  const copyNotes = async () => {
    try { await navigator.clipboard.writeText(serializeNotes(session, 'txt')); callbacks.current.onNotify?.('Notes copied', 'Transcript and references are on the clipboard', 'success') }
    catch { setMessage('Clipboard access was denied. Export notes instead.') }
  }

  return <div className="live-scripture-workspace">
    <section className="live-hero panel">
      <div><span className="live-eyebrow"><AppIcon name="mic" size={15} /> LIVE SCRIPTURE ASSISTANT</span><h2>Hear it. Find it. Display it.</h2><p>Real-time transcription, spoken reference detection, and automatically generated service notes.</p></div>
      <div className="live-hero-actions"><button className="soft-button" onClick={() => { if (!historyOpen) void refreshHistory(projectId); setHistoryOpen((value) => !value) }}><AppIcon name="clock" /> Session history</button><button className="soft-button" onClick={newNotes}><AppIcon name="plus" /> New session</button></div>
    </section>

    {historyOpen && <section className="panel live-history"><div className="panel-header"><h3>Saved sessions</h3><small>{history.length} available</small></div>{history.length ? history.map((item) => <div className="live-history-row" key={item.id}><button className="soft-button" onClick={() => { void loadSession(item.id) }}>{item.title}</button><span>{new Date(item.startedAt).toLocaleString()} · {item.referenceCount} references</span><button className="soft-button" onClick={() => { void deleteSession(item.id) }} disabled={item.id === session.id} aria-label={`Delete ${item.title}`}><AppIcon name="trash" /></button></div>) : <p>No saved sessions yet. Notes are saved automatically as you transcribe.</p>}</section>}

    <div className="live-grid">
      <section className="panel live-controls"><div className="panel-header"><h3>Microphone &amp; engine</h3><small className={listening ? 'live-status active' : 'live-status'}><span />{state === 'listening' ? 'Listening' : state === 'starting' ? 'Starting' : state === 'reconnecting' ? 'Reconnecting' : state === 'error' ? 'Needs attention' : 'Standby'}</small></div>
        <label className="live-field">Speech engine<select value={settings.engine} disabled={listening} onChange={(event) => setSettings((current) => ({ ...current, engine: event.target.value as SpeechEngine }))}><option value="local">Local Whisper · private / offline</option><option value="browser">Browser speech · online fallback</option></select></label>
        <label className="live-field">Microphone<select value={settings.deviceId} disabled={listening || settings.engine === 'browser'} onChange={(event) => setSettings((current) => ({ ...current, deviceId: event.target.value }))}><option value="">System default microphone</option>{devices.filter((item) => item.deviceId && item.deviceId !== 'default').map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Microphone ${index + 1}`}</option>)}</select></label>
        <div className="live-inline"><button className="soft-button" onClick={() => { void service.current?.refreshDevices().catch(() => setMessage('Could not refresh microphones.')) }}><AppIcon name="sync" /> Refresh devices</button><span>{devices.length} input{devices.length === 1 ? '' : 's'}</span></div>
        <div className="live-two"><label className="live-field">Speech language<select value={settings.language} disabled={listening} onChange={(event) => setSettings((current) => ({ ...current, language: event.target.value }))}><option value="en-US">English (US)</option><option value="en-GB">English (UK)</option><option value="es">Spanish</option><option value="fr">French</option><option value="pt">Portuguese</option><option value="sw">Swahili</option><option value="af">Afrikaans</option></select></label><label className="live-field">Bible translation<select value={translationId || ''} disabled={listening} onChange={(event) => { setTranslationId(Number(event.target.value)); setSuggestions([]); setSelectedReference(''); lastMatched.current = ''; lastMatchedAt.current = 0; matchSequence.current++; if (matchTimer.current) clearTimeout(matchTimer.current) }}><option value="" disabled>{translations.length ? 'Choose translation' : 'No Bibles installed'}</option>{translations.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label></div>
        {settings.engine === 'local' && <><label className="live-field">Local endpoint <span>optional · loopback only</span><input value={settings.endpoint} disabled={listening || setupBusy} placeholder="http://127.0.0.1:8787" onChange={(event) => setSettings((current) => ({ ...current, endpoint: event.target.value }))} /></label><div className={`live-engine-status ${engineStatus?.available ? 'ready' : ''}`}><AppIcon name={engineStatus?.available ? 'check' : 'info'} /><span>{engineStatus?.available ? `Ready · ${engineStatus.model || 'Whisper'}` : engineStatus?.failed ? engineStatus.message || 'Local engine failed. Install it below.' : engineStatus?.running ? 'Starting local engine…' : 'Local engine not running. Start listening to launch it.'}</span></div>{!engineStatus?.available && <div className="live-inline"><button className="soft-button" disabled={listening || setupBusy} onClick={() => { void setupEngine() }}><AppIcon name="sync" />{setupBusy ? 'Installing…' : 'Install local engine'}</button><span>Requires Python 3.10+; internet for first setup.</span></div>}</>}
        {settings.engine === 'browser' && <div className="live-engine-status"><AppIcon name="info" /><span>{browserSpeechAvailable() ? 'Uses the system default microphone and may send audio to the browser speech provider.' : 'Browser speech is not available here. Choose Local Whisper.'}</span></div>}
        <div className="live-meter"><span>Microphone activity</span><div><i style={{ width: `${Math.round(level * 100)}%` }} /></div></div>
        <button className={`live-start ${listening ? 'stop' : ''}`} onClick={start} disabled={setupBusy || (!translation && !listening)}><AppIcon name={listening ? 'stop' : 'mic'} size={18} />{listening ? 'Stop listening' : 'Start listening'}</button>
        <label className="live-toggle"><input type="checkbox" checked={settings.auto} onChange={(event) => setSettings((current) => ({ ...current, auto: event.target.checked }))} /><span><strong>Automatically display confident verses</strong><small>Ambiguous matches always require operator approval.</small></span></label>
        {presentationPaused && <p className="live-warning">Presentation is paused; automatic display is held until you resume.</p>}
        {message && <p className={`live-message ${state === 'error' ? 'error' : ''}`} role="status">{message}</p>}
        <p className="live-privacy"><AppIcon name="info" size={14} />{settings.engine === 'local' ? 'Audio stays on this computer. No audio recordings are stored.' : 'Browser speech may use an online service. Choose Local Whisper for privacy and offline use.'}</p>
      </section>

      <section className="panel live-transcript"><div className="panel-header"><h3>Live transcript</h3><small>{formatElapsed((session.endedAt || now) - session.startedAt)} · {session.transcript.length} segments</small></div><div className="live-transcript-log" ref={logRef} role="log" aria-live="polite">{session.transcript.length ? session.transcript.map((entry) => <div className="live-transcript-entry" key={entry.id}><span>{formatElapsed(entry.at - session.startedAt)}</span><p>{entry.text}</p></div>) : <div className="live-empty"><AppIcon name="mic" size={28} /><strong>Waiting for speech</strong><p>Start listening or analyze a phrase below to test verse detection.</p></div>}{interim && <div className="live-interim"><span>LIVE</span><p>{interim}</p></div>}</div><div className="live-test"><label htmlFor="live-test-input">Analyze text without a microphone</label><div><input id="live-test-input" value={manualText} placeholder="Try: John chapter three verse sixteen" onChange={(event) => setManualText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') manualAnalyze() }} /><button className="soft-button" onClick={manualAnalyze} disabled={!manualText.trim() || !translation}><AppIcon name="search" /> Analyze</button></div></div></section>

      <section className="panel live-detections"><div className="panel-header"><h3>Detected scripture</h3><small>{suggestions.length ? `${suggestions.length} suggestion${suggestions.length === 1 ? '' : 's'}` : 'Listening for references and quotations'}</small></div>{selected ? <><div className="live-detection-tabs">{suggestions.map((item) => <button key={item.reference} className={item.reference === selected.reference ? 'active' : ''} onClick={() => setSelectedReference(item.reference)}>{item.reference}</button>)}</div><div className="live-verse"><span>{selected.kind === 'reference' ? 'Spoken reference' : selected.ambiguous ? 'Ambiguous quotation' : 'Quoted passage'} · {Math.round(selected.confidence * 100)}% confidence</span><h3>{selected.reference}</h3><p>{selected.text}</p><small>{translation?.code} · {translation?.name}</small></div><div className="live-verse-actions"><button className="soft-button" onClick={() => callbacks.current.onPreview(selected, translation?.code || '')}><AppIcon name="eye" /> Preview</button><button className="live-send" onClick={() => present(selected)}><AppIcon name="send" /> Send live</button>{onQueue && <button className="soft-button" onClick={() => { void onQueue(selected, translation?.code || '') }}><AppIcon name="queue" /> Queue</button>}</div></> : <div className="live-empty"><AppIcon name="scripture" size={28} /><strong>No verse detected yet</strong><p>Say a reference like “John 3:16” or quote a distinctive passage.</p></div>}</section>

      <section className="panel live-notes"><div className="panel-header"><h3>Service notes</h3><small>{saveStatus === 'saved' ? 'Saved locally' : saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Save failed' : 'Auto-save enabled'}</small></div><label className="live-field">Session title<input value={session.title} maxLength={160} onChange={(event) => updateSession((current) => ({ ...current, title: event.target.value }))} /></label><div className="live-notes-content"><strong>Automatic notes</strong>{automaticNotes.length ? <ul>{automaticNotes.map((note, index) => <li key={`${index}-${note.slice(0, 25)}`}>{note}</li>)}</ul> : <p>References and key transcript sentences appear here automatically.</p>}<label className="live-field">Operator notes<textarea rows={3} value={session.notes} maxLength={50000} placeholder="Add context, action items, or a summary…" onChange={(event) => updateSession((current) => ({ ...current, notes: event.target.value }))} /></label></div><div className="live-note-actions"><button className="soft-button" onClick={() => { void copyNotes() }}><AppIcon name="copy" /> Copy notes</button><button className="soft-button" onClick={() => { void exportNotes('md') }}><AppIcon name="upload" /> Export Markdown</button><button className="soft-button" onClick={() => { void exportNotes('txt') }}>Text</button><button className="soft-button" onClick={() => { void exportNotes('json') }}>JSON</button></div></section>
    </div>
  </div>
}
