import React from 'react'
import { useStore } from '../store'
import { isStageOutputRole } from '../../../shared/outputRoles'
import { GeneratedSourceConfig, RoutedSource, SourceFrame, SourceAudioLevel, audioReactiveLevel, routedSourceStyle } from '../../../shared/liveSources'
import { subscribeSourceFrames, subscribeSourceAudioLevels } from '../services/liveSources'
import { browserOutputs } from '../services/browserOutput'
import { standbyOutputState } from '../../../shared/outputState'
import { FitText, RichText, hasRichTextMarkup } from './RichText'
import { normalizeCubeLut } from '../../../shared/effects'
import { LutCanvas, LutImage, LutStatus, useCanvasMediaSource } from './LutMedia'
import { AUDIO_BUSES, AudioBus, DEFAULT_STAGE_LAYOUT, OutputAudioMix, OutputLook, OutputSlice, OutputSliceRect, PresentationElement, PresentationScene, formatPlaybackTime, presentationAssetUrl, presentationMediaType, presentationElementFillStyle, presentationElementFilter, presentationFillAnimation, presentationFillAnimationDuration, presentationFillLayerBackground, presentationFillLayers, presentationMaskClipPath, StageDisplayLayout } from '../../../shared/presentation'

type Props = {
  outId: number
  logoImage?: string
}

type State = {
  slideTitle?: string
  liveRevision?: number
  slideHtml?: string
  mode?: string
  mediaPath?: string
  mediaType?: 'image' | 'video'
  scene?: PresentationScene
  alertText?: string
  alertImagePath?: string
  announcementText?: string
  announcementImagePath?: string
  propsText?: string
  propsImagePath?: string
  lowerThirdText?: string
  lowerThirdImagePath?: string
  liveVideoLabel?: string
  routedSource?: RoutedSource | null
  role?: string
  stageLayout?: StageDisplayLayout
  look?: OutputLook
  geometry?: {
    aspectRatio?: '16:9' | '4:3' | '21:9' | 'FREE'
    overscanPercent?: number
    resolution?: string
  }
  stage?: {
    currentText?: string
    chords?: string
    nextText?: string
    notes?: string
    message?: string
    progress?: { current: number; total: number }
    timer?: { mode?: 'countdown' | 'elapsed'; label?: string; startedAt?: number; expiresAt?: number }
  }
  mediaPlayback?: {
    loop?: boolean
    muted?: boolean
    playbackRate?: number
    volume?: number
    audioBus?: AudioBus
  }
  theme?: {
    bg?: string
    color?: string
    backgroundImage?: string
    backgroundType?: 'image' | 'video'
    gradient?: string
    opacity?: number
    blur?: number
    fontSize?: number
    fontFamily?: string
    fontWeight?: number
    textAlign?: 'left' | 'center' | 'right'
    verticalAlign?: 'top' | 'center' | 'bottom'
    textBoxWidth?: number
    textBoxHeight?: number
    textBoxX?: number
    textBoxY?: number
  }
}

const toFileUrl = (input?: string): string | null => presentationAssetUrl(input) || null

const GeneratedSourceVisual: React.FC<{ config: GeneratedSourceConfig; level?: number }> = ({ config, level = 0 }) => {
  const speed = config.speed || 8
  const [smoothed, setSmoothed] = React.useState(0)
  React.useEffect(() => { if (!config.reactive) { setSmoothed(0); return } setSmoothed((previous) => audioReactiveLevel(level, previous, config.sensitivity, config.smoothing)) }, [level, config.reactive, config.sensitivity, config.smoothing])
  const base: React.CSSProperties = { position: 'absolute', inset: 0, backgroundColor: config.color }
  if (config.preset === 'gradient') Object.assign(base, { backgroundImage: `linear-gradient(135deg, ${config.color}, ${config.secondaryColor})`, backgroundSize: '200% 200%' })
  if (config.preset === 'grid') Object.assign(base, { backgroundImage: `linear-gradient(${config.secondaryColor} 1px, transparent 1px), linear-gradient(90deg, ${config.secondaryColor} 1px, transparent 1px)`, backgroundSize: '12.5% 12.5%' })
  if (config.animate && config.preset !== 'bars') Object.assign(base, { animation: `generated-source-drift ${speed}s ease-in-out infinite alternate` })
  if (config.reactive) Object.assign(base, { '--audio-scale': 1 + smoothed * 0.12, filter: `brightness(${100 + smoothed * 65}%)` })
  return <div data-testid="generated-source" data-preset={config.preset} data-audio-level={config.reactive ? Math.round(smoothed * 100) : undefined} className={config.reactive ? 'generated-source-reactive' : undefined} style={base}>{config.preset === 'bars' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', height: '100%', alignItems: 'end' }}>{['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'].map((color, index) => <span key={color} style={{ background: color, height: config.reactive ? `${65 + smoothed * (25 + (index % 3) * 5)}%` : '100%' }} />)}</div>}</div>
}

export const RoutedSourcePreview: React.FC<{ source: RoutedSource; outputId: number; frame?: SourceFrame | null; audioLevel?: SourceAudioLevel | null; positioned?: boolean }> = ({ source, outputId, frame, audioLevel, positioned = true }) => {
  const [localFrame, setLocalFrame] = React.useState<SourceFrame | null>(frame || null)
  const [localAudio, setLocalAudio] = React.useState<SourceAudioLevel | null>(audioLevel || null)
  React.useEffect(() => { if (frame) setLocalFrame(frame) }, [frame])
  React.useEffect(() => { if (audioLevel) setLocalAudio(audioLevel) }, [audioLevel])
  React.useEffect(() => subscribeSourceFrames(outputId, setLocalFrame), [outputId])
  React.useEffect(() => subscribeSourceAudioLevels(outputId, setLocalAudio), [outputId])
  const matching = localFrame?.outputId === outputId && localFrame.sourceId === source.id
  const matchingAudio = localAudio?.outputId === outputId && localAudio.sourceId === source.id ? localAudio.level : 0
  const fit = source.composition?.fit || 'contain'
  const geometry = routedSourceStyle(source)
  return <div className={`routed-source ${source.layout === 'pip' ? 'pip' : 'full'}`} aria-label={`${source.label} routed source`} style={{ position: 'absolute', ...(positioned ? geometry : { inset: 0, zIndex: 1 }), overflow: 'hidden', borderRadius: source.layout === 'pip' ? 12 : 0, background: '#0b1220', pointerEvents: 'none' }}>
    {source.kind === 'generated' && source.generator ? <GeneratedSourceVisual key={source.id} config={source.generator} level={matchingAudio} /> : source.kind === 'network' && source.url ? <video src={source.url} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: fit }} onError={(event) => { event.currentTarget.dataset.failed = 'true' }} /> : matching ? <img src={localFrame!.data} alt={source.label} style={{ width: '100%', height: '100%', objectFit: fit }} /> : <span style={{ color: '#c6d4ef', position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 'clamp(10px, 2vw, 24px)' }}>Waiting for {source.label}…</span>}
  </div>
}

export const PresentationBackground: React.FC<{ source?: string; type?: unknown; gradient?: string; opacity?: number; blur?: number; style?: React.CSSProperties; video?: boolean; poster?: string }> = ({ source, type, gradient, opacity = 100, blur = 0, style, video = true, poster }) => {
  const url = toFileUrl(source)
  const mediaType = presentationMediaType(source, type) || 'image'
  const common: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: Math.max(0, Math.min(100, opacity)) / 100, filter: blur > 0 ? `blur(${blur}px)` : undefined, pointerEvents: 'none', ...style }
  if (!url) return gradient ? <div aria-hidden="true" style={{ ...common, background: gradient }} /> : null
  if (mediaType === 'video' && video) return <video data-testid="presentation-background-video" src={url} poster={toFileUrl(poster) || undefined} autoPlay loop muted playsInline style={common} />
  if (mediaType === 'video') return <video data-testid="presentation-background-video" src={url} poster={toFileUrl(poster) || undefined} muted playsInline preload="metadata" style={common} />
  return <img data-testid="presentation-background-image" src={url} alt="" style={common} />
}

