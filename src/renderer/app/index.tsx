import React from 'react'
import { createRoot } from 'react-dom/client'
import { useStore, THEME_PRESETS } from './store'
import { dbService } from './services/db'
import { filterSongs } from './services/songSearch'
import { browserOutputs } from './services/browserOutput'
import { browserMedia, pickBrowserMedia } from './services/browserMedia'
import { browserScenes } from './services/browserScenes'
import { createGeneratedTextScene, createMediaScene } from '../../shared/presentationScenes'
import { presentationAssetName, presentationMediaType } from '../../shared/presentation'
import { displayNativeSize } from '../../shared/displays'
import { normalizeOutputRole, isStageOutputRole } from '../../shared/outputRoles'
import { applySceneQuickEdit } from '../../shared/sceneQuickEdit'
import { ActionTrigger, actionsForTrigger, cueActionsForTrigger, normalizeCueActions, sceneWithLayerVisibility, TriggerAction } from '../../shared/actions'
import { restoreMidiOutput, sendMidiOutput } from './services/midiOutput'
import { subscribeMidiTimecode } from './services/midiInput'
import { setAutomationProject, setAutomationRunner, setAutomationTimecode } from './services/automationScheduler'
import { getRoutedSource } from './services/liveSources'
import { audioReactiveStatus, subscribeAudioReactive } from './services/audioReactive'
import { presentationService } from './services/presentations'
import { useUpcomingVideoPreloads } from './services/videoPreloader'
import { DEFAULT_PRODUCTION_OVERLAYS, DEFAULT_STAGE_LAYOUT, MediaPlaybackSettings, OutputLook, PresentationScene, ProductionOverlayState, ProjectWorkspace, ShowCue, ShowMacro, ShowProject, ShowTimer, StageDisplayLayout } from '../../shared/presentation'
import { DEFAULT_SHORTCUT_BINDINGS, DEFAULT_SHORTCUT_PROFILE, ShortcutAction, ShortcutProfileState, normalizeShortcutProfileState, shortcutMatches } from '../../shared/shortcuts'
import { OutputView } from './components/OutputView'
import { BiblePicker } from './components/BiblePicker'
import { LiveScriptureWorkspace } from './components/LiveScriptureWorkspace'
import type { VerseMatch } from '../../shared/scriptureMatching'
import type { SpeechState } from './services/liveSpeech'
import { MediaLibrary } from './components/MediaLibrary'
import { Notifications, ToastItem, ToastTone } from './components/Notifications'
import { ConsoleWorkspace } from './components/ConsoleWorkspace'
import { LibraryWorkspace } from './components/LibraryWorkspace'
import { EditorWorkspace } from './components/EditorWorkspace'
import { SceneDesigner } from './components/SceneDesigner'
import { AutomationWorkspace } from './components/AutomationWorkspace'
import { SettingsWorkspace } from './components/SettingsWorkspace'
import { HelpWorkspace } from './components/HelpWorkspace'
import { CommandPalette, Command } from './components/CommandPalette'
import { DialogProvider, useDialog } from './components/Dialog'
import { AppIcon, IconName } from './components/ui'
import { getRichTextHtml, hasRichTextMarkup, richTextToPlainText } from './components/RichText'
import './styles.css'
import './live-scripture.css'

declare const window: any

const OUTPUT_IDS = [1, 2]
const EMPTY_SHOW_CUES: ShowCue[] = []
const cueAutoAdvanceSeconds = (cue: ShowCue): number => {
  const seconds = Number(cue.content.autoAdvanceSeconds)
  return Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 3600 ? seconds : 0
}

const NOTE_INDEX: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
}
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const SHORTCUT_PROFILE_STORAGE_KEY = 'operator-shortcut-profiles'

const loadShortcutProfileState = (): ShortcutProfileState => {
  try {
    const saved = localStorage.getItem(SHORTCUT_PROFILE_STORAGE_KEY)
    return saved ? normalizeShortcutProfileState(JSON.parse(saved)) : DEFAULT_SHORTCUT_PROFILE
  } catch {
    return DEFAULT_SHORTCUT_PROFILE
  }
}

type Workspace = 'console' | 'library' | 'editor' | 'scenes' | 'automation' | 'scripture' | 'live-scripture' | 'media' | 'settings' | 'help'
type PaneSizes = { consoleLeft: number; consoleBottom: number; editorLeft: number; editorRight: number }
type MediaAsset = { id: number; path: string; type: 'image' | 'video' | string; name?: string; duration?: number | null }
type StageTimerPayload = { mode: 'countdown' | 'elapsed'; label: string; startedAt: number; expiresAt?: number }

const normalizeMediaAsset = (asset: any): MediaAsset => ({
  id: Number(asset?.id || 0),
  path: String(asset?.path || ''),
  type: String(asset?.type || 'image'),
  name: asset?.name || String(asset?.path || '').split('\\').pop()?.split('/').pop() || 'Untitled',
  duration: asset?.duration,
})

const NAV_ITEMS: Array<{ id: Exclude<Workspace, 'help'>; label: string; icon: IconName; group: string }> = [
  { id: 'console', label: 'Console', icon: 'console', group: 'Live' },
  { id: 'library', label: 'Library', icon: 'library', group: 'Create' },
  { id: 'editor', label: 'Song Editor', icon: 'editor', group: 'Create' },
  { id: 'scenes', label: 'Slide Designer', icon: 'grid', group: 'Create' },
  { id: 'automation', label: 'Automation', icon: 'queue', group: 'Manage' },
  { id: 'scripture', label: 'Scripture', icon: 'scripture', group: 'Live' },
  { id: 'live-scripture', label: 'Live Scripture', icon: 'mic', group: 'Live' },
  { id: 'media', label: 'Media', icon: 'media', group: 'Create' },
  { id: 'settings', label: 'Settings', icon: 'settings', group: 'Manage' },
]

const PAGE_META: Record<Workspace, { title: string; subtitle: string }> = {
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
}

const getOutId = (): number => {
  try {
    const q = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '')
    const value = q.get('out')
    return value ? Number(value) : 0
  } catch { return 0 }
}

const stripChordMarkup = (text: string): string =>
  richTextToPlainText(text).replace(/\[([^\]]+)\]/g, '').replace(/\s+/g, ' ').trim()

const transposeChord = (chord: string, steps: number): string => {
  const transposeRoot = (value: string) => {
    const match = value.match(/^([A-G])([#b]?)(.*)$/)
    if (!match) return value
    const [, root, accidental, suffix] = match
    const startIndex = NOTE_INDEX[`${root}${accidental || ''}`]
    if (startIndex == null) return value
    const nextIndex = ((startIndex + steps) % 12 + 12) % 12
    return `${NOTE_NAMES[nextIndex]}${suffix || ''}`
  }
  const slash = chord.lastIndexOf('/')
  if (slash > 0) {
    const bass = chord.slice(slash + 1)
    if (/^[A-G](?:#|b)?$/i.test(bass)) return `${transposeRoot(chord.slice(0, slash))}/${transposeRoot(bass)}`
  }
  return transposeRoot(chord)
}

const transposeChordMarkup = (text: string, steps: number): string =>
  steps
    ? text.replace(/\[([^\]]+)\]/g, (_match: string, chord: string) => `[${transposeChord(chord, steps)}]`)
    : text

const stageChordSequence = (text: string, steps: number): string => {
  const chords = Array.from(transposeChordMarkup(text, steps).matchAll(/\[([^\]]+)\]/g), (match) => match[1].trim())
    .filter((chord) => /^[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|no|[0-9]+|\/|[+#b()-])*$/i.test(chord))
  return Array.from(new Set(chords)).join('  ·  ')
}

const splitPresentationText = (source: string, maxLines = 4, maxCharacters = 56): string[] => {
  const plain = richTextToPlainText(source)
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (!plain) return []

  const lines: string[] = []
  const paragraphs = plain.split(/\n{2,}/)
  paragraphs.forEach((paragraph, paragraphIndex) => {
    const paragraphLines = paragraph.split('\n').map((line) => line.trim()).filter(Boolean)
    for (const line of paragraphLines) {
      const words = line.split(/\s+/)
      let wrapped = ''
      for (const word of words) {
        if (wrapped && `${wrapped} ${word}`.length > maxCharacters) {
          lines.push(wrapped)
          wrapped = word
        } else {
          wrapped = wrapped ? `${wrapped} ${word}` : word
        }
      }
      if (wrapped) lines.push(wrapped)
    }
    if (paragraphIndex < paragraphs.length - 1) lines.push('')
  })

  const slides: string[] = []
  let current: string[] = []
  const flush = () => {
    const text = current.join('\n').replace(/^\n+|\n+$/g, '')
    if (text) slides.push(text)
    current = []
  }
  for (const line of lines) {
    if (!line) {
      if (current.length && current[current.length - 1] !== '' && current.length < maxLines) current.push('')
      continue
    }
    if (current.length >= maxLines) flush()
    current.push(line)
    if (current.length >= maxLines) flush()
  }
  flush()
  return slides
}

const parseSongImport = (filePath: string, source: string): { title: string; artist?: string; tempo?: number; key?: string; sections: Array<{ type: string; text: string }> } => {
  const fallbackTitle = filePath.split('\\').pop()?.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Imported Song'
  if (/\.usr$/i.test(filePath) || /^\s*\[File\]\s*$/im.test(source)) {
    const values: Record<string, string> = {}
    let inSong = false
    let lastKey = ''
    for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const section = line.match(/^\s*\[([^\]]+)\]\s*$/)
      if (section) {
        if (/^S(?:\s|$)/i.test(section[1])) inSong = true
        else if (inSong) break
        lastKey = ''
        continue
      }
      if (!inSong) continue
      const entry = line.match(/^\s*([^=]+?)\s*=\s*(.*)$/)
      if (entry) {
        lastKey = entry[1].trim().toLowerCase()
        values[lastKey] = entry[2].trim()
      } else if (lastKey === 'words' && line.trim()) {
        values.words = `${values.words || ''}\n${line}`
      }
    }
    const splitList = (value: string | undefined) => (value || '')
      .replace(/\\t|\/t/g, '\t')
      .split('\t')
      .map((item) => item.replace(/\\n|\/n/g, '\n').trim())
    const words = splitList(values.words).filter(Boolean)
    if (!words.length) throw new Error('This SongSelect USR file does not contain readable lyrics.')
    const fieldNames = splitList(values.fields)
    const sectionType = (label: string, index: number) => {
      const value = label.trim()
      const match = value.match(/^(?:v|verse)\s*(\d*)$/i)
      if (match) return `Verse${match[1] ? ` ${match[1]}` : ''}`
      const aliases: Record<string, string> = { c: 'Chorus', chorus: 'Chorus', b: 'Bridge', bridge: 'Bridge', p: 'Pre-Chorus', 'pre-chorus': 'Pre-Chorus', i: 'Intro', intro: 'Intro', t: 'Tag', tag: 'Tag', e: 'Ending', ending: 'Ending', o: 'Outro', outro: 'Outro', m: 'Misc', misc: 'Misc' }
      const numbered = value.match(/^([a-z]+)\s*(\d+)$/i)
      if (numbered && aliases[numbered[1].toLowerCase()]) return `${aliases[numbered[1].toLowerCase()]} ${numbered[2]}`
      return aliases[value.toLowerCase()] || value || `Verse ${index + 1}`
    }
    const sections = words.map((text, index) => ({ type: sectionType(fieldNames[index] || `Verse ${index + 1}`, index), text })).filter((section) => section.text)
    if (!sections.length) throw new Error('This SongSelect USR file does not contain readable lyrics.')
    return {
      title: values.title || fallbackTitle,
      artist: values.author || undefined,
      tempo: Number(values.tempo) || undefined,
      key: values.keys?.split(/[\t,;|]/)[0]?.trim() || undefined,
      sections,
    }
  }
  if (/\.xml$/i.test(filePath)) {
    const xml = new DOMParser().parseFromString(source, 'application/xml')
    if (xml.documentElement?.localName === 'parsererror' || xml.getElementsByTagName('parsererror').length) throw new Error('The XML song file is malformed.')
    const localName = (element: Element) => (element.localName || element.tagName.split(':').pop() || '').toLowerCase()
    const descendants = (root: Element, name: string) => Array.from(root.getElementsByTagName('*')).filter((element) => localName(element) === name.toLowerCase())
    const firstDescendant = (root: Element, name: string) => descendants(root, name)[0] || null
    const song = localName(xml.documentElement) === 'song' ? xml.documentElement : firstDescendant(xml.documentElement, 'song')
    const lyrics = song ? firstDescendant(song, 'lyrics') : null
    if (!song || !lyrics) throw new Error('This XML file is not a supported OpenSong or OpenLyrics song.')
    const readNode = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) return node.nodeValue || ''
      if (node.nodeType !== Node.ELEMENT_NODE) return ''
      const element = node as Element
      const tag = localName(element)
      if (tag === 'chord') return `[${element.getAttribute('name') || element.textContent || ''}]`
      if (tag === 'br') return '\n'
      if (tag === 'lines') {
        const lineElements = Array.from(element.children).filter((child) => localName(child) === 'line')
        if (lineElements.length) return lineElements.map((line) => Array.from(line.childNodes).map(readNode).join('').trim()).join('\n')
        return Array.from(element.childNodes).map(readNode).join('').replace(/[ \t]*\n[ \t]*/g, '\n').trim()
      }
      const inner = Array.from(element.childNodes).map(readNode).join('')
      return tag === 'p' || tag === 'line' ? `${inner.trim()}\n` : inner
    }
    const sectionType = (name: string, index: number) => {
      const normalized = name.trim()
      const match = normalized.match(/^(?:v|verse)\s*(\d*)$/i)
      if (match) return `Verse${match[1] ? ` ${match[1]}` : ''}`
      const aliases: Record<string, string> = { c: 'Chorus', chorus: 'Chorus', b: 'Bridge', bridge: 'Bridge', p: 'Pre-Chorus', 'pre-chorus': 'Pre-Chorus', i: 'Intro', intro: 'Intro', t: 'Tag', tag: 'Tag', o: 'Outro', outro: 'Outro' }
      const numberedAlias = normalized.match(/^([a-z])\s*(\d+)$/i)
      if (numberedAlias && aliases[numberedAlias[1].toLowerCase()]) return `${aliases[numberedAlias[1].toLowerCase()]} ${numberedAlias[2]}`
      return aliases[normalized.toLowerCase()] || normalized || `Verse ${index + 1}`
    }
    const sections = descendants(lyrics, 'verse').map((verse, index) => ({
      type: sectionType(verse.getAttribute('name') || '', index),
      text: Array.from(verse.childNodes).map(readNode).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    })).filter((section) => section.text)
    if (!sections.length) throw new Error('This XML song has no readable lyric sections.')
    const properties = firstDescendant(song, 'properties') || song
    const titles = firstDescendant(properties, 'titles')
    const title = (titles && firstDescendant(titles, 'title')) || firstDescendant(song, 'title')
    const authors = firstDescendant(properties, 'authors')
    const authorElements = authors ? descendants(authors, 'author') : descendants(song, 'author')
    const author = authorElements.find((element) => element.getAttribute('type')?.toLowerCase() !== 'translator') || authorElements[0]
    const tempo = firstDescendant(properties, 'tempo') || firstDescendant(song, 'tempo')
    const key = firstDescendant(properties, 'key') || firstDescendant(song, 'key') || firstDescendant(song, 'key_of')
    return {
      title: title?.textContent?.trim() || fallbackTitle,
      artist: author?.textContent?.trim() || undefined,
      tempo: Number(tempo?.textContent) || undefined,
      key: key?.textContent?.trim() || undefined,
      sections,
    }
  }
  if (/\.json$/i.test(filePath)) {
    try {
      const parsed = JSON.parse(source)
      if (parsed && typeof parsed === 'object') {
        const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [{ type: 'Verse', text: parsed.text || parsed.lyrics || source }]
        const sections = rawSections.map((section: any, index: number) => ({
          type: String(typeof section === 'string' ? `Verse ${index + 1}` : section.type || `Verse ${index + 1}`),
          text: String(typeof section === 'string' ? section : section.text || section.content || ''),
        }))
        return { title: String(parsed.title || fallbackTitle), artist: parsed.artist ? String(parsed.artist) : undefined, tempo: Number(parsed.tempo) || undefined, key: parsed.key ? String(parsed.key) : undefined, sections: sections.length ? sections : [{ type: 'Verse', text: '' }] }
      }
    } catch { /* malformed JSON falls through to plain text */ }
  }

  const metadata: Record<string, string> = {}
  const lines = source.replace(/\{start_of_chorus\}/gi, '\n[Chorus]\n').replace(/\{start_of_verse(?:\s*:\s*([^}]+))?\}/gi, (_match, name) => `\n[${name ? `Verse ${name}` : 'Verse'}]\n`).split(/\r?\n/)
  const headings = /^(intro|verse(?:\s+\d+)?|pre-chorus|chorus|post-chorus|bridge|tag|outro|interlude|instrumental)$/i
  const sections: Array<{ type: string; text: string }> = []
  let currentType = 'Verse'
  let currentLines: string[] = []
  const flush = () => {
    const text = currentLines.join('\n').trim()
    if (text) sections.push({ type: currentType, text })
    currentLines = []
  }
  for (const rawLine of lines) {
    const directive = rawLine.match(/^\{\s*([\w-]+)(?:\s*:\s*([^}]*))?\s*\}$/)
    if (directive) {
      const key = directive[1].toLowerCase()
      const value = String(directive[2] || '').trim()
      if (['title', 't', 'artist', 'subtitle', 'key', 'tempo'].includes(key) && value) metadata[key] = value
      if (key === 'end_of_chorus' || key === 'end_of_verse') { flush(); currentType = 'Verse' }
      continue
    }
    const heading = rawLine.match(/^\[([^\]]+)\]$/)
    if (heading && headings.test(heading[1].trim())) {
      flush()
      currentType = heading[1].trim().replace(/\s+\d+$/i, (match) => ` ${match.trim()}`)
      continue
    }
    if (/^\{end_of_(?:chorus|verse)\}$/i.test(rawLine.trim())) { flush(); currentType = 'Verse'; continue }
    currentLines.push(rawLine)
  }
  flush()
  if (!sections.length) {
    const blocks = source.trim().split(/\r?\n\s*\r?\n/).map((text) => text.trim()).filter(Boolean)
    blocks.forEach((text, index) => sections.push({ type: index === 0 ? 'Verse' : `Verse ${index + 1}`, text }))
  }
  return {
    title: metadata.title || metadata.t || metadata.subtitle || fallbackTitle,
    artist: metadata.artist,
    tempo: Number(metadata.tempo) || undefined,
    key: metadata.key,
    sections: sections.length ? sections : [{ type: 'Verse', text: '' }],
  }
}

