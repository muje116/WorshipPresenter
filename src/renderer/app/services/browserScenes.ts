import type { PresentationScene, PresentationSceneSummary, PresentationTemplate } from '../../../shared/presentation'

const memory = new Map<number, PresentationScene>()
let lastId = Date.now()
let database: Promise<IDBDatabase> | undefined
const open = (): Promise<IDBDatabase> => {
  if (database) return database
  database = new Promise((resolve, reject) => { if (typeof indexedDB === 'undefined') { reject(new Error('Browser storage unavailable')); return } const request = indexedDB.open('worship-presenter-scenes', 1); request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('scenes')) request.result.createObjectStore('scenes', { keyPath: 'id' }) }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
  return database
}
const records = async (): Promise<PresentationScene[]> => { try { const db = await open(); const stored = await new Promise<PresentationScene[]>((resolve, reject) => { const request = db.transaction('scenes').objectStore('scenes').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }); return [...stored.filter((item) => !memory.has(item.id!)), ...memory.values()] } catch { return [...memory.values()] } }
export const browserScenes = {
  async list(): Promise<PresentationSceneSummary[]> { const scenes = await records(); return scenes.sort((a, b) => (b.id || 0) - (a.id || 0)).map((scene) => ({ id: scene.id!, projectId: 0, cueId: scene.cueId ?? null, title: scene.title, updatedAt: new Date(scene.id!).toISOString() })) },
  async get(id: number): Promise<PresentationScene> { const scene = memory.get(id) || (await records()).find((item) => item.id === id); if (!scene) throw new Error('This browser slide could not be found.'); return scene },
  async save(scene: PresentationScene): Promise<PresentationScene> { const saved = { ...scene, id: scene.id ?? (lastId = Math.max(Date.now(), lastId + 1)) }; memory.set(saved.id, saved); try { const db = await open(); await new Promise<void>((resolve, reject) => { const transaction = db.transaction('scenes', 'readwrite'); transaction.objectStore('scenes').put(saved); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error) }) } catch { /* session-only fallback */ } return saved },
  async templates(): Promise<PresentationTemplate[]> { return [] },
}
