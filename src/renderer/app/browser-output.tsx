import React from 'react'
import { createRoot } from 'react-dom/client'
import { OutputView } from './components/OutputView'
import { SourceFrame, SourceAudioLevel, validSourceFrame, validSourceAudioLevel } from '../../shared/liveSources'
import './styles.css'

type OutputPayload = { outputId: number; state: any; sentAt?: number }
type OutputListener = (payload: OutputPayload) => void

const outputListeners = new Set<OutputListener>()
const outputStateCache = new Map<number, OutputPayload>()
const sourceFrameListeners = new Set<(frame: SourceFrame) => void>()
const sourceAudioListeners = new Set<(level: SourceAudioLevel) => void>()
const sourceAudioCache = new Map<number, SourceAudioLevel>()
const mediaActionListeners = new Set<(payload: { action?: string; seconds?: number }) => void>()
const mediaPathKeys = new Set([
  'src', 'mediaPath', 'backgroundImage', 'poster', 'fillImagePath',
  'announcementImagePath', 'propsImagePath', 'lowerThirdImagePath', 'alertImagePath',
])

function publishOutputState(payload: OutputPayload) {
  const outputId = Number(payload?.outputId)
  if (!Number.isSafeInteger(outputId) || outputId < 1 || !payload?.state) return
  const value = { ...payload, outputId, sentAt: payload.sentAt || Date.now() }
  outputStateCache.set(outputId, value)
  const cachedAudio = sourceAudioCache.get(outputId); if (cachedAudio && cachedAudio.sourceId !== value.state?.routedSource?.id) sourceAudioCache.delete(outputId)
  outputListeners.forEach((listener) => listener(value))
}

;(window as any).worship = {
  outputs: {
    onOutputState: (listener: OutputListener) => {
      outputListeners.add(listener)
      outputStateCache.forEach((payload) => listener(payload))
      return () => outputListeners.delete(listener)
    },
    onOutputAction: () => () => undefined,
    onSourceFrame: (listener: (frame: SourceFrame) => void) => { sourceFrameListeners.add(listener); return () => sourceFrameListeners.delete(listener) },
    onSourceAudioLevel: (listener: (level: SourceAudioLevel) => void) => { sourceAudioListeners.add(listener); sourceAudioCache.forEach((level) => listener(level)); return () => sourceAudioListeners.delete(listener) },
    onOutputMediaAction: (listener: (payload: { action?: string; seconds?: number }) => void) => {
      mediaActionListeners.add(listener)
      return () => mediaActionListeners.delete(listener)
    },
    setState: () => undefined,
  },
}

function rewriteMediaPaths(value: unknown, token: string, outputId: number, key = ''): unknown {
  if (typeof value === 'string') {
    if (!value || !mediaPathKeys.has(key) || /^(?:https?:|data:|blob:)/i.test(value)) return value
    const url = new URL('/browser-output-media', window.location.origin)
    url.searchParams.set('token', token)
    url.searchParams.set('out', String(outputId))
    url.searchParams.set('path', value)
    return url.toString()
  }
  if (Array.isArray(value)) return value.map((item) => rewriteMediaPaths(item, token, outputId))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, rewriteMediaPaths(child, token, outputId, childKey)]))
  }
  return value
}

