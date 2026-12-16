import { canonicalBibleBook, type ScriptureVerse } from '../shared/scriptureMatching'

const cleanText = (value: unknown): string => typeof value === 'string' ? value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : ''
const positiveInteger = (value: unknown): number => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : 0
}

/** thiagobodruk/bible: books have chapters as arrays of verse strings. */
export function parseThiagoFormat(data: any, _translationCode?: string): ScriptureVerse[] {
  const result: ScriptureVerse[] = []
  const books = Array.isArray(data?.books) ? data.books : Array.isArray(data) ? data : []
  for (const book of books) {
    if (!book || typeof book !== 'object') continue
    const rawName = String(book.name || book.book || '').trim()
    const name = canonicalBibleBook(rawName) || canonicalBibleBook(String(book.abbrev || '')) || rawName
    if (!name || !Array.isArray(book.chapters)) continue
    for (const [chapterIndex, chapter] of book.chapters.entries()) {
      const chapterNumber = Array.isArray(chapter) ? chapterIndex + 1 : positiveInteger(chapter?.chapter) || chapterIndex + 1
      const verses = Array.isArray(chapter) ? chapter : Array.isArray(chapter?.verses) ? chapter.verses : []
      for (const [verseIndex, entry] of verses.entries()) {
        const verse = typeof entry === 'string' ? verseIndex + 1 : positiveInteger(entry?.verse ?? entry?.v) || verseIndex + 1
        const text = typeof entry === 'string' ? cleanText(entry) : cleanText(entry?.text ?? entry?.t)
        if (text) result.push({ book: name, chapter: chapterNumber, verse, text })
      }
    }
  }
  return result
}

export function parseGetbibleFormat(data: any, _translationCode?: string): ScriptureVerse[] {
  const result: ScriptureVerse[] = []
  if (!data || typeof data !== 'object') return result
  for (const [bookKey, bookData] of Object.entries(data)) {
    if (!bookData || typeof bookData !== 'object') continue
    const name = canonicalBibleBook(bookKey) || bookKey
    for (const [chapterKey, verses] of Object.entries(bookData)) {
      const chapter = positiveInteger(chapterKey)
      if (!chapter || !Array.isArray(verses)) continue
      for (const [index, entry] of verses.entries()) {
        const verse = typeof entry === 'string' ? index + 1 : positiveInteger(entry?.verse ?? entry?.v)
        const text = typeof entry === 'string' ? cleanText(entry) : cleanText(entry?.text ?? entry?.t)
        if (verse && text) result.push({ book: name, chapter, verse, text })
      }
    }
  }
  return result
}

export function parseGetbibleV2Format(data: any): ScriptureVerse[] {
  const result: ScriptureVerse[] = []
  const books = Array.isArray(data?.books) ? data.books : []
  for (const book of books) {
    const rawName = String(book?.name || '').trim()
    const name = canonicalBibleBook(rawName) || rawName
    if (!name || !Array.isArray(book?.chapters)) continue
    for (const chapterEntry of book.chapters) {
      const chapter = positiveInteger(chapterEntry?.chapter)
      if (!chapter || !Array.isArray(chapterEntry?.verses)) continue
      for (const entry of chapterEntry.verses) {
        const verse = positiveInteger(entry?.verse)
        const text = cleanText(entry?.text)
        if (verse && text) result.push({ book: name, chapter, verse, text })
      }
    }
  }
  return result
}
