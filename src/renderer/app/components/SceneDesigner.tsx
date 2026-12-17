import React from 'react'
import { presentationService } from '../services/presentations'
import { AUDIO_BUSES, AudioBus, PresentationElement, PresentationElementType, PresentationFillLayer, PresentationGradientStop, PresentationScene, PresentationSceneSummary, PresentationTemplate, presentationAssetUrl, presentationAssetName, presentationMediaType, presentationElementFilter, presentationFillLayers, presentationGradientStops, presentationMaskClipPath, ShowCue, withTemplateElementKeys } from '../../../shared/presentation'
import { DynamicText, PresentationBackground, SceneShapeFill, SceneVideoElement } from './OutputView'
import { LutImage } from './LutMedia'
import { EFFECT_TYPES, EffectStep, EffectType, effectRange, normalizeCubeLut, normalizeEffectChain, parseCubeLut } from '../../../shared/effects'
import { browserMedia, pickBrowserMedia } from '../services/browserMedia'
import { browserScenes } from '../services/browserScenes'
import { browserOutputs } from '../services/browserOutput'
import { richTextToPlainText } from './RichText'
import { AppIcon } from './ui'
import { importSlides } from '../services/slideImports'
import { repairTemplateLink } from '../../../shared/templateRepair'
import { ActionEditor } from './ActionEditor'
import { ACTION_TRIGGERS, normalizeSlideActions } from '../../../shared/actions'
import { downloadSceneVideo, renderSceneVideo, sceneVideoSupported } from '../services/sceneVideoExport'

declare const window: any

type Props = {
  projectId: number | null
  cues: ShowCue[]
  onPreview?: (scene: PresentationScene) => void
  onSendLive?: (scene: PresentationScene) => boolean | void | Promise<boolean | void>
}

const DEFAULT_CANVAS = { width: 1920, height: 1080 }
const ELEMENT_TYPES: Array<{ type: PresentationElementType; label: string }> = [
  { type: 'text', label: 'Text' },
  { type: 'scripture', label: 'Scripture' },
  { type: 'image', label: 'Image' },
  { type: 'video', label: 'Video' },
  { type: 'shape', label: 'Shape' },
  { type: 'timer', label: 'Timer' },
  { type: 'audio', label: 'Audio' },
  { type: 'overlay', label: 'Overlay' },
]

const blankScene = (projectId: number, cueId: number | null): PresentationScene => ({
  version: 1,
  projectId,
  cueId,
  title: 'New Slide',
  canvas: { ...DEFAULT_CANVAS },
  theme: { bg: '#101a2b', color: '#ffffff' },
  layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [] }],
})

const readText = (element: PresentationElement) => String(element.content.text || '')
const readString = (element: PresentationElement, key: string, fallback = '') => String(element.content[key] ?? fallback)
const readNumber = (element: PresentationElement, key: string, fallback: number) => Number(element.content[key] ?? fallback)
const isGenericSceneTitle = (title: string) => !title.trim() || /^(?:untitled|new\s+slide|slide)(?:\s+\d+)?$/i.test(title.trim())
const sceneAutoLabel = (scene: PresentationScene) => {
  const visibleElements = scene.layers.flatMap((layer) => layer.visible ? layer.elements.filter((element) => element.visible) : [])
  const textElement = visibleElements.find((element) => (element.type === 'text' || element.type === 'scripture') && !/reference/i.test(element.name || '') && readText(element).trim())
    || visibleElements.find((element) => (element.type === 'text' || element.type === 'scripture') && readText(element).trim())
  let candidate = textElement
    ? richTextToPlainText(readText(textElement)).split(/\r?\n/).map((line) => line.trim()).find(Boolean) || ''
    : ''
  if (!candidate) {
    const mediaElement = visibleElements.find((element) => element.type === 'image' || element.type === 'video')
    if (mediaElement) {
      const source = readString(mediaElement, 'src')
      const elementName = mediaElement.name?.trim() || ''
      candidate = presentationAssetName(source).replace(/\.[^.]+$/, '') || (/^(image|video)$/i.test(elementName) ? '' : elementName)
    }
  }
  const normalized = candidate.replace(/\s+/g, ' ').trim()
  const characters = Array.from(normalized)
  return characters.length > 56 ? `${characters.slice(0, 55).join('').trimEnd()}…` : normalized
}
const readEffectValue = (element: PresentationElement, key: string, fallback: number, minimum: number, maximum: number) => {
  const value = readNumber(element, key, fallback)
  return Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback
}
const shapeFillMode = (element: PresentationElement) => {
  const configured = readString(element, 'fillType')
  if (['solid', 'linear', 'radial', 'image', 'custom'].includes(configured)) return configured
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(readString(element, 'fill', '#536dfe')) ? 'solid' : 'custom'
}
const shapeFillHex = (element: PresentationElement, key: 'fillColor' | 'fillEndColor', fallback: string) => {
  const legacyFill = key === 'fillColor' ? readString(element, 'fill', fallback) : fallback
  const value = readString(element, key, legacyFill)
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : fallback
}
type TemplateUpdateReview = {
  templateId: number
  templateName: string
  scene: PresentationScene
  dependents: PresentationSceneSummary[]
  selectedIds: number[]
}

