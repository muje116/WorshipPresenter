"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dbService = void 0;
const browserSongs_1 = require("./browserSongs");
const browserMedia_1 = require("./browserMedia");
const browserThemes_1 = require("./browserThemes");
exports.dbService = {
    songs: {
        async getAll() {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.getAll();
            if (typeof window === 'undefined' || !window.worship?.songs?.getAll)
                return [];
            return window.worship.songs.getAll();
        },
        async importMany(songs) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.importMany(songs);
            if (typeof window === 'undefined' || !window.worship?.songs?.importMany) {
                return songs.map((song, index) => ({
                    ...song,
                    id: Date.now() + index,
                    sections: song.sections.map((section, sectionIndex) => ({ ...section, id: Date.now() + index * 1000 + sectionIndex })),
                }));
            }
            return window.worship.songs.importMany({ songs });
        },
        async create(title, artist, tempo, key) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.create(title, artist);
            if (typeof window === 'undefined' || !window.worship?.songs?.create) {
                return { id: Date.now(), title, artist, sections: [{ id: 1, type: 'Verse', text: '[C]Verse text' }] };
            }
            return window.worship.songs.create({ title, artist, tempo, key });
        },
        async updateTitle(id, title) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.updateTitle(id, title);
            if (typeof window === 'undefined' || !window.worship?.songs?.updateTitle)
                return;
            return window.worship.songs.updateTitle({ id, title });
        },
        async delete(id) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.delete(id);
            if (typeof window === 'undefined' || !window.worship?.songs?.delete)
                return;
            return window.worship.songs.delete({ id });
        },
        async addSection(songId, type, text) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.addSection(songId, type, text);
            if (typeof window === 'undefined' || !window.worship?.songs?.addSection) {
                return { id: Date.now(), type, text };
            }
            return window.worship.songs.addSection({ songId, type, text });
        },
        async updateSection(songId, sectionId, patch) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.updateSection(songId, sectionId, patch);
            if (typeof window === 'undefined' || !window.worship?.songs?.updateSection)
                return;
            return window.worship.songs.updateSection({ songId, sectionId, ...patch });
        },
        async deleteSection(songId, sectionId) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.deleteSection(songId, sectionId);
            if (typeof window === 'undefined' || !window.worship?.songs?.deleteSection)
                return;
            return window.worship.songs.deleteSection({ songId, sectionId });
        },
        async moveSections(songId, sectionIds) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserSongs_1.browserSongs.moveSections(songId, sectionIds);
            if (typeof window === 'undefined' || !window.worship?.songs?.moveSections)
                return;
            return window.worship.songs.moveSections({ songId, sectionIds });
        }
    },
    schedule: {
        async getItems() {
            if (typeof window === 'undefined' || !window.worship?.schedule?.getItems)
                return [];
            const items = await window.worship.schedule.getItems();
            return items.map((item) => ({
                id: item.id,
                type: item.item_type,
                content: item.content
            }));
        },
        async addItem(type, content, scheduleId = 1) {
            if (typeof window === 'undefined' || !window.worship?.schedule?.addItem) {
                return { id: Date.now(), type, content };
            }
            const item = await window.worship.schedule.addItem({ scheduleId, type, content });
            return {
                id: item.id,
                type: item.item_type,
                content: item.content
            };
        },
        async updateItem(id, patch) {
            if (typeof window === 'undefined' || !window.worship?.schedule?.updateItem)
                return;
            return window.worship.schedule.updateItem({ id, ...patch });
        },
        async deleteItem(id) {
            if (typeof window === 'undefined' || !window.worship?.schedule?.deleteItem)
                return;
            return window.worship.schedule.deleteItem({ id });
        },
        async moveItems(itemIds, scheduleId = 1) {
            if (typeof window === 'undefined' || !window.worship?.schedule?.moveItems)
                return;
            return window.worship.schedule.moveItems({ scheduleId, itemIds });
        }
    },
    themes: {
        async getAll() {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserThemes_1.browserThemes.getAll();
            if (typeof window === 'undefined' || !window.worship?.themes?.getAll)
                return [];
            const rows = await window.worship.themes.getAll() || [];
            const byName = new Map();
            for (const row of rows) {
                let settings = {};
                try {
                    const parsed = JSON.parse(row.settings_json || '{}');
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
                        settings = parsed;
                }
                catch { /* legacy theme */ }
                const theme = { ...settings, name: row.name, bg: row.background || settings.bg || '#1a1a1a', color: row.text_color || settings.color || '#ffffff', backgroundImage: row.backgroundImage || settings.backgroundImage || '', fontSize: row.font_size || settings.fontSize || 42 };
                byName.set(row.name, theme);
            }
            return [...byName.values()];
        },
        async create(name, theme) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserThemes_1.browserThemes.create(name, theme);
            if (typeof window === 'undefined' || !window.worship?.themes?.create)
                throw new Error('Theme storage is unavailable.');
            return window.worship.themes.create({
                name,
                bg: theme.bg,
                textStyle: 'bold',
                backgroundImage: theme.backgroundImage,
                textColor: theme.color,
                fontSize: theme.fontSize,
                settings: { ...theme, name }
            });
        }
    },
    outputs: {
        async getConfigs() {
            if (typeof window === 'undefined' || !window.worship?.outputs?.getConfigs)
                return [];
            return window.worship.outputs.getConfigs();
        },
        async saveConfig(config) {
            if (typeof window === 'undefined' || !window.worship?.outputs?.saveConfig)
                return;
            await window.worship.outputs.saveConfig(config);
        },
        async getLooks(projectId = 1) {
            if (typeof window === 'undefined' || !window.worship?.looks?.getAll)
                return {};
            return window.worship.looks.getAll(projectId);
        },
        async saveLook(outputId, look, projectId = 1) {
            if (typeof window === 'undefined' || !window.worship?.looks?.save)
                return;
            await window.worship.looks.save(outputId, look, projectId);
        }
    },
    stageLayouts: {
        async getAll(projectId) {
            if (typeof window === 'undefined' || !window.worship?.stageLayouts?.getAll)
                return {};
            return window.worship.stageLayouts.getAll(projectId);
        },
        async save(projectId, outputId, layout) {
            if (typeof window === 'undefined' || !window.worship?.stageLayouts?.save)
                return { showCurrent: true, showChords: false, showNext: true, showNotes: true, showMessage: true, showClock: true, showTimer: true, fontScale: 1 };
            return window.worship.stageLayouts.save(projectId, outputId, layout);
        },
    },
    media: {
        async getFolders() {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.getFolders();
            if (typeof window === 'undefined' || !window.worship?.media?.getFolders)
                return [];
            return window.worship.media.getFolders();
        },
        async createFolder(name, parentId) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.createFolder(name, parentId);
            if (typeof window === 'undefined' || !window.worship?.media?.createFolder)
                return;
            return window.worship.media.createFolder({ name, parentId });
        },
        async getAssets(folderId, type) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.getAssets(folderId, type);
            if (typeof window === 'undefined' || !window.worship?.media?.getAssets)
                return [];
            return window.worship.media.getAssets({ folderId, type });
        },
        async createAsset(path, type, name, duration, folderId, thumbnail, tags) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.createAsset(path, type, name, duration, folderId, thumbnail, tags);
            if (typeof window === 'undefined' || !window.worship?.media?.createAsset)
                return;
            return window.worship.media.createAsset({ path, type, name, duration, folderId, thumbnail, tags });
        },
        async createAssets(assets) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.createAssets(assets);
            if (typeof window === 'undefined' || !window.worship?.media?.createAssets) {
                const imported = [];
                for (const asset of assets)
                    imported.push(await exports.dbService.media.createAsset(asset.path, asset.type, asset.name, asset.duration, asset.folderId, asset.thumbnail, asset.tags));
                return imported;
            }
            return window.worship.media.createAssets({ assets });
        },
        async updateAsset(args) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.updateAsset(args);
            if (typeof window === 'undefined' || !window.worship?.media?.updateAsset)
                return;
            return window.worship.media.updateAsset(args);
        },
        async getAssetInfo(filePath) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return { exists: true, size: 0, modifiedAt: null };
            if (typeof window === 'undefined' || !window.worship?.media?.getAssetInfo)
                return { exists: true, size: 0, modifiedAt: null };
            return window.worship.media.getAssetInfo(filePath);
        },
        async deleteAsset(id) {
            if ((0, browserSongs_1.hasBrowserStorage)())
                return browserMedia_1.browserMedia.deleteAsset(id);
            if (typeof window === 'undefined' || !window.worship?.media?.deleteAsset)
                return;
            return window.worship.media.deleteAsset({ id });
        }
    }
};