const elementText = (element: PresentationElement) => String(element.content.text ?? '')
const elementString = (element: PresentationElement, name: string, fallback = '') => String(element.content[name] ?? fallback)
const elementNumber = (element: PresentationElement, name: string, fallback: number) => Number(element.content[name] ?? fallback)
const normalizeAudioGain = (value: number | undefined, fallback = 1) => Number.isFinite(value) ? Math.max(0, Math.min(1, value as number)) : fallback
const outputAudioGain = (mix: OutputAudioMix | undefined, bus: unknown) => {
  const busName = typeof bus === 'string' && AUDIO_BUSES.includes(bus as AudioBus) ? bus as AudioBus : 'program'
  return (mix?.enabled === false ? 0 : normalizeAudioGain(mix?.masterVolume)) * normalizeAudioGain(mix?.buses?.[busName])
}
export const DynamicText: React.FC<{ value: string }> = ({ value }) => {
  const needsRefresh = /\{\{\s*(clock|date|datetime)\s*\}\}/i.test(value)
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!needsRefresh) return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [needsRefresh])
  const date = new Date(now)
  const rendered = value.replace(/\{\{\s*(clock|date|datetime)\s*\}\}/gi, (_match, token: string) => {
    if (token.toLowerCase() === 'clock') return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    if (token.toLowerCase() === 'date') return date.toLocaleDateString()
    return date.toLocaleString()
  })
  return hasRichTextMarkup(rendered) ? <RichText value={rendered} /> : <>{rendered}</>
}

