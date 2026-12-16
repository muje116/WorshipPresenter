export type ScriptureVerse = { book: string; chapter: number; verse: number; text: string }
export type ScriptureReference = { book: string; chapter: number; verse: number; endVerse?: number; start: number; end: number }
export type VerseMatch = {
  reference: string
  book: string
  chapter: number
  verse: number
  endVerse?: number
  text: string
  kind: 'reference' | 'quote'
  confidence: number
  matchedWords: number
  ambiguous?: boolean
}

const BOOKS: Array<[string, string[]]> = [
  ['Genesis', ['gen', 'ge', 'gn']], ['Exodus', ['exod', 'exo', 'ex']], ['Leviticus', ['lev', 'le']],
  ['Numbers', ['num', 'nu', 'nm']], ['Deuteronomy', ['deut', 'deu', 'dt']], ['Joshua', ['josh', 'jos']],
  ['Judges', ['judg', 'jdg', 'jg']], ['Ruth', ['ru']], ['1 Samuel', ['samuel', '1 sam', '1 sa', '1 sm', '1sam', 'i sam', 'i samuel']],
  ['2 Samuel', ['2 sam', '2 sa', '2 sm', '2sam', 'ii sam', 'ii samuel']], ['1 Kings', ['kings', '1 kgs', '1 ki', '1 k', '1kings', 'i kings']],
  ['2 Kings', ['2 kgs', '2 ki', '2 k', '2kings', 'ii kings']], ['1 Chronicles', ['1 chron', '1 chr', '1 ch', '1chronicles', 'i chronicles']],
  ['2 Chronicles', ['2 chron', '2 chr', '2 ch', '2chronicles', 'ii chronicles']], ['Ezra', ['ezr']],
  ['Nehemiah', ['neh', 'ne']], ['Esther', ['esth', 'est', 'es']], ['Job', ['jb']], ['Psalms', ['psalm', 'psa', 'ps', 'pss']],
  ['Proverbs', ['prov', 'pro', 'prv', 'pr']], ['Ecclesiastes', ['eccles', 'eccl', 'ecc', 'ec']],
  ['Song of Solomon', ['song of songs', 'song of sol', 'songs', 'song', 'sos', 'canticles', 'cant']],
  ['Isaiah', ['isa', 'is']], ['Jeremiah', ['jer', 'je']], ['Lamentations', ['lam', 'la']], ['Ezekiel', ['ezek', 'eze', 'ez']],
  ['Daniel', ['dan', 'da', 'dn']], ['Hosea', ['hos', 'ho']], ['Joel', ['joe', 'jl']], ['Amos', ['am']],
  ['Obadiah', ['obad', 'ob']], ['Jonah', ['jon', 'jnh']], ['Micah', ['mic', 'mi']], ['Nahum', ['nah', 'na']],
  ['Habakkuk', ['hab', 'hb']], ['Zephaniah', ['zeph', 'zep']], ['Haggai', ['hag', 'hg']], ['Zechariah', ['zech', 'zec']],
  ['Malachi', ['mal', 'ml']], ['Matthew', ['matt', 'mat', 'mt']], ['Mark', ['mar', 'mk', 'mr']],
  ['Luke', ['luk', 'lk']], ['John', ['jn', 'jhn', 'joh']], ['Acts', ['act', 'ac']], ['Romans', ['rom', 'ro', 'rm']],
  ['1 Corinthians', ['1 cor', '1 co', '1corinthians', 'i cor', 'i corinthians']], ['2 Corinthians', ['2 cor', '2 co', '2corinthians', 'ii cor', 'ii corinthians']],
  ['Galatians', ['gal', 'ga']], ['Ephesians', ['eph', 'ep']], ['Philippians', ['phil', 'php', 'pp']],
  ['Colossians', ['col', 'co']], ['1 Thessalonians', ['1 thess', '1 thes', '1 th', '1the', '1thessalonians', 'i thess']],
  ['2 Thessalonians', ['2 thess', '2 thes', '2 th', '2the', '2thessalonians', 'ii thess']],
  ['1 Timothy', ['1 tim', '1 ti', '1timothy', 'i tim']], ['2 Timothy', ['2 tim', '2 ti', '2timothy', 'ii tim']],
  ['Titus', ['tit', 'ti']], ['Philemon', ['philem', 'phlm', 'phm']], ['Hebrews', ['heb', 'he']], ['James', ['jas', 'jam', 'jm']],
  ['1 Peter', ['1 pet', '1 pt', '1 pe', '1peter', 'i pet']], ['2 Peter', ['2 pet', '2 pt', '2 pe', '2peter', 'ii pet']],
  ['1 John', ['1 jn', '1 jhn', '1john', 'i john']], ['2 John', ['2 jn', '2 jhn', '2john', 'ii john']],
  ['3 John', ['3 jn', '3 jhn', '3john', 'iii john']], ['Jude', ['jud', 'jd']], ['Revelation', ['rev', 're', 'revelations', 'apocalypse']],
]

