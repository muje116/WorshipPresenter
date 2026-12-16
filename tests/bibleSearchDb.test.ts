import fs from 'fs'
import os from 'os'
import path from 'path'

let mockUserData = ''
jest.mock('electron', () => ({ app: { getPath: () => mockUserData, getAppPath: () => process.cwd() } }))
import { db, initDB } from '../src/main/db'
import { searchBibleVerses } from '../src/main/bibleSearch'

beforeAll(async () => { mockUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-search-')); await initDB() })
afterAll(() => { if (db?.open) db.close(); fs.rmSync(mockUserData, { recursive: true, force: true }) })

const translation = () => (db.prepare("SELECT id FROM bibles WHERE translation = 'KJV'").get() as { id: number }).id

test('native search supports references, aliases and a verse range in canonical order', () => {
  const id = translation()
  expect(searchBibleVerses(db, 'John 3:16', id)[0]).toMatchObject({ book: 'John', chapter: 3, verse: 16 })
  expect(searchBibleVerses(db, 'Jn 3:16-18', id).map((verse) => verse.verse)).toEqual([16, 17, 18])
  expect(searchBibleVerses(db, 'Psalm 23:1', id)[0].text).toContain('shepherd')
  expect(searchBibleVerses(db, 'John 3:16', 98765)).toEqual([])
})

test('native search only returns verses matching every term, book scope, and quoted phrase', () => {
  const id = translation()
  const results = searchBibleVerses(db, 'John everlasting', id)
  expect(results.length).toBeGreaterThan(0)
  expect(results.every((verse) => verse.book === 'John' && /everlasting/i.test(verse.text))).toBe(true)
  expect(searchBibleVerses(db, '"The LORD is my shepherd"', id)[0]).toMatchObject({ book: 'Psalms', chapter: 23, verse: 1 })
  expect(searchBibleVerses(db, 'zzzz-not-a-real-word', id)).toEqual([])
})
