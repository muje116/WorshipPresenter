import React from 'react'
import { AppIcon, Panel, SectionHeader, StatusBadge } from './ui'
import { isStageOutputRole } from '../../../shared/outputRoles'
import { sceneQuickEditTargets, defaultQuickEditTarget } from '../../../shared/sceneQuickEdit'
import { addNetworkSource, getCameraInputs, getSourceSnapshot, listScreenSources, openScreenSource, registerLiveSource, routeLiveSource, stopLiveSource, subscribeSources } from '../services/liveSources'
import { FitText, richTextToPlainText } from './RichText'
import { PresentationBackground, SceneRenderer } from './OutputView'
import { browserOutputs } from '../services/browserOutput'
import { DEFAULT_PRODUCTION_OVERLAYS, DEFAULT_STAGE_LAYOUT, presentationAssetName, presentationMediaType, OutputLook, PresentationScene, ProductionOverlayState, StageDisplayLayout } from '../../../shared/presentation'
import { VideoPreloadStatus } from '../services/videoPreloader'

declare const window: any

type ScheduleItem = { id: number; cueId?: number; type: string; content: string; autoAdvanceSeconds?: number }
type MediaAsset = { id: number; path: string; type: string; name?: string }
type ArrangementSection = { id?: number; type: string; text: string; slides?: Array<{ id: number; title: string }> }
type OutputConfig = { id: number; role: string; resolution: string; active: boolean }
type OutputWindowInfo = {
  id: number
  health?: {
    status?: string
    lastStateUpdateAt?: number | null
    lastError?: string
    performance?: { framesPerSecond?: number; renderLatencyMs?: number | null; measuredAt?: number }
  }
}
type StageTimer = { mode?: 'countdown' | 'elapsed'; label?: string; startedAt?: number; expiresAt?: number }
type OutputMonitorState = {
  slideTitle?: string
  mode?: string
  scene?: PresentationScene
  look?: OutputLook
  stageLayout?: StageDisplayLayout
  stage?: {
    currentText?: string
    chords?: string
    nextText?: string
    notes?: string
    message?: string
    progress?: { current: number; total: number }
    timer?: StageTimer
  }
}
type Theme = {
  bg: string
  color: string
  backgroundImage?: string
  backgroundType?: 'image' | 'video'
  fontSize: number
  opacity?: number
  blur?: number
  gradient?: string
  fontFamily?: string
  fontWeight?: number
  textAlign?: 'left' | 'center' | 'right'
  verticalAlign?: 'top' | 'center' | 'bottom'
  textBoxWidth?: number
  textBoxHeight?: number
  textBoxX?: number
  textBoxY?: number
}

type Props = {
  schedule: ScheduleItem[]
  theme: Theme
  currentSlide: string
  liveSlide: string
  previewScene: PresentationScene | null
  liveScene: PresentationScene | null
  arrangement: ArrangementSection[]
  outputConfigs: OutputConfig[]
  paneSizes: { consoleLeft: number; consoleBottom: number }
  outputStates: Record<number, OutputMonitorState>
  lockedOutputIds: number[]
  looks: Record<number, OutputLook>
  activeOutputWindows: OutputWindowInfo[]
  videoPreloadByCue: Record<number, VideoPreloadStatus>
  dragIndex: number | null
  onDragStart: (index: number) => void
  onDrop: (index: number) => void
  onScheduleItemClick: (content: string, cueId?: number) => void
  onSetCueAutoAdvance: (cueId: number, currentSeconds: number) => void
  onArrangementSectionSelect: (section: ArrangementSection, slideId?: number) => void
  onAddScheduleItem: () => void
  onQueueSong: () => void
  onGoToEditor: () => void
  isOnAir: boolean
  presentationPaused: boolean
  onGoLive: () => void
  onClear: () => void
  onLogo: () => void
  onBlack: () => void
  onFadeToBlack: () => void
  onTogglePause: () => void
  onEndLive: () => void
  onStageMessage: () => void
  onStartStageTimer: () => void
  onStopStageTimer: () => void
  onToggleOutputLock: (outId: number) => void
  productionOverlays: ProductionOverlayState
  mediaAssets: MediaAsset[]
  onPublishOverlay: (kind: keyof ProductionOverlayState, text: string) => void
  onClearProductionOverlays: () => void
  onQuickEdit: (text: string, targetKey?: string) => void
}

const OUTPUT_IDS = [1, 2, 3]

const CONSOLE_TABS = [
  { key: 'preview', label: 'Preview' },
  { key: 'live', label: 'Live' },
  { key: 'stage', label: 'Stage Display' },
] as const

const formatType = (type: string) => type.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

const StageOutputTile: React.FC<{ state: OutputMonitorState }> = ({ state }) => {
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const layout = state.stageLayout || DEFAULT_STAGE_LAYOUT
  const timer = state.stage?.timer
  const timerSeconds = timer?.mode === 'elapsed' && timer.startedAt
    ? Math.max(0, Math.floor((now - timer.startedAt) / 1000))
    : timer?.expiresAt
      ? Math.max(0, Math.ceil((timer.expiresAt - now) / 1000))
      : null
  const clock = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const current = state.stage?.currentText || state.slideTitle || 'Waiting for stage data'
  return <div className="stage-multiview">
    <div className="stage-multiview-header">
      <strong>STAGE DISPLAY</strong>
      <span>{layout.showClock ? clock : ''}{layout.showTimer && timerSeconds !== null ? ` · ${timer?.label || (timer?.mode === 'elapsed' ? 'ELAPSED' : 'TIMER')} ${Math.floor(timerSeconds / 60)}:${String(timerSeconds % 60).padStart(2, '0')}` : ''}</span>
    </div>
    {layout.showCurrent && <div className="stage-multiview-current"><small>CURRENT</small><strong>{current}</strong></div>}
    {layout.showChords && state.stage?.chords && <div className="stage-multiview-chords"><small>CHORDS</small><strong>{state.stage.chords}</strong></div>}
    <div className="stage-multiview-columns">
      {layout.showNext && <div><small>NEXT</small><span>{state.stage?.nextText || 'No next cue'}</span></div>}
      {layout.showNotes && <div><small>NOTES</small><span>{state.stage?.notes || 'No stage notes'}</span></div>}
    </div>
    {layout.showMessage && state.stage?.message && <div className="stage-multiview-message">{state.stage.message}</div>}
  </div>
}