export const BIBLE_BOOK_NAMES = BOOKS.map(([name]) => name)

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60,
  seventieth: 70, eightieth: 80, ninetieth: 90, hundredth: 100,
}
const BOOK_PREFIX: Record<string, string> = { first: '1', second: '2', third: '3', i: '1', ii: '2', iii: '3' }
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const aliases = BOOKS.flatMap(([name, values]) => [name, ...values].map((alias) => ({ alias, name })))
  .sort((a, b) => b.alias.length - a.alias.length)
const catalogKey = (value: string) => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\s_.-]/g, '')
const catalogNames = new Map(aliases.map(({ alias, name }) => [catalogKey(alias), name]))
export const canonicalBibleBook = (value: string): string | undefined => {
  const raw = String(value || '').trim().toLowerCase().replace(/^(first|second|third|1st|2nd|3rd)\s+/, (_match, prefix: string) => `${prefix === 'first' || prefix === '1st' ? '1' : prefix === 'second' || prefix === '2nd' ? '2' : '3'} `)
  return catalogNames.get(catalogKey(raw))
}
const bookPattern = [...new Set([...aliases.map(({ alias }) => alias), ...BOOKS.filter(([name]) => /^[123] /.test(name)).map(([name]) => name.slice(2))])]
  .sort((a, b) => b.length - a.length).map((alias) => alias.split(' ').map(escapeRegex).join('\\s+')).join('|')
const wordNumber = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')
const singles = 'one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth'
const teens = 'ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth'
const tens = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|twentieth|thirtieth|fortieth|fiftieth|sixtieth|seventieth|eightieth|ninetieth'
const numberPattern = `(?:\\d{1,3}(?:st|nd|rd|th)?|(?:one|a)[ -]+hundred(?:[ -]+(?:and[ -]+)?(?:(?:${tens})(?:[ -]+(?:${singles}))?|${teens}|${singles}))?|(?:${tens})(?:[ -]+(?:${singles}))?|${wordNumber})`
const referenceRegex = new RegExp(`(?<![A-Za-z0-9])(?:(first|second|third|iii|ii|i)\\s+)?(${bookPattern})\\.?\\s*(?:(?:chapter|chap)\\.?\\s*)?(${numberPattern})(?:(?:\\s*[:.．]\\s*|\\s*(?:verses|verse|v)\\.?\\s*|\\s+)(?:number\\s+)?(${numberPattern})(?:(?:\\s*(?:[-–—]|through|thru|to|until)\\s*)(${numberPattern}))?)?`, 'gi')

export const normalizeScriptureText = (value: string): string => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim()
const words = (value: string) => normalizeScriptureText(value).split(/\s+/).filter(Boolean)

const spokenNumber = (value: string): number | null => {
  if (!value) return null
  const plain = value.toLowerCase().trim().replace(/^(\d+)(?:st|nd|rd|th)$/, '$1')
  if (/^\d{1,3}$/.test(plain)) return Number(plain)
  const tokens = plain.split(/[ -]+/).filter((token) => token !== 'and')
  if (tokens[0] === 'a' && tokens[1] === 'hundred') tokens[0] = 'one'
  if (!tokens.length || tokens.some((token) => NUMBER_WORDS[token] == null)) return null
  let total = 0
  for (const token of tokens) {
    const number = NUMBER_WORDS[token]
    if (number === 100 && total > 0) total *= 100
    else total += number
  }
  return total > 0 && total <= 176 ? total : null
}

const resolveBook = (raw: string, prefix?: string): string | undefined => {
  const normalized = raw.toLowerCase().replace(/\s+/g, ' ').trim()
  const prefixed = prefix && BOOK_PREFIX[prefix.toLowerCase()] ? `${BOOK_PREFIX[prefix.toLowerCase()]} ${normalized}` : normalized
  const found = aliases.find((item) => item.alias.toLowerCase() === prefixed) || aliases.find((item) => item.alias.toLowerCase() === normalized)
  if (prefix && BOOK_PREFIX[prefix.toLowerCase()] && !found?.name.startsWith(`${BOOK_PREFIX[prefix.toLowerCase()]} `)) return undefined
  return found?.name
}

