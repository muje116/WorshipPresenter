import { presentationMediaType } from '../../../shared/presentation'

export type BrowserMediaAsset = { id: number; path: string; type: string; name: string; duration?: number | null; folder_id?: number | null; thumbnail?: string | null; tags?: string[] | string; fileSize?: number; modifiedAt?: number | null; missing?: boolean }
export type BrowserMediaFolder = { id: number; name: string; parent_id: number | null }
const memory = { assets: [] as BrowserMediaAsset[], folders: [] as BrowserMediaFolder[] }
let database: Promise<IDBDatabase> | undefined
const open = (): Promise<IDBDatabase> => {
  if (database) return database
  database = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Browser media storage is unavailable')); return }
    const request = indexedDB.open('worship-presenter-media', 1)
    request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' }); if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' }) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}
const read = async <T>(store: 'assets' | 'folders'): Promise<T[]> => {
  const fallback = (store === 'assets' ? memory.assets : memory.folders) as T[]
  try { const db = await open(); const stored = await new Promise<T[]>((resolve, reject) => { const request = db.transaction(store).objectStore(store).getAll(); request.onsuccess = () => resolve(request.result as T[]); request.onerror = () => reject(request.error) }); return [...stored.filter((item) => !fallback.some((entry) => (entry as any).id === (item as any).id)), ...fallback] } catch { return fallback }
}
const write = async (store: 'assets' | 'folders', value: BrowserMediaAsset | BrowserMediaFolder): Promise<void> => {
  try { const db = await open(); await new Promise<void>((resolve, reject) => { const transaction = db.transaction(store, 'readwrite'); transaction.objectStore(store).put(value); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error) }) } catch { /* session-only fallback when storage is disabled */ }
  if (store === 'assets') memory.assets = [...memory.assets.filter((item) => item.id !== value.id), value as BrowserMediaAsset]
  else memory.folders = [...memory.folders.filter((item) => item.id !== value.id), value as BrowserMediaFolder]
}
const remove = async (store: 'assets' | 'folders', id: number): Promise<void> => {
  try { const db = await open(); await new Promise<void>((resolve, reject) => { const transaction = db.transaction(store, 'readwrite'); transaction.objectStore(store).delete(id); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error) }) } catch { /* session-only fallback */ }
  if (store === 'assets') memory.assets = memory.assets.filter((item) => item.id !== id)
  else memory.folders = memory.folders.filter((item) => item.id !== id)
}
let lastId = Date.now()
const nextId = () => (lastId = Math.max(Date.now(), lastId + 1))
const dataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onerror = () => reject(reader.error || new Error('Could not read file')); reader.onload = () => resolve(String(reader.result || '')); reader.readAsDataURL(file)
})
const fileSource = async (file: File, expectedType?: string): Promise<{ type: string; path: string; fileSize: number }> => {
  const type = presentationMediaType(file.name, file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'image' : undefined) || (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name) ? 'audio' : undefined)
  if (!type) throw new Error(`${file.name}: choose an image, video, or audio file.`)
  if (expectedType && type !== expectedType) throw new Error(`Choose ${expectedType === 'image' || expectedType === 'audio' ? 'an' : 'a'} ${expectedType} file to replace this asset.`)
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} exceeds the 25 MB browser preview limit. Use a smaller copy or the desktop app.`)
  return { type, path: await dataUrl(file), fileSize: file.size }
}

export const pickBrowserMedia = (accept = 'image/*,video/*', multiple = true): Promise<File[]> => new Promise((resolve) => {
  if (typeof document === 'undefined') { resolve([]); return }
  const input = document.createElement('input'); input.type = 'file'; input.accept = accept; input.multiple = multiple; input.style.display = 'none'
  input.onchange = () => { const files = Array.from(input.files || []); input.remove(); resolve(files) }
  input.oncancel = () => { input.remove(); resolve([]) }
  document.body.appendChild(input); input.click()
})

export const browserMedia = {
  async getFolders(): Promise<BrowserMediaFolder[]> { return (await read<BrowserMediaFolder>('folders')).sort((a, b) => a.name.localeCompare(b.name)) },
  async createFolder(name: string, parentId?: number | null): Promise<BrowserMediaFolder> { const folder = { id: nextId(), name, parent_id: parentId ?? null }; await write('folders', folder); return folder },
  async getAssets(folderId?: number | null, type?: string): Promise<BrowserMediaAsset[]> { return (await read<BrowserMediaAsset>('assets')).filter((asset) => (folderId === undefined || asset.folder_id === folderId) && (!type || asset.type === type)).sort((a, b) => b.id - a.id) },
  async createAsset(path: string, type: string, name: string, duration?: number | null, folderId?: number | null, thumbnail?: string, tags?: string[]): Promise<BrowserMediaAsset> { const asset = { id: nextId(), path, type, name, duration, folder_id: folderId ?? null, thumbnail, tags, missing: false, modifiedAt: Date.now() }; await write('assets', asset); return asset },
  async createAssets(assets: Array<{ path: string; type: string; name: string; duration?: number | null; folderId?: number | null; thumbnail?: string; tags?: string[] }>): Promise<BrowserMediaAsset[]> { const results: BrowserMediaAsset[] = []; for (const asset of assets) results.push(await this.createAsset(asset.path, asset.type, asset.name, asset.duration, asset.folderId, asset.thumbnail, asset.tags)); return results },
  async updateAsset(args: { id: number; name?: string; path?: string; tags?: string[]; folderId?: number | null }): Promise<BrowserMediaAsset | undefined> { const current = (await read<BrowserMediaAsset>('assets')).find((asset) => asset.id === args.id); if (!current) throw new Error('Media asset not found.'); const updated = { ...current, ...(args.name !== undefined ? { name: args.name } : {}), ...(args.path !== undefined ? { path: args.path, missing: false } : {}), ...(args.tags !== undefined ? { tags: args.tags } : {}), ...(args.folderId !== undefined ? { folder_id: args.folderId } : {}) }; await write('assets', updated); return updated },
  async relinkAsset(id: number, file: File): Promise<BrowserMediaAsset> {
    const current = (await read<BrowserMediaAsset>('assets')).find((asset) => asset.id === id)
    if (!current) throw new Error('Media asset not found.')
    const source = await fileSource(file, current.type)
    const updated = { ...current, path: source.path, fileSize: source.fileSize, modifiedAt: Date.now(), missing: false, thumbnail: undefined }
    await write('assets', updated)
    return updated
  },
  async deleteAsset(id: number): Promise<void> { await remove('assets', id) },
  async importFiles(files: File[], folderId?: number | null): Promise<BrowserMediaAsset[]> {
    const assets: BrowserMediaAsset[] = []
    for (const file of files) {
      const source = await fileSource(file)
      const asset = { id: nextId(), path: source.path, type: source.type, name: file.name, duration: null, folder_id: folderId ?? null, fileSize: source.fileSize, modifiedAt: Date.now(), missing: false }
      await write('assets', asset); assets.push(asset)
    }
    return assets
  },
}
