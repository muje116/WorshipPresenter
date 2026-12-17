import { isStageOutputRole, normalizeOutputRole, outputRoleLabel, OUTPUT_ROLES } from '../src/shared/outputRoles'
import { applySceneQuickEdit, defaultQuickEditTarget, sceneQuickEditTargets } from '../src/shared/sceneQuickEdit'
import { repairTemplateLink } from '../src/shared/templateRepair'
import { calendarDue, normalizeAutomationSchedule, timelineEventsDue } from '../src/shared/automationSchedule'
import { midiOutputBytes, normalizeMidiOutputConfig } from '../src/shared/midiOutput'
import { normalizeNetworkSource, validSourceFrame } from '../src/shared/liveSources'
import { PresentationElement, PresentationScene, PresentationTemplate } from '../src/shared/presentation'

const element = (type: PresentationElement['type'], name: string, content: Record<string, unknown> = {}): PresentationElement => ({ type, name, x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content })
const scene = (layers: PresentationScene['layers'], title = 'Slide'): PresentationScene => ({ version: 1, projectId: 1, title, canvas: { width: 1920, height: 1080 }, layers })
const layer = (name: string, elements: PresentationElement[]): PresentationScene['layers'][number] => ({ name, visible: true, locked: false, opacity: 1, blendMode: 'normal', elements })

test('normalizes and labels distinct output roles, with stage/confidence isolation', () => {
  expect(OUTPUT_ROLES).toEqual(expect.arrayContaining(['primary', 'extended', 'stage', 'key-fill', 'stream', 'lobby', 'confidence']))
  expect(normalizeOutputRole('audience')).toBe('primary')
  expect(normalizeOutputRole('key_fill')).toBe('key-fill')
  expect(normalizeOutputRole('unsupported', 'stream')).toBe('stream')
  expect(outputRoleLabel('confidence')).toBe('Confidence')
  expect(isStageOutputRole('stage')).toBe(true); expect(isStageOutputRole('confidence')).toBe(true)
  expect(isStageOutputRole('stream')).toBe(false); expect(isStageOutputRole('lobby')).toBe(false)
})

test('quick edit finds text, scripture, overlay, timer label, media source and slide title without losing styling', () => {
  const original = scene([layer('Main', [element('scripture', 'Reference', { text: 'John 3:16' }), element('text', 'Lyrics', { text: 'Old', color: '#abcdef', fontSize: 72 }), element('overlay', 'Lower third', { text: 'Host' }), element('timer', 'Timer', { label: 'Countdown' }), element('image', 'Logo', { src: '/old.png' }), element('shape', 'Shape')])])
  const targets = sceneQuickEditTargets(original)
  expect(targets.map((target) => target.kind)).toEqual(['text', 'text', 'text', 'text', 'source', 'title'])
  expect(defaultQuickEditTarget(targets)?.name).toBe('Lyrics')
  const text = applySceneQuickEdit(original, 'New', '0:1')!
  expect(text.layers[0].elements[1].content).toEqual({ text: 'New', color: '#abcdef', fontSize: 72 })
  expect(original.layers[0].elements[1].content.text).toBe('Old')
  expect(applySceneQuickEdit(original, 'Elapsed', '0:3')?.layers[0].elements[3].content.label).toBe('Elapsed')
  expect(applySceneQuickEdit(original, '/new.png', '0:4')?.layers[0].elements[4].content.src).toBe('/new.png')
  expect(applySceneQuickEdit(original, '  Renamed  ', 'title')?.title).toBe('Renamed')
  expect(applySceneQuickEdit(original, ' ', 'title')).toBeNull()
})