type ActiveCameraPreview = { id: string; deviceId: string; label: string; stream: MediaStream }

const CameraPreviewFeed: React.FC<{ input: ActiveCameraPreview; onStop: (id: string) => void }> = ({ input, onStop }) => {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  React.useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = input.stream
    return () => { if (videoRef.current) videoRef.current.srcObject = null }
  }, [input.stream])
  return <div className="camera-input-feed">
    <video ref={videoRef} autoPlay muted playsInline aria-label={`${input.label} local camera preview`} />
    <span className="camera-input-feed-label">{input.label}</span>
    <button className="camera-input-feed-stop" onClick={() => onStop(input.id)} aria-label={`Stop ${input.label}`} title={`Stop ${input.label}`}>×</button>
  </div>
}

const CameraInputTile: React.FC<{ outputIds: number[] }> = ({ outputIds }) => {
  const streamsRef = React.useRef(new Map<string, MediaStream>())
  const [activeInputs, setActiveInputs] = React.useState<ActiveCameraPreview[]>(getCameraInputs)
  const [devices, setDevices] = React.useState<Array<{ id: string; label: string }>>([])
  const [selectedDeviceId, setSelectedDeviceId] = React.useState('')
  const [defaultDeviceId, setDefaultDeviceId] = React.useState('')
  const [starting, setStarting] = React.useState(false)
  const [error, setError] = React.useState('')
  const [sources, setSources] = React.useState(getSourceSnapshot)
  const [sourceId, setSourceId] = React.useState('')
  const [routeOutput, setRouteOutput] = React.useState(String(outputIds[0] || 1))
  const [routeLayout, setRouteLayout] = React.useState<'full' | 'pip'>('full')
  const [networkUrl, setNetworkUrl] = React.useState('')
  const [screenId, setScreenId] = React.useState('')
  const [screens, setScreens] = React.useState<Array<{ id: string; name: string }>>([])
  React.useEffect(() => subscribeSources((next) => { setSources(next); setActiveInputs(getCameraInputs()) }), [])

  const refreshDevices = async (): Promise<Array<{ id: string; label: string }>> => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setError('Camera access is not available in this environment.')
      return []
    }
    try {
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput')
      const available = cameras.map((device, index) => ({ id: device.deviceId, label: device.label || `Camera ${index + 1}` }))
      setDevices(available)
      setError('')
      return available
    } catch {
      setError('Could not list camera devices.')
      return []
    }
  }

  const stopInput = (inputId: string, disconnected = false) => {
    const stream = streamsRef.current.get(inputId)
    if (stream) streamsRef.current.delete(inputId)
    stopLiveSource(inputId)
    setActiveInputs((current) => current.filter((input) => input.id !== inputId))
    if (disconnected) setError('A camera input stopped or disconnected.')
  }

  const startPreview = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera preview is not supported in this environment.')
      return
    }
    if (activeInputs.length >= 4 || starting) return
    const activeDeviceIds = new Set(activeInputs.map((input) => input.deviceId))
    const requestedDeviceId = selectedDeviceId || defaultDeviceId
    if (requestedDeviceId && activeDeviceIds.has(requestedDeviceId)) {
      setError('That camera is already in the multiview.')
      return
    }
    setStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
      })
      const track = stream.getVideoTracks()[0]
      const resolvedDeviceId = track?.getSettings().deviceId || selectedDeviceId || ''
      const inputId = track?.id || stream.id
      const cameraName = devices.find((device) => device.id === resolvedDeviceId)?.label
        || (selectedDeviceId ? 'Selected camera' : 'Default camera')
      if (resolvedDeviceId && activeDeviceIds.has(resolvedDeviceId)) {
        stream.getTracks().forEach((item) => item.stop())
        setError('That camera is already in the multiview.')
        return
      }
      const input: ActiveCameraPreview = { id: inputId, deviceId: resolvedDeviceId || inputId, label: cameraName, stream }
      streamsRef.current.set(input.id, stream)
      registerLiveSource({ id: input.id, kind: 'camera', label: cameraName, deviceId: input.deviceId }, stream)
      setActiveInputs((current) => current.some((item) => item.id === input.id) ? current : [...current, input])
      setSourceId(input.id)
      track?.addEventListener('ended', () => stopInput(input.id, true), { once: true })
      setError('')
      const refreshedDevices = await refreshDevices()
      const refreshedLabel = refreshedDevices.find((device) => device.id === input.deviceId)?.label
      if (refreshedLabel) setActiveInputs((current) => current.map((item) => item.id === input.id ? { ...item, label: refreshedLabel } : item))
      if (!selectedDeviceId && resolvedDeviceId) setDefaultDeviceId(resolvedDeviceId)
      const nextDevice = refreshedDevices.find((device) => device.id && device.id !== input.deviceId && !activeDeviceIds.has(device.id))
      setSelectedDeviceId(nextDevice?.id || '')
    } catch (cameraError) {
      const errorName = cameraError && typeof cameraError === 'object' && 'name' in cameraError ? String(cameraError.name) : ''
      setError(errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError'
        ? 'Camera access was denied. Check system privacy settings and try again.'
        : errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError'
          ? 'No camera was found.'
          : 'Camera preview could not start.')
    } finally {
      setStarting(false)
    }
  }

  React.useEffect(() => { void refreshDevices(); void listScreenSources().then(setScreens).catch(() => undefined) }, [])

  const activeDeviceIds = new Set(activeInputs.map((input) => input.deviceId))
  const defaultAlreadyActive = Boolean(defaultDeviceId && activeDeviceIds.has(defaultDeviceId))
  const selectionAlreadyActive = selectedDeviceId ? activeDeviceIds.has(selectedDeviceId) : defaultAlreadyActive
  const activeLabel = activeInputs.length ? `${activeInputs.length} / 4 previewing` : error ? 'Unavailable' : 'Stopped'

  return <div className="output-tile camera-input-tile">
    <div className="output-tile-heading"><strong>Camera Multiview</strong><span className={`output-tile-status ${activeInputs.length ? 'online' : error ? 'warning' : 'offline'}`}><span className={`connected-dot ${activeInputs.length ? 'online' : error ? 'warning' : 'offline'}`} />{activeLabel}</span></div>
    <div className={`output-tile-scene camera-input-scene ${activeInputs.length > 1 ? 'camera-input-multiview' : ''}`}>
      {activeInputs.map((input) => <CameraPreviewFeed key={input.id} input={input} onStop={stopInput} />)}
      {!activeInputs.length && <span>{starting ? 'Starting camera…' : 'Camera previews are stopped'}</span>}
    </div>
    <small className="output-tile-meta">Up to four camera previews · explicitly route a source to each output</small>
    {error && <small className="camera-input-error" role="status">{error}</small>}
    <div className="toolbar-inline output-tile-actions camera-input-actions">
      <select className="input camera-input-select" value={selectedDeviceId} disabled={starting || devices.length === 0 || activeInputs.length >= 4} aria-label="Camera device to add" onChange={(event) => setSelectedDeviceId(event.target.value)}>
        <option value="">System default camera</option>
        {devices.filter((device) => !activeDeviceIds.has(device.id)).map((device) => <option key={device.id || device.label} value={device.id}>{device.label}</option>)}
      </select>
      <button className="soft-button" onClick={() => { void refreshDevices() }} disabled={starting}>Refresh</button>
      <button className="soft-button" onClick={() => { void startPreview() }} disabled={starting || activeInputs.length >= 4 || selectionAlreadyActive}>{starting ? 'Starting…' : activeInputs.length ? 'Add input' : 'Start preview'}</button>
    </div>
    <div className="source-routing-controls">
      <div><button className="soft-button" disabled={starting || !navigator.mediaDevices?.getDisplayMedia && !(window.worship?.sources?.listScreens)} onClick={async () => { try { const source = await openScreenSource(screenId || undefined); setSourceId(source.id); setError('') } catch (error) { setError(String(error)) } }}>Share screen / window</button>{screens.length > 0 && <select aria-label="Screen to share" value={screenId} onChange={(event) => setScreenId(event.target.value)}><option value="">First available</option>{screens.map((screen) => <option key={screen.id} value={screen.id}>{screen.name}</option>)}</select>}</div>
      <div><input aria-label="Network media URL" placeholder="https://example.com/live.mp4" value={networkUrl} onChange={(event) => setNetworkUrl(event.target.value)} /><button className="soft-button" disabled={!networkUrl.trim()} onClick={() => { try { const source = addNetworkSource('Network media', networkUrl); setSourceId(source.id); setNetworkUrl(''); setError('') } catch (error) { setError(String(error)) } }}>Add network source</button></div>
      <div><select aria-label="Source to route" value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">Select source</option>{sources.sources.map((source) => <option key={source.id} value={source.id}>{source.label} · {source.kind}</option>)}</select><select aria-label="Route to output" value={routeOutput} onChange={(event) => setRouteOutput(event.target.value)}>{outputIds.map((id) => <option key={id} value={id}>Output {id}</option>)}</select><select aria-label="Source layout" value={routeLayout} onChange={(event) => setRouteLayout(event.target.value as 'full' | 'pip')}><option value="full">Full frame</option><option value="pip">Picture in picture</option></select><button className="soft-button" disabled={!sourceId} onClick={() => { try { routeLiveSource(Number(routeOutput), sourceId, routeLayout); setError('') } catch (error) { setError(String(error)) } }}>Route source</button><button className="text-button danger" disabled={!sources.routes[Number(routeOutput)]} onClick={() => routeLiveSource(Number(routeOutput), null)}>Clear route</button></div>
      <small>{Object.entries(sources.routes).map(([id, source]) => `Output ${id}: ${sources.sources.find((item) => item.id === source)?.label || source}`).join(' · ') || 'No sources routed.'}</small>
    </div>
  </div>
}

