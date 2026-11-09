export const SHORTCUT_ACTIONS = [
  'livePreview',
  'previousCue',
  'nextCue',
  'commandPalette',
  'liveSongSlide',
] as const

export type ShortcutAction = typeof SHORTCUT_ACTIONS[number]
export type ShortcutBindings = Record<ShortcutAction, string>
export type ShortcutProfile = { id: string; name: string; bindings: ShortcutBindings }
export type ShortcutProfileState = { activeProfileId: string; profiles: ShortcutProfile[] }

export const DEFAULT_SHORTCUT_BINDINGS: ShortcutBindings = {
  livePreview: 'F5',
  previousCue: 'ArrowLeft',
  nextCue: 'ArrowRight',
  commandPalette: 'Mod+K',
  liveSongSlide: 'Enter',
}

export const DEFAULT_SHORTCUT_PROFILE: ShortcutProfileState = {
  activeProfileId: 'default',
  profiles: [{ id: 'default', name: 'Default', bindings: DEFAULT_SHORTCUT_BINDINGS }],
}

const isShortcutAction = (value: string): value is ShortcutAction =>
  (SHORTCUT_ACTIONS as readonly string[]).includes(value)

const normalizeBinding = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string' || !value.trim()) return fallback
  const parts = value.split('+').map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return fallback
  const key = parts[parts.length - 1]
  const modifiers = new Set(parts.slice(0, -1).map((part) => part.toLowerCase()))
  const normalizedModifiers = [
    modifiers.has('mod') ? 'Mod' : '',
    modifiers.has('ctrl') ? 'Ctrl' : '',
    modifiers.has('alt') ? 'Alt' : '',
    modifiers.has('shift') ? 'Shift' : '',
  ].filter(Boolean)
  return [...normalizedModifiers, key === ' ' ? 'Space' : key].join('+')
}

export const normalizeShortcutProfileState = (input: unknown): ShortcutProfileState => {
  if (!input || typeof input !== 'object') return DEFAULT_SHORTCUT_PROFILE
  const value = input as Partial<ShortcutProfileState>
  const rawProfiles = Array.isArray(value.profiles) ? value.profiles : []
  const profiles: ShortcutProfile[] = rawProfiles.flatMap((raw, index) => {
    if (!raw || typeof raw !== 'object') return []
    const profile = raw as Partial<ShortcutProfile>
    const id = typeof profile.id === 'string' && profile.id.trim() ? profile.id : `profile-${index + 1}`
    const rawBindings = profile.bindings && typeof profile.bindings === 'object' ? profile.bindings as Record<string, unknown> : {}
    const bindings = { ...DEFAULT_SHORTCUT_BINDINGS }
    for (const action of SHORTCUT_ACTIONS) bindings[action] = normalizeBinding(rawBindings[action], DEFAULT_SHORTCUT_BINDINGS[action])
    return [{ id, name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : `Profile ${index + 1}`, bindings }]
  })
  const uniqueProfiles = profiles.length ? profiles : DEFAULT_SHORTCUT_PROFILE.profiles
  const activeProfileId = uniqueProfiles.some((profile) => profile.id === value.activeProfileId)
    ? value.activeProfileId as string
    : uniqueProfiles[0].id
  return { activeProfileId, profiles: uniqueProfiles }
}

export const shortcutFromKeyboardEvent = (event: KeyboardEvent): string | null => {
  const key = event.key
  if (!key || ['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null
  const modifiers = [
    event.ctrlKey || event.metaKey ? 'Mod' : '',
    event.ctrlKey && event.metaKey ? 'Ctrl' : '',
    event.altKey ? 'Alt' : '',
    event.shiftKey ? 'Shift' : '',
  ].filter(Boolean)
  const normalizedKey = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key
  return [...modifiers, normalizedKey].join('+')
}

export const shortcutMatches = (event: KeyboardEvent, binding: string): boolean =>
  shortcutFromKeyboardEvent(event) === normalizeBinding(binding, '')

export const shortcutDisplayName = (binding: string): string =>
  binding.split('+').map((part) => part === 'Mod' ? 'Ctrl / ⌘' : part).join(' + ')

export const isShortcutActionName = (value: string): value is ShortcutAction => isShortcutAction(value)