export const SceneVideoElement: React.FC<{ element: PresentationElement; style: React.CSSProperties; audioGain?: number }> = ({ element, style, audioGain = 1 }) => {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const source = elementString(element, 'src')
  const normalizedLut = React.useMemo(() => normalizeCubeLut(element.content.lut), [element.content.lut])
  const [lutStatus, setLutStatus] = React.useState<LutStatus>('idle')
  const lutFailed = lutStatus === 'error'
  const { url: canvasUrl, error: canvasError, pending: canvasPending } = useCanvasMediaSource(toFileUrl(source) || source, Boolean(normalizedLut))
  React.useLayoutEffect(() => { setLutStatus('idle') }, [source, element.content.lut])
  const configuredStart = elementNumber(element, 'startAtSeconds', 0)
  const configuredEnd = elementNumber(element, 'endAtSeconds', 0)
  const configuredRate = elementNumber(element, 'playbackRate', 1)
  const configuredVolume = elementNumber(element, 'volume', 1)
  const configuredFadeIn = elementNumber(element, 'fadeInMs', 0)
  const configuredFadeOut = elementNumber(element, 'fadeOutMs', 0)
  const countdownMode = elementString(element, 'countdownMode', 'off')
  const countdownPosition = elementString(element, 'countdownPosition', 'bottom-right')
  const startAt = Number.isFinite(configuredStart) ? Math.max(0, configuredStart) : 0
  const endAt = Number.isFinite(configuredEnd) ? Math.max(0, configuredEnd) : 0
  const playbackRate = Number.isFinite(configuredRate) ? Math.max(0.25, Math.min(4, configuredRate)) : 1
  const volume = Number.isFinite(configuredVolume) ? Math.max(0, Math.min(1, configuredVolume)) : 1
  const mixedVolume = volume * normalizeAudioGain(audioGain)
  const fadeInMs = Number.isFinite(configuredFadeIn) ? Math.max(0, Math.min(30_000, configuredFadeIn)) : 0
  const fadeOutMs = Number.isFinite(configuredFadeOut) ? Math.max(0, Math.min(30_000, configuredFadeOut)) : 0
  const loop = element.content.loop !== false
  const muted = element.content.muted !== false
  const hasMarkers = startAt > 0 || endAt > 0
  const fadeFrameRef = React.useRef<number | null>(null)
  const fadeTargetRef = React.useRef<number | null>(null)
  const fadeOutTriggeredRef = React.useRef(false)
  const fadeStartedRef = React.useRef(false)
  const [remainingSeconds, setRemainingSeconds] = React.useState<number | null>(null)

  const updateRemainingTime = (video: HTMLVideoElement) => {
    if (countdownMode !== 'remaining' || !Number.isFinite(video.duration)) {
      setRemainingSeconds(null)
      return
    }
    const markedEnd = endAt > startAt ? Math.min(endAt, video.duration) : video.duration
    if (markedEnd <= startAt) {
      setRemainingSeconds(0)
      return
    }
    const mediaSeconds = Math.max(0, markedEnd - Math.max(startAt, video.currentTime))
    setRemainingSeconds(Math.ceil(mediaSeconds / playbackRate))
  }

  const fadeVolumeTo = (video: HTMLVideoElement, target: number, durationMs: number) => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
    if (durationMs <= 0) {
      video.volume = target
      fadeFrameRef.current = null
      fadeTargetRef.current = null
      return
    }
    fadeTargetRef.current = target
    const startVolume = video.volume
    const startedAt = performance.now()
    const animate = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs))
      video.volume = startVolume + (target - startVolume) * progress
      if (progress < 1) fadeFrameRef.current = window.requestAnimationFrame(animate)
      else {
        fadeFrameRef.current = null
        fadeTargetRef.current = null
      }
    }
    fadeFrameRef.current = window.requestAnimationFrame(animate)
  }

  const seekToStart = (video: HTMLVideoElement, fade = false) => {
    const duration = Number.isFinite(video.duration) ? video.duration : startAt
    video.currentTime = Math.min(startAt, Math.max(0, duration - 0.05))
    video.playbackRate = playbackRate
    fadeStartedRef.current = true
    fadeOutTriggeredRef.current = false
    video.volume = fadeInMs > 0 && fade ? 0 : mixedVolume
    if (fadeInMs > 0 && fade) fadeVolumeTo(video, mixedVolume, fadeInMs)
  }

  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.playbackRate = playbackRate
  }, [playbackRate])

  React.useLayoutEffect(() => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
    fadeFrameRef.current = null
    fadeTargetRef.current = null
    fadeStartedRef.current = false
    if (videoRef.current) videoRef.current.volume = fadeInMs > 0 ? 0 : mixedVolume
  }, [source])

  React.useLayoutEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (fadeFrameRef.current !== null && fadeTargetRef.current !== null) {
      fadeVolumeTo(video, fadeTargetRef.current === 0 ? 0 : mixedVolume, 180)
      return
    }
    video.volume = fadeInMs > 0 && !fadeStartedRef.current ? 0 : mixedVolume
  }, [mixedVolume, fadeInMs])

  React.useEffect(() => {
    const video = videoRef.current
    if (video && video.readyState >= 1) {
      seekToStart(video, true)
      updateRemainingTime(video)
    }
  }, [source, startAt])

  React.useEffect(() => {
    if (videoRef.current) updateRemainingTime(videoRef.current)
  }, [countdownMode, startAt, endAt, playbackRate])

  React.useEffect(() => () => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
  }, [])

  const handleTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    updateRemainingTime(video)
    if (!Number.isFinite(video.duration)) return
    const markedEnd = endAt > startAt ? Math.min(endAt, video.duration) : video.duration
    const fadeOutEligible = fadeOutMs > 0 && (!loop || hasMarkers)
    if (fadeOutEligible && !fadeOutTriggeredRef.current && video.currentTime >= markedEnd - fadeOutMs / 1000) {
      fadeOutTriggeredRef.current = true
      fadeVolumeTo(video, 0, fadeOutMs)
    }
    if (!hasMarkers || markedEnd <= startAt || video.currentTime + 0.05 < markedEnd) return
    if (!loop) {
      video.pause()
      return
    }
    seekToStart(video, true)
    void video.play().catch(() => undefined)
  }

  const countdownAnchor: React.CSSProperties = {
    ...(countdownPosition.startsWith('top') ? { top: '4%' } : { bottom: '4%' }),
    ...(countdownPosition.endsWith('left') ? { left: '4%' } : { right: '4%' }),
  }
  const { filter: mediaFilter, ...wrapperStyle } = style
  const failed = lutFailed || Boolean(canvasError)
  const cors = normalizedLut && !failed && /^https?:/i.test(canvasUrl) ? 'anonymous' : undefined
  const mediaKey = `${canvasUrl}-${cors || 'direct'}`

  return <div data-lut-status={normalizedLut ? failed ? 'error' : lutStatus : undefined} title={normalizedLut && failed ? '3D LUT unavailable; showing original media. Use a local asset or a CORS-enabled URL.' : undefined} style={{ ...wrapperStyle, position: style.position === 'absolute' ? 'absolute' : 'relative' }}>
    <video
      ref={videoRef}
      key={mediaKey}
      src={canvasPending ? undefined : canvasUrl}
      crossOrigin={cors}
      onError={() => { if (normalizedLut && !failed) setLutStatus('error') }}
      poster={toFileUrl(elementString(element, 'poster')) || undefined}
      autoPlay
      loop={loop && !hasMarkers && fadeOutMs === 0}
      muted={muted}
      playsInline
      onLoadedMetadata={(event) => {
        seekToStart(event.currentTarget, true)
        updateRemainingTime(event.currentTarget)
      }}
      onTimeUpdate={handleTimeUpdate}
      onSeeked={(event) => updateRemainingTime(event.currentTarget)}
      onEnded={(event) => {
        updateRemainingTime(event.currentTarget)
        if (loop && !hasMarkers && fadeOutMs > 0) {
          seekToStart(event.currentTarget, true)
          void event.currentTarget.play().catch(() => undefined)
        }
      }}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: mediaFilter, opacity: normalizedLut && lutStatus === 'ready' && !failed ? 0 : 1, objectFit: elementString(element, 'fit', 'cover') as React.CSSProperties['objectFit'] }}
    />
    {normalizedLut && !failed && <LutCanvas media={videoRef} mediaKey={mediaKey} lut={normalizedLut} strength={elementNumber(element, 'lutStrength', 100)} style={{ objectFit: elementString(element, 'fit', 'cover') as React.CSSProperties['objectFit'], filter: mediaFilter, opacity: lutStatus === 'ready' ? 1 : 0 }} onStatus={setLutStatus} />}
    {countdownMode === 'remaining' && remainingSeconds !== null && <div
      aria-label={`Video time remaining ${formatPlaybackTime(remainingSeconds)}`}
      style={{ position: 'absolute', zIndex: 2, ...countdownAnchor, padding: '0.3em 0.55em', borderRadius: '0.25em', color: '#fff', background: 'rgba(0,0,0,0.72)', fontFamily: 'Manrope, sans-serif', fontSize: 'clamp(12px, 3vmin, 36px)', lineHeight: 1.15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', textShadow: '0 1px 3px rgba(0,0,0,.8)', pointerEvents: 'none' }}
    >{formatPlaybackTime(remainingSeconds)}</div>}
  </div>
}

const SceneFillLayerOverlays: React.FC<{ content: Record<string, unknown> }> = ({ content }) => <>
  {presentationFillLayers(content).map((layer, index) => <div
    key={`fill-layer-${index}`}
    aria-hidden="true"
    style={{ position: 'absolute', inset: 0, background: presentationFillLayerBackground(layer), opacity: layer.opacity, mixBlendMode: layer.blendMode as React.CSSProperties['mixBlendMode'], pointerEvents: 'none' }}
  />)}
</>

export const SceneShapeFill: React.FC<{ content: Record<string, unknown> }> = ({ content }) => {
  const animation = presentationFillAnimation(content)
  const duration = presentationFillAnimationDuration(content)
  const animationName = animation === 'pulse' ? 'presentationFillPulse' : animation === 'hue' ? 'presentationFillHue' : undefined
  return <div
    className={`scene-fill-stack scene-fill-stack-${animation}`}
    aria-hidden="true"
    style={{ position: 'absolute', inset: 0, isolation: 'isolate', pointerEvents: 'none', ...presentationElementFillStyle(content), animation: animationName ? `${animationName} ${duration}s ease-in-out infinite` : undefined }}
  >
    <SceneFillLayerOverlays content={content} />
    {animation === 'drift' && <div className="scene-fill-drift" style={{ animationDuration: `${duration}s` }} />}
  </div>
}

const ProductionOverlayLayers: React.FC<{ state: State; look?: OutputLook }> = ({ state, look }) => {
  const visibleLayers = new Set(look?.layers || ['background', 'media', 'slide_content'])
  const announcement = visibleLayers.has('announcements') ? state.announcementText?.trim() : ''
  const announcementImage = visibleLayers.has('announcements') ? state.announcementImagePath?.trim() : ''
  const props = visibleLayers.has('props_overlays') ? state.propsText?.trim() : ''
  const propsImage = visibleLayers.has('props_overlays') ? state.propsImagePath?.trim() : ''
  const lowerThird = visibleLayers.has('lower_thirds') ? state.lowerThirdText?.trim() : ''
  const lowerThirdImage = visibleLayers.has('lower_thirds') ? state.lowerThirdImagePath?.trim() : ''
  const alert = visibleLayers.has('alerts') ? state.alertText?.trim() : ''
  const alertImage = visibleLayers.has('alerts') ? state.alertImagePath?.trim() : ''
  if (state.mode === 'black' || state.mode === 'logo' || !(announcement || announcementImage || props || propsImage || lowerThird || lowerThirdImage || alert || alertImage)) return null
  return <div aria-label="Production overlays" style={{ position: 'absolute', inset: 0, zIndex: 12, pointerEvents: 'none', fontFamily: 'Manrope, sans-serif', color: '#fff' }}>
    {(announcement || announcementImage) && <div role="status" style={{ position: 'absolute', top: '3%', left: '50%', transform: 'translateX(-50%)', maxWidth: '88%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.65em', padding: '0.55em 1.2em', borderRadius: 999, background: 'rgba(12,18,32,.9)', border: '1px solid rgba(187,195,255,.34)', boxShadow: '0 6px 24px rgba(0,0,0,.3)', textAlign: 'center', fontSize: 'clamp(14px, 2.5vw, 34px)', fontWeight: 700, lineHeight: 1.25, whiteSpace: 'pre-wrap' }}>{announcementImage && <img src={toFileUrl(announcementImage) || announcementImage} alt="" style={{ width: 'clamp(24px, 4vw, 58px)', height: 'clamp(24px, 4vw, 58px)', flexShrink: 0, objectFit: 'contain' }} />}{announcement && <span>{announcement}</span>}</div>}
    {props && <div role="note" style={{ position: 'absolute', top: announcement ? '12%' : '4%', left: '2%', maxWidth: '38%', padding: '0.65em 0.9em', borderRadius: 9, background: 'rgba(19,27,46,.9)', border: '1px solid rgba(187,195,255,.24)', boxShadow: '0 8px 24px rgba(0,0,0,.3)', fontSize: 'clamp(13px, 1.8vw, 25px)', lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{props}</div>}
    {propsImage && <div aria-label="Props image" style={{ position: 'absolute', right: '4%', bottom: lowerThird ? '22%' : '5%', width: 'min(30vw, 520px)', height: 'min(28vh, 300px)', padding: 8, borderRadius: 10, background: 'rgba(8,14,24,.82)', border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 10px 30px rgba(0,0,0,.38)' }}><img src={toFileUrl(propsImage) || propsImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>}
    {(lowerThird || lowerThirdImage) && <div style={{ position: 'absolute', left: '4%', right: '4%', bottom: '5%', display: 'flex', alignItems: 'center', gap: 'clamp(10px, 1.5vw, 24px)', padding: '0.6em 1em', borderRadius: 8, background: 'linear-gradient(90deg, rgba(7,12,22,.94), rgba(7,12,22,.68))', borderLeft: '5px solid #9aaaff', boxShadow: '0 8px 24px rgba(0,0,0,.34)', fontSize: 'clamp(17px, 3vw, 42px)', fontWeight: 700, lineHeight: 1.25, whiteSpace: 'pre-wrap' }}>{lowerThirdImage && <img src={toFileUrl(lowerThirdImage) || lowerThirdImage} alt="" style={{ width: 'clamp(42px, 6vw, 96px)', aspectRatio: '1', flexShrink: 0, borderRadius: 8, objectFit: 'cover', background: 'rgba(255,255,255,.08)' }} />}{lowerThird && <span>{lowerThird}</span>}</div>}
    {(alert || alertImage) && <div role="alert" style={{ position: 'absolute', top: '3%', right: '3%', maxWidth: '38%', display: 'flex', alignItems: 'center', gap: '0.65em', padding: '0.75em 1em', borderRadius: 9, background: 'linear-gradient(180deg, rgba(229,72,77,.97), rgba(170,26,32,.97))', boxShadow: '0 10px 28px rgba(0,0,0,.38)', border: '1px solid rgba(255,255,255,.2)', fontSize: 'clamp(15px, 2.4vw, 34px)', fontWeight: 800, lineHeight: 1.3, whiteSpace: 'pre-wrap' }}>{alertImage && <img src={toFileUrl(alertImage) || alertImage} alt="" style={{ width: 'clamp(30px, 4.5vw, 64px)', height: 'clamp(30px, 4.5vw, 64px)', flexShrink: 0, objectFit: 'contain' }} />}{alert && <span>{alert}</span>}</div>}
  </div>
}

const SceneAudioElement: React.FC<{ element: PresentationElement; style: React.CSSProperties; audioGain?: number }> = ({ element, style, audioGain = 1 }) => {
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  const fadeFrameRef = React.useRef<number | null>(null)
  const fadeTargetRef = React.useRef<number | null>(null)
  const fadeOutTriggeredRef = React.useRef(false)
  const fadeStartedRef = React.useRef(false)
  const source = elementString(element, 'src')
  const configuredVolume = elementNumber(element, 'volume', 1)
  const configuredFadeIn = elementNumber(element, 'fadeInMs', 0)
  const configuredFadeOut = elementNumber(element, 'fadeOutMs', 0)
  const volume = Number.isFinite(configuredVolume) ? Math.max(0, Math.min(1, configuredVolume)) : 1
  const mixedVolume = volume * normalizeAudioGain(audioGain)
  const fadeInMs = Number.isFinite(configuredFadeIn) ? Math.max(0, Math.min(30_000, configuredFadeIn)) : 0
  const fadeOutMs = Number.isFinite(configuredFadeOut) ? Math.max(0, Math.min(30_000, configuredFadeOut)) : 0
  const loop = element.content.loop === true
  const muted = element.content.muted === true

  const fadeVolumeTo = (audio: HTMLAudioElement, target: number, durationMs: number) => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
    if (durationMs <= 0) {
      audio.volume = target
      fadeFrameRef.current = null
      fadeTargetRef.current = null
      return
    }
    fadeTargetRef.current = target
    const startVolume = audio.volume
    const startedAt = performance.now()
    const animate = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs))
      audio.volume = startVolume + (target - startVolume) * progress
      if (progress < 1) fadeFrameRef.current = window.requestAnimationFrame(animate)
      else {
        fadeFrameRef.current = null
        fadeTargetRef.current = null
      }
    }
    fadeFrameRef.current = window.requestAnimationFrame(animate)
  }

  const startTrack = (audio: HTMLAudioElement) => {
    fadeStartedRef.current = true
    fadeOutTriggeredRef.current = false
    audio.currentTime = 0
    audio.volume = fadeInMs > 0 ? 0 : mixedVolume
    if (fadeInMs > 0) fadeVolumeTo(audio, mixedVolume, fadeInMs)
  }

  React.useLayoutEffect(() => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
    fadeFrameRef.current = null
    fadeTargetRef.current = null
    fadeStartedRef.current = false
    if (audioRef.current) audioRef.current.volume = fadeInMs > 0 ? 0 : mixedVolume
  }, [source])
  React.useEffect(() => {
    const audio = audioRef.current
    if (audio && element.content.slideTrigger === 'pause') audio.pause()
  }, [element.content.slideTrigger, source])

  React.useLayoutEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (fadeFrameRef.current !== null && fadeTargetRef.current !== null) {
      fadeVolumeTo(audio, fadeTargetRef.current === 0 ? 0 : mixedVolume, 180)
      return
    }
    audio.volume = fadeInMs > 0 && !fadeStartedRef.current ? 0 : mixedVolume
  }, [mixedVolume, fadeInMs])

  React.useEffect(() => () => {
    if (fadeFrameRef.current !== null) window.cancelAnimationFrame(fadeFrameRef.current)
  }, [])

  return <audio
    ref={audioRef}
    key={source}
    src={toFileUrl(source) || source}
    autoPlay={element.content.slideTrigger !== 'manual' && element.content.slideTrigger !== 'pause'}
    loop={loop && fadeOutMs === 0}
    muted={muted}
    controls={element.content.controls === true}
    onLoadedMetadata={(event) => startTrack(event.currentTarget)}
    onTimeUpdate={(event) => {
      const audio = event.currentTarget
      if (loop || fadeOutMs <= 0 || !Number.isFinite(audio.duration) || fadeOutTriggeredRef.current) return
      if (audio.currentTime >= audio.duration - fadeOutMs / 1000) {
        fadeOutTriggeredRef.current = true
        fadeVolumeTo(audio, 0, fadeOutMs)
      }
    }}
    onEnded={(event) => {
      if (loop && fadeOutMs > 0) {
        startTrack(event.currentTarget)
        void event.currentTarget.play().catch(() => undefined)
      }
    }}
    style={style}
  />
}

