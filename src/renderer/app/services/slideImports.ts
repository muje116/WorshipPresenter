import JSZip from 'jszip'
import { PresentationElement, PresentationScene } from '../../../shared/presentation'

export type SlideImport = { scenes: PresentationScene[]; warnings: string[] }
const MAX_FILE = 50 * 1024 * 1024
const MAX_SLIDES = 200
const MAX_ARCHIVE = 100 * 1024 * 1024
const MAX_SCENE_DATA = 8_000_000
let nativeWorkerUrl: Promise<string> | undefined
let nativeWorkerModule: Promise<unknown> | undefined
const nativePdfBridge = () => (globalThis as any).window?.worship?.app?.getPdfAsset as ((category: string, name: string) => Promise<ArrayBuffer>) | undefined
const nativePdfAssets = new Map<string, Promise<ArrayBuffer>>()
const nativePdfAsset = (category: string, name: string): Promise<ArrayBuffer> => {
  const key = `${category}:${name}`
  const cached = nativePdfAssets.get(key)
  if (cached) return cached
  const bridge = nativePdfBridge()
  if (!bridge) return Promise.reject(new Error('Desktop PDF assets are unavailable.'))
  const pending = Promise.resolve(bridge(category, name)).catch((error: unknown) => { nativePdfAssets.delete(key); throw error })
  nativePdfAssets.set(key, pending)
  return pending
}
const pdfWorkerUrl = async (): Promise<string> => {
  if (!nativePdfBridge()) return new URL('pdf.worker.min.mjs', document.baseURI).toString()
  if (!nativeWorkerUrl) nativeWorkerUrl = nativePdfAsset('worker', 'pdf.worker.min.mjs').then((data) => URL.createObjectURL(new Blob([data], { type: 'text/javascript' }))).catch((error) => { nativeWorkerUrl = undefined; throw error })
  return nativeWorkerUrl
}
// Chromium file origins cannot launch blob/file module workers. PDF.js supports its in-thread worker when the module is preloaded.
const loadNativePdfWorker = (url: string): Promise<unknown> => {
  if (!nativeWorkerModule) nativeWorkerModule = import(/* webpackIgnore: true */ url).catch((error) => { nativeWorkerModule = undefined; throw error })
  return nativeWorkerModule
}
const safeName = (name: string) => name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Imported slides'
const title = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 500)
const scene = (projectId: number, name: string, canvas = { width: 1920, height: 1080 }): PresentationScene => ({ version: 1, projectId, title: name, canvas, theme: { bg: '#000000' }, layers: [{ name: 'Imported content', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [] }] })
const element = (type: PresentationElement['type'], name: string, x: number, y: number, width: number, height: number, content: Record<string, unknown>): PresentationElement => ({ type, name, x, y, width, height, rotation: 0, visible: true, locked: false, opacity: 1, content })

