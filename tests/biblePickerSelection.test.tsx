/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BiblePicker } from '../src/renderer/app/components/BiblePicker'
import { LibraryWorkspace } from '../src/renderer/app/components/LibraryWorkspace'
import { filterSongs } from '../src/renderer/app/services/songSearch'

const verses = [
  { book: 'John', chapter: 3, verse: 16, text: 'For God so loved the world.' },
  { book: 'John', chapter: 3, verse: 17, text: 'For God sent not his Son.' },
  { book: 'John', chapter: 3, verse: 18, text: 'He that believeth on him.' },
]

const setup = () => {
  const search = jest.fn(async (query: string) => query.includes('3:16') ? verses.slice(0, 1) : query.includes('believeth') ? verses.slice(2) : [])
  ;(window as any).worship = { bibles: { listTranslations: async () => [{ id: 1, code: 'KJV', name: 'King James Version' }], getChapters: async () => [1, 2, 3], getVerses: async (book: string) => book === 'John' ? verses : [{ book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning.' }], search, getOnlineSources: async () => [] } }
  localStorage.clear()
  return search
}

const chooseJohn = async () => {
  fireEvent.click(screen.getByText('New Testament'))
  fireEvent.click(screen.getByRole('button', { name: 'John' }))
  await waitFor(() => expect(screen.getByRole('button', { name: '3' })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: '3' }))
  await screen.findByText(verses[0].text)
}

test('books, chapters and inspector can be collapsed and reopened independently', async () => {
  setup(); render(<BiblePicker />)
  await screen.findByText('In the beginning.')
  fireEvent.click(screen.getByRole('button', { name: 'Collapse books' }))
  expect(screen.queryByRole('button', { name: 'Genesis' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show books' }))
  expect(screen.getByRole('button', { name: 'Genesis' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Hide chapters/ }))
  expect(screen.queryByRole('button', { name: '3' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Show chapters/ }))
  expect(screen.getByRole('button', { name: '3' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Collapse inspector' }))
  expect(screen.getByRole('button', { name: 'Show inspector' })).toBeTruthy()
})

test('filters instantly, removes nonmatches, and does not send on Enter in the search field', async () => {
  const search = setup(); const live = jest.fn(); render(<BiblePicker onSendVerse={live} />)
  await screen.findByText('In the beginning.')
  const input = screen.getByRole('textbox', { name: 'Search verses or references' })
  fireEvent.change(input, { target: { value: 'John 3:16' } })
  await waitFor(() => expect(search).toHaveBeenCalledWith('John 3:16', 1))
  await screen.findByText(verses[0].text)
  expect(screen.queryByText('In the beginning.')).toBeNull()
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => expect(screen.getByText('1 verse selected')).toBeTruthy())
  expect(live).not.toHaveBeenCalled()
  fireEvent.change(input, { target: { value: 'believeth' } })
  await screen.findByText(verses[2].text)
  expect(screen.queryByText(verses[0].text)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Clear verse search' }))
  await screen.findByText(verses[0].text)
})

test('click sends live immediately and checkboxes / Shift send selected passage together', async () => {
  setup(); const live = jest.fn(() => true); const preview = jest.fn(); render(<BiblePicker onSendVerse={live} onPreviewVerse={preview} />)
  await chooseJohn()
  fireEvent.click(screen.getAllByText(verses[0].text)[0])
  expect(live).toHaveBeenLastCalledWith(expect.objectContaining({ book: 'John', chapter: 3, verse: 16, reference: 'John 3:16' }), 'KJV')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select verse John 3:18' }))
  expect(live).toHaveBeenLastCalledWith(expect.objectContaining({ reference: 'John 3:16, 18', text: expect.stringContaining('18 He that') }), 'KJV')
  fireEvent.click(screen.getAllByText(verses[0].text)[0])
  fireEvent.click(screen.getAllByText(verses[2].text)[0], { shiftKey: true })
  expect(live).toHaveBeenLastCalledWith(expect.objectContaining({ reference: 'John 3:16–18', endVerse: 18, text: expect.stringContaining('17 For God') }), 'KJV')
  expect(preview).toHaveBeenCalled()
})

test('click-to-live can be disabled and failed live sends are reported without changing preview', async () => {
  setup(); const live = jest.fn(() => false); const preview = jest.fn(); render(<BiblePicker onSendVerse={live} onPreviewVerse={preview} />)
  await chooseJohn(); fireEvent.click(screen.getByRole('checkbox', { name: 'Send live on click' })); fireEvent.click(screen.getAllByText(verses[0].text)[0])
  expect(live).not.toHaveBeenCalled(); expect(preview).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Send live on click' })); fireEvent.click(screen.getAllByText(verses[0].text)[0])
  expect(live).toHaveBeenCalled(); expect(screen.getByText('Presentation paused')).toBeTruthy()
})

test('copies selected scripture with its reference and translation through the desktop clipboard', async () => {
  setup()
  const writeText = jest.fn(async (_text: string) => {})
  ;(window as any).worship.clipboard = { writeText }
  render(<BiblePicker />)
  await chooseJohn()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select verse John 3:16' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select verse John 3:17' }))
  fireEvent.click(screen.getByRole('button', { name: 'Copy selected' }))
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('John 3:16–17 (KJV)')))
  expect(writeText.mock.calls[0][0]).toContain('17 For God sent not his Son.')
  await screen.findByText('Copied to clipboard')
})

test('song cards filter title, artist and lyric and expose a zero-results state', () => {
  const songs = [{ id: 1, title: 'Amazing Grace', artist: 'John Newton', sections: [{ id: 1, type: 'Verse', text: 'Amazing grace, how sweet the sound' }] }, { id: 2, title: 'Holy, Holy, Holy', artist: 'Reginald Heber', sections: [{ id: 2, type: 'Verse', text: 'Lord God Almighty' }] }]
  const Wrapper = () => { const [query, setQuery] = React.useState(''); return <LibraryWorkspace songs={songs} filteredSongs={filterSongs(songs, query)} selectedSongId={0} mediaAssets={[]} bibleCount={0} songSearchQuery={query} librarySort="name" libraryViewMode="grid" onSearchChange={setQuery} onSortChange={() => {}} onViewModeChange={() => {}} onSelectSong={() => {}} onAddSong={() => {}} onImportSongs={() => {}} onImportMedia={() => {}} onOpenMediaWorkspace={() => {}} onRenameSong={() => {}} onDeleteSong={() => {}} /> }
  render(<Wrapper />)
  const input = screen.getByRole('textbox', { name: 'Search songs or lyrics' })
  fireEvent.change(input, { target: { value: 'sweet sound' } })
  expect(screen.getByText('Amazing Grace')).toBeTruthy(); expect(screen.queryByText('Holy, Holy, Holy')).toBeNull()
  fireEvent.change(input, { target: { value: 'zzzz' } })
  expect(screen.getByText('No songs match your search')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear song search' }))
  expect(screen.getByText('Holy, Holy, Holy')).toBeTruthy()
})
