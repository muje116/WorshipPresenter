import { ipcMain, BrowserWindow, app, dialog, screen, type IpcMainInvokeEvent } from 'electron'
import { db } from './db'
import { broadcastMediaAction, broadcastState, getSyncStatus, startSyncServer, stopSyncServer, SyncServer } from './sync'
import { importOsisBibleFromFile } from './osisLoader'
import { importEasyWorshipBibleFromFile } from './easyWorshipBibleLoader'
import { importBibleXmlFromFile } from './bibleXmlLoader'
import { createOutputWindow, destroyOutputWindow, getOutputWindowList, assignOutputToDisplay, getOutputWindowsArray, getOutputWindows, getDisplayInfo, createOrShowOutputOnDisplay, markOutputStateSent, updateOutputPerformance } from './windowManager'
import { addLegacyScheduleCue, createCue, createPlaylist, createProject, deleteCue, deleteLegacyScheduleCue, deleteProjectMacro, deleteProjectTimer, exportProjectText, getOutputConfigs, getPresentationScene, getPresentationSceneForCue, getProjectHistoryStatus, getSharedHistoryStatus, getProjectLooks, getProjectTheme, getProjectWorkspace, getStageLayouts, listPresentationTemplates, listTemplateDependents, listProjectMacros, listProjectScenes, listProjectTimers, listProjects, moveCues, moveLegacyScheduleCues, redoProjectHistory, redoSharedHistory, saveOutputConfig, savePresentationScene, savePresentationSceneSet, savePresentationTemplate, updatePresentationTemplate, saveProjectLook, saveProjectMacro, saveProjectTheme, saveProjectTimer, saveStageLayout, startProjectTimer, stopProjectTimers, undoProjectHistory, undoSharedHistory, updateCue, updateLegacyScheduleCue, withProjectHistory, withSharedHistory } from './presentationRepository'
import { randomUUID } from 'crypto'
import { exportProjectBundle, importProjectBundle } from './projectBundle'
import type { SharedHistoryTable } from './presentationRepository'
import { getOscInputStatus, invalidateOscOutputFeedback, readOscInputConfig, sendOscFeedbackTest, sendOscMessage, sendOscOutputFeedback, startOscInput, stopOscInput, writeOscInputConfig } from './osc'
import { isApprovedMidiAction, readMidiInputConfig, writeMidiInputConfig } from './midi'
import path from 'path'
import fs from 'fs'
import https from 'https'

let outputWindows: BrowserWindow[] = []
let operatorWindow: BrowserWindow | null = null
let ipcRegistered = false
let activeRemoteProjectId: number | null = null
const outputStateCache = new Map<number, any>()
const lockedOutputIds = new Set<number>()
const ndiUnavailableReason = 'Native NDI output is not available in this build because no NDI SDK adapter is installed.'
let overrideAction: 'BLACK' | 'LOGO' | null = null
let outputFadeTimer: ReturnType<typeof setTimeout> | null = null

function trackProjectEdit(projectId: number, label: string, operation: () => unknown) {
  return withProjectHistory(projectId, label, operation)
}

function trackSharedEdit(label: string, operation: () => unknown, scope: SharedHistoryTable[]) {
  return withSharedHistory(label, operation, scope)
}

function trackCueEdit(cueId: number, label: string, operation: () => unknown) {
  const row = db.prepare('SELECT p.project_id FROM show_cues c JOIN show_playlists p ON p.id = c.playlist_id WHERE c.id = ?').get(cueId) as { project_id: number } | undefined
  return row ? trackProjectEdit(row.project_id, label, operation) : operation()
}

function trackPlaylistEdit(playlistId: number, label: string, operation: () => unknown) {
  const row = db.prepare('SELECT project_id FROM show_playlists WHERE id = ?').get(playlistId) as { project_id: number } | undefined
  return row ? trackProjectEdit(row.project_id, label, operation) : operation()
}

function trackScheduleEdit(scheduleId: number, label: string, operation: () => unknown) {
  const row = db.prepare('SELECT project_id FROM show_playlists WHERE legacy_schedule_id = ?').get(scheduleId) as { project_id: number } | undefined
  return row ? trackProjectEdit(row.project_id, label, operation) : operation()
}

function trackScheduleItemEdit(itemId: number, label: string, operation: () => unknown) {
  const row = db.prepare('SELECT schedule_id FROM schedule_items WHERE id = ?').get(itemId) as { schedule_id: number } | undefined
  return row ? trackScheduleEdit(row.schedule_id, label, operation) : operation()
}

