import fs from 'fs'
import os from 'os'
import path from 'path'

let mockUserData = ''
jest.mock('electron', () => ({ app: { getPath: () => mockUserData, getAppPath: () => process.cwd() }, dialog: { showSaveDialog: jest.fn() } }))
import { db, initDB } from '../src/main/db'
import { createCue, createProject, deleteProjectMacro, getPresentationScene, getProjectAutomation, getProjectHistoryStatus, getProjectWorkspace, listProjectMacros, listProjectScenes, redoProjectHistory, savePresentationScene, saveProjectAutomation, saveProjectMacro, saveProjectTheme, undoProjectHistory, updateCue, withProjectHistory } from '../src/main/presentationRepository'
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


test('bundle remaps slide and cue actions, reports missing media and cleans interrupted exports', () => {
  const project = createProject('Bundle action recovery')
  const playlist = getProjectWorkspace(project.id).playlists[0]
  const first = createCue({ playlistId: playlist.id, type: 'other', title: 'First', content: {} })
  const second = createCue({ playlistId: playlist.id, type: 'other', title: 'Second', content: {} })
  const macro = saveProjectMacro({ projectId: project.id, name: 'Stage', actions: [{ type: 'stage.message', value: 'Ready' }] })
  const missing = path.join(mockUserData, 'missing-bundle-media.png')
  updateCue({ id: first.id, content: { mediaPath: missing }, actions: [{ type: 'macro.run', value: macro.id, trigger: 'live' }] })
  const scene = savePresentationScene({ version: 1, projectId: project.id, cueId: first.id, title: 'Actions', canvas: { width: 1920, height: 1080 }, metadata: { slideActions: { live: [{ type: 'macro.run', value: macro.id }, { type: 'cue.select', value: second.id }] } }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'image', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: missing } }] }] })
  const bundle = exportProjectBundle(project.id, mockUserData)
  const manifest = JSON.parse(fs.readFileSync(path.join(bundle, 'project.json'), 'utf8'))
  expect(manifest.mediaManifest).toEqual([{ source: missing, bundlePath: null, missing: true }])
  const imported = importProjectBundle(bundle)
  const importedWorkspace = getProjectWorkspace(imported.id), importedMacro = listProjectMacros(imported.id)[0]
  const importedFirst = importedWorkspace.playlists[0].cues[0], importedSecond = importedWorkspace.playlists[0].cues[1]
  expect(importedFirst.actions[0].value).toBe(importedMacro.id)
  const importedScene = getPresentationScene(listProjectScenes(imported.id)[0].id)
  expect(importedScene.metadata?.slideActions).toEqual({ live: [{ type: 'macro.run', value: importedMacro.id }, { type: 'cue.select', value: importedSecond.id }], preview: [], end: [] })
  expect(importedScene.layers[0].elements[0].content.src).toBe(missing)
  expect(scene.id).not.toBe(importedScene.id)

  const interruptedProject = createProject('Interrupted bundle')
  const asset = path.join(mockUserData, 'present.png'); fs.writeFileSync(asset, 'image')
  savePresentationScene({ version: 1, projectId: interruptedProject.id, title: 'Asset', canvas: { width: 1920, height: 1080 }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'image', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: asset } }] }] })
  const spy = jest.spyOn(fs, 'copyFileSync').mockImplementationOnce(() => { throw new Error('simulated interruption') })
  expect(() => exportProjectBundle(interruptedProject.id, mockUserData)).toThrow('simulated interruption')
  spy.mockRestore()
  expect(fs.readdirSync(mockUserData).some((name) => name.startsWith('.Interrupted bundle.worshipproject.tmp-'))).toBe(false)
  expect(fs.existsSync(path.join(mockUserData, 'Interrupted bundle.worshipproject'))).toBe(false)
  expect(fs.existsSync(exportProjectBundle(interruptedProject.id, mockUserData))).toBe(true)
})


test('bundle round trip copies a large referenced asset and restores it without network access', () => {
  const project = createProject('Large offline bundle')
  const asset = path.join(mockUserData, 'large-bundle.bin')
  const bytes = Buffer.alloc(8 * 1024 * 1024, 0x5a); fs.writeFileSync(asset, bytes)
  savePresentationScene({ version: 1, projectId: project.id, title: 'Large media', canvas: { width: 1920, height: 1080 }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'image', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: asset } }] }] })
  const bundle = exportProjectBundle(project.id, mockUserData)
  const manifest = JSON.parse(fs.readFileSync(path.join(bundle, 'project.json'), 'utf8'))
  expect(manifest.mediaManifest).toEqual([{ source: asset, bundlePath: 'assets/large-bundle.bin', missing: false }])
  fs.unlinkSync(asset)
  const imported = importProjectBundle(bundle)
  const importedScene = getPresentationScene(listProjectScenes(imported.id)[0].id)
  const restored = importedScene.layers[0].elements[0].content.src as string
  expect(restored).toBe(path.join(bundle, 'assets', 'large-bundle.bin'))
  expect(fs.readFileSync(restored).equals(bytes)).toBe(true)
})
