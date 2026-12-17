import { PresentationElement, PresentationScene, presentationAssetUrl, presentationGradientStops, presentationMediaType } from '../../../shared/presentation'
import { BROWSER_RECORDING_MAX_BYTES } from './browserRecording'

export type SceneVideoExportOptions = { durationSeconds?: number; fps?: number; signal?: AbortSignal; onProgress?: (percent: number) => void }
type MediaAsset = HTMLImageElement | HTMLVideoElement

export function sceneVideoSupported(): boolean { return typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && typeof MediaRecorder !== 'undefined' }

export function sceneVideoFilename(title: string, mimeType: string): string {
  const safe = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 100) || 'WorshipPresenter slide'
  return `${safe}.${mimeType.includes('mp4') ? 'mp4' : 'webm'}`
}

const textValue = (value: unknown): string => typeof value === 'string' ? value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/?(?:p|div|li)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim() : ''
const color = (value: unknown, fallback: string) => typeof value === 'string' && /^(?:#[0-9a-f]{3,8}|[a-z]+)$/i.test(value) ? value : fallback
const number = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : fallback

function gradient(context: CanvasRenderingContext2D, element: PresentationElement): CanvasGradient | string {
  const content = element.content
  if (content.fillType !== 'linear' && content.fillType !== 'radial') return color(content.fillColor || content.fill, '#536dfe')
  const stops = presentationGradientStops(content)
  const angle = number(content.fillAngle, 135) * Math.PI / 180
  const dx = Math.cos(angle) * element.width / 2, dy = Math.sin(angle) * element.height / 2
  const value = content.fillType === 'radial'
    ? context.createRadialGradient(element.width / 2, element.height / 2, 0, element.width / 2, element.height / 2, Math.max(element.width, element.height) / 2)
    : context.createLinearGradient(element.width / 2 - dx, element.height / 2 - dy, element.width / 2 + dx, element.height / 2 + dy)
  stops.forEach((stop) => value.addColorStop(stop.position / 100, stop.color))
  return value
}

function drawText(context: CanvasRenderingContext2D, element: PresentationElement): void {
  const content = element.content
  const text = textValue(content.text)
  if (!text || element.width <= 0 || element.height <= 0) return
  const family = typeof content.fontFamily === 'string' ? content.fontFamily : 'Manrope, sans-serif'
  const align = content.align === 'left' || content.align === 'right' ? content.align : 'center'
  const weight = number(content.fontWeight, 700)
  let size = Math.max(8, number(content.fontSize, 72))
  const wrap = (fontSize: number): string[] => {
    context.font = `${weight} ${fontSize}px ${family}`
    const lines: string[] = []
    for (const paragraph of text.split(/\r?\n/)) {
      let line = ''
      for (const word of paragraph.split(/\s+/)) {
        const candidate = line ? `${line} ${word}` : word
        if (line && context.measureText(candidate).width > element.width) { lines.push(line); line = word } else line = candidate
      }
      lines.push(line)
    }
    return lines
  }
  let lines = wrap(size)
  if (content.fitText !== false) while (size > 8 && lines.length * size * 1.18 > element.height) { size -= 2; lines = wrap(size) }
  const x = align === 'left' ? 0 : align === 'right' ? element.width : element.width / 2
  const lineHeight = size * 1.18
  const y = Math.max(0, (element.height - lines.length * lineHeight) / 2) + size
  context.fillStyle = color(content.color, '#ffffff'); context.textAlign = align; context.textBaseline = 'alphabetic'
  lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight))
}

function drawMedia(context: CanvasRenderingContext2D, asset: MediaAsset, element: PresentationElement): void {
  const width = asset instanceof HTMLVideoElement ? asset.videoWidth : asset.naturalWidth
  const height = asset instanceof HTMLVideoElement ? asset.videoHeight : asset.naturalHeight
  if (!width || !height) return
  const fit = element.content.fit === 'contain' ? 'contain' : 'cover'
  const scale = fit === 'contain' ? Math.min(element.width / width, element.height / height) : Math.max(element.width / width, element.height / height)
  const targetWidth = width * scale, targetHeight = height * scale
  context.drawImage(asset, (element.width - targetWidth) / 2, (element.height - targetHeight) / 2, targetWidth, targetHeight)
}

export function drawSceneVideoFrame(context: CanvasRenderingContext2D, scene: PresentationScene, assets: Map<string, MediaAsset> = new Map()): void {
  context.clearRect(0, 0, scene.canvas.width, scene.canvas.height)
  context.fillStyle = color(scene.theme?.bg, '#101a2b'); context.fillRect(0, 0, scene.canvas.width, scene.canvas.height)
  const background = presentationAssetUrl(scene.theme?.backgroundImage)
  if (background && assets.has(background)) drawMedia(context, assets.get(background)!, { type: 'image', x: 0, y: 0, width: scene.canvas.width, height: scene.canvas.height, rotation: 0, visible: true, locked: false, opacity: 1, content: {} })
  for (const layer of scene.layers) {
    if (!layer.visible) continue
    for (const element of layer.elements) {
      if (!element.visible || element.type === 'audio') continue
      context.save(); context.globalAlpha = layer.opacity * element.opacity
      if (layer.blendMode && layer.blendMode !== 'normal') context.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation
      context.translate(element.x, element.y); context.rotate(element.rotation * Math.PI / 180)
      context.beginPath(); context.rect(0, 0, element.width, element.height); context.clip()
      if (element.type === 'text' || element.type === 'scripture' || element.type === 'overlay' || element.type === 'timer') drawText(context, element)
      else if (element.type === 'shape') { context.fillStyle = gradient(context, element); context.fillRect(0, 0, element.width, element.height) }
      else if (element.type === 'image' || element.type === 'video') { const src = presentationAssetUrl(element.content.src); if (src && assets.has(src)) drawMedia(context, assets.get(src)!, element) }
      context.restore()
    }
  }
}

