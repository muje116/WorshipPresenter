import { app, BrowserWindow, dialog, screen, session } from 'electron'
import path from 'path'
import { initDB } from './db'
import { registerOperatorWindow, registerOutputWindows, setupIPC } from './ipc'
import { createOutputWindow, getOutputWindowsArray, getDisplayInfo, createOrShowOutputOnDisplay, recoverDisconnectedOutputs, onOutputWindowsChanged } from './windowManager'
import { stopOscInput } from './osc'
import { stopSpeechEngine } from './liveScripture'
import { getOutputConfigs } from './presentationRepository'

let mainWindow: BrowserWindow | null = null
let splashWindow: BrowserWindow | null = null

const operatorPreloadPath = path.join(__dirname, '../preload.js')
const rendererEntryPath = path.join(__dirname, '../../renderer/app/index.html')

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#0b1326',
    show: true,
  })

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
    </html>`

  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
}

function configureMediaPermissions() {
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    const localOperatorWindow = webContents === mainWindow?.webContents && requestingOrigin.startsWith('file://')
    if (permission === 'midi') return localOperatorWindow
    return permission === 'media' && localOperatorWindow && (details.mediaType === 'video' || details.mediaType === 'audio')
  })
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const localOperatorRequest = webContents === mainWindow?.webContents
      && details.isMainFrame
      && details.requestingUrl.startsWith('file://')
    if (permission === 'midi') { callback(localOperatorRequest); return }
    const mediaTypes = 'mediaTypes' in details ? details.mediaTypes : undefined
    const supportedRequest = Array.isArray(mediaTypes) && mediaTypes.length > 0 && mediaTypes.every((type) => type === 'video' || type === 'audio')
    callback(permission === 'media' && supportedRequest && localOperatorRequest)
  })
}

async function createWindows() {
  createSplashWindow()
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 360,
    minHeight: 400,
    webPreferences: {
      preload: operatorPreloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#0f172a',
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
  })

  mainWindow.loadFile(rendererEntryPath)
  registerOperatorWindow(mainWindow)
  onOutputWindowsChanged(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('output-windows-changed') })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
    splashWindow?.close()
    splashWindow = null
  })

  // Create output windows on non-primary displays by default
  const displays = screen.getAllDisplays()
  const nonPrimary = displays.filter(d => d.id !== screen.getPrimaryDisplay().id)
  const configured = getOutputConfigs().filter((config) => config.active && config.displayId != null && displays.some((display) => display.id === config.displayId))
  const usedDisplays = new Set<number>()
  if (configured.length) {
    for (const config of configured) {
      if (config.displayId == null) continue
      const display = displays.find((item) => item.id === config.displayId)
      if (!display) continue
      createOutputWindow(display.id, { fullScreen: display.id !== screen.getPrimaryDisplay().id, outId: config.id })
      usedDisplays.add(display.id)
    }
  }
  if (nonPrimary.length > 0) {
    for (const display of nonPrimary) {
      if (!usedDisplays.has(display.id)) createOrShowOutputOnDisplay(display.id, true)
    }
  } else if (!configured.length) {
    const audience = getOutputConfigs().find((config) => config.active && config.role !== 'stage')
    createOutputWindow(null, { outId: audience?.id })
  }
  if (configured.length && !configured.some((config) => config.role !== 'stage') && !nonPrimary.some((display) => !usedDisplays.has(display.id))) {
    const audience = getOutputConfigs().find((config) => config.active && config.role !== 'stage' && config.displayId == null)
    if (audience) createOutputWindow(null, { outId: audience.id })
  }

  // Register output windows with IPC
  registerOutputWindows(getOutputWindowsArray())
}

app.whenReady().then(async () => {
  try {
    await initDB()
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.error('Database initialization failed:', error)
    dialog.showErrorBox('WorshipPresenter could not open its database', detail)
    app.quit()
    return
  }
  configureMediaPermissions()
  createWindows()
  setupIPC()

  // Listen for display changes
  screen.on('display-added', (_event, display) => {
    if (display.id !== screen.getPrimaryDisplay().id) {
      createOrShowOutputOnDisplay(display.id, true)
      registerOutputWindows(getOutputWindowsArray())
    }
    mainWindow?.webContents.send('displays-changed', getDisplayInfo())
  })
  screen.on('display-removed', (_event, display) => {
    const recovered = recoverDisconnectedOutputs(display.id)
    if (recovered.length) console.log(`Recovered output windows after display removal: ${recovered.join(', ')}`)
    mainWindow?.webContents.send('displays-changed', getDisplayInfo())
  })
  screen.on('display-metrics-changed', () => {
    mainWindow?.webContents.send('displays-changed', getDisplayInfo())
  })

})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => { void stopOscInput(); void stopSpeechEngine() })

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindows()
  }
})
