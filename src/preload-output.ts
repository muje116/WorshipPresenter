import { contextBridge, ipcRenderer } from 'electron'

type OutputAPI = {
  onOutputState: (cb: (payload: any) => void) => void
  onOutputAction: (cb: (payload: any) => void) => void
  onOutputMediaAction: (cb: (payload: any) => void) => void
  ready: (outId: number) => void
  setState: (outId: number, state: any) => void
  reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => void
}

contextBridge.exposeInMainWorld('worship', {
  outputs: {
    onOutputState: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-state', listener); return () => { ipcRenderer.removeListener('output-state', listener) } },
    onOutputAction: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-action', listener); return () => { ipcRenderer.removeListener('output-action', listener) } },
    onOutputMediaAction: (cb: (payload: any) => void) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-media-action', listener); return () => { ipcRenderer.removeListener('output-media-action', listener) } },
    ready: (outId: number) => ipcRenderer.send('output-ready', outId),
    setState: (outId: number, state: any) => ipcRenderer.send('output-set-state', { outId, state }),
    reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => ipcRenderer.send('output-performance', payload)
  } satisfies OutputAPI
})
