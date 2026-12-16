import fs from 'fs'
import path from 'path'
import { canAutomaticallyPresent, formatScriptureReference, parseSpokenReferences, ScriptureMatcher } from '../src/shared/scriptureMatching'

const corpus = [
  { book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.' },
  { book: 'John', chapter: 3, verse: 17, text: 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.' },
  { book: 'John', chapter: 11, verse: 35, text: 'Jesus wept.' },
  { book: 'Psalms', chapter: 23, verse: 1, text: 'The LORD is my shepherd; I shall not want.' },
  { book: '1 Corinthians', chapter: 13, verse: 4, text: 'Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up.' },
  { book: '1 Corinthians', chapter: 13, verse: 5, text: 'Doth not behave itself unseemly, seeketh not her own, is not easily provoked, thinketh no evil.' },
]

const matcher = new ScriptureMatcher(corpus)

describe('spoken scripture references', () => {
  test.each([
    ['Please read John 3:16 today.', 'John', 3, 16, undefined],
    ['John chapter three verse sixteen', 'John', 3, 16, undefined],
    ['John three sixteen', 'John', 3, 16, undefined],
    ['Psalm 23:1', 'Psalms', 23, 1, undefined],
    ['1 Cor. 13:4-5', '1 Corinthians', 13, 4, 5],
    ['first Corinthians chapter thirteen verses four to five', '1 Corinthians', 13, 4, 5],
    ['II Corinthians 5:17', '2 Corinthians', 5, 17, undefined],
    ['First John chapter four verse seven', '1 John', 4, 7, undefined],
    ['Psalm one hundred and nineteen verse one hundred and five', 'Psalms', 119, 105, undefined],
    ['Psalm 119:105', 'Psalms', 119, 105, undefined],
  ])('parses %s', (text, book, chapter, verse, endVerse) => {
    const result = parseSpokenReferences(text)[0]
    expect(result).toMatchObject({ book, chapter, verse })
    expect(result.endVerse).toBe(endVerse)
  })

  test('does not interpret ordinary speech as a chapter-only reference', () => {
    expect(parseSpokenReferences('John has 3 apples and 16 oranges')).toEqual([])
    expect(parseSpokenReferences('John 3')).toEqual([])
  })

  test('formats and resolves a passage range without losing verse numbers', () => {
    const result = matcher.match('Read 1 Corinthians 13:4-5')[0]
    expect(result.reference).toBe('1 Corinthians 13:4–5')
    expect(result.text).toContain('4 Charity')
    expect(result.text).toContain('5 Doth')
    expect(result.kind).toBe('reference')
    expect(result.confidence).toBe(1)
    expect(formatScriptureReference({ book: 'John', chapter: 3, verse: 16 })).toBe('John 3:16')
  })
})

describe('quoted scripture matching', () => {
  test('finds distinctive quotations and short verses', () => {
    expect(matcher.match('Jesus wept')[0]).toMatchObject({ reference: 'John 11:35', kind: 'quote' })
    expect(matcher.match('The Lord is my shepherd')[0]).toMatchObject({ reference: 'Psalms 23:1', kind: 'quote' })
    expect(matcher.match('For God so loved the world')[0]).toMatchObject({ reference: 'John 3:16', kind: 'quote' })
  })

  test('does not auto-display ambiguous or weak matches', () => {
    const quote = matcher.match('For God so loved the world')[0]
    expect(canAutomaticallyPresent(quote, 1)).toBe(false)
    expect(canAutomaticallyPresent(quote, 2)).toBe(true)
    expect(canAutomaticallyPresent({ ...quote, ambiguous: true }, 3)).toBe(false)
    expect(canAutomaticallyPresent(matcher.match('John 3:16')[0])).toBe(true)
  })

  test('ignores unrelated speech and prioritizes explicit references', () => {
    expect(matcher.match('We will meet at the church tomorrow morning')).toEqual([])
    const result = matcher.match('Jesus wept and then read John 3:16')
    expect(result[0]).toMatchObject({ reference: 'John 3:16', kind: 'reference' })
  })

  test('bundled KJV contains all books and resolves popular references offline', () => {
    const rows = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/bibles/kjv.json'), 'utf8')) as Array<[string, number, number, string]>
    expect(rows).toHaveLength(31102)
    expect(new Set(rows.map((row) => row[0])).size).toBe(66)
    const full = new ScriptureMatcher(rows.map(([book, chapter, verse, text]) => ({ book, chapter, verse, text })))
    expect(full.match('John 3:16')[0].text).toContain('everlasting life')
    expect(full.match('Jesus wept')[0].reference).toBe('John 11:35')
    expect(full.match('The Lord is my shepherd')[0].reference).toBe('Psalms 23:1')
  })
})
