import type Database from 'better-sqlite3'
import type { ScriptureVerse } from '../shared/scriptureMatching'
import { BIBLE_BOOK_NAMES } from '../shared/scriptureMatching'
import { parseScriptureSearch } from '../shared/scriptureSearch'

const order = `CASE v.book ${BIBLE_BOOK_NAMES.map((book, index) => `WHEN '${book.replace(/'/g, "''")}' THEN ${index}`).join(' ')} ELSE 999 END, v.chapter, v.verse`

export function searchBibleVerses(db: Database.Database, query: string, translationId?: number, limit = 100): ScriptureVerse[] {
  const parsed = parseScriptureSearch(query)
  if (!parsed) return []
  const translation = Number(translationId)
  const filter = Number.isSafeInteger(translation) && translation > 0 ? 'v.bible_id = ? AND ' : ''
  const base: (string | number)[] = filter ? [translation] : []
  const bounded = Math.max(1, Math.min(200, Math.floor(limit) || 100))
  if (parsed.kind === 'reference') {
    const params: Array<string | number> = [...base, parsed.book]
    let sql = `SELECT v.book, v.chapter, v.verse, v.text FROM verses v WHERE ${filter}v.book = ? COLLATE NOCASE`
    if (parsed.chapter != null) { sql += ' AND v.chapter = ?'; params.push(parsed.chapter) }
    if (parsed.verses?.length) {
      sql += ` AND v.verse IN (${parsed.verses.map(() => '?').join(',')})`
      params.push(...parsed.verses)
    }
    sql += ` ORDER BY ${order} LIMIT ?`
    params.push(parsed.verses?.length ? 176 : bounded)
    return db.prepare(sql).all(...params) as ScriptureVerse[]
  }
  const terms = parsed.terms.filter(Boolean).slice(0, 12)
  if (!terms.length) return []
  const scope = parsed.book ? 'v.book = ? COLLATE NOCASE AND ' : ''
  const scopeParams = parsed.book ? [parsed.book] : []
  const ftsTerms = terms.map((term) => term.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean)
  if (ftsTerms.length && !parsed.phrase) {
    try {
      const match = ftsTerms.map((term) => `"${term.replace(/"/g, '""')}"*`).join(' AND ')
      const sql = `SELECT v.book, v.chapter, v.verse, v.text FROM verses v JOIN verses_fts f ON v.id = f.rowid WHERE ${filter}${scope}f.text MATCH ? ORDER BY ${order} LIMIT ?`
      const rows = db.prepare(sql).all(...base, ...scopeParams, match, bounded) as ScriptureVerse[]
      if (rows.length) return rows
    } catch { /* fall back to literal matching when FTS is unavailable */ }
  }
  const literalTerms = parsed.phrase ? [parsed.phrase] : terms
  const sql = `SELECT v.book, v.chapter, v.verse, v.text FROM verses v WHERE ${filter}${scope}${literalTerms.map(() => "LOWER(v.text) LIKE ? ESCAPE '\\'").join(' AND ')} ORDER BY ${order} LIMIT ?`
  const params = literalTerms.map((term) => `%${term.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`)
  return db.prepare(sql).all(...base, ...scopeParams, ...params, bounded) as ScriptureVerse[]
}
