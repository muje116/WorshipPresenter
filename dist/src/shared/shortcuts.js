"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isShortcutActionName = exports.shortcutDisplayName = exports.shortcutMatches = exports.shortcutFromKeyboardEvent = exports.normalizeShortcutProfileState = exports.DEFAULT_SHORTCUT_PROFILE = exports.DEFAULT_SHORTCUT_BINDINGS = exports.SHORTCUT_ACTIONS = void 0;
exports.SHORTCUT_ACTIONS = [
    'livePreview',
    'previousCue',
    'nextCue',
    'commandPalette',
    'liveSongSlide',
];
exports.DEFAULT_SHORTCUT_BINDINGS = {
    livePreview: 'F5',
    previousCue: 'ArrowLeft',
    nextCue: 'ArrowRight',
    commandPalette: 'Mod+K',
    liveSongSlide: 'Enter',
};
exports.DEFAULT_SHORTCUT_PROFILE = {
    activeProfileId: 'default',
    profiles: [{ id: 'default', name: 'Default', bindings: exports.DEFAULT_SHORTCUT_BINDINGS }],
};
const isShortcutAction = (value) => exports.SHORTCUT_ACTIONS.includes(value);
const normalizeBinding = (value, fallback) => {
    if (typeof value !== 'string' || !value.trim())
        return fallback;
    const parts = value.split('+').map((part) => part.trim()).filter(Boolean);
    if (!parts.length)
        return fallback;
    const key = parts[parts.length - 1];
    const modifiers = new Set(parts.slice(0, -1).map((part) => part.toLowerCase()));
    const normalizedModifiers = [
        modifiers.has('mod') ? 'Mod' : '',
        modifiers.has('ctrl') ? 'Ctrl' : '',
        modifiers.has('alt') ? 'Alt' : '',
        modifiers.has('shift') ? 'Shift' : '',
    ].filter(Boolean);
    return [...normalizedModifiers, key === ' ' ? 'Space' : key].join('+');
};
const normalizeShortcutProfileState = (input) => {
    if (!input || typeof input !== 'object')
        return exports.DEFAULT_SHORTCUT_PROFILE;
    const value = input;
    const rawProfiles = Array.isArray(value.profiles) ? value.profiles : [];
    const profiles = rawProfiles.flatMap((raw, index) => {
        if (!raw || typeof raw !== 'object')
            return [];
        const profile = raw;
        const id = typeof profile.id === 'string' && profile.id.trim() ? profile.id : `profile-${index + 1}`;
        const rawBindings = profile.bindings && typeof profile.bindings === 'object' ? profile.bindings : {};
        const bindings = { ...exports.DEFAULT_SHORTCUT_BINDINGS };
        for (const action of exports.SHORTCUT_ACTIONS)
            bindings[action] = normalizeBinding(rawBindings[action], exports.DEFAULT_SHORTCUT_BINDINGS[action]);
        return [{ id, name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : `Profile ${index + 1}`, bindings }];
    });
    const uniqueProfiles = profiles.length ? profiles : exports.DEFAULT_SHORTCUT_PROFILE.profiles;
    const activeProfileId = uniqueProfiles.some((profile) => profile.id === value.activeProfileId)
        ? value.activeProfileId
        : uniqueProfiles[0].id;
    return { activeProfileId, profiles: uniqueProfiles };
};
exports.normalizeShortcutProfileState = normalizeShortcutProfileState;
const shortcutFromKeyboardEvent = (event) => {
    const key = event.key;
    if (!key || ['Control', 'Shift', 'Alt', 'Meta'].includes(key))
        return null;
    const modifiers = [
        event.ctrlKey || event.metaKey ? 'Mod' : '',
        event.ctrlKey && event.metaKey ? 'Ctrl' : '',
        event.altKey ? 'Alt' : '',
        event.shiftKey ? 'Shift' : '',
    ].filter(Boolean);
    const normalizedKey = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
    return [...modifiers, normalizedKey].join('+');
};
exports.shortcutFromKeyboardEvent = shortcutFromKeyboardEvent;
const shortcutMatches = (event, binding) => (0, exports.shortcutFromKeyboardEvent)(event) === normalizeBinding(binding, '');
exports.shortcutMatches = shortcutMatches;
const shortcutDisplayName = (binding) => binding.split('+').map((part) => part === 'Mod' ? 'Ctrl / ⌘' : part).join(' + ');
exports.shortcutDisplayName = shortcutDisplayName;
const isShortcutActionName = (value) => isShortcutAction(value);
exports.isShortcutActionName = isShortcutActionName;
