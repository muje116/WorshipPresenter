import { LocalTranscriptAssembler, SpeechEngine, SpeechTranscription } from '../../../shared/liveScripture'

export type SpeechState = 'idle' | 'starting' | 'listening' | 'reconnecting' | 'error'
export type SpeechCallbacks = {
  onState: (state: SpeechState, message?: string) => void
  onText: (payload: { final: string; interim: string; confidence?: number; engine: SpeechEngine }) => void
  onLevel: (level: number) => void
  onDevices: (devices: MediaDeviceInfo[]) => void
}
export type SpeechOptions = { engine: SpeechEngine; deviceId?: string; language: string; endpoint?: string }
type BrowserRecognition = {
  continuous: boolean; interimResults: boolean; lang: string; maxAlternatives: number
  onstart: (() => void) | null; onend: (() => void) | null; onerror: ((event: any) => void) | null
  onresult: ((event: any) => void) | null; start: () => void; stop: () => void; abort: () => void
}

const root = () => typeof window !== 'undefined' ? window as any : undefined
const browserRecognition = (): (new () => BrowserRecognition) | undefined => root()?.SpeechRecognition || root()?.webkitSpeechRecognition
export const browserSpeechAvailable = (): boolean => Boolean(browserRecognition())

const getAudioContext = (): typeof AudioContext | undefined => root()?.AudioContext || root()?.webkitAudioContext
const normalize = (text: string) => text.toLowerCase().replace(/[.,!?;:"“”‘’]/g, '').replace(/\s+/g, ' ').trim()

export const encodeWav = (samples: Float32Array, sampleRate = 16000): ArrayBuffer => {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) => { for (let index = 0; index < text.length; index++) view.setUint8(offset + index, text.charCodeAt(index)) }
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVE'); write(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, samples.length * 2, true)
  samples.forEach((sample, index) => { const value = Math.max(-1, Math.min(1, sample)); view.setInt16(44 + index * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true) })
  return buffer
}

export const downsample = (input: Float32Array, sourceRate: number, targetRate = 16000): Float32Array => {
  if (sourceRate === targetRate) return input.slice()
  const ratio = sourceRate / targetRate
  const length = Math.max(0, Math.round(input.length / ratio))
  const output = new Float32Array(length)
  for (let index = 0; index < length; index++) {
    const position = index * ratio
    const left = Math.floor(position)
    const right = Math.min(input.length - 1, left + 1)
    const fraction = position - left
    output[index] = input[left] * (1 - fraction) + input[right] * fraction
  }
  return output
}

export class LiveSpeechService {
  private callbacks: SpeechCallbacks
  private active = false
  private generation = 0
  private state: SpeechState = 'idle'
  private options: SpeechOptions | null = null
  private stream: MediaStream | null = null
  private context: AudioContext | null = null
  private processor: ScriptProcessorNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private gain: GainNode | null = null
  private recognition: BrowserRecognition | null = null
  private interval: ReturnType<typeof setInterval> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private samples: Float32Array = new Float32Array(0)
  private assembler = new LocalTranscriptAssembler()
  private inFlight = false
  private lastVoice = 0
  private lastLocal = 0
  private lastNativeFinal = ''
  private lastNativeInterim = ''
  private failures = 0
  private nativeRestarts = 0
  private lastNativeRestart = 0

  constructor(callbacks: SpeechCallbacks) { this.callbacks = callbacks }

  get currentState() { return this.state }

  private emit(state: SpeechState, message?: string) { this.state = state; this.callbacks.onState(state, message) }

  async refreshDevices(): Promise<MediaDeviceInfo[]> {
    if (!root()?.navigator?.mediaDevices?.enumerateDevices) return []
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((item) => item.kind === 'audioinput')
    this.callbacks.onDevices(devices)
    return devices
  }

  async start(options: SpeechOptions) {
    this.stop(false)
    const generation = ++this.generation
    this.active = true
    this.options = options
    this.failures = 0
    this.nativeRestarts = 0
    this.lastNativeFinal = ''
    this.lastNativeInterim = ''
    this.assembler.reset()
    this.emit('starting')
    if (options.engine === 'browser' && !browserSpeechAvailable()) {
      this.fail('Browser speech recognition is unavailable. Choose Local Whisper for private, offline transcription.'); return
    }
    if (!root()?.navigator?.mediaDevices?.getUserMedia) { this.fail('Microphone access is unavailable. Use the desktop app or a secure browser context.'); return }
    try {
      const constraints: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: true, autoGainControl: false }
      if (options.deviceId && options.engine === 'local') constraints.deviceId = { exact: options.deviceId }
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: constraints, video: false })
      if (!this.active || generation !== this.generation) { this.stream.getTracks().forEach((track) => track.stop()); return }
      this.stream.getAudioTracks().forEach((track) => { track.onended = () => { if (this.active) this.fail('The microphone was disconnected. Reconnect it and start listening again.') } })
      await this.refreshDevices().catch(() => [])
      if (options.engine === 'browser') { await this.startMeter(generation); if (this.active) this.startNative(generation) }
      else await this.startLocal(generation)
    } catch (error) {
      if (generation !== this.generation) return
      const name = (error as Error)?.name
      const message = name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'Microphone permission was denied. Allow microphone access in your operating system and try again.'
        : name === 'NotFoundError' || name === 'DevicesNotFoundError' ? 'No microphone was found. Connect a microphone and refresh devices.'
        : name === 'NotReadableError' ? 'The microphone is busy or unavailable. Close other apps using it and try again.'
        : (error as Error)?.message || 'Could not start the microphone.'
      this.fail(message)
    }
  }

  private startNative(generation: number) {
    const Recognition = browserRecognition()
    if (!Recognition) { this.fail('Browser speech recognition is unavailable. Choose Local Whisper.'); return }
    const recognition = new Recognition()
    this.recognition = recognition
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = this.options?.language || 'en-US'
    recognition.maxAlternatives = 1
    recognition.onstart = () => { if (this.active && generation === this.generation) this.emit('listening') }
    recognition.onresult = (event) => {
      if (!this.active || generation !== this.generation) return
      let final = ''
      let interim = ''
      let confidence: number | undefined
      for (let index = event.resultIndex || 0; index < event.results.length; index++) {
        const result = event.results[index]
        const text = String(result[0]?.transcript || '').trim()
        if (!text) continue
        if (result.isFinal) { final += `${final ? ' ' : ''}${text}`; confidence = typeof result[0]?.confidence === 'number' ? result[0].confidence : confidence }
        else interim += `${interim ? ' ' : ''}${text}`
      }
      if (final && normalize(final) === normalize(this.lastNativeFinal)) final = ''
      if (final) { this.lastNativeFinal = final; this.lastNativeInterim = '' }
      if (interim) this.lastNativeInterim = interim
      if (final || interim) {
        this.nativeRestarts = 0
        this.callbacks.onText({ final, interim, confidence, engine: 'browser' })
        if (interim) this.callbacks.onLevel(0.45)
      }
    }
    recognition.onerror = (event) => {
      if (!this.active || generation !== this.generation || event.error === 'aborted') return
      if (event.error === 'no-speech') return
      const message = event.error === 'not-allowed' || event.error === 'service-not-allowed' ? 'Browser speech is blocked by this runtime or permissions. Use Local Whisper for private offline speech.'
        : event.error === 'network' ? 'Browser speech could not reach its provider. Use Local Whisper to work offline.'
        : event.error === 'audio-capture' ? 'The microphone could not be captured. Check device access and other applications.'
        : `Speech recognition error: ${event.error || 'unknown'}.`
      this.fail(message)
    }
    recognition.onend = () => {
      if (!this.active || generation !== this.generation) return
      const now = Date.now()
      if (now - this.lastNativeRestart > 10000) this.nativeRestarts = 0
      this.nativeRestarts++
      this.lastNativeRestart = now
      this.lastNativeFinal = ''
      this.emit('reconnecting', 'Restarting browser speech after silence…')
      this.retry = setTimeout(() => { if (this.active && generation === this.generation) this.startNative(generation) }, this.nativeRestarts > 3 ? 2500 : 400)
    }
    try { recognition.start() } catch (error) { this.fail((error as Error)?.message || 'Browser speech could not start.') }
  }

  private async startLocal(generation: number) {
    const api = root()?.worship?.speech
    if (!api?.transcribe) { this.fail('Local Whisper requires the desktop app. Use browser speech or run WorshipPresenter in Electron.'); return }
    let status = await api.status(this.options?.endpoint)
    if (!status.available) {
      const start = await api.start(this.options?.endpoint)
      if (start.message && !start.running && !start.available && start.message.includes('port 8787')) { this.fail(start.message); return }
      if (start.failed) { this.fail(start.message || 'Local Whisper failed to load. Install it in Live Scripture settings.'); return }
      for (let attempt = 0; attempt < 45; attempt++) {
        if (!this.active || generation !== this.generation) return
        await new Promise((resolve) => setTimeout(resolve, 1000))
        status = await api.status(this.options?.endpoint)
        if (status.available || status.failed) break
      }
    }
    if (!this.active || generation !== this.generation) return
    if (!status.available) { this.fail(status.message || 'Local Whisper is not ready. Choose Install local engine in Live Scripture settings, then try again.'); return }
    await this.startMeter(generation)
    if (!this.active || generation !== this.generation) return
    this.lastVoice = 0
    this.lastLocal = 0
    this.interval = setInterval(() => { void this.processLocal(generation) }, 1800)
    this.emit('listening')
  }

  private async startMeter(generation: number) {
    const Audio = getAudioContext()
    if (!Audio) { if (this.options?.engine === 'local') this.fail('Audio capture is not available in this browser.'); return }
    this.context = new Audio()
    await this.context.resume()
    if (!this.active || generation !== this.generation || !this.stream) return
    this.source = this.context.createMediaStreamSource(this.stream)
    this.processor = this.context.createScriptProcessor(4096, 1, 1)
    this.gain = this.context.createGain()
    this.gain.gain.value = 0
    this.processor.onaudioprocess = (event) => {
      if (!this.active || generation !== this.generation) return
      const input = event.inputBuffer.getChannelData(0)
      let sum = 0
      for (let index = 0; index < input.length; index++) sum += input[index] * input[index]
      const rms = Math.sqrt(sum / input.length)
      this.callbacks.onLevel(Math.min(1, rms * 8))
      if (rms > 0.008) this.lastVoice = Date.now()
      const down = downsample(input, event.inputBuffer.sampleRate)
      const combined = new Float32Array(this.samples.length + down.length)
      combined.set(this.samples); combined.set(down, this.samples.length)
      const max = 16000 * 4
      this.samples = combined.length > max ? combined.slice(combined.length - max) : combined
    }
    this.source.connect(this.processor)
    this.processor.connect(this.gain)
    this.gain.connect(this.context.destination)
  }

  private async processLocal(generation: number) {
    if (!this.active || generation !== this.generation || this.inFlight) return
    const now = Date.now()
    if (now - this.lastVoice > 1800 && this.lastVoice) {
      const final = this.assembler.flush()
      if (final) this.callbacks.onText({ final, interim: '', engine: 'local' })
      this.lastVoice = 0
      this.samples = new Float32Array(0)
      return
    }
    if (!this.lastVoice || this.samples.length < 16000 * 1.8 || now - this.lastLocal < 1600) return
    const api = root()?.worship?.speech
    if (!api?.transcribe) return
    const audio = encodeWav(this.samples.slice(-16000 * 3))
    this.inFlight = true
    this.lastLocal = now
    try {
      const result: SpeechTranscription = await api.transcribe({ audio, language: this.options?.language || 'en', endpoint: this.options?.endpoint })
      if (!this.active || generation !== this.generation) return
      if (result.text) {
        const merged = this.assembler.push(result.text)
        this.callbacks.onText({ final: merged.final, interim: merged.interim, confidence: result.confidence, engine: 'local' })
      }
      this.failures = 0
    } catch (error) {
      if (!this.active || generation !== this.generation) return
      this.failures++
      if (this.failures >= 3) this.fail((error as Error)?.message || 'Local speech stopped responding.')
      else this.emit('reconnecting', 'Local speech is retrying…')
    } finally { this.inFlight = false }
  }

  private fail(message: string) { this.stop(true); this.emit('error', message) }

  stop(emit = true) {
    this.active = false
    this.generation++
    if (this.interval) clearInterval(this.interval)
    if (this.retry) clearTimeout(this.retry)
    this.interval = null; this.retry = null
    if (this.recognition) {
      const recognition = this.recognition
      recognition.onend = null; recognition.onerror = null; recognition.onresult = null; recognition.onstart = null
      try { recognition.abort() } catch { /* already stopped */ }
      this.recognition = null
    }
    this.stream?.getTracks().forEach((track) => { track.onended = null; track.stop() })
    this.stream = null
    if (this.processor) { this.processor.onaudioprocess = null; try { this.processor.disconnect() } catch { /* already disconnected */ } }
    if (this.source) { try { this.source.disconnect() } catch { /* already disconnected */ } }
    if (this.gain) { try { this.gain.disconnect() } catch { /* already disconnected */ } }
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => undefined)
    this.processor = null; this.source = null; this.gain = null; this.context = null
    const final = this.assembler.flush()
    if (final && emit) this.callbacks.onText({ final, interim: '', engine: 'local' })
    if (this.lastNativeInterim && emit) this.callbacks.onText({ final: this.lastNativeInterim, interim: '', engine: 'browser' })
    this.lastNativeInterim = ''
    this.samples = new Float32Array(0)
    this.callbacks.onLevel(0)
    if (emit) this.emit('idle')
  }
}
