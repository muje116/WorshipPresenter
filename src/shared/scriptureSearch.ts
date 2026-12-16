import { BIBLE_BOOK_NAMES, canonicalBibleBook, normalizeScriptureText, parseSpokenReferences, ScriptureVerse } from './scriptureMatching'

export type ScriptureSearch = { kind: 'reference'; book: string; chapter?: number; verses?: number[] } | { kind: 'text'; terms: string[]; book?: string; phrase?: string }

const number = (value: string): number | undefined => {
  if (!/^\d{1,3}$/.test(value)) return undefined
  const parsed = Number(value)
  return parsed > 0 && parsed <= 176 ? parsed : undefined
}

const bookPrefix = (value: string): { book: string; rest: string } | undefined => {
  const words = value.trim().split(/\s+/)
  for (let length = Math.min(words.length, 4); length > 0; length--) {
    const raw = words.slice(0, length).join(' ')
    const book = canonicalBibleBook(raw.replace(/\.$/, ''))
    if (book) return { book, rest: words.slice(length).join(' ') }
  }
  return undefined
}

export const parseScriptureSearch = (raw: string): ScriptureSearch | null => {
  const value = String(raw || '').trim().replace(/[–—−]/g, '-').replace(/\s+/g, ' ')
  if (!value) return null
  const exactBook = canonicalBibleBook(value.replace(/\.$/, ''))
  if (exactBook) return { kind: 'reference', book: exactBook }
  const spoken = parseSpokenReferences(value)
  if (spoken.length === 1 && spoken[0].start === 0 && spoken[0].end === value.length) {
    const reference = spoken[0]
    return { kind: 'reference', book: reference.book, chapter: reference.chapter, verses: Array.from({ length: (reference.endVerse || reference.verse) - reference.verse + 1 }, (_, index) => reference.verse + index) }
  }
  const numeric = value.match(/^(.+?)(?:\s*\.?\s*)(\d{1,3})(?:(?:\s*[:.]\s*|\s+(?:verse|verses|v)\.?\s+|\s+)(\d{1,3}(?:\s*(?:(?:[-,]|to|through|thru)\s*\d{1,3})*)))?$/i)
  if (numeric) {
    const book = canonicalBibleBook(numeric[1].trim().replace(/\.$/, ''))
    const chapter = number(numeric[2])
    if (book && chapter) {
      if (!numeric[3]) return { kind: 'reference', book, chapter }
      const verses = new Set<number>()
      const parts = numeric[3].split(',').map((part) => part.trim())
      for (const part of parts) {
        const range = part.split(/\s*(?:-|to|through|thru)\s*/i)
        const start = number(range[0])
        const end = range[1] ? number(range[1]) : start
        if (!start || !end || end < start) return { kind: 'text', terms: normalizeScriptureText(value).split(' ').filter(Boolean) }
        for (let verse = start; verse <= end; verse++) verses.add(verse)
      }
      return { kind: 'reference', book, chapter, verses: [...verses] }
    }
  }
  const chapter = value.match(/^(.+?)\s+(?:chapter|chap)\.?\s+(\d{1,3})(?:\s+(?:verse|verses|v)\.?\s+(\d{1,3})(?:\s*(?:-|to)\s*(\d{1,3}))?)?$/i)
  if (chapter) {
    const book = canonicalBibleBook(chapter[1].trim())
    if (book && number(chapter[2])) return parseScriptureSearch(`${book} ${chapter[2]}${chapter[3] ? `:${chapter[3]}${chapter[4] ? `-${chapter[4]}` : ''}` : ''}`)
  }
  const prefix = bookPrefix(value)
  const text = prefix?.rest || value
  const quoted = text.match(/^["“](.*)["”]$/)
  const phrase = quoted ? normalizeScriptureText(quoted[1]) : undefined
  const terms = (phrase || normalizeScriptureText(text)).split(' ').filter(Boolean)
  if (!terms.length) return null
  return { kind: 'text', terms, ...(prefix?.rest ? { book: prefix.book } : {}), ...(phrase ? { phrase } : {}) }
}

export const matchingBibleBooks = (query: string): string[] => {
  const value = String(query || '').trim().toLowerCase().replace(/\.$/, '')
  if (value.length < 2 || /\d/.test(value)) return []
  const exact = canonicalBibleBook(value)
  if (exact) return [exact]
  return BIBLE_BOOK_NAMES.filter((book) => book.toLowerCase().startsWith(value)).slice(0, 8)
}

export const scriptureVerseKey = (verse: Pick<ScriptureVerse, 'book' | 'chapter' | 'verse'>): string => `${verse.book}:${verse.chapter}:${verse.verse}`

export const sortScriptureVerses = (verses: ScriptureVerse[]): ScriptureVerse[] => [...verses].sort((a, b) => {
  const ai = BIBLE_BOOK_NAMES.indexOf(a.book)
  const bi = BIBLE_BOOK_NAMES.indexOf(b.book)
  return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || a.book.localeCompare(b.book) || a.chapter - b.chapter || a.verse - b.verse
})

export const searchScriptureVerses = (verses: ScriptureVerse[], raw: string, limit = 100): ScriptureVerse[] => {
  const parsed = parseScriptureSearch(raw)
  if (!parsed) return []
  if (parsed.kind === 'reference') {
    const result = verses.filter((verse) => verse.book === parsed.book && (parsed.chapter == null || verse.chapter === parsed.chapter) && (!parsed.verses || parsed.verses.includes(verse.verse)))
    return sortScriptureVerses(result).slice(0, parsed.verses ? 176 : limit)
  }
  const result = verses.filter((verse) => {
    if (parsed.book && verse.book !== parsed.book) return false
    const text = normalizeScriptureText(verse.text)
    return parsed.phrase ? text.includes(parsed.phrase) : parsed.terms.every((term) => text.includes(term))
  })
  return sortScriptureVerses(result).slice(0, limit)
}

export const formatScriptureSelection = (raw: ScriptureVerse[]): { reference: string; text: string; verses: ScriptureVerse[] } => {
  const verses = sortScriptureVerses(Array.from(new Map(raw.map((verse) => [scriptureVerseKey(verse), verse])).values()))
  if (!verses.length) return { reference: '', text: '', verses }
  if (verses.length === 1) return { reference: `${verses[0].book} ${verses[0].chapter}:${verses[0].verse}`, text: verses[0].text, verses }
  const groups = new Map<string, ScriptureVerse[]>()
  for (const verse of verses) {
    const key = `${verse.book}:${verse.chapter}`
    const current = groups.get(key) || []
    current.push(verse)
    groups.set(key, current)
  }
  const labels = [...groups.values()].map((group) => {
    const ranges: string[] = []
    for (let index = 0; index < group.length; index++) {
      const start = group[index].verse
      let end = start
      while (index + 1 < group.length && group[index + 1].verse === end + 1) { index++; end = group[index].verse }
      ranges.push(start === end ? String(start) : `${start}–${end}`)
    }
    return `${group[0].book} ${group[0].chapter}:${ranges.join(', ')}`
  })
  const reference = labels.join('; ')
  const text = verses.map((verse) => `${groups.size === 1 ? verse.verse : `${verse.book} ${verse.chapter}:${verse.verse}`} ${verse.text}`).join('\n')
  return { reference, text, verses }
}