const BrowserOutputApp: React.FC = () => {
  const query = React.useMemo(() => new URLSearchParams(window.location.search), [])
  const [outputId, setOutputId] = React.useState(() => {
    const parsed = Number(query.get('out') || 1)
    return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 64 ? parsed : 1
  })
  const [role, setRole] = React.useState<'monitor' | 'stage'>('monitor')
  const [token, setToken] = React.useState('')
  const [connectedRole, setConnectedRole] = React.useState<'monitor' | 'stage' | null>(null)
  const [connectionState, setConnectionState] = React.useState('Enter a monitor or stage token to connect.')
  const [connectionError, setConnectionError] = React.useState('')
  const socketRef = React.useRef<WebSocket | null>(null)

  React.useEffect(() => () => socketRef.current?.close(), [])

  const connectWithToken = (pairingToken: string) => {
    if (!pairingToken) {
      setConnectionError('Enter a pairing token.')
      return
    }
    if (!Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) {
      setConnectionError('Output ID must be between 1 and 64.')
      return
    }
    socketRef.current?.close()
    setConnectionError('')
    setConnectionState('Connecting to the operator…')
    const socket = new WebSocket(`${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`)
    socketRef.current = socket
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'pair', role, token: pairingToken, outputId }))
      setConnectionState('Checking pairing token…')
    }
    socket.onmessage = (event) => {
      let message: any
      try { message = JSON.parse(String(event.data || '{}')) } catch { return }
      if (message.type === 'paired') {
        setConnectedRole(message.role === 'stage' ? 'stage' : 'monitor')
        setConnectionState(`Connected · ${message.role}`)
        setConnectionError('')
      } else if (message.type === 'error') {
        setConnectionError(String(message.message || 'Pairing failed.'))
        setConnectedRole(null)
      } else if (message.type === 'state') {
        const outId = Number(message.payload?.outId)
        if (Number.isSafeInteger(outId) && message.payload?.state) {
          const state = rewriteMediaPaths(message.payload.state, pairingToken, outId)
          publishOutputState({ outputId: outId, state, sentAt: Date.now() })
        }
      } else if (message.type === 'source-frame' && validSourceFrame(message.payload)) {
        if (message.payload.outputId === outputId) sourceFrameListeners.forEach((listener) => listener(message.payload))
      } else if (message.type === 'source-audio-level' && validSourceAudioLevel(message.payload)) {
        if (message.payload.outputId === outputId) { sourceAudioCache.set(outputId, message.payload); sourceAudioListeners.forEach((listener) => listener(message.payload)) }
      } else if (message.type === 'media-action') {
        const actionOutputId = Number(message.payload?.outputId)
        if (actionOutputId === outputId) mediaActionListeners.forEach((listener) => listener(message.payload))
      }
    }
    socket.onerror = () => setConnectionError('Could not connect. Check that remote control is enabled and this browser can reach the operator.')
    socket.onclose = () => {
      setConnectedRole(null)
      setConnectionState('Disconnected from the operator.')
    }
  }

  const connect = (event: React.FormEvent) => { event.preventDefault(); connectWithToken(token.trim()) }
  const pairFromParent = React.useRef(connectWithToken)
  pairFromParent.current = connectWithToken
  React.useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || window.parent === window || event.data?.type !== 'worship-pair' || event.data.role !== 'monitor' || Number(event.data.outputId) !== outputId || typeof event.data.token !== 'string') return
      if (socketRef.current?.readyState === WebSocket.OPEN || socketRef.current?.readyState === WebSocket.CONNECTING) return
      setRole('monitor'); setToken(event.data.token); pairFromParent.current(event.data.token)
    }
    window.addEventListener('message', receive)
    if (window.parent !== window) window.parent.postMessage({ type: 'worship-pair-ready', outputId }, window.location.origin)
    return () => window.removeEventListener('message', receive)
  }, [outputId])

  if (connectedRole) {
    return <div className="browser-output-root"><OutputView outId={outputId} /></div>
  }

  return <main className="browser-output-pair">
    <form className="browser-output-pair-card" onSubmit={connect}>
      <span className="panel-eyebrow">LIVE OUTPUT</span>
      <h1>Browser Output</h1>
      <p>Connect this browser to the operator's live output. Pair with a monitor token for audience outputs or a stage token for stage-only content.</p>
      <label><span>Output ID</span><input type="number" min={1} max={64} value={outputId} onChange={(event) => setOutputId(Number(event.target.value))} /></label>
      <label><span>Pairing role</span><select value={role} onChange={(event) => setRole(event.target.value as 'monitor' | 'stage')}><option value="monitor">Monitor · audience outputs</option><option value="stage">Stage · stage outputs only</option></select></label>
      <label><span>{role === 'stage' ? 'Stage view token' : 'Monitor token'}</span><input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} /></label>
      <button type="submit">Connect output</button>
      <div className="browser-output-status" role="status">{connectionError || connectionState}</div>
      <small>This connection is read-only. On a local network, traffic uses unencrypted HTTP/WebSocket.</small>
    </form>
  </main>
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<BrowserOutputApp />)