export const ConsoleWorkspace: React.FC<Props> = ({
  schedule,
  theme,
  currentSlide,
  liveSlide,
  previewScene,
  liveScene,
  arrangement,
  outputConfigs,
  paneSizes,
  outputStates,
  lockedOutputIds,
  looks,
  activeOutputWindows,
  videoPreloadByCue,
  dragIndex,
  onDragStart,
  onDrop,
  onScheduleItemClick,
  onSetCueAutoAdvance,
  onArrangementSectionSelect,
  onAddScheduleItem,
  onQueueSong,
  onGoToEditor,
  isOnAir,
  presentationPaused,
  onGoLive,
  onClear,
  onLogo,
  onBlack,
  onFadeToBlack,
  onTogglePause,
  onEndLive,
  onStageMessage,
  onStartStageTimer,
  onStopStageTimer,
  onToggleOutputLock,
  productionOverlays,
  mediaAssets,
  onPublishOverlay,
  onClearProductionOverlays,
  onQuickEdit,
}) => {
  const [outputWindowList, setOutputWindowList] = React.useState(activeOutputWindows)
  const [healthNow, setHealthNow] = React.useState(Date.now())
  const [consoleTab, setConsoleTab] = React.useState<'preview' | 'live' | 'stage'>('live')
  const liveStartedAtRef = React.useRef<number | null>(null)
  const [liveElapsed, setLiveElapsed] = React.useState(0)
  const [overlayDrafts, setOverlayDrafts] = React.useState<ProductionOverlayState>(productionOverlays)
  const [propsImageDraft, setPropsImageDraft] = React.useState(productionOverlays.propsImagePath)
  const [lowerThirdImageDraft, setLowerThirdImageDraft] = React.useState(productionOverlays.lowerThirdImagePath)
  const [announcementImageDraft, setAnnouncementImageDraft] = React.useState(productionOverlays.announcementImagePath)
  const [alertImageDraft, setAlertImageDraft] = React.useState(productionOverlays.alertImagePath)
  const activePreviewScene = previewScene?.title === currentSlide ? previewScene : null
  const quickEditTargets = sceneQuickEditTargets(activePreviewScene)
  const defaultTarget = defaultQuickEditTarget(quickEditTargets)
  const [quickEditTargetKey, setQuickEditTargetKey] = React.useState(defaultTarget?.key || '')
  const selectedQuickEditTarget = quickEditTargets.find((target) => target.key === quickEditTargetKey) || defaultTarget
  const quickEditSource = activePreviewScene ? (selectedQuickEditTarget?.kind === 'text' ? richTextToPlainText(selectedQuickEditTarget.text) : selectedQuickEditTarget?.text || '') : richTextToPlainText(currentSlide)
  const [quickEditDraft, setQuickEditDraft] = React.useState(quickEditSource)
  React.useEffect(() => setQuickEditTargetKey(defaultTarget?.key || ''), [activePreviewScene?.id, currentSlide])
  React.useEffect(() => setQuickEditDraft(quickEditSource), [quickEditSource, activePreviewScene?.id, currentSlide])
  React.useEffect(() => setPropsImageDraft(productionOverlays.propsImagePath), [productionOverlays.propsImagePath])
  React.useEffect(() => setLowerThirdImageDraft(productionOverlays.lowerThirdImagePath), [productionOverlays.lowerThirdImagePath])
  React.useEffect(() => setAnnouncementImageDraft(productionOverlays.announcementImagePath), [productionOverlays.announcementImagePath])
  React.useEffect(() => setAlertImageDraft(productionOverlays.alertImagePath), [productionOverlays.alertImagePath])
  const quickEditAvailable = !activePreviewScene || quickEditTargets.length > 0
  React.useEffect(() => setOutputWindowList(activeOutputWindows), [activeOutputWindows])
  React.useEffect(() => {
    let mounted = true
    const refreshOutputWindows = async () => {
      try {
        const list = await window?.worship?.outputs?.list?.()
        if (mounted && Array.isArray(list)) {
          setHealthNow(Date.now())
          setOutputWindowList((current) => {
            const unchanged = current.length === list.length && current.every((item, index) => {
              const next = list[index]
              return item.id === next?.id
                && item.health?.status === next?.health?.status
                && item.health?.lastStateUpdateAt === next?.health?.lastStateUpdateAt
                && item.health?.lastError === next?.health?.lastError
                && item.health?.performance?.framesPerSecond === next?.health?.performance?.framesPerSecond
                && item.health?.performance?.renderLatencyMs === next?.health?.performance?.renderLatencyMs
            })
            return unchanged ? current : list
          })
        }
      } catch {
        // The last known output list remains visible while the IPC connection recovers.
      }
    }
    void refreshOutputWindows()
    const refreshTimer = window.setInterval(() => { void refreshOutputWindows() }, 2500)
    return () => {
      mounted = false
      window.clearInterval(refreshTimer)
    }
  }, [])
  const previewStyle: React.CSSProperties = {
    backgroundColor: theme.bg,
    color: theme.color,
  }

  // Running live timer for the on-air monitor.
  React.useEffect(() => {
    if (!isOnAir) {
      liveStartedAtRef.current = null
      setLiveElapsed(0)
      return
    }
    if (liveStartedAtRef.current == null) liveStartedAtRef.current = Date.now()
    const tick = () => setLiveElapsed(Math.max(0, Math.floor((Date.now() - (liveStartedAtRef.current || Date.now())) / 1000)))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [isOnAir])

  const formatElapsed = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`
  }

  const liveHasVideo = Boolean(liveScene ? liveScene.layers.some((layer) => layer.elements.some((element) => element.type === 'video')) || presentationMediaType(liveScene.theme?.backgroundImage, liveScene.theme?.backgroundType) === 'video' : presentationMediaType(theme.backgroundImage, theme.backgroundType) === 'video')
  const sendMediaAction = (action: 'play' | 'pause' | 'stop' | 'seek', seconds?: number) => {
    try {
      if (window.worship?.outputs?.actions?.media) void window.worship.outputs.actions.media(action, seconds)
      else if (!window.worship) browserOutputs.action(`MEDIA_${action.toUpperCase()}`, undefined, seconds)
    } catch {
      // Transport is best-effort; outputs may be closed.
    }
  }

  const focusConsoleTab = (tab: 'preview' | 'live' | 'stage') => {
    setConsoleTab(tab)
    const targetId = tab === 'stage' ? 'console-output-matrix' : `monitor-${tab}`
    const element = document.getElementById(targetId)
    element?.scrollIntoView?.({ behavior: 'smooth', block: tab === 'stage' ? 'start' : 'center' })
  }

  // Left/Right walk the monitor switcher, matching the visual left-to-right order.
  const handleConsoleTabKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const currentIndex = CONSOLE_TABS.findIndex((tab) => tab.key === consoleTab)
    const offset = event.key === 'ArrowRight' ? 1 : -1
    const next = CONSOLE_TABS[(currentIndex + offset + CONSOLE_TABS.length) % CONSOLE_TABS.length]
    focusConsoleTab(next.key)
    document.getElementById(`console-tab-${next.key}`)?.focus()
  }

  const queueItems = schedule.slice(0, 4)
  const queueFallback = !queueItems.length && currentSlide
    ? [{ id: -1, type: 'Current slide', content: currentSlide }]
    : queueItems
  const output1 = outputConfigs.find((output) => output.id === 1)
  const output2 = outputConfigs.find((output) => output.id === 2)

  return (
    <div
      className="workspace-grid workspace-console"
      style={{ gridTemplateColumns: `${paneSizes.consoleLeft}px minmax(0, 1fr)` }}
    >
      <Panel className="schedule-panel">
        <div className="schedule-panel-heading">
          <div>
            <span className="panel-eyebrow">SERVICE PLAN</span>
            <h2>Order of Service</h2>
          </div>
          <span className="schedule-count">{schedule.length} items</span>
        </div>
        <div className="schedule-list">
          {schedule.length ? schedule.map((item, index) => (
            <div
              key={item.id}
              draggable
              onDragStart={() => onDragStart(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragIndex != null && dragIndex !== index) onDrop(index)
              }}
              onClick={() => onScheduleItemClick(item.content, item.cueId)}
              className={`schedule-item ${index === 0 ? 'active' : ''}`}
            >
              <span className="schedule-drag-handle" aria-hidden="true">⋮⋮</span>
              <div className="schedule-index">{String(index + 1).padStart(2, '0')}</div>
              <div className="schedule-item-copy">
                <strong>{richTextToPlainText(item.content || 'Untitled item')}</strong>
                <small>{formatType(item.type)} <span>•</span> {index === 0 ? 'Current' : index === 1 ? 'Next' : 'Upcoming'}{index === 0 && isOnAir ? ` · ${formatElapsed(liveElapsed)} on air` : ''}</small>
                {item.cueId != null && videoPreloadByCue[item.cueId] && <span className={`cue-video-preload ${videoPreloadByCue[item.cueId].state}`} title={`Upcoming video: ${videoPreloadByCue[item.cueId].state}${videoPreloadByCue[item.cueId].state === 'loading' ? ` · ${videoPreloadByCue[item.cueId].progress}% buffered` : ''}`}>
                  <span className="cue-video-preload-dot" />
                  {videoPreloadByCue[item.cueId].state === 'ready' ? 'VIDEO READY' : videoPreloadByCue[item.cueId].state === 'error' ? 'VIDEO ERROR' : `PRELOAD ${videoPreloadByCue[item.cueId].progress}%`}
                </span>}
              </div>
              {item.cueId != null && <button className={`cue-auto-advance ${item.autoAdvanceSeconds ? 'enabled' : ''}`} title={item.autoAdvanceSeconds ? `Take the next cue live ${item.autoAdvanceSeconds} seconds after this cue goes live` : 'Set a cue-specific autoplay delay'} onClick={(event) => { event.stopPropagation(); onSetCueAutoAdvance(item.cueId!, item.autoAdvanceSeconds || 0) }}>{item.autoAdvanceSeconds ? `AUTO · ${item.autoAdvanceSeconds}s` : 'AUTO · OFF'}</button>}
              {index === 0 ? <StatusBadge tone="success">CURRENT</StatusBadge> : null}
            </div>
          )) : (
            <div className="empty-schedule">
              <AppIcon name="queue" size={24} />
              <strong>No service items yet</strong>
              <span>Add the first item to build today&apos;s running order.</span>
            </div>
          )}
        </div>
        <div className="schedule-add-actions">
          <button className="soft-button full schedule-add-button" onClick={onQueueSong}>Queue selected song</button>
          <button className="soft-button full schedule-add-button" onClick={onAddScheduleItem}><AppIcon name="plus" size={15} /> Add service item</button>
        </div>
        <div className="schedule-footer-note">
          <span className="connected-dot" /> Drag to reorder · Double-click a slide to send it live · Cue autoplay runs only while live and pauses with presentation
        </div>
      </Panel>

      <section className="console-stage">
        <div className="console-stage-heading">
          <div>
            <span className="panel-eyebrow">LIVE PRODUCTION</span>
            <h1>Presentation console</h1>
          </div>
          <div className="console-heading-right">
            <div className="console-tabs" role="group" aria-label="Focus a console monitor" onKeyDown={handleConsoleTabKeys}>
              {CONSOLE_TABS.map(({ key, label }) => (
                <button
                  key={key}
                  id={`console-tab-${key}`}
                  aria-pressed={consoleTab === key}
                  aria-controls={key === 'stage' ? 'console-output-matrix' : `monitor-${key}`}
                  className={`console-tab ${consoleTab === key ? 'active' : ''}`}
                  onClick={() => focusConsoleTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="stage-heading-meta">
              <span><AppIcon name="monitor" size={14} /> Output 1 · {output1?.resolution || '1920x1080'} · {formatType(output1?.role || 'extended')}</span>
              <span><AppIcon name="clock" size={14} /> Ready</span>
            </div>
          </div>
        </div>

        <div className="monitor-grid">
          <Panel id="monitor-preview" className={`monitor preview-monitor ${consoleTab === 'preview' ? 'monitor-focused' : ''}`}>
            <div className="monitor-header">
              <div className="monitor-label-group">
                <span className="monitor-status-dot preview" />
                <div><strong>Preview</strong><small>Next on air</small></div>
              </div>
              <div className="monitor-actions">
                <span className="monitor-output-label">OUTPUT 1 · {formatType(output1?.role || 'extended')}</span>
                <button className="text-button" onClick={onGoToEditor}>Edit <AppIcon name="external" size={13} /></button>
              </div>
            </div>
            <div className="slide-frame" style={previewStyle}>
              {(!previewScene || previewScene.title !== currentSlide) && <div className="slide-overlay" />}
              <span className="frame-badge preview-badge">PREVIEW</span>
              {(!previewScene || previewScene.title !== currentSlide) && <><PresentationBackground source={theme.backgroundImage} type={theme.backgroundType} gradient={theme.gradient} opacity={theme.opacity} blur={theme.blur} /><FitText
                value={currentSlide || 'Select a slide to preview'}
                className="slide-fit"
                baseFontSize={theme.fontSize}
                fontFamily={theme.fontFamily || 'Manrope'}
                fontWeight={theme.fontWeight || 700}
                textAlign={theme.textAlign || 'center'}
                verticalAlign={theme.verticalAlign || 'center'}
                textBoxWidth={theme.textBoxWidth ?? 90}
                textBoxHeight={theme.textBoxHeight ?? 70}
                textBoxX={theme.textBoxX}
                textBoxY={theme.textBoxY}
                style={{ color: theme.color, position: 'absolute', inset: 0, zIndex: 2 }}
                aria-label="Preview slide content"
              /></>}
              {previewScene && previewScene.title === currentSlide && <SceneRenderer key={`${previewScene.id ?? 'draft'}-${previewScene.cueId ?? ''}`} scene={previewScene} look={looks[1]} showSafeAreaGuide />}
            </div>
            {arrangement.length > 0 && <div className="arrangement-strip"><span>CUE SLIDES</span>{arrangement.flatMap((section, index) => {
              const slides = section.slides?.length ? section.slides : [null]
              return slides.map((slide, slideIndex) => {
                const isActive = slide ? previewScene?.id === slide.id : currentSlide === section.text
                const label = slides.length > 1 ? `${section.type} · ${slideIndex + 1}/${slides.length}` : section.type
                return <button key={`${section.id ?? index}-${slide?.id ?? 'text'}-${slideIndex}`} className={`arrangement-chip ${isActive ? 'active' : ''}`} onClick={() => onArrangementSectionSelect(section, slide?.id)}>{label}</button>
              })
            })}</div>}
            <details className="quick-edit-panel">
              <summary><strong>Quick edit preview</strong><span>{quickEditAvailable ? 'Edit text, media sources, timer labels or the slide title' : 'This slide has no editable elements'}</span></summary>
              <div className="quick-edit-content">
                {activePreviewScene && <label className="scene-field quick-edit-target"><span>Editable field</span><select aria-label="Quick edit text element" value={selectedQuickEditTarget?.key || ''} onChange={(event) => { const target = quickEditTargets.find((item) => item.key === event.target.value); setQuickEditTargetKey(event.target.value); setQuickEditDraft(target?.kind === 'text' ? richTextToPlainText(target.text) : target?.text || '') }}>{quickEditTargets.map((target) => <option key={target.key} value={target.key}>{target.label}</option>)}</select></label>}
                <textarea aria-label="Quick edit preview text" rows={3} maxLength={5000} value={quickEditDraft} disabled={!quickEditAvailable} onChange={(event) => setQuickEditDraft(event.target.value)} />
                <div><small>Plain text edit · existing styling is retained; sources accept a file path or URL</small><button className="soft-button" disabled={!quickEditAvailable || (!activePreviewScene && !quickEditDraft.trim()) || quickEditDraft === quickEditSource} onClick={() => onQuickEdit(quickEditDraft, activePreviewScene ? selectedQuickEditTarget?.key : undefined)}>Apply to Preview</button></div>
              </div>
            </details>
          </Panel>

          <Panel id="monitor-live" className={`monitor live ${isOnAir ? 'is-on-air' : ''} ${consoleTab === 'live' ? 'monitor-focused' : ''}`}>
            <div className="monitor-header">
              <div className="monitor-label-group">
                <span className="monitor-status-dot live" />
                <div><strong>Live Output</strong><small>What the room sees</small></div>
              </div>
              <div className="monitor-actions">
                {isOnAir && <span className="live-running-timer" aria-label="Live elapsed time">{formatElapsed(liveElapsed)}</span>}
                <span className="monitor-output-label">OUTPUT 2 · {formatType(output2?.role || 'extended')}</span>
                <StatusBadge tone="live">{isOnAir ? 'ON AIR' : 'STANDBY'}</StatusBadge>
              </div>
            </div>
            <div className="slide-frame" style={previewStyle}>
              {(!liveScene || liveScene.title !== liveSlide) && <div className="slide-overlay live" />}
              <span className="frame-badge live-badge">{isOnAir ? 'LIVE' : 'STANDBY'}</span>
              {(!liveScene || liveScene.title !== liveSlide) && <><PresentationBackground source={theme.backgroundImage} type={theme.backgroundType} gradient={theme.gradient} opacity={theme.opacity} blur={theme.blur} /><FitText
                value={liveSlide || 'Nothing live yet'}
                className="slide-fit"
                baseFontSize={theme.fontSize}
                fontFamily={theme.fontFamily || 'Manrope'}
                fontWeight={theme.fontWeight || 700}
                textAlign={theme.textAlign || 'center'}
                verticalAlign={theme.verticalAlign || 'center'}
                textBoxWidth={theme.textBoxWidth ?? 90}
                textBoxHeight={theme.textBoxHeight ?? 70}
                textBoxX={theme.textBoxX}
                textBoxY={theme.textBoxY}
                style={{ color: theme.color, position: 'absolute', inset: 0, zIndex: 2 }}
                aria-label="Live slide content"
              /></>}
              {liveScene && liveScene.title === liveSlide && <SceneRenderer key={`${liveScene.id ?? 'draft'}-${liveScene.cueId ?? ''}`} scene={liveScene} look={looks[2]} />}
              {isOnAir && liveHasVideo && (
                <div className="media-transport-overlay" role="group" aria-label="Live media transport">
                  <button onClick={() => sendMediaAction('play')} title="Play">▶</button>
                  <button onClick={() => sendMediaAction('pause')} title="Pause">❚❚</button>
                  <button onClick={() => sendMediaAction('stop')} title="Stop">■</button>
                  <button onClick={() => sendMediaAction('seek', 0)} title="Restart">⟲</button>
                </div>
              )}
            </div>
          </Panel>
        </div>

        <Panel className="queue-panel">
          <div className="queue-panel-heading">
            <div><span className="panel-eyebrow">UP NEXT</span><h2>Next in Queue</h2></div>
            <span className="queue-hint">Select a card to load it into Preview</span>
          </div>
          <div className="queue-cards">
            {queueFallback.map((item, index) => (
              <button
                key={item.id}
                className={`queue-card ${index === 0 ? 'active' : ''}`}
                onClick={() => onScheduleItemClick(item.content, item.cueId)}
              >
                <span className="queue-card-number">{index + 1}</span>
                <span className="queue-card-copy">
                  <strong>{formatType(item.type)}</strong>
                  <small>{richTextToPlainText(item.content || 'Empty slide')}</small>
                </span>
                {index === 0 ? <span className="queue-selected"><AppIcon name="check" size={13} /> SELECTED</span> : <AppIcon name="chevron" size={15} className="queue-card-chevron" />}
              </button>
            ))}
            {!queueFallback.length && <div className="queue-empty">The queue will appear here as you add service items.</div>}
          </div>
        </Panel>

        <div className="live-control-bar">
          <div className="live-control-heading">
            <span className={`control-state-dot ${isOnAir ? 'live' : ''}`} />
            <div><strong>{presentationPaused ? 'Presentation paused' : isOnAir ? 'Live session active' : 'Ready to present'}</strong><small>Operator controls</small></div>
          </div>
          <div className="live-control-actions">
            <button className="control-button go-live" onClick={onGoLive}><AppIcon name="send" size={15} /> Go Live</button>
            <button className="control-button" onClick={onClear}><AppIcon name="clear" size={15} /> Clear</button>
            <button className="control-button" onClick={onLogo}><AppIcon name="logo" size={15} /> Logo</button>
            <button className="control-button" onClick={onBlack}><AppIcon name="black" size={15} /> Black Screen</button>
            <button className="control-button" onClick={onFadeToBlack}>Fade to Black</button>
            <button className={`control-button ${presentationPaused ? 'selected' : ''}`} onClick={onTogglePause}><AppIcon name="pause" size={15} /> {presentationPaused ? 'Resume' : 'Pause'}</button>
            <button className="control-button" onClick={onStageMessage}>Stage Message</button>
            <button className="control-button" onClick={onStartStageTimer}><AppIcon name="clock" size={15} /> Timer</button>
            <button className="control-button" onClick={onStopStageTimer}>Stop Timer</button>
            <button className="control-button end-live" onClick={onEndLive}><AppIcon name="stop" size={15} /> End Live</button>
          </div>
        </div>

        <Panel className="production-overlay-panel">
          <details>
            <summary>Announcements &amp; production overlays <span>Text and image overlays · output Looks control visibility</span></summary>
            <div className="production-overlay-editor">
              {([
                ['announcementText', 'Announcement banner', 'Short message shown at the top of audience outputs.'],
                ['propsText', 'Props overlay', 'Compact operator cue or speaker/segment label.'],
                ['lowerThirdText', 'Lower third', 'Name, title, or short identification along the bottom.'],
                ['alertText', 'Alert', 'High visibility message for audience outputs.'],
              ] as Array<[keyof ProductionOverlayState, string, string]>).map(([kind, label, hint]) => <div className="production-overlay-field" key={kind}>
                <label className="scene-field"><span>{label}</span><textarea rows={2} maxLength={500} value={overlayDrafts[kind]} onChange={(event) => setOverlayDrafts((current) => ({ ...current, [kind]: event.target.value }))} placeholder={hint} /></label>
                <div><button className="soft-button" disabled={!overlayDrafts[kind].trim()} onClick={() => { onPublishOverlay(kind, overlayDrafts[kind]); setOverlayDrafts((current) => ({ ...current, [kind]: current[kind].trim() })) }}>Publish</button><button className="text-button" disabled={!productionOverlays[kind]} onClick={() => { onPublishOverlay(kind, ''); setOverlayDrafts((current) => ({ ...current, [kind]: '' })) }}>Clear</button></div>
              </div>)}
              <div className="production-overlay-field production-overlay-media-field">
                <label className="scene-field"><span>Announcement image</span><select value={announcementImageDraft} onChange={(event) => setAnnouncementImageDraft(event.target.value)}><option value="">No image</option>{announcementImageDraft && !mediaAssets.some((asset) => asset.path === announcementImageDraft) && <option value={announcementImageDraft}>Current image · not in Media Library</option>}{mediaAssets.filter((asset) => asset.type === 'image').map((asset) => <option key={asset.id} value={asset.path}>{asset.name || presentationAssetName(asset.path)}</option>)}</select></label>
                <div><button className="soft-button" disabled={!announcementImageDraft || announcementImageDraft === productionOverlays.announcementImagePath} onClick={() => onPublishOverlay('announcementImagePath', announcementImageDraft)}>Publish</button><button className="text-button" disabled={!productionOverlays.announcementImagePath} onClick={() => { setAnnouncementImageDraft(''); onPublishOverlay('announcementImagePath', '') }}>Clear</button></div>
              </div>
              <div className="production-overlay-field production-overlay-media-field">
                <label className="scene-field"><span>Props image</span><select value={propsImageDraft} onChange={(event) => setPropsImageDraft(event.target.value)}><option value="">No image</option>{propsImageDraft && !mediaAssets.some((asset) => asset.path === propsImageDraft) && <option value={propsImageDraft}>Current image · not in Media Library</option>}{mediaAssets.filter((asset) => asset.type === 'image').map((asset) => <option key={asset.id} value={asset.path}>{asset.name || presentationAssetName(asset.path)}</option>)}</select></label>
                <div><button className="soft-button" disabled={!propsImageDraft || propsImageDraft === productionOverlays.propsImagePath} onClick={() => onPublishOverlay('propsImagePath', propsImageDraft)}>Publish</button><button className="text-button" disabled={!productionOverlays.propsImagePath} onClick={() => { setPropsImageDraft(''); onPublishOverlay('propsImagePath', '') }}>Clear</button></div>
              </div>
              <div className="production-overlay-field production-overlay-media-field">
                <label className="scene-field"><span>Alert image</span><select value={alertImageDraft} onChange={(event) => setAlertImageDraft(event.target.value)}><option value="">No image</option>{alertImageDraft && !mediaAssets.some((asset) => asset.path === alertImageDraft) && <option value={alertImageDraft}>Current image · not in Media Library</option>}{mediaAssets.filter((asset) => asset.type === 'image').map((asset) => <option key={asset.id} value={asset.path}>{asset.name || presentationAssetName(asset.path)}</option>)}</select></label>
                <div><button className="soft-button" disabled={!alertImageDraft || alertImageDraft === productionOverlays.alertImagePath} onClick={() => onPublishOverlay('alertImagePath', alertImageDraft)}>Publish</button><button className="text-button" disabled={!productionOverlays.alertImagePath} onClick={() => { setAlertImageDraft(''); onPublishOverlay('alertImagePath', '') }}>Clear</button></div>
              </div>
              <div className="production-overlay-field production-overlay-media-field">
                <label className="scene-field"><span>Lower-third image</span><select value={lowerThirdImageDraft} onChange={(event) => setLowerThirdImageDraft(event.target.value)}><option value="">No image</option>{lowerThirdImageDraft && !mediaAssets.some((asset) => asset.path === lowerThirdImageDraft) && <option value={lowerThirdImageDraft}>Current image · not in Media Library</option>}{mediaAssets.filter((asset) => asset.type === 'image').map((asset) => <option key={asset.id} value={asset.path}>{asset.name || presentationAssetName(asset.path)}</option>)}</select></label>
                <div><button className="soft-button" disabled={!lowerThirdImageDraft || lowerThirdImageDraft === productionOverlays.lowerThirdImagePath} onClick={() => onPublishOverlay('lowerThirdImagePath', lowerThirdImageDraft)}>Publish</button><button className="text-button" disabled={!productionOverlays.lowerThirdImagePath} onClick={() => { setLowerThirdImageDraft(''); onPublishOverlay('lowerThirdImagePath', '') }}>Clear</button></div>
              </div>
              <div className="production-overlay-footer"><small>Enable the matching Announcements, Props, Lower Thirds, or Alerts layer in each audience output Look.</small><button className="soft-button danger-ghost" disabled={Object.values(productionOverlays).every((value) => !value)} onClick={() => { setOverlayDrafts(DEFAULT_PRODUCTION_OVERLAYS); onClearProductionOverlays() }}>Clear all overlays</button></div>
            </div>
          </details>
        </Panel>

        <Panel id="console-output-matrix" className="output-preview-panel" style={{ minHeight: paneSizes.consoleBottom }}>
          <SectionHeader title="Output Preview Matrix" meta="Secondary windows" />
          <div className="output-preview-grid">
            {[...new Set([...OUTPUT_IDS, ...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => item.id)])].sort((a, b) => a - b).map((id) => {
              const state = outputStates[id] || {}
              const outputConfig = outputConfigs.find((output) => output.id === id)
              const outputWindow = outputWindowList.find((output) => output.id === id)
              const connected = Boolean(outputWindow)
              const healthStatus = outputWindow?.health?.status || (connected ? 'ready' : 'offline')
              const healthLabel = ({ loading: 'Starting', ready: 'Ready', unresponsive: 'Stalled', crashed: 'Crashed', 'load-error': 'Load error', offline: 'Unavailable' } as Record<string, string>)[healthStatus] || healthStatus
              const healthTone = healthStatus === 'ready' ? 'online' : healthStatus === 'loading' ? 'starting' : healthStatus === 'offline' ? 'offline' : 'warning'
              const lastStateUpdateAt = outputWindow?.health?.lastStateUpdateAt
              const lastStateAge = lastStateUpdateAt ? Math.max(0, Math.floor((healthNow - lastStateUpdateAt) / 1000)) : null
              const stateSyncLabel = lastStateAge === null ? 'No state update yet' : `State sent ${lastStateAge < 2 ? 'just now' : `${lastStateAge}s ago`}`
              const performance = outputWindow?.health?.performance
              const performanceLabel = performance
                ? `Render ${performance.framesPerSecond ?? '—'} FPS${performance.renderLatencyMs == null ? '' : ` · ${Math.round(performance.renderLatencyMs)} ms latency`}`
                : 'Measuring output performance…'
              const isStageOutput = isStageOutputRole(outputConfig?.role)
              const isLocked = lockedOutputIds.includes(id)
              const label = state.mode === 'black'
                ? 'BLACK'
                : state.mode === 'logo'
                ? 'Church Logo'
                : state.slideTitle || 'Idle'
              return (
                <div key={id} className="output-tile">
                  <div className="output-tile-heading"><strong>Output {id}</strong><span className="output-tile-heading-status">{isLocked && <span className="output-lock-badge">LOCKED</span>}<span className={`output-tile-status ${healthTone}`} title={outputWindow?.health?.lastError || undefined}><span className={`connected-dot ${healthTone}`} /> {healthLabel}</span></span></div>
                  <div className="output-tile-scene">
                    {isStageOutput
                      ? <StageOutputTile state={state} />
                      : state.scene ? <SceneRenderer scene={state.scene} mode={state.mode} look={state.look || looks[id]} /> : <span>{label}</span>}
                  </div>
                  <small className="output-tile-meta">{outputConfig?.resolution || '1920x1080'} · {formatType(outputConfig?.role || 'extended')}</small>
                  <small className="output-tile-health-meta" title={outputWindow?.health?.lastError || undefined}>{connected ? `${stateSyncLabel} · ${performanceLabel}` : 'Output window is closed'}</small>
                  <div className="toolbar-inline output-tile-actions">
                    <button className={`soft-button output-lock-button ${isLocked ? 'locked' : ''}`} aria-pressed={isLocked} onClick={() => onToggleOutputLock(id)}>{isLocked ? 'Unlock' : 'Lock'}</button>
                    <button className="soft-button" onClick={() => window?.worship?.outputs?.windowControl?.(id, 'show')}><AppIcon name="eye" size={13} /> Show</button>
                    <button className="soft-button" onClick={() => window?.worship?.outputs?.windowControl?.(id, 'toggle-fullscreen')}><AppIcon name="external" size={13} /> Full View</button>
                  </div>
                </div>
              )
            })}
            <CameraInputTile outputIds={[...new Set([...OUTPUT_IDS, ...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => item.id)])].sort((a, b) => a - b)} />
          </div>
        </Panel>
      </section>
    </div>
  )
}
