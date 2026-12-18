import { contextBridge, ipcRenderer } from 'electron'
import { OutputLook, PresentationScene, PresentationSceneSummary, PresentationTemplate, ProductionOverlayState, ProjectWorkspace, SceneTransition, ShowCue, ShowMacro, ShowPlaylist, ShowProject, ShowTimer, StageDisplayLayout } from './shared/presentation'
import { MidiInputConfig } from './shared/midi'
import { DmxConfig } from './shared/dmx'
import { MidiOutputConfig } from './shared/midiOutput'
import { AutomationSchedule } from './shared/automationSchedule'
import { RoutedSource, SourceFrame, SourceAudioLevel } from './shared/liveSources'
import type { RemoteSelection } from './shared/remote'
import type { VerseMatch } from './shared/scriptureMatching'
import type { LiveNotesSession, LiveNotesSummary, SpeechEngineStatus, SpeechTranscription } from './shared/liveScripture'

type OutputAPI = {
  onOutputState: (cb: (payload: any) => void) => void | (() => void)
  setState: (outId: number, state: any) => void
  setLocked: (outId: number, locked: boolean) => void
  setOverlayState: (outId: number, payload: { role: string; look?: OutputLook; overlays: Partial<ProductionOverlayState> }) => void
  actions: {
    black: () => void
    fadeToBlack: () => void
    logo: () => void
    clear: () => void
    standby: () => void
    fullscreen: () => void
    media: (action: 'play' | 'pause' | 'stop' | 'seek' | 'mute' | 'unmute', seconds?: number) => Promise<{ outputCount: number }>
  }
  windowControl: (outId: number, action: string, bounds?: { width?: number; height?: number; x?: number; y?: number }) => void
  createWindow: (displayId?: number, fullScreen?: boolean, outId?: number) => Promise<{ id: number }>
  createForDisplays: (displayIds: number[], fullScreen?: boolean) => Promise<{ ids: number[] }>
  destroyWindow: (outId: number) => Promise<{ success: boolean }>
  list: () => Promise<any[]>
  onWindowsChanged: (cb: () => void) => () => void
  assignToDisplay: (outId: number, displayId: number) => Promise<{ success: boolean }>
  getConfigs: () => Promise<Array<{ id: number; name: string; role: string; resolution: string; active: boolean; displayId?: number | null }>>
  saveConfig: (config: { id: number; name?: string; role?: string; resolution?: string; active?: boolean; displayId?: number | null }) => Promise<any>
}

