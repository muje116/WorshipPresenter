import { effectChainFilter, normalizeCubeLut, normalizeEffectChain } from './effects'

export const PRESENTATION_SCHEMA_VERSION = 1 as const

export type PresentationElementType =
  | 'text'
  | 'scripture'
  | 'image'
  | 'video'
  | 'shape'
  | 'timer'
  | 'audio'
  | 'overlay'

export const PRESENTATION_MASKS = {
  none: undefined,
  circle: 'circle(50% at 50% 50%)',
  ellipse: 'ellipse(50% 42% at 50% 50%)',
  diamond: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
  hexagon: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)',
  rounded: 'inset(0 round 12%)',
} as const

const boundedEffect = (value: unknown, minimum: number, maximum: number, fallback: number) => {
  if (value === undefined || value === null || value === '') return fallback
  const numericValue = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numericValue) ? Math.max(minimum, Math.min(maximum, numericValue)) : fallback
}

export type PresentationMask = keyof typeof PRESENTATION_MASKS | 'custom-polygon'

export function presentationMaskClipPath(value: unknown, settings: Record<string, unknown> = {}): string | undefined {
  if (value === 'custom-polygon') {
    const sides = Math.round(boundedEffect(settings.maskSides, 3, 12, 6))
    const rotation = boundedEffect(settings.maskRotation, -180, 180, 0) * Math.PI / 180 - Math.PI / 2
    const radius = 50 - boundedEffect(settings.maskInset, 0, 45, 0)
    const points = Array.from({ length: sides }, (_, index) => {
      const angle = rotation + index * Math.PI * 2 / sides
      const x = (50 + Math.cos(angle) * radius).toFixed(2)
      const y = (50 + Math.sin(angle) * radius).toFixed(2)
      return `${x}% ${y}%`
    })
    return `polygon(${points.join(', ')})`
  }
  if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(PRESENTATION_MASKS, value)) return undefined
  return PRESENTATION_MASKS[value as keyof typeof PRESENTATION_MASKS]
}

export function presentationElementFilter(content: Record<string, unknown>): string | undefined {
  const brightness = boundedEffect(content.brightness, 0, 200, 100)
  const contrast = boundedEffect(content.contrast, 0, 200, 100)
  const saturation = boundedEffect(content.saturation, 0, 200, 100)
  const hue = boundedEffect(content.hue, 0, 360, 0)
  const blur = boundedEffect(content.blur, 0, 20, 0)
  const filters = [
    brightness !== 100 ? `brightness(${brightness}%)` : '',
    contrast !== 100 ? `contrast(${contrast}%)` : '',
    saturation !== 100 ? `saturate(${saturation}%)` : '',
    hue !== 0 ? `hue-rotate(${hue}deg)` : '',
    blur !== 0 ? `blur(${blur}px)` : '',
    effectChainFilter(content.effectChain) || '',
  ].filter(Boolean)
  return filters.length ? filters.join(' ') : undefined
}

const fillHex = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : fallback

export type PresentationGradientStop = { color: string; position: number }

export function presentationGradientStops(content: Record<string, unknown>): PresentationGradientStop[] {
  const rawStops = Array.isArray(content.fillStops) ? content.fillStops : []
  const stops = rawStops.slice(0, 8).flatMap((entry): PresentationGradientStop[] => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const stop = entry as Record<string, unknown>
    if (typeof stop.color !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(stop.color)) return []
    return [{ color: stop.color, position: boundedEffect(stop.position, 0, 100, 0) }]
  }).sort((left, right) => left.position - right.position)
  if (stops.length >= 2) return stops
  return [
    { color: fillHex(content.fillColor, fillHex(content.fill, '#536dfe')), position: 0 },
    { color: fillHex(content.fillEndColor, '#101a2b'), position: 100 },
  ]
}

const encodeAssetSegment = (segment: string, preserveEscapes = false): string => {
  if (/^[a-z]:$/i.test(segment)) return segment
  const encoded = encodeURIComponent(segment)
  return preserveEscapes ? encoded.replace(/%25([0-9a-f]{2})/gi, '%$1') : encoded
}
const encodeAssetPath = (value: string, preserveEscapes = false): string => value.split('/').map((part) => encodeAssetSegment(part, preserveEscapes)).join('/')

