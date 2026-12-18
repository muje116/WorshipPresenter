export type TriggerAction = Record<string, unknown> & { type: string; value?: unknown }
export type ActionTrigger = 'live' | 'preview' | 'end'
export type SlideActions = Partial<Record<ActionTrigger, TriggerAction[]>>

export const ACTION_TRIGGERS: ActionTrigger[] = ['live', 'preview', 'end']
export const ACTION_OPTIONS = [
  { type: 'stage.message', label: 'Stage message', field: 'text' },
  { type: 'macro.run', label: 'Run saved macro', field: 'number' },
  { type: 'cue.select', label: 'Preview cue', field: 'number' },
  { type: 'cue.live', label: 'Take preview live' },
  { type: 'cue.next', label: 'Next cue live' },
  { type: 'cue.previous', label: 'Previous cue live' },
  { type: 'media.play', label: 'Play output media' },
  { type: 'media.pause', label: 'Pause output media' },
  { type: 'media.stop', label: 'Stop output media' },
  { type: 'media.mute', label: 'Mute output media' },
  { type: 'media.unmute', label: 'Unmute output media' },
  { type: 'media.seek', label: 'Seek output media', field: 'number' },
  { type: 'layer.visibility', label: 'Set layer visibility', field: 'layer' },
  { type: 'output.black', label: 'Black outputs' },
  { type: 'output.logo', label: 'Show logo' },
  { type: 'output.clear', label: 'Clear override' },
  { type: 'timer.start', label: 'Start timer (seconds)', field: 'number' },
  { type: 'timer.stop', label: 'Stop timer' },
  { type: 'delay', label: 'Wait (milliseconds)', field: 'number' },
] as const

export function normalizeTriggerActions(value: unknown, limit = 32): TriggerAction[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, limit).flatMap((item): TriggerAction[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.type !== 'string') return []
    if (!/^[a-z][a-z0-9_.-]{0,79}$/.test(item.type)) return []
    const type = item.type
    const result: TriggerAction = { type }
    if (item.value !== undefined) {
      if (typeof item.value === 'string') result.value = item.value.slice(0, 500)
      else if (typeof item.value === 'number' && Number.isFinite(item.value)) result.value = item.value
      else if (typeof item.value === 'boolean') result.value = item.value
    }
    if (typeof item.layer === 'string') result.layer = item.layer.slice(0, 200)
    if (ACTION_TRIGGERS.includes(item.trigger as ActionTrigger)) result.trigger = item.trigger
    for (const key of ['host', 'address', 'valueType', 'messageType', 'port', 'channel', 'number', 'universe', 'startChannel', 'channels', 'values']) {
      if (typeof item[key] === 'string') result[key] = item[key].slice(0, 500)
      else if (typeof item[key] === 'number' && Number.isFinite(item[key])) result[key] = item[key]
      else if ((key === 'channels' || key === 'values') && Array.isArray(item[key])) result[key] = item[key].slice(0, 512).filter((entry) => typeof entry === 'number' && Number.isFinite(entry))
    }
    if (type === 'layer.visibility') result.visible = item.visible !== false
    for (const [key, entry] of Object.entries(item).slice(0, 32)) {
      if (key === 'type' || key === 'value' || key === 'layer' || key === 'trigger' || key === 'visible' || key === '__proto__' || key === 'constructor' || key === 'prototype' || key in result || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(key)) continue
      if (typeof entry === 'string') result[key] = entry.slice(0, 500)
      else if (typeof entry === 'number' && Number.isFinite(entry)) result[key] = entry
      else if (typeof entry === 'boolean') result[key] = entry
    }
    return [result]
  })
}

export function normalizeSlideActions(value: unknown): SlideActions {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return Object.fromEntries(ACTION_TRIGGERS.map((trigger) => [trigger, normalizeTriggerActions(source[trigger])]))
}

export function actionsForTrigger(value: unknown, trigger: ActionTrigger): TriggerAction[] {
  return normalizeSlideActions(value)[trigger] || []
}

export function sceneWithLayerVisibility<T extends { layers: Array<{ name: string; visible: boolean }> }>(scene: T, layer: string, visible: boolean): T {
  const target = layer.trim().toLowerCase()
  if (!target) return scene
  return { ...scene, layers: scene.layers.map((item) => item.name.trim().toLowerCase() === target ? { ...item, visible } : item) }
}

export function normalizeCueActions(value: unknown): TriggerAction[] {
  const counts: Record<ActionTrigger, number> = { live: 0, preview: 0, end: 0 }
  return normalizeTriggerActions(value, 1000).filter((action) => { const trigger = (action.trigger || 'live') as ActionTrigger; if (counts[trigger] >= 32) return false; counts[trigger] += 1; return true })
}

export function cueActionsForTrigger(value: unknown, trigger: ActionTrigger): TriggerAction[] {
  return normalizeCueActions(value).filter((action) => (action.trigger || 'live') === trigger)
}