function parseXml(value: string): Document {
  const doc = new DOMParser().parseFromString(value, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The presentation contains malformed XML.')
  return doc
}
const local = (node: Element | Document, name: string): Element | undefined => Array.from(node.getElementsByTagName('*')).find((item) => item.localName === name)
const locals = (node: Element | Document, name: string): Element[] => Array.from(node.getElementsByTagName('*')).filter((item) => item.localName === name)
const attribute = (node: Element | undefined, name: string): string => node?.getAttribute(name) || Array.from(node?.attributes || []).find((item) => item.localName === name)?.value || ''
const relationshipId = (node: Element | undefined, name: string): string => node ? (Array.from(node.attributes).find((item) => item.localName === name && item.name.includes(':'))?.value || attribute(node, name)) : ''
const resolveTarget = (base: string, target: string): string => {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/'); parts.pop()
  for (const part of target.replace(/\\/g, '/').split('/')) { if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part) }
  return parts.join('/')
}
const mime = (path: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' } as Record<string, string>)[path.split('.').pop()?.toLowerCase() || '']

export async function importPowerPoint(file: File, projectId = 1): Promise<SlideImport> {
  if (file.size > MAX_FILE) throw new Error('PowerPoint import is limited to 50 MB.')
  const data = await file.arrayBuffer()
  let zip = await JSZip.loadAsync(data)
  const entries = Object.values(zip.files)
  if (entries.length > 5000) throw new Error('PowerPoint archive contains too many entries.')
  let uncompressed = 0
  for (const entry of entries) { const size = Number((entry as any)._data?.uncompressedSize || 0); uncompressed += size; if (uncompressed > MAX_ARCHIVE) throw new Error('PowerPoint archive expands beyond 100 MB.'); const name = String((entry as any).unsafeOriginalName || entry.name).replace(/\\/g, '/'); if (name.startsWith('/') || name.split('/').includes('..')) throw new Error('PowerPoint archive contains an unsafe path.') }
  // Check central-directory sizes and original paths before decompressing any entry for CRC verification.
  zip = await JSZip.loadAsync(data, { checkCRC32: true })
  const presentation = zip.file('ppt/presentation.xml'), relationships = zip.file('ppt/_rels/presentation.xml.rels')
  if (!presentation || !relationships) throw new Error('This is not a readable PowerPoint .pptx presentation. Legacy .ppt files must be saved as .pptx first.')
  const doc = parseXml(await presentation.async('string')), rels = parseXml(await relationships.async('string'))
  const relationMap = new Map(locals(rels, 'Relationship').map((item) => [attribute(item, 'Id'), attribute(item, 'Target')]))
  const size = local(doc, 'sldSz'), rawWidth = Number(attribute(size, 'cx')), rawHeight = Number(attribute(size, 'cy'))
  const width = Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : 12192000, height = Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : 6858000
  const canvas = { width: 1920, height: Math.max(1, Math.min(32768, Math.round(1920 * height / width))) }
  const ids = locals(doc, 'sldId').map((item) => relationshipId(item, 'id'))
  const ordered = ids.map((id) => relationMap.get(id)).filter(Boolean).map((target) => resolveTarget('ppt/presentation.xml', target!))
  const fallback = entries.filter((entry) => /^ppt\/slides\/slide\d+\.xml$/i.test(entry.name)).sort((a, b) => Number(a.name.match(/slide(\d+)/i)?.[1]) - Number(b.name.match(/slide(\d+)/i)?.[1])).map((entry) => entry.name)
  const paths = ordered.length ? ordered : fallback
  if (!paths.length) throw new Error('The PowerPoint presentation has no slides.')
  if (paths.length > MAX_SLIDES) throw new Error(`PowerPoint import supports up to ${MAX_SLIDES} slides per file.`)
  const warnings = new Set<string>()
  if (!ordered.length) warnings.add('Slide order could not be read; slides were imported in filename order.')
  const scenes: PresentationScene[] = []
  for (const [index, slidePath] of paths.entries()) {
    const slideFile = zip.file(slidePath); if (!slideFile) { warnings.add(`Slide ${index + 1} is missing from the archive.`); continue }
    const slide = parseXml(await slideFile.async('string'))
    const relPath = `${slidePath.slice(0, slidePath.lastIndexOf('/'))}/_rels/${slidePath.split('/').pop()}.rels`
    const relFile = zip.file(relPath), slideRels = relFile ? parseXml(await relFile.async('string')) : null
    const slideRelations = new Map(slideRels ? locals(slideRels, 'Relationship').map((item) => [attribute(item, 'Id'), { target: attribute(item, 'Target'), type: attribute(item, 'Type'), external: attribute(item, 'TargetMode') === 'External' }]) : [])
    const item = scene(projectId, `${safeName(file.name)} – Slide ${index + 1}`, canvas)
    item.metadata = { importedFrom: 'pptx', importedSlideIndex: index + 1, generatedSlideOrder: index + 1 }
    const bg = local(slide, 'bgPr'), color = bg && local(bg, 'srgbClr')
    if (color) item.theme = { ...item.theme, bg: `#${attribute(color, 'val')}` }
    const shapes = Array.from(slide.getElementsByTagName('*')).filter((node) => ['sp', 'pic', 'graphicFrame', 'oleObj', 'videoFile', 'audioFile'].includes(node.localName))
    let textIndex = 0, imageBytes = 0
    for (const shape of shapes) {
      if (['graphicFrame', 'oleObj', 'videoFile', 'audioFile'].includes(shape.localName)) { warnings.add('SmartArt, charts, embedded objects, video and audio are not rendered; import those assets separately.'); continue }
      const transform = local(shape, 'xfrm'), off = transform && local(transform, 'off'), ext = transform && local(transform, 'ext')
      const x = off && attribute(off, 'x') ? Number(attribute(off, 'x')) / width * canvas.width : undefined, y = off && attribute(off, 'y') ? Number(attribute(off, 'y')) / height * canvas.height : undefined
      const elementWidth = ext && attribute(ext, 'cx') ? Number(attribute(ext, 'cx')) / width * canvas.width : undefined, elementHeight = ext && attribute(ext, 'cy') ? Number(attribute(ext, 'cy')) / height * canvas.height : undefined
      if (item.layers[0].elements.length >= 2000) { warnings.add(`Slide ${index + 1} exceeds the 2,000-element limit; remaining elements were skipped.`); continue }
      if (shape.localName === 'sp') {
        const paragraphs = locals(shape, 'p').map((paragraph) => locals(paragraph, 't').map((text) => text.textContent || '').join('')).filter(Boolean)
        const text = paragraphs.join('\n').trim(); if (!text) continue
        const font = local(shape, 'rPr') || local(shape, 'defRPr'), sizeValue = Number(attribute(font, 'sz')) / 100 || 28
        const textColor = font && local(font, 'srgbClr')
        item.layers[0].elements.push(element('text', `Text ${++textIndex}`, x !== undefined && Number.isFinite(x) ? x : 100, y !== undefined && Number.isFinite(y) ? y : 100 + (textIndex + 1) * 140, elementWidth !== undefined && elementWidth > 0 ? elementWidth : canvas.width - 200, elementHeight !== undefined && elementHeight > 0 ? elementHeight : 140, { text, fontSize: Math.max(12, Math.min(300, Math.round(sizeValue * canvas.width / (width / 12700)))), color: textColor ? `#${attribute(textColor, 'val')}` : '#ffffff', align: 'left', fitText: true }))
        if (textIndex === 1) item.title = title(text.split('\n')[0]) || item.title
      } else if (shape.localName === 'pic') {
        const blip = local(shape, 'blip'), relation = slideRelations.get(relationshipId(blip, 'embed'))
        if (!relation || relation.external) { warnings.add('External or missing PowerPoint images were skipped.'); continue }
        const path = resolveTarget(slidePath, relation.target), media = zip.file(path), type = mime(path)
        if (!media || !type) { warnings.add(`Unsupported or missing PowerPoint image: ${path.split('/').pop()}.`); continue }
        const data = await media.async('base64')
        if (data.length > MAX_SCENE_DATA || imageBytes + data.length > MAX_SCENE_DATA) { warnings.add(`PowerPoint image ${path.split('/').pop()} exceeds the 8 MB slide image limit.`); continue }
        imageBytes += data.length
        item.layers[0].elements.push(element('image', path.split('/').pop() || 'Image', x !== undefined && Number.isFinite(x) ? x : 0, y !== undefined && Number.isFinite(y) ? y : 0, elementWidth !== undefined && elementWidth > 0 ? elementWidth : canvas.width, elementHeight !== undefined && elementHeight > 0 ? elementHeight : canvas.height, { src: `data:${type};base64,${data}`, fit: 'contain' }))
      }
    }
    if (locals(slide, 'transition').length || locals(slide, 'timing').length) warnings.add('PowerPoint transitions and animations are not imported.')
    scenes.push(item)
  }
  return { scenes, warnings: [...warnings] }
}

export async function importPdf(file: File, projectId = 1): Promise<SlideImport> {
  if (file.size > MAX_FILE) throw new Error('PDF import is limited to 50 MB.')
  if (window.location.protocol === 'file:' && !nativePdfBridge()) throw new Error('PDF import requires the desktop app or the HTTP browser preview.')
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = await pdfWorkerUrl()
  const native = Boolean(nativePdfBridge())
  if (native && window.location.protocol === 'file:') await loadNativePdfWorker(pdfjs.GlobalWorkerOptions.workerSrc)
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: false, disableFontFace: false, standardFontDataUrl: new URL('pdf-assets/standard_fonts/', document.baseURI).toString(), cMapUrl: new URL('pdf-assets/cmaps/', document.baseURI).toString(), cMapPacked: true, ...(native ? { useWorkerFetch: false, StandardFontDataFactory: class { async fetch({ filename }: { filename: string }) { return new Uint8Array(await nativePdfAsset('standard_fonts', filename)) } }, CMapReaderFactory: class { async fetch({ name }: { name: string }) { return { cMapData: new Uint8Array(await nativePdfAsset('cmaps', `${name}.bcmap`)), isCompressed: true } } } } : {}) })
  const scenes: PresentationScene[] = []
  try {
    const documentPdf = await loadingTask.promise
    if (documentPdf.numPages > MAX_SLIDES) throw new Error(`PDF import supports up to ${MAX_SLIDES} pages per file.`)
    for (let pageNumber = 1; pageNumber <= documentPdf.numPages; pageNumber++) {
      const page = await documentPdf.getPage(pageNumber), base = page.getViewport({ scale: 1 })
      const scale = Math.min(1600 / base.width, 1200 / base.height, 2), viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(viewport.width)); canvas.height = Math.max(1, Math.round(viewport.height))
      const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas rendering is unavailable in this browser.')
      await page.render({ canvasContext: context, viewport }).promise
      const image = canvas.toDataURL('image/jpeg', 0.9)
      const item = scene(projectId, `${safeName(file.name)} – Page ${pageNumber}`, { width: 1920, height: Math.max(1, Math.min(32768, Math.round(1920 * canvas.height / canvas.width))) })
      item.metadata = { importedFrom: 'pdf', importedSlideIndex: pageNumber, generatedSlideOrder: pageNumber }
      item.layers[0].elements.push(element('image', `Page ${pageNumber}`, 0, 0, item.canvas.width, item.canvas.height, { src: image, fit: 'contain' }))
      scenes.push(item)
    }
  } finally { await loadingTask.destroy().catch(() => undefined) }
  return { scenes, warnings: ['PDF pages are imported as slide images; text and animations are not editable.'] }
}

export async function importSlides(file: File, projectId = 1): Promise<SlideImport> {
  if (/\.pdf$/i.test(file.name)) return importPdf(file, projectId)
  if (/\.pptx$/i.test(file.name)) return importPowerPoint(file, projectId)
  throw new Error('Choose a PDF or PowerPoint .pptx file. Legacy .ppt files must be saved as .pptx first.')
}