export const parseSpokenReferences = (text: string): ScriptureReference[] => {
  const input = String(text || '').slice(-6000)
  const results: ScriptureReference[] = []
  const seen = new Set<string>()
  const regex = new RegExp(referenceRegex.source, 'gi')
  let match: RegExpExecArray | null
  while ((match = regex.exec(input))) {
    const [full, prefix, rawBook, rawChapter, rawVerse, rawEnd] = match
    const book = resolveBook(rawBook, prefix)
    const chapter = spokenNumber(rawChapter)
    const verse = rawVerse ? spokenNumber(rawVerse) : null
    if (!book || !chapter) continue
    // A bare name followed by a chapter (e.g. “John 3”) is commonly ordinary speech.
    if (!verse) continue
    const endVerse = rawEnd ? spokenNumber(rawEnd) : undefined
    if (endVerse != null && endVerse < verse) continue
    const start = match.index
    const end = start + full.length
    const key = `${book}:${chapter}:${verse}:${endVerse || ''}`
    if (seen.has(key)) continue
    seen.add(key)
    results.push({ book, chapter, verse, ...(endVerse && endVerse !== verse ? { endVerse } : {}), start, end })
  }
  return results
}

export const formatScriptureReference = (reference: Pick<ScriptureReference, 'book' | 'chapter' | 'verse' | 'endVerse'>): string =>
  `${reference.book} ${reference.chapter}:${reference.verse}${reference.endVerse && reference.endVerse !== reference.verse ? `–${reference.endVerse}` : ''}`

