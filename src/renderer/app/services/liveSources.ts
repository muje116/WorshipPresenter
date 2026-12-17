import { normalizeNetworkSource, normalizeSourceComposition, normalizeGeneratedSource, GeneratedSourcePreset, RoutedSource, SourceComposition, SourceFrame, SourceAudioLevel, validSourceFrame, validSourceAudioLevel } from '../../../shared/liveSources'
import { browserOutputs } from './browserOutput'
import { audioReactiveStatus, stopAudioReactive, subscribeAudioReactive } from './audioReactive'

type LiveInput = RoutedSource & { stream?: MediaStream; video?: HTMLVideoElement; canvas?: HTMLCanvasElement }
type Snapshot = { sources: RoutedSource[]; routes: Record<number, string | null> }
const inputs = new Map<string, LiveInput>()
const routes = new Map<number, string>()
const layouts = new Map<number, 'full' | 'pip'>()
const compositions = new Map<number, SourceComposition>()
const listeners = new Set<(snapshot: Snapshot) => void>()
const frameListeners = new Set<(frame: SourceFrame) => void>()
const audioListeners = new Set<(level: SourceAudioLevel) => void>()
const latest = new Map<number, SourceFrame>()
const latestAudio = new Map<number, SourceAudioLevel>()
let timer: ReturnType<typeof setInterval> | undefined
let channel: BroadcastChannel | undefined

const publish = () => { const state = getSourceSnapshot(); listeners.forEach((listener) => listener(state)) }
const connection = () => { if (!channel && typeof BroadcastChannel !== 'undefined') { channel = new BroadcastChannel('worship-presenter-live-sources'); channel.onmessage = (event) => { if (event.data?.type === 'frame' && validSourceFrame(event.data.frame)) receiveFrame(event.data.frame); if (event.data?.type === 'audio-level' && validSourceAudioLevel(event.data.level)) receiveAudioLevel(event.data.level); if (event.data?.type === 'ready') { const frame = latest.get(Number(event.data.outputId)); if (frame) channel?.postMessage({ type: 'frame', frame }); const level = latestAudio.get(Number(event.data.outputId)); if (level) channel?.postMessage({ type: 'audio-level', level }) } } } return channel }
const receiveFrame = (frame: SourceFrame) => { latest.set(frame.outputId, frame); frameListeners.forEach((listener) => listener(frame)) }
const receiveAudioLevel = (level: SourceAudioLevel) => { latestAudio.set(level.outputId, level); audioListeners.forEach((listener) => listener(level)) }
export const getSourceSnapshot = (): Snapshot => ({ sources: Array.from(inputs.values()).map(({ stream, video, canvas, ...source }) => source), routes: Object.fromEntries(routes) })
export function subscribeSources(listener: (snapshot: Snapshot) => void): () => void { listeners.add(listener); listener(getSourceSnapshot()); return () => listeners.delete(listener) }
export function subscribeSourceFrames(outputId: number, listener: (frame: SourceFrame) => void): () => void { connection(); const next = (frame: SourceFrame) => { if (frame.outputId === outputId) listener(frame) }; frameListeners.add(next); const cached = latest.get(outputId); if (cached) listener(cached); connection()?.postMessage({ type: 'ready', outputId }); return () => frameListeners.delete(next) }
export function subscribeSourceAudioLevels(outputId: number, listener: (level: SourceAudioLevel) => void): () => void { connection(); const next = (level: SourceAudioLevel) => { if (level.outputId === outputId) listener(level) }; audioListeners.add(next); const cached = latestAudio.get(outputId); if (cached) listener(cached); connection()?.postMessage({ type: 'ready', outputId }); return () => audioListeners.delete(next) }
export function publishSourceAudioLevel(level: SourceAudioLevel): void {
  if (!validSourceAudioLevel(level)) return
  receiveAudioLevel(level)
  const native = (globalThis as any).window?.worship?.sources?.publishAudioLevel
  if (native) native(level); else connection()?.postMessage({ type: 'audio-level', level })
}
subscribeAudioReactive((status) => {
  for (const [outputId, sourceId] of routes) {
    const source = inputs.get(sourceId)
    if (source?.kind === 'generated' && source.generator?.reactive) publishSourceAudioLevel({ outputId, sourceId, level: status.level, sentAt: Date.now() })
  }
})

