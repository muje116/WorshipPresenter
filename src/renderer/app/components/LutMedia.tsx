import React from 'react'
import { applyCubeLut, CubeLut, normalizeCubeLut } from '../../../shared/effects'
import { acquireCanvasMediaSource } from '../services/canvasMedia'

export type LutStatus = 'idle' | 'ready' | 'error'

export function useCanvasMediaSource(source: string, enabled: boolean): { url: string; error: string; pending: boolean } {
  const native = Boolean(enabled && source && /^file:/i.test(source) && (globalThis as any).window?.worship?.media?.readCanvasAsset)
  const [state, setState] = React.useState<{ source: string; url: string; error: string; pending: boolean }>({ source, url: source, error: '', pending: native })
  React.useEffect(() => {
    let active = true, release = () => {}
    setState({ source, url: source, error: '', pending: native })
    if (!native) return () => { active = false }
    acquireCanvasMediaSource(source).then((asset) => { if (!active) { asset.release(); return } release = asset.release; setState({ source, url: asset.url, error: '', pending: false }) }).catch((error) => { if (active) setState({ source, url: source, error: error instanceof Error ? error.message : 'Could not read local media for the 3D LUT.', pending: false }) })
    return () => { active = false; release() }
  }, [source, native])
  if (!enabled) return { url: source, error: '', pending: false }
  return state.source === source ? state : { url: source, error: '', pending: native }
}

const dimensions = (width: number, height: number, video: boolean) => {
  const maxWidth = video ? 960 : 1280, maxHeight = video ? 540 : 720
  const scale = Math.min(maxWidth / width, maxHeight / height, 1)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export const LutCanvas: React.FC<{ media: React.RefObject<HTMLImageElement | HTMLVideoElement | null>; mediaKey?: string; lut: CubeLut; strength?: number; style?: React.CSSProperties; onStatus?: (status: LutStatus) => void }> = ({ media, mediaKey, lut, strength = 100, style, onStatus }) => {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const statusRef = React.useRef(onStatus); statusRef.current = onStatus
  React.useEffect(() => {
    const canvas = canvasRef.current, asset = media.current
    if (!canvas || !asset) return
    let active = true, failed = false, lastTime = -1, lastWidth = 0, lastHeight = 0
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) { statusRef.current?.('error'); return }
    const video = asset instanceof HTMLVideoElement
    const draw = (force = false) => {
      if (!active || failed) return
      if (video && (asset as HTMLVideoElement).readyState < 2) return
      const width = video ? (asset as HTMLVideoElement).videoWidth : (asset as HTMLImageElement).naturalWidth
      const height = video ? (asset as HTMLVideoElement).videoHeight : (asset as HTMLImageElement).naturalHeight
      if (!width || !height) return
      const time = video ? (asset as HTMLVideoElement).currentTime : 0
      if (!force && lastTime === time && lastWidth === width && lastHeight === height) return
      const size = dimensions(width, height, video)
      if (canvas.width !== size.width || canvas.height !== size.height) { canvas.width = size.width; canvas.height = size.height }
      try {
        context.clearRect(0, 0, size.width, size.height); context.drawImage(asset, 0, 0, size.width, size.height)
        const frame = context.getImageData(0, 0, size.width, size.height)
        applyCubeLut(frame.data, lut, strength); context.putImageData(frame, 0, 0)
        lastTime = time; lastWidth = width; lastHeight = height; statusRef.current?.('ready')
      } catch { failed = true; statusRef.current?.('error') }
    }
    const refresh = () => draw(true)
    asset.addEventListener('load', refresh); asset.addEventListener('loadeddata', refresh); asset.addEventListener('seeked', refresh); asset.addEventListener('resize', refresh)
    statusRef.current?.('idle'); refresh()
    const timer = video ? window.setInterval(() => { if (!(asset as HTMLVideoElement).paused) draw() }, 1000 / 24) : undefined
    return () => { active = false; if (timer !== undefined) window.clearInterval(timer); asset.removeEventListener('load', refresh); asset.removeEventListener('loadeddata', refresh); asset.removeEventListener('seeked', refresh); asset.removeEventListener('resize', refresh) }
  }, [media, mediaKey, lut, strength])
  return <canvas ref={canvasRef} aria-hidden="true" data-testid="lut-canvas" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', ...style }} />
}

export const LutImage: React.FC<{ source: string; alt?: string; style: React.CSSProperties; lut: unknown; strength?: number }> = ({ source, alt = '', style, lut, strength }) => {
  const normalized = React.useMemo(() => normalizeCubeLut(lut), [lut])
  const { url, error, pending } = useCanvasMediaSource(source, Boolean(normalized))
  const mediaRef = React.useRef<HTMLImageElement | null>(null)
  const [status, setStatus] = React.useState<LutStatus>('idle')
  React.useLayoutEffect(() => { setStatus('idle') }, [source, lut])
  const failed = Boolean(error) || status === 'error'
  const cors = normalized && !failed && /^https?:/i.test(url) ? 'anonymous' : undefined
  const styleFit = style.objectFit || 'cover'
  const { filter, ...outer } = style
  if (!normalized) return <img src={source} alt={alt} style={style} />
  return <div data-lut-status={failed ? 'error' : status} title={failed ? '3D LUT unavailable; showing original media. Use a local asset or a CORS-enabled URL.' : undefined} style={{ ...outer, position: style.position === 'absolute' ? 'absolute' : 'relative', overflow: 'hidden' }}>
    <img ref={mediaRef} key={`${url}-${cors || 'direct'}`} src={pending ? undefined : url} alt={alt} crossOrigin={cors} onError={() => { if (!failed) setStatus('error') }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: styleFit, filter, opacity: status === 'ready' && !failed ? 0 : 1 }} />
    {!failed && <LutCanvas media={mediaRef} mediaKey={url} lut={normalized} strength={strength} style={{ objectFit: styleFit, filter, opacity: status === 'ready' ? 1 : 0 }} onStatus={setStatus} />}
  </div>
}
