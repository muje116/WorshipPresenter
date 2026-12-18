export type AudioReactiveStatus = { active: boolean; level: number; error?: string; deviceId?: string }
const listeners = new Set<(status: AudioReactiveStatus) => void>()
let status: AudioReactiveStatus = { active: false, level: 0 }
let stream: MediaStream | undefined, context: AudioContext | undefined, timer: ReturnType<typeof setInterval> | undefined
let request = 0
const publish = (next: AudioReactiveStatus) => { status = next; listeners.forEach((listener) => listener(status)) }

export function audioReactiveStatus(): AudioReactiveStatus { return status }
export function subscribeAudioReactive(listener: (status: AudioReactiveStatus) => void): () => void { listeners.add(listener); listener(status); return () => listeners.delete(listener) }
export async function listAudioInputs(): Promise<Array<{ id: string; label: string }>> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  return (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput').map((device, index) => ({ id: device.deviceId, label: device.label || `Audio input ${index + 1}` }))
}

export function audioRms(samples: ArrayLike<number>, byte = false): number {
  if (!samples.length) return 0
  let total = 0
  for (let index = 0; index < samples.length; index++) { const value = byte ? (samples[index] - 128) / 128 : samples[index]; total += value * value }
  return Math.max(0, Math.min(1, Math.sqrt(total / samples.length) * 4))
}

export function stopAudioReactive(error?: string): void {
  request++
  if (timer !== undefined) clearInterval(timer); timer = undefined
  stream?.getTracks().forEach((track) => track.stop()); stream = undefined
  if (context && context.state !== 'closed') void context.close().catch(() => undefined); context = undefined
  publish({ active: false, level: 0, ...(error ? { error } : {}) })
}

export async function startAudioReactive(deviceId = ''): Promise<void> {
  if (status.active && (status.deviceId || '') === deviceId) return
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Audio input is unavailable in this environment.')
  const Audio = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext
  if (!Audio) throw new Error('Audio analysis is unavailable in this browser.')
  stopAudioReactive()
  const current = ++request
  let acquired: MediaStream | undefined, created: AudioContext | undefined
  try {
    acquired = await navigator.mediaDevices.getUserMedia({ video: false, audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    if (current !== request) { acquired.getTracks().forEach((track) => track.stop()); return }
    created = new Audio() as AudioContext
    if (created.state === 'suspended') await created.resume()
    if (current !== request) { acquired.getTracks().forEach((track) => track.stop()); if (created.state !== 'closed') void created.close().catch(() => undefined); return }
    const analyser = created.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.5
    created.createMediaStreamSource(acquired).connect(analyser)
    stream = acquired; context = created
    const track = acquired.getAudioTracks()[0]
    const resolved = track?.getSettings?.().deviceId || deviceId
    track?.addEventListener('ended', () => { if (current === request) stopAudioReactive('The audio input disconnected.') }, { once: true })
    const floats = new Float32Array(analyser.fftSize), bytes = new Uint8Array(analyser.fftSize)
    timer = setInterval(() => {
      if (current !== request) return
      if (typeof analyser.getFloatTimeDomainData === 'function') { analyser.getFloatTimeDomainData(floats); publish({ active: true, level: audioRms(floats), deviceId: resolved }) }
      else { analyser.getByteTimeDomainData(bytes); publish({ active: true, level: audioRms(bytes, true), deviceId: resolved }) }
    }, 100)
    if (typeof timer === 'object' && 'unref' in timer) (timer as any).unref()
    publish({ active: true, level: 0, deviceId: resolved })
  } catch (error) {
    acquired?.getTracks().forEach((track) => track.stop()); if (created && created.state !== 'closed') void created.close().catch(() => undefined)
    if (current !== request) return
    const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
    const message = name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'Audio input permission was denied. Check system privacy settings.' : name === 'NotFoundError' || name === 'DevicesNotFoundError' ? 'No audio input was found.' : error instanceof Error ? error.message : 'Audio input could not start.'
    publish({ active: false, level: 0, error: message }); throw new Error(message)
  }
}
