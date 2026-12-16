"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMainWindow = getMainWindow;
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const db_1 = require("./db");
const ipc_1 = require("./ipc");
const windowManager_1 = require("./windowManager");
const osc_1 = require("./osc");
const liveScripture_1 = require("./liveScripture");
const presentationRepository_1 = require("./presentationRepository");
let mainWindow = null;
let splashWindow = null;
const operatorPreloadPath = path_1.default.join(__dirname, '../preload.js');
const rendererEntryPath = path_1.default.join(__dirname, '../../renderer/app/index.html');
function getMainWindow() {
    return mainWindow;
}
function createSplashWindow() {
    splashWindow = new electron_1.BrowserWindow({
        width: 420,
        height: 280,
        frame: false,
        resizable: false,
        alwaysOnTop: true,
        backgroundColor: '#0b1326',
        show: true,
    });
    const html = `
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          html, body { margin: 0; height: 100%; background: #0b1326; color: #dae2fd; font-family: "Segoe UI", Arial, sans-serif; }
          body { display: grid; place-items: center; }
          .loader { width: 320px; text-align: center; }
          .brand { font-size: 24px; font-weight: 800; margin-bottom: 6px; }
          .sub { color: #c6c5d4; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 24px; }
          .bar { height: 7px; border-radius: 999px; background: #171f33; overflow: hidden; border: 1px solid #454652; }
          .fill { height: 100%; width: 45%; border-radius: inherit; background: linear-gradient(90deg, #bbc3ff, #5e75ff); animation: load 1.2s ease-in-out infinite; }
          .status { margin-top: 14px; color: #a8b0cc; font-size: 13px; }
          @keyframes load { 0% { transform: translateX(-120%); } 100% { transform: translateX(240%); } }
        </style>
      </head>
      <body>
        <div class="loader">
          <div class="brand">WorshipPresenter</div>
          <div class="sub">Preparing sanctuary control</div>
          <div class="bar"><div class="fill"></div></div>
          <div class="status">Loading songs, media, Bibles, and displays...</div>
        </div>
      </body>
    </html>`;
    splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}
function configureMediaPermissions() {
    electron_1.session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
        const localOperatorWindow = webContents === mainWindow?.webContents && requestingOrigin.startsWith('file://');
        if (permission === 'midi')
            return localOperatorWindow;
        return permission === 'media' && localOperatorWindow && (details.mediaType === 'video' || details.mediaType === 'audio');
    });
    electron_1.session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
        const localOperatorRequest = webContents === mainWindow?.webContents
            && details.isMainFrame
            && details.requestingUrl.startsWith('file://');
        if (permission === 'midi') {
            callback(localOperatorRequest);
            return;
        }
        const mediaTypes = 'mediaTypes' in details ? details.mediaTypes : undefined;
        const supportedRequest = Array.isArray(mediaTypes) && mediaTypes.length > 0 && mediaTypes.every((type) => type === 'video' || type === 'audio');
        callback(permission === 'media' && supportedRequest && localOperatorRequest);
    });
}
async function createWindows() {
    createSplashWindow();
    mainWindow = new electron_1.BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1200,
        minHeight: 700,
        webPreferences: {
            preload: operatorPreloadPath,
            contextIsolation: true,
            nodeIntegration: false,
        },
        backgroundColor: '#0f172a',
        show: false,
        titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    });
    mainWindow.loadFile(rendererEntryPath);
    (0, ipc_1.registerOperatorWindow)(mainWindow);
    mainWindow.on('ready-to-show', () => {
        mainWindow?.show();
        splashWindow?.close();
        splashWindow = null;
    });
    // Create output windows on non-primary displays by default
    const displays = electron_1.screen.getAllDisplays();
    const nonPrimary = displays.filter(d => d.id !== electron_1.screen.getPrimaryDisplay().id);
    const configured = (0, presentationRepository_1.getOutputConfigs)().filter((config) => config.active && config.displayId != null && displays.some((display) => display.id === config.displayId));
    const usedDisplays = new Set();
    if (configured.length) {
        for (const config of configured) {
            if (config.displayId == null)
                continue;
            const display = displays.find((item) => item.id === config.displayId);
            if (!display)
                continue;
            (0, windowManager_1.createOutputWindow)(display.id, { fullScreen: display.id !== electron_1.screen.getPrimaryDisplay().id, outId: config.id });
            usedDisplays.add(display.id);
        }
    }
    if (nonPrimary.length > 0) {
        for (const display of nonPrimary) {
            if (!usedDisplays.has(display.id))
                (0, windowManager_1.createOrShowOutputOnDisplay)(display.id, true);
        }
    }
    else if (!configured.length) {
        (0, windowManager_1.createOutputWindow)(null);
        (0, windowManager_1.createOutputWindow)(null);
    }
    if (configured.length && !configured.some((config) => config.role !== 'stage') && !nonPrimary.some((display) => !usedDisplays.has(display.id))) {
        const audience = (0, presentationRepository_1.getOutputConfigs)().find((config) => config.active && config.role !== 'stage' && config.displayId == null);
        if (audience)
            (0, windowManager_1.createOutputWindow)(null, { outId: audience.id });
    }
    // Register output windows with IPC
    (0, ipc_1.registerOutputWindows)((0, windowManager_1.getOutputWindowsArray)());
}
electron_1.app.whenReady().then(async () => {
    try {
        await (0, db_1.initDB)();
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error('Database initialization failed:', error);
        electron_1.dialog.showErrorBox('WorshipPresenter could not open its database', detail);
        electron_1.app.quit();
        return;
    }
    configureMediaPermissions();
    createWindows();
    (0, ipc_1.setupIPC)();
    // Listen for display changes
    electron_1.screen.on('display-added', (_event, display) => {
        if (display.id !== electron_1.screen.getPrimaryDisplay().id) {
            (0, windowManager_1.createOrShowOutputOnDisplay)(display.id, true);
            (0, ipc_1.registerOutputWindows)((0, windowManager_1.getOutputWindowsArray)());
        }
        mainWindow?.webContents.send('displays-changed', (0, windowManager_1.getDisplayInfo)());
    });
    electron_1.screen.on('display-removed', () => {
        const recovered = (0, windowManager_1.recoverDisconnectedOutputs)();
        if (recovered.length)
            console.log(`Recovered output windows after display removal: ${recovered.join(', ')}`);
        mainWindow?.webContents.send('displays-changed', (0, windowManager_1.getDisplayInfo)());
    });
    electron_1.screen.on('display-metrics-changed', () => {
        mainWindow?.webContents.send('displays-changed', (0, windowManager_1.getDisplayInfo)());
    });
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
        electron_1.app.quit();
});
electron_1.app.on('before-quit', () => { void (0, osc_1.stopOscInput)(); void (0, liveScripture_1.stopSpeechEngine)(); });
electron_1.app.on('activate', () => {
    if (electron_1.BrowserWindow.getAllWindows().length === 0) {
        createWindows();
    }
});