type API = {
  clipboard: { writeText: (text: string) => Promise<void> }
  presentations: {
    getHistoryStatus: (projectId: number) => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
    undoProject: (projectId: number) => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
    redoProject: (projectId: number) => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
    listProjects: () => Promise<ShowProject[]>
    createProject: (name: string) => Promise<ShowProject>
    getWorkspace: (projectId: number) => Promise<ProjectWorkspace>
    getProjectTheme: (projectId: number) => Promise<Record<string, unknown>>
    getAutomation: (projectId: number) => Promise<AutomationSchedule>
    saveAutomation: (projectId: number, config: AutomationSchedule) => Promise<AutomationSchedule>
    saveProjectTheme: (projectId: number, theme: Record<string, unknown>) => Promise<Record<string, unknown>>
    exportBundle: (projectId: number) => Promise<string | null>
    exportText: (projectId: number) => Promise<string | null>
    exportPdf: (projectId: number) => Promise<string | null>
    exportSlidesPdf: (projectId: number) => Promise<string | null>
    importBundle: () => Promise<{ id: number; name: string } | null>
    createPlaylist: (projectId: number, name: string) => Promise<ShowPlaylist>
    createCue: (args: { playlistId: number; type: string; title: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string }) => Promise<ShowCue>
    updateCue: (args: { id: number; type?: string; title?: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string; transition?: SceneTransition | null; actions?: Array<Record<string, unknown>> }) => Promise<void>
    deleteCue: (cueId: number) => Promise<void>
    moveCues: (playlistId: number, cueIds: number[]) => Promise<void>
    getScene: (slideId: number) => Promise<PresentationScene>
    getSceneForCue: (cueId: number) => Promise<PresentationScene | null>
    listScenes: (projectId: number) => Promise<PresentationSceneSummary[]>
    saveScene: (scene: PresentationScene) => Promise<PresentationScene>
    saveSceneSet: (scenes: PresentationScene[]) => Promise<PresentationScene[]>
    listTemplates: (projectId: number) => Promise<PresentationTemplate[]>
    saveTemplate: (projectId: number, name: string, scene: PresentationScene) => Promise<PresentationTemplate>
    listTemplateDependents: (projectId: number, templateId: number) => Promise<PresentationSceneSummary[]>
    updateTemplate: (projectId: number, templateId: number, scene: PresentationScene, selectedSceneIds: number[]) => Promise<{ template: PresentationTemplate; updatedScenes: PresentationSceneSummary[] }>
    listMacros: (projectId: number) => Promise<ShowMacro[]>
    saveMacro: (macro: { projectId: number; id?: number; name: string; actions: Array<Record<string, unknown>> }) => Promise<ShowMacro>
    deleteMacro: (projectId: number, macroId: number) => Promise<void>
  }
  sharedHistory: {
    getStatus: () => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
    undo: () => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
    redo: () => Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>
  }
  db?: {
    run: (sql: string, params?: any[]) => Promise<any>
  }
  songs: {
    getAll: () => Promise<any[]>
    importMany: (args: { songs: Array<{ title: string; artist?: string; tempo?: number; key?: string; sections: Array<{ type: string; text: string }> }> }) => Promise<any[]>
    create: (args: { title: string; artist?: string; tempo?: number; key?: string }) => Promise<any>
    updateTitle: (args: { id: number; title: string }) => Promise<void>
    delete: (args: { id: number }) => Promise<void>
    addSection: (args: { songId: number; type: string; text: string }) => Promise<any>
    updateSection: (args: { songId: number; sectionId: number; type?: string; text?: string }) => Promise<void>
    deleteSection: (args: { songId: number; sectionId: number }) => Promise<void>
    moveSections: (args: { songId: number; sectionIds: number[] }) => Promise<void>
  }
  schedule: {
    getItems: () => Promise<any[]>
    addItem: (args: { scheduleId: number; type: string; content: string }) => Promise<any>
    updateItem: (args: { id: number; type?: string; content?: string }) => Promise<void>
    deleteItem: (args: { id: number }) => Promise<void>
    moveItems: (args: { scheduleId: number; itemIds: number[] }) => Promise<void>
  }
  themes: {
    getAll: () => Promise<any[]>
    create: (args: { name: string; bg: string; textStyle: string; backgroundImage?: string; textColor?: string; fontSize?: number; settings?: Record<string, unknown> }) => Promise<any>
  }
  media: {
    getFolders: () => Promise<any[]>
    createFolder: (args: { name: string; parentId?: number | null }) => Promise<any>
    getAssets: (args: { folderId?: number | null; type?: string }) => Promise<any[]>
    createAsset: (args: { path: string; type: string; name: string; duration?: number | null; folderId?: number | null; thumbnail?: string; tags?: string[] }) => Promise<any>
    createAssets: (args: { assets: Array<{ path: string; type: string; name: string; duration?: number | null; folderId?: number | null; thumbnail?: string; tags?: string[] }> }) => Promise<any[]>
    updateAsset: (args: { id: number; name?: string; path?: string; tags?: string[]; folderId?: number | null }) => Promise<any>
    getAssetInfo: (filePath: string) => Promise<{ exists: boolean; size: number; modifiedAt: number | null }>
    readCanvasAsset: (filePath: string) => Promise<{ data: ArrayBuffer; mime: string }>
    deleteAsset: (args: { id: number }) => Promise<void>
  }
  outputs: OutputAPI
  devices: {
    sendDmx: (config: DmxConfig) => Promise<{ sent: true; host: string; port: number; universe: number; channels: number }>
    sendOsc: (args: { host: string; port: number; address: string; valueType?: 'none' | 'string' | 'integer' | 'float' | 'boolean'; value?: string | number | boolean | null }) => Promise<{ sent: true; host: string; port: number; address: string; bytes: number }>
    getOscInputConfig: () => Promise<{ enabled: boolean; port: number; allowLan: boolean; mappings: Array<{ id: string; address: string; action: string }>; feedback: { enabled: boolean; host: string; port: number; addressPrefix: string } }>
    getOscInputStatus: () => Promise<{ enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string }>
    configureOscInput: (config: { enabled: boolean; port: number; allowLan: boolean; mappings: Array<{ id: string; address: string; action: string }>; feedback: { enabled: boolean; host: string; port: number; addressPrefix: string } }) => Promise<{ config: { enabled: boolean; port: number; allowLan: boolean; mappings: Array<{ id: string; address: string; action: string }>; feedback: { enabled: boolean; host: string; port: number; addressPrefix: string } }; status: { enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string } }>
    stopOscInput: () => Promise<{ config: { enabled: boolean; port: number; allowLan: boolean; mappings: Array<{ id: string; address: string; action: string }>; feedback: { enabled: boolean; host: string; port: number; addressPrefix: string } }; status: { enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string } }>
    restoreOscInput: () => Promise<{ config: { enabled: boolean; port: number; allowLan: boolean; mappings: Array<{ id: string; address: string; action: string }>; feedback: { enabled: boolean; host: string; port: number; addressPrefix: string } }; status: { enabled: boolean; active: boolean; port: number; host: string; mappingCount: number; error?: string } }>
    configureOscFeedback: (feedback: { enabled: boolean; host: string; port: number; addressPrefix: string }) => Promise<{ enabled: boolean; host: string; port: number; addressPrefix: string }>
    testOscFeedback: () => Promise<{ sent: true; host: string; port: number; address: string; bytes: number }>
    getMidiInputConfig: () => Promise<MidiInputConfig>
    configureMidiInput: (config: MidiInputConfig) => Promise<MidiInputConfig>
    getMidiOutputConfig: () => Promise<MidiOutputConfig>
    configureMidiOutput: (config: MidiOutputConfig) => Promise<MidiOutputConfig>
    triggerMidiAction: (action: string) => Promise<{ accepted: true }>
  }
  sources: { listScreens: () => Promise<Array<{ id: string; name: string }>>; route: (outId: number, source: RoutedSource | null) => void; publishFrame: (frame: SourceFrame) => void; publishAudioLevel: (level: SourceAudioLevel) => void }
  looks: {
    getAll: (projectId?: number) => Promise<Record<number, OutputLook>>
    save: (outputId: number, look: OutputLook, projectId?: number) => Promise<void>
  }
  stageLayouts: {
    getAll: (projectId: number) => Promise<Record<number, StageDisplayLayout>>
    save: (projectId: number, outputId: number, layout: Partial<StageDisplayLayout>) => Promise<StageDisplayLayout>
  }
  timers: {
    list: (projectId: number) => Promise<ShowTimer[]>
    save: (args: { projectId: number; id?: number; name: string; mode: 'countdown' | 'elapsed'; durationSeconds: number }) => Promise<ShowTimer>
    delete: (projectId: number, timerId: number) => Promise<void>
    start: (projectId: number, timerId: number) => Promise<ShowTimer>
    stop: (projectId: number) => Promise<void>
  }
  remote: {
    getStatus: () => Promise<any>
    enable: (args: { port?: number; lanEnabled?: boolean }) => Promise<any>
    disable: () => Promise<any>
    setProjectId: (projectId: number | null) => Promise<number | null>
    setSelection: (selection: RemoteSelection) => Promise<void>
    onAction: (cb: (payload: { action: string; role: string }) => void) => () => void
  }
  speech: {
    status: (endpoint?: string) => Promise<SpeechEngineStatus>
    setup: () => Promise<{ success: boolean; message: string }>
    start: (endpoint?: string) => Promise<SpeechEngineStatus>
    stop: () => Promise<void>
    transcribe: (args: { audio: ArrayBuffer | Uint8Array; language?: string; endpoint?: string }) => Promise<SpeechTranscription>
    notes: {
      list: (projectId: number) => Promise<LiveNotesSummary[]>
      get: (id: string) => Promise<LiveNotesSession | null>
      save: (session: LiveNotesSession) => Promise<LiveNotesSession>
      delete: (id: string) => Promise<void>
      export: (session: LiveNotesSession, format: 'md' | 'txt' | 'json') => Promise<string | null>
    }
  }
  bibles: {
    matchScripture: (text: string, translationId: number) => Promise<VerseMatch[]>
    listTranslations: () => Promise<any>
    openOsisFile: () => Promise<string | null>
    importFromOsis: (translationCode: string, language: string, filePath: string) => Promise<any>
    openXmlFiles: () => Promise<string[]>
    importXmlFiles: (filePaths: string[]) => Promise<any[]>
    openEasyWorshipFile: () => Promise<string | null>
    importFromEasyWorship: (translationCode: string, language: string, filePath: string) => Promise<any>
    getBooks: (translationId?: number) => Promise<string[]>
    getChapters: (book: string, translationId?: number) => Promise<number[]>
    getVerses: (book: string, chapter: number, translationId?: number) => Promise<any[]>
    search: (query: string, translationId?: number) => Promise<any[]>
    collections: {
      list: () => Promise<Array<{ id: number; name: string; items: Array<Record<string, any>> }>>
      create: (name: string) => Promise<{ id: number; name: string }>
      rename: (id: number, name: string) => Promise<{ id: number; name: string }>
      delete: (id: number) => Promise<void>
      addItems: (collectionId: number, items: Array<Record<string, unknown>>) => Promise<{ added: number }>
      removeItem: (itemId: number) => Promise<void>
    }
    onImportProgress: (cb: (payload: { translationCode: string; progress: number }) => void) => () => void
    getOnlineSources: () => Promise<Array<{ code: string; name: string; language: string; url: string; format: string }>>
    downloadFromUrl: (args: { code: string; name: string; language: string; url: string; format: string }) => Promise<any>
    onDownloadProgress: (cb: (payload: { translationCode: string; progress: number }) => void) => () => void
  }
  ndi: {
    enable: (enabled: boolean) => Promise<{ available: boolean; enabled: boolean; adapter: string | null; reason?: string }>
    status: () => Promise<{ available: boolean; enabled: boolean; adapter: string | null; reason?: string }>
  }
  displays: {
    getAll: () => Promise<any[]>
    getPrimary: () => Promise<any>
    onChanged: (cb: (displays: any[]) => void) => () => void
  }
  app: {
    exportDiagnostics: (input: Record<string, unknown>) => Promise<string | null>
    getPdfAsset: (category: string, name: string) => Promise<ArrayBuffer>
    getVersion: () => Promise<string>
    getInfo: () => Promise<any>
  }
  dialog: {
    openFiles: (options?: {
      title?: string
      filters?: Array<{ name: string; extensions: string[] }>
      multiSelections?: boolean
    }) => Promise<string[]>
  }
  fs: {
    readTextFile: (filePath: string) => Promise<string>
  }
}