function stopTimerIfIdle(): void {
  if (timer && !Array.from(routes.values()).some((id) => inputs.get(id)?.video)) { clearInterval(timer); timer = undefined }
}

function startTimer(): void {
  if (timer) return
  timer = setInterval(() => {
    if (!routes.size) return
    for (const [outputId, sourceId] of routes) {
      const input = inputs.get(sourceId)
      if (!input?.video || !input.canvas || !input.video.videoWidth || input.video.readyState < 2) continue
      const context = input.canvas.getContext('2d')
      if (!context) continue
      const width = input.video.videoWidth, height = input.video.videoHeight
      const scale = Math.min(960 / width, 540 / height)
      const targetWidth = Math.round(width * scale), targetHeight = Math.round(height * scale)
      if (input.canvas.width !== targetWidth || input.canvas.height !== targetHeight) { input.canvas.width = targetWidth; input.canvas.height = targetHeight }
      try {
        context.drawImage(input.video, 0, 0, targetWidth, targetHeight)
        const data = input.canvas.toDataURL('image/jpeg', 0.65)
        const frame = { outputId, sourceId, data, sentAt: Date.now() }
        if (!validSourceFrame(frame)) continue
        if ((globalThis as any).window?.worship?.sources?.publishFrame) { receiveFrame(frame); (globalThis as any).window.worship.sources.publishFrame(frame) }
        else { receiveFrame(frame); connection()?.postMessage({ type: 'frame', frame }) }
      } catch { /* a capture can briefly be unavailable during device changes */ }
    }
  }, 100)
  if (typeof timer === 'object' && 'unref' in timer) (timer as any).unref()
}

export function registerLiveSource(source: RoutedSource, stream?: MediaStream): void {
  if (inputs.has(source.id)) return
  const input: LiveInput = { ...source, stream }
  if (stream && typeof document !== 'undefined') {
    const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream
    void Promise.resolve(video.play()).catch(() => undefined); input.video = video; input.canvas = document.createElement('canvas')
  }
  inputs.set(source.id, input); publish(); if (stream) startTimer()
}

export function unregisterLiveSource(id: string): void {
  const input = inputs.get(id)
  if (input?.video) { input.video.pause(); input.video.srcObject = null }
  inputs.delete(id)
  for (const [outputId, sourceId] of routes) if (sourceId === id) { routes.delete(outputId); layouts.delete(outputId); compositions.delete(outputId); latest.delete(outputId); latestAudio.delete(outputId); sendRoute(outputId, null) }
  if (input?.generator?.reactive && !Array.from(routes.values()).some((sourceId) => inputs.get(sourceId)?.generator?.reactive) && audioReactiveStatus().active) stopAudioReactive()
  stopTimerIfIdle(); publish()
}

function sendRoute(outputId: number, source: RoutedSource | null): void {
  if ((globalThis as any).window?.worship?.sources?.route) (globalThis as any).window.worship.sources.route(outputId, source)
  else { const current = browserOutputs.getState(outputId)?.state || { slideTitle: 'Idle', role: outputId === 3 ? 'stage' : 'audience' }; browserOutputs.setState(outputId, { ...current, routedSource: source }) }
}

export function routeLiveSource(outputId: number, sourceId: string | null, layout: 'full' | 'pip' = 'full', composition?: SourceComposition): void {
  if (!Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) throw new Error('Output ID is invalid.')
  if (sourceId && !inputs.has(sourceId)) throw new Error('This source is no longer connected.')
  if (sourceId) { if (routes.get(outputId) !== sourceId) { latest.delete(outputId); latestAudio.delete(outputId) } routes.set(outputId, sourceId); layouts.set(outputId, layout); const normalized = normalizeSourceComposition(composition); if (normalized) compositions.set(outputId, normalized); else compositions.delete(outputId) } else { routes.delete(outputId); layouts.delete(outputId); compositions.delete(outputId); latest.delete(outputId); latestAudio.delete(outputId) }
  const input = sourceId ? inputs.get(sourceId) : undefined
  const source = input ? { id: input.id, kind: input.kind, label: input.label, layout, ...(compositions.has(outputId) ? { composition: compositions.get(outputId) } : {}), ...(input.url ? { url: input.url } : {}), ...(input.generator ? { generator: input.generator } : {}) } : null
  if (source && input?.video) startTimer(); stopTimerIfIdle(); sendRoute(outputId, source); publish()
  if (source?.generator?.reactive && audioReactiveStatus().active) publishSourceAudioLevel({ outputId, sourceId: source.id, level: audioReactiveStatus().level, sentAt: Date.now() })
  if (!source?.generator?.reactive && !Array.from(routes.values()).some((id) => inputs.get(id)?.generator?.reactive) && audioReactiveStatus().active) stopAudioReactive()
}

