/** @jest-environment jsdom */
import React from 'react'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BiblePicker } from '../src/renderer/app/components/BiblePicker'
import { LibraryWorkspace } from '../src/renderer/app/components/LibraryWorkspace'
import { MediaLibrary } from '../src/renderer/app/components/MediaLibrary'

const VERSES = [
  { book: 'Genesis', chapter: 1, verse: 1, text: 'In the beginning God created the heaven and the earth.' },
  { book: 'Genesis', chapter: 1, verse: 2, text: 'And the earth was without form, and void.' },
]

const mockBibles = (setState = jest.fn()) => {
  ;(global as any).window = Object.assign(window, {
    worship: {
      bibles: {
        listTranslations: jest.fn(async () => [{ id: 1, code: 'KJV', name: 'King James Version' }]),
        getChapters: jest.fn(async () => [1]),
        getVerses: jest.fn(async () => VERSES),
        getOnlineSources: jest.fn(async () => []),
        onDownloadProgress: jest.fn(() => jest.fn()),
      },
      outputs: { list: jest.fn(async () => [{ id: 1 }]), setState },
    },
  })
  return setState
}

describe('Scripture keyboard handling', () => {
  test('Enter in the reference search box searches without sending the selected verse live', async () => {
    const setState = mockBibles()
    render(<BiblePicker />)

    const verse = await screen.findByText(/In the beginning God created/i)
    await act(async () => { fireEvent.click(verse) })
    setState.mockClear()

    const search = screen.getByPlaceholderText(/Genesis 1:1/i)
    await act(async () => {
      fireEvent.change(search, { target: { value: 'Genesis 1:2' } })
      fireEvent.keyDown(search, { key: 'Enter' })
    })

    expect(setState).not.toHaveBeenCalled()
  })

  test('ArrowDown inside a select does not move the verse selection', async () => {
    mockBibles()
    const { container } = render(<BiblePicker />)

    const verse = await screen.findByText(/In the beginning God created/i)
    await act(async () => { fireEvent.click(verse) })
    expect(container.querySelector('.verse-card-ref')?.textContent).toBe('Genesis 1:1')

    const selects = container.querySelectorAll('select')
    expect(selects.length).toBeGreaterThan(0)

    await act(async () => { fireEvent.keyDown(selects[0], { key: 'ArrowDown' }) })

    // Verse 1 must still be selected; the arrow belonged to the select, not the verse list.
    expect(container.querySelector('.verse-card-ref')?.textContent).toBe('Genesis 1:1')
  })

  test('ArrowDown outside a field still advances the selected verse', async () => {
    mockBibles()
    const { container } = render(<BiblePicker />)

    const verse = await screen.findByText(/In the beginning God created/i)
    await act(async () => { fireEvent.click(verse) })
    expect(container.querySelector('.verse-card-ref')?.textContent).toBe('Genesis 1:1')

    await act(async () => { fireEvent.keyDown(document.body, { key: 'ArrowDown' }) })

    expect(container.querySelector('.verse-card-ref')?.textContent).toBe('Genesis 1:2')
  })

  test('Enter on a focused button activates the button rather than sending to the projector', async () => {
    const setState = mockBibles()
    render(<BiblePicker />)

    const verse = await screen.findByText(/In the beginning God created/i)
    await act(async () => { fireEvent.click(verse) })
    setState.mockClear()

    const copyButton = await screen.findByRole('button', { name: /copy/i })
    await act(async () => { fireEvent.keyDown(copyButton, { key: 'Enter' }) })

    expect(setState).not.toHaveBeenCalled()
  })
})

