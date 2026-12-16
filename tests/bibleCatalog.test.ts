import { parseGetbibleFormat, parseGetbibleV2Format, parseThiagoFormat } from '../src/main/bibleCatalog'

const thiago = [
  { abbrev: 'gn', name: 'Genesis', chapters: [['In the beginning.', 'And the earth.'], ['Thus the heavens.']] },
  { abbrev: '1sm', name: '1 Samuel', chapters: [['Samuel begins.']] },
  { abbrev: 'sl', name: 'Psalms', chapters: [['The LORD is my shepherd.']] },
]

test('parses chapter arrays of strings and numbers verses from their position', () => {
  expect(parseThiagoFormat(thiago, 'KJV')).toEqual([
    { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning.' },
    { book: 'Genesis', chapter: 1, verse: 2, text: 'And the earth.' },
    { book: 'Genesis', chapter: 2, verse: 1, text: 'Thus the heavens.' },
    { book: '1 Samuel', chapter: 1, verse: 1, text: 'Samuel begins.' },
    { book: 'Psalms', chapter: 1, verse: 1, text: 'The LORD is my shepherd.' },
  ])
  expect(parseThiagoFormat({ books: thiago })).toHaveLength(5)
})

test('supports explicit chapter and verse objects and normalizes book names', () => {
  expect(parseThiagoFormat([{ name: '1_Samuel', chapters: [{ chapter: 3, verses: [{ verse: 4, text: '  Samuel.  ' }, { v: 5, t: 'Here am I.' }] }] }])).toEqual([
    { book: '1 Samuel', chapter: 3, verse: 4, text: 'Samuel.' },
    { book: '1 Samuel', chapter: 3, verse: 5, text: 'Here am I.' },
  ])
})

test('supports getbible variants, removes markup, and skips invalid entries', () => {
  expect(parseGetbibleFormat({ John: { 3: [{ verse: 16, text: '<i>For God.</i>' }, { verse: 0, text: 'Skip' }] } })).toEqual([{ book: 'John', chapter: 3, verse: 16, text: 'For God.' }])
  expect(parseGetbibleV2Format({ books: [{ name: 'Psalm', chapters: [{ chapter: 23, verses: [{ verse: 1, text: '<b>The LORD.</b>' }, { verse: 2, text: '' }] }] }] })).toEqual([{ book: 'Psalms', chapter: 23, verse: 1, text: 'The LORD.' }])
})
