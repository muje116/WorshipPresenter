import React, { useEffect, useState } from 'react'
import { useStore } from '../store'
import { dbService } from '../services/db'
import { AppIcon } from './ui'
import type { ScriptureVerse } from '../../../shared/scriptureMatching'
import { formatScriptureSelection, matchingBibleBooks, parseScriptureSearch, scriptureVerseKey } from '../../../shared/scriptureSearch'
import { bibleApi, browserBible, searchBible } from '../services/browserBible'
import { browserMedia, pickBrowserMedia } from '../services/browserMedia'
import { presentationMediaType } from '../../../shared/presentation'
import { createGeneratedTextScene } from '../../../shared/presentationScenes'
import { SceneRenderer } from './OutputView'

declare const window: any

type Translation = { code: string; name: string; id?: number; language?: string; verseCount?: number }
type ScriptureCollectionItem = {
  id: number
  collectionId: number
  book: string
  chapter: number
  verse: number
  translation: string
  text: string
  secondaryTranslation: string
  secondaryText: string
  orderNum: number
}
type ScriptureCollection = { id: number; name: string; items: ScriptureCollectionItem[] }
type ScriptureCollectionDraft = { id?: number; name: string }
type OnlineSource = {
  code: string
  name: string
  language: string
  url: string
  format: string
  license?: string
  available?: boolean
  infoUrl?: string
}

const OT_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
  'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi'
]

const NT_BOOKS = [
  'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
  'Jude', 'Revelation'
]


const uniqueTranslations = (items: Translation[]): Translation[] => {
  const seen = new Set<string>()
  return items.filter((item) => {
    const code = String(item.code || '').trim().toUpperCase()
    if (!code || item.verseCount === 0 || seen.has(code)) return false
    seen.add(code)
    return true
  }).map((item) => ({ ...item, code: String(item.code).trim().toUpperCase() }))
}

type PickerVerse = ScriptureVerse & { translation?: string; secondaryTranslation?: string; secondaryText?: string }
type VerseSelection = { book: string; chapter: number; verse: number; endVerse?: number; reference?: string; text: string }