describe('Resource library media categories', () => {
  const props = {
    songs: [],
    filteredSongs: [],
    selectedSongId: 0,
    bibleCount: 2,
    songSearchQuery: '',
    librarySort: 'name' as const,
    libraryViewMode: 'grid' as const,
    onSearchChange: jest.fn(),
    onSortChange: jest.fn(),
    onViewModeChange: jest.fn(),
    onSelectSong: jest.fn(),
    onAddSong: jest.fn(),
    onImportSongs: jest.fn(),
    onImportMedia: jest.fn(),
    onOpenMediaWorkspace: jest.fn(),
    onRenameSong: jest.fn(),
    onDeleteSong: jest.fn(),
    mediaAssets: [
      { id: 1, path: 'C:/media/sunrise.jpg', type: 'image', name: 'Sunrise' },
      { id: 2, path: 'C:/media/ocean.mp4', type: 'video', name: 'Ocean Loop' },
    ],
  }

  test('switching to Videos filters results and exposes search, sort and view controls', async () => {
    render(<LibraryWorkspace {...props} />)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Videos/i })) })

    expect(screen.getByText('Ocean Loop')).toBeTruthy()
    expect(screen.queryByText('Sunrise')).toBeNull()
    expect(screen.getByLabelText('Search media assets')).toBeTruthy()
    expect(screen.getByLabelText('Sort media')).toBeTruthy()
    expect(screen.getByTitle('List view')).toBeTruthy()
  })

  test('media search narrows the grid and reports the filtered count', async () => {
    render(<LibraryWorkspace {...props} />)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Media/i })) })
    expect(screen.getByText('Sunrise')).toBeTruthy()
    expect(screen.getByText('Ocean Loop')).toBeTruthy()

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Search media assets'), { target: { value: 'ocean' } })
    })

    expect(screen.queryByText('Sunrise')).toBeNull()
    expect(screen.getByText('Ocean Loop')).toBeTruthy()
    expect(screen.getByText(/1 of 2 assets/i)).toBeTruthy()
  })
})

describe('Media gallery trash and archive views', () => {
  const mockMedia = (assets: any[]) => {
    const updateAsset = jest.fn(async () => ({}))
    ;(global as any).window = Object.assign(window, {
      worship: {
        media: {
          getAssets: jest.fn(async () => assets),
          getFolders: jest.fn(async () => [{ id: 9, name: 'Sermon Slides', parent_id: null }]),
          updateAsset,
          deleteAsset: jest.fn(async () => {}),
        },
        schedule: { getItems: jest.fn(async () => []), addItem: jest.fn(async () => ({})) },
      },
    })
    ;(global as any).confirm = jest.fn(() => true)
    return updateAsset
  }

  test('folders are hidden in the Trash view and only trashed assets are listed', async () => {
    mockMedia([
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: [] },
      { id: 2, path: 'C:/media/gone.jpg', type: 'image', name: 'Gone', tags: ['__trashed'] },
    ])

    const { container } = render(<MediaLibrary mediaType="image" onMediaSelect={jest.fn()} />)
    await screen.findByText('Keep')
    expect(container.querySelectorAll('.folder-card').length).toBe(1)

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Trash/i })) })

    await waitFor(() => expect(screen.queryByText('Keep')).toBeNull())
    expect(screen.getByText('Gone')).toBeTruthy()
    expect(container.querySelectorAll('.folder-card').length).toBe(0)
  })

  test('trashing the inspected asset clears the inspector instead of leaving stale actions', async () => {
    let trashed = false
    const rows = () => [
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: trashed ? ['__trashed'] : [] },
      { id: 2, path: 'C:/media/other.jpg', type: 'image', name: 'Other', tags: trashed ? ['__trashed'] : [] },
    ]
    const updateAsset = mockMedia(rows())
    ;(window as any).worship.media.getAssets.mockImplementation(async () => rows())
    updateAsset.mockImplementation(async () => { trashed = true; return {} })

    const { container } = render(<MediaLibrary mediaType="image" onMediaSelect={jest.fn()} />)
    const keep = await screen.findByText('Keep')
    await act(async () => { fireEvent.click(keep) })
    expect(screen.getByDisplayValue('Keep')).toBeTruthy()

    // Plain click selects Keep, Ctrl-click Other extends to a multi-selection.
    await act(async () => { fireEvent.click(screen.getByText('Other'), { ctrlKey: true }) })
    expect(screen.getByText('2 selected')).toBeTruthy()

    const commandBar = container.querySelector('.media-command-bar') as HTMLElement
    await act(async () => {
      fireEvent.click(Array.from(commandBar.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Trash')!)
    })

    await waitFor(() => expect(updateAsset).toHaveBeenCalled())
    // Both assets left the active view, so the inspector must no longer offer actions on Keep.
    await waitFor(() => expect(screen.queryByDisplayValue('Keep')).toBeNull())
    expect(screen.queryByText('2 selected')).toBeNull()
  })
})