const LiveTimerElement: React.FC<{ element: PresentationElement }> = ({ element }) => {
  const startedAt = React.useRef(Date.now())
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [])
  const mode = elementString(element, 'mode', 'countdown')
  const seconds = mode === 'clock'
    ? null
    : mode === 'elapsed'
      ? Math.max(0, Math.floor((now - startedAt.current) / 1000))
      : Math.max(0, Math.ceil(elementNumber(element, 'durationSeconds', 300) - (now - startedAt.current) / 1000))
  return <>{seconds == null ? new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</>
}

const SceneCanvas: React.FC<{
  scene: PresentationScene
  look?: OutputLook
  background: string
  backgroundImage: string | null
  style: React.CSSProperties
  scaleX?: number
  scaleY?: number
  playAudio?: boolean
  audioMix?: OutputAudioMix
  sourceBehind?: boolean
}> = ({ scene, look, background, backgroundImage, style, scaleX = 1, scaleY = 1, playAudio = false, audioMix, sourceBehind = false }) => {
  const canvas = scene.canvas || { width: 1920, height: 1080 }
  const layerNames = new Set(['background', 'media', 'slide_content', 'props_overlays', 'announcements', 'lower_thirds', 'live_video', 'alerts'])
  const elementCategory = (layerName: string, type: string) => {
    const normalizedName = layerName.trim().toLowerCase().replace(/[\s-]+/g, '_')
    if (layerNames.has(normalizedName)) return normalizedName
    if (type === 'image' || type === 'video' || type === 'audio') return 'media'
    if (type === 'overlay') return 'props_overlays'
    return 'slide_content'
  }
  const showBackgroundImage = !sourceBehind && (!look?.layers || look.layers.includes('background'))
  const theme = scene.theme || {}
  return <div style={{ ...style, background }}>
    {showBackgroundImage && <PresentationBackground source={backgroundImage || undefined} type={theme.backgroundType} gradient={typeof theme.gradient === 'string' ? theme.gradient : undefined} opacity={typeof theme.opacity === 'number' ? theme.opacity : 100} blur={typeof theme.blur === 'number' ? theme.blur : 0} poster={typeof theme.poster === 'string' ? theme.poster : undefined} />}
    {scene.layers.map((layer, layerIndex) => layer.visible && (!look?.sceneLayers || look.sceneLayers.includes(layer.name)) ? <div key={layer.id ?? layerIndex} style={{ position: 'absolute', inset: 0, opacity: layer.opacity, mixBlendMode: layer.blendMode as React.CSSProperties['mixBlendMode'] }}>
      {layer.elements.map((element, elementIndex) => {
        if (!element.visible || (element.type === 'audio' && !playAudio) || (look?.layers && !look.layers.includes(elementCategory(layer.name, element.type)))) return null
        const elementAudioGain = playAudio ? outputAudioGain(audioMix, element.content.audioBus) : 0
        const base: React.CSSProperties = {
          position: 'absolute',
          left: `${element.x / canvas.width * 100}%`,
          top: `${element.y / canvas.height * 100}%`,
          width: `${element.width / canvas.width * 100}%`,
          height: `${element.height / canvas.height * 100}%`,
          transform: `rotate(${element.rotation}deg)`,
          opacity: element.opacity,
          overflow: 'hidden',
          clipPath: presentationMaskClipPath(element.content.mask, element.content),
          filter: presentationElementFilter(element.content),
          boxSizing: 'border-box',
        }
        const source = toFileUrl(elementString(element, 'src'))
        const fit = elementString(element, 'fit', 'cover') as React.CSSProperties['objectFit']
        const fontSize = elementNumber(element, 'fontSize', element.type === 'timer' ? 112 : 64)
        const mappedFontSize = `min(${fontSize / canvas.height * 100 * scaleY}vh, ${fontSize / canvas.width * 100 * scaleX}vw)`
        if (element.type === 'timer') return <div key={element.id ?? elementIndex} style={{ ...base, display: 'grid', placeItems: 'center', color: elementString(element, 'color', '#fff'), fontFamily: elementString(element, 'fontFamily', 'Manrope'), fontSize: mappedFontSize, fontWeight: elementNumber(element, 'fontWeight', 700), fontVariantNumeric: 'tabular-nums', textShadow: '0 2px 8px rgba(0,0,0,.55)' }}><LiveTimerElement element={element} /></div>
        if (element.type === 'image' && source) return <LutImage key={element.id ?? elementIndex} source={source} alt={elementString(element, 'alt')} style={{ ...base, objectFit: fit }} lut={element.content.lut} strength={elementNumber(element, 'lutStrength', 100)} />
        if (element.type === 'video' && source) return <SceneVideoElement key={element.id ?? elementIndex} element={element} style={base} audioGain={elementAudioGain} />
        if (element.type === 'audio' && source) return <SceneAudioElement key={element.id ?? elementIndex} element={element} style={base} audioGain={elementAudioGain} />
        if (element.type === 'shape') return <div key={element.id ?? elementIndex} style={{ ...base, borderRadius: elementNumber(element, 'borderRadius', 0) }}><SceneShapeFill content={element.content} /></div>
        const textStyle: React.CSSProperties = { ...base, display: 'flex', alignItems: 'center', justifyContent: elementString(element, 'align', 'center') === 'left' ? 'flex-start' : elementString(element, 'align', 'center') === 'right' ? 'flex-end' : 'center', color: elementString(element, 'color', '#fff'), fontFamily: elementString(element, 'fontFamily', 'Manrope'), fontSize: mappedFontSize, fontWeight: elementNumber(element, 'fontWeight', 700), textAlign: elementString(element, 'align', 'center') as React.CSSProperties['textAlign'], lineHeight: 1.18, textShadow: '0 2px 8px rgba(0,0,0,.55)', whiteSpace: 'pre-wrap' }
        if (element.content.fitText === true) {
          const { fontSize: _size, ...fitStyle } = textStyle
          return <FitText key={element.id ?? elementIndex} value={elementText(element)} baseFontSize={fontSize} minFontSize={12} fontFamily={elementString(element, 'fontFamily', 'Manrope')} fontWeight={elementNumber(element, 'fontWeight', 700)} textAlign={elementString(element, 'align', 'center') as 'left' | 'center' | 'right'} verticalAlign={elementString(element, 'verticalAlign', 'center') as 'top' | 'center' | 'bottom'} textBoxWidth={100} textBoxHeight={100} style={fitStyle} sceneElement={element} />
        }
        return <div key={element.id ?? elementIndex} style={textStyle}><DynamicText value={elementText(element)} /></div>
      })}
    </div> : null)}
  </div>
}