// ─── Inner App (needs DialogProvider) ────────────────────────────────────────

const AppInner: React.FC = () => {
  const { show: showDialog } = useDialog()
  const outId = getOutId()
  const isOutput = outId > 0

  // Store selectors
  const songs = useStore((state) => state.songs)
  const schedule = useStore((state) => state.schedule)
  const theme = useStore((state) => state.theme)
  const currentSlide = useStore((state) => state.currentSlide)
  const liveSlide = useStore((state) => state.liveSlide)
  const undoStack = useStore((state) => state.undoStack)
  const redoStack = useStore((state) => state.redoStack)
  const looks = useStore((state) => state.looks)
  const addSong = useStore((state) => state.addSong)
  const addSongSection = useStore((state) => state.addSongSection)
  const moveSongSection = useStore((state) => state.moveSongSection)
  const updateSongSection = useStore((state) => state.updateSongSection)
  const updateSongTitle = useStore((state) => state.updateSongTitle)
  const deleteSong = useStore((state) => state.deleteSong)
  const deleteSongSection = useStore((state) => state.deleteSongSection)
  const setCurrentSlide = useStore((state) => state.setCurrentSlide)
  const setLiveSlide = useStore((state) => state.setLiveSlide)
  const pushSlideUndo = useStore((state) => state.pushSlideUndo)
  const undo = useStore((state) => state.undo)
  const redo = useStore((state) => state.redo)
  const setTheme = useStore((state) => state.setTheme)
  const applyPreset = useStore((state) => state.applyPreset)
  const saveTemplate = useStore((state) => state.saveTemplate)
  const setLook = useStore((state) => state.setLook)
  const outputConfigs = useStore((state) => state.outputConfigs)
  const updateOutputConfig = useStore((state) => state.updateOutputConfig)
  const displays = useStore((state) => state.displays)
  const setDisplays = useStore((state) => state.setDisplays)

  // UI state
  const [workspace, setWorkspace] = React.useState<Workspace>(() => {
    const requested = new URLSearchParams(window.location.search).get('workspace')
    if (requested === 'live-scripture' || requested === 'scripture' || requested === 'console') return requested
    return window.worship ? 'console' : 'live-scripture'
  })
  const [showProjects, setShowProjects] = React.useState<ShowProject[]>([])
  const [savedThemes, setSavedThemes] = React.useState<typeof THEME_PRESETS>([])
  const [activeProjectId, setActiveProjectId] = React.useState<number | null>(null)
  const [themeLoadedProjectId, setThemeLoadedProjectId] = React.useState<number | null>(null)
  const [projectWorkspace, setProjectWorkspace] = React.useState<ProjectWorkspace | null>(null)
  const [projectMacros, setProjectMacros] = React.useState<Array<{ id: number; name: string }>>([])
  const [activePlaylistId, setActivePlaylistId] = React.useState<number | null>(null)
  const [previewCueId, setPreviewCueId] = React.useState<number | null>(null)
  const [liveCueId, setLiveCueId] = React.useState<number | null>(null)
  const [previewScene, setPreviewScene] = React.useState<PresentationScene | null>(null)
  const [liveScene, setLiveScene] = React.useState<PresentationScene | null>(null)
  const [stageMessage, setStageMessage] = React.useState('')
  const [stageTimer, setStageTimer] = React.useState<StageTimerPayload | null>(null)
  const [productionOverlays, setProductionOverlays] = React.useState<ProductionOverlayState>(DEFAULT_PRODUCTION_OVERLAYS)
  const [stageLayouts, setStageLayouts] = React.useState<Record<number, StageDisplayLayout>>({})
  const [remoteStatus, setRemoteStatus] = React.useState<{ enabled: boolean; lanEnabled: boolean; port: number; token: string; roleTokens: { operator: string; stage: string; monitor: string }; addresses: string[] }>({ enabled: false, lanEnabled: false, port: 9090, token: '', roleTokens: { operator: '', stage: '', monitor: '' }, addresses: [] })
  const [clockValue, setClockValue] = React.useState(new Date())
  const [dragIndex, setDragIndex] = React.useState<number | null>(null)
  const [selectedSongId, setSelectedSongId] = React.useState<number>(songs[0]?.id ?? 0)
  const [selectedSectionId, setSelectedSectionId] = React.useState<number | null>(null)
  const [showChords, setShowChords] = React.useState(true)
  const [transposeSteps, setTransposeSteps] = React.useState(0)
  const [songSearchQuery, setSongSearchQuery] = React.useState('')
  const [editorText, setEditorText] = React.useState('')
  const [editorType, setEditorType] = React.useState('Verse')
  const [songTitleDraft, setSongTitleDraft] = React.useState('')
  const [ndiEnabled, setNdiEnabled] = React.useState(false)
  const [ndiAvailable, setNdiAvailable] = React.useState(false)
  const [ndiReason, setNdiReason] = React.useState('Native NDI output is not available in this build.')
  const [outputStates, setOutputStates] = React.useState<Record<number, { slideTitle?: string; mode?: string }>>({})
  const [lockedOutputIds, setLockedOutputIds] = React.useState<number[]>([])
  const [isOnAir, setIsOnAir] = React.useState(false)
  const [presentationPaused, setPresentationPaused] = React.useState(false)
  const [speechState, setSpeechState] = React.useState<SpeechState>('idle')
  const [reactiveAudioActive, setReactiveAudioActive] = React.useState(() => audioReactiveStatus().active)
  React.useEffect(() => subscribeAudioReactive((status) => setReactiveAudioActive(status.active)), [])
  const [mediaType, setMediaType] = React.useState<'image' | 'video'>('image')
  const [mediaAssets, setMediaAssets] = React.useState<MediaAsset[]>([])
  const [mediaSearchQuery, setMediaSearchQuery] = React.useState('')
  const [mediaSort, setMediaSort] = React.useState<'recent' | 'name'>('recent')
  const [mediaViewMode, setMediaViewMode] = React.useState<'grid' | 'list'>('grid')
  const [selectedMediaId, setSelectedMediaId] = React.useState<number | null>(null)
  const [isImportingMedia, setIsImportingMedia] = React.useState(false)
  const [bgManagerTab, setBgManagerTab] = React.useState<'media' | 'gradient' | 'color'>('media')
  const [editorDragIndex, setEditorDragIndex] = React.useState<number | null>(null)
  const [gradientStart, setGradientStart] = React.useState('#1a1a2e')
  const [gradientEnd, setGradientEnd] = React.useState('#0f4c75')
  const [activeOutputId, setActiveOutputId] = React.useState(1)
  const [aspectRatio, setAspectRatio] = React.useState<'16:9' | '4:3' | '21:9' | 'FREE'>('16:9')
  const [overscanPercent, setOverscanPercent] = React.useState(0)
  const [outputResolution, setOutputResolution] = React.useState('1920x1080')
  const [outputHardware] = React.useState('Built-in Display')
  const [shortcutProfileState, setShortcutProfileState] = React.useState<ShortcutProfileState>(loadShortcutProfileState)
  const [librarySort, setLibrarySort] = React.useState<'name' | 'sections'>('name')
  const [libraryViewMode, setLibraryViewMode] = React.useState<'grid' | 'list'>('grid')
  const [bibleCount, setBibleCount] = React.useState(0)
  const [toasts, setToasts] = React.useState<ToastItem[]>([])
  const [paneSizes, setPaneSizes] = React.useState<PaneSizes>(() => {
    try {
      const raw = localStorage.getItem('operator-pane-sizes')
      if (!raw) return { consoleLeft: 320, consoleBottom: 210, editorLeft: 310, editorRight: 330 }
      const parsed = JSON.parse(raw)
      return {
        consoleLeft: Number(parsed.consoleLeft) || 320,
        consoleBottom: Number(parsed.consoleBottom) || 210,
        editorLeft: Number(parsed.editorLeft) || 310,
        editorRight: Number(parsed.editorRight) || 330,
      }
    } catch { return { consoleLeft: 320, consoleBottom: 210, editorLeft: 310, editorRight: 330 } }
  })
  const [syncUrl, setSyncUrl] = React.useState('ws://localhost:9090')
  const [syncConnected, setSyncConnected] = React.useState(false)
  const [syncSocket, setSyncSocket] = React.useState<WebSocket | null>(null)
  const [showPalette, setShowPalette] = React.useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => { try { return localStorage.getItem('worship-sidebar-collapsed') === 'true' } catch { return false } })
  const [ribbonCollapsed, setRibbonCollapsed] = React.useState(false)
  const [collapsedNavGroups, setCollapsedNavGroups] = React.useState<string[]>([])
  React.useEffect(() => { try { localStorage.setItem('worship-sidebar-collapsed', String(sidebarCollapsed)) } catch { /* storage unavailable */ } }, [sidebarCollapsed])
  const [logoImage, setLogoImage] = React.useState<string>(() => {
    try { return localStorage.getItem('worship-logo-image') || '' } catch { return '' }
  })
  const [appVersion, setAppVersion] = React.useState('')
  const goLiveRef = React.useRef<() => void>(() => {})
  const liveSceneRef = React.useRef<PresentationScene | null>(null)
  liveSceneRef.current = liveScene
  const liveSlideRef = React.useRef(liveSlide)
  liveSlideRef.current = liveSlide
  const liveRevisionRef = React.useRef(0)
  const liveTransitionRef = React.useRef(false)
  const activeTriggersRef = React.useRef(new Set<string>())
  const previewSelectionRef = React.useRef(0)
  const previewSceneRef = React.useRef<PresentationScene | null>(null)
  previewSceneRef.current = previewScene
  const previewCueIdRef = React.useRef<number | null>(previewCueId)
  previewCueIdRef.current = previewCueId
  const currentSlideRef = React.useRef(currentSlide)
  currentSlideRef.current = currentSlide
  const activeProjectIdRef = React.useRef<number | null>(activeProjectId)
  activeProjectIdRef.current = activeProjectId
  const activePlaylistIdRef = React.useRef<number | null>(activePlaylistId)
  activePlaylistIdRef.current = activePlaylistId
  const liveCueIdRef = React.useRef<number | null>(liveCueId)
  liveCueIdRef.current = liveCueId
  const presentationPausedRef = React.useRef(presentationPaused)
  presentationPausedRef.current = presentationPaused
  const autoAdvanceSecondsRef = React.useRef(0)
  const runMacroRef = React.useRef<(macro: ShowMacro, depth?: number, silent?: boolean, expectedLiveCueId?: number, triggerContext?: { trigger: ActionTrigger; scene: PresentationScene | null }) => Promise<void>>(async () => {})
  const selectScheduleCueRef = React.useRef<(content: string, cueId?: number) => void>(() => {})

  const loadProjectWorkspace = React.useCallback(async (projectId: number, playlistId?: number) => {
    const projectChanged = activeProjectIdRef.current !== projectId
    const next = await presentationService.getWorkspace(projectId)
    const selectedPlaylist = next.playlists.find((item) => item.id === playlistId) || next.playlists[0]
    setProjectWorkspace(next)
    setThemeLoadedProjectId(null)
    if (projectChanged) setStageTimer(null)
    setActiveProjectId(projectId)
    void window.worship?.remote?.setProjectId?.(projectId)
    setActivePlaylistId(selectedPlaylist?.id ?? null)
    activePlaylistIdRef.current = selectedPlaylist?.id ?? null
    setPreviewCueId((current) => selectedPlaylist?.cues.some((cue) => cue.id === current) ? current : null)
    setPreviewScene((current) => selectedPlaylist?.cues.some((cue) => cue.id === current?.cueId) ? current : null)
    try { localStorage.setItem('worship-active-project-id', String(projectId)) } catch { /* ignore */ }
    useStore.setState({
      schedule: (selectedPlaylist?.cues || []).map((cue) => ({
        id: cue.id,
        cueId: cue.id,
        type: cue.type,
        content: typeof cue.content.text === 'string' ? cue.content.text : cue.title,
        autoAdvanceSeconds: cueAutoAdvanceSeconds(cue),
      })),
    })
    const [projectLooks, projectStageLayouts, projectTheme, projectTimers, macros] = await Promise.all([
      dbService.outputs.getLooks(projectId).catch(() => ({})),
      dbService.stageLayouts.getAll(projectId).catch(() => ({})),
      presentationService.getProjectTheme(projectId).catch(() => ({})),
      presentationService.listTimers(projectId).catch(() => []),
      presentationService.listMacros(projectId).catch(() => []),
    ])
    setProjectMacros(macros.map((macro) => ({ id: macro.id, name: macro.name })))
    useStore.setState({ looks: projectLooks })
    const stageLayoutsByOutput = projectStageLayouts as Record<number, StageDisplayLayout>
    setStageLayouts({ ...stageLayoutsByOutput, 3: stageLayoutsByOutput[3] || DEFAULT_STAGE_LAYOUT })
    useStore.setState((state: any) => ({ theme: {
      bg: '#1a1a1a', color: '#ffffff', backgroundImage: '', fontSize: 42, opacity: 100, blur: 0,
      gradient: '', fontFamily: 'Manrope', fontWeight: 700, textAlign: 'center', verticalAlign: 'center',
      textBoxWidth: 90, textBoxHeight: 70, ...state.theme, ...projectTheme,
    } }))
    const activeTimer = (projectTimers as ShowTimer[]).find((timer) => timer.active)
    if (projectChanged) setStageTimer(activeTimer ? {
      mode: activeTimer.mode,
      label: activeTimer.name,
      startedAt: Date.parse(activeTimer.startedAt || '') || Date.now(),
      ...(activeTimer.deadlineAt ? { expiresAt: Date.parse(activeTimer.deadlineAt) } : {}),
    } : null)
    setThemeLoadedProjectId(projectId)
    return next
  }, [])

  const createShowProject = async () => {
    const name = await showDialog({ type: 'prompt', title: 'New Project', defaultValue: 'New Project', confirmLabel: 'Create' })
    if (typeof name !== 'string' || !name.trim()) return
    try {
      const created = await presentationService.createProject(name)
      const projects = await presentationService.listProjects()
      setShowProjects(projects)
      await loadProjectWorkspace(created.id)
      notify('Project created', created.name, 'success')
    } catch (error) {
      notify('Project could not be created', String(error), 'warn')
    }
  }

  const exportActiveProject = async () => {
    if (activeProjectId == null) return
    try {
      const folder = await presentationService.exportBundle(activeProjectId)
      if (folder) notify('Project bundle exported', folder, 'success')
    } catch (error) {
      notify('Project export failed', String(error), 'warn')
    }
  }

  const exportActiveProjectText = async () => {
    if (activeProjectId == null) return
    try {
      const filePath = await presentationService.exportText(activeProjectId)
      if (filePath) notify('Project text exported', filePath, 'success')
    } catch (error) {
      notify('Project text export failed', String(error), 'warn')
    }
  }

  const exportActiveProjectPdf = async () => {
    if (activeProjectId == null) return
    try {
      const filePath = await presentationService.exportPdf(activeProjectId)
      if (filePath) notify('Project PDF exported', filePath, 'success')
    } catch (error) {
      notify('Project PDF export failed', String(error), 'warn')
    }
  }

  const exportActiveProjectSlidesPdf = async () => {
    if (activeProjectId == null) return
    try {
      const filePath = await presentationService.exportSlidesPdf(activeProjectId)
      if (filePath) notify('Slide PDF exported', filePath, 'success')
    } catch (error) {
      notify('Slide PDF export failed', String(error), 'warn')
    }
  }

  const importProject = async () => {
    try {
      const imported = await presentationService.importBundle()
      if (!imported) return
      setShowProjects(await presentationService.listProjects())
      await loadProjectWorkspace(imported.id)
      notify('Project imported', imported.name, 'success')
    } catch (error) {
      notify('Project import failed', String(error), 'warn')
    }
  }

  const createShowPlaylist = async () => {
    if (activeProjectId == null) return
    const name = await showDialog({ type: 'prompt', title: 'New Playlist', defaultValue: 'Service', confirmLabel: 'Create' })
    if (typeof name !== 'string' || !name.trim()) return
    try {
      const created = await presentationService.createPlaylist(activeProjectId, name)
      await loadProjectWorkspace(activeProjectId, created.id)
      notify('Playlist created', created.name, 'success')
    } catch (error) {
      notify('Playlist could not be created', String(error), 'warn')
    }
  }
  const [appLoading, setAppLoading] = React.useState(true)

  const activeShortcutProfile = shortcutProfileState.profiles.find((profile) => profile.id === shortcutProfileState.activeProfileId) || shortcutProfileState.profiles[0]
  const shortcutBindings = activeShortcutProfile?.bindings || DEFAULT_SHORTCUT_BINDINGS
  const updateShortcutBinding = (action: ShortcutAction, binding: string) => {
    setShortcutProfileState((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => profile.id === current.activeProfileId
        ? { ...profile, bindings: { ...profile.bindings, [action]: binding } }
        : profile),
    }))
  }
  const setActiveShortcutProfile = (id: string) => {
    setShortcutProfileState((current) => current.profiles.some((profile) => profile.id === id) ? { ...current, activeProfileId: id } : current)
  }
  const createShortcutProfile = () => {
    setShortcutProfileState((current) => {
      const source = current.profiles.find((profile) => profile.id === current.activeProfileId) || current.profiles[0]
      const id = `profile-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const profile = { id, name: `Profile ${current.profiles.length + 1}`, bindings: { ...(source?.bindings || DEFAULT_SHORTCUT_BINDINGS) } }
      return { activeProfileId: id, profiles: [...current.profiles, profile] }
    })
  }
  const renameActiveShortcutProfile = (name: string) => {
    setShortcutProfileState((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => profile.id === current.activeProfileId ? { ...profile, name } : profile),
    }))
  }
  const deleteActiveShortcutProfile = () => {
    setShortcutProfileState((current) => {
      if (current.profiles.length < 2) return current
      const profiles = current.profiles.filter((profile) => profile.id !== current.activeProfileId)
      return { activeProfileId: profiles[0].id, profiles }
    })
  }
  const resetActiveShortcutProfile = () => {
    setShortcutProfileState((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => profile.id === current.activeProfileId
        ? { ...profile, bindings: { ...DEFAULT_SHORTCUT_BINDINGS } }
        : profile),
    }))
  }
  const [activeOutputWindows, setActiveOutputWindows] = React.useState<any[]>(() => {
    if (typeof window !== 'undefined' && window.worship?.outputs?.list) {
      window.worship.outputs.list().then((list: any) => setActiveOutputWindows(list || [])).catch(() => {})
    }
    return typeof window !== 'undefined' && !window.worship ? browserOutputs.list() : []
  })

  const refreshMediaAssets = React.useCallback(async () => {
    try {
      const assets = await dbService.media.getAssets()
      setMediaAssets((assets || []).map(normalizeMediaAsset).filter((asset) => asset.path))
    } catch (error) {
      console.error('Failed to load media assets:', error)
      setMediaAssets([])
    }
  }, [])

  // Derived
  const selectedSong = songs.find((song) => song.id === selectedSongId) || songs[0]
  const selectedSection = selectedSong?.sections.find((s) => s.id === selectedSectionId) || selectedSong?.sections[0]
  const liveMediaPath = React.useMemo(() => {
    if (!liveScene) return ''
    for (const layer of liveScene.layers) {
      for (const element of layer.elements) {
        if (element.type === 'image' || element.type === 'video') {
          const src = element.content?.src
          if (typeof src === 'string' && src) return src
        }
      }
    }
    return ''
  }, [liveScene])
  const activePlaylist = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)
  const previewCue = activePlaylist?.cues.find((cue) => cue.id === previewCueId)
  const videoPreloadByCue = useUpcomingVideoPreloads({
    enabled: !isOutput && Boolean(projectWorkspace),
    cues: activePlaylist?.cues || EMPTY_SHOW_CUES,
    anchorCueId: previewCueId ?? liveCueId,
  })
  const arrangement = Array.isArray(previewCue?.content.sections)
    ? (previewCue?.content.sections as Array<{ id?: number; type?: string; text?: string; slides?: Array<{ id?: number; title?: string }> }>).map((section) => ({
        id: section.id,
        type: String(section.type || 'Verse'),
        text: String(section.text || ''),
        slides: Array.isArray(section.slides)
          ? section.slides.map((slide) => ({ id: Number(slide.id), title: String(slide.title || '') })).filter((slide) => Number.isSafeInteger(slide.id) && slide.id > 0)
          : [],
      })).filter((section) => section.text)
    : []
  const filteredSongs = filterSongs(songs, songSearchQuery)
    .sort((a, b) => (librarySort === 'name' ? a.title.localeCompare(b.title) : b.sections.length - a.sections.length))

  // ── Effects ────────────────────────────────────────────────────────────────

  React.useEffect(() => { if (!isOutput) dbService.themes.getAll().then(setSavedThemes).catch(() => undefined) }, [isOutput])

  React.useEffect(() => {
    if (isOutput || activeProjectId == null || themeLoadedProjectId !== activeProjectId) return
    const timeout = window.setTimeout(() => {
      void presentationService.saveProjectTheme(activeProjectId, theme as unknown as Record<string, unknown>).catch((error) => console.warn('Project theme could not be saved:', error))
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [activeProjectId, isOutput, theme, themeLoadedProjectId])

  React.useEffect(() => {
    if (isOutput) return
    const timer = setInterval(() => setClockValue(new Date()), 1000)
    return () => clearInterval(timer)
  }, [isOutput])

  React.useEffect(() => {
    if (isOutput) return
    if (!songs.find((s) => s.id === selectedSongId) && songs[0]) setSelectedSongId(songs[0].id)
  }, [isOutput, selectedSongId, songs])

  React.useEffect(() => {
    if (!selectedSection) { setEditorText(''); return }
    setEditorText(selectedSection.text || '')
    setEditorType(selectedSection.type || 'Verse')
  }, [selectedSection?.id, selectedSection?.text, selectedSection?.type])

  React.useEffect(() => {
    const firstSectionId = selectedSong?.sections[0]?.id ?? null
    if (selectedSectionId === null || !selectedSong?.sections.some((section) => section.id === selectedSectionId)) {
      setSelectedSectionId(firstSectionId)
    }
  }, [selectedSong?.id, selectedSong?.sections, selectedSectionId])

  React.useEffect(() => {
    setSongTitleDraft(selectedSong?.title || '')
  }, [selectedSong?.id, selectedSong?.title])

  React.useEffect(() => {
    if (isOutput) return
    const onState = (payload: any) => {
      if (!payload?.outputId) return
      setOutputStates((prev) => ({ ...prev, [payload.outputId]: payload.state || {} }))
    }
    if (window?.worship?.outputs?.onOutputState) { const cleanup = window.worship.outputs.onOutputState(onState); return typeof cleanup === 'function' ? cleanup : undefined }
    if (!window.worship) return browserOutputs.onState(onState)
  }, [isOutput])

  React.useEffect(() => { if (!isOutput) void setAutomationProject(activeProjectId) }, [isOutput, activeProjectId])
  React.useEffect(() => { if (!isOutput) return subscribeMidiTimecode(setAutomationTimecode) }, [isOutput])

  React.useEffect(() => {
    if (isOutput) return
    void restoreMidiOutput().catch((error) => console.warn('Saved MIDI output could not reconnect:', error))
  }, [isOutput])

  React.useEffect(() => {
    if (isOutput) return
    window?.worship?.ndi?.status?.()
      .then((status: { available?: boolean; enabled?: boolean; reason?: string }) => {
        setNdiAvailable(Boolean(status?.available))
        setNdiEnabled(Boolean(status?.enabled))
        if (status?.reason) setNdiReason(status.reason)
      })
      .catch(() => { setNdiEnabled(false); setNdiAvailable(false) })
  }, [isOutput])

  React.useEffect(() => {
    if (isOutput) return
    let cancelled = false
    const loadPersistentOutputSettings = async () => {
      try {
        let legacyConfigs: any[] = []
        try {
          const legacyRaw = localStorage.getItem('worship-output-configs')
          if (legacyRaw) {
            const parsed = JSON.parse(legacyRaw)
            if (Array.isArray(parsed)) legacyConfigs = parsed
          }
        } catch { /* ignore invalid legacy preferences */ }

        if (legacyConfigs.length) {
          await Promise.all(legacyConfigs.map((config) => dbService.outputs.saveConfig({
            id: Number(config.id),
            role: normalizeOutputRole(config.role),
            resolution: String(config.resolution || '1920x1080'),
            active: Boolean(config.active),
          })))
          localStorage.removeItem('worship-output-configs')
        }

        let projectIdForLooks = 1
        try { projectIdForLooks = Number(localStorage.getItem('worship-active-project-id') || 1) || 1 } catch { /* ignore */ }
        const [storedConfigs, storedLooks] = await Promise.all([
          dbService.outputs.getConfigs(),
          dbService.outputs.getLooks(projectIdForLooks),
        ])
        if (cancelled) return
        if (storedConfigs.length) {
          const configs = storedConfigs.map((config: any) => ({ ...config, role: normalizeOutputRole(config.role) }))
          useStore.setState({ outputConfigs: configs })
          const selected = configs.find((config: any) => config.id === activeOutputId)
          if (selected?.resolution) setOutputResolution(selected.resolution)
          if (selected?.aspectRatio) setAspectRatio(selected.aspectRatio)
          if (typeof selected?.overscanPercent === 'number') setOverscanPercent(selected.overscanPercent)
        }
        if (storedLooks && Object.keys(storedLooks).length) useStore.setState({ looks: storedLooks })
      } catch (error) {
        console.error('Failed to load persistent output settings:', error)
      }
    }
    void loadPersistentOutputSettings()
    return () => { cancelled = true }
  }, [isOutput])

  // Keep the canvas geometry controls in sync with the selected output config.
  React.useEffect(() => {
    if (isOutput) return
    const config = outputConfigs.find((item) => item.id === activeOutputId)
    if (!config) return
    if (config.resolution) setOutputResolution(config.resolution)
    if (config.aspectRatio) setAspectRatio(config.aspectRatio)
    if (typeof config.overscanPercent === 'number') setOverscanPercent(config.overscanPercent)
  }, [activeOutputId, outputConfigs, isOutput])

  React.useEffect(() => {
    if (isOutput) return
    const loadData = async () => {
      try {
        const songsWithSections = await dbService.songs.getAll()
        if (songsWithSections?.length) {
          useStore.setState({ songs: songsWithSections })
          setSelectedSongId(songsWithSections[0]?.id || 0)
        }
        const projects = await presentationService.listProjects()
        if (projects?.length) {
          setShowProjects(projects)
          let preferredProjectId = 0
          try { preferredProjectId = Number(localStorage.getItem('worship-active-project-id') || 0) } catch { /* ignore */ }
          const selectedProject = projects.find((item) => item.id === preferredProjectId) || projects[0]
          await loadProjectWorkspace(selectedProject.id)
        } else {
          const scheduleItems = await dbService.schedule.getItems()
          if (scheduleItems?.length) useStore.setState({ schedule: scheduleItems })
        }
      } catch (error) {
        console.error('Failed to load operator data:', error)
        const scheduleItems = await dbService.schedule.getItems().catch(() => [])
        if (scheduleItems?.length) useStore.setState({ schedule: scheduleItems })
      } finally {
        window.setTimeout(() => setAppLoading(false), 250)
      }
    }
    loadData()
  }, [isOutput, loadProjectWorkspace])

  React.useEffect(() => {
    if (isOutput) return
    const isEditableTarget = (target: EventTarget | null): boolean => {
      const node = target as HTMLElement | null
      if (!node) return false
      const tag = node.tagName?.toLowerCase()
      return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(node.closest('[contenteditable="true"]'))
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (shortcutMatches(event, shortcutBindings.commandPalette)) {
        event.preventDefault()
        setShowPalette((v) => !v)
        return
      }
      if (shortcutMatches(event, shortcutBindings.livePreview) && !isEditableTarget(event.target)) {
        event.preventDefault()
        goLiveRef.current()
        return
      }
      const nextCueKey = shortcutMatches(event, shortcutBindings.nextCue)
      const previousCueKey = shortcutMatches(event, shortcutBindings.previousCue)
      if ((nextCueKey || previousCueKey) && !isEditableTarget(event.target)) {
        const active = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)
        if (!active?.cues.length) return
        const currentIndex = active.cues.findIndex((cue) => cue.id === previewCueId)
        const nextIndex = nextCueKey
          ? Math.min(active.cues.length - 1, currentIndex + 1)
          : Math.max(0, (currentIndex < 0 ? 0 : currentIndex) - 1)
        const cue = active.cues[nextIndex]
        if (cue) {
          event.preventDefault()
          selectScheduleCueRef.current(typeof cue.content.text === 'string' ? cue.content.text : cue.title, cue.id)
        }
        return
      }
      const isEditingSong = Boolean(
        selectedSection &&
        (editorText !== (selectedSection.text || '') || editorType !== (selectedSection.type || 'Verse'))
      )
      if (
        shortcutMatches(event, shortcutBindings.liveSongSlide) &&
        selectedSectionId !== null &&
        !isEditableTarget(event.target) &&
        !isEditingSong
      ) {
        event.preventDefault()
        goLiveRef.current()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOutput, selectedSectionId, currentSlide, selectedSection, editorText, editorType, presentationPaused, projectWorkspace, activePlaylistId, previewCueId, shortcutBindings])

  React.useEffect(() => {
    if (isOutput) return
    try { localStorage.setItem(SHORTCUT_PROFILE_STORAGE_KEY, JSON.stringify(shortcutProfileState)) } catch { /* ignore storage failures */ }
  }, [isOutput, shortcutProfileState])

  React.useEffect(() => {
    if (isOutput) return
    localStorage.setItem('operator-pane-sizes', JSON.stringify(paneSizes))
  }, [isOutput, paneSizes])

  React.useEffect(() => {
    try { localStorage.setItem('worship-logo-image', logoImage) } catch {}
  }, [logoImage])

  // Load displays on startup
  React.useEffect(() => {
    if (isOutput) return
    const loadDisplays = async () => {
      try {
        if (window.worship?.displays?.getAll) {
          const d = await window.worship.displays.getAll()
          if (d?.length) setDisplays(d)
        } else if (!window.worship && window.screen) {
          setDisplays([{ id: 1, label: 'Browser display', bounds: { x: 0, y: 0, width: window.screen.width, height: window.screen.height }, size: { width: window.screen.width, height: window.screen.height }, nativeSize: displayNativeSize({ size: { width: window.screen.width, height: window.screen.height }, scaleFactor: window.devicePixelRatio || 1 }), workArea: { x: 0, y: 0, width: window.screen.availWidth, height: window.screen.availHeight }, isPrimary: true, scaleFactor: window.devicePixelRatio || 1, internal: true, rotation: 0, touchSupport: 'unknown', displayFrequency: 60 }])
        }
        if (window.worship?.app?.getVersion) {
          const v = await window.worship.app.getVersion()
          setAppVersion(v || '')
        }
        if (window.worship?.outputs?.list) {
          const list = await window.worship.outputs.list()
          setActiveOutputWindows(list || [])
        }
      } catch (e) {
        console.error('Failed to load system info:', e)
      }
    }
    loadDisplays()
  }, [isOutput])

  // Listen for display changes
  React.useEffect(() => {
    if (isOutput || !window.worship?.displays?.onChanged) return
    const cleanup = window.worship.displays.onChanged((d: any[]) => {
      if (d?.length) setDisplays(d)
    })
    return cleanup
  }, [isOutput])

  // Refresh output list when displays change
  React.useEffect(() => {
    if (isOutput) return
    const refresh = async () => {
      try {
        if (window.worship?.outputs?.list) {
          const list = await window.worship.outputs.list()
          setActiveOutputWindows(list || [])
        } else if (!window.worship) setActiveOutputWindows(browserOutputs.list())
      } catch {}
    }
    refresh()
    return window.worship?.outputs?.onWindowsChanged?.(() => { void refresh() })
  }, [displays, isOutput])

  React.useEffect(() => {
    if (isOutput) return
    for (const output of activeOutputWindows) {
      const id = Number(output.id)
      if (!Number.isSafeInteger(id) || id < 1) continue
      const config = outputConfigs.find((item) => item.id === id)
      if (!config) updateOutputConfig(id, { role: id === 3 ? 'stage' : 'extended', resolution: '1920x1080', active: true, displayId: output.displayId })

    }
  }, [isOutput, activeOutputWindows, outputConfigs])

  React.useEffect(() => {
    if (isOutput) return
    void refreshMediaAssets()
    // Load bible count for library sidebar
    window.worship?.bibles?.listTranslations?.()
      .then((list: any[]) => setBibleCount(Array.isArray(list) ? list.length : 0))
      .catch(() => {})
  }, [isOutput, refreshMediaAssets])

  React.useEffect(() => {
    if (isOutput || !window.worship?.remote?.getStatus) return
    window.worship.remote.getStatus().then((status: any) => setRemoteStatus(status)).catch(() => {})
  }, [isOutput])

  React.useEffect(() => {
    if (isOutput || workspace !== 'console' || activeProjectId == null) return
    void presentationService.listMacros(activeProjectId).then((rows) => setProjectMacros(rows.map((macro) => ({ id: macro.id, name: macro.name })))).catch(() => undefined)
  }, [isOutput, workspace, activeProjectId])

  React.useEffect(() => {
    if (isOutput || !window.worship?.remote?.setSelection) return
    void window.worship.remote.setSelection({ activePlaylistId, previewCueId, liveCueId }).catch(() => undefined)
  }, [isOutput, activeProjectId, activePlaylistId, previewCueId, liveCueId])

  if (isOutput) return <OutputView outId={outId} logoImage={logoImage} />

  // ── Helpers ────────────────────────────────────────────────────────────────

  const sendLiveState = (
    slideTitle: string,
    scene?: PresentationScene | null,
    cueId: number | null = liveCueId,
    stageOverride?: { message?: string; timer?: StageTimerPayload | null },
    overlayOverride?: ProductionOverlayState,
  ) => {
    const targetOutputIds = activeOutputWindows.length
      ? activeOutputWindows.map((item: any) => Number(item.id)).filter(Boolean)
      : outputConfigs.filter((item) => item.active).map((item) => item.id).length ? outputConfigs.filter((item) => item.active).map((item) => item.id) : OUTPUT_IDS
    const slideHtml = hasRichTextMarkup(slideTitle) ? getRichTextHtml(slideTitle) : undefined
    const activePlaylist = projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)
    const cueIndex = activePlaylist?.cues.findIndex((cue) => cue.id === cueId) ?? -1
    const currentCue = activePlaylist?.cues.find((cue) => cue.id === cueId)
    const nextCue = cueIndex >= 0 ? activePlaylist?.cues[cueIndex + 1] : undefined
    const cueSections = Array.isArray(currentCue?.content.sections) ? currentCue.content.sections as Array<{ id?: number; text?: string }> : []
    const generatedSectionId = Number(scene?.metadata?.generatedSectionId)
    const generatedSection = Number.isFinite(generatedSectionId) ? cueSections.find((section) => Number(section.id) === generatedSectionId) : undefined
    const legacySection = !currentCue && selectedSong ? selectedSong.sections.find((section) => section.id === selectedSectionId) : undefined
    const cueSectionFallback = cueSections.find((section) => typeof section.text === 'string' && section.text)
    const chordSource = currentCue?.type === 'song' ? generatedSection?.text || cueSectionFallback?.text || '' : !currentCue ? legacySection?.text || '' : ''
    const chords = chordSource ? stageChordSequence(chordSource, transposeSteps) : ''
    const timer = stageOverride && 'timer' in stageOverride ? stageOverride.timer : stageTimer
    const state: Record<string, unknown> = {
      slideTitle: richTextToPlainText(slideTitle),
      liveRevision: liveRevisionRef.current,
      cueId,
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
    }
    targetOutputIds.forEach((id) => {
      const config = outputConfigs.find((item) => item.id === id)
      const role = normalizeOutputRole(config?.role, id === 3 ? 'stage' : 'primary')
      const routedSource = getRoutedSource(id)
      const outputState: Record<string, unknown> = {
        ...state,
        role,
        ...(routedSource || !window.worship ? { routedSource } : {}),
        look: looks[id],
        geometry: {
          aspectRatio: config?.aspectRatio || '16:9',
          overscanPercent: typeof config?.overscanPercent === 'number' ? config.overscanPercent : 0,
          resolution: config?.resolution || '1920x1080',
        },
      }
      if (isStageOutputRole(role)) {
        outputState.stageLayout = stageLayouts[id] || stageLayouts[3] || DEFAULT_STAGE_LAYOUT
        delete outputState.announcementText
        delete outputState.propsText
        delete outputState.propsImagePath
        delete outputState.lowerThirdText
        delete outputState.lowerThirdImagePath
        delete outputState.alertText
      }
      else {
        delete outputState.stage
        delete outputState.stageLayout
      }
      if (window?.worship?.outputs?.setState) window.worship.outputs.setState(id, outputState)
      else if (!window.worship) browserOutputs.setState(id, outputState)
    })
  }

  const publishProductionOverlays = (overlays: Partial<ProductionOverlayState>) => {
    const targetOutputIds = activeOutputWindows.length
      ? activeOutputWindows.map((item: any) => Number(item.id)).filter(Boolean)
      : outputConfigs.filter((item) => item.active).map((item) => item.id).length ? outputConfigs.filter((item) => item.active).map((item) => item.id) : OUTPUT_IDS
    targetOutputIds.forEach((id) => {
      const role = normalizeOutputRole(outputConfigs.find((item) => item.id === id)?.role, id === 3 ? 'stage' : 'primary')
      if (window?.worship?.outputs?.setOverlayState) window.worship.outputs.setOverlayState(id, { role, look: looks[id], overlays })
      else if (!window.worship) { const current = browserOutputs.getState(id)?.state || {}; browserOutputs.setState(id, { ...current, role, look: looks[id], ...overlays }) }
    })
  }

  const updateProductionOverlay = (kind: keyof ProductionOverlayState, value: string) => {
    const next = { ...productionOverlays, [kind]: value.trim() }
    setProductionOverlays(next)
    publishProductionOverlays({ [kind]: next[kind] })
  }

  const clearProductionOverlays = () => {
    setProductionOverlays(DEFAULT_PRODUCTION_OVERLAYS)
    publishProductionOverlays(DEFAULT_PRODUCTION_OVERLAYS)
  }

  React.useEffect(() => {
    if (isOutput || activeProjectId == null || !activeOutputWindows.length) return
    const activeWindowIds = new Set(activeOutputWindows.map((item: any) => Number(item.id)))
    for (const config of outputConfigs) {
      if (!isStageOutputRole(config.role) || !activeWindowIds.has(config.id)) continue
      const previous = (outputStates[config.id] || {}) as any
      window?.worship?.outputs?.setState?.(config.id, {
        ...previous,
        role: config.role,
        theme: previous.theme || theme,
        look: looks[config.id],
        stageLayout: stageLayouts[config.id] || stageLayouts[3] || DEFAULT_STAGE_LAYOUT,
        stage: { ...(previous.stage || {}), timer: stageTimer },
      })
    }
  }, [activeProjectId, activeOutputWindows, outputConfigs, stageLayouts, stageTimer, theme, looks])

  const notify = (title: string, detail?: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000)
    setToasts((prev) => [...prev.slice(-3), { id, title, detail, tone }])
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 4200)
  }

  const dispatchTrigger = async (trigger: ActionTrigger, scene: PresentationScene | null, cueId?: number | null): Promise<void> => {
    const cue = projectWorkspace?.playlists.flatMap((playlist) => playlist.cues).find((item) => item.id === cueId)
    const actions = [...actionsForTrigger(scene?.metadata?.slideActions, trigger), ...cueActionsForTrigger(cue?.actions, trigger)]
    const key = `${trigger}:${cueId ?? ''}:${scene?.id ?? scene?.title ?? ''}`
    if (!actions.length || activeTriggersRef.current.has(key)) return
    activeTriggersRef.current.add(key)
    try { await runMacroRef.current({ id: -10, projectId: activeProjectId || 1, name: `${trigger} actions`, actions, createdAt: '', updatedAt: '' }, 0, true, undefined, { trigger, scene }) }
    catch (error) { notify('Slide or cue action failed', String(error), 'warn') }
    finally { activeTriggersRef.current.delete(key) }
  }

  const goLivePreview = async () => {
    if (presentationPaused) {
      notify('Presentation paused', 'Resume the live feed before sending a new slide', 'warn')
      return
    }
    if (liveTransitionRef.current) return
    const scene = previewSceneRef.current?.title === currentSlideRef.current ? previewSceneRef.current : null
    liveTransitionRef.current = true
    await dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current)
    liveTransitionRef.current = false
    liveRevisionRef.current += 1
    liveSceneRef.current = scene; liveCueIdRef.current = previewCueIdRef.current; liveSlideRef.current = currentSlideRef.current
    setLiveScene(scene)
    setLiveCueId(previewCueIdRef.current)
    setLiveSlide(currentSlideRef.current)
    sendLiveState(currentSlideRef.current, scene, previewCueIdRef.current)
    void dispatchTrigger('live', scene, previewCueIdRef.current)
    setIsOnAir(true)
    notify('Live updated', 'Preview pushed to all outputs', 'success')
  }

  const goLive = async () => {
    if (workspace === 'editor') { sendEditorSectionLive(); return }
    await goLivePreview()
  }

  const detectedScriptureScene = (match: VerseMatch, translation: string): PresentationScene => createGeneratedTextScene({
    projectId: activeProjectId || 1, cueId: 0, title: match.reference, text: match.text,
    theme: theme as unknown as Record<string, unknown>, order: 1, kind: 'scripture', reference: `${match.reference} · ${translation}`, slideIndex: 1,
  })

  const previewDetectedScripture = (match: VerseMatch, translation: string) => {
    const scene = detectedScriptureScene(match, translation)
    previewSelectionRef.current += 1
    setCurrentSlide(match.reference); currentSlideRef.current = match.reference
    setPreviewCueId(null); previewCueIdRef.current = null
    setPreviewScene(scene); previewSceneRef.current = scene
    return true
  }

  const presentDetectedScripture = (match: VerseMatch, translation: string) => {
    if (presentationPaused) return false
    void dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current)
    liveRevisionRef.current += 1
    const scene = detectedScriptureScene(match, translation)
    previewSelectionRef.current += 1
    setCurrentSlide(match.reference); currentSlideRef.current = match.reference
    setPreviewCueId(null); previewCueIdRef.current = null
    setPreviewScene(scene); previewSceneRef.current = scene
    setLiveScene(scene); liveSceneRef.current = scene
    setLiveCueId(null); liveCueIdRef.current = null
    setLiveSlide(match.reference); liveSlideRef.current = match.reference
    sendLiveState(match.reference, scene, null)
    void dispatchTrigger('live', scene, null)
    setIsOnAir(true)
    return true
  }

  const applyQuickEdit = async (value: string, targetKey?: string) => {
    const text = value.replace(/\r\n?/g, '\n').trimEnd()
    const scene = previewScene?.title === currentSlide ? previewScene : null
    if (!scene) {
      if (!text.trim()) return
      setPreviewScene(null); previewSceneRef.current = null
      setCurrentSlide(text); currentSlideRef.current = text
      notify('Preview text updated', 'Review it in Preview, then send it live when ready', 'success')
      return
    }

    const updatedScene = applySceneQuickEdit(scene, text, targetKey)
    if (!updatedScene) { notify('This slide cannot be quick edited', 'Open it in Slide Designer to add an editable element', 'warn'); return }
    setPreviewScene(updatedScene); previewSceneRef.current = updatedScene
    if (updatedScene.title !== scene.title) { setCurrentSlide(updatedScene.title); currentSlideRef.current = updatedScene.title }
    try {
      if (!window.worship) { if (scene.projectId === 0 && scene.id) await browserScenes.save(updatedScene); notify('Preview text updated', scene.projectId === 0 && scene.id ? 'Browser slide saved. Send it live when ready' : 'Send it live when ready; this is a browser preview draft', 'success'); return }
      const savedScene = await presentationService.saveScene(updatedScene)
      if (previewSceneRef.current?.title === updatedScene.title && previewSceneRef.current?.cueId === savedScene.cueId) { setPreviewScene(savedScene); previewSceneRef.current = savedScene }
      if (updatedScene.title !== scene.title && currentSlideRef.current === updatedScene.title) { setCurrentSlide(savedScene.title); currentSlideRef.current = savedScene.title }
      notify('Preview text updated', 'Scene saved. Send it live when ready', 'success')
    } catch (error) {
      notify('Preview updated but not saved', String(error), 'warn')
    }
  }

  const onBlack = () => {
    if (window?.worship?.outputs?.actions?.black) window.worship.outputs.actions.black()
    else if (!window.worship) browserOutputs.action('BLACK')
    setIsOnAir(true)
    notify('Black screen enabled', 'Outputs set to black', 'warn')
  }
  const onFadeToBlack = () => {
    if (window?.worship?.outputs?.actions?.fadeToBlack) window.worship.outputs.actions.fadeToBlack()
    else if (!window.worship) { browserOutputs.action('FADE_TO_BLACK'); window.setTimeout(() => browserOutputs.action('BLACK'), 800) }
    setIsOnAir(true)
    notify('Fading to black', 'Outputs will fade out, then hold black', 'warn')
  }
  const onLogo = () => {
    if (window?.worship?.outputs?.actions?.logo) window.worship.outputs.actions.logo()
    else if (!window.worship) browserOutputs.action('LOGO')
    setIsOnAir(true)
    notify('Logo mode', 'Outputs switched to logo standby', 'info')
  }
  const onClear = () => {
    if (window?.worship?.outputs?.actions?.clear) window.worship.outputs.actions.clear()
    else if (!window.worship) browserOutputs.action('CLEAR')
    sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current)
    notify('Cleared output mode', 'Live slide restored', 'success')
  }

  const togglePresentationPause = () => {
    setPresentationPaused((paused) => {
      const next = !paused
      notify(next ? 'Presentation paused' : 'Presentation resumed', next ? 'Live output is held on the current slide' : 'New slides can be sent live', next ? 'warn' : 'success')
      return next
    })
  }

  const endLive = async () => {
    if (liveTransitionRef.current) return
    liveTransitionRef.current = true
    try { await dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current) } finally { liveTransitionRef.current = false }
    if (window?.worship?.outputs?.actions?.standby) window.worship.outputs.actions.standby()
    else if (!window.worship) browserOutputs.action('STANDBY')
    setIsOnAir(false)
    setPresentationPaused(false)
    setLiveScene(null)
    setLiveCueId(null)
    setLiveSlide('Idle')
    setStageMessage('')
    setStageTimer(null)
    setProductionOverlays(DEFAULT_PRODUCTION_OVERLAYS)
    liveSceneRef.current = null; liveCueIdRef.current = null; liveSlideRef.current = 'Idle'
    notify('Live session ended', 'Outputs returned to standby', 'info')
  }

  const pickSection = (sectionId: number, live = false) => {
    if (!selectedSong) return
    const section = selectedSong.sections.find((item) => item.id === sectionId)
    if (!section) return
    setSelectedSectionId(section.id)
    setPreviewCueId(null); previewCueIdRef.current = null
    const transposed = transposeChordMarkup(section.text, transposeSteps)
    const rendered = showChords ? transposed : stripChordMarkup(transposed)
    setPreviewScene(null); previewSceneRef.current = null
    pushSlideUndo(currentSlide)
    setCurrentSlide(rendered); currentSlideRef.current = rendered
    if (live) {
      if (presentationPaused) { notify('Presentation paused', 'Resume before sending a song section', 'warn'); return }
      const scene = createGeneratedTextScene({
        projectId: activeProjectId || 1, cueId: 0, title: selectedSong.title, text: rendered,
        theme: theme as unknown as Record<string, unknown>, order: 1, kind: 'song', sectionId,
        slideIndex: selectedSong.sections.findIndex((item) => item.id === sectionId) + 1,
      })
      void dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current); liveRevisionRef.current += 1
      setPreviewScene(scene); previewSceneRef.current = scene; setLiveScene(scene); liveSceneRef.current = scene; setLiveCueId(null); liveCueIdRef.current = null; setLiveSlide(selectedSong.title); liveSlideRef.current = selectedSong.title
      sendLiveState(selectedSong.title, scene, null); setIsOnAir(true)
    }
  }

  const saveSectionEdits = () => {
    if (!selectedSong || selectedSectionId === null) return
    updateSongSection(selectedSong.id, selectedSectionId, { type: editorType, text: editorText })
    const transposed = transposeChordMarkup(editorText, transposeSteps)
    setPreviewScene(null); previewSceneRef.current = null
    pushSlideUndo(currentSlide)
    const nextSlide = showChords ? transposed : stripChordMarkup(transposed)
    setCurrentSlide(nextSlide); currentSlideRef.current = nextSlide
  }

  const editorPreviewText = showChords
    ? transposeChordMarkup(editorText, transposeSteps)
    : stripChordMarkup(transposeChordMarkup(editorText, transposeSteps))

  const sendEditorSectionLive = () => {
    if (!selectedSong || selectedSectionId == null || !editorText.trim()) return
    if (presentationPaused) { notify('Presentation paused', 'Resume before sending this song live', 'warn'); return }
    saveSectionEdits()
    const scene = createGeneratedTextScene({
      projectId: activeProjectId || 1, cueId: 0, title: selectedSong.title,
      text: editorPreviewText, theme: theme as unknown as Record<string, unknown>,
      order: 1, kind: 'song', sectionId: selectedSectionId,
      slideIndex: Math.max(1, selectedSong.sections.findIndex((section) => section.id === selectedSectionId) + 1),
    })
    void dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current); liveRevisionRef.current += 1
    setPreviewScene(scene); previewSceneRef.current = scene
    setLiveScene(scene); liveSceneRef.current = scene
    setPreviewCueId(null); previewCueIdRef.current = null
    setLiveCueId(null); liveCueIdRef.current = null
    setLiveSlide(selectedSong.title); liveSlideRef.current = selectedSong.title
    sendLiveState(selectedSong.title, scene, null)
    setIsOnAir(true)
    notify('Song sent live', selectedSong.title, 'success')
  }

  const applyEditorToCurrentServiceItem = async () => {
    if (!selectedSong || selectedSectionId === null || !activeProjectId || !activePlaylistId) {
      notify('Apply unavailable', 'Open a service playlist that includes this song first', 'warn')
      return
    }
    const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    const songMatches = (cue: ShowCue) => String(cue.content?.songId) === String(selectedSong.id) || cue.sourceId === selectedSong.id
    const cue = playlist?.cues.find((item) => item.id === liveCueId && songMatches(item))
      || playlist?.cues.find((item) => item.id === previewCueId && songMatches(item))
      || playlist?.cues.find(songMatches)
    if (!cue) {
      notify('Apply unavailable', 'The current service playlist does not include this song', 'warn')
      return
    }
    updateSongSection(selectedSong.id, selectedSectionId, { type: editorType, text: editorText })
    const cueSections = Array.isArray(cue.content?.sections)
      ? cue.content.sections as Array<{ id?: number; type?: string; text?: string; slides?: Array<{ id?: number; title?: string }> }>
      : []
    const updatedSections = cueSections.map((section) => section.id === selectedSectionId
      ? { ...section, type: editorType, text: editorText }
      : section)
    try {
      await presentationService.updateCue({ id: cue.id, content: { ...cue.content, sections: updatedSections } })
      const targetSection = updatedSections.find((section) => section.id === selectedSectionId)
      const slideIds = (targetSection?.slides || []).map((slide) => slide.id).filter((id): id is number => Number.isSafeInteger(id) && (id as number) > 0)
      const slideTexts = splitPresentationText(editorText)
      for (let index = 0; index < slideIds.length; index += 1) {
        try {
          const scene = await presentationService.getScene(slideIds[index])
          const text = slideTexts[index] ?? slideTexts[slideTexts.length - 1] ?? editorText
          const updatedScene: PresentationScene = {
            ...scene,
            layers: scene.layers.map((layer) => ({
              ...layer,
              elements: layer.elements.map((element) => element.type === 'text'
                ? { ...element, content: { ...element.content, text } }
                : element),
            })),
          }
          await presentationService.saveScene(updatedScene)
        } catch (error) {
          console.error('Failed to update scene for service item:', error)
        }
      }
      await loadProjectWorkspace(activeProjectId, activePlaylistId)
      notify('Applied to service item', `${selectedSong.title} · ${cue.title}`, 'success')
    } catch (error) {
      notify('Apply failed', String(error), 'warn')
    }
  }

  const setAspectRatioPersisted = (ratio: '16:9' | '4:3' | '21:9' | 'FREE') => {
    setAspectRatio(ratio)
    updateOutputConfig(activeOutputId, { aspectRatio: ratio })
  }

  const setOverscanPercentPersisted = (value: number) => {
    const clamped = Math.max(0, Math.min(20, value))
    setOverscanPercent(clamped)
    updateOutputConfig(activeOutputId, { overscanPercent: clamped })
  }

  const toggleNdi = async () => {
    const status = await window?.worship?.ndi?.enable?.(!ndiEnabled)
    setNdiAvailable(Boolean(status?.available))
    setNdiEnabled(Boolean(status?.enabled))
    if (!status?.available) {
      const reason = status?.reason || 'No NDI adapter is installed.'
      setNdiReason(reason)
      notify('NDI output unavailable', reason, 'warn')
    }
  }

  const updateLook = (targetOutId: number, patch: Partial<OutputLook>) => {
    const currentLook = looks[targetOutId] || { background: '#111111', template: 'default', layers: ['background', 'media', 'slide_content'] }
    setLook(targetOutId, { ...currentLook, ...patch })
  }

  const toggleOutputLock = (outId: number) => {
    const locked = !lockedOutputIds.includes(outId)
    window?.worship?.outputs?.setLocked?.(outId, locked)
    setLockedOutputIds((current) => locked
      ? current.includes(outId) ? current : [...current, outId]
      : current.filter((id) => id !== outId))
    notify(locked ? `Output ${outId} locked` : `Output ${outId} unlocked`, locked ? 'Content and media transport are held on this output' : 'The latest queued output state is now active', locked ? 'warn' : 'success')
  }

  const updateStageLayout = (patch: Partial<StageDisplayLayout>) => {
    const projectId = activeProjectId
    if (!projectId) return
    const next = { ...(stageLayouts[3] || DEFAULT_STAGE_LAYOUT), ...patch }
    setStageLayouts((current) => ({ ...current, 3: next }))
    void dbService.stageLayouts.save(projectId, 3, next).then((saved) => setStageLayouts((current) => ({ ...current, 3: saved }))).catch((error) => notify('Stage layout could not be saved', String(error), 'warn'))
  }

  const enableRemote = async (args: { port: number; lanEnabled: boolean }) => {
    try {
      const status = await window.worship.remote.enable(args)
      setRemoteStatus(status)
      notify('Remote control enabled', `${args.lanEnabled ? 'LAN' : 'Local'} access · port ${status.port}`, 'success')
    } catch (error) { notify('Remote control could not start', String(error), 'warn') }
  }

  const disableRemote = async () => {
    try {
      setRemoteStatus(await window.worship.remote.disable())
      notify('Remote control disabled', 'Paired remote clients were disconnected', 'info')
    } catch (error) { notify('Remote control could not stop', String(error), 'warn') }
  }

  const commitSongTitle = () => {
    if (!selectedSong) return
    updateSongTitle(selectedSong.id, songTitleDraft)
  }

  const importSongs = async () => {
    try {
      const filePaths: string[] = await window.worship.dialog.openFiles({
        title: 'Import Songs',
        filters: [{ name: 'Song Files', extensions: ['txt', 'json', 'cho', 'chordpro', 'pro', 'usr', 'xml'] }],
        multiSelections: true,
      })
      if (!filePaths.length) return
      const parsedSongs: Array<{ fileName: string; song: { title: string; artist?: string; tempo?: number; key?: string; sections: Array<{ type: string; text: string }> } }> = []
      const importedSongs: any[] = []
      const failures: string[] = []
      for (const filePath of filePaths) {
        try {
          const data = await window.worship.fs.readTextFile(filePath)
          const parsed = parseSongImport(filePath, data)
          const fileName = filePath.split('\\').pop()?.split('/').pop() || filePath
          parsedSongs.push({ fileName, song: parsed })
        } catch (error) {
          const fileName = filePath.split('\\').pop()?.split('/').pop() || filePath
          failures.push(`${fileName}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
      for (let start = 0; start < parsedSongs.length; start += 100) {
        const batch = parsedSongs.slice(start, start + 100)
        try {
          importedSongs.push(...await dbService.songs.importMany(batch.map(({ song }) => song)))
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          for (const item of batch) failures.push(`${item.fileName}: ${detail}`)
        }
      }
      if (importedSongs.length) {
        useStore.setState((state: any) => ({ songs: [...state.songs, ...importedSongs] }))
        setSelectedSongId(importedSongs[0].id)
        notify(failures.length ? 'Songs imported with skipped files' : 'Songs imported', `${importedSongs.length} added${failures.length ? ` · ${failures.length} failed: ${failures[0]}` : ''}`, failures.length ? 'warn' : 'success')
      } else if (failures.length) {
        notify('Import failed', failures[0], 'warn')
      }
    } catch (error) {
      console.error('Failed to import songs:', error)
      notify('Import failed', error instanceof Error ? error.message : 'Could not import selected songs', 'warn')
    }
  }

  const importMedia = async () => {
    try {
      if (!window.worship?.dialog?.openFiles) { const files = await pickBrowserMedia(); if (!files.length) return; const assets = await browserMedia.importFiles(files); await refreshMediaAssets(); notify('Media imported', `${assets.length} item(s) added to this browser`, 'success'); return }
      const filePaths: string[] = await window.worship.dialog.openFiles({
        title: 'Import Media',
        filters: [{ name: 'Media Files', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }],
        multiSelections: true,
      })
      if (!filePaths.length) return
      const assets = filePaths.map((filePath) => {
        const isVideo = presentationMediaType(filePath) === 'video'
        return {
          path: filePath,
          type: isVideo ? 'video' : 'image',
          name: presentationAssetName(filePath),
          duration: isVideo ? 0 : null,
          folderId: null,
        }
      })
      await dbService.media.createAssets(assets)
      await refreshMediaAssets()
      notify('Media imported', `${filePaths.length} item(s) added`, 'success')
    } catch (error) {
      console.error('Failed to import media:', error)
      notify('Import failed', error instanceof Error ? error.message : 'Could not import selected files', 'warn')
    }
  }

  const connectSync = () => {
    if (syncSocket || !syncUrl) return
    const socket = new WebSocket(syncUrl)
    socket.onopen = () => setSyncConnected(true)
    socket.onclose = () => { setSyncConnected(false); setSyncSocket(null) }
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || '{}'))
        if (msg?.type === 'state' && msg.payload?.outId && msg.payload?.state) {
          notify('Unpaired sync message ignored', 'Use the paired Remote Control connection to accept operator actions', 'warn')
        }
      } catch { /* ignore malformed sync messages */ }
    }
    setSyncSocket(socket)
  }

  const disconnectSync = () => {
    if (!syncSocket) return
    syncSocket.close()
    setSyncSocket(null)
    setSyncConnected(false)
  }

  const changeProject = async (projectId: number) => {
    try {
      await loadProjectWorkspace(projectId)
    } catch (error) {
      notify('Project could not be opened', String(error), 'warn')
    }
  }

  const changePlaylist = async (playlistId: number) => {
    if (activeProjectId == null) return
    try {
      await loadProjectWorkspace(activeProjectId, playlistId)
    } catch (error) {
      notify('Playlist could not be opened', String(error), 'warn')
    }
  }

  const ensureCueSlideSet = async (cue: ShowCue): Promise<PresentationScene | null> => {
    if (activeProjectId == null) return null
    const existing = await presentationService.getSceneForCue(cue.id)
    if (existing) return existing

    const cueType = String(cue.type || '').toLowerCase()
    const generatedScenes: PresentationScene[] = []
    let firstSavedScene: PresentationScene | null = null
    let generatedSections: Array<{ id?: number; type: string; text: string; slides: Array<{ id: number; title: string }> }> = []
    const mediaPath = typeof cue.content.mediaPath === 'string' ? cue.content.mediaPath : ''
    if (mediaPath) {
      const playback = cue.content.mediaPlayback && typeof cue.content.mediaPlayback === 'object' && !Array.isArray(cue.content.mediaPlayback)
        ? cue.content.mediaPlayback as MediaPlaybackSettings
        : undefined
      const scene = createMediaScene({
        projectId: activeProjectId,
        cueId: cue.id,
        title: cue.title,
        path: mediaPath,
        mediaType: typeof cue.content.mediaType === 'string' ? cue.content.mediaType : 'image',
        theme: theme as unknown as Record<string, unknown>,
        playback,
      })
      return presentationService.saveScene(scene)
    }

    if (cueType === 'song') {
      const linkedSong = songs.find((song: any) => song.id === cue.sourceId)
        || songs.find((song: any) => String(song.title || '').trim().toLowerCase() === cue.title.trim().toLowerCase())
      const storedSections = Array.isArray(cue.content.sections)
        ? cue.content.sections as Array<{ id?: number; type?: string; text?: string }>
        : []
      const sourceSections = storedSections.length ? storedSections : linkedSong?.sections || []
      const counts: number[] = []
      sourceSections.forEach((section, sectionIndex) => {
        const sectionText = String(section.text || '')
        const slideTexts = splitPresentationText(sectionText)
        counts.push(slideTexts.length)
        slideTexts.forEach((text, slideIndex) => {
          const sectionType = String(section.type || ('Section ' + (sectionIndex + 1)))
          const label = sectionType + (slideTexts.length > 1 ? ' ' + (slideIndex + 1) : '')
          generatedScenes.push(createGeneratedTextScene({
            projectId: activeProjectId,
            cueId: cue.id,
            title: cue.title + ' — ' + label,
            text,
            theme: theme as unknown as Record<string, unknown>,
            order: generatedScenes.length + 1,
            kind: 'song',
            sectionId: section.id,
            slideIndex: slideIndex + 1,
          }))
        })
      })
      if (!generatedScenes.length) return null
      const savedScenes = await presentationService.saveSceneSet(generatedScenes)
      firstSavedScene = savedScenes[0] || null
      let sceneIndex = 0
      generatedSections = sourceSections.map((section, sectionIndex) => {
        const count = counts[sectionIndex] || 0
        const slides = savedScenes.slice(sceneIndex, sceneIndex + count).map((scene) => ({ id: scene.id!, title: scene.title }))
        sceneIndex += count
        return { id: section.id, type: String(section.type || ('Section ' + (sectionIndex + 1))), text: String(section.text || ''), slides }
      })
    } else if (cueType === 'scripture') {
      const sourceText = String(cue.content.text || '')
      const reference = String(cue.content.reference || cue.title)
      const normalizedText = sourceText.trimStart()
      const bodyText = normalizedText.toLowerCase().startsWith(reference.toLowerCase())
        ? normalizedText.slice(reference.length).replace(/^\s*(?:[-:]\s*)?/, '')
        : sourceText
      const slideTexts = splitPresentationText(bodyText || sourceText)
      const scriptureScenes = slideTexts.map((text, index) => createGeneratedTextScene({
        projectId: activeProjectId,
        cueId: cue.id,
        title: cue.title + (slideTexts.length > 1 ? ' · ' + (index + 1) + '/' + slideTexts.length : ''),
        text,
        theme: theme as unknown as Record<string, unknown>,
        order: index + 1,
        kind: 'scripture',
        reference,
        slideIndex: index + 1,
      }))
      if (!scriptureScenes.length) return null
      const savedScenes = await presentationService.saveSceneSet(scriptureScenes)
      firstSavedScene = savedScenes[0] || null
      generatedSections = [{
        id: 0,
        type: reference,
        text: sourceText,
        slides: savedScenes.map((scene) => ({ id: scene.id!, title: scene.title })),
      }]
    } else {
      return null
    }

    const generatedContent = { ...cue.content, sections: generatedSections }
    await presentationService.updateCue({ id: cue.id, content: generatedContent })
    setProjectWorkspace((current) => current ? {
      ...current,
      playlists: current.playlists.map((playlist) => ({
        ...playlist,
        cues: playlist.cues.map((item) => item.id === cue.id ? { ...item, content: generatedContent } : item),
      })),
    } : current)
    return firstSavedScene || await presentationService.getSceneForCue(cue.id)
  }

  const selectCueForPreview = async (cue: ShowCue, fallbackContent?: string) => {
    const selection = ++previewSelectionRef.current
    setPreviewScene(null); previewSceneRef.current = null
    setPreviewCueId(cue.id); previewCueIdRef.current = cue.id
    try {
      const scene = await presentationService.getSceneForCue(cue.id) || await ensureCueSlideSet(cue)
      if (selection !== previewSelectionRef.current) return
      if (scene) {
        setPreviewScene(scene); previewSceneRef.current = scene
        setCurrentSlide(scene.title); currentSlideRef.current = scene.title
        await dispatchTrigger('preview', scene, cue.id)
        return
      }
    } catch (error) {
      if (selection !== previewSelectionRef.current) return
      notify('Saved slide unavailable', String(error), 'warn')
    }
    if (selection !== previewSelectionRef.current) return
    const fallback = fallbackContent || String(cue.content.text || cue.title)
    setCurrentSlide(fallback); currentSlideRef.current = fallback
    await dispatchTrigger('preview', null, cue.id)
  }

  const selectScheduleCue = async (content: string, cueId?: number) => {
    if (cueId) {
      const cue = activePlaylist?.cues.find((item) => item.id === cueId)
      if (cue) {
        await selectCueForPreview(cue, content)
        return
      }
    }
    previewSelectionRef.current += 1
    setPreviewScene(null); previewSceneRef.current = null
    setPreviewCueId(cueId ?? null); previewCueIdRef.current = cueId ?? null
    setCurrentSlide(content); currentSlideRef.current = content
  }

  goLiveRef.current = goLive
  selectScheduleCueRef.current = (content, cueId) => { void selectScheduleCue(content, cueId) }

  const selectArrangementSection = async (section: { type: string; text: string }, slideId?: number) => {
    if (slideId != null) {
      try {
        const scene = await presentationService.getScene(slideId)
        setPreviewScene(scene); previewSceneRef.current = scene
        setCurrentSlide(scene.title); currentSlideRef.current = scene.title
        dispatchTrigger('preview', scene, scene.cueId ?? previewCueId)
        return
      } catch (error) {
        notify('Generated slide unavailable', String(error), 'warn')
      }
    }
    setPreviewScene(null); previewSceneRef.current = null
    const transposed = transposeChordMarkup(section.text, transposeSteps)
    const nextSlide = showChords ? transposed : stripChordMarkup(transposed)
    setCurrentSlide(nextSlide); currentSlideRef.current = nextSlide
  }

  const sendStageMessage = async () => {
    const message = await showDialog({ type: 'prompt', title: 'Stage-only Message', defaultValue: stageMessage, confirmLabel: 'Send' })
    if (typeof message !== 'string') return
    setStageMessage(message.trim())
    sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { message: message.trim() })
    notify('Stage message sent', 'The message appears on stage outputs only', 'success')
  }

  const startStageTimer = async () => {
    const value = await showDialog({ type: 'prompt', title: 'Stage Countdown', defaultValue: '5', confirmLabel: 'Start' })
    if (typeof value !== 'string') return
    const minutes = Number(value)
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
      notify('Invalid timer', 'Enter a duration from 1 to 1440 minutes', 'warn')
      return
    }
    const startedAt = Date.now()
    const timer = { mode: 'countdown' as const, label: 'COUNTDOWN', startedAt, expiresAt: startedAt + Math.round(minutes * 60_000) }
    setStageTimer(timer)
    if (activeProjectId != null) void presentationService.stopTimers(activeProjectId).catch((error) => console.warn('Existing project timer could not be stopped:', error))
    sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { timer })
    notify('Stage timer started', `${minutes} minute countdown`, 'success')
  }

  const stopStageTimer = () => {
    setStageTimer(null)
    if (activeProjectId != null) void presentationService.stopTimers(activeProjectId).catch((error) => notify('Timer could not be stopped', String(error), 'warn'))
    sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { timer: null })
    notify('Stage timer stopped', undefined, 'info')
  }

  const onSavedTimerChange = (saved: ShowTimer | null) => {
    const timer = saved ? {
      mode: saved.mode,
      label: saved.name,
      startedAt: Date.parse(saved.startedAt || '') || Date.now(),
      ...(saved.deadlineAt ? { expiresAt: Date.parse(saved.deadlineAt) } : {}),
    } : null
    setStageTimer(timer)
    sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { timer })
  }

  const runMacro = async (macro: ShowMacro, depth = 0, silent = false, expectedLiveCueId?: number, triggerContext?: { trigger: ActionTrigger; scene: PresentationScene | null }): Promise<void> => {
    if (depth >= 8) {
      const error = new Error('Nested macros exceeded the 8-level safety limit')
      if (!silent) { notify('Macro stopped', error.message, 'warn'); return }
      throw error
    }
    const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    try {
      for (const action of macro.actions) {
        if (macro.id > 0 && activeProjectIdRef.current !== macro.projectId) throw new Error('Macro stopped because the project changed.')
        const [type, ...embeddedValue] = String(action.type || '').split(':')
        const value = action.value ?? (embeddedValue.length ? embeddedValue.join(':') : undefined)
        if (type === 'delay') {
          const ms = Math.max(0, Math.min(10_000, Number(value) || 0))
          await new Promise((resolve) => window.setTimeout(resolve, ms))
        } else if (type === 'layer.visibility') {
          const layer = String(action.layer || action.value || '').trim()
          const visible = action.visible !== false && action.value !== false
          if (!layer) throw new Error('Choose a layer name for layer visibility.')
          const scene = triggerContext ? triggerContext.scene : liveSceneRef.current
          if (scene && scene.layers.some((item) => item.name.trim().toLowerCase() === layer.toLowerCase())) {
            const next = sceneWithLayerVisibility(scene, layer, visible)
            if (triggerContext) triggerContext.scene = next
            if (triggerContext?.trigger === 'preview') { setPreviewScene(next); previewSceneRef.current = next }
            else { setLiveScene(next); liveSceneRef.current = next; sendLiveState(liveSlideRef.current, next, liveCueIdRef.current) }
          } else throw new Error(`Layer “${layer}” is not on the ${triggerContext?.trigger === 'preview' ? 'preview' : 'live'} slide.`)
        } else if (type === 'cue.select') {
          const cue = projectWorkspace?.playlists.flatMap((item) => item.cues).find((item) => item.id === Number(value))
          if (!cue) throw new Error(`Cue ${String(value)} is unavailable in this project.`)
          if (cue.playlistId !== activePlaylistIdRef.current) await changePlaylist(cue.playlistId)
          await selectCueForPreview(cue)
        } else if (type === 'playlist.select') {
          const target = projectWorkspace?.playlists.find((item) => item.id === Number(value))
          if (!target) throw new Error(`Playlist ${String(value)} is unavailable in this project.`)
          await changePlaylist(target.id)
        } else if (type === 'cue.live') {
          if (triggerContext?.trigger === 'live' && previewCueIdRef.current === liveCueIdRef.current && previewSceneRef.current?.id === liveSceneRef.current?.id) continue
          await goLivePreview()
        } else if (type === 'macro.run') {
          const macros = await presentationService.listMacros(activeProjectId || macro.projectId)
          const nested = macros.find((item) => item.id === Number(value))
          if (!nested) throw new Error(`Macro ${String(value)} is unavailable in this project.`)
          await runMacro(nested, depth + 1, true, expectedLiveCueId, triggerContext)
        } else if (type === 'osc.send') {
          const result = await window?.worship?.devices?.sendOsc?.({
            host: String(action.host || ''),
            port: Number(action.port),
            address: String(action.address || ''),
            valueType: String(action.valueType || 'none') as 'none' | 'string' | 'integer' | 'float' | 'boolean',
            value: action.value as string | number | boolean | null | undefined,
          })
          if (!result?.sent) throw new Error('OSC message could not be sent.')
        } else if (type === 'dmx.send') {
          const result = await window?.worship?.devices?.sendDmx?.(action)
          if (!result?.sent) throw new Error('DMX requires the desktop app and an Art-Net receiver.')
        } else if (type === 'midi.send') {
          await sendMidiOutput({ messageType: action.messageType, channel: action.channel, number: action.number, value: action.value })
        } else if (type === 'cue.next' || type === 'cue.previous') {
          if (!playlist?.cues.length) continue
          const currentIndex = playlist.cues.findIndex((cue) => cue.id === liveCueIdRef.current)
          const targetIndex = type === 'cue.next' ? Math.min(playlist.cues.length - 1, currentIndex + 1) : Math.max(0, (currentIndex < 0 ? 0 : currentIndex) - 1)
          const cue = playlist.cues[targetIndex]
          if (!cue || cue.id === liveCueIdRef.current) continue
          if (liveTransitionRef.current) continue
          if (expectedLiveCueId != null && liveCueIdRef.current !== expectedLiveCueId) continue
          const scene = await presentationService.getSceneForCue(cue.id).catch(() => null) || await ensureCueSlideSet(cue).catch(() => null)
          if (expectedLiveCueId != null && liveCueIdRef.current !== expectedLiveCueId) continue
          const slide = scene?.title || (typeof cue.content.text === 'string' ? cue.content.text : cue.title)
          liveTransitionRef.current = true
          await dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current)
          liveTransitionRef.current = false
          liveRevisionRef.current += 1
          liveSceneRef.current = scene; liveCueIdRef.current = cue.id; liveSlideRef.current = slide
          setPreviewCueId(cue.id); previewCueIdRef.current = cue.id
          setLiveCueId(cue.id)
          setPreviewScene(scene); previewSceneRef.current = scene
          setLiveScene(scene)
          setCurrentSlide(slide); currentSlideRef.current = slide
          setLiveSlide(slide)
          setIsOnAir(true)
          sendLiveState(slide, scene, cue.id)
          void dispatchTrigger('live', scene, cue.id)
        } else if (type.startsWith('media.')) {
          const mediaAction = type.slice('media.'.length)
          const allowedMediaActions = ['play', 'pause', 'stop', 'seek', 'mute', 'unmute'] as const
          if (!allowedMediaActions.includes(mediaAction as typeof allowedMediaActions[number])) throw new Error(`Unsupported media action: ${mediaAction}`)
          const seconds = type === 'media.seek' ? Number(value) : undefined
          if (window?.worship?.outputs?.actions?.media) { const result = await window.worship.outputs.actions.media(mediaAction, seconds); if (!result?.outputCount) throw new Error('No output windows are open for media transport.') }
          else if (!window.worship) browserOutputs.action(`MEDIA_${mediaAction.toUpperCase()}`, undefined, seconds)
        } else if (type === 'output.black') {
          if (window?.worship?.outputs?.actions?.black) window.worship.outputs.actions.black()
          else if (!window.worship) browserOutputs.action('BLACK')
        } else if (type === 'output.logo') {
          if (window?.worship?.outputs?.actions?.logo) window.worship.outputs.actions.logo()
          else if (!window.worship) browserOutputs.action('LOGO')
        } else if (type === 'output.clear') {
          if (window?.worship?.outputs?.actions?.clear) window.worship.outputs.actions.clear()
          else if (!window.worship) browserOutputs.action('CLEAR')
          sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current)
        } else if (type === 'stage.message') {
          const message = String(value || '')
          setStageMessage(message)
          sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { message })
        } else if (type === 'timer.start') {
          const seconds = Math.max(1, Math.min(86_400, Number(value) || 300))
          if (activeProjectId != null) await presentationService.stopTimers(activeProjectId)
          const startedAt = Date.now()
          const timer = { mode: 'countdown' as const, label: 'COUNTDOWN', startedAt, expiresAt: startedAt + seconds * 1000 }
          setStageTimer(timer)
          sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { timer })
        } else if (type === 'timer.stop') {
          setStageTimer(null)
          if (activeProjectId != null) await presentationService.stopTimers(activeProjectId)
          sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current, { timer: null })
        } else {
          throw new Error(`Unsupported macro action: ${type || '(empty)'}`)
        }
      }
      if (!silent) notify('Macro completed', macro.name, 'success')
    } catch (error) {
      if (!silent) notify('Macro stopped', String(error), 'warn')
      else throw error
    }
  }

  runMacroRef.current = runMacro

  setAutomationRunner(async (macroId) => {
    const projectId = activeProjectId
    if (projectId == null) throw new Error('Open a desktop project to run scheduled macros.')
    const macro = (await presentationService.listMacros(projectId)).find((item) => item.id === macroId)
    if (!macro) throw new Error(`Macro ${macroId} is unavailable in this project.`)
    if (activeProjectIdRef.current !== projectId) throw new Error('The project changed before the macro could run.')
    await runMacroRef.current(macro, 0, true)
  })

  const liveCue = activePlaylist?.cues.find((cue) => cue.id === liveCueId)
  const liveCueIndex = activePlaylist?.cues.findIndex((cue) => cue.id === liveCueId) ?? -1
  const liveCueAutoAdvanceSeconds = liveCue ? cueAutoAdvanceSeconds(liveCue) : 0
  autoAdvanceSecondsRef.current = liveCueAutoAdvanceSeconds
  const autoAdvanceProgressRef = React.useRef<{ cueId: number; seconds: number; deadline: number; remainingMs?: number } | null>(null)
  React.useEffect(() => {
    if (isOutput || !isOnAir || presentationPaused || !liveCueId || liveCueAutoAdvanceSeconds < 1 || liveCueAutoAdvanceSeconds > 3600) return
    const cueCount = activePlaylist?.cues.length || 0
    if (liveCueIndex < 0 || liveCueIndex >= cueCount - 1) return
    const scheduledCueId = liveCueId
    const savedProgress = autoAdvanceProgressRef.current
    const remainingMs = savedProgress?.cueId === scheduledCueId && savedProgress.seconds === liveCueAutoAdvanceSeconds && savedProgress.remainingMs !== undefined
      ? savedProgress.remainingMs
      : liveCueAutoAdvanceSeconds * 1000
    const deadline = Date.now() + remainingMs
    autoAdvanceProgressRef.current = { cueId: scheduledCueId, seconds: liveCueAutoAdvanceSeconds, deadline }
    const timer = window.setTimeout(() => {
      if (liveCueIdRef.current !== scheduledCueId) return
      autoAdvanceProgressRef.current = null
      void runMacroRef.current({
        id: -2,
        projectId: activeProjectId || 1,
        name: 'Cue autoplay',
        actions: [{ type: 'cue.next' }],
        createdAt: '',
        updatedAt: '',
      }, 0, true, scheduledCueId)
    }, remainingMs)
    return () => {
      window.clearTimeout(timer)
      if (presentationPausedRef.current && liveCueIdRef.current === scheduledCueId && autoAdvanceSecondsRef.current === liveCueAutoAdvanceSeconds) {
        autoAdvanceProgressRef.current = { cueId: scheduledCueId, seconds: liveCueAutoAdvanceSeconds, deadline, remainingMs: Math.max(0, deadline - Date.now()) }
      } else if (liveCueIdRef.current !== scheduledCueId || autoAdvanceSecondsRef.current !== liveCueAutoAdvanceSeconds) {
        autoAdvanceProgressRef.current = null
      }
    }
  }, [isOutput, isOnAir, presentationPaused, liveCueId, liveCueAutoAdvanceSeconds, liveCueIndex, activePlaylist?.cues.length, activePlaylistId, activeProjectId])

  React.useEffect(() => {
    if (isOutput || !window.worship?.remote?.onAction) return
    return window.worship.remote.onAction((payload: { action: string; role: string }) => {
      if (payload.role !== 'operator') return
      void runMacroRef.current({
        id: -1, projectId: activeProjectId || 1, name: 'Remote action',
        actions: [{ type: payload.action }], createdAt: '', updatedAt: '',
      })
    })
  }, [isOutput])

  React.useEffect(() => {
    if (isOutput || !window.worship?.devices?.restoreOscInput) return
    void window.worship.devices.restoreOscInput().then(({ status }: { status?: { error?: string } }) => {
      if (status?.error) console.warn('Saved OSC input listener could not start:', status.error)
    }).catch((error: unknown) => console.warn('Saved OSC input configuration could not be loaded:', error))
  }, [isOutput])

  const addCurrentPlaylistCue = async () => {
    if (!activePlaylistId || !activeProjectId) return
    const activePlaylist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    try {
      if (activePlaylist?.legacyScheduleId != null) {
        await dbService.schedule.addItem('Song', 'New Item', activePlaylist.legacyScheduleId)
      } else {
        await presentationService.createCue({ playlistId: activePlaylistId, type: 'other', title: 'New Item', content: { text: 'New Item' } })
      }
      await loadProjectWorkspace(activeProjectId, activePlaylistId)
      notify('Service item added', 'The playlist has been updated', 'success')
    } catch (error) {
      notify('Service item could not be added', String(error), 'warn')
    }
  }

  const queueSelectedSong = async () => {
    if (!selectedSong || !activePlaylistId || !activeProjectId) return
    const activePlaylist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    const content = {
      text: selectedSong.sections[0]?.text || selectedSong.title,
      songId: selectedSong.id,
      sectionIds: selectedSong.sections.map((section) => section.id),
      sections: selectedSong.sections.map((section) => ({ id: section.id, type: section.type, text: section.text })),
    }
    try {
      let cue: ShowCue | undefined
      if (activePlaylist?.legacyScheduleId != null) {
        const legacyItem = await dbService.schedule.addItem('song', selectedSong.title, activePlaylist.legacyScheduleId)
        const updatedWorkspace = await loadProjectWorkspace(activeProjectId, activePlaylistId)
        cue = updatedWorkspace.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacyItem.id)
      } else {
        cue = await presentationService.createCue({ playlistId: activePlaylistId, type: 'song', title: selectedSong.title, sourceId: selectedSong.id, content })
      }
      if (cue) await presentationService.updateCue({ id: cue.id, type: 'song', title: selectedSong.title, sourceId: selectedSong.id, content })
      if (cue && selectedSong.sections.length) {
        try {
          const generatedScenes: PresentationScene[] = []
          const sectionSlideCounts: number[] = []
          selectedSong.sections.forEach((section, sectionIndex) => {
            const slideTexts = splitPresentationText(section.text)
            sectionSlideCounts.push(slideTexts.length)
            slideTexts.forEach((text, slideIndex) => {
              const label = `${section.type || `Section ${sectionIndex + 1}`}${slideTexts.length > 1 ? ` ${slideIndex + 1}` : ''}`
              generatedScenes.push(createGeneratedTextScene({
                projectId: activeProjectId,
                cueId: cue.id,
                title: `${selectedSong.title} — ${label}`,
                text,
                theme: theme as unknown as Record<string, unknown>,
                order: generatedScenes.length + 1,
                kind: 'song',
                sectionId: section.id,
                slideIndex: slideIndex + 1,
              }))
            })
          })
          if (generatedScenes.length) {
            const savedScenes = await presentationService.saveSceneSet(generatedScenes)
            let sceneIndex = 0
            const generatedSections = content.sections.map((section, sectionIndex) => {
              const count = sectionSlideCounts[sectionIndex] || 0
              const slides = savedScenes.slice(sceneIndex, sceneIndex + count).map((scene) => ({ id: scene.id!, title: scene.title }))
              sceneIndex += count
              return { ...section, slides }
            })
            await presentationService.updateCue({ id: cue.id, content: { ...content, sections: generatedSections } })
          }
        } catch (error) {
          notify('Song queued without generated slides', String(error), 'warn')
        }
      }
      await loadProjectWorkspace(activeProjectId, activePlaylistId)
      notify('Song queued', `${selectedSong.title} · ${selectedSong.sections.length} arrangement sections`, 'success')
    } catch (error) {
      notify('Song could not be queued', String(error), 'warn')
    }
  }

  const queueMediaAsset = async (asset: MediaAsset, playback?: MediaPlaybackSettings) => {
    if (!activePlaylistId || !activeProjectId) {
      notify('Select a project playlist first', 'Media can be queued after choosing a project', 'warn')
      return
    }
    const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    const content = { text: asset.name || presentationAssetName(asset.path), mediaPath: asset.path, mediaType: asset.type, assetId: asset.id, mediaPlayback: playback }
    let cue: ShowCue | undefined
    if (playlist?.legacyScheduleId != null) {
      const legacy = await dbService.schedule.addItem(asset.type, asset.name || asset.path, playlist.legacyScheduleId)
      const updated = await loadProjectWorkspace(activeProjectId, activePlaylistId)
      cue = updated.playlists.find((item) => item.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacy.id)
    } else {
      cue = await presentationService.createCue({ playlistId: activePlaylistId, type: asset.type, title: asset.name || 'Media', content })
    }
    if (cue) await presentationService.updateCue({ id: cue.id, type: asset.type, title: asset.name || 'Media', content })
    await loadProjectWorkspace(activeProjectId, activePlaylistId)
  }

  const queueScripture = async (cueInput: { title: string; text: string; reference: string; translation?: string }) => {
    if (!activePlaylistId || !activeProjectId) {
      notify('Select a project playlist first', 'Scripture can be queued after choosing a project', 'warn')
      return
    }
    const playlist = projectWorkspace?.playlists.find((item) => item.id === activePlaylistId)
    const content = { text: cueInput.text, reference: cueInput.reference, ...(cueInput.translation ? { translation: cueInput.translation } : {}) }
    let cue: ShowCue | undefined
    if (playlist?.legacyScheduleId != null) {
      const legacy = await dbService.schedule.addItem('scripture', cueInput.title, playlist.legacyScheduleId)
      const updated = await loadProjectWorkspace(activeProjectId, activePlaylistId)
      cue = updated.playlists.find((item) => item.id === activePlaylistId)?.cues.find((item) => item.legacyScheduleItemId === legacy.id)
    } else {
      cue = await presentationService.createCue({ playlistId: activePlaylistId, type: 'scripture', title: cueInput.title, content })
    }
    if (cue) await presentationService.updateCue({ id: cue.id, type: 'scripture', title: cueInput.title, content })
    if (cue) {
      try {
        const escapedReference = cueInput.reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const bodyText = cueInput.text.replace(new RegExp(`^\\s*${escapedReference}\\s*(?:[-:]\\s*)?`, 'i'), '')
        const slideTexts = splitPresentationText(bodyText || cueInput.text)
        const scenes = slideTexts.map((text, index) => createGeneratedTextScene({
          projectId: activeProjectId,
          cueId: cue!.id,
          title: `${cueInput.title}${slideTexts.length > 1 ? ` · ${index + 1}/${slideTexts.length}` : ''}`,
          text,
          theme: theme as unknown as Record<string, unknown>,
          order: index + 1,
          kind: 'scripture',
          reference: cueInput.reference,
          slideIndex: index + 1,
        }))
        if (scenes.length) {
          const savedScenes = await presentationService.saveSceneSet(scenes)
          const scriptureSection = {
            id: 0,
            type: cueInput.reference,
            text: cueInput.text,
            slides: savedScenes.map((scene) => ({ id: scene.id!, title: scene.title })),
          }
          await presentationService.updateCue({ id: cue.id, content: { ...content, sections: [scriptureSection] } })
        }
      } catch (error) {
        notify('Scripture queued without generated slides', String(error), 'warn')
      }
    }
    await loadProjectWorkspace(activeProjectId, activePlaylistId)
  }

  const moveCurrentPlaylistCue = async (from: number, to: number) => {
    if (!activePlaylistId || !activeProjectId || !projectWorkspace) return
    const activePlaylist = projectWorkspace.playlists.find((item) => item.id === activePlaylistId)
    if (!activePlaylist) return
    const cues = activePlaylist.cues.slice()
    const [moved] = cues.splice(from, 1)
    if (!moved) return
    cues.splice(to, 0, moved)
    try {
      await presentationService.moveCues(activePlaylist.id, cues.map((cue) => cue.id))
      const legacyIds = cues.map((cue) => cue.legacyScheduleItemId)
      if (activePlaylist.legacyScheduleId != null && legacyIds.every((id): id is number => typeof id === 'number')) {
        await dbService.schedule.moveItems(legacyIds, activePlaylist.legacyScheduleId)
      }
      await loadProjectWorkspace(activeProjectId, activePlaylist.id)
      notify('Playlist reordered', 'Cue order saved', 'info')
    } catch (error) {
      notify('Playlist could not be reordered', String(error), 'warn')
    }
  }

  const saveCueActions = async (cueId: number, actions: Array<Record<string, unknown>>) => {
    if (!activeProjectId) return
    try { const normalized = normalizeCueActions(actions); await presentationService.updateCue({ id: cueId, actions: normalized }); setProjectWorkspace((current) => current ? { ...current, playlists: current.playlists.map((playlist) => ({ ...playlist, cues: playlist.cues.map((cue) => cue.id === cueId ? { ...cue, actions: normalized } : cue) })) } : current); notify('Cue actions saved', 'Actions run when this cue is triggered', 'success') }
    catch (error) { notify('Cue actions could not be saved', String(error), 'warn') }
  }

  const setCueAutoAdvance = async (cueId: number, currentSeconds: number) => {
    if (activeProjectId == null || !activePlaylistId || !projectWorkspace) return
    const playlist = projectWorkspace.playlists.find((item) => item.id === activePlaylistId)
    const cue = playlist?.cues.find((item) => item.id === cueId)
    if (!playlist || !cue) return
    const value = await showDialog({
      type: 'prompt',
      title: `Auto-advance · ${cue.title}`,
      message: 'Enter seconds after this cue goes live before the next cue is taken live. Leave blank to turn autoplay off. Range: 1–3600 seconds.',
      defaultValue: currentSeconds > 0 ? String(currentSeconds) : '',
      confirmLabel: 'Save',
    })
    if (typeof value !== 'string') return
    const trimmed = value.trim()
    const seconds = trimmed ? Number(trimmed) : 0
    if (trimmed && (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 3600)) {
      notify('Invalid autoplay delay', 'Enter a whole number from 1 to 3600 seconds, or leave it blank to disable.', 'warn')
      return
    }
    const content = { ...cue.content }
    if (seconds > 0) content.autoAdvanceSeconds = seconds
    else delete content.autoAdvanceSeconds
    try {
      await presentationService.updateCue({ id: cue.id, content })
      const updatedCue = { ...cue, content }
      const updatedPlaylist = { ...playlist, cues: playlist.cues.map((item) => item.id === cue.id ? updatedCue : item) }
      setProjectWorkspace((current) => current?.project.id === activeProjectId ? {
        ...current,
        playlists: current.playlists.map((item) => item.id === updatedPlaylist.id ? updatedPlaylist : item),
      } : current)
      if (activeProjectIdRef.current === activeProjectId && activePlaylistIdRef.current === updatedPlaylist.id) {
        useStore.setState({ schedule: updatedPlaylist.cues.map((item) => ({
          id: item.id,
          cueId: item.id,
          type: item.type,
          content: typeof item.content.text === 'string' ? item.content.text : item.title,
          autoAdvanceSeconds: cueAutoAdvanceSeconds(item),
        })) })
      }
      notify(seconds > 0 ? 'Autoplay delay saved' : 'Autoplay disabled', seconds > 0 ? `Next cue goes live after ${seconds} seconds.` : cue.title, 'success')
    } catch (error) {
      notify('Autoplay setting could not be saved', String(error), 'warn')
    }
  }

  const sendMediaToPreview = (asset: MediaAsset, playback?: MediaPlaybackSettings) => {
    const title = asset.name || presentationAssetName(asset.path)
    const scene = createMediaScene({
      projectId: activeProjectId || 0,
      title,
      path: asset.path,
      mediaType: asset.type,
      theme: theme as unknown as Record<string, unknown>,
      playback,
    })
    setPreviewScene(scene); previewSceneRef.current = scene
    setPreviewCueId(null); previewCueIdRef.current = null
    setCurrentSlide(scene.title); currentSlideRef.current = scene.title
    notify('Media to preview', asset.name || 'Preview media changed', 'info')
  }

  const sendMediaToLive = (asset: MediaAsset, playback?: MediaPlaybackSettings) => {
    if (presentationPaused) { notify('Presentation paused', 'Resume before sending media live', 'warn'); return false }
    const title = asset.name || presentationAssetName(asset.path)
    const scene = createMediaScene({
      projectId: activeProjectId || 0,
      title,
      path: asset.path,
      mediaType: asset.type,
      theme: theme as unknown as Record<string, unknown>,
      playback,
    })
    void dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current); liveRevisionRef.current += 1
    setPreviewScene(scene); previewSceneRef.current = scene
    setLiveScene(scene); liveSceneRef.current = scene
    setPreviewCueId(null); previewCueIdRef.current = null
    setLiveCueId(null); liveCueIdRef.current = null
    setCurrentSlide(scene.title); currentSlideRef.current = scene.title
    setLiveSlide(scene.title); liveSlideRef.current = scene.title
    sendLiveState(scene.title, scene, null)
    setIsOnAir(true)
    notify('Media sent live', asset.name || 'Live outputs updated', 'success')
    return true
  }

  const addBackgroundAssets = async () => {
    try {
      if (!window.worship?.dialog?.openFiles) {
        const files = await pickBrowserMedia(); if (!files.length) return
        const assets = await browserMedia.importFiles(files); await refreshMediaAssets()
        if (assets[0]) setTheme({ ...theme, backgroundImage: assets[0].path, backgroundType: assets[0].type as 'image' | 'video', gradient: '' })
        notify('Backgrounds added', `${assets.length} background${assets.length === 1 ? '' : 's'} ready to use`, 'success'); return
      }
      const filePaths: string[] = await window.worship.dialog.openFiles({
        title: 'Add Backgrounds',
        filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi'] }],
        multiSelections: true,
      })
      if (!filePaths.length) return

      for (const filePath of filePaths) {
        const fileName = presentationAssetName(filePath)
        await dbService.media.createAsset(filePath, presentationMediaType(filePath) || 'image', fileName, null, null)
      }
      await refreshMediaAssets()
      setTheme({ ...theme, backgroundImage: filePaths[0], backgroundType: presentationMediaType(filePaths[0]), gradient: '' })
      notify('Backgrounds added', `${filePaths.length} background${filePaths.length === 1 ? '' : 's'} ready to use`, 'success')
    } catch (error) {
      console.error('Failed to add background images:', error)
      notify('Background import failed', error instanceof Error ? error.message : 'Could not add the selected images', 'warn')
    }
  }

  const pickLogoFile = async () => {
    try {
      if (!window.worship?.dialog?.openFiles) { const files = await pickBrowserMedia('image/*', false); if (!files.length) return; const [asset] = await browserMedia.importFiles(files); if (asset) setLogoImage(asset.path); return }
      const files: string[] = await window.worship.dialog.openFiles({
        title: 'Select Logo Image',
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'] }],
      })
      if (files[0]) setLogoImage(files[0])
    } catch (error) { notify('Logo import failed', error instanceof Error ? error.message : 'Could not select the logo', 'warn') }
  }

  // ── Command palette commands ───────────────────────────────────────────────

  const contentSearchCommands: Command[] = [
    ...(projectWorkspace?.playlists || []).flatMap((playlist) => playlist.cues.map((cue) => {
      const cueText = String(cue.content.text || '')
      const cueSections = Array.isArray(cue.content.sections)
        ? cue.content.sections.map((section: any) => typeof section === 'string' ? section : String(section?.text || '')).join(' ')
        : ''
      const searchText = [cue.title, cue.type, cue.notes, cueText, String(cue.content.reference || ''), cueSections].map(richTextToPlainText).join(' ')
      return {
        id: `search-cue-${cue.id}`,
        label: `Preview ${cue.title}`,
        description: `${playlist.name} · ${cue.type} · ${richTextToPlainText(cueText).slice(0, 100)}`,
        category: 'Show Cues',
        keywords: [searchText],
        searchOnly: true,
        action: async () => {
          if (activePlaylistId !== playlist.id) await changePlaylist(playlist.id)
          setWorkspace('console')
          await selectCueForPreview(cue, cueText || cue.title)
        },
      }
    })),
    ...songs.map((song: any) => ({
      id: `search-song-${song.id}`,
      label: `Song ${song.title}`,
      description: `${song.artist || 'Song library'} · ${song.sections?.length || 0} sections`,
      category: 'Songs',
      keywords: [(song.sections || []).map((section: any) => richTextToPlainText(String(section.text || ''))).join(' ')],
      searchOnly: true,
      action: () => { setSelectedSongId(song.id); setWorkspace('editor') },
    })),
    ...mediaAssets.map((asset: any) => ({
      id: `search-media-${asset.id}`,
      label: `Preview ${asset.name || presentationAssetName(asset.path)}`,
      description: `${asset.type} · ${asset.path}`,
      category: 'Media',
      keywords: [asset.path, ...(Array.isArray(asset.tags) ? asset.tags : [])],
      searchOnly: true,
      action: () => { sendMediaToPreview(asset); setWorkspace('console') },
    })),
  ]

  const paletteCommands: Command[] = [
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
    { id: 'add-song', label: 'Add New Song', icon: '➕', category: 'Library', action: async () => { const id = await addSong(); if (id) setSelectedSongId(id); setWorkspace('editor') } },
    { id: 'import-songs', label: 'Import Songs', icon: '📥', category: 'Library', action: importSongs },
    { id: 'add-section', label: 'Add Section to Song', icon: '➕', category: 'Editor', action: () => selectedSong && addSongSection(selectedSong.id) },
    { id: 'save-section', label: 'Save Section Edits', icon: '💾', category: 'Editor', action: saveSectionEdits },
    { id: 'undo', label: 'Undo', icon: '↩', category: 'Editor', keywords: ['undo', 'back'], action: undo },
    { id: 'redo', label: 'Redo', icon: '↪', category: 'Editor', action: redo },
    { id: 'toggle-ndi', label: ndiEnabled ? 'Disable NDI' : 'Enable NDI', icon: '📡', category: 'Settings', action: toggleNdi },
    { id: 'sync-connect', label: syncConnected ? 'Disconnect Sync' : 'Connect Sync', icon: '🔗', category: 'Settings', action: syncConnected ? disconnectSync : connectSync },
    ...contentSearchCommands,
  ]

  // ── Command bar ─────────────────────────────────────────────────────────────

  const renderRibbon = () => ribbonCollapsed ? (
    <header className="ribbon-compact">
      <strong>{PAGE_META[workspace].title}</strong>
      <span>{isOnAir ? 'ON AIR' : 'STANDBY'}</span>
      {reactiveAudioActive && <button className="topbar-mic" onClick={() => setWorkspace('console')} title="Audio-reactive input is active; open Console to stop it"><AppIcon name="mic" size={13} /> AUDIO INPUT ON</button>}
      <button className="soft-button" onClick={() => setRibbonCollapsed(false)} aria-expanded={false}>Show workspace tools</button>
      <button className="live-button" onClick={goLive}>Send Live</button>
    </header>
  ) : (
    <header className="topbar ribbon">
      <div className="ribbon-row ribbon-main">
        <button className="panel-collapse ribbon-collapse" onClick={() => setRibbonCollapsed(true)} aria-expanded={true} title="Collapse workspace tools">Collapse tools</button>
        <div className="topbar-context">
          <span className="topbar-eyebrow">WORSHIP PRESENTER / WORKSPACE</span>
          <div className="screen-title">
            <strong>{PAGE_META[workspace].title}</strong>
            <small>{PAGE_META[workspace].subtitle}</small>
          </div>
        </div>
        <div className="topbar-center-status">
          <span className={`topbar-live-state ${isOnAir ? 'on-air' : ''}`}>
            <span className="topbar-live-dot" />
            {isOnAir ? 'ON AIR' : 'STANDBY'}
          </span>
          <span className="topbar-output-summary">
            <span className={`connected-dot ${activeOutputWindows.length ? '' : 'offline'}`} />
            {activeOutputWindows.length ? `${activeOutputWindows.length} output${activeOutputWindows.length === 1 ? '' : 's'} connected` : 'No output windows'}
          </span>
          {(speechState === 'listening' || speechState === 'reconnecting') && <button className="topbar-mic" onClick={() => setWorkspace('live-scripture')} title="Microphone is listening"><AppIcon name="mic" size={13} /> MIC ON</button>}
          {reactiveAudioActive && <button className="topbar-mic" onClick={() => setWorkspace('console')} title="Audio-reactive input is active; open Console to stop it"><AppIcon name="mic" size={13} /> AUDIO INPUT ON</button>}
        </div>
        <div className="topbar-actions">
          <button className="palette-trigger" onClick={() => setShowPalette(true)} title="Command Palette (Ctrl+K)">
            <span>Search</span><kbd>Ctrl K</kbd>
          </button>
          <button className="action-button dark" onClick={onBlack} title="Black screen">
            <AppIcon name="black" size={14} /> BLACK
          </button>
          <button className="action-button" onClick={onLogo} title="Logo mode">
            <AppIcon name="logo" size={14} /> LOGO
          </button>
          <button className="action-button" onClick={onClear} title="Clear output override">
            <AppIcon name="clear" size={14} /> CLEAR
          </button>
          <button className="action-button live" onClick={goLive} title="Send preview live">
            <AppIcon name="send" size={14} /> SEND LIVE
          </button>
        </div>
      </div>
      <div className="ribbon-row ribbon-tools">
        <span className="command-bar-label"><AppIcon name="spark" size={13} /> Operator controls</span>
        <label className="ribbon-control project-select-control">
          <span>Project</span>
          <select value={activeProjectId ?? ''} onChange={(event) => { void changeProject(Number(event.target.value)) }} disabled={!showProjects.length} aria-label="Active project">
            {showProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label className="ribbon-control project-select-control">
          <span>Playlist</span>
          <select value={activePlaylistId ?? ''} onChange={(event) => { void changePlaylist(Number(event.target.value)) }} disabled={!projectWorkspace?.playlists.length} aria-label="Active playlist">
            {(projectWorkspace?.playlists || []).map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}
          </select>
        </label>
        <button className="soft-button project-create-button" onClick={() => { void createShowProject() }}>New Project</button>
        <button className="soft-button project-create-button" onClick={() => { void createShowPlaylist() }} disabled={activeProjectId == null}>New Playlist</button>
        {(workspace === 'console' || workspace === 'editor') && (
          <>
            <label className="ribbon-control">
              <span>Left Pane</span>
              <input
                type="range" min={240} max={480}
                value={workspace === 'console' ? paneSizes.consoleLeft : paneSizes.editorLeft}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setPaneSizes((prev) => ({
                    ...prev,
                    ...(workspace === 'console' ? { consoleLeft: value } : { editorLeft: value }),
                  }))
                }}
              />
            </label>
            {workspace === 'console' && (
              <label className="ribbon-control">
                <span>Output Area</span>
                <input type="range" min={150} max={340} value={paneSizes.consoleBottom}
                  onChange={(event) => setPaneSizes((prev) => ({ ...prev, consoleBottom: Number(event.target.value) }))} />
              </label>
            )}
            {workspace === 'editor' && (
              <label className="ribbon-control">
                <span>Inspector Pane</span>
                <input type="range" min={260} max={460} value={paneSizes.editorRight}
                  onChange={(event) => setPaneSizes((prev) => ({ ...prev, editorRight: Number(event.target.value) }))} />
              </label>
            )}
          </>
        )}
        {workspace === 'editor' && (
          <>
            <button className="soft-button" onClick={() => selectedSong && addSongSection(selectedSong.id)}>Add Section</button>
            <button className="soft-button" onClick={saveSectionEdits}>Save Section</button>
          </>
        )}
        {workspace === 'scenes' && (
          <>
            <span className="ribbon-note">Drag or resize elements. Save reusable layouts as templates.</span>
            <button className="soft-button" onClick={() => { void exportActiveProject() }} disabled={!activeProjectId}>Export Project Bundle</button>
            <button className="soft-button" onClick={() => { void exportActiveProjectText() }} disabled={!activeProjectId}>Export Text Rundown</button>
            <button className="soft-button" onClick={() => { void exportActiveProjectPdf() }} disabled={!activeProjectId}>Export PDF Rundown</button>
            <button className="soft-button" onClick={() => { void exportActiveProjectSlidesPdf() }} disabled={!activeProjectId}>Export Slide PDF</button>
            <button className="soft-button" onClick={() => { void importProject() }}>Import Project Bundle</button>
          </>
        )}
        {workspace === 'automation' && (
          <span className="ribbon-note">Macros run saved actions in order and are stored with the active project.</span>
        )}
        {workspace === 'media' && (
          <span className="ribbon-note">Tip: click asset for inspector, double-click to preview, then push live when ready.</span>
        )}
      </div>
    </header>
  )

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="app-sidebar">
        <button className="sidebar-toggle" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}>{sidebarCollapsed ? '»' : '« Collapse'}</button>
        <div className="brand-block">
          <div className="brand-lockup">
            <span className="brand-mark"><AppIcon name="spark" size={18} strokeWidth={2.2} /></span>
            <div>
              <h1>Worship Presenter</h1>
              <p>Present <span>•</span> Worship <span>•</span> Inspire</p>
            </div>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Primary navigation">
          {['Live', 'Create', 'Manage'].map((group) => <div className="sidebar-nav-group" key={group}>
            <button className="sidebar-section-label nav-group-toggle" aria-expanded={!collapsedNavGroups.includes(group)} onClick={() => setCollapsedNavGroups((groups) => groups.includes(group) ? groups.filter((item) => item !== group) : [...groups, group])}>{group} {collapsedNavGroups.includes(group) ? '▸' : '▾'}</button>
            {(sidebarCollapsed || !collapsedNavGroups.includes(group)) && NAV_ITEMS.filter((item) => item.group === group).map((item) => <button key={item.id} className={`nav-button ${workspace === item.id ? 'active' : ''}`} aria-label={item.label} title={item.label} onClick={() => setWorkspace(item.id)} aria-current={workspace === item.id ? 'page' : undefined}>
              <span className="nav-icon"><AppIcon name={item.icon} size={17} /></span><span>{item.label}</span>
            </button>)}
          </div>)}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-section-label">SUPPORT</div>
          <button className={`nav-button ${workspace === 'help' ? 'active' : ''}`} aria-label="Help & shortcuts" title="Help & shortcuts" onClick={() => setWorkspace('help')} aria-current={workspace === 'help' ? 'page' : undefined}>
            <span className="nav-icon"><AppIcon name="help" size={17} /></span>
            <span>Help &amp; shortcuts</span>
          </button>
          <div className="sidebar-operator-card">
            <span className="operator-avatar">WP</span>
            <span className="operator-copy"><strong>Operator</strong><small>{isOnAir ? 'Live session' : 'Ready to present'}</small></span>
            <span className={`operator-status ${isOnAir ? 'live' : ''}`} />
          </div>
          <button className="live-button sidebar-go-live" onClick={goLive}>
            <AppIcon name="send" size={15} /> Go Live
          </button>
        </div>
      </aside>

      <div className="app-main">
        {renderRibbon()}

        <main className="workspace">
          {workspace === 'console' && (
            <ConsoleWorkspace
              schedule={schedule}
              theme={theme}
              currentSlide={currentSlide}
              liveSlide={liveSlide}
              previewScene={previewScene}
              liveScene={liveScene}
              arrangement={arrangement}
              outputConfigs={outputConfigs}
              paneSizes={paneSizes}
              outputStates={outputStates}
              lockedOutputIds={lockedOutputIds}
              looks={looks}
              activeOutputWindows={activeOutputWindows}
              videoPreloadByCue={videoPreloadByCue}
              dragIndex={dragIndex}
              onDragStart={setDragIndex}
              onDrop={(idx) => { if (dragIndex != null) void moveCurrentPlaylistCue(dragIndex, idx); setDragIndex(null) }}
              onScheduleItemClick={(content, cueId) => { void selectScheduleCue(content, cueId) }}
              onSetCueAutoAdvance={(cueId, seconds) => { void setCueAutoAdvance(cueId, seconds) }}
              onArrangementSectionSelect={selectArrangementSection}
              onAddScheduleItem={() => { void addCurrentPlaylistCue() }}
              onQueueSong={() => { void queueSelectedSong() }}
              onGoToEditor={() => setWorkspace('editor')}
              isOnAir={isOnAir}
              presentationPaused={presentationPaused}
              onGoLive={goLive}
              onClear={onClear}
              onLogo={onLogo}
              onBlack={onBlack}
              onFadeToBlack={onFadeToBlack}
              onTogglePause={togglePresentationPause}
              onEndLive={endLive}
              onStageMessage={() => { void sendStageMessage() }}
              onStartStageTimer={() => { void startStageTimer() }}
              onStopStageTimer={stopStageTimer}
              onToggleOutputLock={toggleOutputLock}
              productionOverlays={productionOverlays}
              mediaAssets={mediaAssets}
              onPublishOverlay={updateProductionOverlay}
              onClearProductionOverlays={clearProductionOverlays}
              onQuickEdit={applyQuickEdit}
              previewCue={previewCue}
              macros={projectMacros}
              onSaveCueActions={(cueId, actions) => { void saveCueActions(cueId, actions) }}
            />
          )}

          {workspace === 'library' && (
            <LibraryWorkspace
              songs={songs}
              filteredSongs={filteredSongs}
              selectedSongId={selectedSongId}
              mediaAssets={mediaAssets}
              bibleCount={bibleCount}
              isOnAir={isOnAir}
              liveMediaPath={liveMediaPath}
              songSearchQuery={songSearchQuery}
              librarySort={librarySort}
              libraryViewMode={libraryViewMode}
              onSearchChange={setSongSearchQuery}
              onSortChange={setLibrarySort}
              onViewModeChange={setLibraryViewMode}
              onSelectSong={(id) => { setSelectedSongId(id); setWorkspace('editor') }}
              onAddSong={async () => { const id = await addSong(); if (id) setSelectedSongId(id); setWorkspace('editor') }}
              onImportSongs={importSongs}
              onImportMedia={importMedia}
              onOpenMediaWorkspace={() => setWorkspace('media')}
              onRenameSong={async (song) => {
                const next = await showDialog({ type: 'prompt', title: 'Rename Song', defaultValue: song.title, confirmLabel: 'Rename' })
                if (typeof next === 'string' && next.trim()) {
                  updateSongTitle(song.id, next.trim())
                  if (song.id === selectedSongId) setSongTitleDraft(next.trim())
                  notify('Song renamed', next.trim(), 'success')
                }
              }}
              onDeleteSong={async (song) => {
                const confirmed = await showDialog({
                  type: 'confirm', tone: 'danger',
                  title: `Delete "${song.title}"?`,
                  message: 'This will permanently delete the song and all its sections.',
                  confirmLabel: 'Delete',
                })
                if (confirmed) { await deleteSong(song.id); notify('Song deleted', song.title, 'warn') }
              }}
            />
          )}

          {workspace === 'editor' && (
            <EditorWorkspace
              songs={filteredSongs}
              songSearchQuery={songSearchQuery}
              onSongSearchChange={setSongSearchQuery}
              onSelectSong={(id) => { setSelectedSongId(id); setSelectedSectionId(null); setPreviewCueId(null) }}
              onAddSong={async () => { const id = await addSong(); if (id) { setSelectedSongId(id); setSelectedSectionId(null) } }}
              previewText={editorPreviewText}
              liveScene={liveScene}
              liveSlide={liveSlide}
              selectedSong={selectedSong}
              selectedSectionId={selectedSectionId}
              currentSlide={currentSlide}
              theme={theme}
              editorText={editorText}
              editorType={editorType}
              showChords={showChords}
              transposeSteps={transposeSteps}
              undoStack={undoStack}
              redoStack={redoStack}
              songTitleDraft={songTitleDraft}
              gradientStart={gradientStart}
              gradientEnd={gradientEnd}
              bgManagerTab={bgManagerTab}
              editorDragIndex={editorDragIndex}
              paneSizes={paneSizes}
              mediaAssets={mediaAssets}
              onEditorTextChange={setEditorText}
              onEditorTypeChange={setEditorType}
              onSongTitleDraftChange={setSongTitleDraft}
              onCommitSongTitle={commitSongTitle}
              onPickSection={pickSection}
              onAddSection={() => selectedSong && addSongSection(selectedSong.id)}
              onDeleteSection={async (sectionId) => {
                const confirmed = await showDialog({
                  type: 'confirm', tone: 'danger',
                  title: 'Delete Section?',
                  message: 'This will permanently remove this slide section.',
                  confirmLabel: 'Delete',
                })
                if (confirmed && selectedSong) await deleteSongSection(selectedSong.id, sectionId)
              }}
              onMoveSongSection={(from, to) => selectedSong && moveSongSection(selectedSong.id, from, to)}
              onSetEditorDragIndex={setEditorDragIndex}
              onSetTransposeSteps={(fn) => setTransposeSteps(fn)}
              onSetShowChords={(fn) => setShowChords(fn)}
              onSetTheme={setTheme}
              onSetBgManagerTab={setBgManagerTab}
              onSetGradientStart={setGradientStart}
              onSetGradientEnd={setGradientEnd}
              onPickBackground={(asset) => {
                setTheme({ ...theme, backgroundImage: asset.path, backgroundType: presentationMediaType(asset.path, asset.type), gradient: '' })
                notify('Background selected', asset.name || 'Editor background updated', 'success')
              }}
              onAddBackground={addBackgroundAssets}
              onSaveSectionEdits={saveSectionEdits}
              onGoLive={sendEditorSectionLive}
              isOnAir={isOnAir}
              onApplyToCurrentServiceItem={applyEditorToCurrentServiceItem}
              onSaveTemplate={async () => {
                const name = await showDialog({ type: 'prompt', title: 'Save Template', defaultValue: 'My Template', confirmLabel: 'Save' })
                if (typeof name !== 'string' || !name.trim()) return
                try {
                  await saveTemplate(name.trim())
                  const templates = await dbService.themes.getAll().catch(() => [])
                  if (templates.length) setSavedThemes(templates)
                  notify('Template saved', name.trim(), 'success')
                } catch (error) { notify('Could not save template', error instanceof Error ? error.message : String(error), 'warn') }
              }}
              onUndo={undo}
              onRedo={redo}
              stripChordMarkup={stripChordMarkup}
              onNotify={notify}
            />
          )}

          {workspace === 'scenes' && (
            <SceneDesigner
              projectId={activeProjectId}
              cues={projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues || []}
              onPreview={(scene) => { previewSelectionRef.current += 1; previewSceneRef.current = scene; previewCueIdRef.current = scene.cueId ?? null; currentSlideRef.current = scene.title; setPreviewScene(scene); setPreviewCueId(scene.cueId ?? null); setCurrentSlide(scene.title); dispatchTrigger('preview', scene, scene.cueId); notify('Slide sent to preview', scene.title, 'info') }}
              onSendLive={async (scene) => { if (presentationPaused) { notify('Presentation paused', 'Resume before sending this slide live', 'warn'); return false } if (liveTransitionRef.current) return false; setPreviewScene(scene); previewSceneRef.current = scene; setPreviewCueId(scene.cueId ?? null); previewCueIdRef.current = scene.cueId ?? null; setCurrentSlide(scene.title); currentSlideRef.current = scene.title; liveTransitionRef.current = true; await dispatchTrigger('end', liveSceneRef.current, liveCueIdRef.current); liveTransitionRef.current = false; liveRevisionRef.current += 1; liveSceneRef.current = scene; liveCueIdRef.current = scene.cueId ?? null; liveSlideRef.current = scene.title; setLiveScene(scene); setLiveCueId(scene.cueId ?? null); setLiveSlide(scene.title); sendLiveState(scene.title, scene, scene.cueId ?? null); void dispatchTrigger('live', scene, scene.cueId); setIsOnAir(true); notify('Slide sent live', scene.title, 'success'); return true }}
            />
          )}

          {workspace === 'automation' && (
            <AutomationWorkspace
              projectId={activeProjectId}
              cues={projectWorkspace?.playlists.find((playlist) => playlist.id === activePlaylistId)?.cues || []}
              onRun={runMacro}
              onTimerChange={onSavedTimerChange}
            />
          )}

          {workspace === 'scripture' && <BiblePicker onQueueScripture={queueScripture} onOpenLiveScripture={() => setWorkspace('live-scripture')} onPreviewVerse={(verse, translation) => previewDetectedScripture({ reference: verse.reference || `${verse.book} ${verse.chapter}:${verse.verse}`, book: verse.book, chapter: verse.chapter, verse: verse.verse, endVerse: verse.endVerse, text: verse.text, kind: 'reference', confidence: 1, matchedWords: 0 }, translation)} onSendVerse={(verse, translation) => presentDetectedScripture({ reference: verse.reference || `${verse.book} ${verse.chapter}:${verse.verse}`, book: verse.book, chapter: verse.chapter, verse: verse.verse, endVerse: verse.endVerse, text: verse.text, kind: 'reference', confidence: 1, matchedWords: 0 }, translation)} />}

          <div className="live-workspace-host" hidden={workspace !== 'live-scripture'}>
            <LiveScriptureWorkspace projectId={activeProjectId} presentationPaused={presentationPaused} onPreview={previewDetectedScripture} onPresent={presentDetectedScripture} onStatusChange={setSpeechState} onNotify={notify} onQueue={async (match, translation) => { try { await queueScripture({ title: match.reference, text: match.text, reference: match.reference, translation }); notify('Scripture queued', `${match.reference} · ${translation}`, 'success') } catch (error) { notify('Could not queue scripture', String(error), 'warn') } }} />
          </div>

          {workspace === 'media' && (
            <MediaLibrary
              mediaType={mediaType}
              onMediaSelect={() => undefined}
              onSendToPreview={sendMediaToPreview}
              onSendToLive={sendMediaToLive}
              onQueueAsset={queueMediaAsset}
              onMediaAssetsChanged={refreshMediaAssets}
              onNotify={notify}
            />
          )}

          {workspace === 'settings' && (
            <SettingsWorkspace
              theme={theme}
              outputConfigs={outputConfigs}
              looks={looks}
              stageLayout={stageLayouts[3] || DEFAULT_STAGE_LAYOUT}
              onUpdateStageLayout={updateStageLayout}
              remoteStatus={remoteStatus}
              onEnableRemote={(args) => { void enableRemote(args) }}
              onDisableRemote={() => { void disableRemote() }}
              sceneLayerNames={Array.from(new Set([...(previewScene?.layers || []), ...(liveScene?.layers || [])].map((layer) => layer.name)))}
              ndiEnabled={ndiEnabled}
              ndiAvailable={ndiAvailable}
              ndiReason={ndiReason}
              syncConnected={syncConnected}
              syncUrl={syncUrl}
              aspectRatio={aspectRatio}
              overscanPercent={overscanPercent}
              outputResolution={outputResolution}
              outputHardware={outputHardware}
              activeOutputId={activeOutputId}
              themePresets={[...savedThemes.filter((item) => item.name !== 'Default'), ...THEME_PRESETS.filter((preset) => !savedThemes.some((saved) => saved.name === preset.name))]}
              logoImage={logoImage}
              displays={displays}
              appVersion={appVersion}
              activeOutputWindows={activeOutputWindows}
              shortcutProfileState={shortcutProfileState}
              onSetActiveShortcutProfile={setActiveShortcutProfile}
              onCreateShortcutProfile={createShortcutProfile}
              onRenameActiveShortcutProfile={renameActiveShortcutProfile}
              onDeleteActiveShortcutProfile={deleteActiveShortcutProfile}
              onResetActiveShortcutProfile={resetActiveShortcutProfile}
              onUpdateShortcutBinding={updateShortcutBinding}
              onRefreshSharedData={async () => {
                const [songs, configs, themes] = await Promise.all([dbService.songs.getAll(), dbService.outputs.getConfigs(), dbService.themes.getAll()])
                setSavedThemes(themes)
                useStore.setState({
                  songs,
                  outputConfigs: configs.map((config) => ({
                    ...config,
                    role: normalizeOutputRole(config.role),
                  })),
                })
                setSelectedSongId((current) => songs.some((song) => song.id === current) ? current : songs[0]?.id || 0)
                const activeConfig = configs.find((config) => config.id === activeOutputId)
                if (activeConfig?.resolution) setOutputResolution(activeConfig.resolution)
              }}
              onSyncUrlChange={setSyncUrl}
              onConnectSync={connectSync}
              onDisconnectSync={disconnectSync}
              onSetAspectRatio={setAspectRatioPersisted}
              onSetOverscanPercent={setOverscanPercentPersisted}
              onSetOutputResolution={setOutputResolution}
              onSetActiveOutputId={setActiveOutputId}
              onUpdateOutputConfig={updateOutputConfig}
              onUpdateLook={updateLook}
              onToggleNdi={toggleNdi}
              onApplyPreset={applyPreset}
              onResetDisplay={() => {
                setAspectRatioPersisted('16:9')
                setOverscanPercentPersisted(0)
                setOutputResolution('1920x1080')
                updateOutputConfig(activeOutputId, { resolution: '1920x1080' })
                notify('Display reset', 'Restored default geometry', 'info')
              }}
              onApplyDisplayChanges={async () => {
                const config = outputConfigs.find((item) => item.id === activeOutputId)
                const target = activeOutputWindows.find((item) => item.id === activeOutputId)
                const assignedDisplay = displays.find((display) => display.id === config?.displayId)
                const missingDisplay = config?.displayId != null && !assignedDisplay
                const windowedFallback = missingDisplay || !displays.some((display) => !display.isPrimary)
                if (target?.displayId != null && assignedDisplay && target.displayId !== assignedDisplay.id) await window?.worship?.outputs?.assignToDisplay?.(activeOutputId, assignedDisplay.id)
                if (window?.worship?.outputs?.windowControl && target) window.worship.outputs.windowControl(activeOutputId, windowedFallback ? 'windowed' : 'fullscreen')
                else if (window?.worship?.outputs?.createWindow && !target) { await window.worship.outputs.createWindow(config?.displayId ?? undefined, !windowedFallback, activeOutputId); const list = await window.worship.outputs.list(); setActiveOutputWindows(list || []) }
                else if (!window.worship && !target) { if (browserOutputs.open(activeOutputId)) { browserOutputs.action('FULLSCREEN', activeOutputId); setActiveOutputWindows(browserOutputs.list()) } }
                else if (!window.worship) browserOutputs.action('FULLSCREEN', activeOutputId)
                if (liveSlide && liveScene) sendLiveState(liveSlideRef.current, liveSceneRef.current, liveCueIdRef.current)
                notify('Display applied', `${outputResolution} ${aspectRatio} · Output ${activeOutputId}`, 'success')
              }}
              onLogoImageChange={setLogoImage}
              onPickLogoFile={pickLogoFile}
              onNotify={notify}
              onRefreshOutputWindows={async () => {
                if (window.worship?.outputs?.list) {
                  const list = await window.worship.outputs.list()
                  setActiveOutputWindows(list || [])
                } else if (!window.worship) setActiveOutputWindows(browserOutputs.list())
              }}
            />
          )}

          {workspace === 'help' && (
            <HelpWorkspace
              appVersion={appVersion}
              displayCount={displays.length}
              outputCount={activeOutputWindows.length}
            />
          )}
        </main>

        <Notifications items={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))} />
      </div>

      {appLoading && (
        <div className="app-loader-overlay">
          <div className="app-loader-card">
            <strong>Loading WorshipPresenter</strong>
            <span>Preparing songs, media, Bibles, and displays...</span>
            <div className="app-loader-bar"><div /></div>
          </div>
        </div>
      )}

      {showPalette && (
        <CommandPalette commands={paletteCommands} onClose={() => setShowPalette(false)} />
      )}
    </div>
  )
}

// ─── Root with providers ──────────────────────────────────────────────────────

const App: React.FC = () => (
  <DialogProvider>
    <AppInner />
  </DialogProvider>
)

const mountPoint = document.getElementById('root')
const root = mountPoint ? createRoot(mountPoint) : null
if (root) root.render(<App />)
