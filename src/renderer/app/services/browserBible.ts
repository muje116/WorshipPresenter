import type { ScriptureVerse } from '../../../shared/scriptureMatching'
import { BIBLE_BOOK_NAMES } from '../../../shared/scriptureMatching'
import { searchScriptureVerses } from '../../../shared/scriptureSearch'

let corpus: Promise<ScriptureVerse[]> | undefined
export const browserBibleVerses = (): Promise<ScriptureVerse[]> => {
  if (!corpus) corpus = fetch('/assets/bibles/kjv.json').then((response) => {
    if (!response.ok) throw new Error('The bundled KJV could not be loaded.')
    return response.json()
  }).then((rows: Array<[string, number, number, string]>) => rows.map(([book, chapter, verse, text]) => ({ book, chapter, verse, text }))).catch((error) => { corpus = undefined; throw error })
  return corpus
}

export const browserBible = {
  async listTranslations() { return [{ id: 1, code: 'KJV', name: 'King James Version', language: 'en', verseCount: 31102 }] },
  async getBooks() { return BIBLE_BOOK_NAMES },
  async getChapters(book: string) { return [...new Set((await browserBibleVerses()).filter((verse) => verse.book === book).map((verse) => verse.chapter))] },
  async getVerses(book: string, chapter: number) { return (await browserBibleVerses()).filter((verse) => verse.book === book && verse.chapter === chapter) },
  async search(query: string) { return searchScriptureVerses(await browserBibleVerses(), query) },
  async getOnlineSources() { return [] },
}

export const bibleApi = () => (typeof window !== 'undefined' ? (window as any).worship?.bibles : undefined)
export const searchBible = async (query: string, translationId?: number): Promise<ScriptureVerse[]> => {
  const api = bibleApi()
  if (api?.search) return (await api.search(query, translationId)) || []
  if (typeof window === 'undefined' || (window as any).worship) return []
  return browserBible.search(query)
}