const STOP_WORDS = new Set('a am an and are as at be been being but by can could did do does for from had has have he her him his how i if in into is it its let may me my no not of on or our out shall she so than that the their them then there these they this those thou thy to unto up us was we were what when which who will with would ye you your'.split(' '))
const normalizeWord = (word: string): string => word.replace(/^['’]+|['’]+$/g, '').replace(/['’]s$/g, '')
const indexWords = (value: string): string[] => words(value).map(normalizeWord).filter(Boolean)
const distinctive = (value: string[]): string[] => value.filter((word) => word.length > 1 && !STOP_WORDS.has(word))
const verseKey = (verse: ScriptureVerse) => `${verse.book}:${verse.chapter}:${verse.verse}`

export class ScriptureMatcher {
  private verses: ScriptureVerse[] = []
  private byReference = new Map<string, ScriptureVerse>()
  private byWord = new Map<string, Set<number>>()
  private verseWords: string[][] = []
  private verseDistinctive: Set<string>[] = []

  constructor(verses: ScriptureVerse[]) {
    const seen = new Set<string>()
    for (const raw of verses) {
      if (!raw || !raw.book || !Number.isInteger(raw.chapter) || !Number.isInteger(raw.verse) || !raw.text || raw.chapter < 1 || raw.verse < 1) continue
      const verse = { book: String(raw.book), chapter: raw.chapter, verse: raw.verse, text: String(raw.text) }
      const key = verseKey(verse)
      if (seen.has(key)) continue
      seen.add(key)
      const index = this.verses.length
      this.verses.push(verse)
      this.byReference.set(key, verse)
      const tokens = indexWords(verse.text)
      this.verseWords.push(tokens)
      const distinct = new Set(distinctive(tokens))
      this.verseDistinctive.push(distinct)
      for (const token of distinct) {
        if (!this.byWord.has(token)) this.byWord.set(token, new Set())
        this.byWord.get(token)!.add(index)
      }
    }
  }

  get size() { return this.verses.length }

  reference(reference: ScriptureReference): VerseMatch | null {
    const records: ScriptureVerse[] = []
    const end = Math.min(reference.endVerse || reference.verse, reference.verse + 19)
    for (let verse = reference.verse; verse <= end; verse++) {
      const item = this.byReference.get(`${reference.book}:${reference.chapter}:${verse}`)
      if (item) records.push(item)
    }
    if (!records.length) return null
    return {
      reference: formatScriptureReference({ ...reference, ...(records.length > 1 ? { endVerse: records[records.length - 1].verse } : { endVerse: undefined }) }),
      book: reference.book, chapter: reference.chapter, verse: records[0].verse,
      ...(records.length > 1 ? { endVerse: records[records.length - 1].verse } : {}),
      text: records.map((record) => records.length > 1 ? `${record.verse} ${record.text}` : record.text).join('\n'),
      kind: 'reference', confidence: records.length === (end - reference.verse + 1) && (!reference.endVerse || reference.endVerse <= reference.verse + 19) ? 1 : 0.9, matchedWords: 0,
    }
  }

  match(text: string, limit = 5): VerseMatch[] {
    const input = String(text || '').slice(-6000)
    const refs = parseSpokenReferences(input)
    const results: VerseMatch[] = []
    const seen = new Set<string>()
    for (const ref of refs) {
      const match = this.reference(ref)
      if (match && !seen.has(match.reference)) { results.push(match); seen.add(match.reference) }
    }
    if (results.length >= limit) return results.slice(0, limit)

    const tokens = indexWords(input).slice(-100)
    const queryDistinct = Array.from(new Set(distinctive(tokens)))
    if (queryDistinct.length < 2) return results
    const candidates = new Map<number, number>()
    const rare = queryDistinct.filter((word) => this.byWord.has(word)).sort((a, b) => this.byWord.get(a)!.size - this.byWord.get(b)!.size).slice(0, 14)
    const anchors = rare.filter((word) => this.byWord.get(word)!.size <= 100)
    for (const word of rare) {
      const posting = this.byWord.get(word)!
      if (posting.size > 4500) continue
      for (const index of posting) candidates.set(index, (candidates.get(index) || 0) + 1)
    }
    const quotes: VerseMatch[] = []
    for (const [index, candidateCount] of candidates) {
      const verseDistinct = this.verseDistinctive[index]
      if (candidateCount < 2 && !anchors.some((word) => verseDistinct.has(word))) continue
      const verse = this.verses[index]
      const verseTokens = this.verseWords[index]
      const matched = queryDistinct.filter((word) => verseDistinct.has(word)).length
      const longest = longestSequence(tokens, verseTokens)
      const short = verseTokens.length <= 5 && verseDistinct.size <= 3
      const rareWord = queryDistinct.some((word) => verseDistinct.has(word) && (this.byWord.get(word)?.size || 0) <= 100)
      const strongPhrase = longest >= 6 && matched >= 3
      const distinctivePhrase = longest >= 5 && matched >= 2 && rareWord
      if (short ? matched < 2 || longest < 2 : matched < 3 && !distinctivePhrase || longest < 3) continue
      const coverage = matched / Math.max(1, verseDistinct.size)
      if (!short && coverage < (strongPhrase ? 0.2 : distinctivePhrase ? 0.5 : 0.35)) continue
      if (!short && !distinctivePhrase && longest < 4 && matched < 4) continue
      const lengthBonus = Math.min(1, longest / Math.min(verseTokens.length, 12))
      let confidence = 0.48 + 0.32 * coverage + 0.17 * lengthBonus + (longest >= 5 ? 0.04 : 0)
      if (strongPhrase) confidence = Math.max(confidence, 0.87 + Math.min(0.08, (longest - 6) * 0.02))
      if (distinctivePhrase) confidence = Math.max(confidence, 0.86)
      confidence = Math.min(0.99, confidence)
      if (confidence < 0.65) continue
      const reference = formatScriptureReference(verse)
      if (seen.has(reference)) continue
      quotes.push({ reference, book: verse.book, chapter: verse.chapter, verse: verse.verse, text: verse.text, kind: 'quote', confidence: Number(confidence.toFixed(2)), matchedWords: matched })
    }
    quotes.sort((a, b) => b.confidence - a.confidence || b.matchedWords - a.matchedWords)
    if (quotes.length > 1 && quotes[0].confidence - quotes[1].confidence < 0.08) quotes[0].ambiguous = true
    return [...results, ...quotes].slice(0, limit)
  }
}

const longestSequence = (query: string[], verse: string[]): number => {
  let longest = 0
  const positions = new Map<string, number[]>()
  verse.forEach((word, index) => { if (!positions.has(word)) positions.set(word, []); positions.get(word)!.push(index) })
  for (let start = 0; start < query.length; start++) {
    const indexes = positions.get(query[start]) || []
    for (const index of indexes) {
      let length = 0
      while (start + length < query.length && index + length < verse.length && query[start + length] === verse[index + length]) length++
      if (length > longest) longest = length
    }
  }
  return longest
}

export const canAutomaticallyPresent = (match: VerseMatch, observations = 1): boolean =>
  !match.ambiguous && (match.kind === 'reference' ? match.confidence >= 0.9 : match.confidence >= 0.84 && observations >= 2)
