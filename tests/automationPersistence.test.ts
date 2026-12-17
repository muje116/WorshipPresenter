import fs from 'fs'
import os from 'os'
import path from 'path'

let mockUserData = ''
jest.mock('electron', () => ({ app: { getPath: () => mockUserData, getAppPath: () => process.cwd() }, dialog: { showSaveDialog: jest.fn() } }))
import { db, initDB } from '../src/main/db'
import { createProject, deleteProjectMacro, getProjectAutomation, getProjectHistoryStatus, listProjectMacros, redoProjectHistory, saveProjectAutomation, saveProjectMacro, saveProjectTheme, undoProjectHistory, withProjectHistory } from '../src/main/presentationRepository'
import { exportProjectBundle, importProjectBundle } from '../src/main/projectBundle'
import { readMidiOutputConfig, writeMidiOutputConfig } from '../src/main/midi'

beforeAll(async () => { mockUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-automation-')); await initDB() })
afterAll(() => { if (db?.open) db.close(); fs.rmSync(mockUserData, { recursive: true, force: true }) })

test('automation persistence, project history, macro validation and MIDI native settings', () => {
  const project = createProject('Automation database')
  const macro = saveProjectMacro({ projectId: project.id, name: 'MIDI', actions: [{ type: 'midi.send', messageType: 'control-change', channel: 3, number: 7, value: 64 }] })
  expect(listProjectMacros(project.id)[0].actions[0]).toMatchObject({ type: 'midi.send', channel: 3, value: 64 })
  expect(() => saveProjectMacro({ projectId: project.id, name: 'Invalid', actions: [{ type: 'midi.send', channel: 99 }] })).toThrow('channel')
  const config = { calendar: [{ id: 'event', name: 'Service', at: '2026-12-16T10:00:00.000Z', macroId: macro.id, enabled: true }], timelines: [{ id: 'show', name: 'Show', events: [{ id: 'action', atSeconds: 0, macroId: macro.id }] }] }
  withProjectHistory(project.id, 'Save automation', () => saveProjectAutomation(project.id, config))
  expect(getProjectAutomation(project.id)).toMatchObject({ calendar: [{ id: 'event', macroId: macro.id, status: 'pending' }], timelines: [{ events: [{ macroId: macro.id }] }] })
  expect(() => deleteProjectMacro(project.id, macro.id)).toThrow('referenced by automation')
  expect(() => saveProjectAutomation(project.id, { calendar: [{ id: 'bad', name: 'Bad', at: '2026-12-16T10:00:00.000Z', macroId: 99999, enabled: true }], timelines: [] })).toThrow('not saved in this project')
  expect(getProjectHistoryStatus(project.id).canUndo).toBe(true); undoProjectHistory(project.id); expect(getProjectAutomation(project.id)).toEqual({ calendar: [], timelines: [] }); redoProjectHistory(project.id); expect(getProjectAutomation(project.id).calendar).toHaveLength(1)
  const midi = writeMidiOutputConfig({ enabled: true, deviceId: 'port', deviceName: 'Output', message: { messageType: 'program-change', channel: 16, number: 9, value: 0 } })
  expect(readMidiOutputConfig()).toEqual(midi)
})

test('project bundle remaps automation macros and resets fired calendar state', () => {
  const project = createProject('Automation bundle')
  const macro = saveProjectMacro({ projectId: project.id, name: 'Black', actions: [{ type: 'output.black' }] })
  saveProjectAutomation(project.id, { calendar: [{ id: 'event', name: 'Service', at: '2026-12-16T10:00:00.000Z', macroId: macro.id, enabled: true, status: 'fired', firedAt: '2026-12-16T10:00:00.000Z' }], timelines: [{ id: 'show', name: 'Show', events: [{ id: 'action', atSeconds: 3, macroId: macro.id }] }] })
  const bundle = exportProjectBundle(project.id, mockUserData)
  const imported = importProjectBundle(bundle)
  const importedMacro = listProjectMacros(imported.id)[0]
  expect(importedMacro.id).not.toBe(macro.id)
  const automation = getProjectAutomation(imported.id)
  expect(automation.calendar[0]).toMatchObject({ macroId: importedMacro.id, status: 'pending' })
  expect(automation.calendar[0].firedAt).toBeUndefined()
  expect(automation.timelines[0].events[0].macroId).toBe(importedMacro.id)
})


test('legacy project history without automation preserves current schedules', () => {
  const project = createProject('Legacy history')
  const macro = saveProjectMacro({ projectId: project.id, name: 'Legacy', actions: [] })
  const config = { calendar: [{ id: 'legacy', name: 'Service', at: '2026-12-16T10:00:00.000Z', macroId: macro.id, enabled: true }], timelines: [] }
  saveProjectAutomation(project.id, config)
  withProjectHistory(project.id, 'Change theme', () => saveProjectTheme(project.id, { bg: '#123456' }))
  const entry = db.prepare('SELECT id, before_json, after_json FROM show_project_history WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(project.id) as { id: number; before_json: string; after_json: string }
  const before = JSON.parse(entry.before_json), after = JSON.parse(entry.after_json)
  delete before.automation; delete after.automation
  db.prepare('UPDATE show_project_history SET before_json = ?, after_json = ? WHERE id = ?').run(JSON.stringify(before), JSON.stringify(after), entry.id)
  undoProjectHistory(project.id); expect(getProjectAutomation(project.id).calendar[0].id).toBe('legacy')
  redoProjectHistory(project.id); expect(getProjectAutomation(project.id).calendar[0].id).toBe('legacy')
})
