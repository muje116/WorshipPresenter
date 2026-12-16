import type { Theme } from '../store'

const memory = new Map<string, Theme>()
let database: Promise<IDBDatabase> | undefined
const open = (): Promise<IDBDatabase> => {
  if (database) return database
  database = new Promise((resolve, reject) => { if (typeof indexedDB === 'undefined') { reject(new Error('Browser storage unavailable')); return } const request = indexedDB.open('worship-presenter-themes', 1); request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('themes')) request.result.createObjectStore('themes', { keyPath: 'name' }) }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
  return database
}
export const browserThemes = {
  async getAll(): Promise<Theme[]> { try { const db = await open(); const stored = await new Promise<Theme[]>((resolve, reject) => { const request = db.transaction('themes').objectStore('themes').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }); return [...stored.filter((theme) => !memory.has(theme.name!)), ...memory.values()] } catch { return [...memory.values()] } },
  async create(name: string, theme: Theme): Promise<Theme> { const saved = { ...theme, name }; memory.set(name, saved); try { const db = await open(); await new Promise<void>((resolve, reject) => { const transaction = db.transaction('themes', 'readwrite'); transaction.objectStore('themes').put(saved); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error) }) } catch { /* session-only fallback */ } return saved },
}
