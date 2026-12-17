import { MediaPlaybackSettings, PresentationScene, presentationTextGeometry } from './presentation'

export const createGeneratedTextScene = (args: {
  projectId: number; cueId: number; title: string; text: string; theme: Record<string, unknown>; order: number
  kind: 'song' | 'scripture'; reference?: string; sectionId?: number; slideIndex: number
}): PresentationScene => {
  const canvas = { width: 1920, height: 1080 }
  const background = typeof args.theme.bg === 'string' ? args.theme.bg : '#101a2b'
  const color = typeof args.theme.color === 'string' ? args.theme.color : '#ffffff'
  const fontFamily = typeof args.theme.fontFamily === 'string' ? args.theme.fontFamily : 'Manrope'
  const configuredSize = Number(args.theme.fontSize) || 42
  const referenceSize = Math.max(22, Math.min(82, Math.round(configuredSize * 1.45 * 0.58)))
  const fontSize = Math.max(24, Math.min(480, Math.round(configuredSize * (args.theme.fitToCanvas === false ? 1.45 : 4))))
  const textAlign = args.theme.textAlign === 'left' || args.theme.textAlign === 'right' ? args.theme.textAlign : 'center'
  const geometry = presentationTextGeometry(args.theme, canvas)
  const referenceHeight = args.reference ? Math.min(120, Math.round(geometry.height * 0.22)) : 0
  const referenceGap = referenceHeight ? Math.min(24, Math.round(geometry.height * 0.035)) : 0
  const elements: PresentationScene['layers'][number]['elements'] = []
  if (args.reference) elements.push({
    type: 'scripture', name: 'Reference', x: geometry.x, y: geometry.y, width: geometry.width, height: referenceHeight,
    rotation: 0, visible: true, locked: false, opacity: 1,
    content: { text: args.reference, color, fontFamily, fontSize: referenceSize, fontWeight: 600, align: textAlign },
  })
  elements.push({
    type: args.kind === 'scripture' ? 'scripture' : 'text', name: args.kind === 'song' ? 'Lyrics' : 'Passage',
    x: geometry.x, y: geometry.y + referenceHeight + referenceGap, width: geometry.width, height: geometry.height - referenceHeight - referenceGap,
    rotation: 0, visible: true, locked: false, opacity: 1,
    content: { text: args.text, color, fontFamily, fontSize, fontWeight: Number(args.theme.fontWeight) || 700, align: textAlign, verticalAlign: args.theme.verticalAlign || 'center', fitText: true },
  })
  return {
    version: 1, projectId: args.projectId, cueId: args.cueId, title: args.title, canvas,
    theme: { ...args.theme, bg: background, color },
    metadata: { generatedBy: args.kind, generatedSlideOrder: args.order, generatedSlideIndex: args.slideIndex, ...(args.sectionId != null ? { generatedSectionId: args.sectionId } : {}) },
    layers: [{ name: 'Generated Content', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements }],
  }
}

export const createMediaScene = (args: { projectId: number; cueId?: number | null; title: string; path: string; mediaType: string; theme: Record<string, unknown>; playback?: MediaPlaybackSettings }): PresentationScene => {
  const canvas = { width: 1920, height: 1080 }
  const type = args.mediaType === 'video' ? 'video' : args.mediaType === 'audio' ? 'audio' : 'image'
  const loop = args.playback?.loop ?? (type === 'video')
  const number = (value: unknown, fallback: number, maximum: number) => Number.isFinite(Number(value)) ? Math.max(0, Math.min(maximum, Number(value))) : fallback
  const content: Record<string, unknown> = {
    src: args.path, fit: 'cover', loop, muted: args.playback?.muted ?? (type !== 'audio'), playbackRate: args.playback?.playbackRate ?? 1,
    volume: number(args.playback?.volume ?? 1, 1, 1), fadeInMs: number(args.playback?.fadeInMs ?? 0, 0, 30_000), fadeOutMs: number(args.playback?.fadeOutMs ?? 0, 0, 30_000),
    ...(type === 'video' || type === 'audio' ? { audioBus: args.playback?.audioBus ?? 'program' } : {}),
    ...(type === 'video' ? { countdownMode: args.playback?.countdownMode ?? 'off', countdownPosition: args.playback?.countdownPosition ?? 'bottom-right' } : {}),
    ...(type === 'audio' ? { controls: false } : {}),
  }
  const { backgroundImage: _backgroundImage, backgroundType: _backgroundType, ...theme } = args.theme
  return {
    version: 1, projectId: args.projectId, cueId: args.cueId ?? null, title: args.title, canvas,
    theme: { ...theme, bg: typeof theme.bg === 'string' ? theme.bg : '#000000' }, metadata: { generatedBy: 'media', mediaType: type },
    layers: [{ name: 'media', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ type, name: args.title, x: 0, y: 0, width: canvas.width, height: canvas.height, rotation: 0, visible: true, locked: false, opacity: 1, content }] }],
  }
}
