import fs from 'fs'
import os from 'os'
import path from 'path'

let mockUserData = ''
jest.mock('electron', () => ({ app: { getPath: () => mockUserData, getAppPath: () => process.cwd() }, dialog: { showSaveDialog: jest.fn() } }))
import { db, initDB } from '../src/main/db'
import { deleteLiveNotes, getLiveNotes, listLiveNotes, matchScripture, saveLiveNotes } from '../src/main/liveScripture'
import { ensureBundledBible } from '../src/main/bundledBible'

beforeAll(async () => {
  mockUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-live-db-'))
  await initDB()
})
afterAll(() => { if (db?.open) db.close(); fs.rmSync(mockUserData, { recursive: true, force: true }) })

test('seeds KJV offline and matches through the database', () => {
  const row = db.prepare("SELECT id FROM bibles WHERE translation = 'KJV'").get() as { id: number }
  expect((db.prepare('SELECT COUNT(*) AS count FROM verses WHERE bible_id = ?').get(row.id) as { count: number }).count).toBe(31102)
  expect(matchScripture('John 3:16', row.id)[0].text).toContain('everlasting life')
  expect(db.prepare("SELECT 1 FROM bibles WHERE translation = 'NIV'").get()).toBeUndefined()
})

test('persists, updates, lists, and deletes a live notes session', () => {
  const initial = { id: 'test-session', projectId: 1, title: 'Service', startedAt: 1000, transcript: [{ id: 't1', text: 'John 3:16', at: 2000, source: 'local' as const }], matches: [], notes: 'First note' }
  saveLiveNotes(initial)
  expect(getLiveNotes(initial.id)).toMatchObject(initial)
  expect(listLiveNotes(1)[0]).toMatchObject({ id: initial.id, transcriptCount: 1 })
  saveLiveNotes({ ...initial, notes: 'Updated note', endedAt: 3000 })
  expect(getLiveNotes(initial.id)?.notes).toBe('Updated note')
  deleteLiveNotes(initial.id)
  expect(getLiveNotes(initial.id)).toBeNull()
})

test('repairs a partially installed bundled KJV without duplicating existing verses', () => {
  const row = db.prepare("SELECT id FROM bibles WHERE translation = 'KJV'").get() as { id: number }
  db.prepare("DELETE FROM verses WHERE bible_id = ? AND book = 'John' AND chapter = 3 AND verse = 16").run(row.id)
  ensureBundledBible(db)
  expect((db.prepare('SELECT COUNT(*) AS count FROM verses WHERE bible_id = ?').get(row.id) as { count: number }).count).toBe(31102)
  expect((db.prepare("SELECT COUNT(*) AS count FROM verses WHERE bible_id = ? AND book = 'John' AND chapter = 3 AND verse = 16").get(row.id) as { count: number }).count).toBe(1)
})
