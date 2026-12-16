"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDisplayInfo = getDisplayInfo;
exports.createOutputWindow = createOutputWindow;
exports.destroyOutputWindow = destroyOutputWindow;
exports.markOutputStateSent = markOutputStateSent;
exports.updateOutputPerformance = updateOutputPerformance;
exports.getOutputWindows = getOutputWindows;
exports.getOutputWindowsArray = getOutputWindowsArray;
exports.assignOutputToDisplay = assignOutputToDisplay;
exports.recoverDisconnectedOutputs = recoverDisconnectedOutputs;
exports.createOrShowOutputOnDisplay = createOrShowOutputOnDisplay;
exports.getOutputWindowList = getOutputWindowList;
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const displays_1 = require("../shared/displays");
const outputWindows = new Map();
const outputHealth = new Map();
const outputPreloadPath = path_1.default.join(__dirname, '../preload-output.js');
const rendererOutputEntryPath = path_1.default.join(__dirname, '../../renderer/app/output.html');
function getDisplayInfo() {
    const allDisplays = electron_1.screen.getAllDisplays();
    const primary = electron_1.screen.getPrimaryDisplay();
    return allDisplays.map(d => ({
        id: d.id,
        label: d.label || (d.internal ? 'Built-in Display' : `Display ${d.id}`),
        bounds: d.bounds,
        size: d.size,
        nativeSize: (0, displays_1.displayNativeSize)(d),
        workArea: d.workArea,
        isPrimary: d.id === primary.id,
        scaleFactor: d.scaleFactor,
        internal: d.internal,
        rotation: d.rotation,
        touchSupport: d.touchSupport,
        displayFrequency: d.displayFrequency || 60
    }));
}
function createOutputWindow(displayId, options = {}) {
    const requested = options.outId;
    if (Number.isSafeInteger(requested) && Number(requested) > 0 && Number(requested) <= 64) {
        const existing = outputWindows.get(Number(requested));
        if (existing && !existing.isDestroyed()) {
            if (displayId != null)
                assignOutputToDisplay(Number(requested), displayId);
            if (options.fullScreen)
                existing.setFullScreen(true);
            existing.show();
            return Number(requested);
        }
    }
    const validRequested = Number.isSafeInteger(requested) && Number(requested) > 0 && Number(requested) <= 64;
    let outId = validRequested ? Number(requested) : 1;
    if (!validRequested) {
        while (outputWindows.has(outId) && outId <= 64)
            outId++;
        if (outId > 64)
            throw new Error('No output window IDs are available.');
    }
    outputHealth.set(outId, { status: 'loading', lastStateUpdateAt: null });
    let targetDisplay = displayId != null
        ? electron_1.screen.getAllDisplays().find(d => d.id === displayId)
        : options.fullScreen ? electron_1.screen.getPrimaryDisplay() : undefined;
    const bounds = options.fullScreen && targetDisplay ? targetDisplay.bounds : targetDisplay?.workArea || { x: 0, y: 0, width: 960, height: 540 };
    const width = options.fullScreen ? bounds.width : Math.min(Math.round(bounds.width * 0.8), 1920);
    const height = options.fullScreen ? bounds.height : Math.min(Math.round(bounds.height * 0.8), 1080);
    const w = new electron_1.BrowserWindow({
        width,
        height,
        x: options.fullScreen ? bounds.x : bounds.x + 50,
        y: options.fullScreen ? bounds.y : bounds.y + 50,
        minWidth: 320,
        minHeight: 180,
        frame: true,
        resizable: true,
        minimizable: true,
        maximizable: true,
        closable: true,
        transparent: true,
        backgroundColor: '#00000000',
        webPreferences: {
            preload: outputPreloadPath,
            contextIsolation: true,
            nodeIntegration: false,
        },
        show: options.show ?? true,
    });
    void w.loadFile(rendererOutputEntryPath, { query: { out: String(outId) } }).catch((error) => {
        const current = outputHealth.get(outId);
        if (current)
            outputHealth.set(outId, { ...current, status: 'load-error', lastError: String(error) });
    });
    w.webContents.once('did-finish-load', () => {
        const current = outputHealth.get(outId);
        if (current && current.status === 'loading')
            outputHealth.set(outId, { ...current, status: 'ready', lastError: undefined });
    });
    w.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3)
            return;
        const current = outputHealth.get(outId);
        if (current)
            outputHealth.set(outId, { ...current, status: 'load-error', lastError: `${errorDescription} (${errorCode})` });
    });
    w.webContents.on('render-process-gone', (_event, details) => {
        const current = outputHealth.get(outId);
        if (current)
            outputHealth.set(outId, { ...current, status: 'crashed', lastError: details.reason });
    });
    w.on('unresponsive', () => {
        const current = outputHealth.get(outId);
        if (current && current.status !== 'crashed')
            outputHealth.set(outId, { ...current, status: 'unresponsive' });
    });
    w.on('responsive', () => {
        const current = outputHealth.get(outId);
        if (current && (current.status === 'unresponsive' || current.status === 'loading'))
            outputHealth.set(outId, { ...current, status: 'ready', lastError: undefined });
    });
    if (options.fullScreen) {
        w.once('ready-to-show', () => {
            w.setBounds(bounds);
            w.setFullScreen(true);
            w.show();
        });
    }
    outputWindows.set(outId, w);
    w.on('closed', () => {
        outputWindows.delete(outId);
        outputHealth.delete(outId);
    });
    return outId;
}
function destroyOutputWindow(outId) {
    const w = outputWindows.get(outId);
    if (!w || w.isDestroyed())
        return false;
    w.close();
    outputWindows.delete(outId);
    outputHealth.delete(outId);
    return true;
}
function markOutputStateSent(outId) {
    const current = outputHealth.get(outId);
    if (current)
        outputHealth.set(outId, { ...current, lastStateUpdateAt: Date.now() });
}
function updateOutputPerformance(outId, value) {
    const current = outputHealth.get(outId);
    if (!current || !value || typeof value !== 'object')
        return;
    const candidate = value;
    const framesPerSecond = Number(candidate.framesPerSecond);
    const rawLatency = candidate.renderLatencyMs;
    const renderLatencyMs = rawLatency == null ? null : Number(rawLatency);
    if (!Number.isFinite(framesPerSecond) || framesPerSecond < 0 || framesPerSecond > 240)
        return;
    if (renderLatencyMs !== null && (!Number.isFinite(renderLatencyMs) || renderLatencyMs < 0 || renderLatencyMs > 10000))
        return;
    const measuredAt = Number(candidate.measuredAt);
    outputHealth.set(outId, {
        ...current,
        performance: {
            framesPerSecond: Math.round(framesPerSecond),
            renderLatencyMs: renderLatencyMs === null ? null : Math.round(renderLatencyMs * 10) / 10,
            measuredAt: Number.isFinite(measuredAt) && Math.abs(Date.now() - measuredAt) < 60000 ? measuredAt : Date.now(),
        },
    });
}
function getOutputWindows() {
    return outputWindows;
}
function getOutputWindowsArray() {
    return Array.from(outputWindows.values()).filter(w => !w.isDestroyed());
}
function assignOutputToDisplay(outId, displayId) {
    const w = outputWindows.get(outId);
    if (!w || w.isDestroyed())
        return false;
    const allDisplays = electron_1.screen.getAllDisplays();
    const target = allDisplays.find(d => d.id === displayId);
    if (!target)
        return false;
    const wasFullscreen = w.isFullScreen();
    if (wasFullscreen)
        w.setFullScreen(false);
    w.setBounds(target.bounds);
    if (wasFullscreen)
        w.setFullScreen(true);
    w.show();
    return true;
}
function recoverDisconnectedOutputs() {
    const displays = electron_1.screen.getAllDisplays();
    const primary = electron_1.screen.getPrimaryDisplay();
    const recovered = [];
    for (const [outId, win] of outputWindows.entries()) {
        if (!win || win.isDestroyed())
            continue;
        const bounds = win.getBounds();
        const visible = displays.some((display) => {
            const overlapWidth = Math.max(0, Math.min(bounds.x + bounds.width, display.workArea.x + display.workArea.width) - Math.max(bounds.x, display.workArea.x));
            const overlapHeight = Math.max(0, Math.min(bounds.y + bounds.height, display.workArea.y + display.workArea.height) - Math.max(bounds.y, display.workArea.y));
            return overlapWidth > 80 && overlapHeight > 80;
        });
        if (visible)
            continue;
        const wasFullscreen = win.isFullScreen();
        win.setFullScreen(false);
        win.setBounds(wasFullscreen ? primary.bounds : primary.workArea);
        if (wasFullscreen)
            win.setFullScreen(true);
        win.show();
        recovered.push(outId);
    }
    return recovered;
}
function createOrShowOutputOnDisplay(displayId, fullScreen = true) {
    const existing = getOutputWindowList().find((item) => item.displayId === displayId);
    if (existing) {
        const w = outputWindows.get(existing.id);
        const target = electron_1.screen.getAllDisplays().find(d => d.id === displayId);
        if (w && !w.isDestroyed()) {
            if (target)
                w.setBounds(target.bounds);
            if (fullScreen)
                w.setFullScreen(true);
            else if (w.isFullScreen())
                w.setFullScreen(false);
            w.show();
            return existing.id;
        }
    }
    return createOutputWindow(displayId, { fullScreen });
}
function getOutputWindowList() {
    return Array.from(outputWindows.keys()).map(id => {
        const w = outputWindows.get(id);
        if (!w || w.isDestroyed())
            return null;
        const bounds = w.getBounds();
        const isFullScreen = w.isFullScreen();
        const display = typeof electron_1.screen.getDisplayMatching === 'function' ? electron_1.screen.getDisplayMatching(bounds) : electron_1.screen.getDisplayNearestPoint({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
        return {
            id,
            bounds,
            isFullScreen,
            displayId: display.id,
            displayLabel: display.label || `Display ${display.id}`,
            health: outputHealth.get(id) || { status: w.webContents.isLoading() ? 'loading' : 'ready', lastStateUpdateAt: null }
        };
    }).filter(Boolean);
}