const api: API = {
  clipboard: { writeText: (text) => ipcRenderer.invoke('clipboard.writeText', text) },
  presentations: {
    getHistoryStatus: (projectId) => ipcRenderer.invoke('projects.history.getStatus', projectId),
    undoProject: (projectId) => ipcRenderer.invoke('projects.history.undo', projectId),
    redoProject: (projectId) => ipcRenderer.invoke('projects.history.redo', projectId),
    listProjects: () => ipcRenderer.invoke('projects.list'),
    createProject: (name) => ipcRenderer.invoke('projects.create', { name }),
    getWorkspace: (projectId) => ipcRenderer.invoke('projects.getWorkspace', projectId),
    getProjectTheme: (projectId) => ipcRenderer.invoke('projects.getTheme', projectId),
    getAutomation: (projectId) => ipcRenderer.invoke('projects.getAutomation', projectId),
    saveAutomation: (projectId, config) => ipcRenderer.invoke('projects.saveAutomation', { projectId, config }),
    saveProjectTheme: (projectId, theme) => ipcRenderer.invoke('projects.saveTheme', { projectId, theme }),
    exportBundle: (projectId) => ipcRenderer.invoke('projects.exportBundle', projectId),
    exportText: (projectId) => ipcRenderer.invoke('projects.exportText', projectId),
    exportPdf: (projectId) => ipcRenderer.invoke('projects.exportPdf', projectId),
    exportSlidesPdf: (projectId) => ipcRenderer.invoke('projects.exportSlidesPdf', projectId),
    importBundle: () => ipcRenderer.invoke('projects.importBundle'),
    createPlaylist: (projectId, name) => ipcRenderer.invoke('playlists.create', { projectId, name }),
    createCue: (args) => ipcRenderer.invoke('cues.create', args),
    updateCue: (args) => ipcRenderer.invoke('cues.update', args),
    deleteCue: (cueId) => ipcRenderer.invoke('cues.delete', cueId),
    moveCues: (playlistId, cueIds) => ipcRenderer.invoke('cues.move', { playlistId, cueIds }),
    getScene: (slideId) => ipcRenderer.invoke('scenes.get', slideId),
    getSceneForCue: (cueId) => ipcRenderer.invoke('scenes.forCue', cueId),
    listScenes: (projectId) => ipcRenderer.invoke('scenes.list', projectId),
    saveScene: (scene) => ipcRenderer.invoke('scenes.save', scene),
    saveSceneSet: (scenes) => ipcRenderer.invoke('scenes.saveSet', scenes),
    listTemplates: (projectId) => ipcRenderer.invoke('templates.list', projectId),
    saveTemplate: (projectId, name, scene) => ipcRenderer.invoke('templates.save', { projectId, name, scene }),
    listTemplateDependents: (projectId, templateId) => ipcRenderer.invoke('templates.dependents', { projectId, templateId }),
    updateTemplate: (projectId, templateId, scene, selectedSceneIds) => ipcRenderer.invoke('templates.update', { projectId, templateId, scene, selectedSceneIds }),
    listMacros: (projectId) => ipcRenderer.invoke('macros.list', projectId),
    saveMacro: (macro) => ipcRenderer.invoke('macros.save', macro),
    deleteMacro: (projectId, macroId) => ipcRenderer.invoke('macros.delete', { projectId, macroId }),
  },
  sharedHistory: {
    getStatus: () => ipcRenderer.invoke('sharedHistory.getStatus'),
    undo: () => ipcRenderer.invoke('sharedHistory.undo'),
    redo: () => ipcRenderer.invoke('sharedHistory.redo'),
  },
  songs: {
    getAll: () => ipcRenderer.invoke('songs.getAll'),
    importMany: (args) => ipcRenderer.invoke('songs.importMany', args),
    create: (args) => ipcRenderer.invoke('songs.create', args),
    updateTitle: (args) => ipcRenderer.invoke('songs.updateTitle', args),
    delete: (args) => ipcRenderer.invoke('songs.delete', args),
    addSection: (args) => ipcRenderer.invoke('songs.addSection', args),
    updateSection: (args) => ipcRenderer.invoke('songs.updateSection', args),
    deleteSection: (args) => ipcRenderer.invoke('songs.deleteSection', args),
    moveSections: (args) => ipcRenderer.invoke('songs.moveSections', args),
  },
  schedule: {
    getItems: () => ipcRenderer.invoke('schedule.getItems'),
    addItem: (args) => ipcRenderer.invoke('schedule.addItem', args),
    updateItem: (args) => ipcRenderer.invoke('schedule.updateItem', args),
    deleteItem: (args) => ipcRenderer.invoke('schedule.deleteItem', args),
    moveItems: (args) => ipcRenderer.invoke('schedule.moveItems', args),
  },
  themes: {
    getAll: () => ipcRenderer.invoke('themes.getAll'),
    create: (args) => ipcRenderer.invoke('themes.create', args),
  },
  media: {
    getFolders: () => ipcRenderer.invoke('media.getFolders'),
    createFolder: (args) => ipcRenderer.invoke('media.createFolder', args),
    getAssets: (args) => ipcRenderer.invoke('media.getAssets', args),
    createAsset: (args) => ipcRenderer.invoke('media.createAsset', args),
    createAssets: (args) => ipcRenderer.invoke('media.createAssets', args),
    updateAsset: (args) => ipcRenderer.invoke('media.updateAsset', args),
    getAssetInfo: (filePath) => ipcRenderer.invoke('media.getAssetInfo', filePath),
    readCanvasAsset: (filePath) => ipcRenderer.invoke('media.readCanvasAsset', filePath),
    deleteAsset: (args) => ipcRenderer.invoke('media.deleteAsset', args),
  },
  outputs: {
    onOutputState: (cb) => { const listener = (_e: unknown, payload: any) => cb(payload); ipcRenderer.on('output-state', listener); return () => { ipcRenderer.removeListener('output-state', listener) } },
    setState: (outId: number, state: any) => ipcRenderer.send('output-set-state', { outId, state }),
    setLocked: (outId: number, locked: boolean) => ipcRenderer.send('output-set-locked', { outId, locked }),
    setOverlayState: (outId: number, payload) => ipcRenderer.send('output-set-overlay-state', { outId, ...payload }),
    actions: {
      black: () => ipcRenderer.send('output-action', { action: 'BLACK' }),
      fadeToBlack: () => ipcRenderer.send('output-action', { action: 'FADE_TO_BLACK' }),
      logo: () => ipcRenderer.send('output-action', { action: 'LOGO' }),
      clear: () => ipcRenderer.send('output-action', { action: 'CLEAR' }),
      standby: () => ipcRenderer.send('output-action', { action: 'STANDBY' }),
      fullscreen: () => ipcRenderer.send('output-action', { action: 'FULLSCREEN' }),
      media: (action, seconds) => ipcRenderer.invoke('outputs.mediaControl', { action, seconds })
    },
    windowControl: (outId: number, action: string, bounds?: { width?: number; height?: number; x?: number; y?: number }) =>
      ipcRenderer.send('output-window-control', { outId, action, bounds }),
    createWindow: (displayId?: number, fullScreen?: boolean, outId?: number) => ipcRenderer.invoke('outputs.createWindow', { displayId, fullScreen, outId }),
    createForDisplays: (displayIds: number[], fullScreen?: boolean) => ipcRenderer.invoke('outputs.createForDisplays', { displayIds, fullScreen }),
    destroyWindow: (outId: number) => ipcRenderer.invoke('outputs.destroyWindow', outId),
    list: () => ipcRenderer.invoke('outputs.list'),
    onWindowsChanged: (cb) => { const listener = () => cb(); ipcRenderer.on('output-windows-changed', listener); return () => ipcRenderer.removeListener('output-windows-changed', listener) },
    assignToDisplay: (outId: number, displayId: number) => ipcRenderer.invoke('outputs.assignToDisplay', { outId, displayId }),
    getConfigs: () => ipcRenderer.invoke('outputs.getConfigs'),
    saveConfig: (config) => ipcRenderer.invoke('outputs.saveConfig', config),
  },
  devices: {
    sendDmx: (config) => ipcRenderer.invoke('devices.dmx.send', config),
    sendOsc: (args) => ipcRenderer.invoke('devices.osc.send', args),
    getOscInputConfig: () => ipcRenderer.invoke('devices.osc.input.getConfig'),
    getOscInputStatus: () => ipcRenderer.invoke('devices.osc.input.getStatus'),
    configureOscInput: (config) => ipcRenderer.invoke('devices.osc.input.configure', config),
    stopOscInput: () => ipcRenderer.invoke('devices.osc.input.stop'),
    restoreOscInput: () => ipcRenderer.invoke('devices.osc.input.restore'),
    configureOscFeedback: (feedback) => ipcRenderer.invoke('devices.osc.feedback.configure', feedback),
    testOscFeedback: () => ipcRenderer.invoke('devices.osc.feedback.test'),
    getMidiInputConfig: () => ipcRenderer.invoke('devices.midi.getConfig'),
    configureMidiInput: (config) => ipcRenderer.invoke('devices.midi.configure', config),
    getMidiOutputConfig: () => ipcRenderer.invoke('devices.midi.output.getConfig'),
    configureMidiOutput: (config) => ipcRenderer.invoke('devices.midi.output.configure', config),
    triggerMidiAction: (action) => ipcRenderer.invoke('devices.midi.triggerAction', action),
  },
  sources: { listScreens: () => ipcRenderer.invoke('sources.listScreens'), route: (outId, source) => ipcRenderer.send('sources.route', { outId, source }), publishFrame: (frame) => ipcRenderer.send('sources.frame', frame), publishAudioLevel: (level) => ipcRenderer.send('sources.audioLevel', level) },
  looks: {
    getAll: (projectId) => ipcRenderer.invoke('looks.getAll', projectId),
    save: (outputId, look, projectId) => ipcRenderer.invoke('looks.save', { outputId, look, projectId }),
  },
  stageLayouts: {
    getAll: (projectId) => ipcRenderer.invoke('stageLayouts.getAll', projectId),
    save: (projectId, outputId, layout) => ipcRenderer.invoke('stageLayouts.save', { projectId, outputId, layout }),
  },
  timers: {
    list: (projectId) => ipcRenderer.invoke('timers.list', projectId),
    save: (args) => ipcRenderer.invoke('timers.save', args),
    delete: (projectId, timerId) => ipcRenderer.invoke('timers.delete', { projectId, timerId }),
    start: (projectId, timerId) => ipcRenderer.invoke('timers.start', { projectId, timerId }),
    stop: (projectId) => ipcRenderer.invoke('timers.stop', projectId),
  },
  remote: {
    getStatus: () => ipcRenderer.invoke('remote.getStatus'),
    enable: (args) => ipcRenderer.invoke('remote.enable', args),
    disable: () => ipcRenderer.invoke('remote.disable'),
    setProjectId: (projectId) => ipcRenderer.invoke('remote.setProjectId', projectId),
    setSelection: (selection) => ipcRenderer.invoke('remote.setSelection', selection),
    onAction: (cb) => {
      const listener = (_event: any, payload: any) => cb(payload)
      ipcRenderer.on('remote-action', listener)
      return () => ipcRenderer.removeListener('remote-action', listener)
    },
  },
  speech: {
    status: (endpoint) => ipcRenderer.invoke('speech.status', endpoint),
    setup: () => ipcRenderer.invoke('speech.setup'),
    start: (endpoint) => ipcRenderer.invoke('speech.start', endpoint),
    stop: () => ipcRenderer.invoke('speech.stop'),
    transcribe: (args) => ipcRenderer.invoke('speech.transcribe', args),
    notes: {
      list: (projectId) => ipcRenderer.invoke('speech.notes.list', projectId),
      get: (id) => ipcRenderer.invoke('speech.notes.get', id),
      save: (session) => ipcRenderer.invoke('speech.notes.save', session),
      delete: (id) => ipcRenderer.invoke('speech.notes.delete', id),
      export: (session, format) => ipcRenderer.invoke('speech.notes.export', { session, format }),
    },
  },
  bibles: {
    matchScripture: (text, translationId) => ipcRenderer.invoke('bibles.matchScripture', { text, translationId }),
    listTranslations: () => ipcRenderer.invoke('bibles.listTranslations'),
    openOsisFile: () => ipcRenderer.invoke('bibles.openOsisFile'),
    importFromOsis: (translationCode: string, language: string, filePath: string) => ipcRenderer.invoke('bibles.importFromOsis', { translationCode, language, filePath }),
    openXmlFiles: () => ipcRenderer.invoke('bibles.openXmlFiles'),
    importXmlFiles: (filePaths: string[]) => ipcRenderer.invoke('bibles.importXmlFiles', filePaths),
    openEasyWorshipFile: () => ipcRenderer.invoke('bibles.openEasyWorshipFile'),
    importFromEasyWorship: (translationCode: string, language: string, filePath: string) => ipcRenderer.invoke('bibles.importFromEasyWorship', { translationCode, language, filePath }),
    getBooks: (translationId?: number) => ipcRenderer.invoke('bibles.getBooks', { translationId }),
    getChapters: (book: string, translationId?: number) => ipcRenderer.invoke('bibles.getChapters', { book, translationId }),
    getVerses: (book: string, chapter: number, translationId?: number) => ipcRenderer.invoke('bibles.getVerses', { book, chapter, translationId }),
    search: (query: string, translationId?: number) => ipcRenderer.invoke('bibles.search', { query, translationId }),
    collections: {
      list: () => ipcRenderer.invoke('bibles.collections.list'),
      create: (name) => ipcRenderer.invoke('bibles.collections.create', { name }),
      rename: (id, name) => ipcRenderer.invoke('bibles.collections.rename', { id, name }),
      delete: (id) => ipcRenderer.invoke('bibles.collections.delete', id),
      addItems: (collectionId, items) => ipcRenderer.invoke('bibles.collections.addItems', { collectionId, items }),
      removeItem: (itemId) => ipcRenderer.invoke('bibles.collections.removeItem', itemId),
    },
    onImportProgress: (cb) => {
      const listener = (_e: any, payload: any) => cb(payload)
      ipcRenderer.on('bible-import-progress', listener)
      return () => { ipcRenderer.removeListener('bible-import-progress', listener) }
    },
    getOnlineSources: () => ipcRenderer.invoke('bibles.getOnlineSources'),
    downloadFromUrl: (args) => ipcRenderer.invoke('bibles.downloadFromUrl', args),
    onDownloadProgress: (cb) => {
      const listener = (_e: any, payload: any) => cb(payload)
      ipcRenderer.on('bible-download-progress', listener)
      return () => { ipcRenderer.removeListener('bible-download-progress', listener) }
    },
  },
  ndi: {
    enable: (enabled: boolean) => ipcRenderer.invoke('ndi.enable', enabled),
    status: () => ipcRenderer.invoke('ndi.status')
  },
  displays: {
    getAll: () => ipcRenderer.invoke('displays.getAll'),
    getPrimary: () => ipcRenderer.invoke('displays.getPrimary'),
    onChanged: (cb) => {
      const listener = (_e: any, displays: any[]) => cb(displays)
      ipcRenderer.on('displays-changed', listener)
      return () => { ipcRenderer.removeListener('displays-changed', listener) }
    },
  },
  app: {
    exportDiagnostics: (input) => ipcRenderer.invoke('diagnostics.export', input),
    getPdfAsset: (category, name) => ipcRenderer.invoke('pdf.asset', { category, name }),
    getVersion: () => ipcRenderer.invoke('app.getVersion'),
    getInfo: () => ipcRenderer.invoke('app.getInfo'),
  },
  dialog: {
    openFiles: (options?: {
      title?: string
      filters?: Array<{ name: string; extensions: string[] }>
      multiSelections?: boolean
    }) => ipcRenderer.invoke('dialog.openFiles', options || {})
  },
  fs: {
    readTextFile: (filePath: string) => ipcRenderer.invoke('fs.readTextFile', filePath)
  }
}

contextBridge.exposeInMainWorld('worship', api)
