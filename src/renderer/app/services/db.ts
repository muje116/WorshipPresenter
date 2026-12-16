import { Song, Section, ScheduleItem, Theme } from '../store'
import { OutputLook, StageDisplayLayout } from '../../../shared/presentation'
import { browserSongs, hasBrowserStorage } from './browserSongs'
import { browserMedia } from './browserMedia'
import { browserThemes } from './browserThemes'

declare const window: any

export const dbService = {
  songs: {
    async getAll(): Promise<Song[]> {
      if (hasBrowserStorage()) return browserSongs.getAll()
      if (typeof window === 'undefined' || !window.worship?.songs?.getAll) return []
      return window.worship.songs.getAll()
    },

    async importMany(songs: Array<{ title: string; artist?: string; tempo?: number; key?: string; sections: Array<{ type: string; text: string }> }>): Promise<Song[]> {
      if (hasBrowserStorage()) return browserSongs.importMany(songs)
      if (typeof window === 'undefined' || !window.worship?.songs?.importMany) {
        return songs.map((song, index) => ({
          ...song,
          id: Date.now() + index,
          sections: song.sections.map((section, sectionIndex) => ({ ...section, id: Date.now() + index * 1000 + sectionIndex })),
        }))
      }
      return window.worship.songs.importMany({ songs })
    },

    async create(title: string, artist?: string, tempo?: number, key?: string): Promise<Song> {
      if (hasBrowserStorage()) return browserSongs.create(title, artist)
      if (typeof window === 'undefined' || !window.worship?.songs?.create) {
        return { id: Date.now(), title, artist, sections: [{ id: 1, type: 'Verse', text: '[C]Verse text' }] }
      }
      return window.worship.songs.create({ title, artist, tempo, key })
    },

    async updateTitle(id: number, title: string): Promise<void> {
      if (hasBrowserStorage()) return browserSongs.updateTitle(id, title)
      if (typeof window === 'undefined' || !window.worship?.songs?.updateTitle) return
      return window.worship.songs.updateTitle({ id, title })
    },

    async delete(id: number): Promise<void> {
      if (hasBrowserStorage()) return browserSongs.delete(id)
      if (typeof window === 'undefined' || !window.worship?.songs?.delete) return
      return window.worship.songs.delete({ id })
    },

    async addSection(songId: number, type: string, text: string): Promise<Section> {
      if (hasBrowserStorage()) return browserSongs.addSection(songId, type, text)
      if (typeof window === 'undefined' || !window.worship?.songs?.addSection) {
        return { id: Date.now(), type, text }
      }
      return window.worship.songs.addSection({ songId, type, text })
    },

    async updateSection(songId: number, sectionId: number, patch: { type?: string; text?: string }): Promise<void> {
      if (hasBrowserStorage()) return browserSongs.updateSection(songId, sectionId, patch)
      if (typeof window === 'undefined' || !window.worship?.songs?.updateSection) return
      return window.worship.songs.updateSection({ songId, sectionId, ...patch })
    },

    async deleteSection(songId: number, sectionId: number): Promise<void> {
      if (hasBrowserStorage()) return browserSongs.deleteSection(songId, sectionId)
      if (typeof window === 'undefined' || !window.worship?.songs?.deleteSection) return
      return window.worship.songs.deleteSection({ songId, sectionId })
    },

    async moveSections(songId: number, sectionIds: number[]): Promise<void> {
      if (hasBrowserStorage()) return browserSongs.moveSections(songId, sectionIds)
      if (typeof window === 'undefined' || !window.worship?.songs?.moveSections) return
      return window.worship.songs.moveSections({ songId, sectionIds })
    }
  },

  schedule: {
    async getItems(): Promise<ScheduleItem[]> {
      if (typeof window === 'undefined' || !window.worship?.schedule?.getItems) return []
      const items = await window.worship.schedule.getItems()
      return items.map((item: any) => ({
        id: item.id,
        type: item.item_type,
        content: item.content
      }))
    },

    async addItem(type: string, content: string, scheduleId = 1): Promise<ScheduleItem> {
      if (typeof window === 'undefined' || !window.worship?.schedule?.addItem) {
        return { id: Date.now(), type, content }
      }
      const item = await window.worship.schedule.addItem({ scheduleId, type, content })
      return {
        id: item.id,
        type: item.item_type,
        content: item.content
      }
    },

    async updateItem(id: number, patch: { type?: string; content?: string }): Promise<void> {
      if (typeof window === 'undefined' || !window.worship?.schedule?.updateItem) return
      return window.worship.schedule.updateItem({ id, ...patch })
    },

    async deleteItem(id: number): Promise<void> {
      if (typeof window === 'undefined' || !window.worship?.schedule?.deleteItem) return
      return window.worship.schedule.deleteItem({ id })
    },

    async moveItems(itemIds: number[], scheduleId = 1): Promise<void> {
      if (typeof window === 'undefined' || !window.worship?.schedule?.moveItems) return
      return window.worship.schedule.moveItems({ scheduleId, itemIds })
    }
  },

  themes: {
    async getAll(): Promise<Theme[]> {
      if (hasBrowserStorage()) return browserThemes.getAll()
      if (typeof window === 'undefined' || !window.worship?.themes?.getAll) return []
      const rows = await window.worship.themes.getAll() || []
      const byName = new Map<string, Theme>()
      for (const row of rows) {
        let settings: Partial<Theme> = {}
        try { const parsed = JSON.parse(row.settings_json || '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) settings = parsed } catch { /* legacy theme */ }
        const theme = { ...settings, name: row.name, bg: row.background || settings.bg || '#1a1a1a', color: row.text_color || settings.color || '#ffffff', backgroundImage: row.backgroundImage || settings.backgroundImage || '', fontSize: row.font_size || settings.fontSize || 42 }
        byName.set(row.name, theme)
      }
      return [...byName.values()]
    },

    async create(name: string, theme: Theme): Promise<any> {
      if (hasBrowserStorage()) return browserThemes.create(name, theme)
      if (typeof window === 'undefined' || !window.worship?.themes?.create) throw new Error('Theme storage is unavailable.')
      return window.worship.themes.create({
        name,
        bg: theme.bg,
        textStyle: 'bold',
        backgroundImage: theme.backgroundImage,
        textColor: theme.color,
        fontSize: theme.fontSize,
        settings: { ...theme, name }
      })
    }
  },

  outputs: {
    async getConfigs(): Promise<Array<{ id: number; role: string; resolution: string; active: boolean; name?: string; displayId?: number | null; aspectRatio?: '16:9' | '4:3' | '21:9' | 'FREE'; overscanPercent?: number }>> {
      if (typeof window === 'undefined' || !window.worship?.outputs?.getConfigs) return []
      return window.worship.outputs.getConfigs()
    },

    async saveConfig(config: { id: number; role?: string; resolution?: string; active?: boolean; name?: string; displayId?: number | null; aspectRatio?: string; overscanPercent?: number }): Promise<void> {
      if (typeof window === 'undefined' || !window.worship?.outputs?.saveConfig) return
      await window.worship.outputs.saveConfig(config)
    },

    async getLooks(projectId = 1): Promise<Record<number, OutputLook>> {
      if (typeof window === 'undefined' || !window.worship?.looks?.getAll) return {}
      return window.worship.looks.getAll(projectId)
    },

    async saveLook(outputId: number, look: OutputLook, projectId = 1): Promise<void> {
      if (typeof window === 'undefined' || !window.worship?.looks?.save) return
      await window.worship.looks.save(outputId, look, projectId)
    }
  },

  stageLayouts: {
    async getAll(projectId: number): Promise<Record<number, StageDisplayLayout>> {
      if (typeof window === 'undefined' || !window.worship?.stageLayouts?.getAll) return {}
      return window.worship.stageLayouts.getAll(projectId)
    },

    async save(projectId: number, outputId: number, layout: Partial<StageDisplayLayout>): Promise<StageDisplayLayout> {
      if (typeof window === 'undefined' || !window.worship?.stageLayouts?.save) return { showCurrent: true, showChords: false, showNext: true, showNotes: true, showMessage: true, showClock: true, showTimer: true, fontScale: 1 }
      return window.worship.stageLayouts.save(projectId, outputId, layout)
    },
  },

  media: {
    async getFolders(): Promise<any[]> {
      if (hasBrowserStorage()) return browserMedia.getFolders()
      if (typeof window === 'undefined' || !window.worship?.media?.getFolders) return []
      return window.worship.media.getFolders()
    },

    async createFolder(name: string, parentId?: number | null): Promise<any> {
      if (hasBrowserStorage()) return browserMedia.createFolder(name, parentId)
      if (typeof window === 'undefined' || !window.worship?.media?.createFolder) return
      return window.worship.media.createFolder({ name, parentId })
    },

    async getAssets(folderId?: number | null, type?: string): Promise<any[]> {
      if (hasBrowserStorage()) return browserMedia.getAssets(folderId, type)
      if (typeof window === 'undefined' || !window.worship?.media?.getAssets) return []
      return window.worship.media.getAssets({ folderId, type })
    },

    async createAsset(path: string, type: string, name: string, duration?: number | null, folderId?: number | null, thumbnail?: string, tags?: string[]): Promise<any> {
      if (hasBrowserStorage()) return browserMedia.createAsset(path, type, name, duration, folderId, thumbnail, tags)
      if (typeof window === 'undefined' || !window.worship?.media?.createAsset) return
      return window.worship.media.createAsset({ path, type, name, duration, folderId, thumbnail, tags })
    },

    async createAssets(assets: Array<{ path: string; type: string; name: string; duration?: number | null; folderId?: number | null; thumbnail?: string; tags?: string[] }>): Promise<any[]> {
      if (hasBrowserStorage()) return browserMedia.createAssets(assets)
      if (typeof window === 'undefined' || !window.worship?.media?.createAssets) {
        const imported: any[] = []
        for (const asset of assets) imported.push(await dbService.media.createAsset(asset.path, asset.type, asset.name, asset.duration, asset.folderId, asset.thumbnail, asset.tags))
        return imported
      }
      return window.worship.media.createAssets({ assets })
    },

    async updateAsset(args: { id: number; name?: string; path?: string; tags?: string[]; folderId?: number | null }): Promise<any> {
      if (hasBrowserStorage()) return browserMedia.updateAsset(args)
      if (typeof window === 'undefined' || !window.worship?.media?.updateAsset) return
      return window.worship.media.updateAsset(args)
    },

    async getAssetInfo(filePath: string): Promise<{ exists: boolean; size: number; modifiedAt: number | null }> {
      if (hasBrowserStorage()) return { exists: true, size: 0, modifiedAt: null }
      if (typeof window === 'undefined' || !window.worship?.media?.getAssetInfo) return { exists: true, size: 0, modifiedAt: null }
      return window.worship.media.getAssetInfo(filePath)
    },

    async deleteAsset(id: number): Promise<void> {
      if (hasBrowserStorage()) return browserMedia.deleteAsset(id)
      if (typeof window === 'undefined' || !window.worship?.media?.deleteAsset) return
      return window.worship.media.deleteAsset({ id })
    }
  }
}
