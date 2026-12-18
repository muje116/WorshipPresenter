"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.exportProjectBundle = exportProjectBundle;
exports.importProjectBundle = importProjectBundle;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const mediaPaths_1 = require("./mediaPaths");
const crypto_1 = require("crypto");
const db_1 = require("./db");
const presentation_1 = require("../shared/presentation");
const automationSchedule_1 = require("../shared/automationSchedule");
const presentationRepository_1 = require("./presentationRepository");
const BUNDLE_VERSION = 2;
const MAX_BUNDLE_JSON_BYTES = 50 * 1024 * 1024;
const ASSET_PATH_KEYS = new Set(['src', 'path', 'thumbnail', 'poster', 'backgroundImage', 'fillImagePath', 'mediaPath', 'propsImagePath', 'announcementImagePath', 'lowerThirdImagePath', 'alertImagePath']);
const sourcePath = (value) => (0, mediaPaths_1.localMediaPath)(value);
const safeBaseName = (value) => path_1.default.basename(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 150) || 'media';
const visitAssetPaths = (value, visit) => {
    if (Array.isArray(value))
        return value.map((item) => visitAssetPaths(item, visit));
    if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([key, child]) => [
            key,
            typeof child === 'string' && ASSET_PATH_KEYS.has(key) ? visit(child) : visitAssetPaths(child, visit),
        ]));
    return value;
};
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const assertArray = (value, label, maximum) => {
    if (!Array.isArray(value) || value.length > maximum)
        throw new Error(`Project bundle ${label} must be an array with at most ${maximum} entries.`);
};
const assertText = (value, label, maximum = 5000) => {
    if (typeof value !== 'string' || value.length > maximum)
        throw new Error(`Project bundle ${label} must be text with at most ${maximum} characters.`);
};
const assertId = (value, label) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
        throw new Error(`Project bundle ${label} must be a positive integer.`);
};
const assertUniqueIds = (items, label) => {
    const ids = new Set();
    for (const item of items) {
        if (!isRecord(item))
            throw new Error(`Project bundle ${label} entry must be an object.`);
        assertId(item.id, `${label} id`);
        if (ids.has(item.id))
            throw new Error(`Project bundle contains duplicate ${label} id ${item.id}.`);
        ids.add(item.id);
    }
    return ids;
};
function validateBundlePayload(value) {
    if (!isRecord(value) || value.format !== 'worship-presenter-project' || ![1, BUNDLE_VERSION].includes(value.version)) {
        throw new Error('Unsupported project bundle format or version.');
    }
    if (!isRecord(value.project))
        throw new Error('Project bundle project metadata is invalid.');
    assertText(value.project.name, 'project name', 200);
    if (!value.project.name.trim())
        throw new Error('Project bundle project name cannot be empty.');
    if (value.project.theme !== undefined && !isRecord(value.project.theme))
        throw new Error('Project bundle project theme is invalid.');
    assertArray(value.playlists, 'playlists', 5000);
    if (!value.playlists.length)
        throw new Error('Project bundle must contain at least one playlist.');
    assertUniqueIds(value.playlists, 'playlist');
    const cueIds = new Set();
    for (const playlist of value.playlists) {
        if (!isRecord(playlist))
            throw new Error('Project bundle playlist entry is invalid.');
        assertText(playlist.name, 'playlist name', 200);
        if (!Number.isSafeInteger(playlist.order) || playlist.order < 1)
            throw new Error('Project bundle playlist order is invalid.');
        assertArray(playlist.cues, 'playlist cues', 10000);
        for (const cue of playlist.cues) {
            if (!isRecord(cue))
                throw new Error('Project bundle cue entry is invalid.');
            assertId(cue.id, 'cue id');
            if (cueIds.has(cue.id))
                throw new Error(`Project bundle contains duplicate cue id ${cue.id}.`);
            cueIds.add(cue.id);
            assertText(cue.type, 'cue type', 100);
            assertText(cue.title, 'cue title', 500);
            if (cue.content !== undefined && !isRecord(cue.content))
                throw new Error('Project bundle cue content is invalid.');
            if (cue.notes !== undefined)
                assertText(cue.notes, 'cue notes', 10000);
            if (cue.sourceId != null)
                assertId(cue.sourceId, 'cue source id');
            if (cue.actions !== undefined) {
                assertArray(cue.actions, 'cue actions', 1000);
                if (cue.actions.some((action) => !isRecord(action) || typeof action.type !== 'string' || action.type.length > 100))
                    throw new Error('Project bundle cue actions are invalid.');
            }
            if (cue.transition !== undefined && cue.transition !== null && !isRecord(cue.transition))
                throw new Error('Project bundle cue transition is invalid.');
        }
    }
    assertArray(value.scenes, 'scenes', 10000);
    assertUniqueIds(value.scenes, 'scene');
    for (const scene of value.scenes) {
        (0, presentation_1.assertPresentationScene)(scene);
    }
    assertArray(value.templates, 'templates', 10000);
    assertUniqueIds(value.templates, 'template');
    for (const template of value.templates) {
        if (!isRecord(template))
            throw new Error('Project bundle template entry is invalid.');
        assertText(template.name, 'template name', 200);
        (0, presentation_1.assertPresentationScene)(template.scene);
    }
    assertArray(value.macros, 'macros', 5000);
    assertUniqueIds(value.macros, 'macro');
    for (const macro of value.macros) {
        if (!isRecord(macro))
            throw new Error('Project bundle macro entry is invalid.');
        assertText(macro.name, 'macro name', 200);
        assertArray(macro.actions, 'macro actions', 100);
        if (macro.actions.some((action) => !isRecord(action) || typeof action.type !== 'string' || action.type.length > 100))
            throw new Error('Project bundle macro actions are invalid.');
        for (const action of macro.actions) {
            if (!isRecord(action))
                throw new Error('Project bundle macro actions are invalid.');
        }
    }
    const looks = value.looks === undefined ? {} : value.looks;
    const stageLayouts = value.stageLayouts === undefined ? {} : value.stageLayouts;
    if (!isRecord(looks) || Object.values(looks).some((look) => !isRecord(look)))
        throw new Error('Project bundle output Looks are invalid.');
    if (!isRecord(stageLayouts) || Object.values(stageLayouts).some((layout) => !isRecord(layout)))
        throw new Error('Project bundle stage layouts are invalid.');
    const automation = value.automation === undefined ? undefined : (0, automationSchedule_1.normalizeAutomationSchedule)(value.automation);
    if (automation) {
        const macroIds = new Set(value.macros.map((macro) => isRecord(macro) ? macro.id : null));
        for (const event of [...automation.calendar, ...automation.timelines.flatMap((timeline) => timeline.events)])
            if (!macroIds.has(event.macroId))
                throw new Error(`Project bundle automation references missing macro ${event.macroId}.`);
    }
    const timers = value.timers === undefined ? [] : value.timers;
    assertArray(timers, 'timers', 1000);
    for (const timer of timers) {
        if (!isRecord(timer))
            throw new Error('Project bundle timer entry is invalid.');
        assertText(timer.name, 'timer name', 120);
        if (timer.mode !== 'countdown' && timer.mode !== 'elapsed')
            throw new Error('Project bundle timer mode is invalid.');
        if (!Number.isSafeInteger(timer.durationSeconds) || timer.durationSeconds < 1 || timer.durationSeconds > 86400)
            throw new Error('Project bundle timer duration is invalid.');
    }
    const mediaFolders = value.mediaFolders === undefined ? [] : value.mediaFolders;
    assertArray(mediaFolders, 'media folders', 50000);
    const folderIds = assertUniqueIds(mediaFolders, 'media folder');
    const foldersById = new Map();
    for (const folder of mediaFolders) {
        if (!isRecord(folder))
            throw new Error('Project bundle media folder entry is invalid.');
        assertText(folder.name, 'media folder name', 200);
        if (folder.parentId != null)
            assertId(folder.parentId, 'media folder parent id');
        foldersById.set(folder.id, folder);
    }
    for (const folder of mediaFolders) {
        if (!isRecord(folder))
            throw new Error('Project bundle media folder entry is invalid.');
        if (folder.parentId != null && !folderIds.has(folder.parentId))
            throw new Error(`Project bundle media folder ${folder.id} references a missing parent.`);
    }
    const visitingFolders = new Set();
    const visitedFolders = new Set();
    const visitFolder = (folderId) => {
        if (visitingFolders.has(folderId))
            throw new Error('Project bundle media folders contain a parent cycle.');
        if (visitedFolders.has(folderId))
            return;
        visitingFolders.add(folderId);
        const parentId = foldersById.get(folderId)?.parentId;
        if (parentId != null)
            visitFolder(parentId);
        visitingFolders.delete(folderId);
        visitedFolders.add(folderId);
    };
    for (const folderId of folderIds)
        visitFolder(folderId);
    const mediaAssets = value.mediaAssets === undefined ? [] : value.mediaAssets;
    assertArray(mediaAssets, 'media assets', 100000);
    for (const asset of mediaAssets) {
        if (!isRecord(asset))
            throw new Error('Project bundle media asset entry is invalid.');
        assertText(asset.path, 'media asset path', 32768);
        assertText(asset.type, 'media asset type', 100);
        assertText(asset.name, 'media asset name', 500);
        if (asset.folderId != null && (!Number.isSafeInteger(asset.folderId) || !folderIds.has(asset.folderId)))
            throw new Error('Project bundle media asset references a missing folder.');
        if (asset.tags !== undefined && (!Array.isArray(asset.tags) || asset.tags.length > 1000 || asset.tags.some((tag) => typeof tag !== 'string' || tag.length > 200)))
            throw new Error('Project bundle media asset tags are invalid.');
    }
    const songs = value.songs === undefined ? [] : value.songs;
    assertArray(songs, 'songs', 100000);
    assertUniqueIds(songs, 'song');
    const sectionIds = new Set();
    for (const song of songs) {
        if (!isRecord(song))
            throw new Error('Project bundle song entry is invalid.');
        assertText(song.title, 'song title', 500);
        if (song.artist != null)
            assertText(song.artist, 'song artist', 1000);
        if (song.key != null)
            assertText(song.key, 'song key', 100);
        if (song.tempo != null && (typeof song.tempo !== 'number' || !Number.isFinite(song.tempo) || song.tempo < 0 || song.tempo > 1000))
            throw new Error('Project bundle song tempo is invalid.');
        assertArray(song.sections, 'song sections', 10000);
        for (const section of song.sections) {
            if (!isRecord(section))
                throw new Error('Project bundle song section is invalid.');
            assertId(section.id, 'song section id');
            if (sectionIds.has(section.id))
                throw new Error(`Project bundle contains duplicate song section id ${section.id}.`);
            sectionIds.add(section.id);
            assertText(section.type, 'song section type', 100);
            assertText(section.text, 'song section text', 1000000);
            if (!Number.isSafeInteger(section.order) || section.order < 1)
                throw new Error('Project bundle song section order is invalid.');
        }
    }
    for (const playlist of value.playlists) {
        if (!isRecord(playlist))
            throw new Error('Project bundle playlist entry is invalid.');
        for (const cue of playlist.cues) {
            if (!isRecord(cue))
                throw new Error('Project bundle cue entry is invalid.');
            for (const action of cue.actions || []) {
                if (!isRecord(action))
                    throw new Error('Project bundle cue actions are invalid.');
            }
        }
    }
    const mediaManifest = value.mediaManifest === undefined ? [] : value.mediaManifest;
    assertArray(mediaManifest, 'media manifest', 100000);
    for (const entry of mediaManifest) {
        if (!isRecord(entry))
            throw new Error('Project bundle media manifest entry is invalid.');
        assertText(entry.source, 'media manifest source', 32768);
        if (entry.bundlePath !== null) {
            assertText(entry.bundlePath, 'media manifest bundle path', 32768);
            const relative = entry.bundlePath.startsWith('assets/') ? entry.bundlePath.slice('assets/'.length).replace(/\\/g, '/') : '';
            if (!relative || relative.split('/').some((part) => !part || part === '.' || part === '..'))
                throw new Error('Project bundle media manifest path is invalid.');
        }
        if (typeof entry.missing !== 'boolean')
            throw new Error('Project bundle media manifest status is invalid.');
        if ((entry.bundlePath === null && !entry.missing) || (entry.bundlePath !== null && entry.missing))
            throw new Error('Project bundle media manifest path and status disagree.');
    }
    return {
        ...value,
        looks,
        stageLayouts,
        automation,
        timers,
        mediaFolders,
        mediaAssets,
        songs,
        mediaManifest,
    };
}
function loadBundlePayload(projectId) {
    const workspace = (0, presentationRepository_1.getProjectWorkspace)(projectId);
    const scenes = (0, presentationRepository_1.listProjectScenes)(projectId).map((item) => (0, presentationRepository_1.getPresentationScene)(item.id));
    const templates = (0, presentationRepository_1.listPresentationTemplates)(projectId);
    const macros = (0, presentationRepository_1.listProjectMacros)(projectId);
    const looks = (0, presentationRepository_1.getProjectLooks)(projectId);
    const theme = (0, presentationRepository_1.getProjectTheme)(projectId);
    const stageLayouts = (0, presentationRepository_1.getStageLayouts)(projectId);
    const automation = (0, presentationRepository_1.getProjectAutomation)(projectId);
    const timers = (0, presentationRepository_1.listProjectTimers)(projectId).map(({ name, mode, durationSeconds }) => ({ name, mode, durationSeconds }));
    const mediaAssets = db_1.db.prepare('SELECT path, type, name, thumbnail, duration, folder_id, tags FROM media_assets ORDER BY id').all();
    const mediaFolders = db_1.db.prepare('SELECT id, name, parent_id FROM media_folders ORDER BY id').all();
    const songs = db_1.db.prepare(`
    SELECT s.id, s.title, s.artist, s.tempo, s.key, sec.id AS section_id, sec.type AS section_type, sec.content AS section_text, sec.order_num AS section_order
    FROM songs s LEFT JOIN song_sections sec ON sec.song_id = s.id ORDER BY s.id, sec.order_num, sec.id
  `).all();
    const songsById = new Map();
    for (const row of songs) {
        let song = songsById.get(row.id);
        if (!song) {
            song = { id: row.id, title: row.title, artist: row.artist, tempo: row.tempo, key: row.key, sections: [] };
            songsById.set(row.id, song);
        }
        if (row.section_id != null)
            song.sections.push({ id: row.section_id, type: row.section_type || 'Verse', text: row.section_text || '', order: row.section_order || 1 });
    }
    return {
        format: 'worship-presenter-project', version: BUNDLE_VERSION, exportedAt: new Date().toISOString(),
        project: { name: workspace.project.name, theme }, playlists: workspace.playlists, scenes, templates, macros, looks, stageLayouts, timers, automation,
        mediaFolders: mediaFolders.map((folder) => ({ id: folder.id, name: folder.name, parentId: folder.parent_id })),
        mediaAssets: mediaAssets.map((asset) => ({ path: asset.path, type: asset.type, name: asset.name, thumbnail: asset.thumbnail, duration: asset.duration, folderId: asset.folder_id, tags: parseJsonArray(asset.tags) })),
        songs: [...songsById.values()],
        mediaManifest: [],
    };
}
const parseJsonArray = (value) => {
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed.map(String) : [];
    }
    catch {
        return [];
    }
};
function exportProjectBundle(projectId, parentDirectory) {
    const payload = loadBundlePayload(projectId);
    const folderName = `${payload.project.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 100) || 'Project'}.worshipproject`;
    const bundleDirectory = path_1.default.join(parentDirectory, folderName);
    if (fs_1.default.existsSync(bundleDirectory))
        throw new Error(`Bundle folder already exists: ${bundleDirectory}`);
    const temporaryDirectory = path_1.default.join(parentDirectory, `.${folderName}.tmp-${(0, crypto_1.randomUUID)()}`);
    fs_1.default.mkdirSync(temporaryDirectory);
    try {
        const assetsDirectory = path_1.default.join(temporaryDirectory, 'assets');
        fs_1.default.mkdirSync(assetsDirectory);
        const pathMap = new Map();
        const usedNames = new Set();
        const mediaManifest = [];
        const copyFileReference = (rawPath) => {
            if (/^(https?:|data:|blob:|assets\/)/i.test(rawPath))
                return rawPath;
            const absolute = sourcePath(rawPath);
            let stat = null;
            try {
                stat = fs_1.default.statSync(absolute);
            }
            catch { /* collect missing references for repair */ }
            if (!stat?.isFile()) {
                if (path_1.default.isAbsolute(absolute))
                    mediaManifest.push({ source: rawPath, bundlePath: null, missing: true });
                return rawPath;
            }
            const existing = pathMap.get(rawPath);
            if (existing)
                return existing;
            const base = safeBaseName(absolute);
            const stem = path_1.default.parse(base).name;
            const ext = path_1.default.extname(base);
            let fileName = base;
            let suffix = 1;
            while (usedNames.has(fileName))
                fileName = `${stem}-${suffix++}${ext}`;
            usedNames.add(fileName);
            const bundlePath = `assets/${fileName}`;
            fs_1.default.copyFileSync(absolute, path_1.default.join(assetsDirectory, fileName));
            pathMap.set(rawPath, bundlePath);
            mediaManifest.push({ source: rawPath, bundlePath, missing: false });
            return bundlePath;
        };
        const remapped = visitAssetPaths(payload, copyFileReference);
        remapped.mediaManifest = mediaManifest;
        fs_1.default.writeFileSync(path_1.default.join(temporaryDirectory, 'project.json'), JSON.stringify(remapped, null, 2), { encoding: 'utf8', flag: 'wx' });
        if (fs_1.default.existsSync(bundleDirectory))
            throw new Error(`Bundle folder already exists: ${bundleDirectory}`);
        fs_1.default.renameSync(temporaryDirectory, bundleDirectory);
        return bundleDirectory;
    }
    catch (error) {
        try {
            fs_1.default.rmSync(temporaryDirectory, { recursive: true, force: true });
        }
        catch { /* preserve the original export error */ }
        throw error;
    }
}
function readBundle(bundleDirectory) {
    const root = path_1.default.resolve(bundleDirectory);
    const manifestPath = path_1.default.join(root, 'project.json');
    if (!fs_1.default.existsSync(manifestPath))
        throw new Error('This folder does not contain a project.json bundle manifest.');
    const manifestInfo = fs_1.default.lstatSync(manifestPath);
    if (!manifestInfo.isFile() || manifestInfo.isSymbolicLink())
        throw new Error('Project bundle manifest must be a regular file.');
    if (manifestInfo.size > MAX_BUNDLE_JSON_BYTES)
        throw new Error('Project bundle manifest exceeds the 50 MB limit.');
    let parsed;
    try {
        parsed = JSON.parse(fs_1.default.readFileSync(manifestPath, 'utf8'));
    }
    catch (error) {
        throw new Error(`Project bundle manifest is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    return validateBundlePayload(parsed);
}
const isWithinDirectory = (directory, target) => {
    const relative = path_1.default.relative(directory, target);
    return Boolean(relative) && relative !== '..' && !relative.startsWith(`..${path_1.default.sep}`) && !path_1.default.isAbsolute(relative);
};
const restorePaths = (payload, selectedRoot) => {
    const root = fs_1.default.realpathSync(selectedRoot);
    const assetsPath = path_1.default.join(root, 'assets');
    let hasBundleAssetReferences = false;
    visitAssetPaths(payload, (value) => {
        if (value.startsWith('assets/'))
            hasBundleAssetReferences = true;
        return value;
    });
    if (!fs_1.default.existsSync(assetsPath)) {
        if (hasBundleAssetReferences)
            throw new Error('Project bundle is missing its assets folder.');
        return payload;
    }
    const assetsInfo = fs_1.default.lstatSync(assetsPath);
    if (!assetsInfo.isDirectory() || assetsInfo.isSymbolicLink())
        throw new Error('Project bundle assets must be stored in a regular assets folder.');
    const assetsRoot = fs_1.default.realpathSync(assetsPath);
    if (!isWithinDirectory(root, assetsRoot))
        throw new Error('Project bundle assets folder resolves outside the selected bundle.');
    return visitAssetPaths(payload, (value) => {
        if (!value.startsWith('assets/'))
            return value;
        const relative = value.slice('assets/'.length).replace(/\\/g, '/');
        const parts = relative.split('/');
        if (!relative || parts.some((part) => !part || part === '.' || part === '..'))
            throw new Error('Project bundle contains an invalid asset path.');
        const unresolvedPath = path_1.default.resolve(assetsRoot, ...parts);
        if (!isWithinDirectory(assetsRoot, unresolvedPath))
            throw new Error('Project bundle asset path escapes its assets folder.');
        let currentPath = assetsRoot;
        parts.forEach((part, index) => {
            currentPath = path_1.default.join(currentPath, part);
            const fileInfo = fs_1.default.lstatSync(currentPath);
            if (fileInfo.isSymbolicLink())
                throw new Error('Project bundle assets cannot contain symbolic links.');
            if (index < parts.length - 1 && !fileInfo.isDirectory())
                throw new Error('Project bundle asset path has a non-folder parent.');
            if (index === parts.length - 1 && !fileInfo.isFile())
                throw new Error('Project bundle assets must be regular files.');
        });
        const resolvedPath = fs_1.default.realpathSync(unresolvedPath);
        if (!isWithinDirectory(assetsRoot, resolvedPath))
            throw new Error('Project bundle asset resolves outside its assets folder.');
        return resolvedPath;
    });
};
function importProjectBundle(bundleDirectory) {
    const root = path_1.default.resolve(bundleDirectory);
    const payload = restorePaths(readBundle(root), root);
    return db_1.db.transaction(() => {
        const created = (0, presentationRepository_1.createProject)(payload.project.name);
        if (payload.project.theme)
            (0, presentationRepository_1.saveProjectTheme)(created.id, payload.project.theme);
        const importedWorkspace = (0, presentationRepository_1.getProjectWorkspace)(created.id);
        const defaultPlaylist = importedWorkspace.playlists[0];
        const playlistIds = new Map();
        const cueIds = new Map();
        const sceneIds = new Map();
        const templateIds = new Map();
        const songIds = new Map();
        const sectionIds = new Map();
        for (const song of payload.songs || []) {
            const result = db_1.db.prepare('INSERT INTO songs (title, artist, tempo, key) VALUES (?, ?, ?, ?)').run(song.title, song.artist, song.tempo, song.key);
            const newSongId = Number(result.lastInsertRowid);
            songIds.set(song.id, newSongId);
            const addSection = db_1.db.prepare('INSERT INTO song_sections (song_id, type, content, order_num) VALUES (?, ?, ?, ?)');
            for (const section of song.sections || []) {
                const sectionResult = addSection.run(newSongId, section.type, section.text, section.order);
                sectionIds.set(section.id, Number(sectionResult.lastInsertRowid));
            }
        }
        const remapSongContent = (value) => {
            if (Array.isArray(value))
                return value.map(remapSongContent);
            if (!value || typeof value !== 'object')
                return value;
            const record = value;
            return Object.fromEntries(Object.entries(record).map(([key, item]) => {
                if ((key === 'songId' || key === 'sourceId') && typeof item === 'number')
                    return [key, songIds.get(item) ?? null];
                if (key === 'sectionIds' && Array.isArray(item))
                    return [key, item.map((id) => typeof id === 'number' ? sectionIds.get(id) ?? (id > 0 ? -id : id) : id)];
                if ((key === 'id' || key === 'generatedSectionId') && typeof item === 'number' && (key === 'generatedSectionId' || 'type' in record && 'text' in record))
                    return [key, sectionIds.get(item) ?? (item > 0 ? -item : item)];
                return [key, remapSongContent(item)];
            }));
        };
        const importedCueActions = [];
        payload.playlists.forEach((playlist, playlistIndex) => {
            let playlistId;
            if (playlistIndex === 0 && defaultPlaylist) {
                playlistId = defaultPlaylist.id;
                db_1.db.prepare('UPDATE show_playlists SET name = ?, order_num = ? WHERE id = ?').run(playlist.name, playlist.order, playlistId);
            }
            else {
                playlistId = (0, presentationRepository_1.createPlaylist)(created.id, playlist.name).id;
                db_1.db.prepare('UPDATE show_playlists SET order_num = ? WHERE id = ?').run(playlist.order, playlistId);
            }
            playlistIds.set(playlist.id, playlistId);
            for (const cue of playlist.cues) {
                const importedCue = (0, presentationRepository_1.createCue)({ playlistId, type: cue.type, title: cue.title, sourceId: cue.sourceId == null ? null : songIds.get(cue.sourceId) ?? null, content: remapSongContent(cue.content), notes: cue.notes });
                (0, presentationRepository_1.updateCue)({ id: importedCue.id, transition: cue.transition || null });
                importedCueActions.push({ newId: importedCue.id, actions: cue.actions || [] });
                cueIds.set(cue.id, importedCue.id);
            }
        });
        for (const scene of payload.scenes) {
            const cueId = scene.cueId == null ? null : cueIds.get(scene.cueId) ?? null;
            const importedScene = (0, presentationRepository_1.savePresentationScene)({ ...remapSongContent(scene), id: undefined, projectId: created.id, cueId });
            if (scene.id != null && importedScene.id != null)
                sceneIds.set(scene.id, importedScene.id);
        }
        for (const template of payload.templates) {
            const importedTemplate = (0, presentationRepository_1.savePresentationTemplate)(created.id, template.name, { ...remapSongContent(template.scene), id: undefined, projectId: created.id, cueId: null });
            templateIds.set(template.id, importedTemplate.id);
        }
        for (const scene of payload.scenes) {
            if (scene.id == null)
                continue;
            const importedSceneId = sceneIds.get(scene.id);
            if (importedSceneId == null)
                continue;
            const oldTemplateId = Number(scene.metadata?.templateId);
            if (!Number.isSafeInteger(oldTemplateId) || oldTemplateId < 1)
                continue;
            const importedScene = (0, presentationRepository_1.getPresentationScene)(importedSceneId);
            const importedTemplateId = templateIds.get(oldTemplateId);
            const metadata = { ...importedScene.metadata };
            if (importedTemplateId == null)
                delete metadata.templateId;
            else
                metadata.templateId = importedTemplateId;
            (0, presentationRepository_1.savePresentationScene)({ ...importedScene, metadata });
        }
        const macroIds = new Map();
        for (const macro of payload.macros) {
            const importedMacro = (0, presentationRepository_1.saveProjectMacro)({ projectId: created.id, name: macro.name, actions: [] });
            macroIds.set(macro.id, importedMacro.id);
        }
        const remapControlAction = (action) => {
            if (action.type === 'cue.select')
                return { ...action, value: cueIds.get(Number(action.value)) };
            if (action.type === 'macro.run')
                return { ...action, value: macroIds.get(Number(action.value)) };
            return action;
        };
        for (const macro of payload.macros) {
            (0, presentationRepository_1.saveProjectMacro)({
                projectId: created.id,
                id: macroIds.get(macro.id),
                name: macro.name,
                actions: macro.actions.map(remapControlAction),
            });
        }
        for (const item of importedCueActions) {
            (0, presentationRepository_1.updateCue)({ id: item.newId, actions: item.actions.map(remapControlAction) });
        }
        if (payload.automation) {
            const remap = (id) => { const mapped = macroIds.get(id); if (mapped == null)
                throw new Error(`Project bundle automation references missing macro ${id}.`); return mapped; };
            (0, presentationRepository_1.saveProjectAutomation)(created.id, { calendar: payload.automation.calendar.map((event) => ({ ...event, macroId: remap(event.macroId), status: 'pending', firedAt: undefined })), timelines: payload.automation.timelines.map((timeline) => ({ ...timeline, events: timeline.events.map((event) => ({ ...event, macroId: remap(event.macroId) })) })) });
        }
        for (const timer of payload.timers || [])
            (0, presentationRepository_1.saveProjectTimer)({ projectId: created.id, name: timer.name, mode: timer.mode, durationSeconds: timer.durationSeconds });
        for (const [outputId, look] of Object.entries(payload.looks || {}))
            (0, presentationRepository_1.saveProjectLook)(Number(outputId), look, created.id);
        for (const [outputId, layout] of Object.entries(payload.stageLayouts || {}))
            (0, presentationRepository_1.saveStageLayout)(created.id, Number(outputId), layout);
        const folderIds = new Map();
        const importingFolderIds = new Set();
        const foldersById = new Map((payload.mediaFolders || []).map((folder) => [folder.id, folder]));
        const importFolder = (folderId) => {
            const existing = folderIds.get(folderId);
            if (existing != null)
                return existing;
            const folder = foldersById.get(folderId);
            if (!folder)
                return null;
            if (importingFolderIds.has(folderId))
                throw new Error('Project bundle media folders contain a parent cycle.');
            importingFolderIds.add(folderId);
            const parentId = folder.parentId == null ? null : importFolder(folder.parentId);
            const result = db_1.db.prepare('INSERT INTO media_folders (name, parent_id) VALUES (?, ?)').run(folder.name, parentId);
            const newId = Number(result.lastInsertRowid);
            folderIds.set(folderId, newId);
            importingFolderIds.delete(folderId);
            return newId;
        };
        for (const folder of payload.mediaFolders || [])
            importFolder(folder.id);
        const insertAsset = db_1.db.prepare('INSERT INTO media_assets (path, type, name, thumbnail, duration, folder_id, tags) VALUES (?, ?, ?, ?, ?, ?, ?)');
        for (const asset of payload.mediaAssets || []) {
            const exists = db_1.db.prepare('SELECT id FROM media_assets WHERE path = ?').get(asset.path);
            if (!exists && fs_1.default.existsSync(asset.path))
                insertAsset.run(asset.path, asset.type || 'image', asset.name || path_1.default.basename(asset.path), asset.thumbnail || null, asset.duration ?? null, folderIds.get(Number(asset.folderId)) ?? null, JSON.stringify(asset.tags || []));
        }
        return { id: created.id, name: created.name };
    })();
}
