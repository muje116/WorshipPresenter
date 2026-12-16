import React, { useMemo, useState } from 'react'
import { AppIcon, Panel, MediaCard, Chip } from './ui'
import type { IconName } from './ui'
import { filterSongs } from '../services/songSearch'

type Song = { id: number; title: string; artist?: string; sections: any[] }
type MediaAsset = { id: number; path: string; type: string; name?: string; folderId?: number | null }

type LibraryCategory = 'songs' | 'bibles' | 'media' | 'videos' | 'backgrounds'

type Props = {
  songs: Song[]
  filteredSongs: Song[]
  selectedSongId: number
  mediaAssets: MediaAsset[]
  bibleCount: number
  songSearchQuery: string
  librarySort: 'name' | 'sections'
  libraryViewMode: 'grid' | 'list'
  isOnAir?: boolean
  liveMediaPath?: string
  onSearchChange: (q: string) => void
  onSortChange: (sort: 'name' | 'sections') => void
  onViewModeChange: (mode: 'grid' | 'list') => void
  onSelectSong: (id: number) => void
  onAddSong: () => void
  onImportSongs: () => void
  onImportMedia: () => void
  onOpenMediaWorkspace: () => void
  onRenameSong: (song: Song) => void
  onDeleteSong: (song: Song) => void
}