export function addNetworkSource(label: string, rawUrl: string): RoutedSource {
  const url = normalizeNetworkSource(rawUrl)
  const source: RoutedSource = { id: `network-${url}`, kind: 'network', label: label.trim().slice(0, 120) || new URL(url).hostname, url }
  registerLiveSource(source); return source
}

export function addGeneratedSource(preset: GeneratedSourcePreset, color = '#214f9a', secondaryColor = '#8b5cf6', animate = false, speed = 8, options: { reactive?: boolean; sensitivity?: number; smoothing?: number } = {}): RoutedSource {
  const generator = normalizeGeneratedSource({ preset, color, secondaryColor, animate, speed, ...options })
  if (!generator) throw new Error('Choose a supported generated visual.')
  const id = `generated-${preset}-${generator.color}-${generator.secondaryColor}-${generator.animate ? generator.speed : 'static'}${generator.reactive ? `-audio-${generator.sensitivity ?? 1}-${generator.smoothing ?? 0.7}` : ''}`
  const label = ({ color: 'Solid color', gradient: 'Gradient', bars: 'Color bars', grid: 'Grid' } as const)[preset]
  const source: RoutedSource = { id, kind: 'generated', label, generator }
  registerLiveSource(source); return source
}

export async function listScreenSources(): Promise<Array<{ id: string; name: string }>> { const native = (globalThis as any).window?.worship?.sources?.listScreens; return native ? native() : [] }

export async function openScreenSource(selectedId?: string): Promise<RoutedSource> {
  const native = (globalThis as any).window?.worship?.sources?.listScreens
  if (native) {
    const screens = await native() as Array<{ id: string; name: string }>
    if (!screens.length) throw new Error('No screen or window is available for capture.')
    const screen = screens.find((item) => item.id === selectedId) || screens[0]
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: screen.id } } as any })
    const source: RoutedSource = { id: `screen-${screen.id}`, kind: 'screen', label: screen.name }
    registerLiveSource(source, stream); stream.getVideoTracks()[0]?.addEventListener('ended', () => { unregisterLiveSource(source.id); stream.getTracks().forEach((track) => track.stop()) }, { once: true }); return source
  }
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Screen sharing is unavailable in this environment.')
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
  const source: RoutedSource = { id: `screen-${stream.id}`, kind: 'screen', label: stream.getVideoTracks()[0]?.label || 'Shared screen' }
  registerLiveSource(source, stream); stream.getVideoTracks()[0]?.addEventListener('ended', () => { unregisterLiveSource(source.id); stream.getTracks().forEach((track) => track.stop()) }, { once: true }); return source
}

export function stopLiveSource(id: string): void { const input = inputs.get(id); input?.stream?.getTracks().forEach((track) => track.stop()); unregisterLiveSource(id) }
export function getRoutedSource(outputId: number): RoutedSource | null { const id = routes.get(outputId); const input = id ? inputs.get(id) : undefined; return input ? { id: input.id, kind: input.kind, label: input.label, layout: layouts.get(outputId) || 'full', ...(compositions.has(outputId) ? { composition: compositions.get(outputId) } : {}), ...(input.url ? { url: input.url } : {}), ...(input.generator ? { generator: input.generator } : {}) } : null }

export function getCameraInputs(): Array<{ id: string; deviceId: string; label: string; stream: MediaStream }> { return Array.from(inputs.values()).filter((input) => input.kind === 'camera' && input.stream).map((input) => ({ id: input.id, deviceId: input.deviceId || input.id, label: input.label, stream: input.stream! })) }
