import { contextBridge, ipcRenderer } from 'electron'
import type { SourceFrame, SourceAudioLevel } from './shared/liveSources'

type OutputAPI = {
  onOutputState: (cb: (payload: any) => void) => void
  onOutputAction: (cb: (payload: any) => void) => void
  onOutputMediaAction: (cb: (payload: any) => void) => void
  onSourceFrame: (cb: (frame: SourceFrame) => void) => () => void
  onSourceAudioLevel: (cb: (level: SourceAudioLevel) => void) => () => void
  ready: (outId: number) => void
  setState: (outId: number, state: any) => void
  reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => void
}

contextBridge.exposeInMainWorld('worship', {
  outputs: {
    onOutputState: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-state', listener); return () => { ipcRenderer.removeListener('output-state', listener) } },
    onOutputAction: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-action', listener); return () => { ipcRenderer.removeListener('output-action', listener) } },
    onOutputMediaAction: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-media-action', listener); return () => { ipcRenderer.removeListener('output-media-action', listener) } },
    onSourceFrame: (cb) => { const listener = (_e: unknown, frame: SourceFrame) => cb(frame); ipcRenderer.on('source-frame', listener); return () => ipcRenderer.removeListener('source-frame', listener) },
    onSourceAudioLevel: (cb) => { const listener = (_e: unknown, level: SourceAudioLevel) => cb(level); ipcRenderer.on('source-audio-level', listener); return () => ipcRenderer.removeListener('source-audio-level', listener) },
    ready: (outId: number) => ipcRenderer.send('output-ready', outId),
    setState: (outId: number, state: any) => ipcRenderer.send('output-set-state', { outId, state }),
    reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => ipcRenderer.send('output-performance', payload)
  } satisfies OutputAPI,
  media: { readCanvasAsset: (filePath: string) => ipcRenderer.invoke('media.readCanvasAsset', filePath) },
})
