import { formatScriptureSelection, matchingBibleBooks, parseScriptureSearch, searchScriptureVerses } from '../src/shared/scriptureSearch'
import { filterSongs } from '../src/renderer/app/services/songSearch'

const verses = [
  { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning God created the heaven and the earth.' },
  { book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world, that he gave his only begotten Son.' },
  { book: 'John', chapter: 3, verse: 17, text: 'For God sent not his Son into the world to condemn the world.' },
  { book: 'John', chapter: 3, verse: 18, text: 'He that believeth on him is not condemned.' },
  { book: 'Psalms', chapter: 23, verse: 1, text: 'The LORD is my shepherd; I shall not want.' },
]

test('parses references, aliases, ranges, and lists without requiring Enter', () => {
  expect(parseScriptureSearch('Jn 3:16-18')).toEqual({ kind: 'reference', book: 'John', chapter: 3, verses: [16, 17, 18] })
  expect(parseScriptureSearch('Psalm 23:1')).toEqual({ kind: 'reference', book: 'Psalms', chapter: 23, verses: [1] })
  expect(parseScriptureSearch('1st Corinthians 13:4, 6-7')).toEqual({ kind: 'reference', book: '1 Corinthians', chapter: 13, verses: [4, 6, 7] })
  expect(parseScriptureSearch('John chapter three verse sixteen')).toEqual({ kind: 'reference', book: 'John', chapter: 3, verses: [16] })
  expect(parseScriptureSearch('John chapter 3 verse 16')).toEqual({ kind: 'reference', book: 'John', chapter: 3, verses: [16] })
  expect(searchScriptureVerses(verses, 'John 3:16-17')).toEqual(verses.slice(1, 3))
  expect(searchScriptureVerses(verses, 'John')).toEqual(verses.slice(1, 4))
  expect(matchingBibleBooks('Jo')).toEqual(['Joshua', 'Job', 'Joel', 'Jonah', 'John'])
})

test('filters words and quoted phrases, including a book-scoped text query', () => {
  expect(searchScriptureVerses(verses, 'God world')).toEqual(verses.slice(1, 3))
  expect(searchScriptureVerses(verses, 'John condemned')).toEqual([verses[3]])
  expect(searchScriptureVerses(verses, '"The LORD is my shepherd"')).toEqual([verses[4]])
  expect(searchScriptureVerses(verses, 'not a real phrase')).toEqual([])
})

test('formats multi-selection as a single passage in canonical order, deduplicating and grouping gaps', () => {
  const selection = formatScriptureSelection([verses[3], verses[1], verses[2], verses[1]])
  expect(selection.reference).toBe('John 3:16–18')
  expect(selection.text).toContain('16 For God')
  expect(selection.text).toContain('18 He that')
  expect(selection.verses).toHaveLength(3)
  expect(formatScriptureSelection([verses[3], verses[1]]).reference).toBe('John 3:16, 18')
  expect(formatScriptureSelection([verses[0], verses[1]]).reference).toBe('Genesis 1:1; John 3:16')
})

test('song search matches title, artist, and lyrics while ignoring markup/chords and requiring all words', () => {
  const songs = [
    { title: 'Amazing Grace', artist: 'John Newton', sections: [{ type: 'Verse', text: '<p>[C] Amazing grace, how sweet the sound</p>' }] },
    { title: 'Holy, Holy, Holy', artist: 'Reginald Heber', sections: [{ type: 'Chorus', text: 'Lord God Almighty' }] },
  ]
  expect(filterSongs(songs, 'sweet sound')).toEqual([songs[0]])
  expect(filterSongs(songs, 'newton')).toEqual([songs[0]])
  expect(filterSongs(songs, 'holy almighty')).toEqual([songs[1]])
  expect(filterSongs(songs, 'missing')).toEqual([])
  expect(filterSongs(songs, '  ')).toEqual(songs)
})
