export type SourceComposition = { x?: number; y?: number; width?: number; height?: number; opacity?: number; fit?: 'contain' | 'cover'; z?: 'above' | 'behind' }
export type GeneratedSourcePreset = 'color' | 'gradient' | 'bars' | 'grid'
export type GeneratedSourceConfig = { preset: GeneratedSourcePreset; color: string; secondaryColor: string; animate?: boolean; speed?: number; reactive?: boolean; sensitivity?: number; smoothing?: number }
export type RoutedSource = { id: string; kind: 'camera' | 'screen' | 'network' | 'generated'; label: string; deviceId?: string; url?: string; layout?: 'full' | 'pip'; composition?: SourceComposition; generator?: GeneratedSourceConfig }
export type SourceFrame = { outputId: number; sourceId: string; data: string; sentAt: number }
export type SourceAudioLevel = { outputId: number; sourceId: string; level: number; sentAt: number }

export function normalizeNetworkSource(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Enter an HTTP or HTTPS network media URL.')
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a valid HTTP or HTTPS network media URL.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Network sources must use HTTP or HTTPS without embedded credentials.')
  return url.toString()
}

export function validSourceFrame(value: unknown): value is SourceFrame {
  const frame = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return Number.isSafeInteger(frame.outputId) && Number(frame.outputId) >= 1 && Number(frame.outputId) <= 64 && typeof frame.sourceId === 'string' && frame.sourceId.length > 0 && frame.sourceId.length <= 200 && typeof frame.data === 'string' && frame.data.length <= 750_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(frame.data) && typeof frame.sentAt === 'number' && Number.isFinite(frame.sentAt)
}

export function validSourceAudioLevel(value: unknown): value is SourceAudioLevel {
  const level = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return Number.isSafeInteger(level.outputId) && Number(level.outputId) >= 1 && Number(level.outputId) <= 64 && typeof level.sourceId === 'string' && level.sourceId.length > 0 && level.sourceId.length <= 200 && typeof level.level === 'number' && Number.isFinite(level.level) && level.level >= 0 && level.level <= 1 && typeof level.sentAt === 'number' && Number.isFinite(level.sentAt)
}

export function audioReactiveLevel(raw: number, previous: number, sensitivity = 1, smoothing = 0.7): number {
  const bounded = (value: number, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
  const target = bounded(raw, 0, 1, 0) * bounded(sensitivity, 0.25, 4, 1)
  const amount = bounded(smoothing, 0, 0.95, 0.7)
  return Math.max(0, Math.min(1, bounded(previous, 0, 1, 0) * amount + target * (1 - amount)))
}

export function normalizeSourceComposition(value: unknown): SourceComposition | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const source = value as Record<string, unknown>
  const bounded = (input: unknown, min: number, max: number) => typeof input === 'number' && Number.isFinite(input) ? Math.max(min, Math.min(max, input)) : undefined
  const width = bounded(source.width, 5, 100), height = bounded(source.height, 5, 100)
  const x = bounded(source.x, 0, 100 - (width ?? 28)), y = bounded(source.y, 0, 100 - (height ?? 28))
  const opacity = bounded(source.opacity, 0, 100)
  const result: SourceComposition = {}
  if (x !== undefined) result.x = x
  if (y !== undefined) result.y = y
  if (width !== undefined) result.width = width
  if (height !== undefined) result.height = height
  if (opacity !== undefined) result.opacity = opacity
  if (source.fit === 'contain' || source.fit === 'cover') result.fit = source.fit
  if (source.z === 'behind' || source.z === 'above') result.z = source.z
  return Object.keys(result).length ? result : undefined
}

export function routedSourceStyle(source: RoutedSource): { left: string; top: string; width: string; height: string; opacity: number; zIndex: number } {
  const composition = normalizeSourceComposition(source.composition) || {}
  if (source.layout !== 'pip') return { left: '0%', top: '0%', width: '100%', height: '100%', opacity: (composition.opacity ?? 100) / 100, zIndex: composition.z === 'behind' ? 1 : 4 }
  const width = composition.width ?? 28, height = composition.height ?? 28
  return { left: `${composition.x ?? (100 - width - 2)}%`, top: `${composition.y ?? (100 - height - 3)}%`, width: `${width}%`, height: `${height}%`, opacity: (composition.opacity ?? 100) / 100, zIndex: composition.z === 'behind' ? 1 : 4 }
}


export function normalizeGeneratedSource(value: unknown): GeneratedSourceConfig | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const source = value as Record<string, unknown>
  if (!['color', 'gradient', 'bars', 'grid'].includes(String(source.preset))) return undefined
  const color = typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : '#214f9a'
  const secondaryColor = typeof source.secondaryColor === 'string' && /^#[0-9a-f]{6}$/i.test(source.secondaryColor) ? source.secondaryColor : '#8b5cf6'
  return { preset: source.preset as GeneratedSourcePreset, color, secondaryColor, ...(typeof source.animate === 'boolean' ? { animate: source.animate } : {}), ...(typeof source.speed === 'number' && Number.isFinite(source.speed) ? { speed: Math.max(1, Math.min(60, source.speed)) } : {}), ...(typeof source.reactive === 'boolean' ? { reactive: source.reactive } : {}), ...(typeof source.sensitivity === 'number' && Number.isFinite(source.sensitivity) ? { sensitivity: Math.max(0.25, Math.min(4, source.sensitivity)) } : {}), ...(typeof source.smoothing === 'number' && Number.isFinite(source.smoothing) ? { smoothing: Math.max(0, Math.min(0.95, source.smoothing)) } : {}) }
}
