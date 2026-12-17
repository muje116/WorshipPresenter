import { presentationAssetUrl } from '../../../shared/presentation'

export type CanvasMediaSource = { url: string; release: () => void }
type Entry = { url?: string; pending: Promise<string>; refs: number; timer?: ReturnType<typeof setTimeout> }
const entries = new Map<string, Entry>()
const noRelease = () => {}

/** Native file URLs are opaque to canvas in Chromium. Read bounded local media through IPC and use a same-origin blob instead. */
export async function acquireCanvasMediaSource(value: unknown): Promise<CanvasMediaSource> {
  const url = presentationAssetUrl(value)
  if (!url) throw new Error('Choose a media source before applying a 3D LUT.')
  const bridge = (globalThis as any).window?.worship?.media?.readCanvasAsset as ((file: string) => Promise<{ data: ArrayBuffer; mime: string }>) | undefined
  if (!bridge || !/^file:/i.test(url)) return { url, release: noRelease }
  let entry = entries.get(url)
  if (!entry) {
    const pending = Promise.resolve().then(() => bridge(url)).then((asset) => {
      if (!(asset?.data instanceof ArrayBuffer) && !(ArrayBuffer.isView(asset?.data))) throw new Error('The native media reader returned no data.')
      const blob = new Blob([asset.data as BlobPart], { type: asset.mime || 'application/octet-stream' })
      const blobUrl = URL.createObjectURL(blob)
      const current = entries.get(url)
      if (current) current.url = blobUrl
      else URL.revokeObjectURL(blobUrl)
      return blobUrl
    })
    entry = { pending, refs: 0 }
    entries.set(url, entry)
  }
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined }
  entry.refs++
  let released = false
  const release = () => {
    if (released) return; released = true; entry!.refs--
    if (entry!.refs || entry!.timer) return
    entry!.timer = setTimeout(() => { if (entry!.refs) return; if (entry!.url) URL.revokeObjectURL(entry!.url); if (entries.get(url) === entry) entries.delete(url) }, 30_000)
    if (typeof entry!.timer === 'object' && 'unref' in entry!.timer) (entry!.timer as any).unref()
  }
  try { return { url: await entry.pending, release } } catch (error) { release(); if (entries.get(url) === entry) entries.delete(url); throw error }
}
