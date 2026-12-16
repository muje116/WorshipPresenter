import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import type Database from 'better-sqlite3'
import type { ScriptureVerse } from '../shared/scriptureMatching'

export const bundledBiblePath = (): string => path.join(app.getAppPath(), 'assets', 'bibles', 'kjv.json')

export function loadBundledBible(): ScriptureVerse[] {
  const raw = JSON.parse(fs.readFileSync(bundledBiblePath(), 'utf8')) as Array<[string, number, number, string]>
  return raw.map(([book, chapter, verse, text]) => ({ book, chapter, verse, text }))
}

export function ensureBundledBible(db: Database.Database) {
  const existing = db.prepare("SELECT id FROM bibles WHERE UPPER(translation) = 'KJV' ORDER BY id LIMIT 1").get() as { id: number } | undefined
  const count = existing ? Number((db.prepare('SELECT COUNT(*) AS c FROM (SELECT DISTINCT book, chapter, verse FROM verses WHERE bible_id = ?)').get(existing.id) as { c: number }).c) : 0
  if (existing && count >= 31102) return
  const bundled = loadBundledBible()
  if (!bundled.length) throw new Error('The bundled KJV Bible is empty.')
  const keys = existing ? new Set((db.prepare('SELECT book, chapter, verse FROM verses WHERE bible_id = ?').all(existing.id) as Array<Pick<ScriptureVerse, 'book' | 'chapter' | 'verse'>>).map((verse) => `${verse.book}:${verse.chapter}:${verse.verse}`)) : new Set<string>()
  db.transaction(() => {
    const id = existing?.id || Number(db.prepare('INSERT INTO bibles (translation, name, language, path) VALUES (?, ?, ?, ?)').run('KJV', 'King James Version', 'en', 'bundled:kjv').lastInsertRowid)
    if (existing) db.prepare("UPDATE bibles SET name = COALESCE(NULLIF(name, ''), 'King James Version'), language = COALESCE(NULLIF(language, ''), 'en'), path = COALESCE(NULLIF(path, ''), 'bundled:kjv') WHERE id = ?").run(id)
    const insert = db.prepare('INSERT INTO verses (bible_id, book, chapter, verse, text) VALUES (?, ?, ?, ?, ?)')
    for (const verse of bundled) if (!keys.has(`${verse.book}:${verse.chapter}:${verse.verse}`)) insert.run(id, verse.book, verse.chapter, verse.verse, verse.text)
  })()
}
