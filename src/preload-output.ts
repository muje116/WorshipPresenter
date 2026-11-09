import { contextBridge, ipcRenderer } from 'electron'

type OutputAPI = {
  onOutputState: (cb: (payload: any) => void) => void
  onOutputAction: (cb: (payload: any) => void) => void
  onOutputMediaAction: (cb: (payload: any) => void) => void
  setState: (outId: number, state: any) => void
  reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => void
}

contextBridge.exposeInMainWorld('worship', {
  outputs: {
    onOutputState: (cb: (payload: any) => void) => ipcRenderer.on('output-state', (_e, payload) => cb(payload)),
    onOutputAction: (cb: (payload: any) => void) => ipcRenderer.on('output-action', (_e, payload) => cb(payload)),
    onOutputMediaAction: (cb: (payload: any) => void) => ipcRenderer.on('output-media-action', (_e, payload) => cb(payload)),
    setState: (outId: number, state: any) => ipcRenderer.send('output-set-state', { outId, state }),
    reportPerformance: (payload: { framesPerSecond: number; renderLatencyMs: number | null; measuredAt: number }) => ipcRenderer.send('output-performance', payload)
  } satisfies OutputAPI
})