const mediaFileUrl = (value: string) => {
  if (/^(https?:|file:)/i.test(value)) return value
  const normalized = value.replace(/\\/g, '/')
  return encodeURI(normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`)
}

const CATEGORY_META: Array<{ key: LibraryCategory; label: string; icon: IconName }> = [
  { key: 'songs', label: 'Songs', icon: 'library' },
  { key: 'bibles', label: 'Bibles', icon: 'scripture' },
  { key: 'media', label: 'Media', icon: 'media' },
  { key: 'videos', label: 'Videos', icon: 'play' },
  { key: 'backgrounds', label: 'Backgrounds', icon: 'palette' },
]

export const LibraryWorkspace: React.FC<Props> = ({
  songs,
  filteredSongs,
  selectedSongId,
  mediaAssets,
  bibleCount,
  songSearchQuery,
  librarySort,
  libraryViewMode,
  isOnAir,
  liveMediaPath,
  onSearchChange,
  onSortChange,
  onViewModeChange,
  onSelectSong,
  onAddSong,
  onImportSongs,
  onImportMedia,
  onOpenMediaWorkspace,
  onRenameSong,
  onDeleteSong,
}) => {
  const [category, setCategory] = useState<LibraryCategory>('songs')
  const [mediaSearch, setMediaSearch] = useState('')
  const [mediaSort, setMediaSort] = useState<'name' | 'recent'>('name')
  const visibleSongs = useMemo(() => filterSongs(filteredSongs, songSearchQuery), [filteredSongs, songSearchQuery])

  const videoAssets = useMemo(() => mediaAssets.filter((item) => item.type === 'video'), [mediaAssets])
  const imageAssets = useMemo(() => mediaAssets.filter((item) => item.type === 'image'), [mediaAssets])
  const mediaCount = mediaAssets.length

  const categoryCount = (key: LibraryCategory): string => {
    switch (key) {
      case 'songs': return String(songs.length)
      case 'bibles': return String(bibleCount)
      case 'media': return mediaCount ? String(mediaCount) : '—'
      case 'videos': return String(videoAssets.length)
      case 'backgrounds': return String(imageAssets.length)
    }
  }

  const categoryAssets = useMemo(() => {
    switch (category) {
      case 'videos': return videoAssets
      case 'backgrounds': return imageAssets
      case 'media': return mediaAssets
      default: return []
    }
  }, [category, mediaAssets, videoAssets, imageAssets])

  const assetLabel = (asset: MediaAsset) => asset.name || asset.path.split(/[\\/]/).pop() || 'Untitled'

  const visibleMediaAssets = useMemo(() => {
    const terms = mediaSearch.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const matched = terms.length
      ? categoryAssets.filter((asset) => {
          const haystack = `${assetLabel(asset)} ${asset.path} ${asset.type}`.toLowerCase()
          return terms.every((term) => haystack.includes(term))
        })
      : categoryAssets
    return [...matched].sort((a, b) => mediaSort === 'name'
      ? assetLabel(a).localeCompare(assetLabel(b))
      : b.id - a.id)
  }, [categoryAssets, mediaSearch, mediaSort])

  const isMediaCategory = category !== 'songs' && category !== 'bibles'

  const handleCategoryClick = (key: LibraryCategory) => {
    setCategory(key)
    setMediaSearch('')
  }

  const renderMediaGrid = () => {
    if (categoryAssets.length === 0) {
      return (
        <div className="library-empty-state">
          <AppIcon name="media" size={40} />
          <h3>No {category === 'videos' ? 'videos' : category === 'backgrounds' ? 'backgrounds' : 'media'} yet</h3>
          <p>Import images and videos to use as backgrounds and media cues.</p>
          <button className="soft-button" onClick={onImportMedia}>
            <AppIcon name="upload" size={14} /> Import Media
          </button>
        </div>
      )
    }

    if (visibleMediaAssets.length === 0) {
      return (
        <div className="library-empty-state">
          <AppIcon name="search" size={40} />
          <h3>No matches</h3>
          <p>No assets match “{mediaSearch}”. Try a different search term.</p>
          <button className="soft-button" onClick={() => setMediaSearch('')}>Clear search</button>
        </div>
      )
    }

    if (libraryViewMode === 'list') {
      return (
        <div className="library-list">
          {visibleMediaAssets.map((asset) => {
            const isLive = Boolean(isOnAir && liveMediaPath && asset.path === liveMediaPath)
            return (
              <div key={asset.id} className={`media-list-item ${isLive ? 'selected' : ''}`} onClick={onOpenMediaWorkspace}>
                <div className="media-list-thumb">
                  {asset.type === 'image'
                    ? <img src={mediaFileUrl(asset.path)} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} />
                    : <AppIcon name="play" size={18} />}
                </div>
                <div className="media-list-info">
                  <div className="media-list-name">{assetLabel(asset)}</div>
                  <div className="media-list-meta">{asset.type}{isLive ? ' · On air' : ''}</div>
                </div>
                {isLive && <span className="media-card-badge">LIVE</span>}
              </div>
            )
          })}
        </div>
      )
    }

    return (
      <div className="bento-grid">
        {visibleMediaAssets.map((asset) => {
          const isLive = Boolean(isOnAir && liveMediaPath && asset.path === liveMediaPath)
          const thumb = asset.type === 'image' ? mediaFileUrl(asset.path) : undefined
          return (
            <div key={asset.id} className="library-song-entry">
              <MediaCard
                title={assetLabel(asset)}
                subtitle={`${asset.type}${isLive ? ' · On air' : ''}`}
                thumbnail={thumb}
                badge={isLive ? 'LIVE' : undefined}
                active={isLive}
                onClick={onOpenMediaWorkspace}
                overlay={
                  <button
                    className="soft-button"
                    onClick={(event) => { event.stopPropagation(); onOpenMediaWorkspace() }}
                  >
                    <AppIcon name="external" size={13} /> Open
                  </button>
                }
              />
            </div>
          )
        })}
      </div>
    )
  }

  const renderBibleCount = () => (
    <div className="library-empty-state">
      <AppIcon name="scripture" size={40} />
      <h3>{bibleCount} translation{bibleCount !== 1 ? 's' : ''} available</h3>
      <p>Open the Scripture workspace to browse, search, and project Bible passages.</p>
    </div>
  )

  return (
    <div className="workspace-grid workspace-library">
      <Panel className="library-filters">
        <div className="library-sidebar-heading">
          <span className="panel-eyebrow">BROWSE CONTENT</span>
          <h2>Content Library</h2>
        </div>
        <div className="filter-list">
          {CATEGORY_META.map(({ key, label, icon }) => (
            <button
              key={key}
              className={`filter-item ${category === key ? 'active' : ''}`}
              onClick={() => handleCategoryClick(key)}
            >
              <span className="filter-item-label">
                <AppIcon name={icon} size={15} /> {label}
              </span>
              <span>{categoryCount(key)}</span>
            </button>
          ))}
        </div>
        <div className="library-filter-divider" />
        <div className="library-sidebar-heading compact"><span className="panel-eyebrow">TAGS</span></div>
        <div className="chip-group">
          {['Worship', 'Uplifting', 'Sermon', 'Announcements', 'Instrumental', 'Easter'].map((tag) => (
            <Chip key={tag}>{tag}</Chip>
          ))}
        </div>
        <div className="library-sidebar-note"><AppIcon name="info" size={14} /> Use tags and search together to find service-ready content.</div>
      </Panel>

      <Panel className="library-grid-panel">
        {category === 'songs' && (
          <>
            <div className="library-toolbar">
              <div className="library-title-block">
                <span className="panel-eyebrow">SONGS / ALL SONGS</span>
                <h2>Song Library</h2>
                <p role="status">{visibleSongs.length} of {songs.length} songs{songSearchQuery.trim() ? ` matching “${songSearchQuery.trim()}”` : ''}</p>
              </div>
              <div className="toolbar-inline">
                <label className="input-with-icon">
                  <AppIcon name="search" size={15} />
                  <input
                    value={songSearchQuery}
                    onChange={(event) => onSearchChange(event.target.value)}
                    placeholder="Search songs or lyrics..."
                    className="input"
                    aria-label="Search songs or lyrics"
                  />
                  {songSearchQuery && <button className="text-button" aria-label="Clear song search" onClick={() => onSearchChange('')}>×</button>}
                </label>
                <button className="soft-button" onClick={onImportSongs}>
                  <AppIcon name="upload" size={14} /> Import Songs
                </button>
                <select
                  className="input"
                  style={{ width: 130 }}
                  value={librarySort}
                  onChange={(event) => onSortChange(event.target.value as 'name' | 'sections')}
                >
                  <option value="name">Sort: Name</option>
                  <option value="sections">Sort: Sections</option>
                </select>
                <div className="view-toggle-group">
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => onViewModeChange('grid')}
                    title="Grid view"
                  >
                    <AppIcon name="grid" size={15} />
                  </button>
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'list' ? 'active' : ''}`}
                    onClick={() => onViewModeChange('list')}
                    title="List view"
                  >
                    <AppIcon name="list" size={15} />
                  </button>
                </div>
                <button className="live-button" onClick={onAddSong}>
                  <AppIcon name="plus" size={14} /> Add Song
                </button>
              </div>
            </div>

            <div className={libraryViewMode === 'grid' ? 'bento-grid' : 'library-list'}>
              {!visibleSongs.length && <div className="library-empty-state"><AppIcon name="search" size={36} /><h3>{songSearchQuery.trim() ? 'No songs match your search' : 'No songs yet'}</h3><p>{songSearchQuery.trim() ? 'Try a title, artist, or lyric.' : 'Add or import a song to start your library.'}</p>{songSearchQuery.trim() && <button className="soft-button" onClick={() => onSearchChange('')}>Clear search</button>}</div>}
              {visibleSongs.map((song) => (
                <div key={song.id} className="library-song-entry">
                  <MediaCard
                    title={song.title || 'Untitled Song'}
                    subtitle={`${song.artist ? `${song.artist} · ` : ''}${song.sections.length} sections`}
                    active={song.id === selectedSongId}
                    onClick={() => onSelectSong(song.id)}
                  />
                  <div className="library-song-actions">
                    <button
                      className="soft-button"
                      onClick={() => onRenameSong(song)}
                      title="Rename song"
                    >
                      <AppIcon name="editor" size={13} />
                      Rename
                    </button>
                    <button
                      className="soft-button danger-ghost"
                      onClick={() => onDeleteSong(song)}
                      title="Delete song"
                    >
                      <AppIcon name="trash" size={13} />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {category === 'bibles' && renderBibleCount()}

        {isMediaCategory && (
          <>
            <div className="library-toolbar">
              <div className="library-title-block">
                <span className="panel-eyebrow">MEDIA / {category.toUpperCase()}</span>
                <h2>{category === 'videos' ? 'Videos' : category === 'backgrounds' ? 'Backgrounds' : 'All Media'}</h2>
                <p>{visibleMediaAssets.length} of {categoryAssets.length} asset{categoryAssets.length !== 1 ? 's' : ''}</p>
              </div>
              <div className="toolbar-inline">
                <label className="input-with-icon">
                  <AppIcon name="search" size={15} />
                  <input
                    value={mediaSearch}
                    onChange={(event) => setMediaSearch(event.target.value)}
                    placeholder="Search media..."
                    className="input"
                    aria-label="Search media assets"
                  />
                </label>
                <button className="soft-button" onClick={onImportMedia}>
                  <AppIcon name="upload" size={14} /> Import Media
                </button>
                <button className="soft-button" onClick={onOpenMediaWorkspace} title="Select assets in the Media gallery to edit tags and folders in bulk">
                  <AppIcon name="editor" size={14} /> Batch Metadata
                </button>
                <select
                  className="input"
                  style={{ width: 130 }}
                  value={mediaSort}
                  aria-label="Sort media"
                  onChange={(event) => setMediaSort(event.target.value as 'name' | 'recent')}
                >
                  <option value="name">Sort: Name</option>
                  <option value="recent">Sort: Recent</option>
                </select>
                <div className="view-toggle-group">
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => onViewModeChange('grid')}
                    title="Grid view"
                  >
                    <AppIcon name="grid" size={15} />
                  </button>
                  <button
                    className={`view-toggle-btn ${libraryViewMode === 'list' ? 'active' : ''}`}
                    onClick={() => onViewModeChange('list')}
                    title="List view"
                  >
                    <AppIcon name="list" size={15} />
                  </button>
                </div>
              </div>
            </div>
            {renderMediaGrid()}
          </>
        )}
      </Panel>
    </div>
  )
}
