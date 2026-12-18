import { PresentationScene } from './presentation'

export type QuickEditTarget = { key: string; label: string; name: string; text: string; kind: 'text' | 'source' | 'title' }

export function sceneQuickEditTargets(scene: PresentationScene | null): QuickEditTarget[] {
  if (!scene) return []
  const elements = scene.layers.flatMap((layer, layerIndex) => layer.elements.flatMap((element, elementIndex): QuickEditTarget[] => {
    const key = `${layerIndex}:${elementIndex}`
    const name = element.name?.trim() || (element.type === 'scripture' ? 'Scripture' : element.type === 'overlay' ? 'Overlay' : element.type === 'timer' ? 'Timer' : element.type.charAt(0).toUpperCase() + element.type.slice(1))
    const label = `${name} · ${layer.name || `Layer ${layerIndex + 1}`}`
    if (['text', 'scripture', 'overlay'].includes(element.type)) return [{ key, label, name, text: String(element.content.text ?? ''), kind: 'text' }]
    if (element.type === 'timer') return [{ key, label: `${label} · label`, name, text: String(element.content.label ?? ''), kind: 'text' }]
    if (['image', 'video', 'audio'].includes(element.type)) return [{ key, label: `${label} · source`, name, text: String(element.content.src ?? ''), kind: 'source' }]
    return []
  }))
  return [...elements, { key: 'title', label: 'Slide title', name: 'Slide title', text: scene.title, kind: 'title' }]
}

export function defaultQuickEditTarget(targets: QuickEditTarget[]): QuickEditTarget | undefined {
  return targets.find((target) => target.kind === 'text' && /lyrics|passage|body|content|text/i.test(target.name) && !/reference/i.test(target.name))
    || targets.find((target) => target.kind === 'text' && !/reference/i.test(target.name))
    || targets.find((target) => target.kind === 'text') || targets[0]
}

export function applySceneQuickEdit(scene: PresentationScene, value: string, targetKey?: string): PresentationScene | null {
  const targets = sceneQuickEditTargets(scene)
  const target = targets.find((item) => item.key === targetKey) || defaultQuickEditTarget(targets)
  if (!target) return null
  if (target.kind === 'title') {
    const title = value.trim().slice(0, 500)
    return title ? { ...scene, title } : null
  }
  const [layerIndex, elementIndex] = target.key.split(':').map(Number)
  const element = scene.layers[layerIndex]?.elements[elementIndex]
  if (!element) return null
  const field = target.kind === 'source' ? 'src' : element.type === 'timer' ? 'label' : 'text'
  return { ...scene, layers: scene.layers.map((layer, index) => index !== layerIndex ? layer : { ...layer, elements: layer.elements.map((item, itemIndex) => itemIndex !== elementIndex ? item : { ...item, content: { ...item.content, [field]: value } }) }) }
}
