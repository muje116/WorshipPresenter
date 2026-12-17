import { normalizeCueActions } from '../shared/actions'
import { db } from './db'
import { AutomationSchedule, EMPTY_AUTOMATION_SCHEDULE, normalizeAutomationSchedule } from '../shared/automationSchedule'
import { normalizeDmxConfig } from '../shared/dmx'
import { normalizeMidiOutputMessage } from '../shared/midiOutput'
import {
  assertPresentationScene,
  PresentationElement,
  PresentationScene,
  PresentationSceneSummary,
  PresentationTemplate,
  ProjectWorkspace,
  SceneTransition,
  StageDisplayLayout,
  DEFAULT_STAGE_LAYOUT,
  OutputLook,
  ShowCue,
  ShowMacro,
  ShowTimer,
  ShowPlaylist,
  ShowProject,
  withTemplateElementKeys,
} from '../shared/presentation'

type ProjectRow = { id: number; name: string; created_at: string; updated_at: string }
type CueRow = {
  id: number
  playlist_id: number
  cue_type: string
  title: string
  source_id: number | null
  content_json: string
  order_num: number
  notes: string
  transition_json: string | null
  actions_json: string
  legacy_schedule_item_id?: number | null
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try { return JSON.parse(value) as T } catch { return fallback }
}

function projectFromRow(row: ProjectRow): ShowProject {
  return { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at }
}

function cueFromRow(row: CueRow): ShowCue {
  return {
    id: row.id,
    playlistId: row.playlist_id,
    type: row.cue_type,
    title: row.title,
    sourceId: row.source_id,
    content: parseJson(row.content_json, {}),
    order: row.order_num,
    notes: row.notes || '',
    transition: parseJson<SceneTransition | undefined>(row.transition_json, undefined),
    actions: parseJson(row.actions_json, []),
    legacyScheduleItemId: row.legacy_schedule_item_id ?? null,
  }
}

export function listProjects(): ShowProject[] {
  return (db.prepare('SELECT id, name, created_at, updated_at FROM show_projects ORDER BY name COLLATE NOCASE, id').all() as ProjectRow[]).map(projectFromRow)
}

export function createProject(nameInput: string): ShowProject {
  const name = String(nameInput || '').trim().slice(0, 200)
  if (!name) throw new Error('Project name is required.')
  const createTx = db.transaction((projectName: string) => {
    const result = db.prepare('INSERT INTO show_projects (name) VALUES (?)').run(projectName)
    const projectId = Number(result.lastInsertRowid)
    db.prepare('INSERT INTO show_playlists (project_id, name, order_num) VALUES (?, ?, 1)').run(projectId, 'Service')
    return projectId
  })
  const projectId = createTx(name)
  const row = db.prepare('SELECT id, name, created_at, updated_at FROM show_projects WHERE id = ?').get(projectId) as ProjectRow
  return projectFromRow(row)
}

export function getProjectWorkspace(projectId: number): ProjectWorkspace {
  const projectRow = db.prepare('SELECT id, name, created_at, updated_at FROM show_projects WHERE id = ?').get(projectId) as ProjectRow | undefined
  if (!projectRow) throw new Error('Project not found.')
  const playlistRows = db.prepare('SELECT id, project_id, name, order_num, legacy_schedule_id FROM show_playlists WHERE project_id = ? ORDER BY order_num, id').all(projectId) as Array<{ id: number; project_id: number; name: string; order_num: number; legacy_schedule_id: number | null }>
  const cueQuery = db.prepare('SELECT id, playlist_id, cue_type, title, source_id, content_json, order_num, notes, transition_json, actions_json, legacy_schedule_item_id FROM show_cues WHERE playlist_id = ? ORDER BY order_num, id')
  const playlists: ShowPlaylist[] = playlistRows.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    order: row.order_num,
    legacyScheduleId: row.legacy_schedule_id,
    cues: (cueQuery.all(row.id) as CueRow[]).map(cueFromRow),
  }))
  return { project: projectFromRow(projectRow), playlists }
}

export function getProjectTheme(projectId: number): Record<string, unknown> {
  const row = db.prepare('SELECT theme_json FROM show_project_themes WHERE project_id = ?').get(projectId) as { theme_json: string } | undefined
  return parseJson(row?.theme_json, {})
}

export function saveProjectTheme(projectId: number, theme: Record<string, unknown>): Record<string, unknown> {
  if (!db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)) throw new Error('Project not found.')
  const serialized = JSON.stringify(theme || {})
  if (serialized.length > 200_000) throw new Error('Project theme exceeds the 200 KB limit.')
  db.prepare(`
    INSERT INTO show_project_themes (project_id, theme_json) VALUES (?, ?)
    ON CONFLICT(project_id) DO UPDATE SET theme_json = excluded.theme_json, updated_at = datetime('now')
  `).run(projectId, serialized)
  return JSON.parse(serialized) as Record<string, unknown>
}

export function createPlaylist(projectId: number, nameInput: string): ShowPlaylist {
  const name = String(nameInput || '').trim().slice(0, 200)
  if (!name) throw new Error('Playlist name is required.')
  const project = db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)
  if (!project) throw new Error('Project not found.')
  const orderRow = db.prepare('SELECT COALESCE(MAX(order_num), 0) AS m FROM show_playlists WHERE project_id = ?').get(projectId) as { m: number }
  const result = db.prepare('INSERT INTO show_playlists (project_id, name, order_num) VALUES (?, ?, ?)').run(projectId, name, orderRow.m + 1)
  return { id: Number(result.lastInsertRowid), projectId, name, order: orderRow.m + 1, legacyScheduleId: null, cues: [] }
}