/** Convert native paths and file URLs to URLs that Chromium can load without treating spaces, # or % as URL syntax. */
export function presentationAssetUrl(input: unknown): string | undefined {
  if (typeof input !== 'string' || !input.trim()) return undefined
  const value = input.trim()
  if (/^(?:https?:|data:(?:image|video|audio)\/|blob:)/i.test(value)) return value
  if (/^file:/i.test(value)) {
    const raw = value.replace(/^file:\/\//i, '').replace(/^file:/i, '')
    if (raw.startsWith('//') && !raw.startsWith('///')) { const [host, ...segments] = raw.slice(2).split('/'); if (host && host.toLowerCase() !== 'localhost') return `file://${encodeURIComponent(host)}/${encodeAssetPath(segments.join('/'), true)}`; return `file:///${encodeAssetPath(segments.join('/'), true)}` }
    if (raw.startsWith('/') || /^[a-z]:[/\\]/i.test(raw)) {
      const normalized = raw.replace(/\\/g, '/')
      const local = /^[a-z]:[/\\]/i.test(normalized) ? `/${normalized}` : normalized.replace(/^\/+/, '/')
      return `file://${encodeAssetPath(local, true)}`
    }
    const parts = raw.replace(/\\/g, '/').split('/')
    const host = parts.shift() || ''
    if (!host || host.toLowerCase() === 'localhost') return `file:///${encodeAssetPath(parts.join('/'), true)}`
    return `file://${encodeURIComponent(host)}/${encodeAssetPath(parts.join('/'), true)}`
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[a-z]:[/\\]/i.test(value)) return undefined
  const normalized = value.replace(/\\/g, '/')
  if (/^(?:\.\.?\/|assets\/)/i.test(normalized)) return encodeAssetPath(normalized, true)
  if (normalized.startsWith('//')) {
    const [host, ...segments] = normalized.slice(2).split('/')
    if (host) return `file://${encodeURIComponent(host)}/${encodeAssetPath(segments.join('/'))}`
  }
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol) && normalized.startsWith('/assets/')) return encodeAssetPath(normalized, true)
  const absolute = normalized.startsWith('/') ? normalized : `/${normalized}`
  return `file://${encodeAssetPath(absolute)}`
}

