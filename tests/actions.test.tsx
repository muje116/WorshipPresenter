/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ActionEditor } from '../src/renderer/app/components/ActionEditor'
import { SceneDesigner } from '../src/renderer/app/components/SceneDesigner'
import { actionsForTrigger, cueActionsForTrigger, normalizeSlideActions, normalizeTriggerActions, normalizeCueActions, sceneWithLayerVisibility } from '../src/shared/actions'

beforeEach(() => { delete (window as any).worship })

test('normalizes slide and cue triggers, preserves unknown actions and layer visibility is immutable', () => {
  const data = { live: [{ type: 'layer.visibility', layer: 'Overlays', visible: false }, { type: 'future.action', value: 'keep', custom: true }], preview: [{ type: 'stage.message', value: 'Preview' }], end: [{ type: 'media.stop' }] }
  expect(actionsForTrigger(data, 'live')).toEqual([{ type: 'layer.visibility', layer: 'Overlays', visible: false }, { type: 'future.action', value: 'keep', custom: true }])
  expect(normalizeSlideActions(null)).toEqual({ live: [], preview: [], end: [] })
  expect(cueActionsForTrigger([{ type: 'stage.message', value: 'Legacy' }, { type: 'media.stop', trigger: 'end' }], 'live')).toEqual([{ type: 'stage.message', value: 'Legacy' }])
  expect(cueActionsForTrigger([{ type: 'media.stop', trigger: 'end' }], 'end')).toEqual([{ type: 'media.stop', trigger: 'end' }])
  expect(normalizeTriggerActions(Array.from({ length: 96 }, () => ({ type: 'delay', value: 1 })), 96)).toHaveLength(96)
  expect(normalizeCueActions(Array.from({ length: 96 }, () => ({ type: 'delay', value: 1 })))).toHaveLength(32)
  expect(normalizeCueActions([...Array.from({ length: 96 }, () => ({ type: 'delay', value: 1 })), { type: 'stage.message', value: 'Preview', trigger: 'preview' }]).filter((item) => item.trigger === 'preview')).toHaveLength(1)
  expect(normalizeTriggerActions([{ type: 'dmx.send', values: [255, 0, 128] }])[0].values).toEqual([255, 0, 128])
  const scene = { layers: [{ name: 'Main', visible: true }, { name: 'Overlays', visible: true }] }
  expect(sceneWithLayerVisibility(scene, ' overlays ', false).layers[1].visible).toBe(false)
  expect(scene.layers[1].visible).toBe(true)
})

test('action editor supports selection, layer controls, reordering and removal', () => {
  const change = jest.fn()
  const { rerender } = render(<ActionEditor label="On live" value={[]} onChange={change} layers={['Main', 'Overlays']} macros={[{ id: 7, name: 'Fade' }]} />)
  fireEvent.click(screen.getByRole('button', { name: '+ Add on live' }))
  expect(change).toHaveBeenLastCalledWith([{ type: 'stage.message', value: '' }])
  rerender(<ActionEditor label="On live" value={[{ type: 'stage.message', value: 'One' }, { type: 'layer.visibility', layer: 'Overlays', visible: true }]} onChange={change} layers={['Main', 'Overlays']} macros={[{ id: 7, name: 'Fade' }]} />)
  fireEvent.change(screen.getByLabelText('On live visibility 2'), { target: { value: 'hide' } })
  expect(change).toHaveBeenLastCalledWith([{ type: 'stage.message', value: 'One' }, { type: 'layer.visibility', layer: 'Overlays', visible: false }])
  fireEvent.click(screen.getByRole('button', { name: 'Move On live action 2 up' }))
  expect(change.mock.calls[change.mock.calls.length - 1]?.[0][0].type).toBe('layer.visibility')
  fireEvent.click(screen.getByRole('button', { name: 'Remove On live action 1' }))
  expect(change.mock.calls[change.mock.calls.length - 1]?.[0]).toHaveLength(1)
})

test('scene designer creates grouped overlays, exposes keyboard selection and persists slide actions in preview', async () => {
  const preview = jest.fn()
  render(<SceneDesigner projectId={null} cues={[]} onPreview={preview} />)
  await act(async () => { await Promise.resolve() })
  fireEvent.click(screen.getByRole('button', { name: 'New Slide' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add overlay composition' }))
  expect(screen.getByRole('button', { name: 'Overlay title' })).toBeTruthy()
  expect(screen.getByRole('group', { name: 'Overlay title, overlay element' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Overlay title' }))
  fireEvent.keyDown(screen.getByRole('group', { name: 'Overlay title, overlay element' }), { key: 'ArrowRight', shiftKey: true })
  expect(screen.getByRole('group', { name: 'Overlay title, overlay element' }).style.left).toBe('8.59375%')
  fireEvent.click(screen.getByText('Slide actions'))
  fireEvent.click(screen.getByRole('button', { name: '+ Add on preview' }))
  fireEvent.change(screen.getByLabelText('On preview action 1'), { target: { value: 'layer.visibility' } })
  fireEvent.change(screen.getByLabelText('On preview layer 1'), { target: { value: 'Overlay composition' } })
  fireEvent.change(screen.getByLabelText('On preview visibility 1'), { target: { value: 'hide' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  const scene = preview.mock.calls[0][0]
  expect(scene.metadata.slideActions.preview).toEqual([{ type: 'layer.visibility', layer: 'Overlay composition', visible: false }])
  const elements = scene.layers[1].elements
  expect(elements).toHaveLength(4); expect(new Set(elements.map((element: any) => element.groupId)).size).toBe(1)
})

test('standby state retains only output configuration and drops private content, overlays and sources', () => {
  const { standbyOutputState } = require('../src/shared/outputState') as typeof import('../src/shared/outputState')
  const state = standbyOutputState({ role: 'stage', slideTitle: 'Secret', scene: { title: 'Private' }, stage: { notes: 'Private notes' }, routedSource: { id: 'camera' }, mediaPath: '/private', announcementText: 'Overlay', look: { background: '#123456' }, geometry: { aspectRatio: '16:9' }, stageLayout: { showNotes: true } })
  expect(state).toEqual({ slideTitle: 'Idle', mode: 'standby', role: 'stage', look: { background: '#123456' }, geometry: { aspectRatio: '16:9' }, stageLayout: { showNotes: true } })
})