export const BiblePicker: React.FC<{ onQueueScripture?: (cue: { title: string; text: string; reference: string; translation?: string }) => Promise<void> | void; onOpenLiveScripture?: () => void; onPreviewVerse?: (verse: VerseSelection, translation: string) => boolean | void; onSendVerse?: (verse: VerseSelection, translation: string) => boolean | void }> = ({ onQueueScripture, onOpenLiveScripture, onPreviewVerse, onSendVerse }) => {
  const setCurrentSlide = useStore((state) => state.setCurrentSlide)
  const setLiveSlide = useStore((state) => state.setLiveSlide)
  const liveSlide = useStore((state) => state.liveSlide)
  const theme = useStore((state) => state.theme)
  const setTheme = useStore((state) => state.setTheme)

  const [translations, setTranslations] = useState<Translation[]>([])
  const [selectedTranslation, setSelectedTranslation] = useState<string>('')
  const [secondTranslation, setSecondTranslation] = useState<string>('')
  const [selectedBook, setSelectedBook] = useState<string>('Genesis')
  const [selectedChapter, setSelectedChapter] = useState<number>(1)
  const [chapters, setChapters] = useState<number[]>([])
  const [verses, setVerses] = useState<any[]>([])
  const [secondVerses, setSecondVerses] = useState<any[]>([])
  const [scriptureCollections, setScriptureCollections] = useState<ScriptureCollection[]>([])
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | null>(null)
  const [scriptureView, setScriptureView] = useState<'reader' | 'collections'>('reader')
  const [collectionDraft, setCollectionDraft] = useState<ScriptureCollectionDraft | null>(null)
  const [savingCollection, setSavingCollection] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [importProgress, setImportProgress] = useState<number | null>(null)
  const [onlineSources, setOnlineSources] = useState<OnlineSource[]>([])
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null)
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null)
  const [showOnlinePanel, setShowOnlinePanel] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [dualMode, setDualMode] = useState(false)
  const [selectedVerse, setSelectedVerseState] = useState<PickerVerse | null>(null)
  const [selectedVerses, setSelectedVerses] = useState<PickerVerse[]>([])
  const [clickToLive, setClickToLive] = useState(() => { try { return localStorage.getItem('worship-scripture-click-live') !== 'false' } catch { return true } })
  const [searchCompleted, setSearchCompleted] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [otExpanded, setOtExpanded] = useState(true)
  const [ntExpanded, setNtExpanded] = useState(false)
  const [toast, setToast] = useState<{ title: string; detail?: string } | null>(null)
  const [pendingVerseNumber, setPendingVerseNumber] = useState<number | null>(null)
  const [showThemeEditor, setShowThemeEditor] = useState(false)
  const [explorerOpen, setExplorerOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [chaptersOpen, setChaptersOpen] = useState(true)
  const chapterRequestRef = React.useRef(0)
  const verseRequestRef = React.useRef(0)
  const secondVerseRequestRef = React.useRef(0)
  const searchRequestRef = React.useRef(0)
  const searchTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchQueryRef = React.useRef('')
  const selectionAnchor = React.useRef<string>('')
  const selectedRef = React.useRef<PickerVerse[]>([])
  selectedRef.current = selectedVerses
  const setSelectedVerse = (verse: PickerVerse | null) => { setSelectedVerseState(verse); setSelectedVerses(verse ? [verse] : []); if (!verse) selectionAnchor.current = '' }
  const selection = formatScriptureSelection(selectedVerses)
  const themeKey = JSON.stringify([theme.bg, theme.color, theme.backgroundImage, theme.backgroundType, theme.gradient, theme.fontSize, theme.fontFamily, theme.fontWeight, theme.fitToCanvas, theme.textAlign, theme.verticalAlign, theme.textBoxWidth, theme.textBoxHeight, theme.textBoxX, theme.textBoxY, theme.opacity, theme.blur])
  const previousTheme = React.useRef(themeKey)
  const themeActions = React.useRef({ preview: (_items: PickerVerse[]) => {}, send: (_items: PickerVerse[]) => {} })
  useEffect(() => {
    const changed = previousTheme.current !== themeKey
    previousTheme.current = themeKey
    if (!changed || !showThemeEditor || !selectedVerses.length) return
    themeActions.current.preview(selectedVerses)
    if (liveSlide === selection.reference) themeActions.current.send(selectedVerses)
  }, [themeKey, showThemeEditor])
  const visibleVerses = searchQuery.trim() ? searchResults : verses
  const bookSuggestions = matchingBibleBooks(searchQuery)

  const refreshCollections = async (preferredId?: number) => {
    try {
      const result = await window.worship?.bibles?.collections?.list?.()
      const nextCollections: ScriptureCollection[] = Array.isArray(result) ? result : []
      setScriptureCollections(nextCollections)
      setSelectedCollectionId((current) => preferredId && nextCollections.some((item) => item.id === preferredId)
        ? preferredId
        : nextCollections.some((item) => item.id === current) ? current : nextCollections[0]?.id ?? null)
      return nextCollections
    } catch (error) {
      console.error('Failed to load scripture collections:', error)
      setToast({ title: 'Could not load collections', detail: (error as Error).message })
      return []
    }
  }

  useEffect(() => { void refreshCollections() }, [])

  const refreshTranslations = async () => {
    const translationsList = await (bibleApi()?.listTranslations ? bibleApi().listTranslations() : browserBible.listTranslations())
    const nextTranslations = uniqueTranslations(translationsList || [])
    setTranslations(nextTranslations)
    if (!nextTranslations.length) {
      setSelectedTranslation('')
      setSecondTranslation('')
      return nextTranslations
    }
    setSelectedTranslation((current) => nextTranslations.some((item) => item.code === current) ? current : nextTranslations[0].code)
    setSecondTranslation((current) => {
      if (nextTranslations.some((item) => item.code === current) && current !== nextTranslations[0].code) return current
      return nextTranslations.find((item) => item.code !== nextTranslations[0].code)?.code || ''
    })
    return nextTranslations
  }

  // Load translations
  useEffect(() => {
    const loadBibleData = async () => {
      try {
        await refreshTranslations()
        const sources = await (bibleApi()?.getOnlineSources ? bibleApi().getOnlineSources() : browserBible.getOnlineSources())
        if (sources?.length) {
          setOnlineSources(sources)
        }
      } catch (error) {
        console.error('Failed to load translations:', error)
      }
    }
    loadBibleData()
  }, [])

  // Load chapters when book changes
  useEffect(() => {
    if (selectedBook) {
      const translation = translations.find((item) => item.code === selectedTranslation)
      loadChapters(selectedBook, translation?.id)
    }
  }, [selectedBook, selectedTranslation, translations])

  // Load verses when chapter changes
  useEffect(() => {
    if (selectedBook && selectedChapter) {
      loadVerses(selectedBook, selectedChapter, selectedTranslation)
    }
  }, [selectedBook, selectedChapter, selectedTranslation, translations])

  // Load second translation verses
  useEffect(() => {
    if (dualMode && secondTranslation && selectedBook && selectedChapter) {
      loadSecondVerses(selectedBook, selectedChapter, secondTranslation)
    } else {
      setSecondVerses([])
    }
  }, [selectedBook, selectedChapter, secondTranslation, dualMode, translations])

  useEffect(() => {
    if (!translations.length || secondTranslation !== selectedTranslation) return
    const alternate = translations.find((item) => item.code !== selectedTranslation)
    setSecondTranslation(alternate?.code || '')
    setSecondVerses([])
  }, [selectedTranslation, secondTranslation, translations])

  useEffect(() => {
    setSelectedVerse(null)
    setVerses([])
    setSecondVerses([])
    setSearchResults([])
  }, [selectedTranslation])

  useEffect(() => {
    if (!window.worship?.bibles?.onDownloadProgress) return
    const cleanup = window.worship.bibles.onDownloadProgress((payload: any) => {
      if (payload.translationCode === downloadingCode) {
        setDownloadProgress(payload.progress)
      }
    })
    return cleanup
  }, [downloadingCode])

  useEffect(() => {
    if (pendingVerseNumber == null || !verses.length) return
    const verse = verses.find((item) => item.verse === pendingVerseNumber)
    if (verse) {
      handleVerseSelect(verse, undefined, false)
      setPendingVerseNumber(null)
    }
  }, [pendingVerseNumber, verses])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!visibleVerses.length || event.ctrlKey || event.metaKey || event.altKey) return
      const node = event.target as HTMLElement | null
      const tag = node?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || node?.closest?.('[contenteditable="true"]')) return
      if (tag === 'button' || tag === 'a' || node?.closest?.('button, a')) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const currentIndex = selectedVerse ? visibleVerses.findIndex((item) => scriptureVerseKey(withContext(item)) === scriptureVerseKey(selectedVerse)) : -1
        const nextIndex = currentIndex < 0 ? 0 : event.key === 'ArrowDown' ? Math.min(visibleVerses.length - 1, currentIndex + 1) : Math.max(0, currentIndex - 1)
        handleVerseSelect(visibleVerses[nextIndex], { shift: event.shiftKey }, false)
      }
      if (event.key === 'Enter' && selectedVerse) { event.preventDefault(); void sendToProjector() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visibleVerses, selectedVerse, selectedVerses, dualMode, secondTranslation, secondVerses, selectedTranslation, clickToLive])

  const loadChapters = async (book: string, translationId?: number) => {
    const requestId = chapterRequestRef.current + 1
    chapterRequestRef.current = requestId
    try {
      const chaptersList = await (bibleApi()?.getChapters ? bibleApi().getChapters(book, translationId) : browserBible.getChapters(book))
      if (requestId !== chapterRequestRef.current) return
      if (chaptersList && chaptersList.length) {
        setChapters(chaptersList)
        setSelectedChapter((current) => chaptersList.includes(current) ? current : chaptersList[0])
      } else {
        setChapters([1])
        setSelectedChapter(1)
      }
    } catch (error) {
      console.error('Failed to load chapters:', error)
      if (requestId !== chapterRequestRef.current) return
      setChapters([1])
      setSelectedChapter(1)
    }
  }

  const loadVerses = async (book: string, chapter: number, translationCode: string) => {
    const requestId = verseRequestRef.current + 1
    verseRequestRef.current = requestId
    try {
      const translation = translations.find((item) => item.code === translationCode)
      const versesList = await (bibleApi()?.getVerses ? bibleApi().getVerses(book, chapter, translation?.id) : browserBible.getVerses(book, chapter))
      if (requestId === verseRequestRef.current) setVerses(versesList || [])
    } catch (error) {
      console.error('Failed to load verses:', error)
      if (requestId === verseRequestRef.current) setVerses([])
    }
  }

  const loadSecondVerses = async (book: string, chapter: number, translationCode: string) => {
    const requestId = secondVerseRequestRef.current + 1
    secondVerseRequestRef.current = requestId
    try {
      const translation = translations.find((item) => item.code === translationCode)
      const versesList = await (bibleApi()?.getVerses ? bibleApi().getVerses(book, chapter, translation?.id) : browserBible.getVerses(book, chapter))
      if (requestId === secondVerseRequestRef.current) setSecondVerses(versesList || [])
    } catch (error) {
      console.error('Failed to load second verses:', error)
      if (requestId === secondVerseRequestRef.current) setSecondVerses([])
    }
  }

  const runSearch = async (raw: string, selectReference = false) => {
    const query = raw.trim()
    const request = ++searchRequestRef.current
    if (!query) { setSearchResults([]); setIsSearching(false); setSearchCompleted(false); setSearchError(''); return [] }
    setIsSearching(true); setSearchCompleted(false); setSearchError('')
    try {
      const translation = translations.find((item) => item.code === selectedTranslation)
      const parsed = parseScriptureSearch(query)
      let results: PickerVerse[] = []
      if (bibleApi()?.search || !window.worship) results = await searchBible(query, translation?.id)
      else if (parsed?.kind === 'reference') {
        const chapter = await (bibleApi()?.getVerses ? bibleApi().getVerses(parsed.book, parsed.chapter || 1, translation?.id) : [])
        results = (chapter || []).filter((verse: PickerVerse) => !parsed.verses || parsed.verses.includes(Number(verse.verse))).map((verse: PickerVerse) => ({ ...verse, book: verse.book || parsed.book, chapter: verse.chapter || parsed.chapter || 1 }))
      } else results = verses.filter((verse) => query.toLowerCase().split(/\s+/).every((term: string) => String(verse.text || '').toLowerCase().includes(term)))
      if (request !== searchRequestRef.current || searchQueryRef.current.trim() !== query) return []
      setSearchResults(results || [])
      setSearchCompleted(true)
      if (selectReference && parsed?.kind === 'reference' && parsed.verses?.length && results.length) {
        setSelectedBook(parsed.book); setSelectedChapter(parsed.chapter || 1); applySelection(results, false)
      }
      return results || []
    } catch (error) {
      if (request === searchRequestRef.current) { setSearchResults([]); setSearchCompleted(true); setSearchError((error as Error).message || 'Search failed') }
      return []
    } finally { if (request === searchRequestRef.current) setIsSearching(false) }
  }

  const changeSearch = (value: string) => {
    if (value.trim() !== searchQueryRef.current.trim()) setSelectedVerse(null)
    searchQueryRef.current = value
    searchRequestRef.current++
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    setSearchQuery(value); setSearchError(''); setSearchCompleted(false); setSearchResults([]); setIsSearching(Boolean(value.trim()))
  }

  const handleSearch = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    void runSearch(searchQueryRef.current, true)
  }

  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    if (!searchQuery.trim()) { searchRequestRef.current++; setSearchResults([]); setIsSearching(false); setSearchCompleted(false); return }
    searchTimerRef.current = setTimeout(() => { void runSearch(searchQuery) }, 140)
    return () => { if (searchTimerRef.current) clearTimeout(searchTimerRef.current) }
  }, [searchQuery, selectedTranslation, translations])

  useEffect(() => () => { searchRequestRef.current++; if (searchTimerRef.current) clearTimeout(searchTimerRef.current) }, [])

  const handleDownloadOnline = async (source: OnlineSource) => {
    if (!source) return
    if (source.available === false) {
      setToast({
        title: `${source.code} needs a license`,
        detail: source.license || 'Import an authorized OSIS file or configure a licensed API.'
      })
      return
    }
    setDownloadingCode(source.code)
    setDownloadProgress(0)
    try {
      const result = await window.worship.bibles.downloadFromUrl({
        code: source.code,
        name: source.name,
        language: source.language,
        url: source.url,
        format: source.format
      })
      if (result.error) {
        setToast({ title: 'Download failed', detail: result.error })
      } else {
        setToast({ title: 'Bible downloaded', detail: `${source.name}: ${result.versesCount} verses` })
        await refreshTranslations()
      }
    } catch (e) {
      setToast({ title: 'Download failed', detail: (e as Error).message })
    } finally {
      setDownloadProgress(null)
      setDownloadingCode(null)
    }
  }

  const handleImportOsis = async () => {
    const filePath = await window.worship?.bibles?.openOsisFile?.()
    if (!filePath) return
    const translationCodeToUse = prompt('Enter Bible translation code (e.g. NIV, KJV, ESV):')
    if (!translationCodeToUse || !translationCodeToUse.trim()) return
    const code = translationCodeToUse.trim().toUpperCase()

    let cleanup: (() => void) | undefined
    if (window.worship?.bibles?.onImportProgress) {
      cleanup = window.worship.bibles.onImportProgress((payload: any) => {
        if (payload.translationCode === code) {
          setImportProgress(payload.progress)
        }
      })
    }

    setImportProgress(0)

    try {
      const result = await window.worship.bibles.importFromOsis(code, 'en', filePath)
      if (result?.error) throw new Error(result.error)
      setImportProgress(null)
      setToast({ title: 'Bible import completed', detail: `${code} is ready` })
      await refreshTranslations()
    } catch (e) {
      console.error(e)
      setImportProgress(null)
      setToast({ title: 'Bible import failed', detail: (e as Error).message })
    } finally {
      if (cleanup) cleanup()
    }
  }

  const handleImportEasyWorship = async () => {
    const filePath = await window.worship?.bibles?.openEasyWorshipFile?.()
    if (!filePath) return
    const translationCodeToUse = prompt('Enter Bible translation code (e.g. NIV, KJV, ESV):')
    if (!translationCodeToUse || !translationCodeToUse.trim()) return
    const code = translationCodeToUse.trim().toUpperCase()

    let cleanup: (() => void) | undefined
    if (window.worship?.bibles?.onImportProgress) {
      cleanup = window.worship.bibles.onImportProgress((payload: any) => {
        if (payload.translationCode === code) {
          setImportProgress(payload.progress)
        }
      })
    }

    setImportProgress(0)
    try {
      const result = await window.worship.bibles.importFromEasyWorship(code, 'en', filePath)
      if (result?.error) throw new Error(result.error)
      setToast({ title: 'EasyWorship Bible imported', detail: `${code} is ready` })
      await refreshTranslations()
    } catch (e) {
      setToast({ title: 'EWB import failed', detail: (e as Error).message })
    } finally {
      setImportProgress(null)
      if (cleanup) cleanup()
    }
  }

  const handleImportXmlPack = async () => {
    const filePaths = await window.worship?.bibles?.openXmlFiles?.()
    if (!filePaths?.length || !window.worship?.bibles?.importXmlFiles) return

    let cleanup: (() => void) | undefined
    if (window.worship?.bibles?.onImportProgress) {
      cleanup = window.worship.bibles.onImportProgress((payload: any) => {
        if (payload?.progress != null) setImportProgress(Number(payload.progress))
      })
    }

    setImportProgress(0)
    try {
      const results = await window.worship.bibles.importXmlFiles(filePaths)
      const imported = (results || []).filter((result: any) => result && !result.error && !result.skipped)
      const skipped = (results || []).filter((result: any) => result?.skipped)
      const failed = (results || []).filter((result: any) => result?.error)
      await refreshTranslations()
      setToast({
        title: 'Bible translations loaded',
        detail: `${imported.length} imported${skipped.length ? `, ${skipped.length} duplicate${skipped.length === 1 ? '' : 's'} skipped` : ''}${failed.length ? `, ${failed.length} failed` : ''}`,
      })
    } catch (error) {
      setToast({ title: 'Bible pack import failed', detail: (error as Error).message })
    } finally {
      setImportProgress(null)
      cleanup?.()
    }
  }

  const getVerseContext = (verse: any) => ({ book: verse?.book || selectedBook, chapter: Number(verse?.chapter || selectedChapter) })
  const withContext = (verse: any): PickerVerse => ({ ...verse, ...getVerseContext(verse), verse: Number(verse.verse) })
  const secondaryFor = (verse: PickerVerse): PickerVerse | undefined => {
    if (verse.secondaryText) return { ...verse, text: verse.secondaryText }
    if (verse.book === selectedBook && verse.chapter === selectedChapter) return secondVerses.find((item) => Number(item.verse) === verse.verse)
    return undefined
  }
  const buildSelectionSlide = (items: PickerVerse[]): string => {
    const formatted = formatScriptureSelection(items)
    if (!formatted.verses.length) return ''
    const lines = [formatted.reference, `${selectedTranslation.toUpperCase() || 'TEXT'}: ${formatted.text}`]
    if (dualMode && secondTranslation && secondTranslation !== selectedTranslation) {
      const secondary = formatted.verses.map((verse) => { const match = secondaryFor(verse); return match ? { ...verse, text: match.text } : null }).filter((verse): verse is PickerVerse => Boolean(verse))
      if (secondary.length) lines.push(`${secondTranslation.toUpperCase()}: ${formatScriptureSelection(secondary).text}`)
    }
    return lines.join('\n\n')
  }
  const buildVerseSlide = (verse: any): string => buildSelectionSlide([withContext(verse)])
  const selectionEndVerse = (items: PickerVerse[]): number | undefined => {
    if (items.length < 2) return undefined
    const first = items[0]
    return items.every((item, index) => item.book === first.book && item.chapter === first.chapter && item.verse === first.verse + index) ? items[items.length - 1].verse : undefined
  }

  const previewSelection = (items: PickerVerse[]) => {
    const formatted = formatScriptureSelection(items)
    if (!formatted.verses.length) return
    if (onPreviewVerse) onPreviewVerse({ ...formatted.verses[0], reference: formatted.reference, endVerse: selectionEndVerse(formatted.verses), text: formatted.text }, selectedTranslation)
    else setCurrentSlide(buildSelectionSlide(items))
  }

  const applySelection = (items: PickerVerse[], live = false) => {
    const formatted = formatScriptureSelection(items.map(withContext))
    const next = formatted.verses
    setSelectedVerses(next)
    setSelectedVerseState(next[0] || null)
    if (next[0]) selectionAnchor.current = scriptureVerseKey(next[0])
    if (next.length) previewSelection(next)
    if (live && clickToLive && next.length) void sendVerseToProjector(next)
  }

  const handleVerseSelect = (verse: any, modifiers: { toggle?: boolean; shift?: boolean } = {}, live = true) => {
    const item = withContext(verse)
    const key = scriptureVerseKey(item)
    if (item.book) setSelectedBook(item.book)
    if (item.chapter) setSelectedChapter(item.chapter)
    let next: PickerVerse[] = [item]
    if (modifiers.toggle) {
      const current = selectedRef.current
      next = current.some((entry) => scriptureVerseKey(entry) === key) ? current.filter((entry) => scriptureVerseKey(entry) !== key) : [...current, item]
      selectionAnchor.current = key
    } else if (modifiers.shift && selectionAnchor.current) {
      const anchor = visibleVerses.findIndex((entry) => scriptureVerseKey(withContext(entry)) === selectionAnchor.current)
      const target = visibleVerses.findIndex((entry) => scriptureVerseKey(withContext(entry)) === key)
      if (anchor >= 0 && target >= 0) next = visibleVerses.slice(Math.min(anchor, target), Math.max(anchor, target) + 1).map(withContext)
    } else selectionAnchor.current = key
    const formatted = formatScriptureSelection(next)
    setSelectedVerses(formatted.verses)
    setSelectedVerseState(item)
    if (!next.length) { setSelectedVerseState(null); return }
    previewSelection(formatted.verses)
    if (live && clickToLive) void sendVerseToProjector(formatted.verses)
  }

  const sendVerseToProjector = async (input?: PickerVerse | PickerVerse[]) => {
    const items = Array.isArray(input) ? input : input ? [withContext(input)] : selectedVerses
    const formatted = formatScriptureSelection(items)
    if (!formatted.verses.length) return
    const first = formatted.verses[0]
    const slideText = buildSelectionSlide(formatted.verses)
    if (onSendVerse) {
      const secondary = dualMode && secondTranslation && secondTranslation !== selectedTranslation ? formatted.verses.map((verse) => { const match = secondaryFor(verse); return match ? { ...verse, text: match.text } : null }).filter((verse): verse is PickerVerse => Boolean(verse)) : []
      const text = secondary.length ? `${selectedTranslation.toUpperCase()}: ${formatted.text}\n\n${secondTranslation.toUpperCase()}: ${formatScriptureSelection(secondary).text}` : formatted.text
      const result = onSendVerse({ ...first, reference: formatted.reference, endVerse: selectionEndVerse(formatted.verses), text }, secondary.length ? `${selectedTranslation} / ${secondTranslation}` : selectedTranslation)
      if (result === false) { setToast({ title: 'Presentation paused', detail: 'Resume before sending scripture live' }); return }
      setToast({ title: formatted.verses.length > 1 ? 'Passage sent live' : 'Verse sent live', detail: `${formatted.reference} · ${selectedTranslation.toUpperCase()}` })
      return
    }
    setCurrentSlide(slideText); setLiveSlide(slideText)
    let outputIds = [1, 2]
    try { const windows = await window?.worship?.outputs?.list?.(); if (Array.isArray(windows) && windows.length) outputIds = windows.map((item) => Number(item.id)).filter(Boolean) } catch { /* fallback */ }
    outputIds.forEach((id) => window?.worship?.outputs?.setState?.(id, { slideTitle: slideText }))
    setToast({ title: formatted.verses.length > 1 ? 'Passage sent live' : 'Verse sent live', detail: `${formatted.reference} · ${selectedTranslation.toUpperCase()}` })
  }

  themeActions.current = { preview: previewSelection, send: (items) => { void sendVerseToProjector(items) } }

  const chooseBackground = async () => {
    try {
      if (window.worship?.dialog?.openFiles) {
        const paths = await window.worship.dialog.openFiles({ title: 'Choose Scripture Background', filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'webm', 'mov', 'm4v'] }] })
        if (paths?.[0]) setTheme({ ...theme, backgroundImage: paths[0], backgroundType: presentationMediaType(paths[0]), gradient: '' })
      } else {
        const files = await pickBrowserMedia(); if (!files.length) return
        const [asset] = await browserMedia.importFiles(files.slice(0, 1))
        if (asset) setTheme({ ...theme, backgroundImage: asset.path, backgroundType: asset.type as 'image' | 'video', gradient: '' })
      }
    } catch (error) { setToast({ title: 'Could not attach background', detail: String(error) }) }
  }

  const sendToProjector = async () => { await sendVerseToProjector(selectedVerses) }
  const handleVerseDoubleClick = (verse: any) => { if (!selectedVerses.length) handleVerseSelect(verse, {}, false); void sendVerseToProjector(selectedVerses.length ? selectedVerses : [withContext(verse)]) }

  const addToSchedule = async () => {
    if (!selectedVerses.length) return
    try {
      const formatted = formatScriptureSelection(selectedVerses)
      const content = buildSelectionSlide(selectedVerses)
      if (onQueueScripture) await onQueueScripture({ title: formatted.reference, text: content, reference: formatted.reference, translation: selectedTranslation })
      else { await dbService.schedule.addItem('scripture', content); useStore.setState({ schedule: await dbService.schedule.getItems() }) }
      setToast({ title: 'Added to schedule', detail: formatted.reference })
    } catch (error) { console.error('Failed to add to schedule:', error) }
  }

  const formatVerseForSharing = (verse: any) => {
    const formatted = formatScriptureSelection(selectedVerses.length ? selectedVerses : [withContext(verse)])
    const primary = (formatted.verses[0] as PickerVerse | undefined)?.translation || selectedTranslation
    const secondary = dualMode && secondTranslation && secondTranslation !== selectedTranslation
      ? formatted.verses.map((item) => { const match = secondaryFor(item); return match ? { ...item, text: match.text } : null }).filter((item): item is PickerVerse => Boolean(item))
      : []
    const text = `"${formatted.text}" — ${formatted.reference} (${primary.toUpperCase()})`
    return { reference: formatted.reference, text: secondary.length ? `${text}\n\n"${formatScriptureSelection(secondary).text}" — ${formatted.reference} (${secondTranslation.toUpperCase()})` : text }
  }

  const writeClipboard = async (text: string) => {
    if (window.worship?.clipboard?.writeText) await window.worship.clipboard.writeText(text)
    else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
    else throw new Error('Clipboard unavailable')
  }

  const copyVerse = async () => {
    if (!selectedVerse) return
    const { reference, text } = formatVerseForSharing(selectedVerse)
    try {
      await writeClipboard(text)
      setToast({ title: 'Copied to clipboard', detail: reference })
    } catch (error) {
      console.error('Failed to copy verse:', error)
      setToast({ title: 'Copy failed', detail: 'Could not access clipboard' })
    }
  }

  const shareVerse = async () => {
    if (!selectedVerse) return
    const { reference, text } = formatVerseForSharing(selectedVerse)
    try {
      if (navigator.share) {
        await navigator.share({ title: reference, text })
        setToast({ title: 'Shared', detail: reference })
      } else {
        await writeClipboard(text)
        setToast({ title: 'Copied to clipboard', detail: 'Share text copied — paste to share' })
      }
    } catch (error) {
      // Dismissing the native share sheet is not a failure worth reporting.
      if ((error as Error)?.name === 'AbortError') return
      console.error('Failed to share verse:', error)
      setToast({ title: 'Share failed', detail: 'Could not share this verse' })
    }
  }

  const collectionItemFromVerse = (verse: any, context = getVerseContext(verse)) => {
    const sameLoadedChapter = context.book === selectedBook && context.chapter === selectedChapter
    const secondary = dualMode && sameLoadedChapter ? secondVerses.find((item) => item.verse === verse.verse) : undefined
    const secondaryTranslation = String(verse.secondaryTranslation || (secondary ? secondTranslation : '')).toUpperCase()
    return {
      book: context.book,
      chapter: context.chapter,
      verse: Number(verse.verse),
      translation: String(verse.translation || selectedTranslation).toUpperCase(),
      text: String(verse.text || ''),
      secondaryTranslation,
      secondaryText: String(verse.secondaryText || secondary?.text || ''),
    }
  }

  const formatCollectionItem = (item: Pick<ScriptureCollectionItem, 'book' | 'chapter' | 'verse' | 'translation' | 'text' | 'secondaryTranslation' | 'secondaryText'>) => {
    const lines = [`${item.book} ${item.chapter}:${item.verse}`, `${item.translation}: ${item.text}`]
    if (item.secondaryTranslation && item.secondaryText) lines.push(`${item.secondaryTranslation}: ${item.secondaryText}`)
    return lines.join('\n\n')
  }

  const saveVersesToCollection = async (items: Array<{ book: string; chapter: number; verse: number; translation: string; text: string; secondaryTranslation: string; secondaryText: string }>) => {
    if (!selectedCollectionId) {
      setScriptureView('collections')
      setToast({ title: 'Choose a collection', detail: 'Create or select a collection, then save passages from the Reader.' })
      return
    }
    try {
      const result = await window.worship.bibles.collections.addItems(selectedCollectionId, items)
      await refreshCollections(selectedCollectionId)
      setToast({ title: 'Passages saved', detail: `${result?.added ?? items.length} verse${items.length === 1 ? '' : 's'} added to ${scriptureCollections.find((item) => item.id === selectedCollectionId)?.name || 'the collection'}.` })
    } catch (error) {
      setToast({ title: 'Could not save passages', detail: (error as Error).message })
    }
  }

  const saveSelectedVerseToCollection = async () => {
    if (!selectedVerses.length) return
    await saveVersesToCollection(selectedVerses.map((verse) => collectionItemFromVerse(verse)))
  }

  const saveChapterToCollection = async () => {
    if (!verses.length) {
      setToast({ title: 'No chapter loaded', detail: 'Select a book and chapter before saving it to a collection.' })
      return
    }
    await saveVersesToCollection(verses.map((verse) => collectionItemFromVerse(verse, { book: selectedBook, chapter: selectedChapter })))
  }

  const saveCollectionDraft = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!collectionDraft?.name.trim()) return
    setSavingCollection(true)
    try {
      const saved = collectionDraft.id
        ? await window.worship.bibles.collections.rename(collectionDraft.id, collectionDraft.name.trim())
        : await window.worship.bibles.collections.create(collectionDraft.name.trim())
      setCollectionDraft(null)
      setScriptureView('collections')
      await refreshCollections(saved.id)
      setToast({ title: collectionDraft.id ? 'Collection renamed' : 'Collection created', detail: saved.name })
    } catch (error) {
      setToast({ title: 'Could not save collection', detail: (error as Error).message })
    } finally {
      setSavingCollection(false)
    }
  }

  const deleteCollection = async (collection: ScriptureCollection) => {
    if (!window.confirm(`Delete “${collection.name}” and its saved passages?`)) return
    try {
      await window.worship.bibles.collections.delete(collection.id)
      await refreshCollections()
      setToast({ title: 'Collection deleted', detail: collection.name })
    } catch (error) {
      setToast({ title: 'Could not delete collection', detail: (error as Error).message })
    }
  }

  const removeCollectionItem = async (item: ScriptureCollectionItem) => {
    try {
      await window.worship.bibles.collections.removeItem(item.id)
      await refreshCollections(item.collectionId)
    } catch (error) {
      setToast({ title: 'Could not remove passage', detail: (error as Error).message })
    }
  }

  const openCollectionItem = (item: ScriptureCollectionItem) => {
    setScriptureView('reader')
    changeSearch('')
    setSelectedBook(item.book)
    setSelectedChapter(item.chapter)
    if (translations.some((translation) => translation.code === item.translation)) {
      setSelectedVerse(null)
      setSelectedTranslation(item.translation)
      setPendingVerseNumber(item.verse)
    } else {
      setPendingVerseNumber(null)
      setSelectedVerse({ book: item.book, chapter: item.chapter, verse: item.verse, translation: item.translation, text: item.text, secondaryTranslation: item.secondaryTranslation, secondaryText: item.secondaryText })
      setToast({ title: 'Saved passage opened from snapshot', detail: `${item.translation} is not installed; the collection’s saved text is still available.` })
    }
  }

  const queueCollectionItem = async (item: ScriptureCollectionItem, refreshLegacySchedule = true) => {
    const reference = `${item.book} ${item.chapter}:${item.verse}`
    const text = formatCollectionItem(item)
    if (onQueueScripture) await onQueueScripture({ title: reference, text, reference, translation: item.translation })
    else {
      await dbService.schedule.addItem('scripture', text)
      if (refreshLegacySchedule) useStore.setState({ schedule: await dbService.schedule.getItems() })
    }
  }

  const queueCollection = async (collection: ScriptureCollection) => {
    if (!collection.items.length) {
      setToast({ title: 'Collection is empty', detail: 'Save one or more verses before queueing this collection.' })
      return
    }
    try {
      for (const item of collection.items) await queueCollectionItem(item, false)
      if (!onQueueScripture) useStore.setState({ schedule: await dbService.schedule.getItems() })
      setToast({ title: 'Collection queued', detail: `${collection.items.length} verse${collection.items.length === 1 ? '' : 's'} · ${collection.name}` })
    } catch (error) {
      setToast({ title: 'Could not queue collection', detail: (error as Error).message })
    }
  }

  const wordCount = selectedVerses.reduce((count, verse) => count + String(verse.text || '').split(/\s+/).filter(Boolean).length, 0)

  return (
    <div className={`workspace-grid workspace-scripture ${!explorerOpen ? 'explorer-collapsed' : ''} ${!inspectorOpen ? 'inspector-collapsed' : ''}`}>
      {/* LEFT: Explorer Panel */}
      <aside className="panel explorer-panel">
        <button className="panel-collapse" aria-expanded={explorerOpen} onClick={() => setExplorerOpen(!explorerOpen)}>{explorerOpen ? 'Collapse books' : 'Show books'}</button>
        {explorerOpen && <>
        <details className="bible-import-details"><summary>Import and download Bibles</summary>
        <div className="bible-pack-card">
          <div className="bible-pack-heading">
            <div>
              <span className="panel-eyebrow">TRANSLATION PACK</span>
              <strong>English Bible XML</strong>
            </div>
            <AppIcon name="globe" size={16} />
          </div>
          <p>Import multiple numbered Bible XML files at once. Translation codes are detected automatically and duplicate versions are skipped.</p>
          <button className="live-button full" onClick={handleImportXmlPack} disabled={importProgress !== null}>
            <AppIcon name="upload" size={14} /> {importProgress !== null ? `Loading XML (${importProgress}%)` : 'Load Bible XML set'}
          </button>
          <small className="bible-pack-codes">TPT · NIV · GW · GNT · EASY · AMPC · AMP · TLB · NLT</small>
        </div>
        <div className="import-osis-row">
          <button className="live-button full" onClick={handleImportOsis} disabled={importProgress !== null}>
            <AppIcon name="upload" size={14} /> {importProgress !== null ? `Importing (${importProgress}%)` : 'Import OSIS Bible'}
          </button>
          {importProgress !== null && (
            <div style={{ width: '100%', height: 6, backgroundColor: '#334155', borderRadius: 3, marginTop: 6, overflow: 'hidden' }}>
              <div style={{ width: `${importProgress}%`, height: '100%', backgroundColor: '#3b82f6', transition: 'width 0.2s ease-in-out' }} />
            </div>
          )}
        </div>

        <div className="import-osis-row" style={{ marginTop: 6 }}>
          <button className="soft-button full" onClick={handleImportEasyWorship} disabled={importProgress !== null}>
            <AppIcon name="upload" size={14} /> Import EasyWorship EWB
          </button>
        </div>

        {onOpenLiveScripture && <div className="import-osis-row" style={{ marginTop: 6 }}><button className="soft-button full" onClick={onOpenLiveScripture}><AppIcon name="mic" size={14} /> Open Live Scripture</button></div>}
        <div className="import-osis-row" style={{ marginTop: 6 }}>
          <button
            className="soft-button full"
            onClick={() => setShowOnlinePanel(!showOnlinePanel)}
          >
            <AppIcon name="globe" size={14} /> {showOnlinePanel ? 'Hide Online Bibles' : 'Download Bible Online'}
          </button>
        </div>

        {showOnlinePanel && (
          <div className="online-bibles-panel">
            {downloadProgress !== null && downloadingCode && (
              <div style={{ marginBottom: 8 }}>
                <small style={{ color: 'var(--text-muted)' }}>
                  Downloading {downloadingCode}... ({downloadProgress}%)
                </small>
                <div style={{ width: '100%', height: 6, backgroundColor: '#334155', borderRadius: 3, marginTop: 4, overflow: 'hidden' }}>
                  <div style={{ width: `${downloadProgress}%`, height: '100%', backgroundColor: '#22c55e', transition: 'width 0.2s ease-in-out' }} />
                </div>
              </div>
            )}
            <div className="online-sources-list">
              {onlineSources.length === 0 ? (
                <div style={{ padding: 8, color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                  No online sources available.
                </div>
              ) : (
                onlineSources.map((source, idx) => {
                  const isInstalled = translations.some(t => t.code === source.code)
                  const isDownloading = downloadingCode === source.code
                  return (
                    <div key={idx} className={`online-source-row ${source.available === false ? 'restricted' : ''}`}>
                      <div className="online-source-info">
                        <strong>{source.name}</strong>
                        <small>{source.code} &middot; {source.language} &middot; {source.license || 'Direct download'}</small>
                      </div>
                      {isInstalled ? (
                        <span className="installed-badge">Installed</span>
                      ) : source.available === false ? (
                        <button
                          className="soft-button"
                          onClick={() => handleDownloadOnline(source)}
                          title={source.infoUrl || source.url}
                        >
                          Source
                        </button>
                      ) : (
                        <button
                          className="soft-button"
                          disabled={isDownloading}
                          onClick={() => handleDownloadOnline(source)}
                        >
                          {isDownloading ? `${downloadProgress}%` : 'Download'}
                        </button>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}
        </details>

        <div className="explorer-section-header" onClick={() => setOtExpanded(!otExpanded)}>
          <span className={`chevron ${otExpanded ? 'open' : ''}`}>▶</span>
          Old Testament
        </div>
        {otExpanded && (
          <div className="book-list">
            {OT_BOOKS.map(book => (
              <button key={book} className={`book-item ${selectedBook === book ? 'active' : ''}`} onClick={() => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch('') }}>
                {book}
              </button>
            ))}
          </div>
        )}

        <div className="explorer-section-header" onClick={() => setNtExpanded(!ntExpanded)}>
          <span className={`chevron ${ntExpanded ? 'open' : ''}`}>▶</span>
          New Testament
        </div>
        {ntExpanded && (
          <div className="book-list">
            {NT_BOOKS.map(book => (
              <button key={book} className={`book-item ${selectedBook === book ? 'active' : ''}`} onClick={() => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch('') }}>
                {book}
              </button>
            ))}
          </div>
        )}
        </>}
      </aside>

      {/* CENTER: Content Panel */}
      <section className="panel scripture-content-panel">
        <div className="scripture-view-tabs" role="tablist" aria-label="Scripture workspace">
          <button className={scriptureView === 'reader' ? 'active' : ''} role="tab" aria-selected={scriptureView === 'reader'} onClick={() => setScriptureView('reader')}>Reader</button>
          <button className={scriptureView === 'collections' ? 'active' : ''} role="tab" aria-selected={scriptureView === 'collections'} onClick={() => setScriptureView('collections')}>Collections <span>{scriptureCollections.length}</span></button>
        </div>
        {scriptureView === 'collections' ? <div className="scripture-collections-pane">
          <div className="scripture-collections-heading">
            <div><span className="panel-eyebrow">SAVED PASSAGES</span><h2>Scripture Collections</h2><p>Keep verse snapshots together and queue them as a set.</p></div>
            {!collectionDraft && <button className="live-button" onClick={() => setCollectionDraft({ name: '' })}><AppIcon name="plus" size={14} /> New collection</button>}
          </div>
          {collectionDraft && <form className="scripture-collection-form" onSubmit={(event) => { void saveCollectionDraft(event) }}>
            <label className="scene-field"><span>{collectionDraft.id ? 'Rename collection' : 'Collection name'}</span><input autoFocus maxLength={120} value={collectionDraft.name} onChange={(event) => setCollectionDraft({ ...collectionDraft, name: event.target.value })} placeholder="e.g. Easter readings" /></label>
            <button className="live-button" type="submit" disabled={savingCollection || !collectionDraft.name.trim()}>{savingCollection ? 'Saving…' : collectionDraft.id ? 'Save name' : 'Create collection'}</button>
            <button className="soft-button" type="button" disabled={savingCollection} onClick={() => setCollectionDraft(null)}>Cancel</button>
          </form>}
          {!scriptureCollections.length ? <div className="scripture-collections-empty"><strong>No collections yet</strong><span>Create a collection, then save a verse or an entire chapter from Reader.</span></div> : <div className="scripture-collection-list">
            {scriptureCollections.map((collection) => <article key={collection.id} className={`scripture-collection-card ${selectedCollectionId === collection.id ? 'active' : ''}`}>
              <div className="scripture-collection-card-heading">
                <button className="scripture-collection-select" onClick={() => setSelectedCollectionId(collection.id)}><strong>{collection.name}</strong><small>{collection.items.length} saved verse{collection.items.length === 1 ? '' : 's'}</small></button>
                <div className="scripture-collection-actions">
                  <button className="text-button" title="Rename collection" onClick={() => setCollectionDraft({ id: collection.id, name: collection.name })}>Rename</button>
                  <button className="text-button danger" title="Delete collection" onClick={() => { void deleteCollection(collection) }}>Delete</button>
                </div>
              </div>
              {selectedCollectionId === collection.id && <>
                <div className="scripture-collection-toolbar"><button className="soft-button" disabled={!collection.items.length} onClick={() => { void queueCollection(collection) }}><AppIcon name="queue" size={13} /> Queue collection</button></div>
                {!collection.items.length ? <div className="scripture-collection-empty-items">This collection is empty. Use Reader to save a verse or a chapter.</div> : <div className="scripture-collection-items">
                  {collection.items.map((item) => <div className="scripture-collection-verse" key={item.id}>
                    <button className="scripture-collection-verse-content" onClick={() => openCollectionItem(item)} title="Open this verse in Reader">
                      <strong>{item.book} {item.chapter}:{item.verse}</strong><small>{item.translation}{item.secondaryTranslation ? ` + ${item.secondaryTranslation}` : ''}</small><span>{item.text}</span>
                      {item.secondaryText && <span className="scripture-collection-secondary">{item.secondaryText}</span>}
                    </button>
                    <div className="scripture-collection-verse-actions"><button className="text-button" onClick={() => { void queueCollectionItem(item).catch((error) => setToast({ title: 'Could not queue passage', detail: (error as Error).message })) }}>Queue</button><button className="text-button danger" onClick={() => { void removeCollectionItem(item) }}>Remove</button></div>
                  </div>)}
                </div>}
              </>}
            </article>)}
          </div>}
        </div> : <>
        <div className="scripture-search-bar">
          <span className="search-icon"><AppIcon name="search" size={16} /></span>
          <input
            className="scripture-search-input"
            value={searchQuery}
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSearch() } if (e.key === 'Escape') changeSearch('') }}
            placeholder={`${selectedBook} 1:1 · Search verses or references`}
            aria-label="Search verses or references"
          />
          {searchQuery && <button className="text-button" aria-label="Clear verse search" onClick={() => changeSearch('')}>×</button>}
          <select
            className="translation-selector"
            value={selectedTranslation}
            onChange={(e) => {
              setSelectedTranslation(e.target.value)
              setSelectedVerse(null)
              setVerses([])
              setSecondVerses([])
              setSearchResults([])
            }}
            aria-label="Bible translation"
          >
            {!translations.length && <option value="">No versions loaded</option>}
            {translations.map(t => <option key={t.code} value={t.code}>{t.code.toUpperCase()} · {t.name}</option>)}
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input type="checkbox" checked={dualMode} onChange={(e) => setDualMode(e.target.checked)} style={{ borderRadius: 4 }} />
            Dual
          </label>
          {dualMode && (
            <select className="translation-selector" value={secondTranslation} onChange={(e) => {
              setSecondTranslation(e.target.value)
              setSecondVerses([])
            }} aria-label="Second Bible translation">
              {translations.filter((item) => item.code !== selectedTranslation).map(t => <option key={t.code} value={t.code}>{t.code.toUpperCase()} · {t.name}</option>)}
            </select>
          )}
        </div>
        <div className="scripture-reader-actions">
          <label>Save to<select className="translation-selector" value={selectedCollectionId ?? ''} onChange={(event) => setSelectedCollectionId(event.target.value ? Number(event.target.value) : null)} aria-label="Save passages to collection">
            <option value="">Choose a collection</option>
            {scriptureCollections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
          </select></label>
          <button className="soft-button" disabled={!selectedVerses.length || !selectedCollectionId} onClick={() => { void saveSelectedVerseToCollection() }}>{selectedVerses.length > 1 ? 'Save selected' : 'Save verse'}</button>
          <button className="soft-button" disabled={!verses.length || !selectedCollectionId} onClick={() => { void saveChapterToCollection() }}>Save chapter</button>
          <button className="text-button" onClick={() => { setCollectionDraft({ name: '' }); setScriptureView('collections') }}>New collection</button>
          <label className="scripture-click-live"><input type="checkbox" checked={clickToLive} onChange={(event) => { setClickToLive(event.target.checked); try { localStorage.setItem('worship-scripture-click-live', String(event.target.checked)) } catch { /* storage may be unavailable */ } }} /> Send live on click</label>
        </div>
        {searchQuery.trim() && <div className="scripture-search-status" role="status" aria-live="polite">{isSearching ? 'Searching verses…' : searchError ? `Search failed: ${searchError}` : searchCompleted ? `${searchResults.length} verse${searchResults.length === 1 ? '' : 's'} found${searchResults.length === 100 ? ' (showing first 100)' : ''}` : ''}</div>}
        {searchQuery.trim() && bookSuggestions.length > 1 && <div className="scripture-book-suggestions" aria-label="Matching books">{bookSuggestions.map((book) => <button key={book} className="soft-button" onClick={() => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch('') }}>{book}</button>)}</div>}
        {selectedVerses.length > 0 && <div className="scripture-selection-toolbar">
          <span aria-live="polite">{selectedVerses.length} verse{selectedVerses.length === 1 ? '' : 's'} selected</span>
          <button className="soft-button" disabled={!visibleVerses.length} onClick={() => { const items = visibleVerses.map(withContext); setSelectedVerses(items); setSelectedVerseState(items[0] || null); previewSelection(items) }}>Select all visible</button>
          <button className="text-button" onClick={() => setSelectedVerse(null)}>Clear selection</button>
          <button className="soft-button" onClick={() => { void copyVerse() }}><AppIcon name="copy" size={13} /> Copy selected</button>
          <button className="soft-button" onClick={() => { void sendToProjector() }}><AppIcon name="send" size={13} /> Send selected</button>
        </div>}

        {/* Book title and chapter chips */}
        <h2 className="scripture-book-title">{selectedBook}</h2>
        <button className="panel-collapse chapter-collapse" aria-expanded={chaptersOpen} onClick={() => setChaptersOpen(!chaptersOpen)}>{chaptersOpen ? 'Hide chapters' : 'Show chapters'} · Chapter {selectedChapter}</button>

        {chaptersOpen && <div className="chapter-chip-grid" aria-label="Bible chapters">
          {chapters.map(ch => (
            <button key={ch} className={`chapter-chip ${selectedChapter === ch ? 'active' : ''}`} onClick={() => { setSelectedChapter(ch); setSelectedVerse(null); changeSearch('') }}>
              {ch}
            </button>
          ))}
        </div>}

        {/* Verse reader */}
        <div className="verse-reader" role="listbox" aria-label="Bible verses" aria-multiselectable="true">
          {verses.length > 0 && !searchQuery.trim() && <div className="verse-chapter-label"><span className="verse-chapter-pill">Chapter {selectedChapter}</span><span className="verse-chapter-pill">{selectedTranslation.toUpperCase()}</span></div>}
          {visibleVerses.length > 0 ? visibleVerses.map((verse, index) => {
            const item = withContext(verse)
            const key = scriptureVerseKey(item)
            const isSelected = selectedVerses.some((entry) => scriptureVerseKey(entry) === key)
            return <div key={key} className={`verse-row ${isSelected ? 'selected' : ''}`} role="option" aria-selected={isSelected} tabIndex={0}
              onClick={(event) => handleVerseSelect(item, { toggle: event.ctrlKey || event.metaKey, shift: event.shiftKey })}
              onDoubleClick={() => handleVerseDoubleClick(item)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); handleVerseSelect(item, { toggle: event.key === ' ' || event.ctrlKey || event.metaKey, shift: event.shiftKey }) } }}
              title="Click to show live · Ctrl/⌘ to toggle · Shift for a range">
              <input className="verse-selection-checkbox" type="checkbox" checked={isSelected} aria-label={`Select verse ${item.book} ${item.chapter}:${item.verse}`} onClick={(event) => event.stopPropagation()} onChange={() => handleVerseSelect(item, { toggle: true })} />
              <span className="verse-number">{item.verse}</span>
              <div className="verse-row-body">{searchQuery.trim() && <div className="verse-result-reference">{item.book} {item.chapter}:{item.verse}</div>}<div className="verse-text">{item.text}</div>{dualMode && secondVerses.length > 0 && secondaryFor(item)?.text && <div className="verse-text-secondary">{secondaryFor(item)?.text}</div>}</div>
              <div className="verse-row-hotkeys">{isSelected ? <button className="soft-button" aria-label={`Send ${item.book} ${item.chapter}:${item.verse} live`} onClick={(event) => { event.stopPropagation(); void sendToProjector() }}><AppIcon name="send" size={13} /> Live</button> : <button className="soft-button" aria-label={`Next after verse ${item.verse}`} onClick={(event) => { event.stopPropagation(); if (index + 1 < visibleVerses.length) handleVerseSelect(visibleVerses[index + 1], {}, false) }}><AppIcon name="chevron" size={13} /> Next</button>}</div>
            </div>
          }) : searchQuery.trim() && !isSearching ? <div className="scripture-empty"><AppIcon name="search" size={30} /><strong>{searchError ? 'Could not search verses' : 'No matching verses'}</strong><span>{searchError || 'Try another word, phrase, or reference such as John 3:16.'}</span></div> : !searchQuery.trim() ? <div className="scripture-empty"><AppIcon name="scripture" size={30} /><strong>Select a book and chapter to view verses</strong><span>Or search for a reference or verse text.</span></div> : null}
        </div>

        </>}
      </section>

      {/* RIGHT: Inspector Panel */}
      <aside className="panel scripture-inspector">
        <button className="panel-collapse" aria-expanded={inspectorOpen} onClick={() => setInspectorOpen(!inspectorOpen)}>{inspectorOpen ? 'Collapse inspector' : 'Show inspector'}</button>
        {inspectorOpen && <>
        <div className="inspector-header">
          <h3 className="inspector-title">Inspector</h3>
          {liveSlide && liveSlide.includes(selectedBook) && (
            <div className="inspector-live-pill"><span className="dot" /> LIVE NOW</div>
          )}
        </div>

        {selectedVerse ? (
          <>
            <div className="verse-card">
              <div className="verse-card-label">Currently Selected</div>
              <div className="verse-card-ref">{selection.reference || `${selectedBook} ${selectedChapter}:${selectedVerse.verse}`}</div>
              <div className="verse-card-text">"{selection.text || selectedVerse.text}"</div>
            </div>

            <div className="inspector-actions">
              <div className="inspector-button-row">
                <button className="ghost-button" onClick={copyVerse}>
                  <AppIcon name="copy" size={14} /> Copy
                </button>
                <button className="ghost-button" onClick={shareVerse}>
                  <AppIcon name="share" size={14} /> Share
                </button>
                <button className={`ghost-button ${showThemeEditor ? 'active' : ''}`} onClick={() => setShowThemeEditor((open) => !open)}>
                  <AppIcon name="palette" size={14} /> Edit Theme
                </button>
              </div>

              {showThemeEditor && (
                <div className="scripture-theme-editor">
                  <label>Font Size ({theme.fontSize})</label>
                  <label><input type="checkbox" checked={theme.fitToCanvas !== false} onChange={(event) => setTheme({ ...theme, fitToCanvas: event.target.checked })} /> Fit text to canvas</label>
                  <input
                    type="range"
                    aria-label="Verse font size"
                    min={24}
                    max={90}
                    value={theme.fontSize}
                    onChange={(event) => setTheme({ ...theme, fontSize: Number(event.target.value) })}
                  />
                  <label>Font family<select className="input" aria-label="Verse font family" value={theme.fontFamily || 'Manrope'} onChange={(event) => setTheme({ ...theme, fontFamily: event.target.value })}>
                    {['Manrope', 'Inter', 'Segoe UI', 'Arial', 'Georgia', 'Times New Roman', 'Verdana'].map((font) => <option key={font}>{font}</option>)}
                  </select></label>
                  <div className="scripture-theme-colors">
                    <label>Text <input type="color" value={theme.color} onChange={(event) => setTheme({ ...theme, color: event.target.value })} /></label>
                    <label>Background <input type="color" value={theme.bg} onChange={(event) => setTheme({ ...theme, bg: event.target.value })} /></label>
                  </div>
                  <div className="scripture-theme-colors">
                    <label>Align
                      <select aria-label="Verse text alignment" className="input" value={theme.textAlign || 'center'} onChange={(event) => setTheme({ ...theme, textAlign: event.target.value as 'left' | 'center' | 'right' })}>
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                  </div>
                  <label>Vertical Position<select className="input" aria-label="Verse vertical position" value={theme.verticalAlign || 'center'} onChange={(event) => setTheme({ ...theme, verticalAlign: event.target.value as 'top' | 'center' | 'bottom', textBoxY: undefined })}><option value="top">Top Half</option><option value="center">Center</option><option value="bottom">Bottom Half</option></select></label>
                  <label>Content Width · {theme.textBoxWidth ?? 90}%<input type="range" aria-label="Verse content width" min={40} max={100} value={theme.textBoxWidth ?? 90} onChange={(event) => setTheme({ ...theme, textBoxWidth: Number(event.target.value) })} /></label>
                  <label>Content Height · {theme.textBoxHeight ?? 70}%<input type="range" aria-label="Verse content height" min={25} max={100} value={theme.textBoxHeight ?? 70} onChange={(event) => setTheme({ ...theme, textBoxHeight: Number(event.target.value) })} /></label>
                  <div className="scripture-theme-colors"><label>Horizontal offset<input type="range" aria-label="Verse horizontal offset" min={0} max={100 - (theme.textBoxWidth ?? 90)} value={theme.textBoxX ?? (100 - (theme.textBoxWidth ?? 90)) / 2} onChange={(event) => setTheme({ ...theme, textBoxX: Number(event.target.value) })} /></label><label>Vertical offset<input type="range" aria-label="Verse vertical offset" min={0} max={100 - (theme.textBoxHeight ?? 70)} value={theme.textBoxY ?? (theme.verticalAlign === 'top' ? 6 : theme.verticalAlign === 'bottom' ? 94 - (theme.textBoxHeight ?? 70) : (100 - (theme.textBoxHeight ?? 70)) / 2)} onChange={(event) => setTheme({ ...theme, textBoxY: Number(event.target.value) })} /></label></div>
                  <button className="text-button" onClick={() => setTheme({ ...theme, textBoxX: undefined, textBoxY: undefined })}>Reset offsets</button>
                  <label>Background media path<input className="input" aria-label="Verse background path" value={theme.backgroundImage?.startsWith('data:') ? 'Imported browser media' : theme.backgroundImage || ''} readOnly={theme.backgroundImage?.startsWith('data:')} placeholder="File path or HTTPS URL" onChange={(event) => setTheme({ ...theme, backgroundImage: event.target.value, backgroundType: presentationMediaType(event.target.value), gradient: '' })} /></label>
                  <div className="scripture-theme-colors"><button className="soft-button" onClick={() => { void chooseBackground() }}>Choose image or video</button><button className="text-button" onClick={() => setTheme({ ...theme, backgroundImage: '', backgroundType: undefined })}>Remove background</button></div>
                  <small>Theme changes apply immediately to the selected verse, including when it is already live.</small>
                </div>
              )}

              <button className="send-projector-btn" onClick={sendToProjector}>
                <AppIcon name="send" size={15} /> {selectedVerses.length > 1 ? 'Send passage to projector' : 'Send to Projector'}
              </button>

              <button className="ghost-button" onClick={addToSchedule}>
                <AppIcon name="queue" size={15} /> Add to Schedule
              </button>
            </div>

            <div className="inspector-meta-grid">
              <div className="meta-card">
                <div className="meta-card-label">Word Count</div>
                <div className="meta-card-value">{wordCount}</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Style</div>
                <div className="meta-card-value">Lyric Bold</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Motion</div>
                <div className="meta-card-value">Static</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Translation</div>
                <div className="meta-card-value">{selectedTranslation.toUpperCase()}</div>
              </div>
            </div>

            <div className="projection-preview" aria-label="Scripture projection preview">
              <SceneRenderer scene={createGeneratedTextScene({ projectId: 0, cueId: 0, title: selection.reference, text: selection.text || selectedVerse.text, theme: theme as unknown as Record<string, unknown>, order: 1, kind: 'scripture', reference: `${selection.reference} · ${selectedTranslation}`, slideIndex: 1 })} />
              <span className="preview-label">Preview{dualMode && secondTranslation ? ' · Dual' : ''}</span>
            </div>
          </>
        ) : (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: 8 }}>📖</div>
            Select a verse to see details and send to projector
          </div>
        )}
        </>}
        {toast && (
          <div style={{ padding: '8px 14px 14px' }}>
            <div className="ui-inline-notice">
              <strong>{toast.title}</strong>
              {toast.detail ? <small>{toast.detail}</small> : null}
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}
