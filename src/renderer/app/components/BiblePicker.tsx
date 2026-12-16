import React, { useEffect, useState } from 'react'
import { useStore } from '../store'
import { dbService } from '../services/db'
import { AppIcon } from './ui'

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

const ALL_BOOKS = [...OT_BOOKS, ...NT_BOOKS]

const uniqueTranslations = (items: Translation[]): Translation[] => {
  const seen = new Set<string>()
  return items.filter((item) => {
    const code = String(item.code || '').trim().toUpperCase()
    if (!code || item.verseCount === 0 || seen.has(code)) return false
    seen.add(code)
    return true
  }).map((item) => ({ ...item, code: String(item.code).trim().toUpperCase() }))
}

export const BiblePicker: React.FC<{ onQueueScripture?: (cue: { title: string; text: string; reference: string; translation?: string }) => Promise<void> | void; onOpenLiveScripture?: () => void; onSendVerse?: (verse: { book: string; chapter: number; verse: number; text: string }, translation: string) => boolean | void }> = ({ onQueueScripture, onOpenLiveScripture, onSendVerse }) => {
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
  const [selectedVerse, setSelectedVerse] = useState<any | null>(null)
  const [otExpanded, setOtExpanded] = useState(true)
  const [ntExpanded, setNtExpanded] = useState(false)
  const [toast, setToast] = useState<{ title: string; detail?: string } | null>(null)
  const [pendingVerseNumber, setPendingVerseNumber] = useState<number | null>(null)
  const [showThemeEditor, setShowThemeEditor] = useState(false)
  const chapterRequestRef = React.useRef(0)
  const verseRequestRef = React.useRef(0)
  const secondVerseRequestRef = React.useRef(0)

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
    const translationsList = await window.worship.bibles.listTranslations()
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
        const sources = await window.worship.bibles.getOnlineSources()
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
      handleVerseSelect(verse)
      setPendingVerseNumber(null)
    }
  }, [pendingVerseNumber, verses])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!verses.length) return
      // Never steal keys from fields or from a focused control: Enter in the search box
      // must search, and arrows in a select must change the option, not move the verse.
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const node = event.target as HTMLElement | null
      const tag = node?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || node?.closest?.('[contenteditable="true"]')) return
      if (event.key === 'Enter' && (tag === 'button' || tag === 'a' || node?.closest?.('button, a'))) return
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        if (!selectedVerse) return handleVerseSelect(verses[0])
        const currentIndex = verses.findIndex((item) => item.verse === selectedVerse.verse)
        const nextIndex = Math.min(verses.length - 1, currentIndex + 1)
        handleVerseSelect(verses[nextIndex])
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        if (!selectedVerse) return handleVerseSelect(verses[0])
        const currentIndex = verses.findIndex((item) => item.verse === selectedVerse.verse)
        const prevIndex = Math.max(0, currentIndex - 1)
        handleVerseSelect(verses[prevIndex])
      }
      if (event.key === 'Enter' && selectedVerse) {
        event.preventDefault()
        sendToProjector()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [verses, selectedVerse, dualMode, secondTranslation, secondVerses, selectedTranslation])

  const loadChapters = async (book: string, translationId?: number) => {
    const requestId = chapterRequestRef.current + 1
    chapterRequestRef.current = requestId
    try {
      const chaptersList = await window.worship.bibles.getChapters(book, translationId)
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
      const versesList = await window.worship.bibles.getVerses(book, chapter, translation?.id)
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
      const versesList = await window.worship.bibles.getVerses(book, chapter, translation?.id)
      if (requestId === secondVerseRequestRef.current) setSecondVerses(versesList || [])
    } catch (error) {
      console.error('Failed to load second verses:', error)
      if (requestId === secondVerseRequestRef.current) setSecondVerses([])
    }
  }

  const handleSearch = async () => {
    if (!searchQuery.trim()) return
    const ref = searchQuery.trim().match(/^(.+?)\s+(\d+)(?::(\d+))?$/)
    if (ref) {
      const [, rawBook, rawChapter, rawVerse] = ref
      const matchedBook = ALL_BOOKS.find((book) => book.toLowerCase() === rawBook.toLowerCase())
      if (matchedBook) {
        setSelectedBook(matchedBook)
        setSelectedChapter(Number(rawChapter))
        setSearchResults([])
        if (rawVerse) setPendingVerseNumber(Number(rawVerse))
        return
      }
    }
    setIsSearching(true)
    try {
      const translation = translations.find(t => t.code === selectedTranslation)
      const results = await window.worship.bibles.search(searchQuery, translation?.id)
      setSearchResults(results || [])
    } catch (error) {
      console.error('Search failed:', error)
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }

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

  const getVerseContext = (verse: any) => ({
    book: verse?.book || selectedBook,
    chapter: Number(verse?.chapter || selectedChapter),
  })

  const buildVerseSlide = (verse: any): string => {
    const context = getVerseContext(verse)
    const mainLabel = selectedTranslation.toUpperCase() || 'TEXT'
    const lines = [
      `${context.book} ${context.chapter}:${verse.verse}`,
      `${mainLabel}: ${verse.text}`,
    ]
    if (dualMode && secondTranslation && secondTranslation !== selectedTranslation) {
      const secondary = secondVerses.find((item) => item.verse === verse.verse)
      if (secondary?.text) lines.push(`${secondTranslation.toUpperCase()}: ${secondary.text}`)
    }
    return lines.join('\n\n')
  }

  const handleVerseSelect = (verse: any) => {
    const context = getVerseContext(verse)
    setSelectedVerse(verse)
    if (verse?.book) setSelectedBook(context.book)
    if (verse?.chapter) setSelectedChapter(context.chapter)
    setCurrentSlide(buildVerseSlide(verse))
  }

  const sendVerseToProjector = async (verse: any) => {
    if (!verse) return
    const context = getVerseContext(verse)
    const slideText = buildVerseSlide(verse)
    if (onSendVerse) {
      const secondary = dualMode && secondTranslation && secondTranslation !== selectedTranslation ? secondVerses.find((item) => item.verse === verse.verse) : undefined
      const text = secondary?.text ? `${selectedTranslation.toUpperCase()}: ${verse.text}\n\n${secondTranslation.toUpperCase()}: ${secondary.text}` : String(verse.text || '')
      const result = onSendVerse({ book: context.book, chapter: context.chapter, verse: Number(verse.verse), text }, secondary?.text ? `${selectedTranslation} / ${secondTranslation}` : selectedTranslation)
      if (result === false) { setToast({ title: 'Presentation paused', detail: 'Resume before sending scripture live' }); return }
      setToast({ title: 'Verse sent live', detail: `${context.book} ${context.chapter}:${verse.verse} · ${selectedTranslation.toUpperCase()}` })
      return
    }
    setCurrentSlide(slideText)
    setLiveSlide(slideText)
    let OUTPUT_IDS = [1, 2]
    try {
      const windows = await window?.worship?.outputs?.list?.()
      if (Array.isArray(windows) && windows.length) {
        OUTPUT_IDS = windows.map((item: any) => Number(item.id)).filter(Boolean)
      }
    } catch {
      // keep fallback outputs
    }
    OUTPUT_IDS.forEach((id) => window?.worship?.outputs?.setState?.(id, { slideTitle: slideText }))
    setToast({ title: 'Verse sent live', detail: `${context.book} ${context.chapter}:${verse.verse} · ${selectedTranslation.toUpperCase()}` })
  }

  const sendToProjector = async () => {
    await sendVerseToProjector(selectedVerse)
  }

  const handleVerseDoubleClick = (verse: any) => {
    handleVerseSelect(verse)
    void sendVerseToProjector(verse)
  }

  const addToSchedule = async () => {
    if (!selectedVerse) return
    try {
      const context = getVerseContext(selectedVerse)
      const content = buildVerseSlide(selectedVerse)
      if (onQueueScripture) await onQueueScripture({ title: `${context.book} ${context.chapter}:${selectedVerse.verse}`, text: content, reference: `${context.book} ${context.chapter}:${selectedVerse.verse}`, translation: selectedTranslation })
      else {
        await dbService.schedule.addItem('scripture', content)
        const nextItems = await dbService.schedule.getItems()
        useStore.setState({ schedule: nextItems })
      }
      setToast({ title: 'Added to schedule', detail: `${context.book} ${context.chapter}:${selectedVerse.verse}` })
    } catch (error) {
      console.error('Failed to add to schedule:', error)
    }
  }

  const formatVerseForSharing = (verse: any) => {
    const context = getVerseContext(verse)
    const reference = `${context.book} ${context.chapter}:${verse.verse}`
    return { reference, text: `"${verse.text}" — ${reference} (${selectedTranslation.toUpperCase()})` }
  }

  const copyVerse = async () => {
    if (!selectedVerse) return
    const { reference, text } = formatVerseForSharing(selectedVerse)
    try {
      await navigator.clipboard.writeText(text)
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
        await navigator.clipboard.writeText(text)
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
    if (!selectedVerse) return
    await saveVersesToCollection([collectionItemFromVerse(selectedVerse)])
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
    setSearchResults([])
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

  const wordCount = selectedVerse ? selectedVerse.text.split(/\s+/).filter(Boolean).length : 0

  return (
    <div className="workspace-grid workspace-scripture">
      {/* LEFT: Explorer Panel */}
      <aside className="panel explorer-panel">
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

        <div className="explorer-section-header" onClick={() => setOtExpanded(!otExpanded)}>
          <span className={`chevron ${otExpanded ? 'open' : ''}`}>▶</span>
          Old Testament
        </div>
        {otExpanded && (
          <div className="book-list">
            {OT_BOOKS.map(book => (
              <button key={book} className={`book-item ${selectedBook === book ? 'active' : ''}`} onClick={() => { setSelectedBook(book); setSelectedVerse(null); setSearchResults([]) }}>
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
              <button key={book} className={`book-item ${selectedBook === book ? 'active' : ''}`} onClick={() => { setSelectedBook(book); setSelectedVerse(null); setSearchResults([]) }}>
                {book}
              </button>
            ))}
          </div>
        )}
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
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder={`${selectedBook} 1:1`}
          />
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
          <button className="soft-button" disabled={!selectedVerse || !selectedCollectionId} onClick={() => { void saveSelectedVerseToCollection() }}>Save verse</button>
          <button className="soft-button" disabled={!verses.length || !selectedCollectionId} onClick={() => { void saveChapterToCollection() }}>Save chapter</button>
          <button className="text-button" onClick={() => { setCollectionDraft({ name: '' }); setScriptureView('collections') }}>New collection</button>
        </div>

        {/* Book title and chapter chips */}
        <h2 className="scripture-book-title">{selectedBook}</h2>
        <p className="scripture-book-subtitle">Select a chapter to begin</p>

        <div className="chapter-chip-grid">
          {chapters.map(ch => (
            <button key={ch} className={`chapter-chip ${selectedChapter === ch ? 'active' : ''}`} onClick={() => { setSelectedChapter(ch); setSelectedVerse(null); setSearchResults([]) }}>
              {ch}
            </button>
          ))}
        </div>

        {/* Verse reader */}
        <div className="verse-reader">
          {/* Chapter / Translation label */}
          {verses.length > 0 && (
            <div className="verse-chapter-label">
              <span className="verse-chapter-pill">Chapter {selectedChapter}</span>
              <span className="verse-chapter-pill">{selectedTranslation.toUpperCase()}</span>
            </div>
          )}

          {/* Search Results */}
          {searchResults.length > 0 ? (
            searchResults.map((result, idx) => (
              <div
                key={idx}
                className={`verse-row ${selectedVerse === result ? 'selected' : ''}`}
                onClick={() => handleVerseSelect(result)}
                onDoubleClick={() => handleVerseDoubleClick(result)}
                title="Click to preview · double-click to send live"
              >
                <span className="verse-number">{result.verse}</span>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--primary)', marginBottom: 4 }}>{result.book} {result.chapter}:{result.verse}</div>
                  <div className="verse-text">{result.text}</div>
                </div>
              </div>
            ))
          ) : verses.length > 0 ? (
            verses.map((verse, index) => (
              <div
                key={verse.verse}
                className={`verse-row ${selectedVerse?.verse === verse.verse ? 'selected' : ''}`}
                onClick={() => handleVerseSelect(verse)}
                onDoubleClick={() => handleVerseDoubleClick(verse)}
                title="Click to preview · double-click to send live"
              >
                <span className="verse-number">{verse.verse}</span>
                <div style={{ flex: 1 }}>
                  <div className="verse-text">{verse.text}</div>
                  {dualMode && secondVerses.length > 0 && (
                    <div className="verse-text-secondary">
                      {secondVerses.find(v => v.verse === verse.verse)?.text}
                    </div>
                  )}
                </div>
                <div className="verse-row-hotkeys">
                  {selectedVerse?.verse === verse.verse ? (
                    <button className="soft-button" onClick={(event) => { event.stopPropagation(); sendToProjector() }}><AppIcon name="send" size={13} /> Live</button>
                  ) : (
                    <button className="soft-button" onClick={(event) => {
                      event.stopPropagation()
                      if (index + 1 < verses.length) handleVerseSelect(verses[index + 1])
                    }}><AppIcon name="chevron" size={13} /> Next</button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '2rem', marginBottom: 8 }}>📖</div>
              <div style={{ fontSize: '0.85rem' }}>Select a book and chapter to view verses</div>
              <div style={{ fontSize: '0.72rem', marginTop: 4 }}>Or search for specific text</div>
            </div>
          )}
        </div>
        </>}
      </section>

      {/* RIGHT: Inspector Panel */}
      <aside className="panel scripture-inspector">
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
              <div className="verse-card-ref">{selectedBook} {selectedChapter}:{selectedVerse.verse}</div>
              <div className="verse-card-text">"{selectedVerse.text}"</div>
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
                  <input
                    type="range"
                    min={28}
                    max={90}
                    value={theme.fontSize}
                    onChange={(event) => setTheme({ ...theme, fontSize: Number(event.target.value) })}
                  />
                  <div className="scripture-theme-colors">
                    <label>Text <input type="color" value={theme.color} onChange={(event) => setTheme({ ...theme, color: event.target.value })} /></label>
                    <label>Background <input type="color" value={theme.bg} onChange={(event) => setTheme({ ...theme, bg: event.target.value })} /></label>
                  </div>
                  <div className="scripture-theme-colors">
                    <label>Align
                      <select className="input" value={theme.textAlign || 'center'} onChange={(event) => setTheme({ ...theme, textAlign: event.target.value as 'left' | 'center' | 'right' })}>
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                  </div>
                  <small>Theme changes apply immediately to all projected text, including the verse already on screen.</small>
                </div>
              )}

              <button className="send-projector-btn" onClick={sendToProjector}>
                <AppIcon name="send" size={15} /> Send to Projector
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

            <div className="projection-preview">
              <div className="preview-text">
                {selectedVerse.text.slice(0, 80)}{selectedVerse.text.length > 80 ? '...' : ''}
                {dualMode && secondTranslation && secondTranslation !== selectedTranslation && (() => {
                  const secondary = secondVerses.find((item) => item.verse === selectedVerse.verse)
                  if (!secondary?.text) return null
                  return (
                    <>
                      <br />
                      <span style={{ opacity: 0.75, fontSize: '0.9em' }}>
                        {secondTranslation.toUpperCase()}: {secondary.text.slice(0, 80)}{secondary.text.length > 80 ? '...' : ''}
                      </span>
                    </>
                  )
                })()}
              </div>
              <span className="preview-label">Preview{dualMode && secondTranslation ? ' · Dual' : ''}</span>
            </div>
          </>
        ) : (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: 8 }}>📖</div>
            Select a verse to see details and send to projector
          </div>
        )}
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