test('template repair matches keys, names and types while preserving old content and unmatched layers', () => {
  const template: PresentationTemplate = { id: 7, projectId: 1, name: 'Service', createdAt: '', scene: scene([layer('Layout', [element('text', 'Lyrics', { text: 'Template', color: '#ffffff', fontSize: 70, templateKey: 'body' }), element('image', 'Logo', { src: '/template.png' }), element('shape', 'Decoration', { fill: '#123456' })])]) }
  const old = scene([layer('Legacy', [{ ...element('text', 'Other', { text: 'Old lyrics', templateKey: 'body', fontSize: 20 }), id: 99 }, { ...element('image', 'Logo', { src: '/old.png' }), id: 100 }, { ...element('overlay', 'Recovered', { text: 'Keep me' }), id: 101 }])])
  const repaired = repairTemplateLink(old, template)
  expect(repaired).toMatchObject({ matched: 2, added: 1, preserved: 1 })
  expect(repaired.scene.metadata?.templateId).toBe(7)
  expect(repaired.scene.layers[0].elements[0]).toMatchObject({ name: 'Other', content: { text: 'Old lyrics', fontSize: 70, color: '#ffffff', templateKey: 'body' } })
  expect(repaired.scene.layers[0].elements[0].id).toBeUndefined()
  expect(repaired.scene.layers[0].elements[1].content.src).toBe('/old.png')
  expect(repaired.scene.layers[0].elements[3]).toMatchObject({ name: 'Recovered', content: { text: 'Keep me' } })
  expect(old.layers[0].elements[0].id).toBe(99)
  const empty = repairTemplateLink(old, { ...template, scene: scene([]) })
  expect(empty.scene.layers[0]).toMatchObject({ name: 'Recovered elements' })
  expect(empty.scene.layers[0].id).toBeUndefined()
})

test('calendar grace and timeline offsets are deterministic and reject invalid schedules', () => {
  const now = Date.parse('2026-12-16T10:00:00Z')
  const config = normalizeAutomationSchedule({ calendar: [{ id: 'due', name: 'Due', at: new Date(now - 60_000).toISOString(), macroId: 1 }, { id: 'missed', name: 'Missed', at: new Date(now - 60_001).toISOString(), macroId: 1 }, { id: 'future', name: 'Future', at: new Date(now + 1000).toISOString(), macroId: 1 }, { id: 'disabled', name: 'Disabled', at: new Date(now).toISOString(), macroId: 1, enabled: false }], timelines: [{ id: 'show', name: 'Show', events: [{ id: 'later', atSeconds: 2, macroId: 1 }, { id: 'now', atSeconds: 0, macroId: 1 }] }] })
  expect(calendarDue(config.calendar, now)).toMatchObject({ due: [{ id: 'due' }], missed: [{ id: 'missed' }] })
  expect(timelineEventsDue(config.timelines[0].events, 2000, new Set(['now'])).map((event) => event.id)).toEqual(['later'])
  expect(() => normalizeAutomationSchedule({ timelines: [{ id: 'x', name: 'Bad', events: [{ id: 'a', atSeconds: -1, macroId: 1 }] }] })).toThrow('offsets')
  expect(() => normalizeAutomationSchedule({ calendar: [{ id: 'a', name: 'Bad', at: 'invalid', macroId: 1 }] })).toThrow('valid date')
})

test('MIDI output validates channels and encodes note, CC and program-change packets', () => {
  expect(midiOutputBytes({ messageType: 'note', channel: 2, number: 60, value: 127 })).toEqual([0x91, 60, 127])
  expect(midiOutputBytes({ messageType: 'control-change', channel: 16, number: 7, value: 64 })).toEqual([0xbf, 7, 64])
  expect(midiOutputBytes({ messageType: 'program-change', channel: 1, number: 9, value: 0 })).toEqual([0xc0, 9])
  expect(normalizeMidiOutputConfig({ enabled: true, deviceId: 'port', deviceName: 'A\nB' })).toMatchObject({ enabled: true, deviceId: 'port', deviceName: 'AB' })
  expect(() => midiOutputBytes({ channel: 17 })).toThrow('channel')
  expect(() => midiOutputBytes({ number: 128 })).toThrow('number')
})

test('network and frame validation reject credentials, unsafe protocols and oversized data', () => {
  expect(normalizeNetworkSource('https://example.com/live.mp4')).toBe('https://example.com/live.mp4')
  expect(() => normalizeNetworkSource('file:///private')).toThrow('HTTP')
  expect(() => normalizeNetworkSource('https://user:pass@example.com/live')).toThrow('credentials')
  const frame = { outputId: 1, sourceId: 'camera', data: 'data:image/jpeg;base64,YQ==', sentAt: 10 }
  expect(validSourceFrame(frame)).toBe(true)
  expect(validSourceFrame({ ...frame, outputId: 65 })).toBe(false)
  expect(validSourceFrame({ ...frame, data: 'data:image/svg+xml;base64,YQ==' })).toBe(false)
  expect(validSourceFrame({ ...frame, data: 'data:image/jpeg;base64,' + 'a'.repeat(750_000) })).toBe(false)
})