const normalizeSliceRect = (rect?: OutputSliceRect): OutputSliceRect => {
  const x = Number.isFinite(rect?.x) ? Math.max(0, Math.min(99, rect!.x)) : 0
  const y = Number.isFinite(rect?.y) ? Math.max(0, Math.min(99, rect!.y)) : 0
  const maxWidth = 100 - x
  const maxHeight = 100 - y
  const width = Number.isFinite(rect?.width) ? Math.max(1, Math.min(maxWidth, rect!.width)) : maxWidth
  const height = Number.isFinite(rect?.height) ? Math.max(1, Math.min(maxHeight, rect!.height)) : maxHeight
  return { x, y, width, height }
}

const normalizeOutputSlice = (slice: OutputSlice, index: number) => ({
  id: slice && typeof slice.id === 'string' && slice.id ? slice.id : `slice-${index + 1}`,
  sourceRect: normalizeSliceRect(slice.sourceRect),
  targetRect: normalizeSliceRect(slice.targetRect),
})

export const SceneRenderer: React.FC<{ scene: PresentationScene; mode?: string; logoImage?: string; look?: State['look']; showSafeAreaGuide?: boolean; playAudio?: boolean; keyFill?: boolean; sourceBehind?: boolean }> = ({ scene, mode, logoImage, look, showSafeAreaGuide = false, playAudio = false, keyFill = false, sourceBehind = false }) => {
  if (mode === 'standby') return <div data-testid="standby-mode" aria-label="Output standby" style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#000' }} />
  if (mode === 'black') return <div data-testid="black-mode" style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#000', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 72, fontWeight: 700 }}>BLACK</div>
  if (mode === 'logo') return <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#000', display: 'grid', placeItems: 'center' }}>{logoImage ? <img src={toFileUrl(logoImage) || logoImage} alt="Church logo" style={{ maxWidth: '60%', maxHeight: '60%', objectFit: 'contain' }} /> : <span style={{ color: '#fff', fontSize: 72, fontWeight: 700 }}>Church Logo</span>}</div>
  const lookBackground = typeof look?.background === 'string' && (look.backgroundOverride === true || (look.backgroundOverride !== false && look.background.toLowerCase() !== '#111111')) ? look.background : undefined
  const bg = keyFill || sourceBehind ? 'transparent' : lookBackground || (typeof scene.theme?.bg === 'string' ? scene.theme.bg : look?.background || '#000')
  const backgroundImage = !keyFill && !sourceBehind && typeof scene.theme?.backgroundImage === 'string' ? scene.theme.backgroundImage : null
  const sceneLook = keyFill && look?.layers ? { ...look, layers: look.layers.filter((layer) => layer !== 'background') } : look
  const transition = scene.transition?.type
  const transitionMs = Math.max(50, Math.min(5000, scene.transition?.durationMs || 350))
  const entranceAnimation = transition === 'cut' || !transition ? undefined : transition === 'slide' ? `sceneSlideIn ${transitionMs}ms ease-out both` : `sceneFadeIn ${transitionMs}ms ease-out both`
  const clamp = (value: number | undefined, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value as number)) : fallback
  const crop = look?.crop || {}
  const safeArea = look?.safeArea || {}
  const edgeBlend = look?.edgeBlend || {}
  const transform = look?.transform || {}
  const cropTop = clamp(crop.top, 0, 40, 0)
  const cropRight = clamp(crop.right, 0, 40, 0)
  const cropBottom = clamp(crop.bottom, 0, 40, 0)
  const cropLeft = clamp(crop.left, 0, 40, 0)
  const safeTop = clamp(safeArea.top, 0, 20, 5)
  const safeRight = clamp(safeArea.right, 0, 20, 5)
  const safeBottom = clamp(safeArea.bottom, 0, 20, 5)
  const safeLeft = clamp(safeArea.left, 0, 20, 5)
  const blendTop = clamp(edgeBlend.top, 0, 30, 0)
  const blendRight = clamp(edgeBlend.right, 0, 30, 0)
  const blendBottom = clamp(edgeBlend.bottom, 0, 30, 0)
  const blendLeft = clamp(edgeBlend.left, 0, 30, 0)
  const scale = clamp(transform.scale, 50, 200, 100) / 100
  const offsetX = clamp(transform.offsetX, -50, 50, 0)
  const offsetY = clamp(transform.offsetY, -50, 50, 0)
  const rotation = [0, 90, 180, 270].includes(transform.rotation ?? 0) ? transform.rotation ?? 0 : 0
  const mappedViewport: React.CSSProperties = {
    position: 'absolute',
    left: `${-cropLeft}%`,
    top: `${-cropTop}%`,
    width: `${100 + cropLeft + cropRight}%`,
    height: `${100 + cropTop + cropBottom}%`,
    transform: `translate(${offsetX}%, ${offsetY}%) scale(${scale}) rotate(${rotation}deg)`,
    transformOrigin: 'center center',
  }
  const blendGradients = [
    blendLeft > 0 ? `linear-gradient(to right, #000 0%, transparent ${blendLeft}%)` : '',
    blendRight > 0 ? `linear-gradient(to left, #000 0%, transparent ${blendRight}%)` : '',
    blendTop > 0 ? `linear-gradient(to bottom, #000 0%, transparent ${blendTop}%)` : '',
    blendBottom > 0 ? `linear-gradient(to top, #000 0%, transparent ${blendBottom}%)` : '',
  ].filter(Boolean).join(', ')
  const slices = Array.isArray(look?.slices)
    ? look.slices.filter((slice): slice is OutputSlice => Boolean(slice && typeof slice === 'object')).slice(0, 16).map(normalizeOutputSlice)
    : []
  return <div data-testid="scene-output" style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: bg, zIndex: sourceBehind ? 2 : undefined, animation: entranceAnimation, containerType: 'size' }}>
    <div style={mappedViewport}>
      {slices.length ? slices.map((slice, index) => {
        const source = slice.sourceRect
        const target = slice.targetRect
        return <div key={`${slice.id}-${index}`} style={{ position: 'absolute', left: `${target.x}%`, top: `${target.y}%`, width: `${target.width}%`, height: `${target.height}%`, overflow: 'hidden' }}>
          <SceneCanvas
            scene={scene}
            look={sceneLook}
            background={bg}
            backgroundImage={backgroundImage}
            scaleX={100 / source.width}
            scaleY={100 / source.height}
            playAudio={playAudio && index === 0}
            audioMix={look?.audio}
            sourceBehind={sourceBehind}
            style={{ position: 'absolute', left: `${-source.x / source.width * 100}%`, top: `${-source.y / source.height * 100}%`, width: `${100 / source.width * 100}%`, height: `${100 / source.height * 100}%` }}
          />
        </div>
      }) : <SceneCanvas scene={scene} look={sceneLook} background={bg} backgroundImage={backgroundImage} playAudio={playAudio} audioMix={look?.audio} sourceBehind={sourceBehind} style={{ position: 'absolute', inset: 0 }} />}
    </div>
    {blendGradients && <div aria-hidden="true" style={{ position: 'absolute', zIndex: 5, inset: 0, backgroundImage: blendGradients, pointerEvents: 'none' }} />}
    {showSafeAreaGuide && <div aria-hidden="true" style={{ position: 'absolute', zIndex: 10, left: `${safeLeft}%`, right: `${safeRight}%`, top: `${safeTop}%`, bottom: `${safeBottom}%`, border: '1px dashed rgba(255, 224, 130, 0.88)', boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.3) inset', pointerEvents: 'none' }} />}
  </div>
}

const StageOutput: React.FC<{ state: State; outId: number; logoImage?: string }> = ({ state, outId, logoImage }) => {
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  if (state.mode === 'standby') return <div data-testid="standby-mode" aria-label="Output standby" style={{ position: 'fixed', inset: 0, background: '#000' }} />
  if (state.mode === 'black') return <div data-testid="black-mode" style={{ position: 'fixed', inset: 0, background: '#000' }} />
  if (state.mode === 'logo') return <div style={{ position: 'fixed', inset: 0, background: '#05080e', display: 'grid', placeItems: 'center' }}>{logoImage ? <img src={toFileUrl(logoImage) || logoImage} alt="Church logo" style={{ maxWidth: '45%', maxHeight: '45%', objectFit: 'contain' }} /> : <strong style={{ color: '#fff', fontSize: '6vh' }}>Church Logo</strong>}</div>
  const layout = state.stageLayout || DEFAULT_STAGE_LAYOUT
  const scale = layout.fontScale || 1
  const currentText = state.stage?.currentText || state.slideTitle || 'Waiting for current cue'
  const stageChords = layout.showChords ? state.stage?.chords : undefined
  const showCurrentPanel = layout.showCurrent || Boolean(stageChords)
  const stageTimer = state.stage?.timer
  const timerSeconds = stageTimer?.mode === 'elapsed' && stageTimer.startedAt
    ? Math.max(0, Math.floor((now - stageTimer.startedAt) / 1000))
    : stageTimer?.expiresAt
      ? Math.max(0, Math.ceil((stageTimer.expiresAt - now) / 1000))
      : null
  const timerPrefix = stageTimer?.mode === 'elapsed' ? 'ELAPSED' : stageTimer?.label || 'TIMER'
  const clock = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return <div data-testid="stage-output" style={{ position: 'fixed', inset: 0, display: 'grid', gridTemplateRows: 'auto minmax(0,1fr) auto', gap: '1.5vh', padding: '2vh 2vw', background: '#101827', color: '#f1f5fb', fontFamily: 'Manrope, sans-serif', overflow: 'hidden' }}>
    {!(window as any).worship && typeof document !== 'undefined' && !document.fullscreenElement && <button className="browser-output-fullscreen" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>Fullscreen</button>}
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,.16)', paddingBottom: '1vh' }}>
      <div><strong style={{ fontSize: `${2.2 * scale}vh`, letterSpacing: '.12em' }}>STAGE DISPLAY</strong><span style={{ marginLeft: 18, color: '#aebbd0', fontSize: `${1.7 * scale}vh` }}>Output {outId} {state.stage?.progress ? `· Cue ${state.stage.progress.current} of ${state.stage.progress.total}` : ''}</span></div>
      <div style={{ display: 'flex', gap: '2vw', alignItems: 'center', color: '#b9c7da', fontSize: `${2 * scale}vh` }}>{layout.showClock && <span>{clock}</span>}{layout.showTimer && timerSeconds !== null && <strong style={{ color: timerPrefix === 'ELAPSED' ? '#9aaaff' : timerSeconds <= 60 ? '#ffcf70' : '#9aaaff', fontVariantNumeric: 'tabular-nums' }}>{timerPrefix} · {Math.floor(timerSeconds / 60)}:{String(timerSeconds % 60).padStart(2, '0')}</strong>}</div>
    </header>
    <main style={{ display: 'grid', minHeight: 0, gridTemplateColumns: showCurrentPanel && (layout.showNext || layout.showNotes) ? 'minmax(0, 2fr) minmax(280px, 1fr)' : 'minmax(0, 1fr)', gap: '1.5vw' }}>
      {showCurrentPanel && <section style={{ display: 'grid', gridTemplateRows: stageChords ? layout.showCurrent ? 'auto auto minmax(0,1fr)' : 'auto' : 'auto minmax(0,1fr)', minHeight: 0, padding: '2vh 2vw', borderRadius: 12, background: '#172338', overflow: 'hidden' }}>
        {layout.showCurrent && <span style={{ color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }}>CURRENT · {state.slideTitle || 'LIVE'}</span>}
        {stageChords && <div aria-label="Song chords" style={{ display: 'flex', alignItems: 'baseline', gap: '1vw', padding: '1vh 0', color: '#c9d3ff', fontSize: `${2.6 * scale}vh`, fontWeight: 700, letterSpacing: '.035em', whiteSpace: 'pre-wrap' }}><span style={{ color: '#879ad1', fontSize: `${1.3 * scale}vh`, letterSpacing: '.12em' }}>CHORDS</span><strong>{stageChords}</strong></div>}
        {layout.showCurrent && <div style={{ position: 'relative', minHeight: 0, display: 'grid', placeItems: 'center', overflow: 'hidden', fontSize: `${5 * scale}vh`, fontWeight: 700, lineHeight: 1.28, textAlign: 'center', whiteSpace: 'pre-wrap' }}>
          {state.scene ? <SceneRenderer scene={state.scene} /> : <span>{currentText}</span>}
        </div>}
      </section>}
      {(layout.showNext || layout.showNotes) && <section style={{ display: 'grid', gridTemplateRows: `${layout.showNext && layout.showNotes ? '1fr 1fr' : '1fr'}`, gap: '1.5vh', minHeight: 0 }}>
        {layout.showNext && <div style={{ padding: '2vh 1.5vw', borderRadius: 12, background: '#1d2b41', overflow: 'hidden' }}><span style={{ color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }}>NEXT</span><div style={{ marginTop: '2vh', fontSize: `${3.2 * scale}vh`, fontWeight: 650, lineHeight: 1.25 }}>{state.stage?.nextText || 'No next cue'}</div></div>}
        {layout.showNotes && <div style={{ padding: '2vh 1.5vw', borderRadius: 12, background: '#1d2b41', overflow: 'hidden' }}><span style={{ color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }}>NOTES</span><div style={{ marginTop: '1.4vh', fontSize: `${2.4 * scale}vh`, lineHeight: 1.3, whiteSpace: 'pre-wrap' }}>{state.stage?.notes || 'No stage notes'}</div>{layout.showMessage && state.stage?.message && <div style={{ marginTop: '1.5vh', padding: '1vh 1vw', borderRadius: 8, background: 'rgba(255,190,65,.18)', color: '#ffcf70', fontSize: `${2.2 * scale}vh`, fontWeight: 700 }}>STAGE MESSAGE · {state.stage.message}</div>}</div>}
      </section>}
    </main>
    <footer style={{ display: 'flex', justifyContent: 'space-between', color: '#91a9ce', fontSize: '1.6vh' }}><span>{state.stage?.progress ? `${Math.round(state.stage.progress.current / Math.max(1, state.stage.progress.total) * 100)}% through service` : 'Service progress'}</span><span>Stage only · Not sent to audience</span></footer>
    {state.mode === 'fade-to-black' && <div aria-hidden="true" className="output-fade-to-black" />}
  </div>
}

