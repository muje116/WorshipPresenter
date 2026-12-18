"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const api = {
    clipboard: { writeText: (text) => electron_1.ipcRenderer.invoke('clipboard.writeText', text) },
    presentations: {
        getHistoryStatus: (projectId) => electron_1.ipcRenderer.invoke('projects.history.getStatus', projectId),
        undoProject: (projectId) => electron_1.ipcRenderer.invoke('projects.history.undo', projectId),
        redoProject: (projectId) => electron_1.ipcRenderer.invoke('projects.history.redo', projectId),
        listProjects: () => electron_1.ipcRenderer.invoke('projects.list'),
        createProject: (name) => electron_1.ipcRenderer.invoke('projects.create', { name }),
        getWorkspace: (projectId) => electron_1.ipcRenderer.invoke('projects.getWorkspace', projectId),
        getProjectTheme: (projectId) => electron_1.ipcRenderer.invoke('projects.getTheme', projectId),
        getAutomation: (projectId) => electron_1.ipcRenderer.invoke('projects.getAutomation', projectId),
        saveAutomation: (projectId, config) => electron_1.ipcRenderer.invoke('projects.saveAutomation', { projectId, config }),
        saveProjectTheme: (projectId, theme) => electron_1.ipcRenderer.invoke('projects.saveTheme', { projectId, theme }),
        exportBundle: (projectId) => electron_1.ipcRenderer.invoke('projects.exportBundle', projectId),
        exportText: (projectId) => electron_1.ipcRenderer.invoke('projects.exportText', projectId),
        exportPdf: (projectId) => electron_1.ipcRenderer.invoke('projects.exportPdf', projectId),
        exportSlidesPdf: (projectId) => electron_1.ipcRenderer.invoke('projects.exportSlidesPdf', projectId),
        importBundle: () => electron_1.ipcRenderer.invoke('projects.importBundle'),
        createPlaylist: (projectId, name) => electron_1.ipcRenderer.invoke('playlists.create', { projectId, name }),
        createCue: (args) => electron_1.ipcRenderer.invoke('cues.create', args),
        updateCue: (args) => electron_1.ipcRenderer.invoke('cues.update', args),
        deleteCue: (cueId) => electron_1.ipcRenderer.invoke('cues.delete', cueId),
        moveCues: (playlistId, cueIds) => electron_1.ipcRenderer.invoke('cues.move', { playlistId, cueIds }),
        getScene: (slideId) => electron_1.ipcRenderer.invoke('scenes.get', slideId),
        getSceneForCue: (cueId) => electron_1.ipcRenderer.invoke('scenes.forCue', cueId),
        listScenes: (projectId) => electron_1.ipcRenderer.invoke('scenes.list', projectId),
        saveScene: (scene) => electron_1.ipcRenderer.invoke('scenes.save', scene),
        saveSceneSet: (scenes) => electron_1.ipcRenderer.invoke('scenes.saveSet', scenes),
        listTemplates: (projectId) => electron_1.ipcRenderer.invoke('templates.list', projectId),
        saveTemplate: (projectId, name, scene) => electron_1.ipcRenderer.invoke('templates.save', { projectId, name, scene }),
        listTemplateDependents: (projectId, templateId) => electron_1.ipcRenderer.invoke('templates.dependents', { projectId, templateId }),
        updateTemplate: (projectId, templateId, scene, selectedSceneIds) => electron_1.ipcRenderer.invoke('templates.update', { projectId, templateId, scene, selectedSceneIds }),
        listMacros: (projectId) => electron_1.ipcRenderer.invoke('macros.list', projectId),
        saveMacro: (macro) => electron_1.ipcRenderer.invoke('macros.save', macro),
        deleteMacro: (projectId, macroId) => electron_1.ipcRenderer.invoke('macros.delete', { projectId, macroId }),
    },
    sharedHistory: {
        getStatus: () => electron_1.ipcRenderer.invoke('sharedHistory.getStatus'),
        undo: () => electron_1.ipcRenderer.invoke('sharedHistory.undo'),
        redo: () => electron_1.ipcRenderer.invoke('sharedHistory.redo'),
    },
    songs: {
        getAll: () => electron_1.ipcRenderer.invoke('songs.getAll'),
        importMany: (args) => electron_1.ipcRenderer.invoke('songs.importMany', args),
        create: (args) => electron_1.ipcRenderer.invoke('songs.create', args),
        updateTitle: (args) => electron_1.ipcRenderer.invoke('songs.updateTitle', args),
        delete: (args) => electron_1.ipcRenderer.invoke('songs.delete', args),
        addSection: (args) => electron_1.ipcRenderer.invoke('songs.addSection', args),
        updateSection: (args) => electron_1.ipcRenderer.invoke('songs.updateSection', args),
        deleteSection: (args) => electron_1.ipcRenderer.invoke('songs.deleteSection', args),
        moveSections: (args) => electron_1.ipcRenderer.invoke('songs.moveSections', args),
    },
    schedule: {
        getItems: () => electron_1.ipcRenderer.invoke('schedule.getItems'),
        addItem: (args) => electron_1.ipcRenderer.invoke('schedule.addItem', args),
        updateItem: (args) => electron_1.ipcRenderer.invoke('schedule.updateItem', args),
        deleteItem: (args) => electron_1.ipcRenderer.invoke('schedule.deleteItem', args),
        moveItems: (args) => electron_1.ipcRenderer.invoke('schedule.moveItems', args),
    },
    themes: {
        getAll: () => electron_1.ipcRenderer.invoke('themes.getAll'),
        create: (args) => electron_1.ipcRenderer.invoke('themes.create', args),
    },
    media: {
        getFolders: () => electron_1.ipcRenderer.invoke('media.getFolders'),
        createFolder: (args) => electron_1.ipcRenderer.invoke('media.createFolder', args),
        getAssets: (args) => electron_1.ipcRenderer.invoke('media.getAssets', args),
        createAsset: (args) => electron_1.ipcRenderer.invoke('media.createAsset', args),
        createAssets: (args) => electron_1.ipcRenderer.invoke('media.createAssets', args),
        updateAsset: (args) => electron_1.ipcRenderer.invoke('media.updateAsset', args),
        getAssetInfo: (filePath) => electron_1.ipcRenderer.invoke('media.getAssetInfo', filePath),
        deleteAsset: (args) => electron_1.ipcRenderer.invoke('media.deleteAsset', args),
    },
    outputs: {
        onOutputState: (cb) => { const listener = (_e, payload) => cb(payload); electron_1.ipcRenderer.on('output-state', listener); return () => { electron_1.ipcRenderer.removeListener('output-state', listener); }; },
        setState: (outId, state) => electron_1.ipcRenderer.send('output-set-state', { outId, state }),
        setLocked: (outId, locked) => electron_1.ipcRenderer.send('output-set-locked', { outId, locked }),
        setOverlayState: (outId, payload) => electron_1.ipcRenderer.send('output-set-overlay-state', { outId, ...payload }),
        actions: {
            black: () => electron_1.ipcRenderer.send('output-action', { action: 'BLACK' }),
            fadeToBlack: () => electron_1.ipcRenderer.send('output-action', { action: 'FADE_TO_BLACK' }),
            logo: () => electron_1.ipcRenderer.send('output-action', { action: 'LOGO' }),
            clear: () => electron_1.ipcRenderer.send('output-action', { action: 'CLEAR' }),
            fullscreen: () => electron_1.ipcRenderer.send('output-action', { action: 'FULLSCREEN' }),
            media: (action, seconds) => electron_1.ipcRenderer.invoke('outputs.mediaControl', { action, seconds })
        },
        windowControl: (outId, action, bounds) => electron_1.ipcRenderer.send('output-window-control', { outId, action, bounds }),
        createWindow: (displayId, fullScreen, outId) => electron_1.ipcRenderer.invoke('outputs.createWindow', { displayId, fullScreen, outId }),
        createForDisplays: (displayIds, fullScreen) => electron_1.ipcRenderer.invoke('outputs.createForDisplays', { displayIds, fullScreen }),
        destroyWindow: (outId) => electron_1.ipcRenderer.invoke('outputs.destroyWindow', outId),
        list: () => electron_1.ipcRenderer.invoke('outputs.list'),
        assignToDisplay: (outId, displayId) => electron_1.ipcRenderer.invoke('outputs.assignToDisplay', { outId, displayId }),
        getConfigs: () => electron_1.ipcRenderer.invoke('outputs.getConfigs'),
        saveConfig: (config) => electron_1.ipcRenderer.invoke('outputs.saveConfig', config),
    },
    devices: {
        sendDmx: (config) => electron_1.ipcRenderer.invoke('devices.dmx.send', config),
        sendOsc: (args) => electron_1.ipcRenderer.invoke('devices.osc.send', args),
        getOscInputConfig: () => electron_1.ipcRenderer.invoke('devices.osc.input.getConfig'),
        getOscInputStatus: () => electron_1.ipcRenderer.invoke('devices.osc.input.getStatus'),
        configureOscInput: (config) => electron_1.ipcRenderer.invoke('devices.osc.input.configure', config),
        stopOscInput: () => electron_1.ipcRenderer.invoke('devices.osc.input.stop'),
        restoreOscInput: () => electron_1.ipcRenderer.invoke('devices.osc.input.restore'),
        configureOscFeedback: (feedback) => electron_1.ipcRenderer.invoke('devices.osc.feedback.configure', feedback),
        testOscFeedback: () => electron_1.ipcRenderer.invoke('devices.osc.feedback.test'),
        getMidiInputConfig: () => electron_1.ipcRenderer.invoke('devices.midi.getConfig'),
        configureMidiInput: (config) => electron_1.ipcRenderer.invoke('devices.midi.configure', config),
        getMidiOutputConfig: () => electron_1.ipcRenderer.invoke('devices.midi.output.getConfig'),
        configureMidiOutput: (config) => electron_1.ipcRenderer.invoke('devices.midi.output.configure', config),
        triggerMidiAction: (action) => electron_1.ipcRenderer.invoke('devices.midi.triggerAction', action),
    },
    sources: { listScreens: () => electron_1.ipcRenderer.invoke('sources.listScreens'), route: (outId, source) => electron_1.ipcRenderer.send('sources.route', { outId, source }), publishFrame: (frame) => electron_1.ipcRenderer.send('sources.frame', frame) },
    looks: {
        getAll: (projectId) => electron_1.ipcRenderer.invoke('looks.getAll', projectId),
        save: (outputId, look, projectId) => electron_1.ipcRenderer.invoke('looks.save', { outputId, look, projectId }),
    },
    stageLayouts: {
        getAll: (projectId) => electron_1.ipcRenderer.invoke('stageLayouts.getAll', projectId),
        save: (projectId, outputId, layout) => electron_1.ipcRenderer.invoke('stageLayouts.save', { projectId, outputId, layout }),
    },
    timers: {
        list: (projectId) => electron_1.ipcRenderer.invoke('timers.list', projectId),
        save: (args) => electron_1.ipcRenderer.invoke('timers.save', args),
        delete: (projectId, timerId) => electron_1.ipcRenderer.invoke('timers.delete', { projectId, timerId }),
        start: (projectId, timerId) => electron_1.ipcRenderer.invoke('timers.start', { projectId, timerId }),
        stop: (projectId) => electron_1.ipcRenderer.invoke('timers.stop', projectId),
    },
    remote: {
        getStatus: () => electron_1.ipcRenderer.invoke('remote.getStatus'),
        enable: (args) => electron_1.ipcRenderer.invoke('remote.enable', args),
        disable: () => electron_1.ipcRenderer.invoke('remote.disable'),
        setProjectId: (projectId) => electron_1.ipcRenderer.invoke('remote.setProjectId', projectId),
        onAction: (cb) => {
            const listener = (_event, payload) => cb(payload);
            electron_1.ipcRenderer.on('remote-action', listener);
            return () => electron_1.ipcRenderer.removeListener('remote-action', listener);
        },
    },
    speech: {
        status: (endpoint) => electron_1.ipcRenderer.invoke('speech.status', endpoint),
        setup: () => electron_1.ipcRenderer.invoke('speech.setup'),
        start: (endpoint) => electron_1.ipcRenderer.invoke('speech.start', endpoint),
        stop: () => electron_1.ipcRenderer.invoke('speech.stop'),
        transcribe: (args) => electron_1.ipcRenderer.invoke('speech.transcribe', args),
        notes: {
            list: (projectId) => electron_1.ipcRenderer.invoke('speech.notes.list', projectId),
            get: (id) => electron_1.ipcRenderer.invoke('speech.notes.get', id),
            save: (session) => electron_1.ipcRenderer.invoke('speech.notes.save', session),
            delete: (id) => electron_1.ipcRenderer.invoke('speech.notes.delete', id),
            export: (session, format) => electron_1.ipcRenderer.invoke('speech.notes.export', { session, format }),
        },
    },
    bibles: {
        matchScripture: (text, translationId) => electron_1.ipcRenderer.invoke('bibles.matchScripture', { text, translationId }),
        listTranslations: () => electron_1.ipcRenderer.invoke('bibles.listTranslations'),
        openOsisFile: () => electron_1.ipcRenderer.invoke('bibles.openOsisFile'),
        importFromOsis: (translationCode, language, filePath) => electron_1.ipcRenderer.invoke('bibles.importFromOsis', { translationCode, language, filePath }),
        openXmlFiles: () => electron_1.ipcRenderer.invoke('bibles.openXmlFiles'),
        importXmlFiles: (filePaths) => electron_1.ipcRenderer.invoke('bibles.importXmlFiles', filePaths),
        openEasyWorshipFile: () => electron_1.ipcRenderer.invoke('bibles.openEasyWorshipFile'),
        importFromEasyWorship: (translationCode, language, filePath) => electron_1.ipcRenderer.invoke('bibles.importFromEasyWorship', { translationCode, language, filePath }),
        getBooks: (translationId) => electron_1.ipcRenderer.invoke('bibles.getBooks', { translationId }),
        getChapters: (book, translationId) => electron_1.ipcRenderer.invoke('bibles.getChapters', { book, translationId }),
        getVerses: (book, chapter, translationId) => electron_1.ipcRenderer.invoke('bibles.getVerses', { book, chapter, translationId }),
        search: (query, translationId) => electron_1.ipcRenderer.invoke('bibles.search', { query, translationId }),
        collections: {
            list: () => electron_1.ipcRenderer.invoke('bibles.collections.list'),
            create: (name) => electron_1.ipcRenderer.invoke('bibles.collections.create', { name }),
            rename: (id, name) => electron_1.ipcRenderer.invoke('bibles.collections.rename', { id, name }),
            delete: (id) => electron_1.ipcRenderer.invoke('bibles.collections.delete', id),
            addItems: (collectionId, items) => electron_1.ipcRenderer.invoke('bibles.collections.addItems', { collectionId, items }),
            removeItem: (itemId) => electron_1.ipcRenderer.invoke('bibles.collections.removeItem', itemId),
        },
        onImportProgress: (cb) => {
            const listener = (_e, payload) => cb(payload);
            electron_1.ipcRenderer.on('bible-import-progress', listener);
            return () => { electron_1.ipcRenderer.removeListener('bible-import-progress', listener); };
        },
        getOnlineSources: () => electron_1.ipcRenderer.invoke('bibles.getOnlineSources'),
        downloadFromUrl: (args) => electron_1.ipcRenderer.invoke('bibles.downloadFromUrl', args),
        onDownloadProgress: (cb) => {
            const listener = (_e, payload) => cb(payload);
            electron_1.ipcRenderer.on('bible-download-progress', listener);
            return () => { electron_1.ipcRenderer.removeListener('bible-download-progress', listener); };
        },
    },
    ndi: {
        enable: (enabled) => electron_1.ipcRenderer.invoke('ndi.enable', enabled),
        status: () => electron_1.ipcRenderer.invoke('ndi.status')
    },
    displays: {
        getAll: () => electron_1.ipcRenderer.invoke('displays.getAll'),
        getPrimary: () => electron_1.ipcRenderer.invoke('displays.getPrimary'),
        onChanged: (cb) => {
            const listener = (_e, displays) => cb(displays);
            electron_1.ipcRenderer.on('displays-changed', listener);
            return () => { electron_1.ipcRenderer.removeListener('displays-changed', listener); };
        },
    },
    app: {
        exportDiagnostics: (input) => electron_1.ipcRenderer.invoke('diagnostics.export', input),
        getPdfAsset: (category, name) => electron_1.ipcRenderer.invoke('pdf.asset', { category, name }),
        getVersion: () => electron_1.ipcRenderer.invoke('app.getVersion'),
        getInfo: () => electron_1.ipcRenderer.invoke('app.getInfo'),
    },
    dialog: {
        openFiles: (options) => electron_1.ipcRenderer.invoke('dialog.openFiles', options || {})
    },
    fs: {
        readTextFile: (filePath) => electron_1.ipcRenderer.invoke('fs.readTextFile', filePath)
    }
};
electron_1.contextBridge.exposeInMainWorld('worship', api);