export const SceneDesigner: React.FC<Props> = ({ projectId, cues, onPreview, onSendLive }) => {
  const browserDrafts = !projectId && !window.worship
  const [scenes, setScenes] = React.useState<PresentationSceneSummary[]>([])
  const [templates, setTemplates] = React.useState<PresentationTemplate[]>([])
  const [scene, setScene] = React.useState<PresentationScene | null>(null)
  const [selectedSceneId, setSelectedSceneId] = React.useState<number | null>(null)
  const [selectedElementId, setSelectedElementId] = React.useState<number | null>(null)
  const [selectedElementIds, setSelectedElementIds] = React.useState<number[]>([])
  const [selectedLayerIndex, setSelectedLayerIndex] = React.useState(0)
  const [selectedCueId, setSelectedCueId] = React.useState<number | null>(cues[0]?.id ?? null)
  const [dragSession, setDragSession] = React.useState<{ mode: 'move' | 'resize'; startX: number; startY: number; initial: PresentationElement[]; before: PresentationScene; layerIndex: number } | null>(null)
  const [undoStack, setUndoStack] = React.useState<PresentationScene[]>([])
  const [redoStack, setRedoStack] = React.useState<PresentationScene[]>([])
  const [projectHistory, setProjectHistory] = React.useState<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null })
  const [busy, setBusy] = React.useState(false)
  const [status, setStatus] = React.useState('')
  const [videoDuration, setVideoDuration] = React.useState(10)
  const [exportingVideo, setExportingVideo] = React.useState(false)
  const videoExportRef = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => videoExportRef.current?.abort(), [])
  const [macros, setMacros] = React.useState<Array<{ id: number; name: string }>>([])
  React.useEffect(() => { if (projectId) presentationService.listMacros(projectId).then(setMacros).catch(() => setMacros([])); else setMacros([]) }, [projectId])
  const [templateUpdateReview, setTemplateUpdateReview] = React.useState<TemplateUpdateReview | null>(null)
  const canvasRef = React.useRef<HTMLDivElement | null>(null)
  const importRef = React.useRef<HTMLInputElement | null>(null)
  const lutRef = React.useRef<HTMLInputElement | null>(null)
  const sceneRef = React.useRef<PresentationScene | null>(null)
  const persistedSceneJson = React.useRef<string | null>(null)

  const selectedElement = scene?.layers[selectedLayerIndex]?.elements.find((element) => element.id === selectedElementId) || null
  const hasUnsavedSceneChanges = Boolean(scene && selectedSceneId != null && persistedSceneJson.current !== JSON.stringify(scene))

  const replaceScene = (next: PresentationScene | null) => {
    sceneRef.current = next
    setScene(next)
  }

  const refreshScenes = React.useCallback(async () => {
    if (!projectId && !browserDrafts) {
      setScenes([])
      setProjectHistory({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null })
      persistedSceneJson.current = null
      replaceScene(null)
      setSelectedSceneId(null)
      setUndoStack([])
      setRedoStack([])
      return
    }
    if (browserDrafts) {
      try { setScenes(await browserScenes.list()) } catch (error) { setStatus(String(error)) }
      return
    }
    try {
      const [rows, templateRows, history] = await Promise.all([presentationService.listScenes(projectId!), presentationService.listTemplates(projectId!), presentationService.getHistoryStatus(projectId!)])
      setScenes(rows)
      setTemplates(templateRows)
      setProjectHistory(history)
    } catch (error) {
      setStatus(String(error))
    }
  }, [projectId, browserDrafts])

  React.useEffect(() => {
    replaceScene(null)
    persistedSceneJson.current = null
    setUndoStack([])
    setRedoStack([])
    setSelectedSceneId(null)
    setSelectedElementId(null)
    setSelectedCueId(cues[0]?.id ?? null)
    void refreshScenes()
  }, [projectId, refreshScenes])

  React.useEffect(() => {
    if (selectedSceneId == null) return
    if (sceneRef.current?.id === selectedSceneId && persistedSceneJson.current === JSON.stringify(sceneRef.current)) return
    let cancelled = false
    const request = browserDrafts ? browserScenes.get(selectedSceneId) : presentationService.getScene(selectedSceneId)
    request.then((loaded) => {
      if (cancelled) return
      replaceScene(loaded)
      persistedSceneJson.current = JSON.stringify(loaded)
      setUndoStack([])
      setRedoStack([])
      setSelectedCueId(loaded.cueId ?? null)
      setSelectedLayerIndex(0)
      setSelectedElementId(null)
      setSelectedElementIds([])
      setStatus('Scene loaded')
    }).catch((error) => setStatus(String(error)))
    return () => { cancelled = true }
  }, [selectedSceneId, browserDrafts])

  const updateScene = (update: (current: PresentationScene) => PresentationScene, recordHistory = true) => {
    const currentScene = sceneRef.current
    if (!currentScene) return
    const next = update(currentScene)
    if (next === currentScene) return
    if (recordHistory) {
      setUndoStack((current) => [...current, currentScene].slice(-50))
      setRedoStack([])
    }
    replaceScene(next)
  }

  const undoScene = () => {
    const currentScene = sceneRef.current
    if (!currentScene || !undoStack.length) return
    setRedoStack((current) => [...current, currentScene].slice(-50))
    replaceScene(undoStack[undoStack.length - 1])
    setUndoStack((current) => current.slice(0, -1))
  }

  const redoScene = () => {
    const currentScene = sceneRef.current
    if (!currentScene || !redoStack.length) return
    setUndoStack((current) => [...current, currentScene].slice(-50))
    replaceScene(redoStack[redoStack.length - 1])
    setRedoStack((current) => current.slice(0, -1))
  }

  const applyProjectHistory = async (direction: 'undo' | 'redo') => {
    if (!projectId || busy) return
    const label = direction === 'undo' ? projectHistory.undoLabel : projectHistory.redoLabel
    setBusy(true)
    try {
      const history = direction === 'undo'
        ? await presentationService.undoProject(projectId)
        : await presentationService.redoProject(projectId)
      setProjectHistory(history)
      await refreshScenes()
      if (selectedSceneId != null) {
        try {
          const restored = await presentationService.getScene(selectedSceneId)
          replaceScene(restored)
          persistedSceneJson.current = JSON.stringify(restored)
          setSelectedCueId(restored.cueId ?? null)
        } catch {
          replaceScene(null)
          persistedSceneJson.current = null
        }
      }
      setUndoStack([])
      setRedoStack([])
      setStatus(`${direction === 'undo' ? 'Undid' : 'Redid'} saved change${label ? `: ${label}` : ''}`)
    } catch (error) {
      setStatus(`Project ${direction} failed: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const importSlideFile = async (file?: File) => {
    if (!file || (!projectId && !browserDrafts)) return
    setBusy(true)
    try {
      const result = await importSlides(file, projectId || 0)
      if (!result.scenes.length) throw new Error(result.warnings.join(" ") || "No slides could be imported.")
      let saved: PresentationScene[] = []
      const existingOrder = selectedCueId == null ? 0 : scenes.filter((item) => item.cueId === selectedCueId).reduce((maximum, item) => Math.max(maximum, item.order || 0), 0)
      if (browserDrafts) { for (const imported of result.scenes) saved.push(await browserScenes.save(imported)) }
      else saved = await presentationService.saveSceneSet(result.scenes.map((imported, index) => ({ ...imported, cueId: selectedCueId, metadata: { ...imported.metadata, generatedSlideOrder: existingOrder + index + 1 } })))
      await refreshScenes()
      if (saved[0]) { replaceScene(saved[0]); persistedSceneJson.current = JSON.stringify(saved[0]); setSelectedSceneId(saved[0].id || null); setSelectedLayerIndex(0); setSelectedElementId(null); setSelectedElementIds([]) }
      setStatus(`Imported ${saved.length} slide${saved.length === 1 ? '' : 's'}.${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`)
    } catch (error) { setStatus(`Slide import failed: ${String(error)}`) } finally { setBusy(false); if (importRef.current) importRef.current.value = '' }
  }

  const finishElementGesture = () => {
    const currentScene = sceneRef.current
    if (dragSession && currentScene && currentScene !== dragSession.before) {
      setUndoStack((current) => [...current, dragSession.before].slice(-50))
      setRedoStack([])
    }
    setDragSession(null)
  }

  const cancelElementGesture = () => {
    if (dragSession && sceneRef.current !== dragSession.before) replaceScene(dragSession.before)
    setDragSession(null)
  }

  React.useEffect(() => {
    const handleUndoKeys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select, [contenteditable="true"]')) return
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redoScene()
        else undoScene()
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redoScene()
      }
    }
    window.addEventListener('keydown', handleUndoKeys)
    return () => window.removeEventListener('keydown', handleUndoKeys)
  }, [scene, undoStack, redoStack])

  const updateElement = (elementId: number, patch: Partial<PresentationElement>) => {
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
        ...layer,
        elements: layer.elements.map((element) => element.id === elementId ? { ...element, ...patch } : element),
      }),
    }))
  }

  const updateElementContent = (elementId: number, key: string, value: unknown) => {
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
        ...layer,
        elements: layer.elements.map((element) => element.id === elementId
          ? { ...element, content: { ...element.content, [key]: value } }
          : element),
      }),
    }))
  }

  const updateElementContents = (elementId: number, patch: Record<string, unknown>) => {
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
        ...layer,
        elements: layer.elements.map((element) => element.id === elementId
          ? { ...element, content: { ...element.content, ...patch } }
          : element),
      }),
    }))
  }

  const updateLayer = (index: number, patch: Partial<PresentationScene['layers'][number]>) => {
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, i) => i === index ? { ...layer, ...patch } : layer) }))
  }

  const moveLayer = (from: number, to: number) => {
    if (!scene || to < 0 || to >= scene.layers.length) return
    updateScene((current) => {
      const layers = current.layers.slice()
      const [moved] = layers.splice(from, 1)
      layers.splice(to, 0, moved)
      return { ...current, layers }
    })
    setSelectedLayerIndex(to)
  }

  const selectElement = (element: PresentationElement, multi: boolean) => {
    if (element.id == null) return
    if (!multi) {
      setSelectedElementIds([element.id])
      setSelectedElementId(element.id)
      return
    }
    setSelectedElementIds((current) => {
      const next = current.includes(element.id!) ? current.filter((id) => id !== element.id) : [...current, element.id!]
      setSelectedElementId(next[next.length - 1] ?? null)
      return next
    })
  }

  const autoLabelSlide = () => {
    if (!scene) return
    const label = sceneAutoLabel(scene)
    if (!label) {
      setStatus('Add visible text or media before auto-labeling this slide')
      return
    }
    updateScene((current) => ({ ...current, title: label }))
    setStatus('Slide label generated from its visible content')
  }

  const autoLabelCueSlides = async () => {
    if (!projectId || selectedCueId == null) {
      setStatus('Choose a playlist cue before labeling its slides')
      return
    }
    const cueId = selectedCueId
    const activeScene = sceneRef.current
    const cueScenes = scenes.filter((item) => item.cueId === cueId)
    if (!cueScenes.length && !(activeScene && activeScene.id == null && activeScene.cueId === cueId)) {
      setStatus('No saved slides are linked to this cue')
      return
    }
    setBusy(true)
    setStatus('Finding untitled slides…')
    try {
      const loadedScenes = await Promise.all(cueScenes.map((item) =>
        activeScene && item.id === activeScene.id ? Promise.resolve(activeScene) : presentationService.getScene(item.id),
      ))
      if (activeScene && activeScene.id == null && activeScene.cueId === cueId) loadedScenes.push(activeScene)
      const updates = loadedScenes.flatMap((candidate) => {
        if (!isGenericSceneTitle(candidate.title)) return []
        const title = sceneAutoLabel(candidate)
        return title ? [{ ...candidate, projectId, cueId, title }] : []
      })
      if (!updates.length) {
        setStatus('No untitled slides with visible text or media found for this cue')
        return
      }
      if (updates.length > 500) {
        setStatus('This cue has more than 500 untitled slides; narrow the selection before labeling')
        return
      }
      const savedScenes = await presentationService.saveSceneSet(updates)
      const updatedAt = new Date().toISOString()
      setScenes((current) => {
        const byId = new Map(current.map((item) => [item.id, item]))
        savedScenes.forEach((saved) => {
          if (saved.id == null) return
          byId.set(saved.id, { id: saved.id, projectId, cueId: saved.cueId ?? null, title: saved.title, updatedAt })
        })
        return [...byId.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      })
      const activeIndex = activeScene?.id == null && activeScene
        ? updates.findIndex((item) => item.id == null && item.cueId === cueId && item.title === sceneAutoLabel(activeScene))
        : -1
      const savedActive = activeScene?.id != null
        ? savedScenes.find((item) => item.id === activeScene.id)
        : activeIndex >= 0 ? savedScenes[activeIndex] : undefined
      if (savedActive) {
        replaceScene(savedActive)
        persistedSceneJson.current = JSON.stringify(savedActive)
        setSelectedSceneId(savedActive.id ?? null)
        setUndoStack([])
        setRedoStack([])
      }
      setStatus(`Auto-labeled and saved ${savedScenes.length} slide${savedScenes.length === 1 ? '' : 's'} for this cue`)
    } catch (error) {
      setStatus(`Could not auto-label cue slides: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const addElement = (type: PresentationElementType) => {
    if (!scene) return
    const id = Date.now() + Math.floor(Math.random() * 1000)
    const content: Record<string, unknown> = type === 'shape'
      ? { text: '', fill: '#536dfe', borderRadius: 24 }
      : type === 'image' || type === 'video'
        ? { src: '', fit: 'cover' }
        : type === 'audio'
          ? { src: '', controls: true, loop: false }
        : type === 'timer'
          ? { text: '05:00', fontSize: 112 }
          : { text: type === 'scripture' ? 'Add scripture passage' : type === 'overlay' ? 'Overlay text' : 'Edit text', fontSize: 72, color: '#ffffff', fontFamily: 'Manrope', fontWeight: 700, align: 'center' }
    const element: PresentationElement = {
      id,
      type,
      name: `${type[0].toUpperCase()}${type.slice(1)}`,
      x: 260 + (scene.layers[selectedLayerIndex]?.elements.length || 0) * 28,
      y: 210 + (scene.layers[selectedLayerIndex]?.elements.length || 0) * 26,
      width: type === 'shape' ? 580 : type === 'audio' ? 180 : type === 'image' || type === 'video' ? 720 : 1280,
      height: type === 'shape' ? 300 : type === 'audio' ? 100 : type === 'image' || type === 'video' ? 405 : 250,
      rotation: 0,
      visible: true,
      locked: false,
      opacity: 1,
      content,
    }
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : { ...layer, elements: [...layer.elements, element] }),
    }))
    setSelectedElementId(id)
    setSelectedElementIds([id])
  }

  const addLayer = () => {
    if (!scene) return
    updateScene((current) => ({ ...current, layers: [...current.layers, { name: `Layer ${current.layers.length + 1}`, visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [] }] }))
    setSelectedLayerIndex(scene.layers.length)
    setSelectedElementId(null)
    setSelectedElementIds([])
  }

  const startNewScene = () => {
    if (!projectId && !browserDrafts) return
    replaceScene(blankScene(projectId || 0, selectedCueId))
    persistedSceneJson.current = null
    setUndoStack([])
    setRedoStack([])
    setSelectedSceneId(null)
    setSelectedElementId(null)
    setSelectedElementIds([])
    setSelectedLayerIndex(0)
    setStatus('Unsaved slide')
  }

  const save = async () => {
    if (!scene || (!projectId && !browserDrafts)) return
    setBusy(true)
    try {
      const saved = browserDrafts ? await browserScenes.save({ ...scene, projectId: 0, cueId: selectedCueId }) : await presentationService.saveScene({ ...scene, projectId: projectId!, cueId: selectedCueId })
      replaceScene(saved)
      persistedSceneJson.current = JSON.stringify(saved)
      setSelectedSceneId(saved.id ?? null)
      await refreshScenes()
      setStatus(browserDrafts ? 'Saved in this browser' : 'Saved')
    } catch (error) {
      setStatus(`Save failed: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const exportVideo = async () => {
    if (!scene) return
    const controller = new AbortController(); videoExportRef.current = controller
    setExportingVideo(true); setStatus('Rendering video…')
    try { const blob = await renderSceneVideo(scene, { durationSeconds: videoDuration, signal: controller.signal, onProgress: (progress) => setStatus(`Rendering video… ${progress}%`) }); downloadSceneVideo(blob, scene.title); setStatus(`Video exported · ${Math.round(blob.size / 1024)} KB · silent WebM/MP4`) }
    catch (error) { setStatus(`Video export failed: ${String(error)}`) }
    finally { setExportingVideo(false); videoExportRef.current = null }
  }

  const sendLive = async () => {
    if (!scene || (!projectId && !browserDrafts)) return
    if (onSendLive) { const result = onSendLive({ ...scene, projectId: projectId || 0, cueId: selectedCueId }); if (result instanceof Promise) { if (await result === false) { setStatus('Presentation paused'); return } } else if (result === false) { setStatus('Presentation paused'); return } setStatus('Sent live to outputs'); return }
    if (browserDrafts) { const ids = browserOutputs.list().map((item) => item.id); (ids.length ? ids : [1, 2]).forEach((id) => browserOutputs.setState(id, { scene, slideTitle: scene.title, theme: scene.theme, role: id === 3 ? 'stage' : 'audience' })); setStatus('Sent live to browser outputs'); return }
    setBusy(true)
    try {
      const [windows, outputLooks, outputConfigs, stageLayouts] = await Promise.all([
        window.worship.outputs.list(),
        window.worship.looks?.getAll?.(projectId!) || Promise.resolve({}),
        window.worship.outputs.getConfigs?.() || Promise.resolve([]),
        window.worship.stageLayouts?.getAll?.(projectId!) || Promise.resolve({}),
      ])
      const outputIds = (windows || []).map((item: any) => Number(item.id)).filter(Boolean)
      for (const id of outputIds.length ? outputIds : [1, 2]) {
        const config = outputConfigs.find((item: any) => item.id === id)
        window.worship.outputs.setState(id, { scene: { ...scene, projectId: projectId!, cueId: selectedCueId }, slideTitle: scene.title, theme: scene.theme, role: config?.role || 'audience', look: outputLooks[id], stageLayout: stageLayouts[id] })
      }
      setStatus('Sent live to outputs')
    } catch (error) {
      setStatus(`Could not send live: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const moveElement = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!scene || !dragSession || !canvasRef.current) return
    const bounds = canvasRef.current.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width * scene.canvas.width
    const y = (event.clientY - bounds.top) / bounds.height * scene.canvas.height
    const dx = x - dragSession.startX
    const dy = y - dragSession.startY
    if (dx === 0 && dy === 0) return
    const origins = new Map(dragSession.initial.map((element) => [element.id, element]))
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== dragSession.layerIndex ? layer : {
        ...layer,
        elements: layer.elements.map((element) => {
          const origin = origins.get(element.id)
          if (!origin) return element
          if (dragSession.mode === 'resize' && element.id === selectedElementId) {
            return { ...element, width: Math.max(20, Math.round(origin.width + dx)), height: Math.max(20, Math.round(origin.height + dy)) }
          }
          return dragSession.mode === 'move' ? { ...element, x: Math.max(0, Math.round(origin.x + dx)), y: Math.max(0, Math.round(origin.y + dy)) } : element
        }),
      }),
    }), false)
  }

  const beginElementGesture = (event: React.PointerEvent<HTMLElement>, element: PresentationElement, mode: 'move' | 'resize', layerIndex = selectedLayerIndex) => {
    event.stopPropagation()
    if (!scene || element.id == null) return
    if (selectedElementId !== element.id) {
      setSelectedElementId(element.id)
      setSelectedElementIds([element.id])
    }
    const layer = scene?.layers[layerIndex]
    if (element.locked || layer?.locked) return
    const targets = mode === 'move' && element.groupId
      ? (layer?.elements || []).filter((item) => item.groupId === element.groupId && !item.locked)
      : [element]
    if (!canvasRef.current) return
    const bounds = canvasRef.current.getBoundingClientRect()
    const startX = (event.clientX - bounds.left) / bounds.width * (scene?.canvas.width || DEFAULT_CANVAS.width)
    const startY = (event.clientY - bounds.top) / bounds.height * (scene?.canvas.height || DEFAULT_CANVAS.height)
    setDragSession({ mode, startX, startY, initial: targets, before: scene, layerIndex })
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const handleElementKey = (event: React.KeyboardEvent<HTMLDivElement>, element: PresentationElement, layerIndex: number) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedLayerIndex(layerIndex); selectElement(element, event.shiftKey); return }
    if (event.key === 'Escape') { event.preventDefault(); setSelectedElementId(null); setSelectedElementIds([]); return }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const layer = scene?.layers[layerIndex]
    if (!scene || !layer || layer.locked || element.locked || element.id == null) return
    const amount = event.shiftKey ? 10 : 1
    const dx = event.key === 'ArrowLeft' ? -amount : event.key === 'ArrowRight' ? amount : 0
    const dy = event.key === 'ArrowUp' ? -amount : event.key === 'ArrowDown' ? amount : 0
    const group = element.groupId ? layer.elements.filter((item) => item.groupId === element.groupId && !item.locked).map((item) => item.id) : [element.id]
    updateScene((current) => ({ ...current, layers: current.layers.map((item, index) => index !== layerIndex ? item : { ...item, elements: item.elements.map((target) => group.includes(target.id) ? { ...target, x: Math.max(0, Math.min(current.canvas.width - 1, target.x + dx)), y: Math.max(0, Math.min(current.canvas.height - 1, target.y + dy)) } : target) }) }))
  }

  const deleteSelectedElement = () => {
    if (!scene || selectedElementId == null) return
    updateScene((current) => ({
      ...current,
      layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
        ...layer,
        elements: layer.elements.filter((element) => !selectedElementIds.includes(element.id ?? -1)),
      }),
    }))
    setSelectedElementId(null)
    setSelectedElementIds([])
  }

  const duplicateSelected = () => {
    if (!scene || !selectedElementIds.length) return
    const copies = scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1)).map((element, index) => {
      const content = { ...element.content }
      delete content.templateKey
      return {
        ...element, id: Date.now() + index + Math.floor(Math.random() * 1000), groupId: null,
        x: element.x + 32, y: element.y + 32, name: `${element.name || element.type} copy`, content,
      }
    })
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: [...layer.elements, ...copies] } : layer) }))
    setSelectedElementIds(copies.map((element) => element.id!))
    setSelectedElementId(copies[copies.length - 1]?.id ?? null)
  }

  const groupSelected = () => {
    if (!scene || selectedElementIds.length < 2) return
    const groupId = `group-${Date.now()}`
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => selectedElementIds.includes(element.id ?? -1) ? { ...element, groupId } : element) } : layer) }))
  }

  const ungroupSelected = () => {
    if (!scene || !selectedElementIds.length) return
    const groupIds = new Set(scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1)).map((element) => element.groupId).filter((id): id is string => Boolean(id)))
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => element.groupId && groupIds.has(element.groupId) ? { ...element, groupId: null } : element) } : layer) }))
  }

  const alignSelected = (alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    if (!scene || selectedElementIds.length < 2) return
    const selected = scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1))
    const minX = Math.min(...selected.map((element) => element.x))
    const maxX = Math.max(...selected.map((element) => element.x + element.width))
    const minY = Math.min(...selected.map((element) => element.y))
    const maxY = Math.max(...selected.map((element) => element.y + element.height))
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => {
      if (!selectedElementIds.includes(element.id ?? -1)) return element
      const x = alignment === 'left' ? minX : alignment === 'center' ? (minX + maxX - element.width) / 2 : alignment === 'right' ? maxX - element.width : element.x
      const y = alignment === 'top' ? minY : alignment === 'middle' ? (minY + maxY - element.height) / 2 : alignment === 'bottom' ? maxY - element.height : element.y
      return { ...element, x: Math.round(x), y: Math.round(y) }
    }) } : layer) }))
  }

  const alignToCanvas = (alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
    if (!scene || selectedElementId == null) return
    const element = scene.layers[selectedLayerIndex]?.elements.find((item) => item.id === selectedElementId)
    if (!element) return
    const x = alignment === 'left' ? 0 : alignment === 'center' ? (scene.canvas.width - element.width) / 2 : alignment === 'right' ? scene.canvas.width - element.width : element.x
    const y = alignment === 'top' ? 0 : alignment === 'middle' ? (scene.canvas.height - element.height) / 2 : alignment === 'bottom' ? scene.canvas.height - element.height : element.y
    updateElement(selectedElementId, { x: Math.round(x), y: Math.round(y) })
  }

  const reorderSelected = (direction: -1 | 1) => {
    if (!scene || selectedElementId == null) return
    updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => {
      if (index !== selectedLayerIndex) return layer
      const elements = layer.elements.slice()
      const from = elements.findIndex((element) => element.id === selectedElementId)
      const to = Math.max(0, Math.min(elements.length - 1, from + direction))
      if (from < 0 || from === to) return layer
      const [element] = elements.splice(from, 1)
      elements.splice(to, 0, element)
      return { ...layer, elements }
    }) }))
  }

  const saveAsTemplate = async () => {
    if (!scene || !projectId) return
    const name = window.prompt('Template name', scene.title || 'New Template')
    if (!name?.trim()) return
    setBusy(true)
    try {
      const template = await presentationService.saveTemplate(projectId, name.trim(), scene)
      const keyedTemplate = withTemplateElementKeys(template.scene)
      const linkedScene: PresentationScene = {
        ...scene,
        projectId,
        cueId: selectedCueId,
        metadata: { ...scene.metadata, templateId: template.id },
        layers: scene.layers.map((layer, layerIndex) => ({
          ...layer,
          elements: layer.elements.map((element, elementIndex) => {
            const templateKey = keyedTemplate.layers[layerIndex]?.elements[elementIndex]?.content.templateKey
            return typeof templateKey === 'string' ? { ...element, content: { ...element.content, templateKey } } : element
          }),
        })),
      }
      const saved = await presentationService.saveScene(linkedScene)
      replaceScene(saved)
      setSelectedSceneId(saved.id ?? null)
      setSelectedElementId(null)
      setSelectedElementIds([])
      await refreshScenes()
      setStatus(`Template “${name.trim()}” saved and linked to this slide`)
    } catch (error) { setStatus(`Template save failed: ${String(error)}`) }
    finally { setBusy(false) }
  }

  const beginTemplateUpdate = async () => {
    if (!scene || !projectId) return
    const templateId = Number(scene.metadata?.templateId)
    const template = templates.find((item) => item.id === templateId)
    if (!Number.isSafeInteger(templateId) || templateId < 1 || !template) return
    setBusy(true)
    try {
      const savedSource = await presentationService.saveScene({ ...scene, projectId, cueId: selectedCueId })
      replaceScene(savedSource)
      setSelectedSceneId(savedSource.id ?? null)
      setSelectedElementId(null)
      setSelectedElementIds([])
      setSelectedLayerIndex(0)
      const dependents = await presentationService.listTemplateDependents(projectId, templateId)
      setTemplateUpdateReview({
        templateId,
        templateName: template.name,
        scene: savedSource,
        dependents,
        selectedIds: dependents.map((item) => item.id),
      })
      setStatus(`Choose which ${dependents.length} linked slide(s) receive the template update`)
    } catch (error) {
      setStatus(`Could not load template dependents: ${String(error)}`)
    } finally { setBusy(false) }
  }

  const confirmTemplateUpdate = async (selectedIds: number[]) => {
    if (!templateUpdateReview || !projectId) return
    const review = templateUpdateReview
    setBusy(true)
    try {
      const result = await presentationService.updateTemplate(projectId, review.templateId, review.scene, selectedIds)
      setTemplates((current) => current.map((item) => item.id === result.template.id ? result.template : item))
      await refreshScenes()
      if (selectedSceneId != null && selectedIds.includes(selectedSceneId)) {
        const refreshedScene = await presentationService.getScene(selectedSceneId)
        replaceScene(refreshedScene)
        setSelectedElementId(null)
        setSelectedElementIds([])
        setSelectedLayerIndex(0)
      }
      setTemplateUpdateReview(null)
      setStatus(`Updated “${result.template.name}” and applied its design to ${result.updatedScenes.length} selected slide(s)`)
    } catch (error) {
      setStatus(`Template update failed: ${String(error)}`)
    } finally { setBusy(false) }
  }

  const applyTemplate = (templateId: number) => {
    const template = templates.find((item) => item.id === templateId)
    if (!template || !scene) return
    const result = repairTemplateLink(scene, template)
    updateScene(() => ({ ...result.scene, cueId: selectedCueId }))
    setSelectedElementId(null)
    setSelectedElementIds([])
    setSelectedLayerIndex(0)
    setStatus(`Linked “${template.name}”: ${result.matched} matched, ${result.added} added, ${result.preserved} existing elements preserved. Save to keep the repair.`)
  }

  const addOverlayComposition = () => {
    if (!scene) return
    const groupId = `overlay-${Date.now()}`
    const id = Math.max(0, ...scene.layers.flatMap((layer) => layer.elements.map((element) => element.id || 0))) + 1
    const base = { groupId, rotation: 0, visible: true, locked: false, opacity: 1 }
    const elements: PresentationElement[] = [
      { ...base, id, type: 'shape', name: 'Overlay background', x: 120, y: 820, width: 1680, height: 150, content: { fillType: 'solid', fillColor: '#111827dd', borderRadius: 18 } },
      { ...base, id: id + 1, type: 'overlay', name: 'Overlay title', x: 155, y: 830, width: 1100, height: 70, content: { text: 'Overlay title', color: '#ffffff', fontSize: 50, align: 'left', fontWeight: 700 } },
      { ...base, id: id + 2, type: 'text', name: 'Overlay subtitle', x: 155, y: 900, width: 1100, height: 45, content: { text: 'Add supporting text', color: '#dbe5ff', fontSize: 28, align: 'left', fontWeight: 400 } },
      { ...base, id: id + 3, type: 'image', name: 'Overlay image', x: 1400, y: 840, width: 340, height: 110, content: { src: '', fit: 'contain' } },
    ]
    updateScene((current) => ({ ...current, layers: [...current.layers, { name: 'Overlay composition', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements }] }))
    setSelectedLayerIndex(scene.layers.length); setSelectedElementId(id + 1); setSelectedElementIds([id + 1]); setStatus('Overlay composition added; select each element to edit it independently.')
  }

  const chooseMedia = async () => {
    if (!selectedElement) return
    try {
      if (!window.worship?.dialog?.openFiles) { const files = await pickBrowserMedia(selectedElement.type === 'image' ? 'image/*' : selectedElement.type === 'audio' ? 'audio/*' : 'video/*', false); if (!files.length) return; const [asset] = await browserMedia.importFiles(files); if (asset) { updateElementContents(selectedElement.id!, { src: asset.path }); updateElement(selectedElement.id!, { name: asset.name }) } return }
      const ext = selectedElement.type === 'image' ? ['png', 'jpg', 'jpeg', 'webp', 'gif'] : selectedElement.type === 'audio' ? ['mp3', 'wav', 'ogg', 'm4a'] : ['mp4', 'mov', 'webm', 'mkv', 'avi']
      const paths: string[] = await window.worship.dialog.openFiles({ title: `Choose ${selectedElement.type}`, filters: [{ name: `${selectedElement.type} files`, extensions: ext }], multiSelections: false })
      if (paths?.[0]) updateElementContent(selectedElement.id!, 'src', paths[0])
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
  }

  const chooseFillImage = async () => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    try {
      if (!window.worship?.dialog?.openFiles) { const files = await pickBrowserMedia('image/*', false); if (!files.length) return; const [asset] = await browserMedia.importFiles(files); if (asset) updateElementContents(selectedElement.id!, { fillType: 'image', fillImagePath: asset.path }); return }
      const paths: string[] = await window.worship.dialog.openFiles({ title: 'Choose shape fill image', filters: [{ name: 'Image files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] }], multiSelections: false })
      if (paths?.[0]) updateElementContents(selectedElement.id!, { fillType: 'image', fillImagePath: paths[0] })
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
  }

  const chooseBackground = async () => {
    if (!scene) return
    try {
      if (!window.worship?.dialog?.openFiles) { const files = await pickBrowserMedia('image/*,video/*', false); if (!files.length) return; const [asset] = await browserMedia.importFiles(files); if (asset) updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: asset.path, backgroundType: asset.type } })); return }
      const paths = await window.worship.dialog.openFiles({ title: 'Choose slide background', filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp4', 'webm', 'mov', 'm4v'] }] })
      if (paths?.[0]) updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: paths[0], backgroundType: presentationMediaType(paths[0]) } }))
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
  }

  const changeShapeFillMode = (fillType: string) => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const patch: Record<string, unknown> = { fillType }
    if (fillType === 'linear' || fillType === 'radial') patch.fillStops = presentationGradientStops(selectedElement.content)
    updateElementContents(selectedElement.id!, patch)
  }

  const updateGradientStop = (index: number, patch: Partial<PresentationGradientStop>) => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const stops = presentationGradientStops(selectedElement.content).map((stop, stopIndex) => stopIndex === index ? { ...stop, ...patch } : stop)
    updateElementContents(selectedElement.id!, { fillType: shapeFillMode(selectedElement), fillStops: stops })
  }

  const addGradientStop = () => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const stops = presentationGradientStops(selectedElement.content)
    if (stops.length >= 8) return
    let leftIndex = 0
    let largestGap = -1
    for (let index = 0; index < stops.length - 1; index += 1) {
      const gap = stops[index + 1].position - stops[index].position
      if (gap > largestGap) { largestGap = gap; leftIndex = index }
    }
    const left = stops[leftIndex]
    const right = stops[leftIndex + 1]
    const nextStop = { color: left.color, position: Math.round((left.position + right.position) / 2) }
    const nextStops = [...stops, nextStop].sort((first, second) => first.position - second.position)
    updateElementContents(selectedElement.id!, { fillType: shapeFillMode(selectedElement), fillStops: nextStops })
  }

  const removeGradientStop = (index: number) => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const stops = presentationGradientStops(selectedElement.content)
    if (stops.length <= 2) return
    updateElementContents(selectedElement.id!, { fillType: shapeFillMode(selectedElement), fillStops: stops.filter((_stop, stopIndex) => stopIndex !== index) })
  }

  const updateFillLayer = (index: number, patch: Partial<PresentationFillLayer>) => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const layers = presentationFillLayers(selectedElement.content).map((layer, layerIndex) => layerIndex === index ? { ...layer, ...patch } : layer)
    updateElementContents(selectedElement.id!, { fillLayers: layers })
  }

  const addFillLayer = () => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const layers = presentationFillLayers(selectedElement.content)
    if (layers.length >= 4) return
    const nextLayer: PresentationFillLayer = { kind: 'linear', color: '#ffffff', secondColor: '#536dfe', angle: 135, opacity: 0.25, blendMode: 'screen' }
    updateElementContents(selectedElement.id!, { fillLayers: [...layers, nextLayer] })
  }

  const removeFillLayer = (index: number) => {
    if (!selectedElement || selectedElement.type !== 'shape') return
    const layers = presentationFillLayers(selectedElement.content)
    updateElementContents(selectedElement.id!, { fillLayers: layers.filter((_layer, layerIndex) => layerIndex !== index) })
  }

  const effectChain = selectedElement ? normalizeEffectChain(selectedElement.content.effectChain) : []
  const changeEffectChain = (chain: EffectStep[]) => { if (selectedElement?.id != null) updateElementContent(selectedElement.id, 'effectChain', chain) }
  const addEffect = () => { if (effectChain.length < 12) changeEffectChain([...effectChain, { type: 'brightness', value: 100 }]) }
  const moveEffect = (index: number, direction: number) => { const target = index + direction; if (target < 0 || target >= effectChain.length) return; const next = [...effectChain]; [next[index], next[target]] = [next[target], next[index]]; changeEffectChain(next) }
  const importLut = async (file?: File) => {
    if (!file || selectedElement?.id == null) return
    if (!/\.cube$/i.test(file.name)) { setStatus('Choose a .cube 3D LUT file.'); return }
    if (file.size > 4 * 1024 * 1024) { setStatus('3D LUT files must be 4 MB or smaller.'); return }
    try {
      const text = typeof file.text === 'function' ? await file.text() : await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = () => reject(reader.error); reader.readAsText(file) })
      const lut = parseCubeLut(text)
      updateElementContents(selectedElement.id, { lut: { ...lut, title: lut.title || file.name }, lutStrength: 100 })
      setStatus(`Imported 3D LUT ${lut.title || file.name} (${lut.size}³).`)
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)) }
  }

  const getElementStyle = (element: PresentationElement): React.CSSProperties => {
    const style: React.CSSProperties = {
      position: 'absolute',
      left: `${element.x / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}%`,
      top: `${element.y / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}%`,
      width: `${element.width / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}%`,
      height: `${element.height / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}%`,
      transform: `rotate(${element.rotation}deg)`,
      opacity: element.opacity,
      overflow: 'hidden',
      clipPath: presentationMaskClipPath(element.content.mask, element.content),
      filter: presentationElementFilter(element.content),
      cursor: element.locked ? 'default' : 'move',
      border: element.id === selectedElementId ? '2px solid #9aaaff' : '1px solid transparent',
      boxSizing: 'border-box',
      touchAction: 'none',
    }
    if (['text', 'scripture', 'timer', 'overlay'].includes(element.type)) {
      style.color = readString(element, 'color', '#ffffff')
      style.fontFamily = readString(element, 'fontFamily', 'Manrope')
      style.fontSize = `${readNumber(element, 'fontSize', element.type === 'timer' ? 112 : 72) / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}cqh`
      style.fontWeight = readNumber(element, 'fontWeight', 700)
      style.textAlign = readString(element, 'align', 'center') as React.CSSProperties['textAlign']
      style.display = 'flex'
      style.alignItems = 'center'
      style.justifyContent = style.textAlign === 'left' ? 'flex-start' : style.textAlign === 'right' ? 'flex-end' : 'center'
      style.textShadow = '0 2px 8px rgba(0,0,0,.55)'
      style.whiteSpace = 'pre-wrap'
      style.lineHeight = 1.18
    }
    if (element.type === 'shape') style.borderRadius = `${readNumber(element, 'borderRadius', 16) / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}cqw`
    return style
  }

  return (
    <div className="scene-designer">
      <div className="scene-designer-toolbar">
        <div className="scene-designer-heading">
          <span className="panel-eyebrow">SLIDE DESIGNER</span>
          <h2>Canvas &amp; layers</h2>
        </div>
        <div className="scene-designer-controls">
          <select aria-label="Saved slides" value={selectedSceneId ?? ''} onChange={(event) => setSelectedSceneId(event.target.value ? Number(event.target.value) : null)} disabled={!projectId && !browserDrafts}>
            <option value="">Choose a saved slide</option>
            {scenes.map((item) => <option key={item.id} value={item.id}>{item.title || `Slide ${item.id}`}</option>)}
          </select>
          <button className="soft-button" onClick={() => { void autoLabelCueSlides() }} disabled={selectedCueId == null || busy} title="Generate titles from visible text or media for untitled slides linked to the selected cue">Auto-label cue slides</button>
          <button className="soft-button" onClick={() => importRef.current?.click()} disabled={busy || (!projectId && !browserDrafts)}>Import PDF / PowerPoint</button>
          <input ref={importRef} type="file" accept=".pdf,.pptx" hidden onChange={(event) => { void importSlideFile(event.target.files?.[0]) }} />
          <button className="soft-button" onClick={startNewScene} disabled={!projectId && !browserDrafts}><AppIcon name="plus" size={14} /> New Slide</button>
          <button className="soft-button" disabled={!scene} onClick={addOverlayComposition}>Add overlay composition</button>
          <button className="soft-button" onClick={undoScene} disabled={!scene || !undoStack.length || busy} title="Undo unsaved slide edit · Ctrl+Z">Undo scene</button>
          <button className="soft-button" onClick={redoScene} disabled={!scene || !redoStack.length || busy} title="Redo unsaved slide edit · Ctrl+Y">Redo scene</button>
          <button className="soft-button" onClick={() => void applyProjectHistory('undo')} disabled={!projectHistory.canUndo || busy || hasUnsavedSceneChanges} title={hasUnsavedSceneChanges ? 'Save or discard the current slide edit first' : projectHistory.undoLabel ? `Undo saved project change: ${projectHistory.undoLabel}` : 'Undo last saved project change'}>Undo saved</button>
          <button className="soft-button" onClick={() => void applyProjectHistory('redo')} disabled={!projectHistory.canRedo || busy || hasUnsavedSceneChanges} title={hasUnsavedSceneChanges ? 'Save or discard the current slide edit first' : projectHistory.redoLabel ? `Redo saved project change: ${projectHistory.redoLabel}` : 'Redo last saved project change'}>Redo saved</button>
          <label className="scene-video-duration">Video seconds<input aria-label="Video duration seconds" type="number" min={1} max={300} value={videoDuration} disabled={exportingVideo} onChange={(event) => setVideoDuration(Number(event.target.value))} /></label><button className="soft-button" onClick={() => { void exportVideo() }} disabled={!scene || busy || exportingVideo || !sceneVideoSupported()} title="Render visible slide text, shapes, images and video as silent WebM/MP4; duration is 1–300 seconds">Export video</button>{exportingVideo && <button className="soft-button danger" onClick={() => videoExportRef.current?.abort()}>Cancel video export</button>}
          <button className="soft-button" onClick={() => { void save() }} disabled={!scene || busy}><AppIcon name="check" size={14} /> {busy ? 'Working…' : 'Save'}</button>
          <button className="soft-button" onClick={() => { void saveAsTemplate() }} disabled={!scene || busy || !projectId} title={!projectId ? 'Open a desktop project to save a reusable scene template' : undefined}>Save Template</button>
          {scene && templates.some((item) => item.id === Number(scene.metadata?.templateId)) && <button className="soft-button" onClick={() => { void beginTemplateUpdate() }} disabled={busy}>Update linked template</button>}
          <button className="soft-button" onClick={() => { if (scene) { onPreview?.({ ...scene, projectId: projectId || 0, cueId: selectedCueId }); setStatus('Sent to preview') } }} disabled={!scene || busy}><AppIcon name="eye" size={14} /> Preview</button>
          <button className="action-button live" onClick={() => { void sendLive() }} disabled={!scene || busy}><AppIcon name="send" size={14} /> Send Live</button>
        </div>
      </div>

      {!projectId && !browserDrafts ? <div className="scene-empty">Create or select a project before designing slides.</div> : !scene ? (
        <div className="scene-empty"><strong>Select a saved slide or create a new one.</strong><span>{browserDrafts ? 'Browser drafts are stored on this device. Desktop projects also support playlist linking and project history.' : 'Slides are stored with the active project and can be linked to a playlist cue.'}</span></div>
      ) : (
        <div className="scene-designer-grid">
          <aside className="scene-tool-panel">
            <div className="scene-panel-label">SLIDE</div>
            <div className="scene-title-controls"><label className="scene-field"><span>Title</span><input value={scene.title} onChange={(event) => updateScene((current) => ({ ...current, title: event.target.value }))} /></label><button className="soft-button" onClick={autoLabelSlide} disabled={busy || !sceneAutoLabel(scene)} title="Name this slide from its visible text or media">Auto label</button></div>
            <label className="scene-field"><span>Playlist cue</span>
              <select value={selectedCueId ?? ''} onChange={(event) => setSelectedCueId(event.target.value ? Number(event.target.value) : null)}>
                <option value="">No cue</option>
                {cues.map((cue) => <option key={cue.id} value={cue.id}>{cue.title}</option>)}
              </select>
            </label>
            <label className="scene-field"><span>Background color or CSS gradient</span><input value={String(scene.theme?.bg || '#101a2b')} onChange={(event) => updateScene((current) => ({ ...current, theme: { ...current.theme, bg: event.target.value } }))} placeholder="#101a2b or linear-gradient(...)" /></label>
            <label className="scene-field"><span>Background image or video</span><input aria-label="Slide background path" value={String(scene.theme?.backgroundImage || '').startsWith('data:') ? 'Imported browser media' : String(scene.theme?.backgroundImage || '')} readOnly={String(scene.theme?.backgroundImage || '').startsWith('data:')} onChange={(event) => updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: event.target.value, backgroundType: presentationMediaType(event.target.value) } }))} placeholder="File path or URL" /></label><button className="soft-button" onClick={() => { void chooseBackground() }}>Choose background…</button>
            <label className="scene-field"><span>Reusable template</span>
              <select aria-label="Reusable template" value="" disabled={!templates.length} title={!projectId ? 'Reusable scene templates require a desktop project' : undefined} onChange={(event) => event.target.value && applyTemplate(Number(event.target.value))}>
                <option value="">{scene.metadata?.templateId ? 'Repair / change template link…' : 'Link or repair template…'}</option>
                {templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {projectId && (!scene.metadata?.templateId || !templates.some((item) => item.id === Number(scene.metadata?.templateId))) && <small className="scene-status">{scene.metadata?.templateId ? 'The linked template is missing. Choose a replacement to preserve slide content.' : 'This slide has no template link. Choose a template to repair it without losing slide text or media.'}</small>}
            <label className="scene-field"><span>Transition</span>
              <select value={scene.transition?.type || 'cut'} onChange={(event) => updateScene((current) => ({ ...current, transition: { ...current.transition, type: event.target.value, durationMs: current.transition?.durationMs ?? 350 } }))}>
                <option value="cut">Cut</option><option value="fade">Fade</option><option value="dissolve">Dissolve</option><option value="slide">Slide</option>
              </select>
            </label>
            {scene.transition?.type !== 'cut' && <label className="scene-field"><span>Transition · {scene.transition?.durationMs ?? 350} ms</span><input type="range" min={100} max={3000} step={50} value={scene.transition?.durationMs ?? 350} onChange={(event) => updateScene((current) => ({ ...current, transition: { ...current.transition, type: current.transition?.type || 'fade', durationMs: Number(event.target.value) } }))} /></label>}
            <div className="scene-panel-label scene-panel-spaced">ADD ELEMENT</div>
            <div className="scene-add-grid">
              {ELEMENT_TYPES.map(({ type, label }) => <button key={type} className="soft-button" onClick={() => addElement(type)}>{label}</button>)}
              <button className="soft-button scene-add-layer" onClick={addLayer}>+ Layer</button>
            </div>
            <div className="scene-panel-label scene-panel-spaced">LAYERS</div>
            <div className="scene-layer-list">
              {scene.layers.map((layer, index) => <div key={layer.id ?? index} className={`scene-layer-item ${selectedLayerIndex === index ? 'active' : ''}`}>
                <button className="scene-layer-select" onClick={() => { setSelectedLayerIndex(index); setSelectedElementId(null); setSelectedElementIds([]) }}><span>{layer.name}</span><small>{layer.elements.length}</small></button>
                <button className="scene-layer-toggle" title={layer.visible ? 'Hide layer' : 'Show layer'} aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name} layer`} onClick={() => updateLayer(index, { visible: !layer.visible })}>{layer.visible ? '◉' : '○'}</button>
                <button className="scene-layer-toggle" title={layer.locked ? 'Unlock layer' : 'Lock layer'} aria-label={`${layer.locked ? 'Unlock' : 'Lock'} ${layer.name} layer`} onClick={() => updateLayer(index, { locked: !layer.locked })}>{layer.locked ? '🔒' : '↔'}</button>
                <button className="scene-layer-toggle" title="Move layer up" aria-label={`Move ${layer.name} layer up`} disabled={index === 0} onClick={() => moveLayer(index, index - 1)}>↑</button>
                <button className="scene-layer-toggle" title="Move layer down" aria-label={`Move ${layer.name} layer down`} disabled={index === scene.layers.length - 1} onClick={() => moveLayer(index, index + 1)}>↓</button>
              </div>)}
            </div>
            <div className="scene-panel-label scene-panel-spaced">ELEMENTS · KEYBOARD NAVIGATION</div>
            <div className="scene-element-list" aria-label="Slide elements">{scene.layers[selectedLayerIndex]?.elements.map((element, index) => <button key={element.id ?? index} className={`scene-element-select ${selectedElementIds.includes(element.id ?? -1) ? 'active' : ''}`} aria-pressed={selectedElementIds.includes(element.id ?? -1)} onClick={() => selectElement(element, false)}>{element.name || element.type}{!element.visible ? ' · hidden' : ''}</button>)}</div>
          </aside>

          <section className="scene-canvas-stage">
            <div className="scene-canvas-toolbar"><span>{scene.canvas.width} × {scene.canvas.height}</span><span>All visible layers · Editing {scene.layers[selectedLayerIndex]?.name || 'Layer'}</span></div>
            <div
              ref={canvasRef}
              className="scene-canvas"
              role="group" aria-label="Slide canvas"
              style={{ background: String(scene.theme?.bg || '#101a2b') }}
              onPointerMove={moveElement}
              onPointerUp={finishElementGesture}
              onPointerCancel={cancelElementGesture}
            >
              <PresentationBackground source={String(scene.theme?.backgroundImage || '')} type={scene.theme?.backgroundType} gradient={typeof scene.theme?.gradient === 'string' ? scene.theme.gradient : undefined} opacity={typeof scene.theme?.opacity === 'number' ? scene.theme.opacity : 100} blur={typeof scene.theme?.blur === 'number' ? scene.theme.blur : 0} poster={typeof scene.theme?.poster === 'string' ? scene.theme.poster : undefined} />
              {scene.layers.map((layer, layerIndex) => layer.visible ? <div key={layer.id ?? layerIndex} data-testid={`scene-layer-${layerIndex}`} role="group" aria-label={`${layer.name} layer`} style={{ position: 'absolute', inset: 0, opacity: layer.opacity, mixBlendMode: layer.blendMode as React.CSSProperties['mixBlendMode'], pointerEvents: 'none' }}>
                {layer.elements.filter((element) => element.visible).map((element, index) => <div
                  key={element.id ?? index}
                  data-element-type={element.type}
                  tabIndex={0} role="group" aria-label={`${element.name || element.type}, ${element.type} element`} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                  onKeyDown={(event) => handleElementKey(event, element, layerIndex)}
                  style={{ ...getElementStyle(element), pointerEvents: 'auto', border: element.id === selectedElementId && layerIndex === selectedLayerIndex ? '2px solid #9aaaff' : '1px solid transparent' }}
                  onPointerDown={(event) => {
                    if (layerIndex !== selectedLayerIndex) { setSelectedLayerIndex(layerIndex); setSelectedElementId(element.id ?? null); setSelectedElementIds(element.id == null ? [] : [element.id]) }
                    if (event.shiftKey && layerIndex === selectedLayerIndex) { selectElement(element, true); return }
                    if (!selectedElementIds.includes(element.id ?? -1)) selectElement(element, false)
                    beginElementGesture(event, element, 'move', layerIndex)
                  }}
                >
                  {element.type === 'image' && readString(element, 'src')
                    ? <LutImage source={presentationAssetUrl(readString(element, 'src')) || ''} alt="" style={{ width: '100%', height: '100%', objectFit: readString(element, 'fit', 'cover') as any, pointerEvents: 'none' }} lut={element.content.lut} strength={readNumber(element, 'lutStrength', 100)} />
                    : element.type === 'video' && readString(element, 'src')
                      ? <SceneVideoElement element={element} style={{ width: '100%', height: '100%', pointerEvents: 'none' }} />
                      : element.type === 'audio'
                        ? <span>Audio: {readString(element, 'src') ? presentationAssetName(readString(element, 'src')) : 'Choose a track'}</span>
                      : element.type === 'shape'
                        ? <SceneShapeFill content={element.content} />
                        : <span><DynamicText value={readText(element)} /></span>}
                  {element.id === selectedElementId && layerIndex === selectedLayerIndex && !element.locked && !layer.locked && <button type="button" className="scene-resize-handle" aria-label="Resize element" onPointerDown={(event) => beginElementGesture(event, element, 'resize', layerIndex)} />}
                </div>)}
              </div> : null)}
              {!scene.layers.some((layer) => layer.visible && layer.elements.length) && <div className="scene-canvas-hint">Add an element, then drag it into place.</div>}
            </div>
          </section>

          <aside className="scene-inspector-panel">
            <div className="scene-panel-label">INSPECTOR</div>
            {!selectedElement ? <div className="scene-inspector-empty">Select an element on the canvas to edit its content and position.</div> : <>
              <strong className="scene-inspector-title">{selectedElement.name || selectedElement.type}</strong>
              {['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && <label className="scene-field"><span>Text</span><textarea value={readText(selectedElement)} onChange={(event) => updateElementContent(selectedElement.id!, 'text', event.target.value)} rows={6} placeholder="Use {{clock}}, {{date}} or {{datetime}} for live values" /></label>}
              {(selectedElement.type === 'image' || selectedElement.type === 'video' || selectedElement.type === 'audio') && <label className="scene-field"><span>Media path or URL</span><input value={readString(selectedElement, 'src').startsWith('data:') ? 'Imported browser media' : readString(selectedElement, 'src')} readOnly={readString(selectedElement, 'src').startsWith('data:')} onChange={(event) => updateElementContent(selectedElement.id!, 'src', event.target.value)} placeholder="Choose or paste media path" /></label>}
              {['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && <label className="scene-field"><span>Text color</span><input type="color" value={readString(selectedElement, 'color', '#ffffff')} onChange={(event) => updateElementContent(selectedElement.id!, 'color', event.target.value)} /></label>}
              {['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && <>
                <label className="scene-field"><span>Font</span><input value={readString(selectedElement, 'fontFamily', 'Manrope')} onChange={(event) => updateElementContent(selectedElement.id!, 'fontFamily', event.target.value)} /></label>
                <label className="scene-field"><span>Font size · {readNumber(selectedElement, 'fontSize', 72)} px</span><input type="range" min={12} max={300} value={readNumber(selectedElement, 'fontSize', 72)} onChange={(event) => updateElementContent(selectedElement.id!, 'fontSize', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Text alignment</span><select value={readString(selectedElement, 'align', 'center')} onChange={(event) => updateElementContent(selectedElement.id!, 'align', event.target.value)}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
              </>}
              {selectedElement.type === 'shape' && <>
                <label className="scene-field"><span>Fill type</span><select value={shapeFillMode(selectedElement)} onChange={(event) => changeShapeFillMode(event.target.value)}><option value="solid">Solid color</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option><option value="image">Image / pattern</option><option value="custom">Custom CSS fill</option></select></label>
                {shapeFillMode(selectedElement) === 'solid' && <label className="scene-field"><span>Fill color</span><input type="color" value={shapeFillHex(selectedElement, 'fillColor', '#536dfe')} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'solid', fillColor: event.target.value })} /></label>}
                {(shapeFillMode(selectedElement) === 'linear' || shapeFillMode(selectedElement) === 'radial') && <>
                  <div className="scene-fill-stops">
                    {presentationGradientStops(selectedElement.content).map((stop, stopIndex, stops) => <div key={`fill-stop-${stopIndex}`} className="scene-fill-stop">
                      <label className="scene-field"><span>Stop {stopIndex + 1} color</span><input type="color" value={stop.color} onChange={(event) => updateGradientStop(stopIndex, { color: event.target.value })} /></label>
                      <label className="scene-field"><span>Position · {Math.round(stop.position)}%</span><input type="range" min={0} max={100} value={Math.round(stop.position)} onChange={(event) => updateGradientStop(stopIndex, { position: Number(event.target.value) })} /></label>
                      <button className="text-button danger" disabled={stops.length <= 2} aria-label={`Remove gradient stop ${stopIndex + 1}`} onClick={() => removeGradientStop(stopIndex)}>Remove stop</button>
                    </div>)}
                    <button className="soft-button" disabled={presentationGradientStops(selectedElement.content).length >= 8} onClick={addGradientStop}>Add gradient stop</button>
                  </div>
                  {shapeFillMode(selectedElement) === 'linear' && <label className="scene-field"><span>Gradient angle · {readEffectValue(selectedElement, 'fillAngle', 135, 0, 360)}°</span><input type="range" min={0} max={360} step={5} value={readEffectValue(selectedElement, 'fillAngle', 135, 0, 360)} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'linear', fillAngle: Number(event.target.value) })} /></label>}
                </>}
                {shapeFillMode(selectedElement) === 'image' && <>
                  <label className="scene-field"><span>Fill image path or URL</span><input value={readString(selectedElement, 'fillImagePath')} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'image', fillImagePath: event.target.value })} placeholder="Choose or paste an image path" /></label>
                  <button className="soft-button" onClick={() => { void chooseFillImage() }}>Browse fill image…</button>
                  <label className="scene-field"><span>Image fit</span><select value={readString(selectedElement, 'fillImageFit', 'cover')} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'image', fillImageFit: event.target.value })}><option value="cover">Cover shape</option><option value="contain">Fit inside shape</option><option value="tile">Tile as pattern</option></select></label>
                  <label className="scene-field"><span>Missing-image fallback</span><input type="color" value={shapeFillHex(selectedElement, 'fillColor', '#101a2b')} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'image', fillColor: event.target.value })} /></label>
                </>}
                {shapeFillMode(selectedElement) === 'custom' && <label className="scene-field"><span>CSS fill</span><input value={readString(selectedElement, 'fill', '#536dfe')} onChange={(event) => updateElementContents(selectedElement.id!, { fillType: 'custom', fill: event.target.value })} placeholder="CSS color or gradient" /></label>}
                <label className="scene-field"><span>Fill animation</span><select value={readString(selectedElement, 'fillAnimation', 'none')} onChange={(event) => updateElementContents(selectedElement.id!, { fillAnimation: event.target.value })}><option value="none">None</option><option value="drift">Slow light sweep</option><option value="pulse">Breathing brightness</option><option value="hue">Hue cycle</option></select></label>
                {readString(selectedElement, 'fillAnimation', 'none') !== 'none' && <label className="scene-field"><span>Cycle duration · {readEffectValue(selectedElement, 'fillAnimationDuration', 12, 2, 60)} s</span><input type="range" min={2} max={60} step={1} value={readEffectValue(selectedElement, 'fillAnimationDuration', 12, 2, 60)} onChange={(event) => updateElementContents(selectedElement.id!, { fillAnimationDuration: Number(event.target.value) })} /></label>}
                <div className="scene-panel-label scene-panel-spaced">FILL LAYERS · {presentationFillLayers(selectedElement.content).length}/4</div>
                <small className="scene-fill-layer-help">Overlay solid or gradient fills above this shape’s base fill.</small>
                {presentationFillLayers(selectedElement.content).map((layer, layerIndex) => <div key={`shape-fill-layer-${layerIndex}`} className="scene-fill-layer-card">
                  <div className="scene-fill-layer-heading"><strong>Overlay {layerIndex + 1}</strong><button className="text-button danger" aria-label={`Remove fill layer ${layerIndex + 1}`} onClick={() => removeFillLayer(layerIndex)}>Remove</button></div>
                  <label className="scene-field"><span>Layer type</span><select value={layer.kind} onChange={(event) => updateFillLayer(layerIndex, { kind: event.target.value as PresentationFillLayer['kind'] })}><option value="solid">Solid</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option></select></label>
                  <label className="scene-field"><span>Color</span><input type="color" value={layer.color} onChange={(event) => updateFillLayer(layerIndex, { color: event.target.value })} /></label>
                  {layer.kind !== 'solid' && <>
                    <label className="scene-field"><span>Second color</span><input type="color" value={layer.secondColor} onChange={(event) => updateFillLayer(layerIndex, { secondColor: event.target.value })} /></label>
                    {layer.kind === 'linear' && <label className="scene-field"><span>Angle · {Math.round(layer.angle)}°</span><input type="range" min={0} max={360} step={5} value={Math.round(layer.angle)} onChange={(event) => updateFillLayer(layerIndex, { angle: Number(event.target.value) })} /></label>}
                  </>}
                  <label className="scene-field"><span>Opacity · {Math.round(layer.opacity * 100)}%</span><input type="range" min={0} max={100} value={Math.round(layer.opacity * 100)} onChange={(event) => updateFillLayer(layerIndex, { opacity: Number(event.target.value) / 100 })} /></label>
                  <label className="scene-field"><span>Blend mode</span><select value={layer.blendMode} onChange={(event) => updateFillLayer(layerIndex, { blendMode: event.target.value })}>{['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light'].map((mode) => <option key={mode} value={mode}>{mode.replace('-', ' ')}</option>)}</select></label>
                </div>)}
                <button className="soft-button" disabled={presentationFillLayers(selectedElement.content).length >= 4} onClick={addFillLayer}>Add fill layer</button>
              </>}
              {selectedElement.type !== 'audio' && <>
                <label className="scene-field"><span>Mask</span><select value={readString(selectedElement, 'mask', 'none')} onChange={(event) => updateElementContent(selectedElement.id!, 'mask', event.target.value)}><option value="none">None</option><option value="circle">Circle</option><option value="ellipse">Ellipse</option><option value="diamond">Diamond</option><option value="hexagon">Hexagon</option><option value="rounded">Rounded</option><option value="custom-polygon">Regular polygon</option></select></label>
                {readString(selectedElement, 'mask', 'none') === 'custom-polygon' && <>
                  <label className="scene-field"><span>Sides · {readEffectValue(selectedElement, 'maskSides', 6, 3, 12)}</span><input type="range" min={3} max={12} step={1} value={readEffectValue(selectedElement, 'maskSides', 6, 3, 12)} onChange={(event) => updateElementContent(selectedElement.id!, 'maskSides', Number(event.target.value))} /></label>
                  <label className="scene-field"><span>Rotation · {readEffectValue(selectedElement, 'maskRotation', 0, -180, 180)}°</span><input type="range" min={-180} max={180} step={5} value={readEffectValue(selectedElement, 'maskRotation', 0, -180, 180)} onChange={(event) => updateElementContent(selectedElement.id!, 'maskRotation', Number(event.target.value))} /></label>
                  <label className="scene-field"><span>Inset · {readEffectValue(selectedElement, 'maskInset', 0, 0, 45)}%</span><input type="range" min={0} max={45} step={1} value={readEffectValue(selectedElement, 'maskInset', 0, 0, 45)} onChange={(event) => updateElementContent(selectedElement.id!, 'maskInset', Number(event.target.value))} /></label>
                </>}
              </>}
              {selectedElement.type !== 'audio' && <>
                <div className="scene-panel-label scene-panel-spaced">RENDER EFFECTS</div>
                <label className="scene-field"><span>Brightness · {readEffectValue(selectedElement, 'brightness', 100, 0, 200)}%</span><input type="range" min={0} max={200} step={5} value={readEffectValue(selectedElement, 'brightness', 100, 0, 200)} onChange={(event) => updateElementContent(selectedElement.id!, 'brightness', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Contrast · {readEffectValue(selectedElement, 'contrast', 100, 0, 200)}%</span><input type="range" min={0} max={200} step={5} value={readEffectValue(selectedElement, 'contrast', 100, 0, 200)} onChange={(event) => updateElementContent(selectedElement.id!, 'contrast', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Saturation · {readEffectValue(selectedElement, 'saturation', 100, 0, 200)}%</span><input type="range" min={0} max={200} step={5} value={readEffectValue(selectedElement, 'saturation', 100, 0, 200)} onChange={(event) => updateElementContent(selectedElement.id!, 'saturation', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Hue · {readEffectValue(selectedElement, 'hue', 0, 0, 360)}°</span><input type="range" min={0} max={360} step={5} value={readEffectValue(selectedElement, 'hue', 0, 0, 360)} onChange={(event) => updateElementContent(selectedElement.id!, 'hue', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Blur · {readEffectValue(selectedElement, 'blur', 0, 0, 20)} px</span><input type="range" min={0} max={20} step={0.5} value={readEffectValue(selectedElement, 'blur', 0, 0, 20)} onChange={(event) => updateElementContent(selectedElement.id!, 'blur', Number(event.target.value))} /></label>
                <div className="scene-panel-label scene-panel-spaced">ORDERED EFFECT CHAIN</div>
                <small className="scene-fill-layer-help">Quick effects run first, followed by this chain in order. Each effect can be repeated.</small>
                {effectChain.map((step, index) => { const [min, max] = effectRange(step.type); return <div className="scene-effect-step" key={index}>
                  <label className="scene-field"><span>Effect {index + 1}</span><select aria-label={`Effect ${index + 1} type`} value={step.type} onChange={(event) => { const type = event.target.value as EffectType; changeEffectChain(effectChain.map((item, position) => position === index ? { type, value: effectRange(type)[2] } : item)) }}>{EFFECT_TYPES.map((type) => <option key={type} value={type}>{type === 'hue' ? 'Hue rotation' : type.charAt(0).toUpperCase() + type.slice(1)}</option>)}</select></label>
                  <label className="scene-field"><span>{step.type === 'hue' ? 'Degrees' : step.type === 'blur' ? 'Pixels' : 'Percent'} · {step.value}</span><input aria-label={`Effect ${index + 1} value`} type="range" min={min} max={max} step={step.type === 'blur' ? 0.5 : 1} value={step.value} onChange={(event) => changeEffectChain(effectChain.map((item, position) => position === index ? { ...item, value: Number(event.target.value) } : item))} /></label>
                  <div className="scene-effect-actions"><button className="text-button" aria-label={`Move effect ${index + 1} up`} disabled={index === 0} onClick={() => moveEffect(index, -1)}>↑</button><button className="text-button" aria-label={`Move effect ${index + 1} down`} disabled={index === effectChain.length - 1} onClick={() => moveEffect(index, 1)}>↓</button><button className="text-button danger" aria-label={`Remove effect ${index + 1}`} onClick={() => changeEffectChain(effectChain.filter((_item, position) => position !== index))}>Remove</button></div>
                </div> })}
                <button className="soft-button" disabled={effectChain.length >= 12} onClick={addEffect}>Add effect</button>
                <button className="soft-button" onClick={() => updateElementContents(selectedElement.id!, { brightness: 100, contrast: 100, saturation: 100, hue: 0, blur: 0, effectChain: [] })}>Reset render effects</button>
              </>}
              {(selectedElement.type === 'image' || selectedElement.type === 'video') && <>
                <div className="scene-panel-label scene-panel-spaced">3D LUT · MEDIA ONLY</div>
                <small className="scene-fill-layer-help">Applied before quick and ordered effects. Use a 3D .cube file (2–33); remote media must allow CORS.</small>
                <input ref={lutRef} type="file" accept=".cube" hidden aria-label="3D LUT file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void importLut(file) }} />
                <button className="soft-button" onClick={() => lutRef.current?.click()}>Import 3D LUT</button>
                {normalizeCubeLut(selectedElement.content.lut) && <>
                  <small className="scene-fill-layer-help">{normalizeCubeLut(selectedElement.content.lut)?.title || '3D LUT'} · {normalizeCubeLut(selectedElement.content.lut)?.size}³</small>
                  <label className="scene-field"><span>LUT strength · {readEffectValue(selectedElement, 'lutStrength', 100, 0, 100)}%</span><input aria-label="LUT strength" type="range" min={0} max={100} value={readEffectValue(selectedElement, 'lutStrength', 100, 0, 100)} onChange={(event) => updateElementContent(selectedElement.id!, 'lutStrength', Number(event.target.value))} /></label>
                  <button className="soft-button danger" onClick={() => updateElementContents(selectedElement.id!, { lut: null, lutStrength: 100 })}>Remove 3D LUT</button>
                </>}
              </>}
              {(selectedElement.type === 'image' || selectedElement.type === 'video' || selectedElement.type === 'audio') && <button className="soft-button" onClick={() => { void chooseMedia() }}>Browse media…</button>}
              {(selectedElement.type === 'image' || selectedElement.type === 'video') && <label className="scene-field"><span>Fit / crop</span><select value={readString(selectedElement, 'fit', 'cover')} onChange={(event) => updateElementContent(selectedElement.id!, 'fit', event.target.value)}><option value="cover">Fill frame</option><option value="contain">Fit inside</option><option value="fill">Stretch</option><option value="none">Original size</option></select></label>}
              {selectedElement.type === 'video' && <>
                <label className="scene-field"><span>Start marker · {readNumber(selectedElement, 'startAtSeconds', 0).toFixed(1)} s</span><input type="number" min={0} max={36000} step={0.1} value={readNumber(selectedElement, 'startAtSeconds', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'startAtSeconds', Number(event.target.value))} /></label>
                <label className="scene-field"><span>End marker · seconds (0 = clip end)</span><input type="number" min={0} max={36000} step={0.1} value={readNumber(selectedElement, 'endAtSeconds', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'endAtSeconds', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Playback speed · {readNumber(selectedElement, 'playbackRate', 1).toFixed(2)}×</span><input type="range" min={0.25} max={4} step={0.25} value={readNumber(selectedElement, 'playbackRate', 1)} onChange={(event) => updateElementContent(selectedElement.id!, 'playbackRate', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Video countdown</span><select value={readString(selectedElement, 'countdownMode', 'off')} onChange={(event) => updateElementContent(selectedElement.id!, 'countdownMode', event.target.value)}><option value="off">Hidden</option><option value="remaining">Show remaining time</option></select></label>
                {readString(selectedElement, 'countdownMode', 'off') === 'remaining' && <label className="scene-field"><span>Countdown position</span><select value={readString(selectedElement, 'countdownPosition', 'bottom-right')} onChange={(event) => updateElementContent(selectedElement.id!, 'countdownPosition', event.target.value)}><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></label>}
                <label className="scene-field"><span>Loop</span><select value={selectedElement.content.loop === false ? 'false' : 'true'} onChange={(event) => updateElementContent(selectedElement.id!, 'loop', event.target.value === 'true')}><option value="true">Loop clip</option><option value="false">Play once</option></select></label>
                <label className="scene-field"><span>Audio</span><select value={selectedElement.content.muted === false ? 'false' : 'true'} onChange={(event) => updateElementContent(selectedElement.id!, 'muted', event.target.value !== 'false')}><option value="true">Muted</option><option value="false">Play audio</option></select></label>
                <label className="scene-field"><span>Embedded audio bus</span><select value={readString(selectedElement, 'audioBus', 'program')} onChange={(event) => updateElementContent(selectedElement.id!, 'audioBus', event.target.value as AudioBus)}>{AUDIO_BUSES.map((bus) => <option key={bus} value={bus}>{bus.charAt(0).toUpperCase() + bus.slice(1)}</option>)}</select></label>
                <label className="scene-field"><span>Volume · {Math.round(readNumber(selectedElement, 'volume', 1) * 100)}%</span><input type="range" min={0} max={100} value={Math.round(readNumber(selectedElement, 'volume', 1) * 100)} onChange={(event) => updateElementContent(selectedElement.id!, 'volume', Number(event.target.value) / 100)} /></label>
                <label className="scene-field"><span>Fade in · {readNumber(selectedElement, 'fadeInMs', 0)} ms</span><input type="range" min={0} max={10000} step={250} value={readNumber(selectedElement, 'fadeInMs', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'fadeInMs', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Fade out · {readNumber(selectedElement, 'fadeOutMs', 0)} ms</span><input type="range" min={0} max={10000} step={250} value={readNumber(selectedElement, 'fadeOutMs', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'fadeOutMs', Number(event.target.value))} /></label>
              </>}
              {selectedElement.type === 'audio' && <>
                <label className="scene-field"><span>Slide-linked playback</span><select value={readString(selectedElement, 'slideTrigger', 'auto')} onChange={(event) => updateElementContent(selectedElement.id!, 'slideTrigger', event.target.value)}><option value="auto">Play when slide goes live</option><option value="manual">Manual / macro control</option><option value="pause">Pause when slide goes live</option></select></label>
                <label className="scene-field"><span>Loop</span><select value={selectedElement.content.loop === true ? 'true' : 'false'} onChange={(event) => updateElementContent(selectedElement.id!, 'loop', event.target.value === 'true')}><option value="false">Play once</option><option value="true">Loop track</option></select></label>
                <label className="scene-field"><span>Audio</span><select value={selectedElement.content.muted === true ? 'true' : 'false'} onChange={(event) => updateElementContent(selectedElement.id!, 'muted', event.target.value === 'true')}><option value="false">Play audio</option><option value="true">Muted</option></select></label>
                <label className="scene-field"><span>Audio bus</span><select value={readString(selectedElement, 'audioBus', 'program')} onChange={(event) => updateElementContent(selectedElement.id!, 'audioBus', event.target.value as AudioBus)}>{AUDIO_BUSES.map((bus) => <option key={bus} value={bus}>{bus.charAt(0).toUpperCase() + bus.slice(1)}</option>)}</select></label>
                <label className="scene-field"><span>Volume · {Math.round(readNumber(selectedElement, 'volume', 1) * 100)}%</span><input type="range" min={0} max={100} value={Math.round(readNumber(selectedElement, 'volume', 1) * 100)} onChange={(event) => updateElementContent(selectedElement.id!, 'volume', Number(event.target.value) / 100)} /></label>
                <label className="scene-field"><span>Fade in · {readNumber(selectedElement, 'fadeInMs', 0)} ms</span><input type="range" min={0} max={10000} step={250} value={readNumber(selectedElement, 'fadeInMs', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'fadeInMs', Number(event.target.value))} /></label>
                <label className="scene-field"><span>Fade out · {readNumber(selectedElement, 'fadeOutMs', 0)} ms</span><input type="range" min={0} max={10000} step={250} value={readNumber(selectedElement, 'fadeOutMs', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'fadeOutMs', Number(event.target.value))} /></label>
              </>}
              {selectedElement.type === 'shape' && <label className="scene-field"><span>Corner radius</span><input type="number" min={0} max={500} value={readNumber(selectedElement, 'borderRadius', 0)} onChange={(event) => updateElementContent(selectedElement.id!, 'borderRadius', Number(event.target.value))} /></label>}
              <div className="scene-inspector-grid">
                {(['x', 'y', 'width', 'height'] as const).map((key) => <label className="scene-field" key={key}><span>{key}</span><input type="number" min={0} value={selectedElement[key]} onChange={(event) => updateElement(selectedElement.id!, { [key]: Number(event.target.value) })} /></label>)}
              </div>
              <label className="scene-field"><span>Opacity · {Math.round(selectedElement.opacity * 100)}%</span><input type="range" min={0} max={100} value={Math.round(selectedElement.opacity * 100)} onChange={(event) => updateElement(selectedElement.id!, { opacity: Number(event.target.value) / 100 })} /></label>
              <label className="scene-field"><span>Rotation · {selectedElement.rotation}°</span><input type="range" min={-180} max={180} value={selectedElement.rotation} onChange={(event) => updateElement(selectedElement.id!, { rotation: Number(event.target.value) })} /></label>
              <div className="scene-inspector-actions"><button className="soft-button" onClick={() => reorderSelected(-1)}>Send backward</button><button className="soft-button" onClick={() => reorderSelected(1)}>Bring forward</button></div>
              <div className="scene-align-tools">{(['left', 'center', 'right', 'top', 'middle', 'bottom'] as const).map((alignment) => <button key={alignment} className="soft-button" title={`Align ${alignment}`} onClick={() => selectedElementIds.length > 1 ? alignSelected(alignment) : alignToCanvas(alignment)}>{alignment}</button>)}</div>
              <div className="scene-inspector-actions">
                <button className="soft-button" onClick={() => updateElement(selectedElement.id!, { visible: !selectedElement.visible })}>{selectedElement.visible ? 'Hide element' : 'Show element'}</button>
                <button className="soft-button" onClick={() => updateElement(selectedElement.id!, { locked: !selectedElement.locked })}>{selectedElement.locked ? 'Unlock' : 'Lock'}</button>
                <button className="soft-button" onClick={duplicateSelected}>Duplicate</button>
                <button className="soft-button" disabled={selectedElementIds.length < 2} onClick={groupSelected}>Group</button>
                <button className="soft-button" onClick={ungroupSelected}>Ungroup</button>
                <button className="soft-button danger" onClick={deleteSelectedElement}>Delete element</button>
              </div>
            </>}
            {scene && <details className="scene-action-panel"><summary>Slide actions</summary><p>Run actions when this slide is previewed, goes live, or is replaced. Audio elements can also be configured to play or pause when the slide goes live.</p>{ACTION_TRIGGERS.map((trigger) => <ActionEditor key={trigger} label={trigger === 'live' ? 'On live' : trigger === 'preview' ? 'On preview' : 'On end'} value={normalizeSlideActions(scene.metadata?.slideActions)[trigger]} layers={scene.layers.map((layer) => layer.name)} macros={macros} cues={cues} onChange={(actions) => updateScene((current) => ({ ...current, metadata: { ...current.metadata, slideActions: { ...normalizeSlideActions(current.metadata?.slideActions), [trigger]: actions } } }))} />)}</details>}
            <div className="scene-status" role="status" aria-live="polite">{status || 'Changes save to the current project.'}</div>
          </aside>
        </div>
      )}
      {templateUpdateReview && <div className="scene-modal-backdrop">
        <section className="scene-template-review" role="dialog" aria-modal="true" aria-labelledby="template-update-title">
          <div className="scene-template-review-heading">
            <div><span className="panel-eyebrow">TEMPLATE UPDATE</span><h3 id="template-update-title">{templateUpdateReview.templateName}</h3></div>
            <button className="soft-button" onClick={() => setTemplateUpdateReview(null)} disabled={busy}>Close</button>
          </div>
          <p>Choose linked slides to receive the new layout and style. Slide text, media paths, and notes stay with each slide. New template elements are added; removed template elements remain on linked slides.</p>
          <div className="scene-template-review-actions">
            <button className="soft-button" onClick={() => setTemplateUpdateReview((current) => current ? { ...current, selectedIds: current.dependents.map((item) => item.id) } : current)}>Select all</button>
            <button className="soft-button" onClick={() => setTemplateUpdateReview((current) => current ? { ...current, selectedIds: [] } : current)}>Clear selection</button>
            <span>{templateUpdateReview.selectedIds.length} of {templateUpdateReview.dependents.length} selected</span>
          </div>
          <div className="scene-template-dependent-list">
            {templateUpdateReview.dependents.map((dependent) => <label key={dependent.id}>
              <input
                type="checkbox"
                checked={templateUpdateReview.selectedIds.includes(dependent.id)}
                onChange={(event) => setTemplateUpdateReview((current) => {
                  if (!current) return current
                  const selectedIds = event.target.checked
                    ? [...current.selectedIds, dependent.id]
                    : current.selectedIds.filter((id) => id !== dependent.id)
                  return { ...current, selectedIds }
                })}
              />
              <span><strong>{dependent.title || `Slide ${dependent.id}`}</strong><small>{dependent.cueId == null ? 'Unlinked slide' : `Playlist cue ${dependent.cueId}`}</small></span>
            </label>)}
            {!templateUpdateReview.dependents.length && <div className="scene-template-review-empty">No saved slides currently use this template.</div>}
          </div>
          <div className="scene-template-review-footer">
            <button className="soft-button" onClick={() => setTemplateUpdateReview(null)} disabled={busy}>Cancel</button>
            <button className="soft-button" onClick={() => { void confirmTemplateUpdate([]) }} disabled={busy}>{busy ? 'Updating…' : 'Update template only'}</button>
            <button className="action-button live" onClick={() => { void confirmTemplateUpdate(templateUpdateReview.selectedIds) }} disabled={busy || templateUpdateReview.selectedIds.length === 0}>Apply to {templateUpdateReview.selectedIds.length} selected</button>
          </div>
        </section>
      </div>}
    </div>
  )
}