export function createCue(args: { playlistId: number; type: string; title: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string }): ShowCue {
  const title = String(args.title || '').trim().slice(0, 500)
  if (!title) throw new Error('Cue title is required.')
  const contentJson = JSON.stringify(args.content || {})
  if (contentJson.length > 1_000_000) throw new Error('Cue content exceeds the 1 MB limit.')
  const playlist = db.prepare('SELECT id FROM show_playlists WHERE id = ?').get(args.playlistId)
  if (!playlist) throw new Error('Playlist not found.')
  const orderRow = db.prepare('SELECT COALESCE(MAX(order_num), 0) AS m FROM show_cues WHERE playlist_id = ?').get(args.playlistId) as { m: number }
  const result = db.prepare(`
    INSERT INTO show_cues (playlist_id, cue_type, title, source_id, content_json, order_num, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(args.playlistId, String(args.type || 'other').slice(0, 80), title, args.sourceId ?? null, contentJson, orderRow.m + 1, String(args.notes || '').slice(0, 4000))
  const row = db.prepare('SELECT id, playlist_id, cue_type, title, source_id, content_json, order_num, notes, transition_json, actions_json, legacy_schedule_item_id FROM show_cues WHERE id = ?').get(result.lastInsertRowid) as CueRow
  return cueFromRow(row)
}

export function updateCue(args: {
  id: number
  type?: string
  title?: string
  sourceId?: number | null
  content?: Record<string, unknown>
  notes?: string
  transition?: SceneTransition | null
  actions?: Array<Record<string, unknown>>
}): void {
  const updates: string[] = []
  const params: any[] = []
  if (args.type !== undefined) { updates.push('cue_type = ?'); params.push(String(args.type).slice(0, 80)) }
  if (args.title !== undefined) {
    const title = String(args.title).trim().slice(0, 500)
    if (!title) throw new Error('Cue title is required.')
    updates.push('title = ?'); params.push(title)
  }
  if (args.sourceId !== undefined) { updates.push('source_id = ?'); params.push(args.sourceId) }
  if (args.content !== undefined) {
    const contentJson = JSON.stringify(args.content)
    if (contentJson.length > 1_000_000) throw new Error('Cue content exceeds the 1 MB limit.')
    updates.push('content_json = ?'); params.push(contentJson)
  }
  if (args.notes !== undefined) { updates.push('notes = ?'); params.push(String(args.notes).slice(0, 4000)) }
  if (args.transition !== undefined) { updates.push('transition_json = ?'); params.push(args.transition === null ? null : JSON.stringify(args.transition)) }
  if (args.actions !== undefined) {
    if (!Array.isArray(args.actions) || args.actions.length > 1000) throw new Error('Cue actions must be an array with at most 1000 entries.')
    updates.push('actions_json = ?'); params.push(JSON.stringify(normalizeCueActions(args.actions)))
  }
  if (!updates.length) return
  params.push(args.id)
  db.prepare(`UPDATE show_cues SET ${updates.join(', ')} WHERE id = ?`).run(...params)
}

export function deleteCue(id: number): void {
  const deleteTx = db.transaction((cueId: number) => {
    db.prepare('DELETE FROM show_elements WHERE layer_id IN (SELECT id FROM show_layers WHERE slide_id IN (SELECT id FROM show_slides WHERE cue_id = ?))').run(cueId)
    db.prepare('DELETE FROM show_layers WHERE slide_id IN (SELECT id FROM show_slides WHERE cue_id = ?)').run(cueId)
    db.prepare('DELETE FROM show_slides WHERE cue_id = ?').run(cueId)
    db.prepare('DELETE FROM show_cues WHERE id = ?').run(cueId)
  })
  deleteTx(id)
}

export function moveCues(playlistId: number, cueIds: number[]): void {
  if (!Array.isArray(cueIds) || cueIds.length > 10000) throw new Error('Cue order is invalid.')
  const moveTx = db.transaction((listId: number, ids: number[]) => {
    const update = db.prepare('UPDATE show_cues SET order_num = ? WHERE id = ? AND playlist_id = ?')
    ids.forEach((id, index) => update.run(index + 1, id, listId))
  })
  moveTx(playlistId, cueIds)
}

export function addLegacyScheduleCue(scheduleId: number, item: { id: number; type: string; content: string; order: number }): void {
  const playlist = db.prepare('SELECT id FROM show_playlists WHERE legacy_schedule_id = ?').get(scheduleId) as { id: number } | undefined
  if (!playlist) return
  db.prepare(`
    INSERT OR IGNORE INTO show_cues (playlist_id, cue_type, title, content_json, order_num, legacy_schedule_item_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(playlist.id, item.type || 'other', item.content || 'Untitled cue', JSON.stringify({ text: item.content || '' }), item.order, item.id)
}

export function updateLegacyScheduleCue(itemId: number, patch: { type?: string; content?: string }): void {
  const current = db.prepare('SELECT id, content_json FROM show_cues WHERE legacy_schedule_item_id = ?').get(itemId) as { id: number; content_json: string } | undefined
  if (!current) return
  if (patch.type !== undefined) db.prepare('UPDATE show_cues SET cue_type = ? WHERE id = ?').run(patch.type, current.id)
  if (patch.content !== undefined) {
    db.prepare('UPDATE show_cues SET title = ?, content_json = ? WHERE id = ?').run(patch.content || 'Untitled cue', JSON.stringify({ ...parseJson(current.content_json, {}), text: patch.content }), current.id)
  }
}

export function deleteLegacyScheduleCue(itemId: number): void {
  const cue = db.prepare('SELECT id FROM show_cues WHERE legacy_schedule_item_id = ?').get(itemId) as { id: number } | undefined
  if (cue) deleteCue(cue.id)
}

export function moveLegacyScheduleCues(scheduleId: number, itemIds: number[]): void {
  const playlist = db.prepare('SELECT id FROM show_playlists WHERE legacy_schedule_id = ?').get(scheduleId) as { id: number } | undefined
  if (!playlist) return
  const update = db.prepare('UPDATE show_cues SET order_num = ? WHERE playlist_id = ? AND legacy_schedule_item_id = ?')
  const moveTx = db.transaction((ids: number[]) => ids.forEach((id, index) => update.run(index + 1, playlist.id, id)))
  moveTx(itemIds)
}

export type PersistedOutputConfig = { id: number; name: string; role: string; resolution: string; active: boolean; displayId?: number | null; aspectRatio?: string; overscanPercent?: number }

export function getOutputConfigs(): PersistedOutputConfig[] {
  const rows = db.prepare('SELECT id, name, role, active, settings_json FROM show_outputs ORDER BY id').all() as Array<{ id: number; name: string; role: string; active: number; settings_json: string }>
  return rows.map((row) => {
    const settings = parseJson(row.settings_json, {} as Record<string, unknown>)
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      resolution: typeof settings.resolution === 'string' ? settings.resolution : row.id === 3 ? '1280x720' : '1920x1080',
      active: Boolean(row.active),
      displayId: typeof settings.displayId === 'number' ? settings.displayId : null,
      aspectRatio: typeof settings.aspectRatio === 'string' ? settings.aspectRatio : '16:9',
      overscanPercent: typeof settings.overscanPercent === 'number' ? Math.max(0, Math.min(20, settings.overscanPercent)) : 0,
    }
  })
}

export function saveOutputConfig(config: Partial<PersistedOutputConfig> & { id: number }): PersistedOutputConfig {
  if (!Number.isSafeInteger(config.id) || config.id < 1 || config.id > 64) throw new Error('Output id is invalid.')
  const current = db.prepare('SELECT id, name, role, active, settings_json FROM show_outputs WHERE id = ?').get(config.id) as { id: number; name: string; role: string; active: number; settings_json: string } | undefined
  const currentSettings = parseJson(current?.settings_json, {} as Record<string, unknown>)
  const resolution = typeof config.resolution === 'string' && /^\d{2,5}x\d{2,5}$/.test(config.resolution) ? config.resolution : (typeof currentSettings.resolution === 'string' ? currentSettings.resolution : (config.id === 3 ? '1280x720' : '1920x1080'))
  const displayId = config.displayId === undefined ? (typeof currentSettings.displayId === 'number' ? currentSettings.displayId : null) : config.displayId
  const aspectRatio = typeof config.aspectRatio === 'string' && /^(16:9|4:3|21:9|FREE)$/.test(config.aspectRatio) ? config.aspectRatio : (typeof currentSettings.aspectRatio === 'string' ? currentSettings.aspectRatio : '16:9')
  const overscanPercent = config.overscanPercent === undefined
    ? (typeof currentSettings.overscanPercent === 'number' ? currentSettings.overscanPercent : 0)
    : Math.max(0, Math.min(20, Number(config.overscanPercent) || 0))
  const name = String(config.name ?? current?.name ?? `Output ${config.id}`).trim().slice(0, 200) || `Output ${config.id}`
  const role = String(config.role ?? current?.role ?? 'audience').slice(0, 80)
  const active = config.active === undefined ? (current ? Boolean(current.active) : true) : Boolean(config.active)
  db.prepare(`
    INSERT INTO show_outputs (id, name, role, active, settings_json) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, active = excluded.active, settings_json = excluded.settings_json
  `).run(config.id, name, role, Number(active), JSON.stringify({ ...currentSettings, resolution, displayId, aspectRatio, overscanPercent }))
  return { id: config.id, name, role, resolution, active, displayId, aspectRatio, overscanPercent }
}

export function getProjectLooks(projectId = 1): Record<number, OutputLook> {
  const rows = db.prepare('SELECT output_id, config_json FROM show_looks WHERE project_id = ? AND output_id IS NOT NULL').all(projectId) as Array<{ output_id: number; config_json: string }>
  return Object.fromEntries(rows.map((row) => [row.output_id, parseJson(row.config_json, {})]))
}

export function saveProjectLook(outputId: number, look: OutputLook, projectId = 1): void {
  if (!Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) throw new Error('Output id is invalid.')
  const project = db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)
  if (!project) throw new Error('Project not found.')
  const output = db.prepare('SELECT id FROM show_outputs WHERE id = ?').get(outputId)
  if (!output) saveOutputConfig({ id: outputId })
  db.prepare(`
    INSERT INTO show_looks (project_id, output_id, name, config_json) VALUES (?, ?, ?, ?)
    ON CONFLICT(project_id, output_id) DO UPDATE SET config_json = excluded.config_json
  `).run(projectId, outputId, `Output ${outputId}`, JSON.stringify(look))
}

