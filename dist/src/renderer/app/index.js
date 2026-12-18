"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const client_1 = require("react-dom/client");
const store_1 = require("./store");
const db_1 = require("./services/db");
const songSearch_1 = require("./services/songSearch");
const browserOutput_1 = require("./services/browserOutput");
const browserMedia_1 = require("./services/browserMedia");
const browserScenes_1 = require("./services/browserScenes");
const presentationScenes_1 = require("../../shared/presentationScenes");
const presentation_1 = require("../../shared/presentation");
const displays_1 = require("../../shared/displays");
const outputRoles_1 = require("../../shared/outputRoles");
const sceneQuickEdit_1 = require("../../shared/sceneQuickEdit");
const midiOutput_1 = require("./services/midiOutput");
const midiInput_1 = require("./services/midiInput");
const automationScheduler_1 = require("./services/automationScheduler");
const liveSources_1 = require("./services/liveSources");
const presentations_1 = require("./services/presentations");
const videoPreloader_1 = require("./services/videoPreloader");
const presentation_2 = require("../../shared/presentation");
const shortcuts_1 = require("../../shared/shortcuts");
const OutputView_1 = require("./components/OutputView");
const BiblePicker_1 = require("./components/BiblePicker");
const LiveScriptureWorkspace_1 = require("./components/LiveScriptureWorkspace");
const MediaLibrary_1 = require("./components/MediaLibrary");
const Notifications_1 = require("./components/Notifications");
const ConsoleWorkspace_1 = require("./components/ConsoleWorkspace");
const LibraryWorkspace_1 = require("./components/LibraryWorkspace");
const EditorWorkspace_1 = require("./components/EditorWorkspace");
const SceneDesigner_1 = require("./components/SceneDesigner");
const AutomationWorkspace_1 = require("./components/AutomationWorkspace");
const SettingsWorkspace_1 = require("./components/SettingsWorkspace");
const HelpWorkspace_1 = require("./components/HelpWorkspace");
const CommandPalette_1 = require("./components/CommandPalette");
const Dialog_1 = require("./components/Dialog");
const ui_1 = require("./components/ui");
const RichText_1 = require("./components/RichText");
require("./styles.css");
require("./live-scripture.css");
const OUTPUT_IDS = [1, 2];
const EMPTY_SHOW_CUES = [];
const cueAutoAdvanceSeconds = (cue) => {
    const seconds = Number(cue.content.autoAdvanceSeconds);
    return Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 3600 ? seconds : 0;
};
const NOTE_INDEX = {
    C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
    'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SHORTCUT_PROFILE_STORAGE_KEY = 'operator-shortcut-profiles';
const loadShortcutProfileState = () => {
    try {
        const saved = localStorage.getItem(SHORTCUT_PROFILE_STORAGE_KEY);
        return saved ? (0, shortcuts_1.normalizeShortcutProfileState)(JSON.parse(saved)) : shortcuts_1.DEFAULT_SHORTCUT_PROFILE;
    }
    catch {
        return shortcuts_1.DEFAULT_SHORTCUT_PROFILE;
    }
};
const normalizeMediaAsset = (asset) => ({
    id: Number(asset?.id || 0),
    path: String(asset?.path || ''),
    type: String(asset?.type || 'image'),
    name: asset?.name || String(asset?.path || '').split('\\').pop()?.split('/').pop() || 'Untitled',
    duration: asset?.duration,
});
const NAV_ITEMS = [
    { id: 'console', label: 'Console', icon: 'console', group: 'Live' },
    { id: 'library', label: 'Library', icon: 'library', group: 'Create' },
    { id: 'editor', label: 'Song Editor', icon: 'editor', group: 'Create' },
    { id: 'scenes', label: 'Slide Designer', icon: 'grid', group: 'Create' },
    { id: 'automation', label: 'Automation', icon: 'queue', group: 'Manage' },
    { id: 'scripture', label: 'Scripture', icon: 'scripture', group: 'Live' },
    { id: 'live-scripture', label: 'Live Scripture', icon: 'mic', group: 'Live' },
    { id: 'media', label: 'Media', icon: 'media', group: 'Create' },
    { id: 'settings', label: 'Settings', icon: 'settings', group: 'Manage' },
];
const PAGE_META = {
    console: { title: 'Console', subtitle: 'Control your worship experience' },
    library: { title: 'Song Library', subtitle: 'Manage and organize your worship songs' },
    editor: { title: 'Song Editor', subtitle: 'Create and edit your worship content' },
    scenes: { title: 'Slide Designer', subtitle: 'Compose project slides with layers and media' },
    automation: { title: 'Automation', subtitle: 'Build cue sequences and operator macros' },
    scripture: { title: 'Bible', subtitle: 'Display scripture with clarity and focus' },
    'live-scripture': { title: 'Live Scripture', subtitle: 'Listen, detect verses, and capture service notes' },
    media: { title: 'Media Assets', subtitle: 'Manage images, videos, and backgrounds' },
    settings: { title: 'Settings', subtitle: 'Configure displays, outputs, and preferences' },
    help: { title: 'Help', subtitle: 'Guides and operational shortcuts' },
};
const getOutId = () => {
    try {
        const q = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
        const value = q.get('out');
        return value ? Number(value) : 0;
    }
    catch {
        return 0;
    }
};
const stripChordMarkup = (text) => (0, RichText_1.richTextToPlainText)(text).replace(/\[([^\]]+)\]/g, '').replace(/\s+/g, ' ').trim();
const transposeChord = (chord, steps) => {
    const transposeRoot = (value) => {
        const match = value.match(/^([A-G])([#b]?)(.*)$/);
        if (!match)
            return value;
        const [, root, accidental, suffix] = match;
        const startIndex = NOTE_INDEX[`${root}${accidental || ''}`];
        if (startIndex == null)
            return value;
        const nextIndex = ((startIndex + steps) % 12 + 12) % 12;
        return `${NOTE_NAMES[nextIndex]}${suffix || ''}`;
    };
    const slash = chord.lastIndexOf('/');
    if (slash > 0) {
        const bass = chord.slice(slash + 1);
        if (/^[A-G](?:#|b)?$/i.test(bass))
            return `${transposeRoot(chord.slice(0, slash))}/${transposeRoot(bass)}`;
    }
    return transposeRoot(chord);
};
const transposeChordMarkup = (text, steps) => steps
    ? text.replace(/\[([^\]]+)\]/g, (_match, chord) => `[${transposeChord(chord, steps)}]`)
    : text;
const stageChordSequence = (text, steps) => {
    const chords = Array.from(transposeChordMarkup(text, steps).matchAll(/\[([^\]]+)\]/g), (match) => match[1].trim())
        .filter((chord) => /^[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|no|[0-9]+|\/|[+#b()-])*$/i.test(chord));
    return Array.from(new Set(chords)).join('  ·  ');
};
const splitPresentationText = (source, maxLines = 4, maxCharacters = 56) => {
    const plain = (0, RichText_1.richTextToPlainText)(source)
        .replace(/\[[^\]]+\]/g, '')
        .replace(/\r\n?/g, '\n')
        .trim();
    if (!plain)
        return [];
    const lines = [];
    const paragraphs = plain.split(/\n{2,}/);
    paragraphs.forEach((paragraph, paragraphIndex) => {
        const paragraphLines = paragraph.split('\n').map((line) => line.trim()).filter(Boolean);
        for (const line of paragraphLines) {
            const words = line.split(/\s+/);
            let wrapped = '';
            for (const word of words) {
                if (wrapped && `${wrapped} ${word}`.length > maxCharacters) {
                    lines.push(wrapped);
                    wrapped = word;
                }
                else {
                    wrapped = wrapped ? `${wrapped} ${word}` : word;
                }
            }
            if (wrapped)
                lines.push(wrapped);
        }
        if (paragraphIndex < paragraphs.length - 1)
            lines.push('');
    });
    const slides = [];
    let current = [];
    const flush = () => {
        const text = current.join('\n').replace(/^\n+|\n+$/g, '');
        if (text)
            slides.push(text);
        current = [];
    };
    for (const line of lines) {
        if (!line) {
            if (current.length && current[current.length - 1] !== '' && current.length < maxLines)
                current.push('');
            continue;
        }
        if (current.length >= maxLines)
            flush();
        current.push(line);
        if (current.length >= maxLines)
            flush();
    }
    flush();
    return slides;
};
const parseSongImport = (filePath, source) => {
    const fallbackTitle = filePath.split('\\').pop()?.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Imported Song';
    if (/\.usr$/i.test(filePath) || /^\s*\[File\]\s*$/im.test(source)) {
        const values = {};
        let inSong = false;
        let lastKey = '';
        for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
            const section = line.match(/^\s*\[([^\]]+)\]\s*$/);
            if (section) {
                if (/^S(?:\s|$)/i.test(section[1]))
                    inSong = true;
                else if (inSong)
                    break;
                lastKey = '';
                continue;
            }
            if (!inSong)
                continue;
            const entry = line.match(/^\s*([^=]+?)\s*=\s*(.*)$/);
            if (entry) {
                lastKey = entry[1].trim().toLowerCase();
                values[lastKey] = entry[2].trim();
            }
            else if (lastKey === 'words' && line.trim()) {
                values.words = `${values.words || ''}\n${line}`;
            }
        }
        const splitList = (value) => (value || '')
            .replace(/\\t|\/t/g, '\t')
            .split('\t')
            .map((item) => item.replace(/\\n|\/n/g, '\n').trim());
        const words = splitList(values.words).filter(Boolean);
        if (!words.length)
            throw new Error('This SongSelect USR file does not contain readable lyrics.');
        const fieldNames = splitList(values.fields);
        const sectionType = (label, index) => {
            const value = label.trim();
            const match = value.match(/^(?:v|verse)\s*(\d*)$/i);
            if (match)
                return `Verse${match[1] ? ` ${match[1]}` : ''}`;
            const aliases = { c: 'Chorus', chorus: 'Chorus', b: 'Bridge', bridge: 'Bridge', p: 'Pre-Chorus', 'pre-chorus': 'Pre-Chorus', i: 'Intro', intro: 'Intro', t: 'Tag', tag: 'Tag', e: 'Ending', ending: 'Ending', o: 'Outro', outro: 'Outro', m: 'Misc', misc: 'Misc' };
            const numbered = value.match(/^([a-z]+)\s*(\d+)$/i);
            if (numbered && aliases[numbered[1].toLowerCase()])
                return `${aliases[numbered[1].toLowerCase()]} ${numbered[2]}`;
            return aliases[value.toLowerCase()] || value || `Verse ${index + 1}`;
        };
        const sections = words.map((text, index) => ({ type: sectionType(fieldNames[index] || `Verse ${index + 1}`, index), text })).filter((section) => section.text);
        if (!sections.length)
            throw new Error('This SongSelect USR file does not contain readable lyrics.');
        return {
            title: values.title || fallbackTitle,
            artist: values.author || undefined,
            tempo: Number(values.tempo) || undefined,
            key: values.keys?.split(/[\t,;|]/)[0]?.trim() || undefined,
            sections,
        };
    }
    if (/\.xml$/i.test(filePath)) {
        const xml = new DOMParser().parseFromString(source, 'application/xml');
        if (xml.documentElement?.localName === 'parsererror' || xml.getElementsByTagName('parsererror').length)
            throw new Error('The XML song file is malformed.');
        const localName = (element) => (element.localName || element.tagName.split(':').pop() || '').toLowerCase();
        const descendants = (root, name) => Array.from(root.getElementsByTagName('*')).filter((element) => localName(element) === name.toLowerCase());
        const firstDescendant = (root, name) => descendants(root, name)[0] || null;
        const song = localName(xml.documentElement) === 'song' ? xml.documentElement : firstDescendant(xml.documentElement, 'song');
        const lyrics = song ? firstDescendant(song, 'lyrics') : null;
        if (!song || !lyrics)
            throw new Error('This XML file is not a supported OpenSong or OpenLyrics song.');
        const readNode = (node) => {
            if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE)
                return node.nodeValue || '';
            if (node.nodeType !== Node.ELEMENT_NODE)
                return '';
            const element = node;
            const tag = localName(element);
            if (tag === 'chord')
                return `[${element.getAttribute('name') || element.textContent || ''}]`;
            if (tag === 'br')
                return '\n';
            if (tag === 'lines') {
                const lineElements = Array.from(element.children).filter((child) => localName(child) === 'line');
                if (lineElements.length)
                    return lineElements.map((line) => Array.from(line.childNodes).map(readNode).join('').trim()).join('\n');
                return Array.from(element.childNodes).map(readNode).join('').replace(/[ \t]*\n[ \t]*/g, '\n').trim();
            }
            const inner = Array.from(element.childNodes).map(readNode).join('');
            return tag === 'p' || tag === 'line' ? `${inner.trim()}\n` : inner;
        };
        const sectionType = (name, index) => {
            const normalized = name.trim();
            const match = normalized.match(/^(?:v|verse)\s*(\d*)$/i);
            if (match)
                return `Verse${match[1] ? ` ${match[1]}` : ''}`;
            const aliases = { c: 'Chorus', chorus: 'Chorus', b: 'Bridge', bridge: 'Bridge', p: 'Pre-Chorus', 'pre-chorus': 'Pre-Chorus', i: 'Intro', intro: 'Intro', t: 'Tag', tag: 'Tag', o: 'Outro', outro: 'Outro' };
            const numberedAlias = normalized.match(/^([a-z])\s*(\d+)$/i);
            if (numberedAlias && aliases[numberedAlias[1].toLowerCase()])
                return `${aliases[numberedAlias[1].toLowerCase()]} ${numberedAlias[2]}`;
            return aliases[normalized.toLowerCase()] || normalized || `Verse ${index + 1}`;
        };
        const sections = descendants(lyrics, 'verse').map((verse, index) => ({
            type: sectionType(verse.getAttribute('name') || '', index),
            text: Array.from(verse.childNodes).map(readNode).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
        })).filter((section) => section.text);
        if (!sections.length)
            throw new Error('This XML song has no readable lyric sections.');
        const properties = firstDescendant(song, 'properties') || song;
        const titles = firstDescendant(properties, 'titles');
        const title = (titles && firstDescendant(titles, 'title')) || firstDescendant(song, 'title');
        const authors = firstDescendant(properties, 'authors');
        const authorElements = authors ? descendants(authors, 'author') : descendants(song, 'author');
        const author = authorElements.find((element) => element.getAttribute('type')?.toLowerCase() !== 'translator') || authorElements[0];
        const tempo = firstDescendant(properties, 'tempo') || firstDescendant(song, 'tempo');
        const key = firstDescendant(properties, 'key') || firstDescendant(song, 'key') || firstDescendant(song, 'key_of');
        return {
            title: title?.textContent?.trim() || fallbackTitle,
            artist: author?.textContent?.trim() || undefined,
            tempo: Number(tempo?.textContent) || undefined,
            key: key?.textContent?.trim() || undefined,
            sections,
        };
    }
    if (/\.json$/i.test(filePath)) {
        try {
            const parsed = JSON.parse(source);
            if (parsed && typeof parsed === 'object') {
                const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [{ type: 'Verse', text: parsed.text || parsed.lyrics || source }];
                const sections = rawSections.map((section, index) => ({
                    type: String(typeof section === 'string' ? `Verse ${index + 1}` : section.type || `Verse ${index + 1}`),
                    text: String(typeof section === 'string' ? section : section.text || section.content || ''),
                }));
                return { title: String(parsed.title || fallbackTitle), artist: parsed.artist ? String(parsed.artist) : undefined, tempo: Number(parsed.tempo) || undefined, key: parsed.key ? String(parsed.key) : undefined, sections: sections.length ? sections : [{ type: 'Verse', text: '' }] };
            }
        }
        catch { /* malformed JSON falls through to plain text */ }
    }
    const metadata = {};
    const lines = source.replace(/\{start_of_chorus\}/gi, '\n[Chorus]\n').replace(/\{start_of_verse(?:\s*:\s*([^}]+))?\}/gi, (_match, name) => `\n[${name ? `Verse ${name}` : 'Verse'}]\n`).split(/\r?\n/);
    const headings = /^(intro|verse(?:\s+\d+)?|pre-chorus|chorus|post-chorus|bridge|tag|outro|interlude|instrumental)$/i;
    const sections = [];
    let currentType = 'Verse';
    let currentLines = [];
    const flush = () => {
        const text = currentLines.join('\n').trim();
        if (text)
            sections.push({ type: currentType, text });
        currentLines = [];
    };
    for (const rawLine of lines) {
        const directive = rawLine.match(/^\{\s*([\w-]+)(?:\s*:\s*([^}]*))?\s*\}$/);
        if (directive) {
            const key = directive[1].toLowerCase();
            const value = String(directive[2] || '').trim();
            if (['title', 't', 'artist', 'subtitle', 'key', 'tempo'].includes(key) && value)
                metadata[key] = value;
            if (key === 'end_of_chorus' || key === 'end_of_verse') {
                flush();
                currentType = 'Verse';
            }
            continue;
        }
        const heading = rawLine.match(/^\[([^\]]+)\]$/);
        if (heading && headings.test(heading[1].trim())) {
            flush();
            currentType = heading[1].trim().replace(/\s+\d+$/i, (match) => ` ${match.trim()}`);
            continue;
        }
        if (/^\{end_of_(?:chorus|verse)\}$/i.test(rawLine.trim())) {
            flush();
            currentType = 'Verse';
            continue;
        }
        currentLines.push(rawLine);
    }
    flush();
    if (!sections.length) {
        const blocks = source.trim().split(/\r?\n\s*\r?\n/).map((text) => text.trim()).filter(Boolean);
        blocks.forEach((text, index) => sections.push({ type: index === 0 ? 'Verse' : `Verse ${index + 1}`, text }));
    }
    return {
        title: metadata.title || metadata.t || metadata.subtitle || fallbackTitle,
        artist: metadata.artist,
        tempo: Number(metadata.tempo) || undefined,
        key: metadata.key,
        sections: sections.length ? sections : [{ type: 'Verse', text: '' }],
    };
};
// ─── Inner App (needs DialogProvider) ────────────────────────────────────────
const AppInner = () => {
    const { show: showDialog } = (0, Dialog_1.useDialog)();
    const outId = getOutId();
    const isOutput = outId > 0;
    // Store selectors
    const songs = (0, store_1.useStore)((state) => state.songs);
    const schedule = (0, store_1.useStore)((state) => state.schedule);
    const theme = (0, store_1.useStore)((state) => state.theme);
    const currentSlide = (0, store_1.useStore)((state) => state.currentSlide);
    const liveSlide = (0, store_1.useStore)((state) => state.liveSlide);
    const undoStack = (0, store_1.useStore)((state) => state.undoStack);
    const redoStack = (0, store_1.useStore)((state) => state.redoStack);
    const looks = (0, store_1.useStore)((state) => state.looks);
    const addSong = (0, store_1.useStore)((state) => state.addSong);
    const addSongSection = (0, store_1.useStore)((state) => state.addSongSection);
    const moveSongSection = (0, store_1.useStore)((state) => state.moveSongSection);
    const updateSongSection = (0, store_1.useStore)((state) => state.updateSongSection);
    const updateSongTitle = (0, store_1.useStore)((state) => state.updateSongTitle);
    const deleteSong = (0, store_1.useStore)((state) => state.deleteSong);
    const deleteSongSection = (0, store_1.useStore)((state) => state.deleteSongSection);
    const setCurrentSlide = (0, store_1.useStore)((state) => state.setCurrentSlide);
    const setLiveSlide = (0, store_1.useStore)((state) => state.setLiveSlide);
    const pushSlideUndo = (0, store_1.useStore)((state) => state.pushSlideUndo);
    const undo = (0, store_1.useStore)((state) => state.undo);
    const redo = (0, store_1.useStore)((state) => state.redo);
    const setTheme = (0, store_1.useStore)((state) => state.setTheme);
    const applyPreset = (0, store_1.useStore)((state) => state.applyPreset);
    const saveTemplate = (0, store_1.useStore)((state) => state.saveTemplate);
    const setLook = (0, store_1.useStore)((state) => state.setLook);
    const outputConfigs = (0, store_1.useStore)((state) => state.outputConfigs);
    const updateOutputConfig = (0, store_1.useStore)((state) => state.updateOutputConfig);
    const displays = (0, store_1.useStore)((state) => state.displays);
    const setDisplays = (0, store_1.useStore)((state) => state.setDisplays);
    // UI state
    const [workspace, setWorkspace] = react_1.default.useState(() => {
        const requested = new URLSearchParams(window.location.search).get('workspace');
        if (requested === 'live-scripture' || requested === 'scripture' || requested === 'console')
            return requested;
        return window.worship ? 'console' : 'live-scripture';
    });
    const [showProjects, setShowProjects] = react_1.default.useState([]);
    const [savedThemes, setSavedThemes] = react_1.default.useState([]);
    const [activeProjectId, setActiveProjectId] = react_1.default.useState(null);
    const [themeLoadedProjectId, setThemeLoadedProjectId] = react_1.default.useState(null);
    const [projectWorkspace, setProjectWorkspace] = react_1.default.useState(null);
    const [activePlaylistId, setActivePlaylistId] = react_1.default.useState(null);
    const [previewCueId, setPreviewCueId] = react_1.default.useState(null);
    const [liveCueId, setLiveCueId] = react_1.default.useState(null);
    const [previewScene, setPreviewScene] = react_1.default.useState(null);
    const [liveScene, setLiveScene] = react_1.default.useState(null);
    const [stageMessage, setStageMessage] = react_1.default.useState('');
    const [stageTimer, setStageTimer] = react_1.default.useState(null);
    const [productionOverlays, setProductionOverlays] = react_1.default.useState(presentation_2.DEFAULT_PRODUCTION_OVERLAYS);
    const [stageLayouts, setStageLayouts] = react_1.default.useState({});
    const [remoteStatus, setRemoteStatus] = react_1.default.useState({ enabled: false, lanEnabled: false, port: 9090, token: '', roleTokens: { operator: '', stage: '', monitor: '' }, addresses: [] });
    const [clockValue, setClockValue] = react_1.default.useState(new Date());
    const [dragIndex, setDragIndex] = react_1.default.useState(null);
    const [selectedSongId, setSelectedSongId] = react_1.default.useState(songs[0]?.id ?? 0);
    const [selectedSectionId, setSelectedSectionId] = react_1.default.useState(null);
    const [showChords, setShowChords] = react_1.default.useState(true);
    const [transposeSteps, setTransposeSteps] = react_1.default.useState(0);
    const [songSearchQuery, setSongSearchQuery] = react_1.default.useState('');
    const [editorText, setEditorText] = react_1.default.useState('');
    const [editorType, setEditorType] = react_1.default.useState('Verse');
    const [songTitleDraft, setSongTitleDraft] = react_1.default.useState('');
    const [ndiEnabled, setNdiEnabled] = react_1.default.useState(false);
    const [ndiAvailable, setNdiAvailable] = react_1.default.useState(false);
    const [ndiReason, setNdiReason] = react_1.default.useState('Native NDI output is not available in this build.');
    const [outputStates, setOutputStates] = react_1.default.useState({});
    const [lockedOutputIds, setLockedOutputIds] = react_1.default.useState([]);
    const [isOnAir, setIsOnAir] = react_1.default.useState(false);
    const [presentationPaused, setPresentationPaused] = react_1.default.useState(false);
    const [speechState, setSpeechState] = react_1.default.useState('idle');
    const [mediaType, setMediaType] = react_1.default.useState('image');
    const [mediaAssets, setMediaAssets] = react_1.default.useState([]);
    const [mediaSearchQuery, setMediaSearchQuery] = react_1.default.useState('');
    const [mediaSort, setMediaSort] = react_1.default.useState('recent');
    const [mediaViewMode, setMediaViewMode] = react_1.default.useState('grid');
    const [selectedMediaId, setSelectedMediaId] = react_1.default.useState(null);
    const [isImportingMedia, setIsImportingMedia] = react_1.default.useState(false);
    const [bgManagerTab, setBgManagerTab] = react_1.default.useState('media');
    const [editorDragIndex, setEditorDragIndex] = react_1.default.useState(null);
    const [gradientStart, setGradientStart] = react_1.default.useState('#1a1a2e');
    const [gradientEnd, setGradientEnd] = react_1.default.useState('#0f4c75');
    const [activeOutputId, setActiveOutputId] = react_1.default.useState(1);
    const [aspectRatio, setAspectRatio] = react_1.default.useState('16:9');
    const [overscanPercent, setOverscanPercent] = react_1.default.useState(0);
    const [outputResolution, setOutputResolution] = react_1.default.useState('1920x1080');
    const [outputHardware] = react_1.default.useState('Built-in Display');
    const [shortcutProfileState, setShortcutProfileState] = react_1.default.useState(loadShortcutProfileState);
    const [librarySort, setLibrarySort] = react_1.default.useState('name');
    const [libraryViewMode, setLibraryViewMode] = react_1.default.useState('grid');
    const [bibleCount, setBibleCount] = react_1.default.useState(0);
    const [toasts, setToasts] = react_1.default.useState([]);
    const [paneSizes, setPaneSizes] = react_1.default.useState(() => {
        try {
            const raw = localStorage.getItem('operator-pane-sizes');
            if (!raw)
                return { consoleLeft: 320, consoleBottom: 210, editorLeft: 310, editorRight: 330 };
            const parsed = JSON.parse(raw);
            return {
                consoleLeft: Number(parsed.consoleLeft) || 320,
                consoleBottom: Number(parsed.consoleBottom) || 210,
                editorLeft: Number(parsed.editorLeft) || 310,
                editorRight: Number(parsed.editorRight) || 330,
            };
        }
        catch {
            return { consoleLeft: 320, consoleBottom: 210, editorLeft: 310, editorRight: 330 };
        }
    });
    const [syncUrl, setSyncUrl] = react_1.default.useState('ws://localhost:9090');
    const [syncConnected, setSyncConnected] = react_1.default.useState(false);
    const [syncSocket, setSyncSocket] = react_1.default.useState(null);
    const [showPalette, setShowPalette] = react_1.default.useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = react_1.default.useState(() => { try {
        return localStorage.getItem('worship-sidebar-collapsed') === 'true';
    }
    catch {
        return false;
    } });
    const [ribbonCollapsed, setRibbonCollapsed] = react_1.default.useState(false);
    const [collapsedNavGroups, setCollapsedNavGroups] = react_1.default.useState([]);
    react_1.default.useEffect(() => { try {
        localStorage.setItem('worship-sidebar-collapsed', String(sidebarCollapsed));
    }
    catch { /* storage unavailable */ } }, [sidebarCollapsed]);
    const [logoImage, setLogoImage] = react_1.default.useState(() => {
        try {
            return localStorage.getItem('worship-logo-image') || '';
        }
        catch {
            return '';
        }
    });
    const [appVersion, setAppVersion] = react_1.default.useState('');
    const goLiveRef = react_1.default.useRef(() => { });
    const activeProjectIdRef = react_1.default.useRef(activeProjectId);
    activeProjectIdRef.current = activeProjectId;
    const activePlaylistIdRef = react_1.default.useRef(activePlaylistId);
    activePlaylistIdRef.current = activePlaylistId;
    const liveCueIdRef = react_1.default.useRef(liveCueId);
    liveCueIdRef.current = liveCueId;
    const presentationPausedRef = react_1.default.useRef(presentationPaused);
    presentationPausedRef.current = presentationPaused;
    const autoAdvanceSecondsRef = react_1.default.useRef(0);
    const runMacroRef = react_1.default.useRef(async () => { });
    const selectScheduleCueRef = react_1.default.useRef(() => { });
    const loadProjectWorkspace = react_1.default.useCallback(async (projectId, playlistId) => {
        const next = await presentations_1.presentationService.getWorkspace(projectId);
        const selectedPlaylist = next.playlists.find((item) => item.id === playlistId) || next.playlists[0];
        setProjectWorkspace(next);
        setThemeLoadedProjectId(null);
        setStageTimer(null);
        setActiveProjectId(projectId);
        void window.worship?.remote?.setProjectId?.(projectId);
        setActivePlaylistId(selectedPlaylist?.id ?? null);
        setPreviewCueId(null);
        setPreviewScene(null);
        try {
            localStorage.setItem('worship-active-project-id', String(projectId));
        }
        catch { /* ignore */ }
        store_1.useStore.setState({
            schedule: (selectedPlaylist?.cues || []).map((cue) => ({
                id: cue.id,
                cueId: cue.id,
                type: cue.type,
                content: typeof cue.content.text === 'string' ? cue.content.text : cue.title,
                autoAdvanceSeconds: cueAutoAdvanceSeconds(cue),
            })),
        });
        const [projectLooks, projectStageLayouts, projectTheme, projectTimers] = await Promise.all([
            db_1.dbService.outputs.getLooks(projectId).catch(() => ({})),
            db_1.dbService.stageLayouts.getAll(projectId).catch(() => ({})),
            presentations_1.presentationService.getProjectTheme(projectId).catch(() => ({})),
            presentations_1.presentationService.listTimers(projectId).catch(() => []),
        ]);
        store_1.useStore.setState({ looks: projectLooks });
        const stageLayoutsByOutput = projectStageLayouts;
        setStageLayouts({ ...stageLayoutsByOutput, 3: stageLayoutsByOutput[3] || presentation_2.DEFAULT_STAGE_LAYOUT });
        store_1.useStore.setState((state) => ({ theme: {
                bg: '#1a1a1a', color: '#ffffff', backgroundImage: '', fontSize: 42, opacity: 100, blur: 0,
                gradient: '', fontFamily: 'Manrope', fontWeight: 700, textAlign: 'center', verticalAlign: 'center',
                textBoxWidth: 90, textBoxHeight: 70, ...state.theme, ...projectTheme,
            } }));
        const activeTimer = projectTimers.find((timer) => timer.active);
        setStageTimer(activeTimer ? {
            mode: activeTimer.mode,
            label: activeTimer.name,
            startedAt: Date.parse(activeTimer.startedAt || '') || Date.now(),
            ...(activeTimer.deadlineAt ? { expiresAt: Date.parse(activeTimer.deadlineAt) } : {}),
        } : null);
        setThemeLoadedProjectId(projectId);
        return next;
    }, []);
    const createShowProject = async () => {
        const name = await showDialog({ type: 'prompt', title: 'New Project', defaultValue: 'New Project', confirmLabel: 'Create' });
        if (typeof name !== 'string' || !name.trim())
            return;
        try {
            const created = await presentations_1.presentationService.createProject(name);
            const projects = await presentations_1.presentationService.listProjects();
            setShowProjects(projects);
            await loadProjectWorkspace(created.id);
            notify('Project created', created.name, 'success');
        }
        catch (error) {
            notify('Project could not be created', String(error), 'warn');
        }
    };
    const exportActiveProject = async () => {
        if (activeProjectId == null)
            return;
        try {
            const folder = await presentations_1.presentationService.exportBundle(activeProjectId);
            if (folder)
                notify('Project bundle exported', folder, 'success');
        }
        catch (error) {
            notify('Project export failed', String(error), 'warn');
        }
    };
    const exportActiveProjectText = async () => {
        if (activeProjectId == null)
            return;
        try {
            const filePath = await presentations_1.presentationService.exportText(activeProjectId);
            if (filePath)
                notify('Project text exported', filePath, 'success');
        }
        catch (error) {
            notify('Project text export failed', String(error), 'warn');
        }
    };
    const exportActiveProjectPdf = async () => {
        if (activeProjectId == null)
            return;
        try {
            const filePath = await presentations_1.presentationService.exportPdf(activeProjectId);
            if (filePath)
                notify('Project PDF exported', filePath, 'success');
        }
        catch (error) {
            notify('Project PDF export failed', String(error), 'warn');
        }
    };
    const exportActiveProjectSlidesPdf = async () => {
        if (activeProjectId == null)
            return;
        try {
            const filePath = await presentations_1.presentationService.exportSlidesPdf(activeProjectId);
            if (filePath)
                notify('Slide PDF exported', filePath, 'success');
        }
        catch (error) {
            notify('Slide PDF export failed', String(error), 'warn');
        }
    };
    const importProject = async () => {
        try {
            const imported = await presentations_1.presentationService.importBundle();
            if (!imported)
                return;
            setShowProjects(await presentations_1.presentationService.listProjects());
            await loadProjectWorkspace(imported.id);
            notify('Project imported', imported.name, 'success');
        }
        catch (error) {
            notify('Project import failed', String(error), 'warn');
        }
    };
    const createShowPlaylist = async () => {
        if (activeProjectId == null)
            return;
        const name = await showDialog({ type: 'prompt', title: 'New Playlist', defaultValue: 'Service', confirmLabel: 'Create' });
        if (typeof name !== 'string' || !name.trim())
            return;
        try {
            const created = await presentations_1.presentationService.createPlaylist(activeProjectId, name);
            await loadProjectWorkspace(activeProjectId, created.id);
            notify('Playlist created', created.name, 'success');
        }
        catch (error) {
            notify('Playlist could not be created', String(error), 'warn');
        }
    };
    const [appLoading, setAppLoading] = react_1.default.useState(true);
    const activeShortcutProfile = shortcutProfileState.profiles.find((profile) => profile.id === shortcutProfileState.activeProfileId) || shortcutProfileState.profiles[0];
    const shortcutBindings = activeShortcutProfile?.bindings || shortcuts_1.DEFAULT_SHORTCUT_BINDINGS;
    const updateShortcutBinding = (action, binding) => {
        setShortcutProfileState((current) => ({
            ...current,
            profiles: current.profiles.map((profile) => profile.id === current.activeProfileId
                ? { ...profile, bindings: { ...profile.bindings, [action]: binding } }
                : profile),
        }));
    };
    const setActiveShortcutProfile = (id) => {
        setShortcutProfileState((current) => current.profiles.some((profile) => profile.id === id) ? { ...current, activeProfileId: id } : current);
    };
    const createShortcutProfile = () => {
        setShortcutProfileState((current) => {
            const source = current.profiles.find((profile) => profile.id === current.activeProfileId) || current.profiles[0];
            const id = `profile-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const profile = { id, name: `Profile ${current.profiles.length + 1}`, bindings: { ...(source?.bindings || shortcuts_1.DEFAULT_SHORTCUT_BINDINGS) } };
            return { activeProfileId: id, profiles: [...current.profiles, profile] };
        });
    };
    const renameActiveShortcutProfile = (name) => {
        setShortcutProfileState((current) => ({
            ...current,
            profiles: current.profiles.map((profile) => profile.id === current.activeProfileId ? { ...profile, name } : profile),
        }));
    };
    const deleteActiveShortcutProfile = () => {
        setShortcutProfileState((current) => {
            if (current.profiles.length < 2)
                return current;
            const profiles = current.profiles.filter((profile) => profile.id !== current.activeProfileId);
            return { activeProfileId: profiles[0].id, profiles };
        });
    };
    const resetActiveShortcutProfile = () => {
        setShortcutProfileState((current) => ({
            ...current,
            profiles: current.profiles.map((profile) => profile.id === current.activeProfileId
                ? { ...profile, bindings: { ...shortcuts_1.DEFAULT_SHORTCUT_BINDINGS } }
                : profile),
        }));
    };
    const [activeOutputWindows, setActiveOutputWindows] = react_1.default.useState(() => {
        if (typeof window !== 'undefined' && window.worship?.outputs?.list) {
            window.worship.outputs.list().then((list) => setActiveOutputWindows(list || [])).catch(() => { });
        }
        return typeof window !== 'undefined' && !window.worship ? browserOutput_1.browserOutputs.list() : [];
    });
    const refreshMediaAssets = react_1.default.useCallback(async () => {
        try {
            const assets = await db_1.dbService.media.getAssets();
            setMediaAssets((assets || []).map(normalizeMediaAsset).filter((asset) => asset.path));
        }
        catch (error) {
            console.error('Failed to load media assets:', error);
            setMediaAssets([]);
        }
    }, []);
    // Derived
    const selectedSong = songs.find((song) => song.id === selectedSongId) || songs[0];
    const selectedSection = selectedSong?.sections.find((s) => s.id === selectedSectionId) || selectedSong?.sections[0];
    const liveMediaPath = react_1.default.useMemo(() => {
        if (!liveScene)
            return '';
        for (const layer of liveScene.layers) {
            for (const element of layer.elements) {
                if (element.type === 'image' || element.type === 'video') {
                    const src = element.content?.src;
                    if (typeof src === 'string' && src)
                        return src;
                }
            }
        }
        return '';
    }, [liveScene]);
    const activePlaylist = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId);
    const previewCue = activePlaylist?.cues.find((cue) => cue.id === previewCueId);
    const videoPreloadByCue = (0, videoPreloader_1.useUpcomingVideoPreloads)({
        enabled: !isOutput && Boolean(projectWorkspace),
        cues: activePlaylist?.cues || EMPTY_SHOW_CUES,
        anchorCueId: previewCueId ?? liveCueId,
    });
    const arrangement = Array.isArray(previewCue?.content.sections)
        ? (previewCue?.content.sections).map((section) => ({
            id: section.id,
            type: String(section.type || 'Verse'),
            text: String(section.text || ''),
            slides: Array.isArray(section.slides)
                ? section.slides.map((slide) => ({ id: Number(slide.id), title: String(slide.title || '') })).filter((slide) => Number.isSafeInteger(slide.id) && slide.id > 0)
                : [],
        })).filter((section) => section.text)
        : [];
    const filteredSongs = (0, songSearch_1.filterSongs)(songs, songSearchQuery)
        .sort((a, b) => (librarySort === 'name' ? a.title.localeCompare(b.title) : b.sections.length - a.sections.length));
    // ── Effects ────────────────────────────────────────────────────────────────
    react_1.default.useEffect(() => { if (!isOutput)
        db_1.dbService.themes.getAll().then(setSavedThemes).catch(() => undefined); }, [isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput || activeProjectId == null || themeLoadedProjectId !== activeProjectId)
            return;
        const timeout = window.setTimeout(() => {
            void presentations_1.presentationService.saveProjectTheme(activeProjectId, theme).catch((error) => console.warn('Project theme could not be saved:', error));
        }, 350);
        return () => window.clearTimeout(timeout);
    }, [activeProjectId, isOutput, theme, themeLoadedProjectId]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const timer = setInterval(() => setClockValue(new Date()), 1000);
        return () => clearInterval(timer);
    }, [isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        if (!songs.find((s) => s.id === selectedSongId) && songs[0])
            setSelectedSongId(songs[0].id);
    }, [isOutput, selectedSongId, songs]);
    react_1.default.useEffect(() => {
        if (!selectedSection) {
            setEditorText('');
            return;
        }
        setEditorText(selectedSection.text || '');
        setEditorType(selectedSection.type || 'Verse');
    }, [selectedSection?.id, selectedSection?.text, selectedSection?.type]);
    react_1.default.useEffect(() => {
        const firstSectionId = selectedSong?.sections[0]?.id ?? null;
        if (selectedSectionId === null || !selectedSong?.sections.some((section) => section.id === selectedSectionId)) {
            setSelectedSectionId(firstSectionId);
        }
    }, [selectedSong?.id, selectedSong?.sections, selectedSectionId]);
    react_1.default.useEffect(() => {
        setSongTitleDraft(selectedSong?.title || '');
    }, [selectedSong?.id, selectedSong?.title]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const onState = (payload) => {
            if (!payload?.outputId)
                return;
            setOutputStates((prev) => ({ ...prev, [payload.outputId]: payload.state || {} }));
        };
        if (window?.worship?.outputs?.onOutputState) {
            const cleanup = window.worship.outputs.onOutputState(onState);
            return typeof cleanup === 'function' ? cleanup : undefined;
        }
        if (!window.worship)
            return browserOutput_1.browserOutputs.onState(onState);
    }, [isOutput]);
    react_1.default.useEffect(() => { if (!isOutput)
        void (0, automationScheduler_1.setAutomationProject)(activeProjectId); }, [isOutput, activeProjectId]);
    react_1.default.useEffect(() => { if (!isOutput)
        return (0, midiInput_1.subscribeMidiTimecode)(automationScheduler_1.setAutomationTimecode); }, [isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        void (0, midiOutput_1.restoreMidiOutput)().catch((error) => console.warn('Saved MIDI output could not reconnect:', error));
    }, [isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        window?.worship?.ndi?.status?.()
            .then((status) => {
            setNdiAvailable(Boolean(status?.available));
            setNdiEnabled(Boolean(status?.enabled));
            if (status?.reason)
                setNdiReason(status.reason);
        })
            .catch(() => { setNdiEnabled(false); setNdiAvailable(false); });
    }, [isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        let cancelled = false;
        const loadPersistentOutputSettings = async () => {
            try {
                let legacyConfigs = [];
                try {
                    const legacyRaw = localStorage.getItem('worship-output-configs');
                    if (legacyRaw) {
                        const parsed = JSON.parse(legacyRaw);
                        if (Array.isArray(parsed))
                            legacyConfigs = parsed;
                    }
                }
                catch { /* ignore invalid legacy preferences */ }
                if (legacyConfigs.length) {
                    await Promise.all(legacyConfigs.map((config) => db_1.dbService.outputs.saveConfig({
                        id: Number(config.id),
                        role: (0, outputRoles_1.normalizeOutputRole)(config.role),
                        resolution: String(config.resolution || '1920x1080'),
                        active: Boolean(config.active),
                    })));
                    localStorage.removeItem('worship-output-configs');
                }
                let projectIdForLooks = 1;
                try {
                    projectIdForLooks = Number(localStorage.getItem('worship-active-project-id') || 1) || 1;
                }
                catch { /* ignore */ }
                const [storedConfigs, storedLooks] = await Promise.all([
                    db_1.dbService.outputs.getConfigs(),
                    db_1.dbService.outputs.getLooks(projectIdForLooks),
                ]);
                if (cancelled)
                    return;
                if (storedConfigs.length) {
                    const configs = storedConfigs.map((config) => ({ ...config, role: (0, outputRoles_1.normalizeOutputRole)(config.role) }));
                    store_1.useStore.setState({ outputConfigs: configs });
                    const selected = configs.find((config) => config.id === activeOutputId);
                    if (selected?.resolution)
                        setOutputResolution(selected.resolution);
                    if (selected?.aspectRatio)
                        setAspectRatio(selected.aspectRatio);
                    if (typeof selected?.overscanPercent === 'number')
                        setOverscanPercent(selected.overscanPercent);
                }
                if (storedLooks && Object.keys(storedLooks).length)
                    store_1.useStore.setState({ looks: storedLooks });
            }
            catch (error) {
                console.error('Failed to load persistent output settings:', error);
            }
        };
        void loadPersistentOutputSettings();
        return () => { cancelled = true; };
    }, [isOutput]);
    // Keep the canvas geometry controls in sync with the selected output config.
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const config = outputConfigs.find((item) => item.id === activeOutputId);
        if (!config)
            return;
        if (config.resolution)
            setOutputResolution(config.resolution);
        if (config.aspectRatio)
            setAspectRatio(config.aspectRatio);
        if (typeof config.overscanPercent === 'number')
            setOverscanPercent(config.overscanPercent);
    }, [activeOutputId, outputConfigs, isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const loadData = async () => {
            try {
                const songsWithSections = await db_1.dbService.songs.getAll();
                if (songsWithSections?.length) {
                    store_1.useStore.setState({ songs: songsWithSections });
                    setSelectedSongId(songsWithSections[0]?.id || 0);
                }
                const projects = await presentations_1.presentationService.listProjects();
                if (projects?.length) {
                    setShowProjects(projects);
                    let preferredProjectId = 0;
                    try {
                        preferredProjectId = Number(localStorage.getItem('worship-active-project-id') || 0);
                    }
                    catch { /* ignore */ }
                    const selectedProject = projects.find((item) => item.id === preferredProjectId) || projects[0];
                    await loadProjectWorkspace(selectedProject.id);
                }
                else {
                    const scheduleItems = await db_1.dbService.schedule.getItems();
                    if (scheduleItems?.length)
                        store_1.useStore.setState({ schedule: scheduleItems });
                }
            }
            catch (error) {
                console.error('Failed to load operator data:', error);
                const scheduleItems = await db_1.dbService.schedule.getItems().catch(() => []);
                if (scheduleItems?.length)
                    store_1.useStore.setState({ schedule: scheduleItems });
            }
            finally {
                window.setTimeout(() => setAppLoading(false), 250);
            }
        };
        loadData();
    }, [isOutput, loadProjectWorkspace]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const isEditableTarget = (target) => {
            const node = target;
            if (!node)
                return false;
            const tag = node.tagName?.toLowerCase();
            return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(node.closest('[contenteditable="true"]'));
        };
        const handleKeyDown = (event) => {
            if ((0, shortcuts_1.shortcutMatches)(event, shortcutBindings.commandPalette)) {
                event.preventDefault();
                setShowPalette((v) => !v);
                return;
            }
            if ((0, shortcuts_1.shortcutMatches)(event, shortcutBindings.livePreview) && !isEditableTarget(event.target)) {
                event.preventDefault();
                goLiveRef.current();
                return;
            }
            const nextCueKey = (0, shortcuts_1.shortcutMatches)(event, shortcutBindings.nextCue);
            const previousCueKey = (0, shortcuts_1.shortcutMatches)(event, shortcutBindings.previousCue);
            if ((nextCueKey || previousCueKey) && !isEditableTarget(event.target)) {
                const active = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId);
                if (!active?.cues.length)
                    return;
                const currentIndex = active.cues.findIndex((cue) => cue.id === previewCueId);
                const nextIndex = nextCueKey
                    ? Math.min(active.cues.length - 1, currentIndex + 1)
                    : Math.max(0, (currentIndex < 0 ? 0 : currentIndex) - 1);
                const cue = active.cues[nextIndex];
                if (cue) {
                    event.preventDefault();
                    selectScheduleCueRef.current(typeof cue.content.text === 'string' ? cue.content.text : cue.title, cue.id);
                }
                return;
            }
            const isEditingSong = Boolean(selectedSection &&
                (editorText !== (selectedSection.text || '') || editorType !== (selectedSection.type || 'Verse')));
            if ((0, shortcuts_1.shortcutMatches)(event, shortcutBindings.liveSongSlide) &&
                selectedSectionId !== null &&
                !isEditableTarget(event.target) &&
                !isEditingSong) {
                event.preventDefault();
                goLiveRef.current();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOutput, selectedSectionId, currentSlide, selectedSection, editorText, editorType, presentationPaused, projectWorkspace, activePlaylistId, previewCueId, shortcutBindings]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        try {
            localStorage.setItem(SHORTCUT_PROFILE_STORAGE_KEY, JSON.stringify(shortcutProfileState));
        }
        catch { /* ignore storage failures */ }
    }, [isOutput, shortcutProfileState]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        localStorage.setItem('operator-pane-sizes', JSON.stringify(paneSizes));
    }, [isOutput, paneSizes]);
    react_1.default.useEffect(() => {
        try {
            localStorage.setItem('worship-logo-image', logoImage);
        }
        catch { }
    }, [logoImage]);
    // Load displays on startup
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const loadDisplays = async () => {
            try {
                if (window.worship?.displays?.getAll) {
                    const d = await window.worship.displays.getAll();
                    if (d?.length)
                        setDisplays(d);
                }
                else if (!window.worship && window.screen) {
                    setDisplays([{ id: 1, label: 'Browser display', bounds: { x: 0, y: 0, width: window.screen.width, height: window.screen.height }, size: { width: window.screen.width, height: window.screen.height }, nativeSize: (0, displays_1.displayNativeSize)({ size: { width: window.screen.width, height: window.screen.height }, scaleFactor: window.devicePixelRatio || 1 }), workArea: { x: 0, y: 0, width: window.screen.availWidth, height: window.screen.availHeight }, isPrimary: true, scaleFactor: window.devicePixelRatio || 1, internal: true, rotation: 0, touchSupport: 'unknown', displayFrequency: 60 }]);
                }
                if (window.worship?.app?.getVersion) {
                    const v = await window.worship.app.getVersion();
                    setAppVersion(v || '');
                }
                if (window.worship?.outputs?.list) {
                    const list = await window.worship.outputs.list();
                    setActiveOutputWindows(list || []);
                }
            }
            catch (e) {
                console.error('Failed to load system info:', e);
            }
        };
        loadDisplays();
    }, [isOutput]);
    // Listen for display changes
    react_1.default.useEffect(() => {
        if (isOutput || !window.worship?.displays?.onChanged)
            return;
        const cleanup = window.worship.displays.onChanged((d) => {
            if (d?.length)
                setDisplays(d);
        });
        return cleanup;
    }, [isOutput]);
    // Refresh output list when displays change
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        const refresh = async () => {
            try {
                if (window.worship?.outputs?.list) {
                    const list = await window.worship.outputs.list();
                    setActiveOutputWindows(list || []);
                }
                else if (!window.worship)
                    setActiveOutputWindows(browserOutput_1.browserOutputs.list());
            }
            catch { }
        };
        refresh();
    }, [displays, isOutput]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        for (const output of activeOutputWindows) {
            const id = Number(output.id);
            if (!Number.isSafeInteger(id) || id < 1)
                continue;
            const config = outputConfigs.find((item) => item.id === id);
            if (!config)
                updateOutputConfig(id, { role: id === 3 ? 'stage' : 'extended', resolution: '1920x1080', active: true, displayId: output.displayId });
        }
    }, [isOutput, activeOutputWindows, outputConfigs]);
    react_1.default.useEffect(() => {
        if (isOutput)
            return;
        void refreshMediaAssets();
        // Load bible count for library sidebar
        window.worship?.bibles?.listTranslations?.()
            .then((list) => setBibleCount(Array.isArray(list) ? list.length : 0))
            .catch(() => { });
    }, [isOutput, refreshMediaAssets]);
    react_1.default.useEffect(() => {
        if (isOutput || !window.worship?.remote?.getStatus)
            return;
        window.worship.remote.getStatus().then((status) => setRemoteStatus(status)).catch(() => { });
    }, [isOutput]);
    if (isOutput)
        return (0, jsx_runtime_1.jsx)(OutputView_1.OutputView, { outId: outId, logoImage: logoImage });
    // ── Helpers ────────────────────────────────────────────────────────────────
    const sendLiveState = (slideTitle, scene, cueId = liveCueId, stageOverride, overlayOverride) => {
        const targetOutputIds = activeOutputWindows.length
            ? activeOutputWindows.map((item) => Number(item.id)).filter(Boolean)
            : outputConfigs.filter((item) => item.active).map((item) => item.id).length ? outputConfigs.filter((item) => item.active).map((item) => item.id) : OUTPUT_IDS;
        const slideHtml = (0, RichText_1.hasRichTextMarkup)(slideTitle) ? (0, RichText_1.getRichTextHtml)(slideTitle) : undefined;
        const activePlaylist = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId);
        const cueIndex = activePlaylist?.cues.findIndex((cue) => cue.id === cueId) ?? -1;
        const currentCue = activePlaylist?.cues.find((cue) => cue.id === cueId);
        const nextCue = cueIndex >= 0 ? activePlaylist?.cues[cueIndex + 1] : undefined;
        const cueSections = Array.isArray(currentCue?.content.sections) ? currentCue.content.sections : [];
        const generatedSectionId = Number(scene?.metadata?.generatedSectionId);
        const generatedSection = Number.isFinite(generatedSectionId) ? cueSections.find((section) => Number(section.id) === generatedSectionId) : undefined;
        const legacySection = !currentCue && selectedSong ? selectedSong.sections.find((section) => section.id === selectedSectionId) : undefined;
        const cueSectionFallback = cueSections.find((section) => typeof section.text === 'string' && section.text);
        const chordSource = currentCue?.type === 'song' ? generatedSection?.text || cueSectionFallback?.text || '' : !currentCue ? legacySection?.text || '' : '';
        const chords = chordSource ? stageChordSequence(chordSource, transposeSteps) : '';
        const timer = stageOverride && 'timer' in stageOverride ? stageOverride.timer : stageTimer;
        const state = {
            slideTitle: (0, RichText_1.richTextToPlainText)(slideTitle),
            ...(slideHtml ? { slideHtml } : {}),
            mediaPath: '',
            mediaType: undefined,
            theme,
            ...(scene ? { scene } : {}),
            ...(overlayOverride || productionOverlays),
            stage: {
                currentText: scene?.metadata?.generatedBy === 'scripture' ? `${slideTitle}\n${scene.layers.flatMap((layer) => layer.elements).filter((element) => element.type === 'scripture' && element.name !== 'Reference').map((element) => String(element.content.text || '')).join('\n')}` : slideTitle,
                ...(chords ? { chords } : {}),
                nextText: typeof nextCue?.content.text === 'string' ? nextCue.content.text : nextCue?.title || '',
                notes: currentCue?.notes || '',
                message: stageOverride?.message ?? stageMessage,
                progress: { current: cueIndex >= 0 ? cueIndex + 1 : 0, total: activePlaylist?.cues.length || 0 },
                ...(timer ? { timer } : {}),
            },
        };
        targetOutputIds.forEach((id) => {
            const config = outputConfigs.find((item) => item.id === id);
            const role = (0, outputRoles_1.normalizeOutputRole)(config?.role, id === 3 ? 'stage' : 'primary');
            const outputState = {
                ...state,
                role,
                ...(!window.worship ? { routedSource: (0, liveSources_1.getRoutedSource)(id) } : {}),
                look: looks[id],
                geometry: {
                    aspectRatio: config?.aspectRatio || '16:9',
                    overscanPercent: typeof config?.overscanPercent === 'number' ? config.overscanPercent : 0,
                    resolution: config?.resolution || '1920x1080',
                },
            };
            if ((0, outputRoles_1.isStageOutputRole)(role)) {
                outputState.stageLayout = stageLayouts[id] || stageLayouts[3] || presentation_2.DEFAULT_STAGE_LAYOUT;
                delete outputState.announcementText;
                delete outputState.propsText;
                delete outputState.propsImagePath;
                delete outputState.lowerThirdText;
                delete outputState.lowerThirdImagePath;
                delete outputState.alertText;
            }
            else {
                delete outputState.stage;
                delete outputState.stageLayout;
            }
            if (window?.worship?.outputs?.setState)
                window.worship.outputs.setState(id, outputState);
            else if (!window.worship)
                browserOutput_1.browserOutputs.setState(id, outputState);
        });
    };
    const publishProductionOverlays = (overlays) => {
        const targetOutputIds = activeOutputWindows.length
            ? activeOutputWindows.map((item) => Number(item.id)).filter(Boolean)
            : outputConfigs.filter((item) => item.active).map((item) => item.id).length ? outputConfigs.filter((item) => item.active).map((item) => item.id) : OUTPUT_IDS;
        targetOutputIds.forEach((id) => {
            const role = (0, outputRoles_1.normalizeOutputRole)(outputConfigs.find((item) => item.id === id)?.role, id === 3 ? 'stage' : 'primary');
            if (window?.worship?.outputs?.setOverlayState)
                window.worship.outputs.setOverlayState(id, { role, look: looks[id], overlays });
            else if (!window.worship) {
                const current = browserOutput_1.browserOutputs.getState(id)?.state || {};
                browserOutput_1.browserOutputs.setState(id, { ...current, role, look: looks[id], ...overlays });
            }
        });
    };
    const updateProductionOverlay = (kind, value) => {
        const next = { ...productionOverlays, [kind]: value.trim() };
        setProductionOverlays(next);
        publishProductionOverlays({ [kind]: next[kind] });
    };
    const clearProductionOverlays = () => {
        setProductionOverlays(presentation_2.DEFAULT_PRODUCTION_OVERLAYS);
        publishProductionOverlays(presentation_2.DEFAULT_PRODUCTION_OVERLAYS);
    };
    react_1.default.useEffect(() => {
        if (isOutput || activeProjectId == null || !activeOutputWindows.length)
            return;
        const activeWindowIds = new Set(activeOutputWindows.map((item) => Number(item.id)));
        for (const config of outputConfigs) {
            if (!(0, outputRoles_1.isStageOutputRole)(config.role) || !activeWindowIds.has(config.id))
                continue;
            const previous = (outputStates[config.id] || {});
            window?.worship?.outputs?.setState?.(config.id, {
                ...previous,
                role: config.role,
                theme: previous.theme || theme,
                look: looks[config.id],
                stageLayout: stageLayouts[config.id] || stageLayouts[3] || presentation_2.DEFAULT_STAGE_LAYOUT,
                stage: { ...(previous.stage || {}), timer: stageTimer },
            });
        }
    }, [activeProjectId, activeOutputWindows, outputConfigs, stageLayouts, stageTimer, theme, looks]);
    const notify = (title, detail, tone = 'info') => {
        const id = Date.now() + Math.floor(Math.random() * 1000);
        setToasts((prev) => [...prev.slice(-3), { id, title, detail, tone }]);
        window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 4200);
    };
    const goLive = () => {
        if (workspace === 'editor') {
            sendEditorSectionLive();
            return;
        }
        if (presentationPaused) {
            notify('Presentation paused', 'Resume the live feed before sending a new slide', 'warn');
            return;
        }
        const scene = previewScene?.title === currentSlide ? previewScene : null;
        setLiveScene(scene);
        setLiveCueId(previewCueId);
        setLiveSlide(currentSlide);
        sendLiveState(currentSlide, scene, previewCueId);
        setIsOnAir(true);
        notify('Live updated', 'Preview pushed to all outputs', 'success');
    };
    const detectedScriptureScene = (match, translation) => (0, presentationScenes_1.createGeneratedTextScene)({
        projectId: activeProjectId || 1, cueId: 0, title: match.reference, text: match.text,
        theme: theme, order: 1, kind: 'scripture', reference: `${match.reference} · ${translation}`, slideIndex: 1,
    });
    const previewDetectedScripture = (match, translation) => {
        const scene = detectedScriptureScene(match, translation);
        setCurrentSlide(match.reference);
        setPreviewCueId(null);
        setPreviewScene(scene);
        return true;
    };
    const presentDetectedScripture = (match, translation) => {
        if (presentationPaused)
            return false;
        const scene = detectedScriptureScene(match, translation);
        setCurrentSlide(match.reference);
        setPreviewCueId(null);
        setPreviewScene(scene);
        setLiveScene(scene);
        setLiveCueId(null);
        setLiveSlide(match.reference);
        sendLiveState(match.reference, scene, null);
        setIsOnAir(true);
        return true;
    };
    const applyQuickEdit = async (value, targetKey) => {
        const text = value.replace(/\r\n?/g, '\n').trimEnd();
        const scene = previewScene?.title === currentSlide ? previewScene : null;
        if (!scene) {
            if (!text.trim())
                return;
            setPreviewScene(null);
            setCurrentSlide(text);
            notify('Preview text updated', 'Review it in Preview, then send it live when ready', 'success');
            return;
        }
        const updatedScene = (0, sceneQuickEdit_1.applySceneQuickEdit)(scene, text, targetKey);
        if (!updatedScene) {
            notify('This slide cannot be quick edited', 'Open it in Slide Designer to add an editable element', 'warn');
            return;
        }
        setPreviewScene(updatedScene);
        if (updatedScene.title !== scene.title)
            setCurrentSlide(updatedScene.title);
        try {
            if (!window.worship) {
                if (scene.projectId === 0 && scene.id)
                    await browserScenes_1.browserScenes.save(updatedScene);
                notify('Preview text updated', scene.projectId === 0 && scene.id ? 'Browser slide saved. Send it live when ready' : 'Send it live when ready; this is a browser preview draft', 'success');
                return;
            }
            const savedScene = await presentations_1.presentationService.saveScene(updatedScene);
            setPreviewScene((current) => current?.title === updatedScene.title && current?.cueId === savedScene.cueId ? savedScene : current);
            if (updatedScene.title !== scene.title)
                setCurrentSlide(savedScene.title);
            notify('Preview text updated', 'Scene saved. Send it live when ready', 'success');
        }
        catch (error) {
            notify('Preview updated but not saved', String(error), 'warn');
        }
    };
    const onBlack = () => {
        if (window?.worship?.outputs?.actions?.black)
            window.worship.outputs.actions.black();
        else if (!window.worship)
            browserOutput_1.browserOutputs.action('BLACK');
        setIsOnAir(true);
        notify('Black screen enabled', 'Outputs set to black', 'warn');
    };
    const onFadeToBlack = () => {
        if (window?.worship?.outputs?.actions?.fadeToBlack)
            window.worship.outputs.actions.fadeToBlack();
        else if (!window.worship) {
            browserOutput_1.browserOutputs.action('FADE_TO_BLACK');
            window.setTimeout(() => browserOutput_1.browserOutputs.action('BLACK'), 800);
        }
        setIsOnAir(true);
        notify('Fading to black', 'Outputs will fade out, then hold black', 'warn');
    };
    const onLogo = () => {
        if (window?.worship?.outputs?.actions?.logo)
            window.worship.outputs.actions.logo();
        else if (!window.worship)
            browserOutput_1.browserOutputs.action('LOGO');
        setIsOnAir(true);
        notify('Logo mode', 'Outputs switched to logo standby', 'info');
    };
    const onClear = () => {
        if (window?.worship?.outputs?.actions?.clear)
            window.worship.outputs.actions.clear();
        else if (!window.worship)
            browserOutput_1.browserOutputs.action('CLEAR');
        sendLiveState(liveSlide, liveScene, liveCueId);
        notify('Cleared output mode', 'Live slide restored', 'success');
    };
    const togglePresentationPause = () => {
        setPresentationPaused((paused) => {
            const next = !paused;
            notify(next ? 'Presentation paused' : 'Presentation resumed', next ? 'Live output is held on the current slide' : 'New slides can be sent live', next ? 'warn' : 'success');
            return next;
        });
    };
    const endLive = () => {
        onClear();
        setIsOnAir(false);
        setPresentationPaused(false);
        setLiveScene(null);
        setLiveCueId(null);
        notify('Live session ended', 'Outputs returned to standby', 'info');
    };
    const pickSection = (sectionId, live = false) => {
        if (!selectedSong)
            return;
        const section = selectedSong.sections.find((item) => item.id === sectionId);
        if (!section)
            return;
        setSelectedSectionId(section.id);
        setPreviewCueId(null);
        const transposed = transposeChordMarkup(section.text, transposeSteps);
        const rendered = showChords ? transposed : stripChordMarkup(transposed);
        setPreviewScene(null);
        pushSlideUndo(currentSlide);
        setCurrentSlide(rendered);
        if (live) {
            if (presentationPaused) {
                notify('Presentation paused', 'Resume before sending a song section', 'warn');
                return;
            }
            const scene = (0, presentationScenes_1.createGeneratedTextScene)({
                projectId: activeProjectId || 1, cueId: 0, title: selectedSong.title, text: rendered,
                theme: theme, order: 1, kind: 'song', sectionId,
                slideIndex: selectedSong.sections.findIndex((item) => item.id === sectionId) + 1,
            });
            setPreviewScene(scene);
            setLiveScene(scene);
            setLiveCueId(null);
            setLiveSlide(selectedSong.title);
            sendLiveState(selectedSong.title, scene, null);
            setIsOnAir(true);
        }
    };
    const saveSectionEdits = () => {
        if (!selectedSong || selectedSectionId === null)
            return;
        updateSongSection(selectedSong.id, selectedSectionId, { type: editorType, text: editorText });
        const transposed = transposeChordMarkup(editorText, transposeSteps);
        setPreviewScene(null);
        pushSlideUndo(currentSlide);
        setCurrentSlide(showChords ? transposed : stripChordMarkup(transposed));
    };
    const editorPreviewText = showChords
        ? transposeChordMarkup(editorText, transposeSteps)
        : stripChordMarkup(transposeChordMarkup(editorText, transposeSteps));
    const sendEditorSectionLive = () => {
        if (!selectedSong || selectedSectionId == null || !editorText.trim())
            return;
        if (presentationPaused) {
            notify('Presentation paused', 'Resume before sending this song live', 'warn');
            return;
        }
        saveSectionEdits();
        const scene = (0, presentationScenes_1.createGeneratedTextScene)({
            projectId: activeProjectId || 1, cueId: 0, title: selectedSong.title,
            text: editorPreviewText, theme: theme,
            order: 1, kind: 'song', sectionId: selectedSectionId,
            slideIndex: Math.max(1, selectedSong.sections.findIndex((section) => section.id === selectedSectionId) + 1),
        });
        setPreviewScene(scene);
        setLiveScene(scene);
        setPreviewCueId(null);
        setLiveCueId(null);
        setLiveSlide(selectedSong.title);
        sendLiveState(selectedSong.title, scene, null);
        setIsOnAir(true);
        notify('Song sent live', selectedSong.title, 'success');
    };
    const applyEditorToCurrentServiceItem = async () => {
        if (!selectedSong || selectedSectionId === null || !activeProjectId || !activePlaylistId) {
            notify('Apply unavailable', 'Open a service playlist that includes this song first', 'warn');
            return;
        }
        const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        const songMatches = (cue) => String(cue.content?.songId) === String(selectedSong.id) || cue.sourceId === selectedSong.id;
        const cue = playlist?.cues.find((item) => item.id === liveCueId && songMatches(item))
            || playlist?.cues.find((item) => item.id === previewCueId && songMatches(item))
            || playlist?.cues.find(songMatches);
        if (!cue) {
            notify('Apply unavailable', 'The current service playlist does not include this song', 'warn');
            return;
        }
        updateSongSection(selectedSong.id, selectedSectionId, { type: editorType, text: editorText });
        const cueSections = Array.isArray(cue.content?.sections)
            ? cue.content.sections
            : [];
        const updatedSections = cueSections.map((section) => section.id === selectedSectionId
            ? { ...section, type: editorType, text: editorText }
            : section);
        try {
            await presentations_1.presentationService.updateCue({ id: cue.id, content: { ...cue.content, sections: updatedSections } });
            const targetSection = updatedSections.find((section) => section.id === selectedSectionId);
            const slideIds = (targetSection?.slides || []).map((slide) => slide.id).filter((id) => Number.isSafeInteger(id) && id > 0);
            const slideTexts = splitPresentationText(editorText);
            for (let index = 0; index < slideIds.length; index += 1) {
                try {
                    const scene = await presentations_1.presentationService.getScene(slideIds[index]);
                    const text = slideTexts[index] ?? slideTexts[slideTexts.length - 1] ?? editorText;
                    const updatedScene = {
                        ...scene,
                        layers: scene.layers.map((layer) => ({
                            ...layer,
                            elements: layer.elements.map((element) => element.type === 'text'
                                ? { ...element, content: { ...element.content, text } }
                                : element),
                        })),
                    };
                    await presentations_1.presentationService.saveScene(updatedScene);
                }
                catch (error) {
                    console.error('Failed to update scene for service item:', error);
                }
            }
            await loadProjectWorkspace(activeProjectId, activePlaylistId);
            notify('Applied to service item', `${selectedSong.title} · ${cue.title}`, 'success');
        }
        catch (error) {
            notify('Apply failed', String(error), 'warn');
        }
    };
    const setAspectRatioPersisted = (ratio) => {
        setAspectRatio(ratio);
        updateOutputConfig(activeOutputId, { aspectRatio: ratio });
    };
    const setOverscanPercentPersisted = (value) => {
        const clamped = Math.max(0, Math.min(20, value));
        setOverscanPercent(clamped);
        updateOutputConfig(activeOutputId, { overscanPercent: clamped });
    };
    const toggleNdi = async () => {
        const status = await window?.worship?.ndi?.enable?.(!ndiEnabled);
        setNdiAvailable(Boolean(status?.available));
        setNdiEnabled(Boolean(status?.enabled));
        if (!status?.available) {
            const reason = status?.reason || 'No NDI adapter is installed.';
            setNdiReason(reason);
            notify('NDI output unavailable', reason, 'warn');
        }
    };
    const updateLook = (targetOutId, patch) => {
        const currentLook = looks[targetOutId] || { background: '#111111', template: 'default', layers: ['background', 'media', 'slide_content'] };
        setLook(targetOutId, { ...currentLook, ...patch });
    };
    const toggleOutputLock = (outId) => {
        const locked = !lockedOutputIds.includes(outId);
        window?.worship?.outputs?.setLocked?.(outId, locked);
        setLockedOutputIds((current) => locked
            ? current.includes(outId) ? current : [...current, outId]
            : current.filter((id) => id !== outId));
        notify(locked ? `Output ${outId} locked` : `Output ${outId} unlocked`, locked ? 'Content and media transport are held on this output' : 'The latest queued output state is now active', locked ? 'warn' : 'success');
    };
    const updateStageLayout = (patch) => {
        const projectId = activeProjectId;
        if (!projectId)
            return;
        const next = { ...(stageLayouts[3] || presentation_2.DEFAULT_STAGE_LAYOUT), ...patch };
        setStageLayouts((current) => ({ ...current, 3: next }));
        void db_1.dbService.stageLayouts.save(projectId, 3, next).then((saved) => setStageLayouts((current) => ({ ...current, 3: saved }))).catch((error) => notify('Stage layout could not be saved', String(error), 'warn'));
    };
    const enableRemote = async (args) => {
        try {
            const status = await window.worship.remote.enable(args);
            setRemoteStatus(status);
            notify('Remote control enabled', `${args.lanEnabled ? 'LAN' : 'Local'} access · port ${status.port}`, 'success');
        }
        catch (error) {
            notify('Remote control could not start', String(error), 'warn');
        }
    };
    const disableRemote = async () => {
        try {
            setRemoteStatus(await window.worship.remote.disable());
            notify('Remote control disabled', 'Paired remote clients were disconnected', 'info');
        }
        catch (error) {
            notify('Remote control could not stop', String(error), 'warn');
        }
    };
    const commitSongTitle = () => {
        if (!selectedSong)
            return;
        updateSongTitle(selectedSong.id, songTitleDraft);
    };
    const importSongs = async () => {
        try {
            const filePaths = await window.worship.dialog.openFiles({
                title: 'Import Songs',
                filters: [{ name: 'Song Files', extensions: ['txt', 'json', 'cho', 'chordpro', 'pro', 'usr', 'xml'] }],
                multiSelections: true,
            });
            if (!filePaths.length)
                return;
            const parsedSongs = [];
            const importedSongs = [];
            const failures = [];
            for (const filePath of filePaths) {
                try {
                    const data = await window.worship.fs.readTextFile(filePath);
                    const parsed = parseSongImport(filePath, data);
                    const fileName = filePath.split('\\').pop()?.split('/').pop() || filePath;
                    parsedSongs.push({ fileName, song: parsed });
                }
                catch (error) {
                    const fileName = filePath.split('\\').pop()?.split('/').pop() || filePath;
                    failures.push(`${fileName}: ${error instanceof Error ? error.message : String(error)}`);
                }
            }
            for (let start = 0; start < parsedSongs.length; start += 100) {
                const batch = parsedSongs.slice(start, start + 100);
                try {
                    importedSongs.push(...await db_1.dbService.songs.importMany(batch.map(({ song }) => song)));
                }
                catch (error) {
                    const detail = error instanceof Error ? error.message : String(error);
                    for (const item of batch)
                        failures.push(`${item.fileName}: ${detail}`);
                }
            }
            if (importedSongs.length) {
                store_1.useStore.setState((state) => ({ songs: [...state.songs, ...importedSongs] }));
                setSelectedSongId(importedSongs[0].id);
                notify(failures.length ? 'Songs imported with skipped files' : 'Songs imported', `${importedSongs.length} added${failures.length ? ` · ${failures.length} failed: ${failures[0]}` : ''}`, failures.length ? 'warn' : 'success');
            }
            else if (failures.length) {
                notify('Import failed', failures[0], 'warn');
            }
        }
        catch (error) {
            console.error('Failed to import songs:', error);
            notify('Import failed', error instanceof Error ? error.message : 'Could not import selected songs', 'warn');
        }
    };
    const importMedia = async () => {
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)();
                if (!files.length)
                    return;
                const assets = await browserMedia_1.browserMedia.importFiles(files);
                await refreshMediaAssets();
                notify('Media imported', `${assets.length} item(s) added to this browser`, 'success');
                return;
            }
            const filePaths = await window.worship.dialog.openFiles({
                title: 'Import Media',
                filters: [{ name: 'Media Files', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }],
                multiSelections: true,
            });
            if (!filePaths.length)
                return;
            const assets = filePaths.map((filePath) => {
                const isVideo = (0, presentation_1.presentationMediaType)(filePath) === 'video';
                return {
                    path: filePath,
                    type: isVideo ? 'video' : 'image',
                    name: (0, presentation_1.presentationAssetName)(filePath),
                    duration: isVideo ? 0 : null,
                    folderId: null,
                };
            });
            await db_1.dbService.media.createAssets(assets);
            await refreshMediaAssets();
            notify('Media imported', `${filePaths.length} item(s) added`, 'success');
        }
        catch (error) {
            console.error('Failed to import media:', error);
            notify('Import failed', error instanceof Error ? error.message : 'Could not import selected files', 'warn');
        }
    };
    const connectSync = () => {
        if (syncSocket || !syncUrl)
            return;
        const socket = new WebSocket(syncUrl);
        socket.onopen = () => setSyncConnected(true);
        socket.onclose = () => { setSyncConnected(false); setSyncSocket(null); };
        socket.onmessage = (event) => {
            try {
                const msg = JSON.parse(String(event.data || '{}'));
                if (msg?.type === 'state' && msg.payload?.outId && msg.payload?.state) {
                    notify('Unpaired sync message ignored', 'Use the paired Remote Control connection to accept operator actions', 'warn');
                }
            }
            catch { /* ignore malformed sync messages */ }
        };
        setSyncSocket(socket);
    };
    const disconnectSync = () => {
        if (!syncSocket)
            return;
        syncSocket.close();
        setSyncSocket(null);
        setSyncConnected(false);
    };
    const changeProject = async (projectId) => {
        try {
            await loadProjectWorkspace(projectId);
        }
        catch (error) {
            notify('Project could not be opened', String(error), 'warn');
        }
    };
    const changePlaylist = async (playlistId) => {
        if (activeProjectId == null)
            return;
        try {
            await loadProjectWorkspace(activeProjectId, playlistId);
        }
        catch (error) {
            notify('Playlist could not be opened', String(error), 'warn');
        }
    };
    const ensureCueSlideSet = async (cue) => {
        if (activeProjectId == null)
            return null;
        const existing = await presentations_1.presentationService.getSceneForCue(cue.id);
        if (existing)
            return existing;
        const cueType = String(cue.type || '').toLowerCase();
        const generatedScenes = [];
        let firstSavedScene = null;
        let generatedSections = [];
        const mediaPath = typeof cue.content.mediaPath === 'string' ? cue.content.mediaPath : '';
        if (mediaPath) {
            const playback = cue.content.mediaPlayback && typeof cue.content.mediaPlayback === 'object' && !Array.isArray(cue.content.mediaPlayback)
                ? cue.content.mediaPlayback
                : undefined;
            const scene = (0, presentationScenes_1.createMediaScene)({
                projectId: activeProjectId,
                cueId: cue.id,
                title: cue.title,
                path: mediaPath,
                mediaType: typeof cue.content.mediaType === 'string' ? cue.content.mediaType : 'image',
                theme: theme,
                playback,
            });
            return presentations_1.presentationService.saveScene(scene);
        }
        if (cueType === 'song') {
            const linkedSong = songs.find((song) => song.id === cue.sourceId)
                || songs.find((song) => String(song.title || '').trim().toLowerCase() === cue.title.trim().toLowerCase());
            const storedSections = Array.isArray(cue.content.sections)
                ? cue.content.sections
                : [];
            const sourceSections = storedSections.length ? storedSections : linkedSong?.sections || [];
            const counts = [];
            sourceSections.forEach((section, sectionIndex) => {
                const sectionText = String(section.text || '');
                const slideTexts = splitPresentationText(sectionText);
                counts.push(slideTexts.length);
                slideTexts.forEach((text, slideIndex) => {
                    const sectionType = String(section.type || ('Section ' + (sectionIndex + 1)));
                    const label = sectionType + (slideTexts.length > 1 ? ' ' + (slideIndex + 1) : '');
                    generatedScenes.push((0, presentationScenes_1.createGeneratedTextScene)({
                        projectId: activeProjectId,
                        cueId: cue.id,
                        title: cue.title + ' — ' + label,
                        text,
                        theme: theme,
                        order: generatedScenes.length + 1,
                        kind: 'song',
                        sectionId: section.id,
                        slideIndex: slideIndex + 1,
                    }));
                });
            });
            if (!generatedScenes.length)
                return null;
            const savedScenes = await presentations_1.presentationService.saveSceneSet(generatedScenes);
            firstSavedScene = savedScenes[0] || null;
            let sceneIndex = 0;
            generatedSections = sourceSections.map((section, sectionIndex) => {
                const count = counts[sectionIndex] || 0;
                const slides = savedScenes.slice(sceneIndex, sceneIndex + count).map((scene) => ({ id: scene.id, title: scene.title }));
                sceneIndex += count;
                return { id: section.id, type: String(section.type || ('Section ' + (sectionIndex + 1))), text: String(section.text || ''), slides };
            });
        }
        else if (cueType === 'scripture') {
            const sourceText = String(cue.content.text || '');
            const reference = String(cue.content.reference || cue.title);
            const normalizedText = sourceText.trimStart();
            const bodyText = normalizedText.toLowerCase().startsWith(reference.toLowerCase())
                ? normalizedText.slice(reference.length).replace(/^\s*(?:[-:]\s*)?/, '')
                : sourceText;
            const slideTexts = splitPresentationText(bodyText || sourceText);
            const scriptureScenes = slideTexts.map((text, index) => (0, presentationScenes_1.createGeneratedTextScene)({
                projectId: activeProjectId,
                cueId: cue.id,
                title: cue.title + (slideTexts.length > 1 ? ' · ' + (index + 1) + '/' + slideTexts.length : ''),
                text,
                theme: theme,
                order: index + 1,
                kind: 'scripture',
                reference,
                slideIndex: index + 1,
            }));
            if (!scriptureScenes.length)
                return null;
            const savedScenes = await presentations_1.presentationService.saveSceneSet(scriptureScenes);
            firstSavedScene = savedScenes[0] || null;
            generatedSections = [{
                    id: 0,
                    type: reference,
                    text: sourceText,
                    slides: savedScenes.map((scene) => ({ id: scene.id, title: scene.title })),
                }];
        }
        else {
            return null;
        }
        const generatedContent = { ...cue.content, sections: generatedSections };
        await presentations_1.presentationService.updateCue({ id: cue.id, content: generatedContent });
        setProjectWorkspace((current) => current ? {
            ...current,
            playlists: current.playlists.map((playlist) => ({
                ...playlist,
                cues: playlist.cues.map((item) => item.id === cue.id ? { ...item, content: generatedContent } : item),
            })),
        } : current);
        return firstSavedScene || await presentations_1.presentationService.getSceneForCue(cue.id);
    };
    const selectCueForPreview = async (cue, fallbackContent) => {
        setPreviewScene(null);
        setPreviewCueId(cue.id);
        try {
            const scene = await presentations_1.presentationService.getSceneForCue(cue.id) || await ensureCueSlideSet(cue);
            if (scene) {
                setPreviewScene(scene);
                setCurrentSlide(scene.title);
                return;
            }
        }
        catch (error) {
            notify('Saved slide unavailable', String(error), 'warn');
        }
        setCurrentSlide(fallbackContent || String(cue.content.text || cue.title));
    };
    const selectScheduleCue = async (content, cueId) => {
        if (cueId) {
            const cue = activePlaylist?.cues.find((item) => item.id === cueId);
            if (cue) {
                await selectCueForPreview(cue, content);
                return;
            }
        }
        setPreviewScene(null);
        setPreviewCueId(cueId ?? null);
        setCurrentSlide(content);
    };
    goLiveRef.current = goLive;
    selectScheduleCueRef.current = (content, cueId) => { void selectScheduleCue(content, cueId); };
    const selectArrangementSection = async (section, slideId) => {
        if (slideId != null) {
            try {
                const scene = await presentations_1.presentationService.getScene(slideId);
                setPreviewScene(scene);
                setCurrentSlide(scene.title);
                return;
            }
            catch (error) {
                notify('Generated slide unavailable', String(error), 'warn');
            }
        }
        setPreviewScene(null);
        const transposed = transposeChordMarkup(section.text, transposeSteps);
        setCurrentSlide(showChords ? transposed : stripChordMarkup(transposed));
    };
    const sendStageMessage = async () => {
        const message = await showDialog({ type: 'prompt', title: 'Stage-only Message', defaultValue: stageMessage, confirmLabel: 'Send' });
        if (typeof message !== 'string')
            return;
        setStageMessage(message.trim());
        sendLiveState(liveSlide, liveScene, liveCueId, { message: message.trim() });
        notify('Stage message sent', 'The message appears on stage outputs only', 'success');
    };
    const startStageTimer = async () => {
        const value = await showDialog({ type: 'prompt', title: 'Stage Countdown', defaultValue: '5', confirmLabel: 'Start' });
        if (typeof value !== 'string')
            return;
        const minutes = Number(value);
        if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
            notify('Invalid timer', 'Enter a duration from 1 to 1440 minutes', 'warn');
            return;
        }
        const startedAt = Date.now();
        const timer = { mode: 'countdown', label: 'COUNTDOWN', startedAt, expiresAt: startedAt + Math.round(minutes * 60000) };
        setStageTimer(timer);
        if (activeProjectId != null)
            void presentations_1.presentationService.stopTimers(activeProjectId).catch((error) => console.warn('Existing project timer could not be stopped:', error));
        sendLiveState(liveSlide, liveScene, liveCueId, { timer });
        notify('Stage timer started', `${minutes} minute countdown`, 'success');
    };
    const stopStageTimer = () => {
        setStageTimer(null);
        if (activeProjectId != null)
            void presentations_1.presentationService.stopTimers(activeProjectId).catch((error) => notify('Timer could not be stopped', String(error), 'warn'));
        sendLiveState(liveSlide, liveScene, liveCueId, { timer: null });
        notify('Stage timer stopped', undefined, 'info');
    };
    const onSavedTimerChange = (saved) => {
        const timer = saved ? {
            mode: saved.mode,
            label: saved.name,
            startedAt: Date.parse(saved.startedAt || '') || Date.now(),
            ...(saved.deadlineAt ? { expiresAt: Date.parse(saved.deadlineAt) } : {}),
        } : null;
        setStageTimer(timer);
        sendLiveState(liveSlide, liveScene, liveCueId, { timer });
    };
    const runMacro = async (macro, depth = 0, silent = false, expectedLiveCueId) => {
        if (depth >= 8) {
            const error = new Error('Nested macros exceeded the 8-level safety limit');
            if (!silent) {
                notify('Macro stopped', error.message, 'warn');
                return;
            }
            throw error;
        }
        const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        try {
            for (const action of macro.actions) {
                if (macro.id > 0 && activeProjectIdRef.current !== macro.projectId)
                    throw new Error('Macro stopped because the project changed.');
                const [type, ...embeddedValue] = String(action.type || '').split(':');
                const value = action.value ?? (embeddedValue.length ? embeddedValue.join(':') : undefined);
                if (type === 'delay') {
                    const ms = Math.max(0, Math.min(10000, Number(value) || 0));
                    await new Promise((resolve) => window.setTimeout(resolve, ms));
                }
                else if (type === 'cue.select') {
                    const cue = playlist?.cues.find((item) => item.id === Number(value));
                    if (cue)
                        await selectScheduleCue(typeof cue.content.text === 'string' ? cue.content.text : cue.title, cue.id);
                }
                else if (type === 'cue.live') {
                    goLive();
                }
                else if (type === 'macro.run') {
                    const macros = await presentations_1.presentationService.listMacros(activeProjectId || macro.projectId);
                    const nested = macros.find((item) => item.id === Number(value));
                    if (!nested)
                        throw new Error(`Macro ${String(value)} is unavailable in this project.`);
                    await runMacro(nested, depth + 1, true, expectedLiveCueId);
                }
                else if (type === 'osc.send') {
                    const result = await window?.worship?.devices?.sendOsc?.({
                        host: String(action.host || ''),
                        port: Number(action.port),
                        address: String(action.address || ''),
                        valueType: String(action.valueType || 'none'),
                        value: action.value,
                    });
                    if (!result?.sent)
                        throw new Error('OSC message could not be sent.');
                }
                else if (type === 'dmx.send') {
                    const result = await window?.worship?.devices?.sendDmx?.(action);
                    if (!result?.sent)
                        throw new Error('DMX requires the desktop app and an Art-Net receiver.');
                }
                else if (type === 'midi.send') {
                    await (0, midiOutput_1.sendMidiOutput)({ messageType: action.messageType, channel: action.channel, number: action.number, value: action.value });
                }
                else if (type === 'cue.next' || type === 'cue.previous') {
                    if (!playlist?.cues.length)
                        continue;
                    const currentIndex = playlist.cues.findIndex((cue) => cue.id === liveCueId);
                    const targetIndex = type === 'cue.next' ? Math.min(playlist.cues.length - 1, currentIndex + 1) : Math.max(0, (currentIndex < 0 ? 0 : currentIndex) - 1);
                    const cue = playlist.cues[targetIndex];
                    if (!cue)
                        continue;
                    if (expectedLiveCueId != null && liveCueIdRef.current !== expectedLiveCueId)
                        continue;
                    const scene = await presentations_1.presentationService.getSceneForCue(cue.id).catch(() => null) || await ensureCueSlideSet(cue).catch(() => null);
                    if (expectedLiveCueId != null && liveCueIdRef.current !== expectedLiveCueId)
                        continue;
                    const slide = scene?.title || (typeof cue.content.text === 'string' ? cue.content.text : cue.title);
                    setPreviewCueId(cue.id);
                    setLiveCueId(cue.id);
                    setPreviewScene(scene);
                    setLiveScene(scene);
                    setCurrentSlide(slide);
                    setLiveSlide(slide);
                    setIsOnAir(true);
                    sendLiveState(slide, scene, cue.id);
                }
                else if (type.startsWith('media.')) {
                    const mediaAction = type.slice('media.'.length);
                    const allowedMediaActions = ['play', 'pause', 'stop', 'seek', 'mute', 'unmute'];
                    if (!allowedMediaActions.includes(mediaAction))
                        throw new Error(`Unsupported media action: ${mediaAction}`);
                    const seconds = type === 'media.seek' ? Number(value) : undefined;
                    const result = await window?.worship?.outputs?.actions?.media?.(mediaAction, seconds);
                    if (!result?.outputCount)
                        throw new Error('No output windows are open for media transport.');
                }
                else if (type === 'output.black') {
                    if (window?.worship?.outputs?.actions?.black)
                        window.worship.outputs.actions.black();
                    else if (!window.worship)
                        browserOutput_1.browserOutputs.action('BLACK');
                }
                else if (type === 'output.logo') {
                    if (window?.worship?.outputs?.actions?.logo)
                        window.worship.outputs.actions.logo();
                    else if (!window.worship)
                        browserOutput_1.browserOutputs.action('LOGO');
                }
                else if (type === 'output.clear') {
                    if (window?.worship?.outputs?.actions?.clear)
                        window.worship.outputs.actions.clear();
                    else if (!window.worship)
                        browserOutput_1.browserOutputs.action('CLEAR');
                    sendLiveState(liveSlide, liveScene, liveCueId);
                }
                else if (type === 'stage.message') {
                    const message = String(value || '');
                    setStageMessage(message);
                    sendLiveState(liveSlide, liveScene, liveCueId, { message });
                }
                else if (type === 'timer.start') {
                    const seconds = Math.max(1, Math.min(86400, Number(value) || 300));
                    if (activeProjectId != null)
                        await presentations_1.presentationService.stopTimers(activeProjectId);
                    const startedAt = Date.now();
                    const timer = { mode: 'countdown', label: 'COUNTDOWN', startedAt, expiresAt: startedAt + seconds * 1000 };
                    setStageTimer(timer);
                    sendLiveState(liveSlide, liveScene, liveCueId, { timer });
                }
                else if (type === 'timer.stop') {
                    setStageTimer(null);
                    if (activeProjectId != null)
                        await presentations_1.presentationService.stopTimers(activeProjectId);
                    sendLiveState(liveSlide, liveScene, liveCueId, { timer: null });
                }
                else {
                    throw new Error(`Unsupported macro action: ${type || '(empty)'}`);
                }
            }
            if (!silent)
                notify('Macro completed', macro.name, 'success');
        }
        catch (error) {
            if (!silent)
                notify('Macro stopped', String(error), 'warn');
            else
                throw error;
        }
    };
    runMacroRef.current = runMacro;
    (0, automationScheduler_1.setAutomationRunner)(async (macroId) => {
        const projectId = activeProjectId;
        if (projectId == null)
            throw new Error('Open a desktop project to run scheduled macros.');
        const macro = (await presentations_1.presentationService.listMacros(projectId)).find((item) => item.id === macroId);
        if (!macro)
            throw new Error(`Macro ${macroId} is unavailable in this project.`);
        if (activeProjectIdRef.current !== projectId)
            throw new Error('The project changed before the macro could run.');
        await runMacroRef.current(macro, 0, true);
    });
    const liveCue = activePlaylist?.cues.find((cue) => cue.id === liveCueId);
    const liveCueIndex = activePlaylist?.cues.findIndex((cue) => cue.id === liveCueId) ?? -1;
    const liveCueAutoAdvanceSeconds = liveCue ? cueAutoAdvanceSeconds(liveCue) : 0;
    autoAdvanceSecondsRef.current = liveCueAutoAdvanceSeconds;
    const autoAdvanceProgressRef = react_1.default.useRef(null);
    react_1.default.useEffect(() => {
        if (isOutput || !isOnAir || presentationPaused || !liveCueId || liveCueAutoAdvanceSeconds < 1 || liveCueAutoAdvanceSeconds > 3600)
            return;
        const cueCount = activePlaylist?.cues.length || 0;
        if (liveCueIndex < 0 || liveCueIndex >= cueCount - 1)
            return;
        const scheduledCueId = liveCueId;
        const savedProgress = autoAdvanceProgressRef.current;
        const remainingMs = savedProgress?.cueId === scheduledCueId && savedProgress.seconds === liveCueAutoAdvanceSeconds && savedProgress.remainingMs !== undefined
            ? savedProgress.remainingMs
            : liveCueAutoAdvanceSeconds * 1000;
        const deadline = Date.now() + remainingMs;
        autoAdvanceProgressRef.current = { cueId: scheduledCueId, seconds: liveCueAutoAdvanceSeconds, deadline };
        const timer = window.setTimeout(() => {
            if (liveCueIdRef.current !== scheduledCueId)
                return;
            autoAdvanceProgressRef.current = null;
            void runMacroRef.current({
                id: -2,
                projectId: activeProjectId || 1,
                name: 'Cue autoplay',
                actions: [{ type: 'cue.next' }],
                createdAt: '',
                updatedAt: '',
            }, 0, true, scheduledCueId);
        }, remainingMs);
        return () => {
            window.clearTimeout(timer);
            if (presentationPausedRef.current && liveCueIdRef.current === scheduledCueId && autoAdvanceSecondsRef.current === liveCueAutoAdvanceSeconds) {
                autoAdvanceProgressRef.current = { cueId: scheduledCueId, seconds: liveCueAutoAdvanceSeconds, deadline, remainingMs: Math.max(0, deadline - Date.now()) };
            }
            else if (liveCueIdRef.current !== scheduledCueId || autoAdvanceSecondsRef.current !== liveCueAutoAdvanceSeconds) {
                autoAdvanceProgressRef.current = null;
            }
        };
    }, [isOutput, isOnAir, presentationPaused, liveCueId, liveCueAutoAdvanceSeconds, liveCueIndex, activePlaylist?.cues.length, activePlaylistId, activeProjectId]);
    react_1.default.useEffect(() => {
        if (isOutput || !window.worship?.remote?.onAction)
            return;
        return window.worship.remote.onAction((payload) => {
            if (payload.role !== 'operator')
                return;
            void runMacro({
                id: -1, projectId: activeProjectId || 1, name: 'Remote action',
                actions: [{ type: payload.action }], createdAt: '', updatedAt: '',
            });
        });
    }, [isOutput, runMacro, activeProjectId]);
    react_1.default.useEffect(() => {
        if (isOutput || !window.worship?.devices?.restoreOscInput)
            return;
        void window.worship.devices.restoreOscInput().then(({ status }) => {
            if (status?.error)
                console.warn('Saved OSC input listener could not start:', status.error);
        }).catch((error) => console.warn('Saved OSC input configuration could not be loaded:', error));
    }, [isOutput]);
    const addCurrentPlaylistCue = async () => {
        if (!activePlaylistId || !activeProjectId)
            return;
        const activePlaylist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        try {
            if (activePlaylist?.legacyScheduleId != null) {
                await db_1.dbService.schedule.addItem('Song', 'New Item', activePlaylist.legacyScheduleId);
            }
            else {
                await presentations_1.presentationService.createCue({ playlistId: activePlaylistId, type: 'other', title: 'New Item', content: { text: 'New Item' } });
            }
            await loadProjectWorkspace(activeProjectId, activePlaylistId);
            notify('Service item added', 'The playlist has been updated', 'success');
        }
        catch (error) {
            notify('Service item could not be added', String(error), 'warn');
        }
    };
    const queueSelectedSong = async () => {
        if (!selectedSong || !activePlaylistId || !activeProjectId)
            return;
        const activePlaylist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        const content = {
            text: selectedSong.sections[0]?.text || selectedSong.title,
            songId: selectedSong.id,
            sectionIds: selectedSong.sections.map((section) => section.id),
            sections: selectedSong.sections.map((section) => ({ id: section.id, type: section.type, text: section.text })),
        };
        try {
            let cue;
            if (activePlaylist?.legacyScheduleId != null) {
                const legacyItem = await db_1.dbService.schedule.addItem('song', selectedSong.title, activePlaylist.legacyScheduleId);
                const updatedWorkspace = await loadProjectWorkspace(activeProjectId, activePlaylistId);
                cue = updatedWorkspace.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacyItem.id);
            }
            else {
                cue = await presentations_1.presentationService.createCue({ playlistId: activePlaylistId, type: 'song', title: selectedSong.title, sourceId: selectedSong.id, content });
            }
            if (cue)
                await presentations_1.presentationService.updateCue({ id: cue.id, type: 'song', title: selectedSong.title, sourceId: selectedSong.id, content });
            if (cue && selectedSong.sections.length) {
                try {
                    const generatedScenes = [];
                    const sectionSlideCounts = [];
                    selectedSong.sections.forEach((section, sectionIndex) => {
                        const slideTexts = splitPresentationText(section.text);
                        sectionSlideCounts.push(slideTexts.length);
                        slideTexts.forEach((text, slideIndex) => {
                            const label = `${section.type || `Section ${sectionIndex + 1}`}${slideTexts.length > 1 ? ` ${slideIndex + 1}` : ''}`;
                            generatedScenes.push((0, presentationScenes_1.createGeneratedTextScene)({
                                projectId: activeProjectId,
                                cueId: cue.id,
                                title: `${selectedSong.title} — ${label}`,
                                text,
                                theme: theme,
                                order: generatedScenes.length + 1,
                                kind: 'song',
                                sectionId: section.id,
                                slideIndex: slideIndex + 1,
                            }));
                        });
                    });
                    if (generatedScenes.length) {
                        const savedScenes = await presentations_1.presentationService.saveSceneSet(generatedScenes);
                        let sceneIndex = 0;
                        const generatedSections = content.sections.map((section, sectionIndex) => {
                            const count = sectionSlideCounts[sectionIndex] || 0;
                            const slides = savedScenes.slice(sceneIndex, sceneIndex + count).map((scene) => ({ id: scene.id, title: scene.title }));
                            sceneIndex += count;
                            return { ...section, slides };
                        });
                        await presentations_1.presentationService.updateCue({ id: cue.id, content: { ...content, sections: generatedSections } });
                    }
                }
                catch (error) {
                    notify('Song queued without generated slides', String(error), 'warn');
                }
            }
            await loadProjectWorkspace(activeProjectId, activePlaylistId);
            notify('Song queued', `${selectedSong.title} · ${selectedSong.sections.length} arrangement sections`, 'success');
        }
        catch (error) {
            notify('Song could not be queued', String(error), 'warn');
        }
    };
    const queueMediaAsset = async (asset, playback) => {
        if (!activePlaylistId || !activeProjectId) {
            notify('Select a project playlist first', 'Media can be queued after choosing a project', 'warn');
            return;
        }
        const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        const content = { text: asset.name || (0, presentation_1.presentationAssetName)(asset.path), mediaPath: asset.path, mediaType: asset.type, assetId: asset.id, mediaPlayback: playback };
        let cue;
        if (playlist?.legacyScheduleId != null) {
            const legacy = await db_1.dbService.schedule.addItem(asset.type, asset.name || asset.path, playlist.legacyScheduleId);
            const updated = await loadProjectWorkspace(activeProjectId, activePlaylistId);
            cue = updated.playlists.find((item) => item.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacy.id);
        }
        else {
            cue = await presentations_1.presentationService.createCue({ playlistId: activePlaylistId, type: asset.type, title: asset.name || 'Media', content });
        }
        if (cue)
            await presentations_1.presentationService.updateCue({ id: cue.id, type: asset.type, title: asset.name || 'Media', content });
        await loadProjectWorkspace(activeProjectId, activePlaylistId);
    };
    const queueScripture = async (cueInput) => {
        if (!activePlaylistId || !activeProjectId) {
            notify('Select a project playlist first', 'Scripture can be queued after choosing a project', 'warn');
            return;
        }
        const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId);
        const content = { text: cueInput.text, reference: cueInput.reference, ...(cueInput.translation ? { translation: cueInput.translation } : {}) };
        let cue;
        if (playlist?.legacyScheduleId != null) {
            const legacy = await db_1.dbService.schedule.addItem('scripture', cueInput.title, playlist.legacyScheduleId);
            const updated = await loadProjectWorkspace(activeProjectId, activePlaylistId);
            cue = updated.playlists.find((item) => item.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacy.id);
        }
        else {
            cue = await presentations_1.presentationService.createCue({ playlistId: activePlaylistId, type: 'scripture', title: cueInput.title, content });
        }
        if (cue)
            await presentations_1.presentationService.updateCue({ id: cue.id, type: 'scripture', title: cueInput.title, content });
        if (cue) {
            try {
                const escapedReference = cueInput.reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const bodyText = cueInput.text.replace(new RegExp(`^\\s*${escapedReference}\\s*(?:[-:]\\s*)?`, 'i'), '');
                const slideTexts = splitPresentationText(bodyText || cueInput.text);
                const scenes = slideTexts.map((text, index) => (0, presentationScenes_1.createGeneratedTextScene)({
                    projectId: activeProjectId,
                    cueId: cue.id,
                    title: `${cueInput.title}${slideTexts.length > 1 ? ` · ${index + 1}/${slideTexts.length}` : ''}`,
                    text,
                    theme: theme,
                    order: index + 1,
                    kind: 'scripture',
                    reference: cueInput.reference,
                    slideIndex: index + 1,
                }));
                if (scenes.length) {
                    const savedScenes = await presentations_1.presentationService.saveSceneSet(scenes);
                    const scriptureSection = {
                        id: 0,
                        type: cueInput.reference,
                        text: cueInput.text,
                        slides: savedScenes.map((scene) => ({ id: scene.id, title: scene.title })),
                    };
                    await presentations_1.presentationService.updateCue({ id: cue.id, content: { ...content, sections: [scriptureSection] } });
                }
            }
            catch (error) {
                notify('Scripture queued without generated slides', String(error), 'warn');
            }
        }
        await loadProjectWorkspace(activeProjectId, activePlaylistId);
    };
    const moveCurrentPlaylistCue = async (from, to) => {
        if (!activePlaylistId || !activeProjectId || !projectWorkspace)
            return;
        const activePlaylist = projectWorkspace.playlists.find((item) => item.id === activePlaylistId);
        if (!activePlaylist)
            return;
        const cues = activePlaylist.cues.slice();
        const [moved] = cues.splice(from, 1);
        if (!moved)
            return;
        cues.splice(to, 0, moved);
        try {
            await presentations_1.presentationService.moveCues(activePlaylist.id, cues.map((cue) => cue.id));
            const legacyIds = cues.map((cue) => cue.legacyScheduleItemId);
            if (activePlaylist.legacyScheduleId != null && legacyIds.every((id) => typeof id === 'number')) {
                await db_1.dbService.schedule.moveItems(legacyIds, activePlaylist.legacyScheduleId);
            }
            await loadProjectWorkspace(activeProjectId, activePlaylist.id);
            notify('Playlist reordered', 'Cue order saved', 'info');
        }
        catch (error) {
            notify('Playlist could not be reordered', String(error), 'warn');
        }
    };
    const setCueAutoAdvance = async (cueId, currentSeconds) => {
        if (activeProjectId == null || !activePlaylistId || !projectWorkspace)
            return;
        const playlist = projectWorkspace.playlists.find((item) => item.id === activePlaylistId);
        const cue = playlist?.cues.find((item) => item.id === cueId);
        if (!playlist || !cue)
            return;
        const value = await showDialog({
            type: 'prompt',
            title: `Auto-advance · ${cue.title}`,
            message: 'Enter seconds after this cue goes live before the next cue is taken live. Leave blank to turn autoplay off. Range: 1–3600 seconds.',
            defaultValue: currentSeconds > 0 ? String(currentSeconds) : '',
            confirmLabel: 'Save',
        });
        if (typeof value !== 'string')
            return;
        const trimmed = value.trim();
        const seconds = trimmed ? Number(trimmed) : 0;
        if (trimmed && (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 3600)) {
            notify('Invalid autoplay delay', 'Enter a whole number from 1 to 3600 seconds, or leave it blank to disable.', 'warn');
            return;
        }
        const content = { ...cue.content };
        if (seconds > 0)
            content.autoAdvanceSeconds = seconds;
        else
            delete content.autoAdvanceSeconds;
        try {
            await presentations_1.presentationService.updateCue({ id: cue.id, content });
            const updatedCue = { ...cue, content };
            const updatedPlaylist = { ...playlist, cues: playlist.cues.map((item) => item.id === cue.id ? updatedCue : item) };
            setProjectWorkspace((current) => current?.project.id === activeProjectId ? {
                ...current,
                playlists: current.playlists.map((item) => item.id === updatedPlaylist.id ? updatedPlaylist : item),
            } : current);
            if (activeProjectIdRef.current === activeProjectId && activePlaylistIdRef.current === updatedPlaylist.id) {
                store_1.useStore.setState({ schedule: updatedPlaylist.cues.map((item) => ({
                        id: item.id,
                        cueId: item.id,
                        type: item.type,
                        content: typeof item.content.text === 'string' ? item.content.text : item.title,
                        autoAdvanceSeconds: cueAutoAdvanceSeconds(item),
                    })) });
            }
            notify(seconds > 0 ? 'Autoplay delay saved' : 'Autoplay disabled', seconds > 0 ? `Next cue goes live after ${seconds} seconds.` : cue.title, 'success');
        }
        catch (error) {
            notify('Autoplay setting could not be saved', String(error), 'warn');
        }
    };
    const sendMediaToPreview = (asset, playback) => {
        const title = asset.name || (0, presentation_1.presentationAssetName)(asset.path);
        const scene = (0, presentationScenes_1.createMediaScene)({
            projectId: activeProjectId || 0,
            title,
            path: asset.path,
            mediaType: asset.type,
            theme: theme,
            playback,
        });
        setPreviewScene(scene);
        setPreviewCueId(null);
        setCurrentSlide(scene.title);
        notify('Media to preview', asset.name || 'Preview media changed', 'info');
    };
    const sendMediaToLive = (asset, playback) => {
        if (presentationPaused) {
            notify('Presentation paused', 'Resume before sending media live', 'warn');
            return false;
        }
        const title = asset.name || (0, presentation_1.presentationAssetName)(asset.path);
        const scene = (0, presentationScenes_1.createMediaScene)({
            projectId: activeProjectId || 0,
            title,
            path: asset.path,
            mediaType: asset.type,
            theme: theme,
            playback,
        });
        setPreviewScene(scene);
        setLiveScene(scene);
        setLiveCueId(null);
        setCurrentSlide(scene.title);
        setLiveSlide(scene.title);
        sendLiveState(scene.title, scene, null);
        setIsOnAir(true);
        notify('Media sent live', asset.name || 'Live outputs updated', 'success');
        return true;
    };
    const addBackgroundAssets = async () => {
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)();
                if (!files.length)
                    return;
                const assets = await browserMedia_1.browserMedia.importFiles(files);
                await refreshMediaAssets();
                if (assets[0])
                    setTheme({ ...theme, backgroundImage: assets[0].path, backgroundType: assets[0].type, gradient: '' });
                notify('Backgrounds added', `${assets.length} background${assets.length === 1 ? '' : 's'} ready to use`, 'success');
                return;
            }
            const filePaths = await window.worship.dialog.openFiles({
                title: 'Add Backgrounds',
                filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi'] }],
                multiSelections: true,
            });
            if (!filePaths.length)
                return;
            for (const filePath of filePaths) {
                const fileName = (0, presentation_1.presentationAssetName)(filePath);
                await db_1.dbService.media.createAsset(filePath, (0, presentation_1.presentationMediaType)(filePath) || 'image', fileName, null, null);
            }
            await refreshMediaAssets();
            setTheme({ ...theme, backgroundImage: filePaths[0], backgroundType: (0, presentation_1.presentationMediaType)(filePaths[0]), gradient: '' });
            notify('Backgrounds added', `${filePaths.length} background${filePaths.length === 1 ? '' : 's'} ready to use`, 'success');
        }
        catch (error) {
            console.error('Failed to add background images:', error);
            notify('Background import failed', error instanceof Error ? error.message : 'Could not add the selected images', 'warn');
        }
    };
    const pickLogoFile = async () => {
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)('image/*', false);
                if (!files.length)
                    return;
                const [asset] = await browserMedia_1.browserMedia.importFiles(files);
                if (asset)
                    setLogoImage(asset.path);
                return;
            }
            const files = await window.worship.dialog.openFiles({
                title: 'Select Logo Image',
                filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] }],
            });
            if (files[0])
                setLogoImage(files[0]);
        }
        catch (error) {
            notify('Logo import failed', error instanceof Error ? error.message : 'Could not select the logo', 'warn');
        }
    };
    // ── Command palette commands ───────────────────────────────────────────────
    const contentSearchCommands = [
        ...(projectWorkspace?.playlists || []).flatMap((playlist) => playlist.cues.map((cue) => {
            const cueText = String(cue.content.text || '');
            const cueSections = Array.isArray(cue.content.sections)
                ? cue.content.sections.map((section) => typeof section === 'string' ? section : String(section?.text || '')).join(' ')
                : '';
            const searchText = [cue.title, cue.type, cue.notes, cueText, String(cue.content.reference || ''), cueSections].map(RichText_1.richTextToPlainText).join(' ');
            return {
                id: `search-cue-${cue.id}`,
                label: `Preview ${cue.title}`,
                description: `${playlist.name} · ${cue.type} · ${(0, RichText_1.richTextToPlainText)(cueText).slice(0, 100)}`,
                category: 'Show Cues',
                keywords: [searchText],
                searchOnly: true,
                action: async () => {
                    if (activePlaylistId !== playlist.id)
                        await changePlaylist(playlist.id);
                    setWorkspace('console');
                    await selectCueForPreview(cue, cueText || cue.title);
                },
            };
        })),
        ...songs.map((song) => ({
            id: `search-song-${song.id}`,
            label: `Song ${song.title}`,
            description: `${song.artist || 'Song library'} · ${song.sections?.length || 0} sections`,
            category: 'Songs',
            keywords: [(song.sections || []).map((section) => (0, RichText_1.richTextToPlainText)(String(section.text || ''))).join(' ')],
            searchOnly: true,
            action: () => { setSelectedSongId(song.id); setWorkspace('editor'); },
        })),
        ...mediaAssets.map((asset) => ({
            id: `search-media-${asset.id}`,
            label: `Preview ${asset.name || (0, presentation_1.presentationAssetName)(asset.path)}`,
            description: `${asset.type} · ${asset.path}`,
            category: 'Media',
            keywords: [asset.path, ...(Array.isArray(asset.tags) ? asset.tags : [])],
            searchOnly: true,
            action: () => { sendMediaToPreview(asset); setWorkspace('console'); },
        })),
    ];
    const paletteCommands = [
        { id: 'go-console', label: 'Go to Console', icon: '🎛', category: 'Navigation', action: () => setWorkspace('console') },
        { id: 'go-library', label: 'Go to Library', icon: '📚', category: 'Navigation', action: () => setWorkspace('library') },
        { id: 'go-editor', label: 'Go to Song Editor', icon: '✏️', category: 'Navigation', action: () => setWorkspace('editor') },
        { id: 'go-scripture', label: 'Go to Scripture', icon: '📖', category: 'Navigation', action: () => setWorkspace('scripture') },
        { id: 'go-live-scripture', label: 'Go to Live Scripture', icon: '🎙', category: 'Navigation', keywords: ['microphone', 'transcription', 'notes'], action: () => setWorkspace('live-scripture') },
        { id: 'go-media', label: 'Go to Media', icon: '🖼', category: 'Navigation', action: () => setWorkspace('media') },
        { id: 'go-settings', label: 'Go to Settings', icon: '⚙️', category: 'Navigation', action: () => setWorkspace('settings') },
        { id: 'go-live', label: 'Send Live', description: 'Push preview to all outputs', icon: '🔴', category: 'Output', keywords: ['live', 'push', 'send'], action: goLive },
        { id: 'fade-black', label: 'Fade to Black', description: 'Fade outputs to black and hold until cleared', icon: '🌑', category: 'Output', action: onFadeToBlack },
        { id: 'black', label: 'Black Screen', description: 'Set all outputs to black', icon: '⬛', category: 'Output', action: onBlack },
        { id: 'logo', label: 'Logo Mode', description: 'Show church logo on outputs', icon: '🏛', category: 'Output', action: onLogo },
        { id: 'clear', label: 'Clear Override', description: 'Restore normal output', icon: '✨', category: 'Output', action: onClear },
        { id: 'add-song', label: 'Add New Song', icon: '➕', category: 'Library', action: async () => { const id = await addSong(); if (id)
                setSelectedSongId(id); setWorkspace('editor'); } },
        { id: 'import-songs', label: 'Import Songs', icon: '📥', category: 'Library', action: importSongs },
        { id: 'add-section', label: 'Add Section to Song', icon: '➕', category: 'Editor', action: () => selectedSong && addSongSection(selectedSong.id) },
        { id: 'save-section', label: 'Save Section Edits', icon: '💾', category: 'Editor', action: saveSectionEdits },
        { id: 'undo', label: 'Undo', icon: '↩', category: 'Editor', keywords: ['undo', 'back'], action: undo },
        { id: 'redo', label: 'Redo', icon: '↪', category: 'Editor', action: redo },
        { id: 'toggle-ndi', label: ndiEnabled ? 'Disable NDI' : 'Enable NDI', icon: '📡', category: 'Settings', action: toggleNdi },
        { id: 'sync-connect', label: syncConnected ? 'Disconnect Sync' : 'Connect Sync', icon: '🔗', category: 'Settings', action: syncConnected ? disconnectSync : connectSync },
        ...contentSearchCommands,
    ];
    // ── Command bar ─────────────────────────────────────────────────────────────
    const renderRibbon = () => ribbonCollapsed ? ((0, jsx_runtime_1.jsxs)("header", { className: "ribbon-compact", children: [(0, jsx_runtime_1.jsx)("strong", { children: PAGE_META[workspace].title }), (0, jsx_runtime_1.jsx)("span", { children: isOnAir ? 'ON AIR' : 'STANDBY' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setRibbonCollapsed(false), "aria-expanded": false, children: "Show workspace tools" }), (0, jsx_runtime_1.jsx)("button", { className: "live-button", onClick: goLive, children: "Send Live" })] })) : ((0, jsx_runtime_1.jsxs)("header", { className: "topbar ribbon", children: [(0, jsx_runtime_1.jsxs)("div", { className: "ribbon-row ribbon-main", children: [(0, jsx_runtime_1.jsx)("button", { className: "panel-collapse ribbon-collapse", onClick: () => setRibbonCollapsed(true), "aria-expanded": true, title: "Collapse workspace tools", children: "Collapse tools" }), (0, jsx_runtime_1.jsxs)("div", { className: "topbar-context", children: [(0, jsx_runtime_1.jsx)("span", { className: "topbar-eyebrow", children: "WORSHIP PRESENTER / WORKSPACE" }), (0, jsx_runtime_1.jsxs)("div", { className: "screen-title", children: [(0, jsx_runtime_1.jsx)("strong", { children: PAGE_META[workspace].title }), (0, jsx_runtime_1.jsx)("small", { children: PAGE_META[workspace].subtitle })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "topbar-center-status", children: [(0, jsx_runtime_1.jsxs)("span", { className: `topbar-live-state ${isOnAir ? 'on-air' : ''}`, children: [(0, jsx_runtime_1.jsx)("span", { className: "topbar-live-dot" }), isOnAir ? 'ON AIR' : 'STANDBY'] }), (0, jsx_runtime_1.jsxs)("span", { className: "topbar-output-summary", children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${activeOutputWindows.length ? '' : 'offline'}` }), activeOutputWindows.length ? `${activeOutputWindows.length} output${activeOutputWindows.length === 1 ? '' : 's'} connected` : 'No output windows'] }), (speechState === 'listening' || speechState === 'reconnecting') && (0, jsx_runtime_1.jsxs)("button", { className: "topbar-mic", onClick: () => setWorkspace('live-scripture'), title: "Microphone is listening", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "mic", size: 13 }), " MIC ON"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "topbar-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "palette-trigger", onClick: () => setShowPalette(true), title: "Command Palette (Ctrl+K)", children: [(0, jsx_runtime_1.jsx)("span", { children: "Search" }), (0, jsx_runtime_1.jsx)("kbd", { children: "Ctrl K" })] }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button dark", onClick: onBlack, title: "Black screen", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "black", size: 14 }), " BLACK"] }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button", onClick: onLogo, title: "Logo mode", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "logo", size: 14 }), " LOGO"] }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button", onClick: onClear, title: "Clear output override", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "clear", size: 14 }), " CLEAR"] }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button live", onClick: goLive, title: "Send preview live", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 14 }), " SEND LIVE"] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "ribbon-row ribbon-tools", children: [(0, jsx_runtime_1.jsxs)("span", { className: "command-bar-label", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "spark", size: 13 }), " Operator controls"] }), (0, jsx_runtime_1.jsxs)("label", { className: "ribbon-control project-select-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Project" }), (0, jsx_runtime_1.jsx)("select", { value: activeProjectId ?? '', onChange: (event) => { void changeProject(Number(event.target.value)); }, disabled: !showProjects.length, "aria-label": "Active project", children: showProjects.map((project) => (0, jsx_runtime_1.jsx)("option", { value: project.id, children: project.name }, project.id)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "ribbon-control project-select-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Playlist" }), (0, jsx_runtime_1.jsx)("select", { value: activePlaylistId ?? '', onChange: (event) => { void changePlaylist(Number(event.target.value)); }, disabled: !projectWorkspace?.playlists.length, "aria-label": "Active playlist", children: (projectWorkspace?.playlists || []).map((playlist) => (0, jsx_runtime_1.jsx)("option", { value: playlist.id, children: playlist.name }, playlist.id)) })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button project-create-button", onClick: () => { void createShowProject(); }, children: "New Project" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button project-create-button", onClick: () => { void createShowPlaylist(); }, disabled: activeProjectId == null, children: "New Playlist" }), (workspace === 'console' || workspace === 'editor') && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "ribbon-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Left Pane" }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 240, max: 480, value: workspace === 'console' ? paneSizes.consoleLeft : paneSizes.editorLeft, onChange: (event) => {
                                            const value = Number(event.target.value);
                                            setPaneSizes((prev) => ({
                                                ...prev,
                                                ...(workspace === 'console' ? { consoleLeft: value } : { editorLeft: value }),
                                            }));
                                        } })] }), workspace === 'console' && ((0, jsx_runtime_1.jsxs)("label", { className: "ribbon-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Output Area" }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 150, max: 340, value: paneSizes.consoleBottom, onChange: (event) => setPaneSizes((prev) => ({ ...prev, consoleBottom: Number(event.target.value) })) })] })), workspace === 'editor' && ((0, jsx_runtime_1.jsxs)("label", { className: "ribbon-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Inspector Pane" }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 260, max: 460, value: paneSizes.editorRight, onChange: (event) => setPaneSizes((prev) => ({ ...prev, editorRight: Number(event.target.value) })) })] }))] })), workspace === 'editor' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => selectedSong && addSongSection(selectedSong.id), children: "Add Section" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: saveSectionEdits, children: "Save Section" })] })), workspace === 'scenes' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("span", { className: "ribbon-note", children: "Drag or resize elements. Save reusable layouts as templates." }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void exportActiveProject(); }, disabled: !activeProjectId, children: "Export Project Bundle" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void exportActiveProjectText(); }, disabled: !activeProjectId, children: "Export Text Rundown" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void exportActiveProjectPdf(); }, disabled: !activeProjectId, children: "Export PDF Rundown" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void exportActiveProjectSlidesPdf(); }, disabled: !activeProjectId, children: "Export Slide PDF" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void importProject(); }, children: "Import Project Bundle" })] })), workspace === 'automation' && ((0, jsx_runtime_1.jsx)("span", { className: "ribbon-note", children: "Macros run saved actions in order and are stored with the active project." })), workspace === 'media' && ((0, jsx_runtime_1.jsx)("span", { className: "ribbon-note", children: "Tip: click asset for inspector, double-click to preview, then push live when ready." }))] })] }));
    // ── Render ─────────────────────────────────────────────────────────────────
    return ((0, jsx_runtime_1.jsxs)("div", { className: `app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`, children: [(0, jsx_runtime_1.jsxs)("aside", { className: "app-sidebar", children: [(0, jsx_runtime_1.jsx)("button", { className: "sidebar-toggle", onClick: () => setSidebarCollapsed(!sidebarCollapsed), "aria-label": sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation', "aria-expanded": !sidebarCollapsed, title: sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation', children: sidebarCollapsed ? '»' : '« Collapse' }), (0, jsx_runtime_1.jsx)("div", { className: "brand-block", children: (0, jsx_runtime_1.jsxs)("div", { className: "brand-lockup", children: [(0, jsx_runtime_1.jsx)("span", { className: "brand-mark", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "spark", size: 18, strokeWidth: 2.2 }) }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("h1", { children: "Worship Presenter" }), (0, jsx_runtime_1.jsxs)("p", { children: ["Present ", (0, jsx_runtime_1.jsx)("span", { children: "\u2022" }), " Worship ", (0, jsx_runtime_1.jsx)("span", { children: "\u2022" }), " Inspire"] })] })] }) }), (0, jsx_runtime_1.jsx)("nav", { className: "sidebar-nav", "aria-label": "Primary navigation", children: ['Live', 'Create', 'Manage'].map((group) => (0, jsx_runtime_1.jsxs)("div", { className: "sidebar-nav-group", children: [(0, jsx_runtime_1.jsxs)("button", { className: "sidebar-section-label nav-group-toggle", "aria-expanded": !collapsedNavGroups.includes(group), onClick: () => setCollapsedNavGroups((groups) => groups.includes(group) ? groups.filter((item) => item !== group) : [...groups, group]), children: [group, " ", collapsedNavGroups.includes(group) ? '▸' : '▾'] }), (sidebarCollapsed || !collapsedNavGroups.includes(group)) && NAV_ITEMS.filter((item) => item.group === group).map((item) => (0, jsx_runtime_1.jsxs)("button", { className: `nav-button ${workspace === item.id ? 'active' : ''}`, "aria-label": item.label, title: item.label, onClick: () => setWorkspace(item.id), "aria-current": workspace === item.id ? 'page' : undefined, children: [(0, jsx_runtime_1.jsx)("span", { className: "nav-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: item.icon, size: 17 }) }), (0, jsx_runtime_1.jsx)("span", { children: item.label })] }, item.id))] }, group)) }), (0, jsx_runtime_1.jsxs)("div", { className: "sidebar-footer", children: [(0, jsx_runtime_1.jsx)("div", { className: "sidebar-section-label", children: "SUPPORT" }), (0, jsx_runtime_1.jsxs)("button", { className: `nav-button ${workspace === 'help' ? 'active' : ''}`, "aria-label": "Help & shortcuts", title: "Help & shortcuts", onClick: () => setWorkspace('help'), "aria-current": workspace === 'help' ? 'page' : undefined, children: [(0, jsx_runtime_1.jsx)("span", { className: "nav-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "help", size: 17 }) }), (0, jsx_runtime_1.jsx)("span", { children: "Help & shortcuts" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "sidebar-operator-card", children: [(0, jsx_runtime_1.jsx)("span", { className: "operator-avatar", children: "WP" }), (0, jsx_runtime_1.jsxs)("span", { className: "operator-copy", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Operator" }), (0, jsx_runtime_1.jsx)("small", { children: isOnAir ? 'Live session' : 'Ready to present' })] }), (0, jsx_runtime_1.jsx)("span", { className: `operator-status ${isOnAir ? 'live' : ''}` })] }), (0, jsx_runtime_1.jsxs)("button", { className: "live-button sidebar-go-live", onClick: goLive, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 15 }), " Go Live"] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "app-main", children: [renderRibbon(), (0, jsx_runtime_1.jsxs)("main", { className: "workspace", children: [workspace === 'console' && ((0, jsx_runtime_1.jsx)(ConsoleWorkspace_1.ConsoleWorkspace, { schedule: schedule, theme: theme, currentSlide: currentSlide, liveSlide: liveSlide, previewScene: previewScene, liveScene: liveScene, arrangement: arrangement, outputConfigs: outputConfigs, paneSizes: paneSizes, outputStates: outputStates, lockedOutputIds: lockedOutputIds, looks: looks, activeOutputWindows: activeOutputWindows, videoPreloadByCue: videoPreloadByCue, dragIndex: dragIndex, onDragStart: setDragIndex, onDrop: (idx) => { if (dragIndex != null)
                                    void moveCurrentPlaylistCue(dragIndex, idx); setDragIndex(null); }, onScheduleItemClick: (content, cueId) => { void selectScheduleCue(content, cueId); }, onSetCueAutoAdvance: (cueId, seconds) => { void setCueAutoAdvance(cueId, seconds); }, onArrangementSectionSelect: selectArrangementSection, onAddScheduleItem: () => { void addCurrentPlaylistCue(); }, onQueueSong: () => { void queueSelectedSong(); }, onGoToEditor: () => setWorkspace('editor'), isOnAir: isOnAir, presentationPaused: presentationPaused, onGoLive: goLive, onClear: onClear, onLogo: onLogo, onBlack: onBlack, onFadeToBlack: onFadeToBlack, onTogglePause: togglePresentationPause, onEndLive: endLive, onStageMessage: () => { void sendStageMessage(); }, onStartStageTimer: () => { void startStageTimer(); }, onStopStageTimer: stopStageTimer, onToggleOutputLock: toggleOutputLock, productionOverlays: productionOverlays, mediaAssets: mediaAssets, onPublishOverlay: updateProductionOverlay, onClearProductionOverlays: clearProductionOverlays, onQuickEdit: applyQuickEdit })), workspace === 'library' && ((0, jsx_runtime_1.jsx)(LibraryWorkspace_1.LibraryWorkspace, { songs: songs, filteredSongs: filteredSongs, selectedSongId: selectedSongId, mediaAssets: mediaAssets, bibleCount: bibleCount, isOnAir: isOnAir, liveMediaPath: liveMediaPath, songSearchQuery: songSearchQuery, librarySort: librarySort, libraryViewMode: libraryViewMode, onSearchChange: setSongSearchQuery, onSortChange: setLibrarySort, onViewModeChange: setLibraryViewMode, onSelectSong: (id) => { setSelectedSongId(id); setWorkspace('editor'); }, onAddSong: async () => { const id = await addSong(); if (id)
                                    setSelectedSongId(id); setWorkspace('editor'); }, onImportSongs: importSongs, onImportMedia: importMedia, onOpenMediaWorkspace: () => setWorkspace('media'), onRenameSong: async (song) => {
                                    const next = await showDialog({ type: 'prompt', title: 'Rename Song', defaultValue: song.title, confirmLabel: 'Rename' });
                                    if (typeof next === 'string' && next.trim()) {
                                        updateSongTitle(song.id, next.trim());
                                        if (song.id === selectedSongId)
                                            setSongTitleDraft(next.trim());
                                        notify('Song renamed', next.trim(), 'success');
                                    }
                                }, onDeleteSong: async (song) => {
                                    const confirmed = await showDialog({
                                        type: 'confirm', tone: 'danger',
                                        title: `Delete "${song.title}"?`,
                                        message: 'This will permanently delete the song and all its sections.',
                                        confirmLabel: 'Delete',
                                    });
                                    if (confirmed) {
                                        await deleteSong(song.id);
                                        notify('Song deleted', song.title, 'warn');
                                    }
                                } })), workspace === 'editor' && ((0, jsx_runtime_1.jsx)(EditorWorkspace_1.EditorWorkspace, { songs: filteredSongs, songSearchQuery: songSearchQuery, onSongSearchChange: setSongSearchQuery, onSelectSong: (id) => { setSelectedSongId(id); setSelectedSectionId(null); setPreviewCueId(null); }, onAddSong: async () => { const id = await addSong(); if (id) {
                                    setSelectedSongId(id);
                                    setSelectedSectionId(null);
                                } }, previewText: editorPreviewText, liveScene: liveScene, liveSlide: liveSlide, selectedSong: selectedSong, selectedSectionId: selectedSectionId, currentSlide: currentSlide, theme: theme, editorText: editorText, editorType: editorType, showChords: showChords, transposeSteps: transposeSteps, undoStack: undoStack, redoStack: redoStack, songTitleDraft: songTitleDraft, gradientStart: gradientStart, gradientEnd: gradientEnd, bgManagerTab: bgManagerTab, editorDragIndex: editorDragIndex, paneSizes: paneSizes, mediaAssets: mediaAssets, onEditorTextChange: setEditorText, onEditorTypeChange: setEditorType, onSongTitleDraftChange: setSongTitleDraft, onCommitSongTitle: commitSongTitle, onPickSection: pickSection, onAddSection: () => selectedSong && addSongSection(selectedSong.id), onDeleteSection: async (sectionId) => {
                                    const confirmed = await showDialog({
                                        type: 'confirm', tone: 'danger',
                                        title: 'Delete Section?',
                                        message: 'This will permanently remove this slide section.',
                                        confirmLabel: 'Delete',
                                    });
                                    if (confirmed && selectedSong)
                                        await deleteSongSection(selectedSong.id, sectionId);
                                }, onMoveSongSection: (from, to) => selectedSong && moveSongSection(selectedSong.id, from, to), onSetEditorDragIndex: setEditorDragIndex, onSetTransposeSteps: (fn) => setTransposeSteps(fn), onSetShowChords: (fn) => setShowChords(fn), onSetTheme: setTheme, onSetBgManagerTab: setBgManagerTab, onSetGradientStart: setGradientStart, onSetGradientEnd: setGradientEnd, onPickBackground: (asset) => {
                                    setTheme({ ...theme, backgroundImage: asset.path, backgroundType: (0, presentation_1.presentationMediaType)(asset.path, asset.type), gradient: '' });
                                    notify('Background selected', asset.name || 'Editor background updated', 'success');
                                }, onAddBackground: addBackgroundAssets, onSaveSectionEdits: saveSectionEdits, onGoLive: sendEditorSectionLive, isOnAir: isOnAir, onApplyToCurrentServiceItem: applyEditorToCurrentServiceItem, onSaveTemplate: async () => {
                                    const name = await showDialog({ type: 'prompt', title: 'Save Template', defaultValue: 'My Template', confirmLabel: 'Save' });
                                    if (typeof name !== 'string' || !name.trim())
                                        return;
                                    try {
                                        await saveTemplate(name.trim());
                                        const templates = await db_1.dbService.themes.getAll().catch(() => []);
                                        if (templates.length)
                                            setSavedThemes(templates);
                                        notify('Template saved', name.trim(), 'success');
                                    }
                                    catch (error) {
                                        notify('Could not save template', error instanceof Error ? error.message : String(error), 'warn');
                                    }
                                }, onUndo: undo, onRedo: redo, stripChordMarkup: stripChordMarkup, onNotify: notify })), workspace === 'scenes' && ((0, jsx_runtime_1.jsx)(SceneDesigner_1.SceneDesigner, { projectId: activeProjectId, cues: projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues || [], onPreview: (scene) => { setPreviewScene(scene); setPreviewCueId(scene.cueId ?? null); setCurrentSlide(scene.title); notify('Slide sent to preview', scene.title, 'info'); }, onSendLive: (scene) => { if (presentationPaused) {
                                    notify('Presentation paused', 'Resume before sending this slide live', 'warn');
                                    return false;
                                } setPreviewScene(scene); setPreviewCueId(scene.cueId ?? null); setCurrentSlide(scene.title); setLiveScene(scene); setLiveCueId(scene.cueId ?? null); setLiveSlide(scene.title); sendLiveState(scene.title, scene, scene.cueId ?? null); setIsOnAir(true); notify('Slide sent live', scene.title, 'success'); return true; } })), workspace === 'automation' && ((0, jsx_runtime_1.jsx)(AutomationWorkspace_1.AutomationWorkspace, { projectId: activeProjectId, cues: projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues || [], onRun: runMacro, onTimerChange: onSavedTimerChange })), workspace === 'scripture' && (0, jsx_runtime_1.jsx)(BiblePicker_1.BiblePicker, { onQueueScripture: queueScripture, onOpenLiveScripture: () => setWorkspace('live-scripture'), onPreviewVerse: (verse, translation) => previewDetectedScripture({ reference: verse.reference || `${verse.book} ${verse.chapter}:${verse.verse}`, book: verse.book, chapter: verse.chapter, verse: verse.verse, endVerse: verse.endVerse, text: verse.text, kind: 'reference', confidence: 1, matchedWords: 0 }, translation), onSendVerse: (verse, translation) => presentDetectedScripture({ reference: verse.reference || `${verse.book} ${verse.chapter}:${verse.verse}`, book: verse.book, chapter: verse.chapter, verse: verse.verse, endVerse: verse.endVerse, text: verse.text, kind: 'reference', confidence: 1, matchedWords: 0 }, translation) }), (0, jsx_runtime_1.jsx)("div", { className: "live-workspace-host", hidden: workspace !== 'live-scripture', children: (0, jsx_runtime_1.jsx)(LiveScriptureWorkspace_1.LiveScriptureWorkspace, { projectId: activeProjectId, presentationPaused: presentationPaused, onPreview: previewDetectedScripture, onPresent: presentDetectedScripture, onStatusChange: setSpeechState, onNotify: notify, onQueue: async (match, translation) => { try {
                                        await queueScripture({ title: match.reference, text: match.text, reference: match.reference, translation });
                                        notify('Scripture queued', `${match.reference} · ${translation}`, 'success');
                                    }
                                    catch (error) {
                                        notify('Could not queue scripture', String(error), 'warn');
                                    } } }) }), workspace === 'media' && ((0, jsx_runtime_1.jsx)(MediaLibrary_1.MediaLibrary, { mediaType: mediaType, onMediaSelect: () => undefined, onSendToPreview: sendMediaToPreview, onSendToLive: sendMediaToLive, onQueueAsset: queueMediaAsset, onMediaAssetsChanged: refreshMediaAssets, onNotify: notify })), workspace === 'settings' && ((0, jsx_runtime_1.jsx)(SettingsWorkspace_1.SettingsWorkspace, { theme: theme, outputConfigs: outputConfigs, looks: looks, stageLayout: stageLayouts[3] || presentation_2.DEFAULT_STAGE_LAYOUT, onUpdateStageLayout: updateStageLayout, remoteStatus: remoteStatus, onEnableRemote: (args) => { void enableRemote(args); }, onDisableRemote: () => { void disableRemote(); }, sceneLayerNames: Array.from(new Set([...(previewScene?.layers || []), ...(liveScene?.layers || [])].map((layer) => layer.name))), ndiEnabled: ndiEnabled, ndiAvailable: ndiAvailable, ndiReason: ndiReason, syncConnected: syncConnected, syncUrl: syncUrl, aspectRatio: aspectRatio, overscanPercent: overscanPercent, outputResolution: outputResolution, outputHardware: outputHardware, activeOutputId: activeOutputId, themePresets: [...savedThemes.filter((item) => item.name !== 'Default'), ...store_1.THEME_PRESETS.filter((preset) => !savedThemes.some((saved) => saved.name === preset.name))], logoImage: logoImage, displays: displays, appVersion: appVersion, activeOutputWindows: activeOutputWindows, shortcutProfileState: shortcutProfileState, onSetActiveShortcutProfile: setActiveShortcutProfile, onCreateShortcutProfile: createShortcutProfile, onRenameActiveShortcutProfile: renameActiveShortcutProfile, onDeleteActiveShortcutProfile: deleteActiveShortcutProfile, onResetActiveShortcutProfile: resetActiveShortcutProfile, onUpdateShortcutBinding: updateShortcutBinding, onRefreshSharedData: async () => {
                                    const [songs, configs, themes] = await Promise.all([db_1.dbService.songs.getAll(), db_1.dbService.outputs.getConfigs(), db_1.dbService.themes.getAll()]);
                                    setSavedThemes(themes);
                                    store_1.useStore.setState({
                                        songs,
                                        outputConfigs: configs.map((config) => ({
                                            ...config,
                                            role: (0, outputRoles_1.normalizeOutputRole)(config.role),
                                        })),
                                    });
                                    setSelectedSongId((current) => songs.some((song) => song.id === current) ? current : songs[0]?.id || 0);
                                    const activeConfig = configs.find((config) => config.id === activeOutputId);
                                    if (activeConfig?.resolution)
                                        setOutputResolution(activeConfig.resolution);
                                }, onSyncUrlChange: setSyncUrl, onConnectSync: connectSync, onDisconnectSync: disconnectSync, onSetAspectRatio: setAspectRatioPersisted, onSetOverscanPercent: setOverscanPercentPersisted, onSetOutputResolution: setOutputResolution, onSetActiveOutputId: setActiveOutputId, onUpdateOutputConfig: updateOutputConfig, onUpdateLook: updateLook, onToggleNdi: toggleNdi, onApplyPreset: applyPreset, onResetDisplay: () => {
                                    setAspectRatioPersisted('16:9');
                                    setOverscanPercentPersisted(0);
                                    setOutputResolution('1920x1080');
                                    updateOutputConfig(activeOutputId, { resolution: '1920x1080' });
                                    notify('Display reset', 'Restored default geometry', 'info');
                                }, onApplyDisplayChanges: async () => {
                                    const config = outputConfigs.find((item) => item.id === activeOutputId);
                                    const target = activeOutputWindows.find((item) => item.id === activeOutputId);
                                    if (target?.displayId != null && config?.displayId != null && target.displayId !== config.displayId)
                                        await window?.worship?.outputs?.assignToDisplay?.(activeOutputId, config.displayId);
                                    if (window?.worship?.outputs?.windowControl && target)
                                        window.worship.outputs.windowControl(activeOutputId, 'fullscreen');
                                    else if (window?.worship?.outputs?.createWindow && !target) {
                                        await window.worship.outputs.createWindow(config?.displayId ?? undefined, true, activeOutputId);
                                        const list = await window.worship.outputs.list();
                                        setActiveOutputWindows(list || []);
                                    }
                                    else if (!window.worship && !target) {
                                        if (browserOutput_1.browserOutputs.open(activeOutputId)) {
                                            browserOutput_1.browserOutputs.action('FULLSCREEN', activeOutputId);
                                            setActiveOutputWindows(browserOutput_1.browserOutputs.list());
                                        }
                                    }
                                    else if (!window.worship)
                                        browserOutput_1.browserOutputs.action('FULLSCREEN', activeOutputId);
                                    if (liveSlide && liveScene)
                                        sendLiveState(liveSlide, liveScene, liveCueId);
                                    notify('Display applied', `${outputResolution} ${aspectRatio} · Output ${activeOutputId}`, 'success');
                                }, onLogoImageChange: setLogoImage, onPickLogoFile: pickLogoFile, onNotify: notify, onRefreshOutputWindows: async () => {
                                    if (window.worship?.outputs?.list) {
                                        const list = await window.worship.outputs.list();
                                        setActiveOutputWindows(list || []);
                                    }
                                    else if (!window.worship)
                                        setActiveOutputWindows(browserOutput_1.browserOutputs.list());
                                } })), workspace === 'help' && ((0, jsx_runtime_1.jsx)(HelpWorkspace_1.HelpWorkspace, { appVersion: appVersion, displayCount: displays.length, outputCount: activeOutputWindows.length }))] }), (0, jsx_runtime_1.jsx)(Notifications_1.Notifications, { items: toasts, onDismiss: (id) => setToasts((prev) => prev.filter((item) => item.id !== id)) })] }), appLoading && ((0, jsx_runtime_1.jsx)("div", { className: "app-loader-overlay", children: (0, jsx_runtime_1.jsxs)("div", { className: "app-loader-card", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Loading WorshipPresenter" }), (0, jsx_runtime_1.jsx)("span", { children: "Preparing songs, media, Bibles, and displays..." }), (0, jsx_runtime_1.jsx)("div", { className: "app-loader-bar", children: (0, jsx_runtime_1.jsx)("div", {}) })] }) })), showPalette && ((0, jsx_runtime_1.jsx)(CommandPalette_1.CommandPalette, { commands: paletteCommands, onClose: () => setShowPalette(false) }))] }));
};
// ─── Root with providers ──────────────────────────────────────────────────────
const App = () => ((0, jsx_runtime_1.jsx)(Dialog_1.DialogProvider, { children: (0, jsx_runtime_1.jsx)(AppInner, {}) }));
const mountPoint = document.getElementById('root');
const root = mountPoint ? (0, client_1.createRoot)(mountPoint) : null;
if (root)
    root.render((0, jsx_runtime_1.jsx)(App, {}));
