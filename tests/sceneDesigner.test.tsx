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