function safeExportFilename(value: string): string {
  return String(value || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 100) || 'WorshipPresenter Project'
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function registerOutputWindows(windows: BrowserWindow[]) {
  outputWindows = windows
}

export function registerOperatorWindow(window: BrowserWindow | null) {
  operatorWindow = window
}

export function setupIPC() {
  if (ipcRegistered) return
  ipcRegistered = true

  // ── Versioned projects, playlists, cues, and scene editing ──────────────────
  ipcMain.handle('projects.list', async () => listProjects())

  ipcMain.handle('projects.create', async (_ev, args: { name: string }) => {
    return createProject(args?.name)
  })

  ipcMain.handle('projects.getWorkspace', async (_ev, projectId: number) => {
    return getProjectWorkspace(Number(projectId))
  })

  ipcMain.handle('projects.getTheme', async (_ev, projectId: number) => getProjectTheme(Number(projectId)))

  ipcMain.handle('projects.saveTheme', async (_ev, args: { projectId: number; theme: Record<string, unknown> }) => trackProjectEdit(Number(args.projectId), 'Update project theme', () => saveProjectTheme(Number(args.projectId), args.theme || {})))

  ipcMain.handle('projects.history.getStatus', async (_ev, projectId: number) => getProjectHistoryStatus(Number(projectId)))
  ipcMain.handle('projects.history.undo', async (_ev, projectId: number) => undoProjectHistory(Number(projectId)))
  ipcMain.handle('projects.history.redo', async (_ev, projectId: number) => redoProjectHistory(Number(projectId)))
  ipcMain.handle('sharedHistory.getStatus', async () => getSharedHistoryStatus())
  ipcMain.handle('sharedHistory.undo', async () => undoSharedHistory())
  ipcMain.handle('sharedHistory.redo', async () => redoSharedHistory())

  ipcMain.handle('remote.getStatus', async () => getSyncStatus())

  const assertOperatorSender = (event: IpcMainInvokeEvent) => {
    if (!operatorWindow || operatorWindow.isDestroyed() || event.sender !== operatorWindow.webContents) {
      throw new Error('Device controls are available only from the operator window.')
    }
  }

  ipcMain.handle('devices.osc.input.getConfig', async (event) => {
    assertOperatorSender(event)
    return readOscInputConfig()
  })

  ipcMain.handle('devices.osc.input.getStatus', async (event) => {
    assertOperatorSender(event)
    return getOscInputStatus()
  })

  ipcMain.handle('devices.osc.input.configure', async (event, payload: unknown) => {
    assertOperatorSender(event)
    const config = writeOscInputConfig(payload)
    let status: Awaited<ReturnType<typeof startOscInput>>
    try {
      status = await startOscInput(config, (action) => {
        if (operatorWindow && !operatorWindow.isDestroyed()) operatorWindow.webContents.send('remote-action', { action, role: 'operator', source: 'osc' })
      })
    } catch (error) {
      if (config.enabled) writeOscInputConfig({ ...config, enabled: false })
      throw error
    }
    return { config, status }
  })

  ipcMain.handle('devices.osc.input.stop', async (event) => {
    assertOperatorSender(event)
    const config = writeOscInputConfig({ ...readOscInputConfig(), enabled: false })
    const status = await stopOscInput()
    return { config, status }
  })

  ipcMain.handle('devices.osc.input.restore', async (event) => {
    assertOperatorSender(event)
    const config = readOscInputConfig()
    let status = getOscInputStatus()
    if (config.enabled) {
      try {
        status = await startOscInput(config, (action) => {
          if (operatorWindow && !operatorWindow.isDestroyed()) operatorWindow.webContents.send('remote-action', { action, role: 'operator', source: 'osc' })
        })
      } catch (error) {
        writeOscInputConfig({ ...config, enabled: false })
        throw error
      }
    }
    return { config, status }
  })

  ipcMain.handle('devices.osc.feedback.configure', async (event, feedback: unknown) => {
    assertOperatorSender(event)
    const current = readOscInputConfig()
    const config = writeOscInputConfig({ ...current, feedback })
    invalidateOscOutputFeedback()
    if (config.feedback.enabled) outputStateCache.forEach((state, outId) => sendOscOutputFeedback(outId, state))
    return config.feedback
  })

  ipcMain.handle('devices.osc.feedback.test', async (event) => {
    assertOperatorSender(event)
    return sendOscFeedbackTest()
  })

  ipcMain.handle('devices.midi.getConfig', async (event) => {
    assertOperatorSender(event)
    return readMidiInputConfig()
  })

  ipcMain.handle('devices.midi.configure', async (event, payload: unknown) => {
    assertOperatorSender(event)
    return writeMidiInputConfig(payload)
  })

  ipcMain.handle('devices.midi.triggerAction', async (event, rawAction: unknown) => {
    assertOperatorSender(event)
    if (!isApprovedMidiAction(rawAction)) throw new Error('MIDI action is unsupported.')
    if (!operatorWindow || operatorWindow.isDestroyed()) throw new Error('Operator window is not available for MIDI control.')
    operatorWindow.webContents.send('remote-action', { action: rawAction, role: 'operator', source: 'midi' })
    return { accepted: true }
  })

  ipcMain.handle('remote.setProjectId', async (_ev, projectId: number | null) => {
    const id = Number(projectId)
    activeRemoteProjectId = Number.isSafeInteger(id) && id > 0 ? id : null
    return activeRemoteProjectId
  })

  ipcMain.handle('remote.enable', async (_ev, args: { port?: number; lanEnabled?: boolean }) => {
    const port = Number(args?.port || 9090)
    if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('Remote port must be between 1024 and 65535.')
    const remote = startSyncServer(port, Boolean(args?.lanEnabled))
    await remote.ready
    remote.setMacroListProvider(() => (activeRemoteProjectId == null ? [] : listProjectMacros(activeRemoteProjectId)).map((macro) => ({
      id: macro.id, projectId: macro.projectId, name: macro.name, actionCount: macro.actions.length,
    })))
    remote.setOutputHealthProvider(() => {
      const configs = new Map(getOutputConfigs().map((config) => [config.id, config]))
      return getOutputWindowList().map((output: any) => {
        const config = configs.get(Number(output.id))
        return { ...output, role: config?.role || 'audience', resolution: config?.resolution || '1920x1080' }
      })
    })
    remote.on('remote-action', (payload) => {
      if (operatorWindow && !operatorWindow.isDestroyed()) operatorWindow.webContents.send('remote-action', payload)
    })
    return remote.status()
  })

  ipcMain.handle('remote.disable', async () => {
    await stopSyncServer()
    return getSyncStatus()
  })

  ipcMain.handle('projects.exportBundle', async (_ev, projectId: number) => {
    const choice = await dialog.showOpenDialog({ title: 'Choose where to save the project bundle', properties: ['openDirectory', 'createDirectory'] })
    if (choice.canceled || !choice.filePaths[0]) return null
    return exportProjectBundle(Number(projectId), choice.filePaths[0])
  })

  ipcMain.handle('projects.exportText', async (_ev, projectId: number) => {
    const exported = exportProjectText(Number(projectId))
    const filename = safeExportFilename(exported.name)
    const choice = await dialog.showSaveDialog({
      title: 'Export project as plain text',
      defaultPath: path.join(app.getPath('downloads'), `${filename}.txt`),
      filters: [{ name: 'Text files', extensions: ['txt'] }],
    })
    if (choice.canceled || !choice.filePath) return null
    const tempPath = `${choice.filePath}.${randomUUID()}.tmp`
    try {
      fs.writeFileSync(tempPath, exported.text, { encoding: 'utf8', flag: 'wx' })
      fs.renameSync(tempPath, choice.filePath)
    } catch (error) {
      try { fs.rmSync(tempPath, { force: true }) } catch { /* preserve the original write error */ }
      throw error
    }
    return choice.filePath
  })

  ipcMain.handle('projects.exportPdf', async (_ev, projectId: number) => {
    const exported = exportProjectText(Number(projectId))
    if (Buffer.byteLength(exported.text, 'utf8') > 15 * 1024 * 1024) throw new Error('PDF rundown export exceeds the 15 MB text limit. Export the project as plain text instead.')
    const filename = safeExportFilename(exported.name)
    const choice = await dialog.showSaveDialog({
      title: 'Export project rundown as PDF',
      defaultPath: path.join(app.getPath('downloads'), `${filename}.pdf`),
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })
    if (choice.canceled || !choice.filePath) return null

    const htmlPath = path.join(app.getPath('temp'), `worshipresenter-export-${randomUUID()}.html`)
    const pdfTempPath = `${choice.filePath}.${randomUUID()}.tmp`
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(exported.name)}</title><style>
      @page { size: A4 portrait; margin: 16mm 15mm; }
      html { color-scheme: light; }
      body { margin: 0; color: #182033; font-family: Arial, "Segoe UI", sans-serif; font-size: 10pt; line-height: 1.45; }
      main { white-space: pre-wrap; overflow-wrap: anywhere; }
      @media print { main { widows: 3; orphans: 3; } }
    </style></head><body><main>${escapeHtml(exported.text)}</main></body></html>`
    const pdfWindow = new BrowserWindow({
      show: false,
      width: 960,
      height: 720,
      autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
    try {
      fs.writeFileSync(htmlPath, html, { encoding: 'utf8', flag: 'wx' })
      await pdfWindow.loadFile(htmlPath)
      await pdfWindow.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
      const pdf = await pdfWindow.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        margins: { top: 0.63, bottom: 0.63, left: 0.59, right: 0.59 },
      })
      fs.writeFileSync(pdfTempPath, pdf, { flag: 'wx' })
      fs.renameSync(pdfTempPath, choice.filePath)
      return choice.filePath
    } finally {
      if (!pdfWindow.isDestroyed()) pdfWindow.destroy()
      try { fs.rmSync(htmlPath, { force: true }) } catch { /* ignore temporary-file cleanup errors */ }
      try { fs.rmSync(pdfTempPath, { force: true }) } catch { /* ignore temporary-file cleanup errors */ }
    }
  })

  ipcMain.handle('projects.exportSlidesPdf', async (_ev, projectId: number) => {
    const id = Number(projectId)
    const project = getProjectWorkspace(id).project
    const sceneSummaries = listProjectScenes(id)
    if (!sceneSummaries.length) throw new Error('This project has no saved slides to export.')
    if (sceneSummaries.length > 200) throw new Error('Slide PDF export is limited to 200 saved slides per project.')
    const choice = await dialog.showSaveDialog({
      title: 'Export designed slides as PDF',
      defaultPath: path.join(app.getPath('downloads'), `${safeExportFilename(project.name)}-slides.pdf`),
      filters: [{ name: 'PDF files', extensions: ['pdf'] }],
    })
    if (choice.canceled || !choice.filePath) return null

    const operatorPreloadPath = path.join(__dirname, '../preload.js')
    const printEntryPath = path.join(__dirname, '../../renderer/app/print.html')
    const pdfTempPath = `${choice.filePath}.${randomUUID()}.tmp`
    const printWindow = new BrowserWindow({
      show: false,
      width: 1280,
      height: 720,
      autoHideMenuBar: true,
      webPreferences: { preload: operatorPreloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true },
    })
    try {
      await printWindow.loadFile(printEntryPath, { query: { project: String(id) } })
      const exportState = await printWindow.webContents.executeJavaScript(`new Promise((resolve) => {
        const started = Date.now()
        const poll = () => {
          const state = document.body.dataset.exportStatus
          if (state === 'ready' || state === 'error') return resolve({ state, error: document.body.dataset.exportError || '' })
          if (Date.now() - started > 60000) return resolve({ state: 'timeout', error: 'Slide rendering timed out after 60 seconds.' })
          setTimeout(poll, 100)
        }
        poll()
      })`) as { state: string; error: string }
      if (exportState.state !== 'ready') throw new Error(exportState.error || 'Slide PDF rendering failed.')
      await printWindow.webContents.executeJavaScript('Promise.race([Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined))), new Promise((resolve) => setTimeout(resolve, 10000))])')
      const pdf = await printWindow.webContents.printToPDF({
        pageSize: { width: 13.333, height: 7.5 },
        landscape: true,
        printBackground: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      })
      fs.writeFileSync(pdfTempPath, pdf, { flag: 'wx' })
      fs.renameSync(pdfTempPath, choice.filePath)
      return choice.filePath
    } finally {
      if (!printWindow.isDestroyed()) printWindow.destroy()
      try { fs.rmSync(pdfTempPath, { force: true }) } catch { /* ignore temporary-file cleanup errors */ }
    }
  })

  ipcMain.handle('projects.importBundle', async () => {
    const choice = await dialog.showOpenDialog({ title: 'Choose a WorshipPresenter project bundle', properties: ['openDirectory'] })
    if (choice.canceled || !choice.filePaths[0]) return null
    return importProjectBundle(choice.filePaths[0])
  })

  ipcMain.handle('playlists.create', async (_ev, args: { projectId: number; name: string }) => {
    return trackProjectEdit(Number(args.projectId), 'Create playlist', () => createPlaylist(Number(args.projectId), args.name))
  })

  ipcMain.handle('cues.create', async (_ev, args: { playlistId: number; type: string; title: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string }) => {
    return trackPlaylistEdit(Number(args.playlistId), 'Add cue', () => createCue(args))
  })

  ipcMain.handle('cues.update', async (_ev, args: Parameters<typeof updateCue>[0]) => {
    trackCueEdit(Number(args.id), 'Edit cue', () => updateCue(args))
  })

  ipcMain.handle('cues.delete', async (_ev, cueId: number) => {
    trackCueEdit(Number(cueId), 'Delete cue', () => deleteCue(Number(cueId)))
  })

  ipcMain.handle('cues.move', async (_ev, args: { playlistId: number; cueIds: number[] }) => {
    trackPlaylistEdit(Number(args.playlistId), 'Reorder cues', () => moveCues(Number(args.playlistId), args.cueIds))
  })

  ipcMain.handle('scenes.get', async (_ev, slideId: number) => getPresentationScene(Number(slideId)))

  ipcMain.handle('scenes.list', async (_ev, projectId: number) => listProjectScenes(Number(projectId)))

  ipcMain.handle('scenes.forCue', async (_ev, cueId: number) => getPresentationSceneForCue(Number(cueId)))

  ipcMain.handle('scenes.save', async (_ev, scene) => trackProjectEdit(Number(scene?.projectId), 'Save slide', () => savePresentationScene(scene)))

  ipcMain.handle('scenes.saveSet', async (_ev, scenes) => {
    const projectId = Array.isArray(scenes) ? Number(scenes[0]?.projectId) : NaN
    return trackProjectEdit(projectId, 'Update slide set', () => savePresentationSceneSet(scenes))
  })

  ipcMain.handle('templates.list', async (_ev, projectId: number) => listPresentationTemplates(Number(projectId)))

  ipcMain.handle('templates.dependents', async (_ev, args: { projectId: number; templateId: number }) => listTemplateDependents(Number(args.projectId), Number(args.templateId)))

  ipcMain.handle('templates.save', async (_ev, args: { projectId: number; name: string; scene: Parameters<typeof savePresentationTemplate>[2] }) => trackProjectEdit(Number(args.projectId), 'Save slide template', () => savePresentationTemplate(Number(args.projectId), args.name, args.scene)))

  ipcMain.handle('templates.update', async (_ev, args: { projectId: number; templateId: number; scene: Parameters<typeof updatePresentationTemplate>[2]; selectedSceneIds: number[] }) => trackProjectEdit(Number(args.projectId), 'Update template and linked slides', () => updatePresentationTemplate(Number(args.projectId), Number(args.templateId), args.scene, args.selectedSceneIds)))

  ipcMain.handle('macros.list', async (_ev, projectId: number) => listProjectMacros(Number(projectId)))

  ipcMain.handle('devices.osc.send', async (event, payload: Parameters<typeof sendOscMessage>[0]) => {
    if (!operatorWindow || operatorWindow.isDestroyed() || event.sender !== operatorWindow.webContents) {
      throw new Error('OSC controls are available only from the operator window.')
    }
    return sendOscMessage(payload)
  })

  ipcMain.handle('macros.save', async (_ev, args: Parameters<typeof saveProjectMacro>[0]) => trackProjectEdit(Number(args.projectId), 'Save macro', () => saveProjectMacro(args)))

  ipcMain.handle('macros.delete', async (_ev, args: { projectId: number; macroId: number }) => trackProjectEdit(Number(args.projectId), 'Delete macro', () => deleteProjectMacro(Number(args.projectId), Number(args.macroId))))

  ipcMain.handle('timers.list', async (_ev, projectId: number) => listProjectTimers(Number(projectId)))

  ipcMain.handle('timers.save', async (_ev, args: Parameters<typeof saveProjectTimer>[0]) => trackProjectEdit(Number(args.projectId), 'Save timer', () => saveProjectTimer(args)))

  ipcMain.handle('timers.delete', async (_ev, args: { projectId: number; timerId: number }) => trackProjectEdit(Number(args.projectId), 'Delete timer', () => deleteProjectTimer(Number(args.projectId), Number(args.timerId))))

  ipcMain.handle('timers.start', async (_ev, args: { projectId: number; timerId: number }) => startProjectTimer(Number(args.projectId), Number(args.timerId)))

  ipcMain.handle('timers.stop', async (_ev, projectId: number) => stopProjectTimers(Number(projectId)))

  ipcMain.handle('outputs.getConfigs', async () => getOutputConfigs())

  ipcMain.handle('outputs.saveConfig', async (_ev, config: { id: number; name?: string; role?: string; resolution?: string; active?: boolean; displayId?: number | null; aspectRatio?: string; overscanPercent?: number }) =>
    trackSharedEdit('Update output configuration', () => saveOutputConfig(config), ['show_outputs']))

  ipcMain.handle('looks.getAll', async (_ev, projectId?: number) => getProjectLooks(Number(projectId || 1)))

  ipcMain.handle('looks.save', async (_ev, args: { outputId: number; look: { background?: string; template?: string; layers?: string[]; sceneLayers?: string[] }; projectId?: number }) => {
    trackProjectEdit(Number(args.projectId || 1), 'Save output Look', () => saveProjectLook(args.outputId, args.look, Number(args.projectId || 1)))
  })

  ipcMain.handle('stageLayouts.getAll', async (_ev, projectId: number) => getStageLayouts(Number(projectId)))

  ipcMain.handle('stageLayouts.save', async (_ev, args: { projectId: number; outputId: number; layout: Parameters<typeof saveStageLayout>[2] }) => trackProjectEdit(Number(args.projectId), 'Save stage layout', () => saveStageLayout(Number(args.projectId), Number(args.outputId), args.layout)))

  // ── Display Detection ──────────────────────────────────────────────────────
  ipcMain.handle('displays.getAll', async () => {
    return getDisplayInfo()
  })

  ipcMain.handle('displays.getPrimary', async () => {
    const primary = screen.getPrimaryDisplay()
    return {
      id: primary.id,
      label: primary.label || (primary.internal ? 'Built-in Display' : `Display ${primary.id}`),
      bounds: primary.bounds,
      size: primary.size,
      isPrimary: true,
      scaleFactor: primary.scaleFactor,
    }
  })

  // ── Output Window Management ───────────────────────────────────────────────
  ipcMain.handle('outputs.list', async () => {
    return getOutputWindowList()
  })

  ipcMain.handle('outputs.createWindow', async (_ev, args?: number | { displayId?: number; fullScreen?: boolean }) => {
    const displayId = typeof args === 'number' ? args : args?.displayId
    const outId = createOutputWindow(displayId, { fullScreen: typeof args === 'object' ? Boolean(args.fullScreen) : false })
    outputWindows = getOutputWindowsArray()
    return { id: outId }
  })

  ipcMain.handle('outputs.createForDisplays', async (_ev, args: { displayIds: number[]; fullScreen?: boolean }) => {
    const created = (args.displayIds || []).map(displayId => createOrShowOutputOnDisplay(displayId, args.fullScreen ?? true))
    outputWindows = getOutputWindowsArray()
    return { ids: created }
  })

  ipcMain.handle('outputs.destroyWindow', async (_ev, outId: number) => {
    const result = destroyOutputWindow(outId)
    outputWindows = getOutputWindowsArray()
    outputStateCache.delete(outId)
    return { success: result }
  })

  ipcMain.handle('outputs.assignToDisplay', async (_ev, args: { outId: number, displayId: number }) => {
    const result = assignOutputToDisplay(args.outId, args.displayId)
    return { success: result }
  })

  // ── App Info ───────────────────────────────────────────────────────────────
  ipcMain.handle('app.getVersion', async () => {
    return app.getVersion()
  })

  ipcMain.handle('app.getInfo', async () => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      appData: app.getPath('userData'),
    }
  })

  // ── Online Bible Download ──────────────────────────────────────────────────
  const BIBLE_SOURCES = [
    { code: 'KJV', name: 'King James Version', language: 'en', url: 'https://api.getbible.net/v2/kjv.json', format: 'getbible-v2', license: 'GPL/public-use module', available: true },
    { code: 'WEB', name: 'World English Bible', language: 'en', url: 'https://api.getbible.net/v2/web.json', format: 'getbible-v2', license: 'Public Domain', available: true },
    { code: 'ASV', name: 'American Standard Version', language: 'en', url: 'https://api.getbible.net/v2/asv.json', format: 'getbible-v2', license: 'Public Domain', available: true },
    { code: 'BBE', name: 'Bible in Basic English', language: 'en', url: 'https://api.getbible.net/v2/bbe.json', format: 'getbible-v2', license: 'Public Domain', available: true },
    { code: 'NLT', name: 'New Living Translation', language: 'en', url: 'https://api.nlt.to/', format: 'licensed-api', license: 'Tyndale API key required', available: false, infoUrl: 'https://api.nlt.to/' },
    { code: 'NIV', name: 'New International Version', language: 'en', url: 'https://www.biblica.com/permissions/', format: 'licensed', license: 'Biblica/Zondervan permission required', available: false, infoUrl: 'https://www.biblica.com/permissions/' },
    { code: 'NKJV', name: 'New King James Version', language: 'en', url: 'https://www.harpercollinschristian.com/sales-and-rights/permissions/', format: 'licensed', license: 'HarperCollins permission required', available: false, infoUrl: 'https://www.harpercollinschristian.com/sales-and-rights/permissions/' },
    { code: 'TPT', name: 'The Passion Translation', language: 'en', url: 'https://www.thepassiontranslation.com/', format: 'licensed', license: 'Publisher permission required', available: false, infoUrl: 'https://www.thepassiontranslation.com/' },
    { code: 'MSG', name: 'The Message', language: 'en', url: 'https://www.navpress.com/permissions', format: 'licensed', license: 'NavPress permission required', available: false, infoUrl: 'https://www.navpress.com/permissions' },
    { code: 'ESV', name: 'English Standard Version', language: 'en', url: 'https://api.esv.org/', format: 'licensed-api', license: 'Crossway API key required', available: false, infoUrl: 'https://api.esv.org/' },
    { code: 'GNT', name: 'Good News Translation', language: 'en', url: 'https://api.bible/', format: 'licensed-api', license: 'API.Bible / DBL license may be required', available: false, infoUrl: 'https://api.bible/' },
  ]

  ipcMain.handle('bibles.getOnlineSources', async () => {
    return BIBLE_SOURCES
  })

  ipcMain.handle('bibles.downloadFromUrl', async (event, args: { code: string, name: string, language: string, url: string, format: string }) => {
    const { code, name, language, url, format } = args
    if (format === 'licensed' || format === 'licensed-api') {
      return { error: `${name} cannot be downloaded directly. Use the listed publisher/API source and add an authorized OSIS file or licensed integration.` }
    }
    const biblesDir = path.join(app.getPath('userData'), 'bibles')
    fs.mkdirSync(biblesDir, { recursive: true })
    const localPath = path.join(biblesDir, `${code.toLowerCase()}.json`)

    try {
      // Check if already exists
      const existing = db.prepare('SELECT id FROM bibles WHERE translation = ?').get(code)
      if (existing) {
        return { error: `Translation "${code}" is already installed.` }
      }

      // Download the file
      const data = await downloadFile(url, (percent) => {
        event.sender.send('bible-download-progress', { translationCode: code, progress: percent })
      })

      fs.writeFileSync(localPath, data)

      // Parse based on format
      let parsed: any
      try {
        parsed = JSON.parse(data)
      } catch {
        const preview = data.slice(0, 120).replace(/\s+/g, ' ').trim()
        return { error: `The download did not return valid JSON. Server response started with: ${preview || 'empty response'}` }
      }
      let verses: Array<{ book: string, chapter: number, verse: number, text: string }> = []

      if (format === 'thiago') {
        verses = parseThiagoFormat(parsed, code)
      } else if (format === 'getbible') {
        verses = parseGetbibleFormat(parsed, code)
      } else if (format === 'getbible-v2') {
        verses = parseGetbibleV2Format(parsed)
      } else {
        return { error: `Unknown format: ${format}` }
      }

      if (verses.length === 0) {
        return { error: 'No verses found in the downloaded file.' }
      }

      // Insert into database
      const insertTx = db.transaction(() => {
        const info = db.prepare('INSERT INTO bibles (translation, language, path) VALUES (?, ?, ?)').run(code, language, localPath)
        const bibleId = info.lastInsertRowid as number

        const insertVerse = db.prepare('INSERT OR IGNORE INTO verses (bible_id, book, chapter, verse, text) VALUES (?, ?, ?, ?, ?)')
        for (const v of verses) {
          insertVerse.run(bibleId, v.book, v.chapter, v.verse, v.text)
        }
        return bibleId
      })

      const bibleId = insertTx()
      event.sender.send('bible-download-progress', { translationCode: code, progress: 100 })

      return { success: true, bibleId, versesCount: verses.length }
    } catch (err) {
      return { error: (err as Error).message }
    }
  })

  function parseThiagoFormat(data: any, translationCode: string): Array<{ book: string, chapter: number, verse: number, text: string }> {
    const result: Array<{ book: string, chapter: number, verse: number, text: string }> = []
    const books = data?.books || data
    if (!Array.isArray(books)) return result

    const BOOK_NAMES = [
      { name: 'Genesis', aliases: ['genesis', 'gen'] },
      { name: 'Exodus', aliases: ['exodus', 'exod', 'exo'] },
      { name: 'Leviticus', aliases: ['leviticus', 'lev'] },
      { name: 'Numbers', aliases: ['numbers', 'num', 'numb'] },
      { name: 'Deuteronomy', aliases: ['deuteronomy', 'deut', 'deu'] },
      { name: 'Joshua', aliases: ['joshua', 'josh', 'jos'] },
      { name: 'Judges', aliases: ['judges', 'judg', 'jdg'] },
      { name: 'Ruth', aliases: ['ruth'] },
      { name: '1 Samuel', aliases: ['1_samuel', '1samuel', '1_sam', '1sam'] },
      { name: '2 Samuel', aliases: ['2_samuel', '2samuel', '2_sam', '2sam'] },
      { name: '1 Kings', aliases: ['1_kings', '1kings', '1_ki', '1ki'] },
      { name: '2 Kings', aliases: ['2_kings', '2kings', '2_ki', '2ki'] },
      { name: '1 Chronicles', aliases: ['1_chronicles', '1chronicles', '1_chr', '1chr'] },
      { name: '2 Chronicles', aliases: ['2_chronicles', '2chronicles', '2_chr', '2chr'] },
      { name: 'Ezra', aliases: ['ezra'] },
      { name: 'Nehemiah', aliases: ['nehemiah', 'neh'] },
      { name: 'Esther', aliases: ['esther', 'est'] },
      { name: 'Job', aliases: ['job'] },
      { name: 'Psalms', aliases: ['psalms', 'psalm', 'psa', 'ps'] },
      { name: 'Proverbs', aliases: ['proverbs', 'prov', 'pro'] },
      { name: 'Ecclesiastes', aliases: ['ecclesiastes', 'eccles', 'ecc'] },
      { name: 'Song of Solomon', aliases: ['song_of_solomon', 'songs', 'song', 'sos'] },
      { name: 'Isaiah', aliases: ['isaiah', 'isa'] },
      { name: 'Jeremiah', aliases: ['jeremiah', 'jer'] },
      { name: 'Lamentations', aliases: ['lamentations', 'lam'] },
      { name: 'Ezekiel', aliases: ['ezekiel', 'ezek', 'eze'] },
      { name: 'Daniel', aliases: ['daniel', 'dan'] },
      { name: 'Hosea', aliases: ['hosea', 'hos'] },
      { name: 'Joel', aliases: ['joel'] },
      { name: 'Amos', aliases: ['amos'] },
      { name: 'Obadiah', aliases: ['obadiah', 'obad', 'oba'] },
      { name: 'Jonah', aliases: ['jonah'] },
      { name: 'Micah', aliases: ['micah'] },
      { name: 'Nahum', aliases: ['nahum'] },
      { name: 'Habakkuk', aliases: ['habakkuk', 'hab'] },
      { name: 'Zephaniah', aliases: ['zephaniah', 'zeph', 'zep'] },
      { name: 'Haggai', aliases: ['haggai', 'hag'] },
      { name: 'Zechariah', aliases: ['zechariah', 'zech', 'zec'] },
      { name: 'Malachi', aliases: ['malachi', 'mal'] },
      { name: 'Matthew', aliases: ['matthew', 'matt', 'mat'] },
      { name: 'Mark', aliases: ['mark'] },
      { name: 'Luke', aliases: ['luke'] },
      { name: 'John', aliases: ['john'] },
      { name: 'Acts', aliases: ['acts'] },
      { name: 'Romans', aliases: ['romans', 'rom'] },
      { name: '1 Corinthians', aliases: ['1_corinthians', '1corinthians', '1_cor', '1cor'] },
      { name: '2 Corinthians', aliases: ['2_corinthians', '2corinthians', '2_cor', '2cor'] },
      { name: 'Galatians', aliases: ['galatians', 'gal'] },
      { name: 'Ephesians', aliases: ['ephesians', 'eph'] },
      { name: 'Philippians', aliases: ['philippians', 'phil', 'phi'] },
      { name: 'Colossians', aliases: ['colossians', 'col'] },
      { name: '1 Thessalonians', aliases: ['1_thessalonians', '1thessalonians', '1_thes', '1the'] },
      { name: '2 Thessalonians', aliases: ['2_thessalonians', '2thessalonians', '2_thes', '2the'] },
      { name: '1 Timothy', aliases: ['1_timothy', '1timothy', '1_tim', '1ti'] },
      { name: '2 Timothy', aliases: ['2_timothy', '2timothy', '2_tim', '2ti'] },
      { name: 'Titus', aliases: ['titus', 'tit'] },
      { name: 'Philemon', aliases: ['philemon', 'philem', 'phm'] },
      { name: 'Hebrews', aliases: ['hebrews', 'heb'] },
      { name: 'James', aliases: ['james', 'jas'] },
      { name: '1 Peter', aliases: ['1_peter', '1peter', '1_pet', '1pe'] },
      { name: '2 Peter', aliases: ['2_peter', '2peter', '2_pet', '2pe'] },
      { name: '1 John', aliases: ['1_john', '1john', '1_jn', '1jn'] },
      { name: '2 John', aliases: ['2_john', '2john', '2_jn', '2jn'] },
      { name: '3 John', aliases: ['3_john', '3john', '3_jn', '3jn'] },
      { name: 'Jude', aliases: ['jude'] },
      { name: 'Revelation', aliases: ['revelation', 'rev'] },
    ]

    const aliasesMap = new Map<string, string>()
    for (const b of BOOK_NAMES) {
      aliasesMap.set(b.name.toLowerCase(), b.name)
      for (const alias of b.aliases) {
        aliasesMap.set(alias.toLowerCase(), b.name)
      }
    }

    for (const book of books) {
      const bookNameRaw = book.name || book.book || ''
      const normalizedKey = bookNameRaw.toLowerCase().replace(/[\s_]/g, '_')
      let bookName: string = aliasesMap.get(normalizedKey) || aliasesMap.get(bookNameRaw.toLowerCase()) || bookNameRaw

      const chapters = book.chapters || []
      for (let ci = 0; ci < chapters.length; ci++) {
        const chapter = chapters[ci]
        if (!Array.isArray(chapter)) continue
        for (const v of chapter) {
          if (v && typeof v === 'object') {
            const verseNum = Number(v.verse ?? 0)
            const text = String(v.text ?? '')
            if (verseNum > 0 && text) {
              result.push({ book: bookName, chapter: ci + 1, verse: verseNum, text })
            }
          }
        }
      }
    }
    return result
  }

  function parseGetbibleFormat(data: any, translationCode: string): Array<{ book: string, chapter: number, verse: number, text: string }> {
    const result: Array<{ book: string, chapter: number, verse: number, text: string }> = []
    for (const [bookKey, bookData] of Object.entries(data)) {
      if (!bookData || typeof bookData !== 'object') continue
      const chapters = bookData as Record<string, any>
      for (const [chKey, verses] of Object.entries(chapters)) {
        const chNum = parseInt(chKey, 10)
        if (isNaN(chNum)) continue
        if (!Array.isArray(verses)) continue
        for (const v of verses) {
          if (v && typeof v === 'object') {
            const verseNum = Number(v.verse ?? v.v ?? 0)
            const text = String(v.text ?? v.t ?? '')
            if (verseNum > 0 && text) {
              result.push({ book: bookKey, chapter: chNum, verse: verseNum, text })
            }
          }
        }
      }
    }
    return result
  }

  function parseGetbibleV2Format(data: any): Array<{ book: string, chapter: number, verse: number, text: string }> {
    const result: Array<{ book: string, chapter: number, verse: number, text: string }> = []
    const books = Array.isArray(data?.books) ? data.books : []
    for (const book of books) {
      const bookName = String(book?.name || '').trim()
      const chapters = Array.isArray(book?.chapters) ? book.chapters : []
      if (!bookName) continue
      for (const chapter of chapters) {
        const chapterNum = Number(chapter?.chapter)
        const verses = Array.isArray(chapter?.verses) ? chapter.verses : []
        if (!chapterNum) continue
        for (const verse of verses) {
          const verseNum = Number(verse?.verse)
          const text = String(verse?.text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
          if (verseNum > 0 && text) {
            result.push({ book: bookName, chapter: chapterNum, verse: verseNum, text })
          }
        }
      }
    }
    return result
  }

  function downloadFile(url: string, onProgress: (pct: number) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      https.get(url, (response) => {
        if (response.statusCode === 301 || response.statusCode === 302) {
          const redirectUrl = response.headers.location
          if (redirectUrl) {
            https.get(redirectUrl, (res2) => {
              const chunks: Buffer[] = []
              const total = parseInt(res2.headers['content-length'] || '0', 10)
              let downloaded = 0
              res2.on('data', (chunk: Buffer) => {
                chunks.push(chunk)
                downloaded += chunk.length
                if (total > 0) {
                  onProgress(Math.round((downloaded / total) * 100))
                }
              })
              res2.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
              res2.on('error', reject)
            }).on('error', reject)
            return
          }
        }
        if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP ${response.statusCode || 'error'} from ${url}`))
          response.resume()
          return
        }
        const chunks: Buffer[] = []
        const total = parseInt(response.headers['content-length'] || '0', 10)
        let downloaded = 0
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
          downloaded += chunk.length
          if (total > 0) {
            onProgress(Math.round((downloaded / total) * 100))
          }
        })
        response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        response.on('error', reject)
      }).on('error', reject)
    })
  }

  // ── Existing Handlers ──────────────────────────────────────────────────────

  ipcMain.handle('songs.getAll', async () => {
    const rows = db.prepare(`
      SELECT 
        s.id AS song_id, s.title, s.artist, s.tempo, s.key,
        sec.id AS section_id, sec.type AS section_type, sec.content AS section_content, sec.order_num AS section_order
      FROM songs s
      LEFT JOIN song_sections sec ON s.id = sec.song_id
      ORDER BY s.id, sec.order_num
    `).all() as any[]

    const songsMap = new Map<number, any>()
    for (const row of rows) {
      if (!songsMap.has(row.song_id)) {
        songsMap.set(row.song_id, {
          id: row.song_id,
          title: row.title,
          artist: row.artist,
          tempo: row.tempo,
          key: row.key,
          sections: []
        })
      }
      if (row.section_id !== null) {
        songsMap.get(row.song_id).sections.push({
          id: row.section_id,
          type: row.section_type,
          text: row.section_content
        })
      }
    }
    return Array.from(songsMap.values())
  })

  ipcMain.handle('songs.importMany', async (_ev, args: { songs: Array<{ title: string; artist?: string; tempo?: number; key?: string; sections: Array<{ type: string; text: string }> }> }) => {
    if (!Array.isArray(args?.songs) || args.songs.length < 1 || args.songs.length > 100) throw new Error('Import between 1 and 100 songs per batch.')
    const songs = args.songs.map((song) => {
      const title = String(song?.title || '').trim().slice(0, 500)
      if (!title) throw new Error('Imported song title is required.')
      const tempo = song.tempo == null ? null : Number(song.tempo)
      if (tempo !== null && (!Number.isInteger(tempo) || tempo < 1 || tempo > 500)) throw new Error(`Song "${title}" has an invalid tempo.`)
      const sectionsInput = Array.isArray(song.sections) ? song.sections : []
      if (sectionsInput.length > 500) throw new Error(`Song "${title}" has too many sections.`)
      const sections = sectionsInput.map((section) => ({
        type: String(section?.type || 'Verse').trim().slice(0, 100) || 'Verse',
        text: String(section?.text || ''),
      }))
      return {
        title,
        artist: String(song.artist || '').trim().slice(0, 300) || null,
        tempo,
        key: String(song.key || '').trim().slice(0, 32) || null,
        sections: sections.length ? sections : [{ type: 'Verse', text: '' }],
      }
    })
    if (Buffer.byteLength(JSON.stringify(songs), 'utf8') > 8 * 1024 * 1024) throw new Error('Imported song batch exceeds the 8 MB limit.')
    return trackSharedEdit(`Import ${songs.length} songs`, () => {
      const songInsert = db.prepare('INSERT INTO songs (title, artist, tempo, key) VALUES (?, ?, ?, ?)')
      const sectionInsert = db.prepare('INSERT INTO song_sections (song_id, type, content, order_num) VALUES (?, ?, ?, ?)')
      const importTx = db.transaction((values: typeof songs) => values.map((song) => {
        const songId = Number(songInsert.run(song.title, song.artist, song.tempo, song.key).lastInsertRowid)
        const sections = song.sections.map((section, index) => {
          const id = Number(sectionInsert.run(songId, section.type, section.text, index + 1).lastInsertRowid)
          return { id, type: section.type, text: section.text }
        })
        return { id: songId, title: song.title, artist: song.artist || undefined, tempo: song.tempo || undefined, key: song.key || undefined, sections }
      }))
      return importTx(songs)
    }, ['songs', 'song_sections'])
  })

  ipcMain.handle('songs.create', async (_ev, args: { title: string, artist?: string, tempo?: number, key?: string }) => {
    return trackSharedEdit('Create song', () => {
      const info = db.prepare('INSERT INTO songs (title, artist, tempo, key) VALUES (?, ?, ?, ?)').run(
        args.title, args.artist || null, args.tempo || null, args.key || null
      )
      const songId = info.lastInsertRowid as number
      const secInfo = db.prepare('INSERT INTO song_sections (song_id, type, content, order_num) VALUES (?, ?, ?, ?)').run(
        songId, 'Verse', '[C]Verse text', 1
      )
      return {
        id: songId,
        title: args.title,
        artist: args.artist,
        tempo: args.tempo,
        key: args.key,
        sections: [{ id: secInfo.lastInsertRowid as number, type: 'Verse', text: '[C]Verse text' }]
      }
    }, ['songs', 'song_sections'])
  })

  ipcMain.handle('songs.updateTitle', async (_ev, args: { id: number, title: string }) => {
    trackSharedEdit('Rename song', () => db.prepare('UPDATE songs SET title = ? WHERE id = ?').run(args.title, args.id), ['songs'])
  })

  ipcMain.handle('songs.delete', async (_ev, args: { id: number }) => {
    trackSharedEdit('Delete song', () => {
      const deleteTx = db.transaction((id: number) => {
        db.prepare('DELETE FROM song_sections WHERE song_id = ?').run(id)
        db.prepare('DELETE FROM songs WHERE id = ?').run(id)
      })
      deleteTx(args.id)
    }, ['songs', 'song_sections'])
  })

  ipcMain.handle('songs.addSection', async (_ev, args: { songId: number, type: string, text: string }) => {
    return trackSharedEdit('Add song section', () => {
      const maxOrderRow = db.prepare('SELECT COALESCE(MAX(order_num), 0) AS m FROM song_sections WHERE song_id = ?').get(args.songId) as { m: number }
      const nextOrder = maxOrderRow.m + 1
      const info = db.prepare('INSERT INTO song_sections (song_id, type, content, order_num) VALUES (?, ?, ?, ?)').run(
        args.songId, args.type, args.text, nextOrder
      )
      return { id: info.lastInsertRowid as number, type: args.type, text: args.text }
    }, ['song_sections'])
  })

  ipcMain.handle('songs.updateSection', async (_ev, args: { songId: number, sectionId: number, type?: string, text?: string }) => {
    trackSharedEdit('Edit song section', () => {
      if (args.type !== undefined) {
        db.prepare('UPDATE song_sections SET type = ? WHERE id = ? AND song_id = ?').run(args.type, args.sectionId, args.songId)
      }
      if (args.text !== undefined) {
        db.prepare('UPDATE song_sections SET content = ? WHERE id = ? AND song_id = ?').run(args.text, args.sectionId, args.songId)
      }
    }, ['song_sections'])
  })

  ipcMain.handle('songs.deleteSection', async (_ev, args: { songId: number, sectionId: number }) => {
    trackSharedEdit('Delete song section', () => db.prepare('DELETE FROM song_sections WHERE id = ? AND song_id = ?').run(args.sectionId, args.songId), ['song_sections'])
  })

  ipcMain.handle('songs.moveSections', async (_ev, args: { songId: number, sectionIds: number[] }) => {
    trackSharedEdit('Reorder song sections', () => {
      const updateStmt = db.prepare('UPDATE song_sections SET order_num = ? WHERE id = ? AND song_id = ?')
      const moveTx = db.transaction((songId: number, sectionIds: number[]) => {
        sectionIds.forEach((id, idx) => {
          updateStmt.run(idx + 1, id, songId)
        })
      })
      moveTx(args.songId, args.sectionIds)
    }, ['song_sections'])
  })

  ipcMain.handle('schedule.getItems', async () => {
    return db.prepare('SELECT * FROM schedule_items ORDER BY order_num').all()
  })

  ipcMain.handle('schedule.addItem', async (_ev, args: { scheduleId: number, type: string, content: string }) => {
    return trackScheduleEdit(Number(args.scheduleId), 'Add scheduled cue', () => {
      const addTx = db.transaction(() => {
        const maxOrderRow = db.prepare('SELECT COALESCE(MAX(order_num), 0) AS m FROM schedule_items WHERE schedule_id = ?').get(args.scheduleId) as { m: number }
        const nextOrder = maxOrderRow.m + 1
        const info = db.prepare('INSERT INTO schedule_items (schedule_id, item_type, content, order_num) VALUES (?, ?, ?, ?)').run(
          args.scheduleId, args.type, args.content, nextOrder
        )
        const id = Number(info.lastInsertRowid)
        addLegacyScheduleCue(args.scheduleId, { id, type: args.type, content: args.content, order: nextOrder })
        return { id, item_type: args.type, content: args.content }
      })
      return addTx()
    })
  })

  ipcMain.handle('schedule.updateItem', async (_ev, args: { id: number, type?: string, content?: string }) => {
    trackScheduleItemEdit(Number(args.id), 'Edit scheduled cue', () => {
      if (args.type !== undefined) {
        db.prepare('UPDATE schedule_items SET item_type = ? WHERE id = ?').run(args.type, args.id)
      }
      if (args.content !== undefined) {
        db.prepare('UPDATE schedule_items SET content = ? WHERE id = ?').run(args.content, args.id)
      }
      updateLegacyScheduleCue(args.id, args)
    })
  })

  ipcMain.handle('schedule.deleteItem', async (_ev, args: { id: number }) => {
    trackScheduleItemEdit(Number(args.id), 'Delete scheduled cue', () => {
      deleteLegacyScheduleCue(args.id)
      db.prepare('DELETE FROM schedule_items WHERE id = ?').run(args.id)
    })
  })

  ipcMain.handle('schedule.moveItems', async (_ev, args: { scheduleId: number, itemIds: number[] }) => {
    trackScheduleEdit(Number(args.scheduleId), 'Reorder scheduled cues', () => {
      const updateStmt = db.prepare('UPDATE schedule_items SET order_num = ? WHERE id = ? AND schedule_id = ?')
      const moveTx = db.transaction((scheduleId: number, itemIds: number[]) => {
        itemIds.forEach((id, idx) => {
          updateStmt.run(idx + 1, id, scheduleId)
        })
      })
      moveTx(args.scheduleId, args.itemIds)
      moveLegacyScheduleCues(args.scheduleId, args.itemIds)
    })
  })

  ipcMain.handle('themes.getAll', async () => {
    return db.prepare('SELECT * FROM themes ORDER BY id').all()
  })

  ipcMain.handle('themes.create', async (_ev, args: { name: string, bg: string, textStyle: string, backgroundImage?: string, textColor?: string, fontSize?: number }) => {
    return trackSharedEdit('Create theme', () => {
      const info = db.prepare(
        'INSERT INTO themes (name, background, text_style, backgroundImage, text_color, font_size) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(args.name, args.bg, args.textStyle, args.backgroundImage || '', args.textColor || '#ffffff', args.fontSize || 42)
      return { id: info.lastInsertRowid as number, ...args }
    }, ['themes'])
  })

  ipcMain.handle('media.getFolders', async () => {
    return db.prepare('SELECT * FROM media_folders ORDER BY name').all()
  })

  ipcMain.handle('media.createFolder', async (_ev, args: { name: string, parentId?: number | null }) => {
    return trackSharedEdit('Create media folder', () => {
      const info = db.prepare('INSERT INTO media_folders (name, parent_id) VALUES (?, ?)').run(
        args.name, args.parentId !== undefined ? args.parentId : null
      )
      return { id: info.lastInsertRowid as number, name: args.name, parent_id: args.parentId }
    }, ['media_folders'])
  })

  ipcMain.handle('media.getAssets', async (_ev, args: { folderId?: number | null, type?: string }) => {
    let sql = 'SELECT * FROM media_assets'
    const params: any[] = []
    const conditions: string[] = []

    if (args.type) {
      conditions.push('type = ?')
      params.push(args.type)
    }

    if (args.folderId !== undefined) {
      if (args.folderId === null) {
        conditions.push('folder_id IS NULL')
      } else {
        conditions.push('folder_id = ?')
        params.push(args.folderId)
      }
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ')
    }
    sql += ' ORDER BY id DESC'
    const rows = db.prepare(sql).all(...params) as Array<Record<string, any>>
    return rows.map((row) => {
      try {
        const stat = fs.statSync(String(row.path || ''))
        return { ...row, missing: !stat.isFile(), fileSize: stat.size, modifiedAt: stat.mtimeMs }
      } catch { return { ...row, missing: true, fileSize: 0, modifiedAt: null } }
    })
  })

  ipcMain.handle('media.createAsset', async (_ev, args: { path: string, type: string, name: string, duration?: number | null, folderId?: number | null, thumbnail?: string; tags?: string[] }) => {
    return trackSharedEdit('Add media asset', () => {
      const info = db.prepare(
        'INSERT INTO media_assets (path, type, name, duration, folder_id, thumbnail, tags) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(args.path, args.type, args.name, args.duration !== undefined ? args.duration : null, args.folderId !== undefined ? args.folderId : null, args.thumbnail || null, JSON.stringify(args.tags || []))
      return { id: info.lastInsertRowid as number, ...args }
    }, ['media_assets'])
  })

  ipcMain.handle('media.createAssets', async (_ev, args: { assets: Array<{ path: string; type: string; name: string; duration?: number | null; folderId?: number | null; thumbnail?: string; tags?: string[] }> }) => {
    if (!Array.isArray(args?.assets) || args.assets.length > 1000) throw new Error('Media import contains an invalid number of assets.')
    return trackSharedEdit(`Import ${args.assets.length} media assets`, () => {
      const insert = db.prepare('INSERT INTO media_assets (path, type, name, duration, folder_id, thumbnail, tags) VALUES (?, ?, ?, ?, ?, ?, ?)')
      const addTx = db.transaction((assets: typeof args.assets) => assets.map((asset) => {
        const info = insert.run(asset.path, asset.type, asset.name, asset.duration !== undefined ? asset.duration : null, asset.folderId !== undefined ? asset.folderId : null, asset.thumbnail || null, JSON.stringify(asset.tags || []))
        return { id: Number(info.lastInsertRowid), ...asset }
      }))
      return addTx(args.assets)
    }, ['media_assets'])
  })

  ipcMain.handle('media.updateAsset', async (_ev, args: { id: number; name?: string; path?: string; tags?: string[]; folderId?: number | null }) => {
    return trackSharedEdit('Update media details', () => {
      const current = db.prepare('SELECT id FROM media_assets WHERE id = ?').get(args.id)
      if (!current) throw new Error('Media asset not found.')
      if (args.name !== undefined) db.prepare('UPDATE media_assets SET name = ? WHERE id = ?').run(String(args.name).trim().slice(0, 300), args.id)
      if (args.path !== undefined) db.prepare('UPDATE media_assets SET path = ? WHERE id = ?').run(String(args.path).slice(0, 2000), args.id)
      if (args.tags !== undefined) {
        const tags = args.tags.map((tag) => String(tag).trim().slice(0, 64)).filter(Boolean).slice(0, 40)
        db.prepare('UPDATE media_assets SET tags = ? WHERE id = ?').run(JSON.stringify(tags), args.id)
      }
      if (args.folderId !== undefined) db.prepare('UPDATE media_assets SET folder_id = ? WHERE id = ?').run(args.folderId, args.id)
      return db.prepare('SELECT * FROM media_assets WHERE id = ?').get(args.id)
    }, ['media_assets'])
  })

  ipcMain.handle('media.getAssetInfo', async (_ev, filePath: string) => {
    try {
      const info = fs.statSync(filePath)
      return { exists: info.isFile(), size: info.size, modifiedAt: info.mtimeMs }
    } catch { return { exists: false, size: 0, modifiedAt: null } }
  })

  ipcMain.handle('media.deleteAsset', async (_ev, args: { id: number }) => {
    trackSharedEdit('Delete media asset', () => db.prepare('DELETE FROM media_assets WHERE id = ?').run(args.id), ['media_assets'])
  })

  // Output control: BLACK/LOGO/CLEAR
  ipcMain.on('output-action', (_ev, payload: { action: string }) => {
    const action = payload.action
    if (action === 'CLEAR' || action === 'BLACK' || action === 'LOGO' || action === 'FADE_TO_BLACK') {
      if (outputFadeTimer) clearTimeout(outputFadeTimer)
      outputFadeTimer = null
    }
    if (action === 'CLEAR') overrideAction = null
    else if (action === 'BLACK' || action === 'FADE_TO_BLACK') overrideAction = 'BLACK'
    else if (action === 'LOGO') overrideAction = 'LOGO'
    for (const w of outputWindows) {
      if (!w.isDestroyed()) {
        if (action === 'FULLSCREEN') {
          w.setFullScreen(true)
        } else {
          w.webContents.send('output-action', { action })
        }
      }
    }

    if (action === 'BLACK' || action === 'LOGO' || action === 'CLEAR') {
      getOutputWindows().forEach((w, outId) => {
        if (w.isDestroyed()) return
        markOutputStateSent(outId)
        const baseState = outputStateCache.get(outId) || { slideTitle: 'Idle' }
        const state = action === 'BLACK'
          ? { ...baseState, mode: 'black' }
          : action === 'LOGO'
            ? { ...baseState, mode: 'logo', slideTitle: 'Church Logo' }
            : { ...baseState, mode: undefined }
        sendOscOutputFeedback(outId, state)
        w.webContents.send('output-state', { outputId: outId, state, sentAt: Date.now() })
      })
    }

    if (action === 'FADE_TO_BLACK') {
      getOutputWindows().forEach((output, outId) => {
        if (output.isDestroyed()) return
        markOutputStateSent(outId)
        const baseState = outputStateCache.get(outId) || { slideTitle: 'Idle' }
        const state = { ...baseState, mode: 'fade-to-black' }
        sendOscOutputFeedback(outId, state)
        output.webContents.send('output-state', { outputId: outId, state, sentAt: Date.now() })
        try {
          broadcastState({ outId, state })
        } catch {
          // ignore if sync server isn't running
        }
      })
      outputFadeTimer = setTimeout(() => {
        outputFadeTimer = null
        if (overrideAction !== 'BLACK') return
        getOutputWindows().forEach((output, outId) => {
          if (output.isDestroyed()) return
          markOutputStateSent(outId)
          const baseState = outputStateCache.get(outId) || { slideTitle: 'Idle' }
          const state = { ...baseState, mode: 'black' }
          sendOscOutputFeedback(outId, state)
          output.webContents.send('output-state', { outputId: outId, state, sentAt: Date.now() })
          try {
            broadcastState({ outId, state })
          } catch {
            // ignore if sync server isn't running
          }
        })
      }, 800)
    }
  })

  ipcMain.handle('outputs.mediaControl', async (_ev, payload: { action: string; seconds?: number }) => {
    const allowedActions = new Set(['play', 'pause', 'stop', 'seek', 'mute', 'unmute'])
    const action = String(payload?.action || '')
    if (!allowedActions.has(action)) throw new Error('Unsupported media transport action.')
    const seconds = Number(payload?.seconds)
    if (action === 'seek' && (!Number.isFinite(seconds) || seconds < 0 || seconds > 86_400)) {
      throw new Error('Media seek must be between 0 and 86400 seconds.')
    }
    let outputCount = 0
    for (const [outId, output] of getOutputWindows()) {
      if (lockedOutputIds.has(outId)) continue
      if (output.isDestroyed()) continue
      output.webContents.send('output-media-action', { action, ...(action === 'seek' ? { seconds } : {}) })
      outputCount += 1
    }
    outputCount += broadcastMediaAction({ action, ...(action === 'seek' ? { seconds } : {}) })
    return { outputCount }
  })

  ipcMain.on('output-window-control', (_ev, payload: { outId: number; action: string; bounds?: { width?: number; height?: number; x?: number; y?: number } }) => {
    const wmWindows = getOutputWindows()
    const target = wmWindows.get(payload.outId)
    if (!target || target.isDestroyed()) return
    const action = payload.action
    if (action === 'minimize') target.minimize()
    else if (action === 'maximize') target.maximize()
    else if (action === 'restore') target.restore()
    else if (action === 'close') target.hide()
    else if (action === 'show') target.show()
    else if (action === 'toggle-fullscreen') target.setFullScreen(!target.isFullScreen())
    else if (action === 'resize' && payload.bounds?.width && payload.bounds?.height) {
      const [x, y] = target.getPosition()
      target.setBounds({
        x: payload.bounds.x ?? x,
        y: payload.bounds.y ?? y,
        width: Math.max(320, payload.bounds.width),
        height: Math.max(180, payload.bounds.height),
      })
    } else if (action === 'move') {
      const [x, y] = target.getPosition()
      target.setPosition(payload.bounds?.x ?? x, payload.bounds?.y ?? y)
    }
  })

  ipcMain.on('output-performance', (event, payload: unknown) => {
    for (const [outId, output] of getOutputWindows()) {
      if (!output.isDestroyed() && output.webContents.id === event.sender.id) {
        updateOutputPerformance(outId, payload)
        return
      }
    }
  })

  ipcMain.on('output-set-locked', (_ev, payload: { outId: number; locked: boolean }) => {
    const outId = Number(payload?.outId)
    if (!Number.isInteger(outId) || outId <= 0) return
    if (payload.locked) {
      lockedOutputIds.add(outId)
      return
    }
    if (!lockedOutputIds.delete(outId)) return
    const nextState = outputStateCache.get(outId) || { slideTitle: 'Idle' }
    const visibleState = overrideAction === 'BLACK'
      ? { ...nextState, mode: 'black' }
      : overrideAction === 'LOGO'
        ? { ...nextState, mode: 'logo', slideTitle: 'Church Logo' }
        : nextState
    const target = getOutputWindows().get(outId)
    if (target && !target.isDestroyed()) {
      markOutputStateSent(outId)
      sendOscOutputFeedback(outId, visibleState)
      target.webContents.send('output-state', { outputId: outId, state: visibleState, sentAt: Date.now() })
    }
    try {
      broadcastState({ outId, state: visibleState })
    } catch {
      // ignore if sync server isn't running
    }
  })

  // State updates to outputs (operator can push a new slide state)
  ipcMain.on('output-set-state', (_ev, payload: { outId: number; state: any }) => {
    const windows = getOutputWindows()
    const target = windows.get(payload.outId)
    outputStateCache.set(payload.outId, payload.state)
    if (lockedOutputIds.has(payload.outId)) return
    markOutputStateSent(payload.outId)
    const state = overrideAction === 'BLACK'
      ? { ...payload.state, mode: 'black' }
      : overrideAction === 'LOGO'
        ? { ...payload.state, mode: 'logo', slideTitle: 'Church Logo' }
        : payload.state

    if (target && !target.isDestroyed()) {
      sendOscOutputFeedback(payload.outId, state)
      target.webContents.send('output-state', { outputId: payload.outId, state, sentAt: Date.now() })
    }

    try {
      broadcastState({ outId: payload.outId, state })
    } catch {
      // ignore if sync server isn't running
    }
  })

  // Update production text without replacing an output's current scene/media state.
  ipcMain.on('output-set-overlay-state', (_ev, payload: { outId: number; role?: string; look?: any; overlays?: Record<string, unknown> }) => {
    const existingState = outputStateCache.get(payload.outId) || { slideTitle: 'Idle' }
    const outputRole = existingState.role || payload.role || 'audience'
    if (existingState.role === 'stage' || payload.role === 'stage' || outputRole === 'stage') return

    const allowedOverlayKeys = ['announcementText', 'propsText', 'propsImagePath', 'lowerThirdText', 'lowerThirdImagePath', 'alertText'] as const
    const overlayUpdates: Record<string, string> = {}
    for (const key of allowedOverlayKeys) {
      const value = payload.overlays?.[key]
      if (typeof value === 'string') overlayUpdates[key] = value.trim().slice(0, key.endsWith('ImagePath') ? 2048 : 500)
    }
    const state: Record<string, any> = {
      ...existingState,
      ...overlayUpdates,
      role: outputRole,
      ...(payload.look ? { look: payload.look } : {}),
    }
    delete state.stage
    delete state.stageLayout
    outputStateCache.set(payload.outId, state)

    if (lockedOutputIds.has(payload.outId)) return

    const windows = getOutputWindows()
    const target = windows.get(payload.outId)
    markOutputStateSent(payload.outId)
    const visibleState = overrideAction === 'BLACK'
      ? { ...state, mode: 'black' }
      : overrideAction === 'LOGO'
        ? { ...state, mode: 'logo', slideTitle: 'Church Logo' }
        : state
    if (target && !target.isDestroyed()) {
      sendOscOutputFeedback(payload.outId, visibleState)
      target.webContents.send('output-state', { outputId: payload.outId, state: visibleState, sentAt: Date.now() })
    }
    try {
      broadcastState({ outId: payload.outId, state: visibleState })
    } catch {
      // ignore if sync server isn't running
    }
  })

  ipcMain.handle('ndi.enable', async (_ev, _enabled: boolean) => {
    return { available: false, enabled: false, adapter: null, reason: ndiUnavailableReason }
  })

  ipcMain.handle('ndi.status', async () => ({
    available: false,
    enabled: false,
    adapter: null,
    reason: ndiUnavailableReason
  }))

  ipcMain.handle('dialog.openFiles', async (_ev, options?: {
    title?: string
    filters?: Array<{ name: string; extensions: string[] }>
    multiSelections?: boolean
  }) => {
    const result = await dialog.showOpenDialog({
      title: options?.title,
      filters: options?.filters,
      properties: options?.multiSelections ? ['openFile', 'multiSelections'] : ['openFile']
    })
    if (result.canceled) return []
    return result.filePaths
  })

  ipcMain.handle('fs.readTextFile', async (_ev, filePath: string) => {
    return fs.promises.readFile(filePath, 'utf8')
  })

  registerBibleHandlers()
}

function registerBibleHandlers() {
  ipcMain.handle('bibles.importFromOsis', async (event, args) => {
    const { translationCode, language, filePath } = args
    try {
      const bibleId = await importOsisBibleFromFile(translationCode, language, filePath, (percent) => {
        event.sender.send('bible-import-progress', { translationCode, progress: percent })
      })
      return bibleId
    } catch (err) {
      return { error: (err as Error).message }
    }
  })

  ipcMain.handle('bibles.openXmlFiles', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Bible XML', extensions: ['xml'] }],
      title: 'Import Bible translation XML files',
    })
    if (res.canceled) return []
    return res.filePaths
  })

  ipcMain.handle('bibles.importXmlFiles', async (event, filePaths: string[]) => {
    const results: any[] = []
    for (const filePath of Array.isArray(filePaths) ? filePaths : []) {
      if (!filePath) continue
      try {
        const result = await importBibleXmlFromFile(filePath, (progress) => {
          event.sender.send('bible-import-progress', {
            translationCode: path.basename(filePath),
            filePath,
            progress,
          })
        })
        results.push(result)
      } catch (error) {
        results.push({ filePath, error: (error as Error).message })
      }
    }
    return results
  })

  ipcMain.handle('bibles.openOsisFile', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'OSIS XML', extensions: ['osis', 'xml'] }] })
    if (res.canceled || res.filePaths.length === 0) return null
    return res.filePaths[0]
  })

  ipcMain.handle('bibles.openEasyWorshipFile', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'EasyWorship Bible', extensions: ['ewb'] }] })
    if (res.canceled || res.filePaths.length === 0) return null
    return res.filePaths[0]
  })

  ipcMain.handle('bibles.importFromEasyWorship', async (event, args) => {
    const { translationCode, language, filePath } = args
    try {
      const bibleId = await importEasyWorshipBibleFromFile(translationCode, language, filePath, (percent) => {
        event.sender.send('bible-import-progress', { translationCode, progress: percent })
      })
      return bibleId
    } catch (err) {
      return { error: (err as Error).message }
    }
  })

  ipcMain.handle('bibles.listTranslations', async () => {
    try {
      const rows = db.prepare('SELECT id, translation AS code, COALESCE(NULLIF(name, \'\'), translation) AS name, language FROM bibles ORDER BY id').all()
      const seen = new Set<string>()
      return rows.filter((row: any) => {
        const key = String(row.code || '').trim().toUpperCase()
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
      }).map((r: any) => ({ id: r.id, code: r.code, name: r.name || r.code, language: r.language || 'en' }))
    } catch {
      return []
    }
  })

  ipcMain.handle('bibles.collections.list', async () => {
    const collections = db.prepare('SELECT id, name, created_at AS createdAt, updated_at AS updatedAt FROM scripture_collections ORDER BY name COLLATE NOCASE, id').all() as Array<{ id: number; name: string; createdAt: string; updatedAt: string }>
    const items = db.prepare(`
      SELECT id, collection_id AS collectionId, book, chapter, verse, translation, text,
             secondary_translation AS secondaryTranslation, secondary_text AS secondaryText, order_num AS orderNum
      FROM scripture_collection_items
      ORDER BY collection_id, order_num, id
    `).all() as Array<Record<string, any>>
    const itemsByCollection = new Map<number, Array<Record<string, any>>>()
    for (const item of items) {
      const collectionItems = itemsByCollection.get(item.collectionId) || []
      collectionItems.push(item)
      itemsByCollection.set(item.collectionId, collectionItems)
    }
    return collections.map((collection) => ({ ...collection, items: itemsByCollection.get(collection.id) || [] }))
  })

  ipcMain.handle('bibles.collections.create', async (_event, args: { name?: string }) => {
    const name = String(args?.name || '').trim().slice(0, 120)
    if (!name) throw new Error('Enter a name for this scripture collection.')
    const result = db.prepare('INSERT INTO scripture_collections (name) VALUES (?)').run(name)
    return { id: Number(result.lastInsertRowid), name }
  })

  ipcMain.handle('bibles.collections.rename', async (_event, args: { id: number; name: string }) => {
    const id = Number(args?.id)
    const name = String(args?.name || '').trim().slice(0, 120)
    if (!Number.isSafeInteger(id) || id <= 0 || !name) throw new Error('Choose a collection and enter a valid name.')
    const result = db.prepare("UPDATE scripture_collections SET name = ?, updated_at = datetime('now') WHERE id = ?").run(name, id)
    if (!result.changes) throw new Error('That scripture collection no longer exists.')
    return { id, name }
  })

  ipcMain.handle('bibles.collections.delete', async (_event, rawId: number) => {
    const id = Number(rawId)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Choose a valid scripture collection.')
    const remove = db.transaction(() => {
      db.prepare('DELETE FROM scripture_collection_items WHERE collection_id = ?').run(id)
      db.prepare('DELETE FROM scripture_collections WHERE id = ?').run(id)
    })
    remove()
  })

  ipcMain.handle('bibles.collections.addItems', async (_event, args: { collectionId: number; items: Array<Record<string, unknown>> }) => {
    const collectionId = Number(args?.collectionId)
    if (!Number.isSafeInteger(collectionId) || collectionId <= 0) throw new Error('Choose a valid scripture collection.')
    const collectionExists = db.prepare('SELECT 1 FROM scripture_collections WHERE id = ?').get(collectionId)
    if (!collectionExists) throw new Error('That scripture collection no longer exists.')
    const items = Array.isArray(args?.items) ? args.items.slice(0, 1000) : []
    const insert = db.prepare(`
      INSERT OR IGNORE INTO scripture_collection_items
        (collection_id, book, chapter, verse, translation, text, secondary_translation, secondary_text, order_num)
      VALUES (
        @collectionId, @book, @chapter, @verse, @translation, @text, @secondaryTranslation, @secondaryText,
        COALESCE((SELECT MAX(order_num) + 1 FROM scripture_collection_items WHERE collection_id = @collectionId), 1)
      )
    `)
    let added = 0
    const saveItems = db.transaction(() => {
      for (const item of items) {
        const book = String(item.book || '').trim().slice(0, 80)
        const chapter = Number(item.chapter)
        const verse = Number(item.verse)
        const translation = String(item.translation || '').trim().toUpperCase().slice(0, 20)
        const text = String(item.text || '').trim().slice(0, 8000)
        const secondaryTranslation = String(item.secondaryTranslation || '').trim().toUpperCase().slice(0, 20)
        const secondaryText = String(item.secondaryText || '').trim().slice(0, 8000)
        if (!book || !Number.isSafeInteger(chapter) || chapter < 1 || !Number.isSafeInteger(verse) || verse < 1 || !translation || !text) continue
        const result = insert.run({ collectionId, book, chapter, verse, translation, text, secondaryTranslation, secondaryText })
        added += Number(result.changes)
      }
      db.prepare("UPDATE scripture_collections SET updated_at = datetime('now') WHERE id = ?").run(collectionId)
    })
    saveItems()
    return { added }
  })

  ipcMain.handle('bibles.collections.removeItem', async (_event, rawItemId: number) => {
    const itemId = Number(rawItemId)
    if (!Number.isSafeInteger(itemId) || itemId <= 0) throw new Error('Choose a valid scripture collection item.')
    db.prepare('DELETE FROM scripture_collection_items WHERE id = ?').run(itemId)
  })

  ipcMain.handle('bibles.getBooks', async (_ev, args?: { translationId?: number }) => {
    const orderedBooks = [
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
    '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
    'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
    'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
    'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
    'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon',
    'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation'
    ]
    if (!args?.translationId) return orderedBooks
    try {
      const rows = db.prepare('SELECT DISTINCT book FROM verses WHERE bible_id = ?').all(args.translationId) as Array<{ book: string }>
      const available = new Set(rows.map((row) => row.book))
      return orderedBooks.filter((book) => available.has(book))
    } catch {
      return orderedBooks
    }
  })

  ipcMain.handle('bibles.getChapters', async (_ev, args: { book: string; translationId?: number }) => {
    try {
      let sql = 'SELECT DISTINCT chapter FROM verses WHERE book = ?'
      const params: any[] = [args.book]
      if (args.translationId) {
        sql = 'SELECT DISTINCT chapter FROM verses WHERE bible_id = ? AND book = ?'
        params.unshift(args.translationId)
      }
      sql += ' ORDER BY chapter'
      const rows = db.prepare(sql).all(...params)
      return rows.map((r: any) => r.chapter)
    } catch {
      return []
    }
  })

  ipcMain.handle('bibles.getVerses', async (_ev, args: { book: string; chapter: number; translationId?: number }) => {
    const { book, chapter, translationId } = args
    try {
      let sql = 'SELECT verse, text FROM verses WHERE book = ? AND chapter = ? ORDER BY verse'
      const params: any[] = [book, chapter]
      if (translationId) {
        sql = 'SELECT v.verse, v.text FROM verses v WHERE v.bible_id = ? AND v.book = ? AND v.chapter = ? ORDER BY v.verse'
        params.unshift(translationId)
      }
      return db.prepare(sql).all(...params)
    } catch {
      return []
    }
  })

  ipcMain.handle('bibles.search', async (_ev, args: { query: string; translationId?: number }) => {
    const { query, translationId } = args
    if (!query || !query.trim()) return []
    const terms = query
      .trim()
      .replace(/["']/g, '')
      .split(/\s+/)
      .map((term) => term.trim())
      .filter(Boolean)
    if (!terms.length) return []

    const ftsTerms = terms
      .map((term) => term.replace(/[^a-z0-9_]/gi, ''))
      .filter(Boolean)

    try {
      if (ftsTerms.length) {
        const matchQuery = ftsTerms.map((term) => `${term}*`).join(' AND ')
        let sql = `
          SELECT v.book, v.chapter, v.verse, v.text
          FROM verses v
          JOIN verses_fts f ON v.id = f.rowid
          WHERE f.text MATCH ?
          ORDER BY v.book, v.chapter, v.verse
          LIMIT 100
        `
        const params: any[] = [matchQuery]
        if (translationId) {
          sql = `
            SELECT v.book, v.chapter, v.verse, v.text
            FROM verses v
            JOIN verses_fts f ON v.id = f.rowid
            WHERE v.bible_id = ? AND f.text MATCH ?
            ORDER BY v.book, v.chapter, v.verse
            LIMIT 100
          `
          params.unshift(translationId)
        }
        const ftsResults = db.prepare(sql).all(...params)
        if (ftsResults.length) return ftsResults
      }
    } catch (e) {
      console.error('Bible search FTS5 failed, falling back to partial text search:', e)
    }

    try {
      const likeConditions = terms.map(() => 'LOWER(v.text) LIKE ?').join(' AND ')
      let sql = `
        SELECT v.book, v.chapter, v.verse, v.text
        FROM verses v
        WHERE ${likeConditions}
        ORDER BY v.book, v.chapter, v.verse
        LIMIT 100
      `
      const params: any[] = terms.map((term) => `%${term.toLowerCase()}%`)
      if (translationId) {
        sql = `
          SELECT v.book, v.chapter, v.verse, v.text
          FROM verses v
          WHERE v.bible_id = ? AND ${likeConditions}
          ORDER BY v.book, v.chapter, v.verse
          LIMIT 100
        `
        params.unshift(translationId)
      }
      return db.prepare(sql).all(...params)
    } catch {
      return []
    }
  })
}
