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

  const renderMedia = async (props: Partial<React.ComponentProps<typeof MediaLibrary>> = {}) => {
    let result!: ReturnType<typeof render>
    await act(async () => { result = render(<MediaLibrary mediaType="image" onMediaSelect={jest.fn()} {...props} />); await Promise.resolve() })
    return result
  }

  test('folders are hidden in the Trash view and only trashed assets are listed', async () => {
    mockMedia([
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: [] },
      { id: 2, path: 'C:/media/gone.jpg', type: 'image', name: 'Gone', tags: ['__trashed'] },
    ])

    const { container } = await renderMedia()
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

    const { container } = await renderMedia()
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

  test('bulk metadata appends tags to every selected asset and preserves Trash state', async () => {
    const updateAsset = mockMedia([
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: ['Worship', '__trashed'] },
      { id: 2, path: 'C:/media/other.jpg', type: 'image', name: 'Other', tags: ['worship', '__trashed'] },
    ])

    const { container } = await renderMedia()

    // Metadata editing is available in Trash so items can be tagged before restoring.
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Trash/i })) })
    await screen.findByText('Keep')
    await screen.findByText('Other')

    await act(async () => { fireEvent.click(screen.getByText('Keep')) })
    await act(async () => { fireEvent.click(screen.getByText('Other'), { ctrlKey: true }) })
    expect(screen.getByText('2 selected')).toBeTruthy()

    const commandBar = container.querySelector('.media-command-bar') as HTMLElement
    await act(async () => {
      fireEvent.click(Array.from(commandBar.querySelectorAll('button')).find((b) => /Edit Metadata/i.test(b.textContent || ''))!)
    })

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tags to add to selected assets'), { target: { value: 'Easter, worship, Baptism' } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to 2/i }))
    })

    await waitFor(() => expect(updateAsset).toHaveBeenCalledTimes(2))

    // Existing tags are kept, duplicates are skipped case-insensitively, system tags survive.
    expect(updateAsset).toHaveBeenCalledWith({ id: 1, tags: ['Worship', 'Easter', 'Baptism', '__trashed'] })
    expect(updateAsset).toHaveBeenCalledWith({ id: 2, tags: ['worship', 'Easter', 'Baptism', '__trashed'] })
  })

  test('bulk metadata can move the selection into a folder', async () => {
    const updateAsset = mockMedia([
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: [] },
      { id: 2, path: 'C:/media/other.jpg', type: 'image', name: 'Other', tags: [] },
    ])

    const { container } = await renderMedia()
    await screen.findByText('Keep')

    await act(async () => { fireEvent.click(screen.getByText('Keep')) })
    await act(async () => { fireEvent.click(screen.getByText('Other'), { ctrlKey: true }) })

    const commandBar = container.querySelector('.media-command-bar') as HTMLElement
    await act(async () => {
      fireEvent.click(Array.from(commandBar.querySelectorAll('button')).find((b) => /Edit Metadata/i.test(b.textContent || ''))!)
    })

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Folder for selected assets'), { target: { value: '9' } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to 2/i }))
    })

    await waitFor(() => expect(updateAsset).toHaveBeenCalledTimes(2))
    expect(updateAsset).toHaveBeenCalledWith({ id: 1, folderId: 9 })
    expect(updateAsset).toHaveBeenCalledWith({ id: 2, folderId: 9 })
  })

  test('bulk metadata with nothing filled in reports instead of writing', async () => {
    const updateAsset = mockMedia([
      { id: 1, path: 'C:/media/keep.jpg', type: 'image', name: 'Keep', tags: [] },
      { id: 2, path: 'C:/media/other.jpg', type: 'image', name: 'Other', tags: [] },
    ])
    const onNotify = jest.fn()

    const { container } = await renderMedia({ onNotify })
    await screen.findByText('Keep')

    await act(async () => { fireEvent.click(screen.getByText('Keep')) })
    await act(async () => { fireEvent.click(screen.getByText('Other'), { ctrlKey: true }) })

    const commandBar = container.querySelector('.media-command-bar') as HTMLElement
    await act(async () => {
      fireEvent.click(Array.from(commandBar.querySelectorAll('button')).find((b) => /Edit Metadata/i.test(b.textContent || ''))!)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Apply to 2/i }))
    })

    expect(updateAsset).not.toHaveBeenCalled()
    expect(onNotify).toHaveBeenCalledWith('Nothing to apply', expect.any(String), 'warn')
  })
})