export function savePresentationScene(scene: PresentationScene): PresentationScene {
  assertPresentationScene(scene)
  const saveTx = db.transaction((value: PresentationScene) => {
    const projectExists = db.prepare('SELECT id FROM show_projects WHERE id = ?').get(value.projectId)
    if (!projectExists) throw new Error('Project not found.')
    if (value.cueId != null) {
      const cue = db.prepare('SELECT playlist_id FROM show_cues WHERE id = ?').get(value.cueId) as { playlist_id: number } | undefined
      if (!cue) throw new Error('Cue not found.')
      const belongs = db.prepare('SELECT project_id FROM show_playlists WHERE id = ?').get(cue.playlist_id) as { project_id: number } | undefined
      if (belongs?.project_id !== value.projectId) throw new Error('Cue belongs to a different project.')
    }

    let slideId = value.id
    if (slideId !== undefined) {
      const existing = db.prepare('SELECT project_id FROM show_slides WHERE id = ?').get(slideId) as { project_id: number } | undefined
      if (!existing) throw new Error('Scene not found.')
      if (existing.project_id !== value.projectId) throw new Error('Scene belongs to a different project.')
    }
    const metadata = value.metadata || {}
    const requestedOrder = Number(metadata.generatedSlideOrder)
    const sceneOrder = Number.isSafeInteger(requestedOrder) && requestedOrder > 0 && requestedOrder <= 10000 ? requestedOrder : 1
    const fields = [value.projectId, value.cueId ?? null, value.title, JSON.stringify(value.canvas), value.transition ? JSON.stringify(value.transition) : null, JSON.stringify(value.theme || {}), JSON.stringify(metadata)]
    if (slideId !== undefined) {
      db.prepare(`
        UPDATE show_slides SET project_id = ?, cue_id = ?, title = ?, canvas_json = ?, transition_json = ?, theme_json = ?, metadata_json = ?, order_num = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(...fields, sceneOrder, slideId)
      db.prepare('DELETE FROM show_elements WHERE layer_id IN (SELECT id FROM show_layers WHERE slide_id = ?)').run(slideId)
      db.prepare('DELETE FROM show_layers WHERE slide_id = ?').run(slideId)
    } else {
      const inserted = db.prepare(`
        INSERT INTO show_slides (project_id, cue_id, title, canvas_json, transition_json, theme_json, metadata_json, order_num)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(...fields, sceneOrder)
      slideId = Number(inserted.lastInsertRowid)
    }

    const addLayer = db.prepare('INSERT INTO show_layers (slide_id, name, visible, locked, opacity, blend_mode, order_num) VALUES (?, ?, ?, ?, ?, ?, ?)')
    const addElement = db.prepare(`
      INSERT INTO show_elements (layer_id, element_type, name, group_id, x, y, width, height, rotation, visible, locked, opacity, content_json, order_num)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    value.layers.forEach((layer, layerIndex) => {
      const layerResult = addLayer.run(slideId, layer.name, Number(layer.visible), Number(layer.locked), layer.opacity, layer.blendMode, layerIndex + 1)
      const layerId = Number(layerResult.lastInsertRowid)
      layer.elements.forEach((element: PresentationElement, elementIndex) => {
        addElement.run(layerId, element.type, element.name || null, element.groupId || null, element.x, element.y, element.width, element.height, element.rotation, Number(element.visible), Number(element.locked), element.opacity, JSON.stringify(element.content), elementIndex + 1)
      })
    })
    return slideId
  })
  const id = saveTx(scene)
  return getPresentationScene(id)
}

export function savePresentationSceneSet(scenes: PresentationScene[]): PresentationScene[] {
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 500) throw new Error('A generated slide set must contain between 1 and 500 slides.')
  const first = scenes[0]
  if (scenes.some((scene) => scene.projectId !== first.projectId || scene.cueId !== first.cueId)) {
    throw new Error('All slides in a generated set must belong to the same project cue.')
  }
  scenes.forEach(assertPresentationScene)
  const saveSetTx = db.transaction((values: PresentationScene[]) => values.map((scene) => savePresentationScene(scene)))
  return saveSetTx(scenes)
}

export function listProjectScenes(projectId: number): PresentationSceneSummary[] {
  const rows = db.prepare('SELECT id, project_id, cue_id, title, updated_at, order_num FROM show_slides WHERE project_id = ? ORDER BY updated_at DESC, id DESC').all(projectId) as Array<{ id: number; project_id: number; cue_id: number | null; title: string; updated_at: string; order_num: number }>
  return rows.map((row) => ({ id: row.id, projectId: row.project_id, cueId: row.cue_id, title: row.title, updatedAt: row.updated_at, order: row.order_num }))
}

export function getPresentationScene(slideId: number): PresentationScene {
  const row = db.prepare('SELECT id, project_id, cue_id, title, canvas_json, transition_json, theme_json, metadata_json FROM show_slides WHERE id = ?').get(slideId) as {
    id: number; project_id: number; cue_id: number | null; title: string; canvas_json: string; transition_json: string | null; theme_json: string; metadata_json: string
  } | undefined
  if (!row) throw new Error('Scene not found.')
  const layerRows = db.prepare('SELECT id, name, visible, locked, opacity, blend_mode FROM show_layers WHERE slide_id = ? ORDER BY order_num, id').all(slideId) as Array<{ id: number; name: string; visible: number; locked: number; opacity: number; blend_mode: string }>
  const elementQuery = db.prepare('SELECT id, element_type, name, group_id, x, y, width, height, rotation, visible, locked, opacity, content_json FROM show_elements WHERE layer_id = ? ORDER BY order_num, id')
  return {
    version: 1,
    id: row.id,
    projectId: row.project_id,
    cueId: row.cue_id,
    title: row.title,
    canvas: parseJson(row.canvas_json, { width: 1920, height: 1080 }),
    transition: parseJson<SceneTransition | undefined>(row.transition_json, undefined),
    theme: parseJson(row.theme_json, {}),
    metadata: parseJson(row.metadata_json, {}),
    layers: layerRows.map((layer) => ({
      id: layer.id,
      name: layer.name,
      visible: Boolean(layer.visible),
      locked: Boolean(layer.locked),
      opacity: layer.opacity,
      blendMode: layer.blend_mode,
      elements: (elementQuery.all(layer.id) as Array<{
        id: number; element_type: PresentationElement['type']; name: string | null; group_id: string | null; x: number; y: number; width: number; height: number; rotation: number; visible: number; locked: number; opacity: number; content_json: string
      }>).map((element) => ({
        id: element.id,
        groupId: element.group_id,
        type: element.element_type,
        name: element.name || undefined,
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
        rotation: element.rotation,
        visible: Boolean(element.visible),
        locked: Boolean(element.locked),
        opacity: element.opacity,
        content: parseJson(element.content_json, {}),
      })),
    })),
  }
}

export function getPresentationSceneForCue(cueId: number): PresentationScene | null {
  const row = db.prepare('SELECT id FROM show_slides WHERE cue_id = ? ORDER BY order_num, id LIMIT 1').get(cueId) as { id: number } | undefined
  return row ? getPresentationScene(row.id) : null
}

export function listPresentationTemplates(projectId: number): PresentationTemplate[] {
  const rows = db.prepare('SELECT id, project_id, name, template_json, created_at FROM show_templates WHERE project_id = ? ORDER BY name COLLATE NOCASE, id').all(projectId) as Array<{ id: number; project_id: number; name: string; template_json: string; created_at: string }>
  return rows.map((row) => ({ id: row.id, projectId: row.project_id, name: row.name, scene: withTemplateElementKeys(parseJson(row.template_json, {} as PresentationScene)), createdAt: row.created_at }))
}

export function listTemplateDependents(projectId: number, templateId: number): PresentationSceneSummary[] {
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !Number.isSafeInteger(templateId) || templateId < 1) return []
  const rows = db.prepare('SELECT id, project_id, cue_id, title, updated_at, order_num, metadata_json FROM show_slides WHERE project_id = ? ORDER BY title COLLATE NOCASE, id').all(projectId) as Array<{ id: number; project_id: number; cue_id: number | null; title: string; updated_at: string; order_num: number; metadata_json: string }>
  return rows.filter((row) => Number(parseJson<Record<string, unknown>>(row.metadata_json, {}).templateId) === templateId)
    .map((row) => ({ id: row.id, projectId: row.project_id, cueId: row.cue_id, title: row.title, updatedAt: row.updated_at, order: row.order_num }))
}

const TEMPLATE_STYLE_KEYS = [
  'align', 'audioBus', 'background', 'blur', 'borderRadius', 'brightness', 'color', 'contrast', 'countdownMode', 'countdownPosition',
  'endAtSeconds', 'fadeInMs', 'fadeOutMs', 'fill', 'fillAngle', 'fillAnimation', 'fillAnimationDuration', 'fillColor', 'fillEndColor', 'fillImageFit', 'fillImagePath', 'fillLayers', 'fillStops', 'fillType',
  'fit', 'fontFamily', 'fontSize', 'fontWeight', 'gradient', 'hue', 'lineHeight', 'loop', 'mask', 'maskInset', 'maskRotation', 'maskSides',
  'muted', 'outline', 'playbackRate', 'saturation', 'shadow', 'startAtSeconds', 'textAlign', 'volume',
]

function applyTemplateDesignToScene(templateScene: PresentationScene, dependent: PresentationScene, templateId: number): PresentationScene {
  const preparedTemplate = withTemplateElementKeys(templateScene)
  const templateKeys = new Set(preparedTemplate.layers.flatMap((layer) => layer.elements.map((element) => String(element.content.templateKey))))
  const existingByKey = new Map<string, PresentationElement>()
  dependent.layers.forEach((layer) => layer.elements.forEach((element) => {
    const key = element.content?.templateKey
    if (typeof key === 'string' && key) existingByKey.set(key, element)
  }))
  const usedLayerIndexes = new Set<number>()
  const templateLayers = preparedTemplate.layers.map((templateLayer) => {
    const oldLayerIndex = dependent.layers.findIndex((layer, index) => !usedLayerIndexes.has(index) && layer.name === templateLayer.name)
    const oldLayer = oldLayerIndex >= 0 ? dependent.layers[oldLayerIndex] : undefined
    if (oldLayerIndex >= 0) usedLayerIndexes.add(oldLayerIndex)
    const templateElements = templateLayer.elements.map((templateElement) => {
      const key = String(templateElement.content.templateKey)
      const oldElement = existingByKey.get(key)
      if (!oldElement) return { ...templateElement, id: undefined, content: { ...templateElement.content } }
      if (oldElement.type !== templateElement.type) return { ...oldElement, id: undefined }
      const content = { ...oldElement.content }
      for (const styleKey of TEMPLATE_STYLE_KEYS) {
        if (Object.prototype.hasOwnProperty.call(templateElement.content, styleKey)) content[styleKey] = templateElement.content[styleKey]
        else delete content[styleKey]
      }
      content.templateKey = key
      return {
        ...oldElement,
        id: undefined,
        groupId: templateElement.groupId,
        x: templateElement.x,
        y: templateElement.y,
        width: templateElement.width,
        height: templateElement.height,
        rotation: templateElement.rotation,
        visible: templateElement.visible,
        opacity: templateElement.opacity,
        content,
      }
    })
    const extraElements = oldLayer?.elements.filter((element) => !templateKeys.has(String(element.content?.templateKey || ''))) || []
    return {
      ...templateLayer,
      id: undefined,
      locked: oldLayer?.locked ?? templateLayer.locked,
      elements: [...templateElements, ...extraElements.map((element) => ({ ...element, id: undefined }))],
    }
  })
  const extraLayers = dependent.layers.filter((_layer, index) => !usedLayerIndexes.has(index)).map((layer) => ({
    ...layer,
    id: undefined,
    elements: layer.elements.filter((element) => !templateKeys.has(String(element.content?.templateKey || ''))).map((element) => ({ ...element, id: undefined })),
  }))
  return {
    ...dependent,
    canvas: { ...preparedTemplate.canvas },
    transition: preparedTemplate.transition ? { ...preparedTemplate.transition } : undefined,
    theme: { ...dependent.theme, ...preparedTemplate.theme },
    metadata: { ...dependent.metadata, templateId },
    layers: [...templateLayers, ...extraLayers],
  }
}

export function updatePresentationTemplate(projectId: number, templateId: number, sceneInput: PresentationScene, selectedSceneIds: number[]): { template: PresentationTemplate; updatedScenes: PresentationSceneSummary[] } {
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !Number.isSafeInteger(templateId) || templateId < 1) throw new Error('Project or template id is invalid.')
  if (!Array.isArray(selectedSceneIds) || selectedSceneIds.length > 500) throw new Error('Template update selection is invalid.')
  const selectedIds = Array.from(new Set(selectedSceneIds.map(Number)))
  if (selectedIds.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error('Template update selection contains an invalid slide id.')
  const existingTemplate = db.prepare('SELECT id, name FROM show_templates WHERE id = ? AND project_id = ?').get(templateId, projectId) as { id: number; name: string } | undefined
  if (!existingTemplate) throw new Error('Template not found in this project.')
  const dependents = listTemplateDependents(projectId, templateId)
  const dependentIds = new Set(dependents.map((scene) => scene.id))
  if (selectedIds.some((id) => !dependentIds.has(id))) throw new Error('A selected slide is no longer linked to this template. Refresh the dependent slides and try again.')
  const templateBase = withTemplateElementKeys(sceneInput)
  const templateMetadata = { ...(templateBase.metadata || {}) }
  delete templateMetadata.templateId
  const templateScene: PresentationScene = {
    ...templateBase,
    id: undefined,
    projectId,
    cueId: null,
    metadata: templateMetadata,
  }
  assertPresentationScene(templateScene)
  const updateTx = db.transaction(() => {
    db.prepare('UPDATE show_templates SET template_json = ? WHERE id = ? AND project_id = ?').run(JSON.stringify(templateScene), templateId, projectId)
    for (const sceneId of selectedIds) {
      const dependent = getPresentationScene(sceneId)
      const updated = applyTemplateDesignToScene(templateScene, dependent, templateId)
      savePresentationScene(updated)
    }
  })
  updateTx()
  const template = listPresentationTemplates(projectId).find((item) => item.id === templateId)
  if (!template) throw new Error('Updated template could not be loaded.')
  const scenes = listProjectScenes(projectId).filter((item) => selectedIds.includes(item.id))
  return { template, updatedScenes: scenes }
}

export function savePresentationTemplate(projectId: number, nameInput: string, sceneInput: PresentationScene): PresentationTemplate {
  const name = String(nameInput || '').trim().slice(0, 200)
  if (!name) throw new Error('Template name is required.')
  const base = withTemplateElementKeys(sceneInput)
  const metadata = { ...(base.metadata || {}) }
  delete metadata.templateId
  const scene: PresentationScene = { ...base, id: undefined, projectId, cueId: null, metadata }
  assertPresentationScene(scene)
  const project = db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)
  if (!project) throw new Error('Project not found.')
  const result = db.prepare('INSERT INTO show_templates (project_id, name, template_json) VALUES (?, ?, ?)').run(projectId, name, JSON.stringify(scene))
  return { id: Number(result.lastInsertRowid), projectId, name, scene, createdAt: new Date().toISOString() }
}

export function getProjectAutomation(projectId: number): AutomationSchedule {
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw new Error('Project id is invalid.')
  const row = db.prepare('SELECT config_json FROM show_project_automation WHERE project_id = ?').get(projectId) as { config_json: string } | undefined
  return row ? normalizeAutomationSchedule(parseJson(row.config_json, {})) : { calendar: [], timelines: [] }
}

export function saveProjectAutomation(projectId: number, input: unknown): AutomationSchedule {
  if (!db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)) throw new Error('Project not found.')
  const config = normalizeAutomationSchedule(input || EMPTY_AUTOMATION_SCHEDULE)
  const macroIds = new Set(listProjectMacros(projectId).map((macro) => macro.id))
  for (const event of [...config.calendar, ...config.timelines.flatMap((timeline) => timeline.events)]) if (!macroIds.has(event.macroId)) throw new Error(`Automation references a macro that is not saved in this project (${event.macroId}).`)
  const json = JSON.stringify(config)
  if (Buffer.byteLength(json, 'utf8') > 250_000) throw new Error('Automation schedule exceeds the 250 KB limit.')
  db.prepare('INSERT INTO show_project_automation (project_id, config_json) VALUES (?, ?) ON CONFLICT(project_id) DO UPDATE SET config_json = excluded.config_json').run(projectId, json)
  return config
}

export function listProjectMacros(projectId: number): ShowMacro[] {
  const rows = db.prepare('SELECT id, project_id, name, actions_json, created_at, updated_at FROM show_macros WHERE project_id = ? ORDER BY name COLLATE NOCASE, id').all(projectId) as Array<{ id: number; project_id: number; name: string; actions_json: string; created_at: string; updated_at: string }>
  return rows.map((row) => ({ id: row.id, projectId: row.project_id, name: row.name, actions: parseJson(row.actions_json, []), createdAt: row.created_at, updatedAt: row.updated_at }))
}

function normalizeMacroActions(actionsInput: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(actionsInput) || actionsInput.length > 100) throw new Error('A macro can contain at most 100 actions.')
  const actions = actionsInput.map((action) => {
    if (!action || typeof action !== 'object' || Array.isArray(action) || typeof (action as Record<string, unknown>).type !== 'string') throw new Error('Macro action is invalid.')
    const record = action as Record<string, unknown>
    if (record.type === 'midi.send') return { ...record, ...normalizeMidiOutputMessage(record) }
    if (record.type === 'dmx.send') return { ...record, ...normalizeDmxConfig(record) }
    if (record.type !== 'osc.send') return record
    const host = String(record.host || '').trim()
    const port = Number(record.port)
    const address = String(record.address || '').trim()
    const valueType = String(record.valueType || 'none')
    if (!host || host.length > 253) throw new Error('OSC macro actions need a destination host.')
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('OSC macro action port must be between 1 and 65535.')
    if (!address.startsWith('/') || address.includes('\0') || address.length > 1024) throw new Error('OSC macro action address must start with / and be at most 1024 characters.')
    if (!['none', 'string', 'integer', 'float', 'boolean'].includes(valueType)) throw new Error('OSC macro action argument type is unsupported.')
    if (valueType === 'string' && (typeof record.value !== 'string' || record.value.includes('\0') || Buffer.byteLength(record.value, 'utf8') > 4096)) throw new Error('OSC string arguments must be text up to 4 KB and cannot contain a null character.')
    if (valueType === 'integer' && (!Number.isInteger(Number(record.value)) || Number(record.value) < -2147483648 || Number(record.value) > 2147483647)) throw new Error('OSC integer arguments must fit in a signed 32-bit value.')
    if (valueType === 'float' && (!Number.isFinite(Number(record.value)) || Math.abs(Number(record.value)) > 3.4028234e38)) throw new Error('OSC float arguments must be finite 32-bit numbers.')
    if (valueType === 'boolean' && ![true, false, 'true', 'false'].includes(record.value as boolean | string)) throw new Error('OSC boolean arguments must be true or false.')
    return { ...record, host, port, address, valueType }
  })
  if (JSON.stringify(actions).length > 100_000) throw new Error('Macro action data exceeds the 100 KB limit.')
  return actions
}

export function saveProjectMacro(args: { projectId: number; id?: number; name: string; actions: Array<Record<string, unknown>> }): ShowMacro {
  const name = String(args.name || '').trim().slice(0, 200)
  if (!name) throw new Error('Macro name is required.')
  const actions = normalizeMacroActions(args.actions)
  const project = db.prepare('SELECT id FROM show_projects WHERE id = ?').get(args.projectId)
  if (!project) throw new Error('Project not found.')
  if (args.id != null) {
    const existing = db.prepare('SELECT project_id FROM show_macros WHERE id = ?').get(args.id) as { project_id: number } | undefined
    if (!existing || existing.project_id !== args.projectId) throw new Error('Macro not found in this project.')
    db.prepare("UPDATE show_macros SET name = ?, actions_json = ?, updated_at = datetime('now') WHERE id = ?").run(name, JSON.stringify(actions), args.id)
    return listProjectMacros(args.projectId).find((macro) => macro.id === args.id)!
  }
  const result = db.prepare('INSERT INTO show_macros (project_id, name, actions_json) VALUES (?, ?, ?)').run(args.projectId, name, JSON.stringify(actions))
  return listProjectMacros(args.projectId).find((macro) => macro.id === Number(result.lastInsertRowid))!
}

export function deleteProjectMacro(projectId: number, macroId: number): void {
  const automation = getProjectAutomation(projectId)
  if (automation.calendar.some((event) => event.macroId === macroId) || automation.timelines.some((timeline) => timeline.events.some((event) => event.macroId === macroId))) throw new Error('This macro is referenced by automation; remove its calendar or timeline actions first.')
  db.prepare('DELETE FROM show_macros WHERE id = ? AND project_id = ?').run(macroId, projectId)
}

type TimerRow = { id: number; project_id: number; name: string; mode: string; duration_seconds: number; active: number; started_at: string | null; deadline_at: string | null }

function timerFromRow(row: TimerRow): ShowTimer {
  return {
    id: row.id, projectId: row.project_id, name: row.name,
    mode: row.mode === 'elapsed' ? 'elapsed' : 'countdown',
    durationSeconds: row.duration_seconds, active: Boolean(row.active),
    startedAt: row.started_at, deadlineAt: row.deadline_at,
  }
}

export function listProjectTimers(projectId: number): ShowTimer[] {
  return (db.prepare('SELECT id, project_id, name, mode, duration_seconds, active, started_at, deadline_at FROM show_timers WHERE project_id = ? ORDER BY name COLLATE NOCASE, id').all(projectId) as TimerRow[]).map(timerFromRow)
}

export function saveProjectTimer(args: { projectId: number; id?: number; name: string; mode: 'countdown' | 'elapsed'; durationSeconds: number }): ShowTimer {
  const name = String(args.name || '').trim().slice(0, 120)
  if (!name) throw new Error('Timer name is required.')
  if (args.mode !== 'countdown' && args.mode !== 'elapsed') throw new Error('Timer mode is invalid.')
  const durationSeconds = Math.max(1, Math.min(86_400, Math.round(Number(args.durationSeconds) || 300)))
  if (!db.prepare('SELECT id FROM show_projects WHERE id = ?').get(args.projectId)) throw new Error('Project not found.')
  let id: number
  if (args.id != null) {
    const existing = db.prepare('SELECT project_id FROM show_timers WHERE id = ?').get(args.id) as { project_id: number } | undefined
    if (!existing || existing.project_id !== args.projectId) throw new Error('Timer not found in this project.')
    db.prepare('UPDATE show_timers SET name = ?, mode = ?, duration_seconds = ?, active = 0, started_at = NULL, deadline_at = NULL WHERE id = ?')
      .run(name, args.mode, durationSeconds, args.id)
    id = args.id
  } else {
    const result = db.prepare('INSERT INTO show_timers (project_id, name, mode, duration_seconds) VALUES (?, ?, ?, ?)')
      .run(args.projectId, name, args.mode, durationSeconds)
    id = Number(result.lastInsertRowid)
  }
  return listProjectTimers(args.projectId).find((timer) => timer.id === id)!
}

export function deleteProjectTimer(projectId: number, timerId: number): void {
  db.prepare('DELETE FROM show_timers WHERE id = ? AND project_id = ?').run(timerId, projectId)
}

export function startProjectTimer(projectId: number, timerId: number): ShowTimer {
  const timer = listProjectTimers(projectId).find((item) => item.id === timerId)
  if (!timer) throw new Error('Timer not found in this project.')
  const now = Date.now()
  const startedAt = new Date(now).toISOString()
  const deadlineAt = timer.mode === 'countdown' ? new Date(now + timer.durationSeconds * 1000).toISOString() : null
  const startTx = db.transaction(() => {
    db.prepare('UPDATE show_timers SET active = 0, started_at = NULL, deadline_at = NULL WHERE project_id = ?').run(projectId)
    db.prepare('UPDATE show_timers SET active = 1, started_at = ?, deadline_at = ? WHERE id = ? AND project_id = ?')
      .run(startedAt, deadlineAt, timerId, projectId)
  })
  startTx()
  return listProjectTimers(projectId).find((item) => item.id === timerId)!
}

export function stopProjectTimers(projectId: number): void {
  db.prepare('UPDATE show_timers SET active = 0, started_at = NULL, deadline_at = NULL WHERE project_id = ?').run(projectId)
}

export function getStageLayouts(projectId: number): Record<number, StageDisplayLayout> {
  const rows = db.prepare('SELECT output_id, config_json FROM show_stage_layouts WHERE project_id = ? AND output_id IS NOT NULL').all(projectId) as Array<{ output_id: number; config_json: string }>
  return Object.fromEntries(rows.map((row) => [row.output_id, { ...DEFAULT_STAGE_LAYOUT, ...parseJson<Partial<StageDisplayLayout>>(row.config_json, {}) }]))
}

export function saveStageLayout(projectId: number, outputId: number, layout: Partial<StageDisplayLayout>): StageDisplayLayout {
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) throw new Error('Project or output id is invalid.')
  if (!db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)) throw new Error('Project not found.')
  const existing = db.prepare('SELECT config_json FROM show_stage_layouts WHERE project_id = ? AND output_id = ?').get(projectId, outputId) as { config_json: string } | undefined
  const merged = { ...DEFAULT_STAGE_LAYOUT, ...parseJson<Partial<StageDisplayLayout>>(existing?.config_json, {}), ...layout }
  const normalized: StageDisplayLayout = {
    showCurrent: Boolean(merged.showCurrent), showChords: Boolean(merged.showChords), showNext: Boolean(merged.showNext), showNotes: Boolean(merged.showNotes),
    showMessage: Boolean(merged.showMessage), showClock: Boolean(merged.showClock), showTimer: Boolean(merged.showTimer),
    fontScale: Math.max(0.6, Math.min(1.5, Number(merged.fontScale) || 1)),
  }
  if (!db.prepare('SELECT id FROM show_outputs WHERE id = ?').get(outputId)) saveOutputConfig({ id: outputId })
  db.prepare(`
    INSERT INTO show_stage_layouts (project_id, output_id, name, config_json) VALUES (?, ?, ?, ?)
    ON CONFLICT(project_id, output_id) DO UPDATE SET config_json = excluded.config_json
  `).run(projectId, outputId, `Stage Output ${outputId}`, JSON.stringify(normalized))
  return normalized
}

type ProjectSnapshot = {
  version: 1
  projectId: number
  project: Array<Record<string, unknown>>
  projectTheme: Array<Record<string, unknown>>
  automation?: Array<Record<string, unknown>>
  playlists: Array<Record<string, unknown>>
  legacyScheduleItems: Array<Record<string, unknown>>
  cues: Array<Record<string, unknown>>
  slides: Array<Record<string, unknown>>
  layers: Array<Record<string, unknown>>
  elements: Array<Record<string, unknown>>
  looks: Array<Record<string, unknown>>
  templates: Array<Record<string, unknown>>
  macros: Array<Record<string, unknown>>
  timers: Array<Record<string, unknown>>
  stageLayouts: Array<Record<string, unknown>>
}

type ProjectHistoryStatus = {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}

const MAX_HISTORY_SNAPSHOT_BYTES = 40 * 1024 * 1024
const MAX_HISTORY_ENTRIES = 20
const MAX_HISTORY_BYTES = 100 * 1024 * 1024

function captureProjectSnapshot(projectId: number): ProjectSnapshot {
  const select = (sql: string) => db.prepare(sql).all(projectId) as Array<Record<string, unknown>>
  return {
    version: 1,
    projectId,
    project: select('SELECT id, name, created_at, updated_at FROM show_projects WHERE id = ? ORDER BY id'),
    projectTheme: select('SELECT project_id, theme_json, updated_at FROM show_project_themes WHERE project_id = ? ORDER BY project_id'),
    automation: select('SELECT project_id, config_json FROM show_project_automation WHERE project_id = ? ORDER BY project_id'),
    playlists: select('SELECT id, project_id, name, order_num, legacy_schedule_id FROM show_playlists WHERE project_id = ? ORDER BY id'),
    legacyScheduleItems: select('SELECT id, schedule_id, item_type, content, order_num FROM schedule_items WHERE schedule_id IN (SELECT legacy_schedule_id FROM show_playlists WHERE project_id = ? AND legacy_schedule_id IS NOT NULL) ORDER BY id'),
    cues: select('SELECT id, playlist_id, cue_type, title, source_id, content_json, order_num, notes, transition_json, actions_json, legacy_schedule_item_id FROM show_cues WHERE playlist_id IN (SELECT id FROM show_playlists WHERE project_id = ?) ORDER BY id'),
    slides: select('SELECT id, project_id, cue_id, title, canvas_json, transition_json, theme_json, metadata_json, order_num, updated_at FROM show_slides WHERE project_id = ? ORDER BY id'),
    layers: select('SELECT id, slide_id, name, visible, locked, opacity, blend_mode, order_num FROM show_layers WHERE slide_id IN (SELECT id FROM show_slides WHERE project_id = ?) ORDER BY id'),
    elements: select('SELECT id, layer_id, element_type, name, group_id, x, y, width, height, rotation, visible, locked, opacity, content_json, order_num FROM show_elements WHERE layer_id IN (SELECT l.id FROM show_layers l JOIN show_slides s ON s.id = l.slide_id WHERE s.project_id = ?) ORDER BY id'),
    looks: select('SELECT id, project_id, output_id, name, config_json FROM show_looks WHERE project_id = ? ORDER BY id'),
    templates: select('SELECT id, project_id, name, template_json, created_at FROM show_templates WHERE project_id = ? ORDER BY id'),
    macros: select('SELECT id, project_id, name, actions_json, created_at, updated_at FROM show_macros WHERE project_id = ? ORDER BY id'),
    timers: select('SELECT id, project_id, name, mode, duration_seconds, settings_json FROM show_timers WHERE project_id = ? ORDER BY id'),
    stageLayouts: select('SELECT id, project_id, output_id, name, config_json FROM show_stage_layouts WHERE project_id = ? ORDER BY id'),
  }
}

function restoreProjectSnapshot(projectId: number, input: unknown): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Project history snapshot is invalid.')
  const snapshot = input as Partial<ProjectSnapshot>
  const tableKeys: Array<keyof ProjectSnapshot> = ['project', 'projectTheme', 'playlists', 'legacyScheduleItems', 'cues', 'slides', 'layers', 'elements', 'looks', 'templates', 'macros', 'timers', 'stageLayouts']
  if (snapshot.automation !== undefined && !Array.isArray(snapshot.automation)) throw new Error('Project history automation data is invalid.')
  if (snapshot.version !== 1 || snapshot.projectId !== projectId || tableKeys.some((key) => !Array.isArray(snapshot[key]))) {
    throw new Error('Project history snapshot does not match this project or version.')
  }
  const data = snapshot as ProjectSnapshot
  if (tableKeys.some((key) => (data[key] as unknown[]).length > 100_000)) throw new Error('Project history snapshot contains too many records.')
  if (data.automation && data.automation.length > 1) throw new Error('Project history automation data is invalid.')
  const automation = data.automation === undefined ? getProjectAutomation(projectId) : normalizeAutomationSchedule(parseJson(String(data.automation[0]?.config_json || '{}'), {}))
  const macroIds = new Set(data.macros.map((row) => Number(row.id)))
  for (const event of [...automation.calendar, ...automation.timelines.flatMap((timeline) => timeline.events)]) if (!macroIds.has(event.macroId)) throw new Error(`Project history would remove a macro referenced by automation (${event.macroId}).`)
  const project = data.project[0]
  if (!project || Number(project.id) !== projectId) throw new Error('Project history snapshot is missing its project row.')
  const currentLegacyScheduleIds = (db.prepare('SELECT legacy_schedule_id FROM show_playlists WHERE project_id = ? AND legacy_schedule_id IS NOT NULL').all(projectId) as Array<{ legacy_schedule_id: number }>).map((row) => row.legacy_schedule_id)
  const snapshotLegacyScheduleIds = data.playlists.flatMap((row) => row.legacy_schedule_id == null ? [] : [Number(row.legacy_schedule_id)])
  const legacyScheduleIds = Array.from(new Set([...currentLegacyScheduleIds, ...snapshotLegacyScheduleIds]))
  const timerRuntime = new Map((db.prepare('SELECT id, active, started_at, deadline_at FROM show_timers WHERE project_id = ?').all(projectId) as Array<{ id: number; active: number; started_at: string | null; deadline_at: string | null }>)
    .map((timer) => [timer.id, timer]))

  db.prepare('UPDATE show_projects SET name = ?, created_at = ?, updated_at = ? WHERE id = ?')
    .run(project.name, project.created_at, project.updated_at, projectId)

  db.prepare('DELETE FROM show_elements WHERE layer_id IN (SELECT l.id FROM show_layers l JOIN show_slides s ON s.id = l.slide_id WHERE s.project_id = ?)').run(projectId)
  db.prepare('DELETE FROM show_layers WHERE slide_id IN (SELECT id FROM show_slides WHERE project_id = ?)').run(projectId)
  db.prepare('DELETE FROM show_slides WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_cues WHERE playlist_id IN (SELECT id FROM show_playlists WHERE project_id = ?)').run(projectId)
  db.prepare('DELETE FROM show_playlists WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_project_themes WHERE project_id = ?').run(projectId)
  if (data.automation !== undefined) db.prepare('DELETE FROM show_project_automation WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_looks WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_templates WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_macros WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_timers WHERE project_id = ?').run(projectId)
  db.prepare('DELETE FROM show_stage_layouts WHERE project_id = ?').run(projectId)
  for (const scheduleId of legacyScheduleIds) db.prepare('DELETE FROM schedule_items WHERE schedule_id = ?').run(scheduleId)

  const insert = (table: string, columns: string[], rows: Array<Record<string, unknown>>) => {
    if (!rows.length) return
    const statement = db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
    for (const row of rows) statement.run(...columns.map((column) => row[column]))
  }
  insert('show_project_themes', ['project_id', 'theme_json', 'updated_at'], data.projectTheme)
  if (data.automation !== undefined) insert('show_project_automation', ['project_id', 'config_json'], data.automation)
  insert('show_playlists', ['id', 'project_id', 'name', 'order_num', 'legacy_schedule_id'], data.playlists)
  insert('schedule_items', ['id', 'schedule_id', 'item_type', 'content', 'order_num'], data.legacyScheduleItems)
  insert('show_cues', ['id', 'playlist_id', 'cue_type', 'title', 'source_id', 'content_json', 'order_num', 'notes', 'transition_json', 'actions_json', 'legacy_schedule_item_id'], data.cues)
  insert('show_slides', ['id', 'project_id', 'cue_id', 'title', 'canvas_json', 'transition_json', 'theme_json', 'metadata_json', 'order_num', 'updated_at'], data.slides)
  insert('show_layers', ['id', 'slide_id', 'name', 'visible', 'locked', 'opacity', 'blend_mode', 'order_num'], data.layers)
  insert('show_elements', ['id', 'layer_id', 'element_type', 'name', 'group_id', 'x', 'y', 'width', 'height', 'rotation', 'visible', 'locked', 'opacity', 'content_json', 'order_num'], data.elements)
  insert('show_looks', ['id', 'project_id', 'output_id', 'name', 'config_json'], data.looks)
  insert('show_templates', ['id', 'project_id', 'name', 'template_json', 'created_at'], data.templates)
  insert('show_macros', ['id', 'project_id', 'name', 'actions_json', 'created_at', 'updated_at'], data.macros)
  insert('show_timers', ['id', 'project_id', 'name', 'mode', 'duration_seconds', 'active', 'started_at', 'deadline_at', 'settings_json'], data.timers.map((timer) => {
    const runtime = timerRuntime.get(Number(timer.id))
    return { ...timer, active: runtime?.active ?? 0, started_at: runtime?.started_at ?? null, deadline_at: runtime?.deadline_at ?? null }
  }))
  insert('show_stage_layouts', ['id', 'project_id', 'output_id', 'name', 'config_json'], data.stageLayouts)
}

function projectHistoryStatus(projectId: number): ProjectHistoryStatus {
  const state = db.prepare('SELECT cursor_id FROM show_project_history_state WHERE project_id = ?').get(projectId) as { cursor_id: number } | undefined
  const cursor = state?.cursor_id || 0
  const undo = cursor ? db.prepare('SELECT label FROM show_project_history WHERE project_id = ? AND id = ?').get(projectId, cursor) as { label: string } | undefined : undefined
  const redo = db.prepare('SELECT id, label FROM show_project_history WHERE project_id = ? AND id > ? ORDER BY id LIMIT 1').get(projectId, cursor) as { id: number; label: string } | undefined
  return { canUndo: Boolean(undo), canRedo: Boolean(redo), undoLabel: undo?.label || null, redoLabel: redo?.label || null }
}

export function withProjectHistory<T>(projectId: number, labelInput: string, operation: () => T): T {
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !db.prepare('SELECT id FROM show_projects WHERE id = ?').get(projectId)) {
    throw new Error('Project not found for history tracking.')
  }
  const label = String(labelInput || 'Edit project').trim().slice(0, 120) || 'Edit project'
  const recordTx = db.transaction(() => {
    const before = captureProjectSnapshot(projectId)
    const beforeJson = JSON.stringify(before)
    if (Buffer.byteLength(beforeJson, 'utf8') > MAX_HISTORY_SNAPSHOT_BYTES) throw new Error('This project is too large for a safe undo snapshot. Split the edit or use a project bundle backup first.')
    const result = operation()
    const afterJson = JSON.stringify(captureProjectSnapshot(projectId))
    if (beforeJson === afterJson) return result
    if (Buffer.byteLength(afterJson, 'utf8') > MAX_HISTORY_SNAPSHOT_BYTES) throw new Error('The updated project is too large for a safe undo snapshot. The edit was not saved.')

    const state = db.prepare('SELECT cursor_id FROM show_project_history_state WHERE project_id = ?').get(projectId) as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    db.prepare('DELETE FROM show_project_history WHERE project_id = ? AND id > ?').run(projectId, cursor)
    const saved = db.prepare('INSERT INTO show_project_history (project_id, label, before_json, after_json) VALUES (?, ?, ?, ?)')
      .run(projectId, label, beforeJson, afterJson)
    const entryId = Number(saved.lastInsertRowid)
    db.prepare(`
      INSERT INTO show_project_history_state (project_id, cursor_id) VALUES (?, ?)
      ON CONFLICT(project_id) DO UPDATE SET cursor_id = excluded.cursor_id
    `).run(projectId, entryId)

    const entries = db.prepare('SELECT id, length(before_json) + length(after_json) AS bytes FROM show_project_history WHERE project_id = ? ORDER BY id DESC').all(projectId) as Array<{ id: number; bytes: number }>
    const retained = new Set<number>()
    let retainedBytes = 0
    for (const entry of entries) {
      if (retained.size >= MAX_HISTORY_ENTRIES || retainedBytes + entry.bytes > MAX_HISTORY_BYTES) break
      retained.add(entry.id)
      retainedBytes += entry.bytes
    }
    db.prepare(`DELETE FROM show_project_history WHERE project_id = ? AND id NOT IN (${retained.size ? [...retained].map(() => '?').join(', ') : 'NULL'})`)
      .run(projectId, ...retained)
    return result
  })
  return recordTx()
}

export function getProjectHistoryStatus(projectId: number): ProjectHistoryStatus {
  if (!Number.isSafeInteger(projectId) || projectId < 1) return { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }
  return projectHistoryStatus(projectId)
}

export function undoProjectHistory(projectId: number): ProjectHistoryStatus {
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw new Error('Project id is invalid.')
  const undoTx = db.transaction(() => {
    const state = db.prepare('SELECT cursor_id FROM show_project_history_state WHERE project_id = ?').get(projectId) as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    if (!cursor) return projectHistoryStatus(projectId)
    const entry = db.prepare('SELECT id, before_json FROM show_project_history WHERE project_id = ? AND id = ?').get(projectId, cursor) as { id: number; before_json: string } | undefined
    if (!entry) return projectHistoryStatus(projectId)
    restoreProjectSnapshot(projectId, JSON.parse(entry.before_json))
    const previous = db.prepare('SELECT MAX(id) AS id FROM show_project_history WHERE project_id = ? AND id < ?').get(projectId, entry.id) as { id: number | null }
    db.prepare('UPDATE show_project_history_state SET cursor_id = ? WHERE project_id = ?').run(previous.id || 0, projectId)
    return projectHistoryStatus(projectId)
  })
  return undoTx()
}

export function redoProjectHistory(projectId: number): ProjectHistoryStatus {
  if (!Number.isSafeInteger(projectId) || projectId < 1) throw new Error('Project id is invalid.')
  const redoTx = db.transaction(() => {
    const state = db.prepare('SELECT cursor_id FROM show_project_history_state WHERE project_id = ?').get(projectId) as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    const entry = db.prepare('SELECT id, after_json FROM show_project_history WHERE project_id = ? AND id > ? ORDER BY id LIMIT 1').get(projectId, cursor) as { id: number; after_json: string } | undefined
    if (!entry) return projectHistoryStatus(projectId)
    restoreProjectSnapshot(projectId, JSON.parse(entry.after_json))
    db.prepare('UPDATE show_project_history_state SET cursor_id = ? WHERE project_id = ?').run(entry.id, projectId)
    return projectHistoryStatus(projectId)
  })
  return redoTx()
}

type SharedHistoryStatus = {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}

export type SharedHistoryTable = 'songs' | 'song_sections' | 'media_assets' | 'media_folders' | 'themes' | 'show_outputs'
type SharedHistoryChange = {
  table: SharedHistoryTable
  id: number
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}
type SharedHistorySnapshot = { version: 1; changes: SharedHistoryChange[] }

const SHARED_HISTORY_TABLES: Array<{ name: SharedHistoryTable; columns: string[] }> = [
  { name: 'songs', columns: ['id', 'title', 'artist', 'tempo', 'key'] },
  { name: 'song_sections', columns: ['id', 'song_id', 'type', 'content', 'order_num'] },
  { name: 'media_assets', columns: ['id', 'path', 'type', 'name', 'thumbnail', 'duration', 'folder_id', 'tags'] },
  { name: 'media_folders', columns: ['id', 'name', 'parent_id'] },
  { name: 'themes', columns: ['id', 'name', 'background', 'text_style', 'backgroundImage', 'text_color', 'font_size', 'settings_json'] },
  { name: 'show_outputs', columns: ['id', 'name', 'role', 'display_id', 'active', 'settings_json'] },
]
const MAX_SHARED_HISTORY_ENTRY_BYTES = 20 * 1024 * 1024
const MAX_SHARED_HISTORY_ENTRIES = 30
const MAX_SHARED_HISTORY_BYTES = 60 * 1024 * 1024

function captureSharedLibrarySnapshot(tables: SharedHistoryTable[]): Map<SharedHistoryTable, Array<Record<string, unknown>>> {
  return new Map(SHARED_HISTORY_TABLES.filter(({ name }) => tables.includes(name)).map(({ name }) => [
    name,
    db.prepare(`SELECT * FROM ${name} ORDER BY id`).all() as Array<Record<string, unknown>>,
  ]))
}

function diffSharedLibrarySnapshots(
  before: Map<SharedHistoryTable, Array<Record<string, unknown>>>,
  after: Map<SharedHistoryTable, Array<Record<string, unknown>>>,
): SharedHistoryChange[] {
  const changes: SharedHistoryChange[] = []
  for (const { name } of SHARED_HISTORY_TABLES) {
    const beforeRows = new Map((before.get(name) || []).map((row) => [Number(row.id), row]))
    const afterRows = new Map((after.get(name) || []).map((row) => [Number(row.id), row]))
    const ids = new Set([...beforeRows.keys(), ...afterRows.keys()])
    for (const id of ids) {
      const beforeRow = beforeRows.get(id) || null
      const afterRow = afterRows.get(id) || null
      if (JSON.stringify(beforeRow) === JSON.stringify(afterRow)) continue
      changes.push({ table: name, id, before: beforeRow, after: afterRow })
    }
  }
  return changes
}

function sharedHistoryStatus(): SharedHistoryStatus {
  const state = db.prepare('SELECT cursor_id FROM show_shared_history_state WHERE id = 1').get() as { cursor_id: number } | undefined
  const cursor = state?.cursor_id || 0
  const undo = cursor ? db.prepare('SELECT label FROM show_shared_history WHERE id = ?').get(cursor) as { label: string } | undefined : undefined
  const redo = db.prepare('SELECT id, label FROM show_shared_history WHERE id > ? ORDER BY id LIMIT 1').get(cursor) as { id: number; label: string } | undefined
  return { canUndo: Boolean(undo), canRedo: Boolean(redo), undoLabel: undo?.label || null, redoLabel: redo?.label || null }
}

export function withSharedHistory<T>(labelInput: string, operation: () => T, scope: SharedHistoryTable[] = SHARED_HISTORY_TABLES.map(({ name }) => name)): T {
  const label = String(labelInput || 'Edit shared library').trim().slice(0, 120) || 'Edit shared library'
  const allowed = new Set(SHARED_HISTORY_TABLES.map(({ name }) => name))
  const tables = Array.from(new Set(scope))
  if (!tables.length || tables.some((table) => !allowed.has(table))) throw new Error('Shared history scope is invalid.')
  const recordTx = db.transaction(() => {
    const before = captureSharedLibrarySnapshot(tables)
    const result = operation()
    const changes = diffSharedLibrarySnapshots(before, captureSharedLibrarySnapshot(tables))
    if (!changes.length) return result
    const snapshot: SharedHistorySnapshot = { version: 1, changes }
    const beforeJson = JSON.stringify({ version: 1, changes: changes.map((change) => ({ ...change, after: null })) })
    const afterJson = JSON.stringify(snapshot)
    if (Buffer.byteLength(beforeJson, 'utf8') > MAX_SHARED_HISTORY_ENTRY_BYTES || Buffer.byteLength(afterJson, 'utf8') > MAX_SHARED_HISTORY_ENTRY_BYTES) {
      throw new Error('This shared-library change is too large to add to undo history. The edit was not saved.')
    }

    const state = db.prepare('SELECT cursor_id FROM show_shared_history_state WHERE id = 1').get() as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    db.prepare('DELETE FROM show_shared_history WHERE id > ?').run(cursor)
    const saved = db.prepare('INSERT INTO show_shared_history (label, before_json, after_json) VALUES (?, ?, ?)')
      .run(label, beforeJson, afterJson)
    const entryId = Number(saved.lastInsertRowid)
    db.prepare(`
      INSERT INTO show_shared_history_state (id, cursor_id) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET cursor_id = excluded.cursor_id
    `).run(entryId)

    const entries = db.prepare('SELECT id, length(CAST(before_json AS BLOB)) + length(CAST(after_json AS BLOB)) AS bytes FROM show_shared_history ORDER BY id DESC').all() as Array<{ id: number; bytes: number }>
    const retained = new Set<number>()
    let retainedBytes = 0
    for (const entry of entries) {
      if (retained.size >= MAX_SHARED_HISTORY_ENTRIES || retainedBytes + entry.bytes > MAX_SHARED_HISTORY_BYTES) break
      retained.add(entry.id)
      retainedBytes += entry.bytes
    }
    db.prepare(`DELETE FROM show_shared_history WHERE id NOT IN (${retained.size ? [...retained].map(() => '?').join(', ') : 'NULL'})`)
      .run(...retained)
    return result
  })
  return recordTx()
}

export function getSharedHistoryStatus(): SharedHistoryStatus {
  return sharedHistoryStatus()
}

function restoreSharedHistoryChanges(input: unknown, direction: 'before' | 'after'): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Shared history snapshot is invalid.')
  const snapshot = input as Partial<SharedHistorySnapshot>
  const allowed = new Set(SHARED_HISTORY_TABLES.map(({ name }) => name))
  if (snapshot.version !== 1 || !Array.isArray(snapshot.changes) || snapshot.changes.length > 50_000) {
    throw new Error('Shared history snapshot does not match this version or size limit.')
  }
  const changes = snapshot.changes as SharedHistoryChange[]
  for (const change of changes) {
    if (!change || !allowed.has(change.table) || !Number.isSafeInteger(change.id) || change.id < 1) throw new Error('Shared history snapshot contains an invalid row reference.')
    const columns = SHARED_HISTORY_TABLES.find(({ name }) => name === change.table)!.columns
    for (const row of [change.before, change.after]) {
      if (row !== null && (!row || typeof row !== 'object' || Array.isArray(row) || Number(row.id) !== change.id || columns.some((column) => !(column in row)))) {
        throw new Error('Shared history snapshot contains an invalid row.')
      }
    }
  }

  const target = (change: SharedHistoryChange) => change[direction]
  const deleting = changes.filter((change) => target(change) === null)
  const tableRank: Record<SharedHistoryTable, number> = {
    song_sections: 0,
    songs: 1,
    media_assets: 2,
    media_folders: 3,
    themes: 4,
    show_outputs: 5,
  }
  deleting.sort((left, right) => tableRank[left.table] - tableRank[right.table])
  for (const change of deleting) {
    if (change.table === 'show_outputs') {
      const look = db.prepare('SELECT 1 FROM show_looks WHERE output_id = ? LIMIT 1').get(change.id)
      const layout = db.prepare('SELECT 1 FROM show_stage_layouts WHERE output_id = ? LIMIT 1').get(change.id)
      if (look || layout) throw new Error(`Output ${change.id} is now used by a project Look or stage layout. Remove that dependency before undoing its creation.`)
    }
    db.prepare(`DELETE FROM ${change.table} WHERE id = ?`).run(change.id)
  }

  const inserting = changes.filter((change) => target(change) !== null)
  const insertRank: Record<SharedHistoryTable, number> = {
    songs: 0,
    media_folders: 1,
    show_outputs: 2,
    themes: 3,
    song_sections: 4,
    media_assets: 5,
  }
  inserting.sort((left, right) => insertRank[left.table] - insertRank[right.table] || left.id - right.id)
  for (const change of inserting) {
    const row = target(change) as Record<string, unknown>
    const columns = SHARED_HISTORY_TABLES.find(({ name }) => name === change.table)!.columns
    const values = columns.map((column) => row[column] ?? null)
    const assignments = columns.filter((column) => column !== 'id').map((column) => `${column} = excluded.${column}`).join(', ')
    db.prepare(`INSERT INTO ${change.table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${assignments}`)
      .run(...values)
  }
}

export function undoSharedHistory(): SharedHistoryStatus {
  const undoTx = db.transaction(() => {
    const state = db.prepare('SELECT cursor_id FROM show_shared_history_state WHERE id = 1').get() as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    if (!cursor) return sharedHistoryStatus()
    const entry = db.prepare('SELECT id, before_json FROM show_shared_history WHERE id = ?').get(cursor) as { id: number; before_json: string } | undefined
    if (!entry) return sharedHistoryStatus()
    restoreSharedHistoryChanges(JSON.parse(entry.before_json), 'before')
    const previous = db.prepare('SELECT MAX(id) AS id FROM show_shared_history WHERE id < ?').get(entry.id) as { id: number | null }
    db.prepare('UPDATE show_shared_history_state SET cursor_id = ? WHERE id = 1').run(previous.id || 0)
    return sharedHistoryStatus()
  })
  return undoTx()
}

export function redoSharedHistory(): SharedHistoryStatus {
  const redoTx = db.transaction(() => {
    const state = db.prepare('SELECT cursor_id FROM show_shared_history_state WHERE id = 1').get() as { cursor_id: number } | undefined
    const cursor = state?.cursor_id || 0
    const entry = db.prepare('SELECT id, after_json FROM show_shared_history WHERE id > ? ORDER BY id LIMIT 1').get(cursor) as { id: number; after_json: string } | undefined
    if (!entry) return sharedHistoryStatus()
    restoreSharedHistoryChanges(JSON.parse(entry.after_json), 'after')
    db.prepare('UPDATE show_shared_history_state SET cursor_id = ? WHERE id = 1').run(entry.id)
    return sharedHistoryStatus()
  })
  return redoTx()
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      const codePoint = Number(decimal)
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ''
    })
    .replace(/&#x([\da-f]+);/gi, (_match, hexadecimal: string) => {
      const codePoint = Number.parseInt(hexadecimal, 16)
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ''
    })
}

function richTextAsPlainText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return decodeHtmlEntities(value
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ''))
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function mediaLabelFromContent(content: Record<string, unknown>): string {
  const source = [content.src, content.mediaPath, content.path].find((value) => typeof value === 'string' && value.trim())
  if (typeof source !== 'string') return ''
  const filename = source.replace(/\\/g, '/').split('/').pop()?.trim()
  return filename ? `[Media: ${filename}]` : ''
}

export function exportProjectText(projectId: number): { name: string; text: string } {
  const workspace = getProjectWorkspace(projectId)
  const lines: string[] = []
  let outputBytes = 0
  const appendLines = (...items: string[]) => {
    for (const item of items) {
      outputBytes += Buffer.byteLength(item, 'utf8') + 1
      if (outputBytes > 50 * 1024 * 1024) throw new Error('Text export exceeds the 50 MB limit.')
      lines.push(item)
    }
  }
  const appendPrefixedLines = (value: string, prefix: string) => {
    let start = 0
    for (let index = 0; index <= value.length; index++) {
      if (index !== value.length && value[index] !== '\n') continue
      appendLines(`${prefix}${value.slice(start, index).replace(/\r$/, '')}`)
      start = index + 1
    }
  }
  appendLines(workspace.project.name, '='.repeat(Math.max(1, Math.min(80, Array.from(workspace.project.name).length))), '')
  const scenesForCue = db.prepare('SELECT id FROM show_slides WHERE project_id = ? AND cue_id = ? ORDER BY order_num, id')
  const unassignedScenes = db.prepare('SELECT id FROM show_slides WHERE project_id = ? AND cue_id IS NULL ORDER BY order_num, id').all(projectId) as Array<{ id: number }>
  const appendScene = (slideId: number) => {
    const scene = getPresentationScene(slideId)
    appendLines(`  Slide: ${scene.title || 'Untitled slide'}`)
    for (const layer of scene.layers) {
      for (const element of layer.elements) {
        const text = richTextAsPlainText(element.content.text)
        const reference = richTextAsPlainText(element.content.reference)
        if (!text && !reference && !['image', 'video', 'audio'].includes(element.type)) continue
        if (reference) appendLines(`    ${reference}`)
        if (text) appendPrefixedLines(text, '    ')
        const mediaLabel = mediaLabelFromContent(element.content)
        if (mediaLabel) appendLines(`    ${mediaLabel}`)
      }
    }
    appendLines('')
  }

  for (const playlist of workspace.playlists) {
    appendLines(`Playlist: ${playlist.name}`, '-'.repeat(Math.max(1, Math.min(80, Array.from(playlist.name).length))))
    if (!playlist.cues.length) appendLines('(No cues)', '')
    for (const cue of playlist.cues) {
      appendLines(`${cue.order}. ${cue.title} [${cue.type}]`)
      if (cue.notes.trim()) appendPrefixedLines(cue.notes.trim(), '   Note: ')
      const cueText = richTextAsPlainText(cue.content.text)
      const reference = richTextAsPlainText(cue.content.reference)
      if (reference) appendLines(`   ${reference}`)
      if (cueText) appendPrefixedLines(cueText, '   ')
      const cueMedia = mediaLabelFromContent(cue.content)
      if (cueMedia) appendLines(`   ${cueMedia}`)
      appendLines('')
      for (const row of scenesForCue.all(projectId, cue.id) as Array<{ id: number }>) appendScene(row.id)
    }
    appendLines('')
  }

  if (unassignedScenes.length) {
    appendLines('Unassigned slides', '-----------------')
    for (const row of unassignedScenes) appendScene(row.id)
  }
  const text = `${lines.join('\n').trimEnd()}\n`
  return { name: workspace.project.name, text }
}