export function presentationMediaType(value: unknown, explicit?: unknown): 'image' | 'video' | undefined {
  if (explicit === 'image' || explicit === 'video') return explicit
  if (typeof value !== 'string' || !value.trim()) return undefined
  const input = value.trim()
  if (/^data:video\//i.test(input)) return 'video'
  if (/^data:image\//i.test(input)) return 'image'
  const pathname = /^https?:/i.test(input) ? input.split(/[?#]/)[0] : input
  if (/\.(?:mp4|m4v|mov|webm|mkv|avi|ogv|ogg|wmv|mpg|mpeg|mpe|ts|m2ts)$/i.test(pathname)) return 'video'
  if (/\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico|tiff?)$/i.test(pathname)) return 'image'
  return undefined
}

export function presentationAssetName(value: string): string {
  if (!value) return 'Media'
  if (/^data:/i.test(value)) return 'Imported media'
  const path = /^https?:/i.test(value) ? value.split(/[?#]/)[0] : value
  const name = path.split(/[\\/]/).pop() || 'Media'
  try { return decodeURIComponent(name) } catch { return name }
}

export type PresentationTextGeometry = { x: number; y: number; width: number; height: number }
export type PresentationTextTheme = { textBoxWidth?: unknown; textBoxHeight?: unknown; textBoxX?: unknown; textBoxY?: unknown; verticalAlign?: unknown; textAlign?: unknown }

/** Percentage geometry shared by editor, Scripture, generated scenes and legacy output. */
export function presentationTextGeometry(theme: PresentationTextTheme = {}, canvas = { width: 1920, height: 1080 }): PresentationTextGeometry {
  const percent = (value: unknown, min: number, fallback: number) => boundedEffect(value, min, 100, fallback)
  const width = percent(theme.textBoxWidth, 20, 90)
  const height = percent(theme.textBoxHeight, 15, 70)
  const x = theme.textBoxX == null ? (100 - width) / 2 : boundedEffect(theme.textBoxX, 0, 100 - width, (100 - width) / 2)
  const anchor = theme.verticalAlign === 'top' ? 6 : theme.verticalAlign === 'bottom' ? 94 - height : (100 - height) / 2
  const y = theme.textBoxY == null ? Math.max(0, anchor) : boundedEffect(theme.textBoxY, 0, 100 - height, anchor)
  return { x: canvas.width * x / 100, y: canvas.height * y / 100, width: canvas.width * width / 100, height: canvas.height * height / 100 }
}

export function presentationElementFill(content: Record<string, unknown>): string {
  const mode = content.fillType
  const first = fillHex(content.fillColor, fillHex(content.fill, '#536dfe'))
  if (mode === 'solid') return first
  if (mode === 'linear') {
    const angle = boundedEffect(content.fillAngle, 0, 360, 135)
    return `linear-gradient(${angle}deg, ${presentationGradientStops(content).map((stop) => `${stop.color} ${stop.position}%`).join(', ')})`
  }
  if (mode === 'radial') return `radial-gradient(circle, ${presentationGradientStops(content).map((stop) => `${stop.color} ${stop.position}%`).join(', ')})`
  return typeof content.fill === 'string' && content.fill ? content.fill : '#536dfe'
}

export type PresentationFillStyle = {
  background?: string
  backgroundColor?: string
  backgroundImage?: string
  backgroundSize?: string
  backgroundPosition?: string
  backgroundRepeat?: string
}

export type PresentationFillLayer = {
  kind: 'solid' | 'linear' | 'radial'
  color: string
  secondColor: string
  angle: number
  opacity: number
  blendMode: string
}

export type PresentationFillAnimation = 'none' | 'drift' | 'pulse' | 'hue'

export function presentationFillAnimation(content: Record<string, unknown>): PresentationFillAnimation {
  return content.fillAnimation === 'drift' || content.fillAnimation === 'pulse' || content.fillAnimation === 'hue' ? content.fillAnimation : 'none'
}

export function presentationFillAnimationDuration(content: Record<string, unknown>): number {
  return boundedEffect(content.fillAnimationDuration, 2, 60, 12)
}

const FILL_BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light'] as const

export function presentationFillLayers(content: Record<string, unknown>): PresentationFillLayer[] {
  if (!Array.isArray(content.fillLayers)) return []
  return content.fillLayers.slice(0, 4).flatMap((entry): PresentationFillLayer[] => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const layer = entry as Record<string, unknown>
    const kind = layer.kind === 'linear' || layer.kind === 'radial' ? layer.kind : 'solid'
    const blendMode = typeof layer.blendMode === 'string' && FILL_BLEND_MODES.includes(layer.blendMode as typeof FILL_BLEND_MODES[number]) ? layer.blendMode : 'normal'
    return [{
      kind,
      color: fillHex(layer.color, '#ffffff'),
      secondColor: fillHex(layer.secondColor, '#536dfe'),
      angle: boundedEffect(layer.angle, 0, 360, 135),
      opacity: boundedEffect(layer.opacity, 0, 1, 0.35),
      blendMode,
    }]
  })
}

export function presentationFillLayerBackground(layer: PresentationFillLayer): string {
  if (layer.kind === 'linear') return `linear-gradient(${layer.angle}deg, ${layer.color}, ${layer.secondColor})`
  if (layer.kind === 'radial') return `radial-gradient(circle, ${layer.color}, ${layer.secondColor})`
  return layer.color
}

export function presentationElementFillStyle(content: Record<string, unknown>): PresentationFillStyle {
  if (content.fillType !== 'image') return { background: presentationElementFill(content) }
  const imageUrl = presentationAssetUrl(content.fillImagePath)
  if (!imageUrl) return { background: fillHex(content.fillColor, '#536dfe') }
  const fit = content.fillImageFit === 'contain' || content.fillImageFit === 'tile' ? content.fillImageFit : 'cover'
  return {
    backgroundColor: fillHex(content.fillColor, '#101a2b'),
    backgroundImage: `url(${JSON.stringify(imageUrl)})`,
    backgroundPosition: 'center',
    backgroundSize: fit === 'tile' ? 'auto' : fit,
    backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat',
  }
}

export type SceneTransition = {
  type: string
  durationMs?: number
  easing?: string
}

export type PresentationElement = {
  id?: number
  groupId?: string | null
  type: PresentationElementType
  name?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  visible: boolean
  locked: boolean
  opacity: number
  content: Record<string, unknown>
}

export type VideoCountdownMode = 'off' | 'remaining'
export type VideoCountdownPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export const AUDIO_BUSES = ['program', 'music', 'voice', 'effects'] as const
export type AudioBus = typeof AUDIO_BUSES[number]

export type OutputAudioMix = {
  enabled?: boolean
  masterVolume?: number
  buses?: Partial<Record<AudioBus, number>>
}

export type MediaPlaybackSettings = {
  loop?: boolean
  muted?: boolean
  playbackRate?: number
  volume?: number
  fadeInMs?: number
  fadeOutMs?: number
  audioBus?: AudioBus
  countdownMode?: VideoCountdownMode
  countdownPosition?: VideoCountdownPosition
}

export function formatPlaybackTime(totalSeconds: number): string {
  const seconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.ceil(totalSeconds)) : 0
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`
}

export type PresentationLayer = {
  id?: number
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  blendMode: string
  elements: PresentationElement[]
}

export type PresentationScene = {
  version: typeof PRESENTATION_SCHEMA_VERSION
  id?: number
  projectId: number
  cueId?: number | null
  title: string
  canvas: { width: number; height: number }
  transition?: SceneTransition
  theme?: Record<string, unknown>
  metadata?: Record<string, unknown>
  layers: PresentationLayer[]
}

export function withTemplateElementKeys(scene: PresentationScene): PresentationScene {
  const usedKeys = new Set<string>()
  return {
    ...scene,
    layers: scene.layers.map((layer, layerIndex) => ({
      ...layer,
      elements: layer.elements.map((element, elementIndex) => {
        const currentKey = element.content?.templateKey
        const baseKey = typeof currentKey === 'string' && currentKey.trim()
          ? currentKey
          : `template-element-${layerIndex + 1}-${elementIndex + 1}`
        let templateKey = baseKey
        let suffix = 2
        while (usedKeys.has(templateKey)) templateKey = `${baseKey}-${suffix++}`
        usedKeys.add(templateKey)
        return { ...element, content: { ...element.content, templateKey } }
      }),
    })),
  }
}

export type PresentationSceneSummary = { id: number; projectId: number; cueId: number | null; title: string; updatedAt: string; order?: number }

export type PresentationTemplate = {
  id: number
  projectId: number
  name: string
  scene: PresentationScene
  createdAt: string
}

export type ShowMacro = {
  id: number
  projectId: number
  name: string
  actions: Array<Record<string, unknown>>
  createdAt: string
  updatedAt: string
}

export type ShowTimer = {
  id: number
  projectId: number
  name: string
  mode: 'countdown' | 'elapsed'
  durationSeconds: number
  active: boolean
  startedAt: string | null
  deadlineAt: string | null
}

export type StageDisplayLayout = {
  showCurrent: boolean
  showChords: boolean
  showNext: boolean
  showNotes: boolean
  showMessage: boolean
  showClock: boolean
  showTimer: boolean
  fontScale: number
}

export type ProductionOverlayState = {
  announcementText: string
  announcementImagePath: string
  propsText: string
  propsImagePath: string
  lowerThirdText: string
  lowerThirdImagePath: string
  alertText: string
  alertImagePath: string
}

export const DEFAULT_PRODUCTION_OVERLAYS: ProductionOverlayState = {
  announcementText: '',
  announcementImagePath: '',
  propsText: '',
  propsImagePath: '',
  lowerThirdText: '',
  lowerThirdImagePath: '',
  alertText: '',
  alertImagePath: '',
}

export type OutputSliceRect = { x: number; y: number; width: number; height: number }

export type OutputSlice = {
  id: string
  sourceRect: OutputSliceRect
  targetRect: OutputSliceRect
}

export type OutputLook = {
  background?: string
  backgroundOverride?: boolean
  template?: string
  layers?: string[]
  sceneLayers?: string[]
  crop?: { top?: number; right?: number; bottom?: number; left?: number }
  safeArea?: { top?: number; right?: number; bottom?: number; left?: number }
  edgeBlend?: { top?: number; right?: number; bottom?: number; left?: number }
  transform?: { scale?: number; offsetX?: number; offsetY?: number; rotation?: 0 | 90 | 180 | 270 }
  slices?: OutputSlice[]
  audio?: OutputAudioMix
}

export const DEFAULT_STAGE_LAYOUT: StageDisplayLayout = {
  showCurrent: true,
  showChords: false,
  showNext: true,
  showNotes: true,
  showMessage: true,
  showClock: true,
  showTimer: true,
  fontScale: 1,
}

export type ShowProject = {
  id: number
  name: string
  createdAt: string
  updatedAt: string
}

export type ShowCue = {
  id: number
  playlistId: number
  type: string
  title: string
  sourceId?: number | null
  content: Record<string, unknown>
  order: number
  notes: string
  transition?: SceneTransition
  actions: Array<Record<string, unknown>>
  legacyScheduleItemId?: number | null
}

export type ShowPlaylist = {
  id: number
  projectId: number
  name: string
  order: number
  legacyScheduleId?: number | null
  cues: ShowCue[]
}

export type ProjectWorkspace = {
  project: ShowProject
  playlists: ShowPlaylist[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export function assertPresentationScene(value: unknown): asserts value is PresentationScene {
  if (!isRecord(value)) throw new Error('Scene must be an object.')
  if (value.version !== PRESENTATION_SCHEMA_VERSION) throw new Error('Unsupported scene version.')
  if (!Number.isSafeInteger(value.projectId) || Number(value.projectId) < 1) throw new Error('Scene projectId is invalid.')
  if (value.id !== undefined && (!Number.isSafeInteger(value.id) || Number(value.id) < 1)) throw new Error('Scene id is invalid.')
  if (value.cueId !== undefined && value.cueId !== null && (!Number.isSafeInteger(value.cueId) || Number(value.cueId) < 1)) throw new Error('Scene cueId is invalid.')
  if (typeof value.title !== 'string' || value.title.length > 500) throw new Error('Scene title must be 500 characters or fewer.')
  if (!isRecord(value.canvas) || !isFiniteNumber(value.canvas.width) || !isFiniteNumber(value.canvas.height) || value.canvas.width <= 0 || value.canvas.height <= 0 || value.canvas.width > 32768 || value.canvas.height > 32768) {
    throw new Error('Scene canvas dimensions are invalid.')
  }
  if (!Array.isArray(value.layers) || value.layers.length > 128) throw new Error('Scene layers are invalid.')

  const validTypes: PresentationElementType[] = ['text', 'scripture', 'image', 'video', 'shape', 'timer', 'audio', 'overlay']
  let totalElements = 0
  for (const layer of value.layers) {
    if (!isRecord(layer) || typeof layer.name !== 'string' || layer.name.length > 200 || typeof layer.visible !== 'boolean' || typeof layer.locked !== 'boolean' || !isFiniteNumber(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 || typeof layer.blendMode !== 'string' || !Array.isArray(layer.elements)) {
      throw new Error('Scene layer is invalid.')
    }
    totalElements += layer.elements.length
    if (totalElements > 2000) throw new Error('Scene contains too many elements.')
    for (const element of layer.elements) {
      if (!isRecord(element) || !validTypes.includes(element.type as PresentationElementType) || !isFiniteNumber(element.x) || !isFiniteNumber(element.y) || !isFiniteNumber(element.width) || !isFiniteNumber(element.height) || !isFiniteNumber(element.rotation) || typeof element.visible !== 'boolean' || typeof element.locked !== 'boolean' || !isFiniteNumber(element.opacity) || element.opacity < 0 || element.opacity > 1 || !isRecord(element.content)) {
        throw new Error('Scene element is invalid.')
      }
      if (element.content.effectChain != null && (!Array.isArray(element.content.effectChain) || element.content.effectChain.length > 12 || normalizeEffectChain(element.content.effectChain).length !== element.content.effectChain.length)) throw new Error('Scene effect chain must contain up to 12 valid effects.')
      if (element.content.lut != null && (element.type !== 'image' && element.type !== 'video' || !normalizeCubeLut(element.content.lut))) throw new Error('Scene 3D LUT must be valid and attached to image or video media.')
    }
  }

  const encoded = JSON.stringify(value)
  if (encoded.length > 10_000_000) throw new Error('Scene data exceeds the 10 MB limit.')
}