export const OutputView: React.FC<Props> = ({ outId, logoImage }) => {
  const storedLook = useStore((state) => state.looks?.[outId]) || {}
  const [state, setState] = React.useState<State>({ slideTitle: 'Idle' })
  const [mediaActionVersion, setMediaActionVersion] = React.useState(0)
  const [sourceFrame, setSourceFrame] = React.useState<SourceFrame | null>(null)
  const [sourceAudio, setSourceAudio] = React.useState<SourceAudioLevel | null>(null)
  const pendingMediaActions = React.useRef<Array<{ action?: string; seconds?: number }>>([])
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const stateSentAtRef = React.useRef<number | null>(null)
  const stateReceivedAtRef = React.useRef<number | null>(null)
  const renderedLatencyRef = React.useRef<number | null>(null)
  React.useEffect(() => { const previous = document.title; document.title = `WorshipPresenter · Output ${outId}`; return () => { document.title = previous } }, [outId])

  React.useEffect(() => {
    const api = (window as any).worship?.outputs
    const local = !api && typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)
    const unsubscribe: Array<() => void> = []
    const applyState = (payload: any) => {
      if (payload?.outputId === outId && payload?.state) {
        stateSentAtRef.current = Number.isFinite(Number(payload.sentAt)) ? Number(payload.sentAt) : Date.now()
        stateReceivedAtRef.current = performance.now()
        setState(payload.state)
      }
    }
    const onAction = (payload: any) => {
        const action = payload?.action
        if (!action || (payload.outputId != null && payload.outputId !== outId)) return
        if (action.startsWith('MEDIA_')) { onMedia({ action: action.slice(6).toLowerCase(), seconds: payload.seconds }); return }
        if (action === 'BLACK') {
          setState((prev) => ({ ...prev, mode: 'black' }))
        } else if (action === 'FADE_TO_BLACK') {
          setState((prev) => ({ ...prev, mode: 'fade-to-black' }))
        } else if (action === 'LOGO') {
          setState((prev) => ({ ...prev, mode: 'logo' }))
        } else if (action === 'CLEAR') {
          setState((prev) => ({ ...prev, mode: undefined }))
        } else if (action === 'STANDBY') {
          setState((prev) => standbyOutputState(prev))
        } else if (action === 'FULLSCREEN') {
          if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined)
          else void document.documentElement.requestFullscreen?.().catch(() => undefined)
        }
    }
    const onMedia = (payload: { action?: string; seconds?: number }) => { pendingMediaActions.current.push(payload); setMediaActionVersion((version) => version + 1) }
    if (typeof api?.onOutputState === 'function') { const cleanup = api.onOutputState(applyState); if (typeof cleanup === 'function') unsubscribe.push(cleanup) }
    if (typeof api?.onOutputAction === 'function') { const cleanup = api.onOutputAction(onAction); if (typeof cleanup === 'function') unsubscribe.push(cleanup) }
    if (typeof api?.onOutputMediaAction === 'function') { const cleanup = api.onOutputMediaAction(onMedia); if (typeof cleanup === 'function') unsubscribe.push(cleanup) }
    if (typeof api?.onSourceFrame === 'function') unsubscribe.push(api.onSourceFrame((frame: SourceFrame) => { if (frame.outputId === outId) setSourceFrame(frame) }))
    else if (local) unsubscribe.push(subscribeSourceFrames(outId, setSourceFrame))
    if (typeof api?.onSourceAudioLevel === 'function') unsubscribe.push(api.onSourceAudioLevel((level: SourceAudioLevel) => { if (level.outputId === outId) setSourceAudio(level) }))
    else if (local) unsubscribe.push(subscribeSourceAudioLevels(outId, setSourceAudio))
    if (local) { unsubscribe.push(browserOutputs.onState(applyState), browserOutputs.onAction(onAction)); const cached = browserOutputs.getState(outId); if (cached) applyState(cached); browserOutputs.ready(outId) }
    if (typeof api?.ready === 'function') api.ready(outId)
    return () => unsubscribe.forEach((cleanup) => cleanup())
  }, [outId])

  React.useLayoutEffect(() => {
    const sentAt = stateSentAtRef.current
    const receivedAt = stateReceivedAtRef.current
    if (sentAt === null || receivedAt === null) return
    renderedLatencyRef.current = Math.max(0, Date.now() - sentAt + performance.now() - receivedAt)
    stateSentAtRef.current = null
    stateReceivedAtRef.current = null
  }, [state])

  React.useEffect(() => {
    const reportPerformance = (window as any).worship?.outputs?.reportPerformance
    if (typeof reportPerformance !== 'function') return
    let frameCount = 0
    let sampleStartedAt = performance.now()
    let animationFrameId = 0
    const sampleFrame = (now: number) => {
      frameCount += 1
      const elapsed = now - sampleStartedAt
      if (elapsed >= 1000) {
        reportPerformance({
          framesPerSecond: frameCount * 1000 / elapsed,
          renderLatencyMs: renderedLatencyRef.current,
          measuredAt: Date.now(),
        })
        frameCount = 0
        sampleStartedAt = now
      }
      animationFrameId = window.requestAnimationFrame(sampleFrame)
    }
    animationFrameId = window.requestAnimationFrame(sampleFrame)
    return () => window.cancelAnimationFrame(animationFrameId)
  }, [outId])

  React.useEffect(() => {
    if (!mediaActionVersion) return
    const actions = pendingMediaActions.current.splice(0)
    if (!actions.length) return
    window.requestAnimationFrame(() => {
      const mediaElements = Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio'))
      const seekWhenReady = (media: HTMLMediaElement, seconds: number) => {
        const seek = () => {
          try { media.currentTime = Number.isFinite(media.duration) ? Math.min(seconds, media.duration) : seconds } catch { /* wait for the next transport command */ }
        }
        if (media.readyState === 0) media.addEventListener('loadedmetadata', seek, { once: true })
        else seek()
      }
      for (const { action, seconds } of actions) {
        for (const media of mediaElements) {
          if (action === 'play') void media.play().catch(() => undefined)
          else if (action === 'pause') media.pause()
          else if (action === 'stop') {
            if (media.readyState === 0) media.addEventListener('loadedmetadata', () => { media.pause(); seekWhenReady(media, 0) }, { once: true })
            else { media.pause(); seekWhenReady(media, 0) }
          } else if (action === 'seek' && Number.isFinite(seconds) && Number(seconds) >= 0) seekWhenReady(media, Number(seconds))
          else if (action === 'mute') media.muted = true
          else if (action === 'unmute') media.muted = false
        }
      }
    })
  }, [mediaActionVersion, state.scene, state.mediaPath, state.mode])

  const mode = state?.mode
  const keyFill = state.role === 'key-fill'
  const perOutLook = state.look || storedLook
  const slide = state?.slideTitle ?? 'Idle'
  const slideContent = state?.slideHtml ?? slide
  const theme = state?.theme
  const lookBg = perOutLook.background

  // Determine background
  const bgImage = state?.mediaPath || (!keyFill ? theme?.backgroundImage : undefined)
  const bgColor = keyFill ? 'transparent' : lookBg ?? theme?.bg ?? (mode === 'black' ? '#000' : '#111')
  const textColor = theme?.color ?? '#fff'
  const fontSize = theme?.fontSize ?? 48
  const fontFamily = theme?.fontFamily ?? 'Manrope'
  const fontWeight = theme?.fontWeight ?? 700
  const textAlign = theme?.textAlign ?? 'center'
  const verticalAlign = theme?.verticalAlign ?? 'center'
  const textBoxWidth = theme?.textBoxWidth ?? 90
  const textBoxHeight = theme?.textBoxHeight ?? 70
  const mediaPlayback = state?.mediaPlayback || {}
  const fallbackAudioGain = outputAudioGain(perOutLook.audio, mediaPlayback.audioBus) * normalizeAudioGain(mediaPlayback.volume)
  const liveVideoLabel = state?.liveVideoLabel || 'Live Camera'
  const routedSource = state.routedSource
  const sourceBehind = routedSource?.composition?.z === 'behind'

  React.useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = mediaPlayback.playbackRate || 1
      videoRef.current.volume = fallbackAudioGain
    }
  }, [mediaPlayback.playbackRate, state?.mediaPath, fallbackAudioGain])

  if (mode === 'standby') return <div data-testid="standby-mode" aria-label="Output standby" style={{ position: 'fixed', inset: 0, background: '#000' }} />
  if (isStageOutputRole(state.role)) return <StageOutput state={state} outId={outId} logoImage={logoImage} />

  // Check if background is a video
  const inferredType = presentationMediaType(bgImage, state?.mediaPath ? state?.mediaType : theme?.backgroundType) || 'image'
  const isVideo = inferredType === 'video'

  // Convert file path to file:// URL if needed
  const bgImageUrl = toFileUrl(bgImage)
  const layers = perOutLook.layers || ['background', 'media', 'slide_content']
  const has = (layer: string) => layers.includes(layer)
  const hasVisibleProductionOverlay = (has('announcements') && Boolean(state.announcementText?.trim()))
    || (has('announcements') && Boolean(state.announcementImagePath?.trim()))
    || (has('props_overlays') && Boolean(state.propsText?.trim()))
    || (has('props_overlays') && Boolean(state.propsImagePath?.trim()))
    || (has('lower_thirds') && Boolean(state.lowerThirdText?.trim()))
    || (has('lower_thirds') && Boolean(state.lowerThirdImagePath?.trim()))
    || (has('alerts') && Boolean(state.alertText?.trim()))
    || (has('alerts') && Boolean(state.alertImagePath?.trim()))

  const geometry = state.geometry
  const overscan = Math.max(0, Math.min(20, Number(geometry?.overscanPercent) || 0))
  const geometryRatio = geometry?.aspectRatio && geometry.aspectRatio !== 'FREE' ? geometry.aspectRatio : null
  const geometryRatioValue = geometryRatio === '4:3' ? 4 / 3 : geometryRatio === '21:9' ? 21 / 9 : geometryRatio === '16:9' ? 16 / 9 : null
  const overscanScale = overscan > 0 ? ` scale(${1 + overscan / 100})` : ''

  return (
    <div
      data-testid="output-root"
      data-aspect-ratio={geometryRatio || 'FREE'}
      style={geometryRatioValue ? {
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: `min(100vw, calc(100vh * ${geometryRatioValue}))`,
        height: `min(100vh, calc(100vw / ${geometryRatioValue}))`,
        transform: `translate(-50%, -50%)${overscanScale}`,
        backgroundColor: bgColor,
        color: textColor,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
      } : {
        height: '100vh',
        width: '100%',
        transform: overscan > 0 ? `scale(${1 + overscan / 100})` : undefined,
        transformOrigin: 'center',
        backgroundColor: bgColor,
        color: textColor,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {!(window as any).worship && typeof document !== 'undefined' && !document.fullscreenElement && <button className="browser-output-fullscreen" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}>Fullscreen</button>}
      {state.scene ? <SceneRenderer key={`${state.scene.id ?? 'scene'}-${state.scene.cueId ?? state.scene.title}-${state.liveRevision ?? 0}`} scene={state.scene} mode={mode} logoImage={logoImage} look={perOutLook} playAudio keyFill={keyFill} sourceBehind={sourceBehind} /> : <>
      {/* Layer: background/image */}
      {!sourceBehind && has('background') && bgImageUrl && !isVideo && <PresentationBackground source={bgImageUrl} type="image" gradient={theme?.gradient} opacity={theme?.opacity} blur={theme?.blur} style={{ zIndex: 0 }} />}
      {!sourceBehind && has('background') && !bgImageUrl && theme?.gradient && <PresentationBackground gradient={theme.gradient} opacity={theme.opacity} blur={theme.blur} style={{ zIndex: 0 }} />}

      {/* Layer: media/video */}
      {!sourceBehind && (state?.mediaPath ? has('media') : has('background')) && bgImageUrl && isVideo && (
        <video
          ref={videoRef}
          src={bgImageUrl}
          autoPlay
          loop={mediaPlayback.loop !== false}
          muted={mediaPlayback.muted !== false}
          playsInline
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            zIndex: 0
          }}
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
        />
      )}

      {/* Layer: announcements / overlays readability */}
      {(has('slide_content') || hasVisibleProductionOverlay) && (bgImageUrl || mode === 'black') && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: mode === 'black'
              ? 'linear-gradient(180deg, rgba(0,0,0,0.92), rgba(0,0,0,0.7))'
              : 'linear-gradient(180deg, rgba(12,18,32,0.35), rgba(0,0,0,0.55))',
            zIndex: 1
          }}
        />
      )}

      {/* Layer: slide_content */}
      {has('slide_content') && <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          textAlign: 'center',
          display: 'flex',
          alignItems: verticalAlign === 'top' ? 'flex-start' : verticalAlign === 'bottom' ? 'flex-end' : 'center',
          justifyContent: 'center',
          padding: 0,
          maxWidth: '100%',
          textShadow: '2px 2px 8px rgba(0,0,0,0.8)'
        }}
      >
        {mode === 'black' ? (
          <div data-testid="black-mode" style={{ fontSize: 72, fontWeight: 700 }}>
            BLACK
          </div>
        ) : mode === 'logo' ? (
          logoImage ? (
            <img
              src={toFileUrl(logoImage) || logoImage}
              alt="Church logo"
              style={{ maxWidth: '60%', maxHeight: '60%', objectFit: 'contain', filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.35))' }}
            />
          ) : (
            <div style={{ fontSize: 72, fontWeight: 700 }}>
              Church Logo
            </div>
          )
        ) : (
          <FitText
            value={slideContent}
            className="output-fit"
            baseFontSize={fontSize}
            minFontSize={12}
            lineHeight={1.22}
            fontFamily={fontFamily}
            fontWeight={fontWeight}
            textAlign={textAlign}
            verticalAlign={verticalAlign}
            textBoxWidth={textBoxWidth}
            textBoxHeight={textBoxHeight}
            style={{ color: textColor }}
            textBoxX={theme?.textBoxX}
            textBoxY={theme?.textBoxY}
            aria-label={`Output ${outId} slide content`}
          />
        )}
      </div>}

      {/* Layer: live_video (preview feed) */}
      {has('live_video') && (
        <div style={{ position: 'absolute', right: 18, bottom: 18, zIndex: 5, width: 250, height: 140, borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(5,8,15,0.72)', overflow: 'hidden', boxShadow: '0 10px 24px rgba(0,0,0,0.28)' }}>
          <div style={{ position: 'absolute', inset: 0, background: bgImageUrl && isVideo ? 'rgba(0,0,0,0.18)' : 'linear-gradient(135deg, rgba(63,81,181,0.22), rgba(0,0,0,0.45))' }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 12, color: '#fff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#c8d0f0' }}>
              <span>Live Feed</span>
              <span style={{ padding: '3px 7px', borderRadius: 999, background: 'rgba(255,255,255,0.12)' }}>On Air</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.1 }}>{liveVideoLabel}</div>
            <div style={{ fontSize: 11, color: '#c6cde8' }}>{bgImageUrl ? 'Media feed ready' : 'Camera input placeholder'}</div>
          </div>
          {bgImageUrl && isVideo && (
            <video
              src={bgImageUrl}
              autoPlay
              loop={mediaPlayback.loop !== false}
              muted={mediaPlayback.muted !== false}
              playsInline
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 }}
            />
          )}
        </div>
      )}

      </>}

      {routedSource && mode !== 'black' && mode !== 'logo' && <RoutedSourcePreview source={routedSource} outputId={outId} frame={sourceFrame} audioLevel={sourceAudio} />}

      <ProductionOverlayLayers state={state} look={perOutLook} />

      {/* Debug info (top left corner, very subtle) */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 12,
          fontSize: 10,
          opacity: 0.3,
          color: '#888',
          zIndex: 10
        }}
      >
        Output {outId} {mode ? `| ${mode.toUpperCase()}` : ''}
      </div>
      {mode === 'fade-to-black' && <div aria-hidden="true" className="output-fade-to-black" />}
    </div>
  )
}
