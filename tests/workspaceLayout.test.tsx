/** @jest-environment jsdom */
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { EditorWorkspace } from '../src/renderer/app/components/EditorWorkspace'
import { createGeneratedTextScene } from '../src/shared/presentationScenes'

test('song editor searches, selects, previews and sends through explicit controls', () => {
  const select = jest.fn(), search = jest.fn(), send = jest.fn(), updateTheme = jest.fn()
  const song = { id: 1, title: 'Amazing Grace', sections: [{ id: 2, type: 'Verse', text: 'Original' }] }
  const props = {
    songs: [song], selectedSong: song, selectedSectionId: 2, songSearchQuery: '',
    onSongSearchChange: search, onSelectSong: select, onAddSong: jest.fn(),
    previewText: 'Edited lyrics', currentSlide: 'Original', liveSlide: '', liveScene: null, stripChordMarkup: (text: string) => text,
    theme: { bg: '#000000', color: '#ffffff', fontSize: 42 }, paneSizes: { editorLeft: 310, editorRight: 330 },
    mediaAssets: [], undoStack: [], redoStack: [], onGoLive: send, onSetTheme: updateTheme,
  } as any
  render(<EditorWorkspace {...props} />)
  fireEvent.change(screen.getByLabelText('Search songs in editor'), { target: { value: 'grace' } })
  expect(search).toHaveBeenCalledWith('grace')
  fireEvent.click(screen.getByRole('button', { name: 'Amazing Grace' }))
  expect(select).toHaveBeenCalledWith(1)
  expect(screen.getByLabelText('Song slide preview').textContent).toContain('Edited lyrics')
  expect(screen.getByLabelText('Live output monitor').textContent).toContain('Standby')
  fireEvent.click(screen.getByRole('tab', { name: 'Text & Position' }))
  fireEvent.change(screen.getByLabelText('Font Family'), { target: { value: 'Georgia' } })
  expect(updateTheme).toHaveBeenCalledWith(expect.objectContaining({ fontFamily: 'Georgia' }))
  fireEvent.click(screen.getByRole('button', { name: 'Send Live' }))
  expect(send).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse song navigation' }))
  expect(screen.queryByLabelText('Search songs in editor')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show songs' }))
  expect(screen.getByLabelText('Search songs in editor')).toBeTruthy()
})

test('generated lyrics and scripture use canvas fitting and respect manual size and family', () => {
  const args = { projectId: 1, cueId: 1, title: 'Test', text: 'A line', order: 1, slideIndex: 1 }
  const theme = { fontSize: 42, fontFamily: 'Georgia' }
  const fitted = createGeneratedTextScene({ ...args, kind: 'song', theme })
  const manual = createGeneratedTextScene({ ...args, kind: 'scripture', theme: { ...theme, fitToCanvas: false } })
  expect(fitted.layers[0].elements[0].content).toMatchObject({ fontFamily: 'Georgia', fontSize: 168, fitText: true })
  expect(manual.layers[0].elements[0].content).toMatchObject({ fontFamily: 'Georgia', fontSize: 61, fitText: true })
})