async function loadAsset(source: string): Promise<MediaAsset> {
  if (presentationMediaType(source) === 'video') {
    const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.preload = 'auto'; if (/^https?:/i.test(source)) video.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('A video asset did not load in time.')), 15000); video.onloadeddata = () => { clearTimeout(timer); resolve() }; video.onerror = () => { clearTimeout(timer); reject(new Error('A video asset could not be decoded or is blocked by CORS.')) }; video.src = source; void video.play().catch(() => undefined) })
    return video
  }
  const image = new Image(); if (/^https?:/i.test(source)) image.crossOrigin = 'anonymous'
  await new Promise<void>((resolve, reject) => { const timer = setTimeout(() => reject(new Error('An image asset did not load in time.')), 15000); image.onload = () => { clearTimeout(timer); resolve() }; image.onerror = () => { clearTimeout(timer); reject(new Error('An image asset could not be decoded or is blocked by CORS.')) }; image.src = source })
  return image
}

export async function renderSceneVideo(scene: PresentationScene, options: SceneVideoExportOptions = {}): Promise<Blob> {
  if (!sceneVideoSupported()) throw new Error('Scene video export requires a browser with canvas capture and MediaRecorder support.')
  const duration = Number(options.durationSeconds ?? 10)
  if (!Number.isFinite(duration) || duration < 1 || duration > 300) throw new Error('Video duration must be between 1 and 300 seconds.')
  const fps = [15, 24, 30].includes(Number(options.fps)) ? Number(options.fps) : 30
  const scale = Math.min(1280 / scene.canvas.width, 720 / scene.canvas.height, 1)
  const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(scene.canvas.width * scale)); canvas.height = Math.max(1, Math.round(scene.canvas.height * scale))
  const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas rendering is unavailable.')
  const assets = new Map<string, MediaAsset>()
  const sources = new Set<string>()
  const add = (value: unknown) => { const source = presentationAssetUrl(value); if (source) sources.add(source) }
  add(scene.theme?.backgroundImage)
  scene.layers.filter((layer) => layer.visible).forEach((layer) => layer.elements.filter((element) => element.visible && (element.type === 'image' || element.type === 'video')).forEach((element) => add(element.content.src)))
  for (const source of sources) assets.set(source, await loadAsset(source))
  if (options.signal?.aborted) throw new Error('Video export was canceled.')
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type)) || ''
  const stream = canvas.captureStream(fps)
  const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 4_000_000 })
  const chunks: BlobPart[] = []
  let bytes = 0
  const cleanup = () => { stream.getTracks().forEach((track) => track.stop()); assets.forEach((asset) => { if (asset instanceof HTMLVideoElement) { asset.pause(); asset.removeAttribute('src'); asset.load() } }) }
  return new Promise<Blob>((resolve, reject) => {
    let timer: ReturnType<typeof setInterval> | undefined
    let failure: Error | undefined
    const finish = () => { if (timer) clearInterval(timer); if (recorder.state !== 'inactive') recorder.stop() }
    recorder.ondataavailable = (event) => { if (!event.data?.size) return; const remaining = BROWSER_RECORDING_MAX_BYTES - bytes; if (remaining <= 0) { failure = new Error('Video export exceeded 500 MB.'); finish(); return } chunks.push(event.data.size > remaining ? event.data.slice(0, remaining) : event.data); bytes += Math.min(event.data.size, remaining); if (bytes >= BROWSER_RECORDING_MAX_BYTES) { failure = new Error('Video export exceeded 500 MB.'); finish() } }
    recorder.onstop = () => { cleanup(); if (failure) { reject(failure); return } if (!bytes) { reject(new Error('The browser did not produce any video data.')); return } resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' })) }
    recorder.onerror = (event) => { failure = event.error || new Error('Video export failed.'); finish() }
    options.signal?.addEventListener('abort', () => { failure = new Error('Video export was canceled.'); finish() }, { once: true })
    const started = Date.now(); let frame = 0
    const draw = () => { if (options.signal?.aborted) { failure = new Error('Video export was canceled.'); finish(); return } context.save(); context.setTransform(scale, 0, 0, scale, 0, 0); drawSceneVideoFrame(context, scene, assets); context.restore(); const finished = ++frame * 1000 / fps >= duration * 1000; options.onProgress?.(finished ? 100 : Math.min(99, Math.round((Date.now() - started) / (duration * 1000) * 100))); if (finished) finish() }
    try { recorder.start(250); draw(); timer = setInterval(draw, 1000 / fps) } catch (error) { cleanup(); reject(error) }
  })
}

export function downloadSceneVideo(blob: Blob, title: string): void {
  if (!blob.size) throw new Error('No video data was rendered.')
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = sceneVideoFilename(title, blob.type); anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
