export type BrowserRecordingSession = {
  outputId: number
  stream: MediaStream
  mimeType: string
  stop: () => Promise<Blob>
  cancel: () => void
  onEnded: (listener: (blob: Blob, reason: string) => void) => () => void
  onError: (listener: (error: Error) => void) => () => void
}

export const BROWSER_RECORDING_MAX_BYTES = 500 * 1024 * 1024
export const BROWSER_RECORDING_MAX_MS = 60 * 60 * 1000

export function browserRecordingSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== 'undefined'
}

export async function startBrowserRecording(outputId: number): Promise<BrowserRecordingSession> {
  if (!Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) throw new Error('Choose an output between 1 and 64.')
  if (!browserRecordingSupported()) throw new Error('Browser recording requires a secure browser with screen sharing and MediaRecorder support.')
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type)) || ''
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', preferCurrentTab: true } as MediaTrackConstraints, audio: false })
  if (!stream.getVideoTracks().length) { stream.getTracks().forEach((track) => track.stop()); throw new Error('No video track was shared.') }
  let recorder: MediaRecorder
  try { recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 4_000_000 }) }
  catch (error) { stream.getTracks().forEach((track) => track.stop()); throw error }
  const chunks: BlobPart[] = []
  const endedListeners = new Set<(blob: Blob, reason: string) => void>()
  const errorListeners = new Set<(error: Error) => void>()
  let bytes = 0, reason = 'stopped', canceled = false, stopping = false
  let complete: (blob: Blob) => void = () => undefined
  const result = new Promise<Blob>((resolve) => { complete = resolve })
  const stop = (nextReason = 'stopped'): Promise<Blob> => {
    if (stopping) return result
    stopping = true; reason = nextReason
    clearTimeout(limitTimer)
    if (recorder.state !== 'inactive') recorder.stop()
    stream.getTracks().forEach((track) => track.stop())
    return result
  }
  const limitTimer = setTimeout(() => { void stop('time limit') }, BROWSER_RECORDING_MAX_MS)
  recorder.ondataavailable = (event) => {
    if (!event.data?.size || canceled) return
    chunks.push(event.data); bytes += event.data.size
    if (bytes >= BROWSER_RECORDING_MAX_BYTES) void stop('size limit')
  }
  recorder.onstop = () => {
    clearTimeout(limitTimer)
    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' })
    complete(blob)
    if (!canceled) endedListeners.forEach((listener) => listener(blob, reason))
  }
  recorder.onerror = (event) => {
    const error = event.error || new Error('The browser recording failed.')
    errorListeners.forEach((listener) => listener(error))
    void stop('recording error')
  }
  stream.getVideoTracks()[0].addEventListener('ended', () => { void stop('sharing ended') }, { once: true })
  try { recorder.start(1000) } catch (error) { clearTimeout(limitTimer); stream.getTracks().forEach((track) => track.stop()); throw error }
  return {
    outputId, stream, mimeType: recorder.mimeType || mimeType || 'video/webm', stop: () => stop(),
    cancel: () => { canceled = true; void stop('canceled') },
    onEnded: (listener) => { endedListeners.add(listener); return () => { endedListeners.delete(listener) } },
    onError: (listener) => { errorListeners.add(listener); return () => { errorListeners.delete(listener) } },
  }
}

export function downloadBrowserRecording(blob: Blob, outputId: number): void {
  if (!blob.size) throw new Error('No recording data was captured.')
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const extension = blob.type.includes('mp4') ? 'mp4' : 'webm'
  anchor.href = url
  anchor.download = `worship-output-${outputId}-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
