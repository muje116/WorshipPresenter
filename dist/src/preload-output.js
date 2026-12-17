"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld('worship', {
    outputs: {
        onOutputState: (cb) => { const listener = (_e, payload) => cb(payload); electron_1.ipcRenderer.on('output-state', listener); return () => { electron_1.ipcRenderer.removeListener('output-state', listener); }; },
        onOutputAction: (cb) => { const listener = (_e, payload) => cb(payload); electron_1.ipcRenderer.on('output-action', listener); return () => { electron_1.ipcRenderer.removeListener('output-action', listener); }; },
        onOutputMediaAction: (cb) => { const listener = (_e, payload) => cb(payload); electron_1.ipcRenderer.on('output-media-action', listener); return () => { electron_1.ipcRenderer.removeListener('output-media-action', listener); }; },
        onSourceFrame: (cb) => { const listener = (_e, frame) => cb(frame); electron_1.ipcRenderer.on('source-frame', listener); return () => electron_1.ipcRenderer.removeListener('source-frame', listener); },
        ready: (outId) => electron_1.ipcRenderer.send('output-ready', outId),
        setState: (outId, state) => electron_1.ipcRenderer.send('output-set-state', { outId, state }),
        reportPerformance: (payload) => electron_1.ipcRenderer.send('output-performance', payload)
    }
});
