import { PresentationElement, PresentationScene, PresentationTemplate, withTemplateElementKeys } from './presentation'

const normalize = (value: unknown) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ')
const contentKeys = ['text', 'src', 'label', 'path', 'url', 'image', 'reference']

export function repairTemplateLink(scene: PresentationScene, template: PresentationTemplate): { scene: PresentationScene; matched: number; added: number; preserved: number } {
  const keyed = withTemplateElementKeys(template.scene)
  const existing = scene.layers.flatMap((layer) => layer.elements)
  const templateElements = keyed.layers.flatMap((layer) => layer.elements)
  const used = new Set<PresentationElement>()
  const matching = new Map<PresentationElement, PresentationElement>()
  const assign = (source: PresentationElement, candidate?: PresentationElement) => { if (candidate && !used.has(candidate)) { used.add(candidate); matching.set(source, candidate); return true } return false }
  for (const source of templateElements) {
    assign(source, existing.find((element) => !used.has(element) && element.type === source.type && Boolean(source.content.templateKey) && element.content.templateKey === source.content.templateKey))
  }
  for (const source of templateElements) {
    if (matching.has(source)) continue
    const name = normalize(source.name)
    if (name) assign(source, existing.find((element) => !used.has(element) && element.type === source.type && normalize(element.name) === name))
  }
  for (const source of templateElements) {
    if (matching.has(source)) continue
    assign(source, existing.find((element) => !used.has(element) && element.type === source.type && !element.content.templateKey))
  }
  const matched = matching.size
  const linked = keyed.layers.map((layer) => ({ ...layer, id: undefined, elements: layer.elements.map((element) => {
    const old = matching.get(element)
    if (!old) return { ...element, id: undefined }
    const content = { ...old.content, ...element.content }
    for (const key of contentKeys) if (Object.prototype.hasOwnProperty.call(old.content, key)) content[key] = old.content[key]
    else delete content[key]
    return { ...element, id: undefined, content, name: old.name || element.name, locked: old.locked }
  }) }))
  const extras = existing.filter((element) => !used.has(element))
  if (extras.length) {
    const last = linked[linked.length - 1]
    if (last) last.elements.push(...extras.map((element) => ({ ...element, id: undefined })))
    else linked.push({ id: undefined, name: 'Recovered elements', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: extras.map((element) => ({ ...element, id: undefined })) })
  }
  return { scene: { ...scene, canvas: { ...keyed.canvas }, theme: { ...scene.theme, ...keyed.theme }, transition: keyed.transition || scene.transition, metadata: { ...scene.metadata, templateId: template.id }, layers: linked }, matched, added: templateElements.length - matched, preserved: extras.length }
}
