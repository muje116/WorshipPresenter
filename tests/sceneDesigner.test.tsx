/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { SceneDesigner } from '../src/renderer/app/components/SceneDesigner'

beforeEach(() => { delete (window as any).worship })

test('browser drafts composite all visible layers and expose native-independent preview and live', async () => {
  const preview = jest.fn(); const live = jest.fn(() => true)
  render(<SceneDesigner projectId={null} cues={[]} onPreview={preview} onSendLive={live} />)
  await act(async () => { await Promise.resolve() })
  fireEvent.click(screen.getByRole('button', { name: 'New Slide' }))
  fireEvent.click(screen.getByRole('button', { name: 'Text' }))
  fireEvent.click(screen.getByRole('button', { name: '+ Layer' }))
  fireEvent.click(screen.getByRole('button', { name: 'Image' }))
  fireEvent.change(screen.getByPlaceholderText('Choose or paste media path'), { target: { value: '/tmp/photo #1.png' } })
  expect(screen.getByTestId('scene-layer-0').textContent).toContain('Edit text')
  expect(screen.getByTestId('scene-layer-1').querySelector('img')?.getAttribute('src')).toBe('file:///tmp/photo%20%231.png')
  fireEvent.click(screen.getByRole('button', { name: 'Shape' }))
  fireEvent.click(screen.getByRole('button', { name: 'Overlay' }))
  expect(screen.getByTestId('scene-layer-1').querySelector('[data-element-type="shape"]')).toBeTruthy()
  expect(screen.getByTestId('scene-layer-1').querySelector('[data-element-type="overlay"]')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ layers: expect.arrayContaining([expect.objectContaining({ elements: expect.arrayContaining([expect.objectContaining({ type: 'image' })]) })]) }))
  fireEvent.click(screen.getByRole('button', { name: 'Send Live' }))
  expect(live).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getAllByTitle('Hide layer')[1])
  expect(screen.queryByTestId('scene-layer-1')).toBeNull()
  expect(screen.getByTestId('scene-layer-0')).toBeTruthy()
})

test('ordered effects are editable and a 3D LUT is attached to media for preview', async () => {
  const preview = jest.fn()
  render(<SceneDesigner projectId={null} cues={[]} onPreview={preview} />)
  await act(async () => { await Promise.resolve() })
  fireEvent.click(screen.getByRole('button', { name: 'New Slide' }))
  fireEvent.click(screen.getByRole('button', { name: 'Image' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add effect' }))
  fireEvent.change(screen.getByLabelText('Effect 1 type'), { target: { value: 'grayscale' } })
  fireEvent.change(screen.getByLabelText('Effect 1 value'), { target: { value: '70' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add effect' }))
  fireEvent.change(screen.getByLabelText('Effect 2 type'), { target: { value: 'hue' } })
  fireEvent.change(screen.getByLabelText('Effect 2 value'), { target: { value: '90' } })
  fireEvent.click(screen.getByRole('button', { name: 'Move effect 2 up' }))
  expect((screen.getByLabelText('Effect 1 type') as HTMLSelectElement).value).toBe('hue')
  expect((screen.getByLabelText('Effect 2 type') as HTMLSelectElement).value).toBe('grayscale')
  const text = 'TITLE "Test"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1'
  const file = new File([text], 'test.cube', { type: 'text/plain' }); Object.defineProperty(file, 'text', { value: async () => text })
  await act(async () => { fireEvent.change(screen.getByLabelText('3D LUT file'), { target: { files: [file] } }); await Promise.resolve() })
  expect(screen.getByText('Imported 3D LUT Test (2³).')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('LUT strength'), { target: { value: '55' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  const scene = preview.mock.calls[0][0]
  expect(scene.layers[0].elements[0].content).toMatchObject({ effectChain: [{ type: 'hue', value: 90 }, { type: 'grayscale', value: 70 }], lut: { size: 2, title: 'Test' }, lutStrength: 55 })
  fireEvent.click(screen.getByRole('button', { name: 'Remove effect 1' }))
  expect((screen.getByLabelText('Effect 1 type') as HTMLSelectElement).value).toBe('grayscale')
  fireEvent.click(screen.getByRole('button', { name: 'Remove 3D LUT' }))
  expect(screen.queryByLabelText('LUT strength')).toBeNull()
})
