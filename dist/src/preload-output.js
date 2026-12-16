"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld('worship', {
    outputs: {
        onOutputState: (cb) => electron_1.ipcRenderer.on('output-state', (_e, payload) => cb(payload)),
        onOutputAction: (cb) => electron_1.ipcRenderer.on('output-action', (_e, payload) => cb(payload)),
        onOutputMediaAction: (cb) => electron_1.ipcRenderer.on('output-media-action', (_e, payload) => cb(payload)),
        setState: (outId, state) => electron_1.ipcRenderer.send('output-set-state', { outId, state }),
        reportPerformance: (payload) => electron_1.ipcRenderer.send('output-performance', payload)
    }
});
