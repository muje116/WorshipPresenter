import React, { useEffect, useState } from 'react'
import { useStore } from '../store'
import { dbService } from '../services/db'
import { AUDIO_BUSES, AudioBus, formatPlaybackTime, MediaPlaybackSettings, VideoCountdownPosition, presentationAssetUrl, presentationAssetName, presentationMediaType } from '../../../shared/presentation'
import { AppIcon, IconName } from './ui'
import { browserMedia, pickBrowserMedia } from '../services/browserMedia'

declare const window: any

interface MediaAsset {
  id: number
  path: string
  type: 'image' | 'video'
  name?: string
  thumbnail?: string | null
  duration?: number | null
  folder_id?: number | null
  tags?: string[] | string
  missing?: boolean
  fileSize?: number
  modifiedAt?: number | null
}

interface MediaFolder {
  id: number
  name: string
  parent_id: number | null
}

type PreviewMetadata = { path: string; width: number; height: number; duration?: number }
type MediaOptimizationProfile = { flags: string[]; tips: string[]; estimatedBitrateMbps?: number }

interface MediaLibraryProps {
  mediaType: 'image' | 'video'
  onMediaSelect: (asset: MediaAsset) => void
  onSendToPreview?: (asset: MediaAsset, playback?: MediaPlaybackSettings) => void
  onSendToLive?: (asset: MediaAsset, playback?: MediaPlaybackSettings) => boolean | void
  onQueueAsset?: (asset: MediaAsset, playback?: MediaPlaybackSettings) => Promise<void> | void
  onMediaAssetsChanged?: () => void | Promise<void>
  onNotify?: (title: string, detail?: string, tone?: 'info' | 'success' | 'warn') => void
}

type MediaFilter = 'all' | 'image' | 'video' | 'background' | 'loop'

const mediaFileUrl = (value: string) => presentationAssetUrl(value)

const getMediaOptimizationProfile = (asset: MediaAsset, metadata?: PreviewMetadata | null): MediaOptimizationProfile => {
  const flags: string[] = []
  const tips: string[] = []
  const extension = (asset.path.startsWith('data:') ? asset.name || '' : asset.path).split(/[\\/]/).pop()?.split('.').pop()?.toLowerCase() || ''
  const width = metadata?.path === asset.path ? metadata.width : 0
  const height = metadata?.path === asset.path ? metadata.height : 0
  const fileSize = Number(asset.fileSize || 0)

  if (asset.missing) return { flags, tips: ['Relink the source file before using it in a show.'] }
  if (asset.type === 'image') {
    if (width > 3840 || height > 2160) flags.push(`Image is ${width.toLocaleString()} × ${height.toLocaleString()} px, above UHD dimensions.`)
    if (fileSize > 25 * 1024 * 1024) flags.push(`Image file is ${(fileSize / 1024 / 1024).toFixed(0)} MB.`)
    tips.push('For HD outputs, use a show copy near the largest output resolution to reduce texture memory and loading time.')
    tips.push(extension === 'png' ? 'Keep PNG for transparency; for photographic backgrounds without transparency, a JPEG or WebP copy is usually smaller.' : 'Keep the original master and use a compressed show copy for large photographic backgrounds.')
    return { flags, tips }
  }

  const duration = metadata?.path === asset.path ? Number(metadata.duration || 0) : Number(asset.duration || 0)
  const estimatedBitrateMbps = duration > 0 && fileSize > 0 ? fileSize * 8 / duration / 1_000_000 : undefined
  if (width > 3840 || height > 2160) flags.push(`Video is ${width.toLocaleString()} × ${height.toLocaleString()} px, above UHD dimensions.`)
  if (fileSize > 1_000 * 1024 * 1024) flags.push(`Video file is ${(fileSize / 1024 / 1024 / 1024).toFixed(1)} GB and may take longer to preload or seek.`)
  if (estimatedBitrateMbps && estimatedBitrateMbps > 50) flags.push(`Estimated average bitrate is about ${estimatedBitrateMbps.toFixed(0)} Mbps.`)
  tips.push('For reliable show playback, use a local H.264 MP4 copy at the largest active output resolution and frame rate you need.')
  tips.push('Keep the source master; switch to an optimized show copy if preload time, seeking, or dropped frames become an issue.')
  return { flags, tips, estimatedBitrateMbps }
}

export const MediaLibrary: React.FC<MediaLibraryProps> = ({ mediaType: _initialType, onMediaSelect, onSendToPreview, onSendToLive, onQueueAsset, onMediaAssetsChanged, onNotify }) => {
  const setCurrentSlide = useStore((state) => state.setCurrentSlide)
  const setLiveSlide = useStore((state) => state.setLiveSlide)
  const setTheme = useStore((state) => state.setTheme)
  const theme = useStore((state) => state.theme)

  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([])
  const [folders, setFolders] = useState<MediaFolder[]>([])
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [isImporting, setIsImporting] = useState(false)
  const [activeFilter, setActiveFilter] = useState<MediaFilter>('all')
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [sortMode, setSortMode] = useState<'recent' | 'name'>('recent')
  const [searchQuery, setSearchQuery] = useState('')
  const [videoLoop, setVideoLoop] = useState(true)
  const [videoMuted, setVideoMuted] = useState(true)
  const [videoPlaybackRate, setVideoPlaybackRate] = useState(1)
  const [videoVolume, setVideoVolume] = useState(100)
  const [videoFadeInMs, setVideoFadeInMs] = useState(0)
  const [videoFadeOutMs, setVideoFadeOutMs] = useState(0)
  const [videoAudioBus, setVideoAudioBus] = useState<AudioBus>('program')
  const [videoCountdownMode, setVideoCountdownMode] = useState<'off' | 'remaining'>('off')
  const [videoCountdownPosition, setVideoCountdownPosition] = useState<VideoCountdownPosition>('bottom-right')
  const [previewRemainingSeconds, setPreviewRemainingSeconds] = useState<number | null>(null)
  const [previewMetadata, setPreviewMetadata] = useState<PreviewMetadata | null>(null)
  const videoPreviewRef = React.useRef<HTMLVideoElement | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const [libraryView, setLibraryView] = useState<'active' | 'trash' | 'archive'>('active')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const lastClickedIdRef = React.useRef<number | null>(null)
  const [batchMetadataOpen, setBatchMetadataOpen] = useState(false)
  const [batchTagsDraft, setBatchTagsDraft] = useState('')
  const [batchFolderDraft, setBatchFolderDraft] = useState('')

  useEffect(() => {
    loadMediaAssets()
    loadFolders()
  }, [activeFilter, currentFolderId])

  useEffect(() => {
    if (videoPreviewRef.current) {
      videoPreviewRef.current.volume = videoVolume / 100
      videoPreviewRef.current.playbackRate = videoPlaybackRate
    }
  }, [videoVolume, videoPlaybackRate, selectedAsset?.path, selectedAsset?.type])

  const updatePreviewCountdown = (video: HTMLVideoElement | null) => {
    if (videoCountdownMode !== 'remaining' || !video || !Number.isFinite(video.duration)) {
      setPreviewRemainingSeconds(null)
      return
    }
    setPreviewRemainingSeconds(Math.ceil(Math.max(0, video.duration - video.currentTime) / videoPlaybackRate))
  }

  useEffect(() => {
    updatePreviewCountdown(videoPreviewRef.current)
  }, [videoCountdownMode, videoPlaybackRate, selectedAsset?.path])

  useEffect(() => { setPreviewError('') }, [selectedAsset?.path])

  const getVideoPlaybackSettings = (): MediaPlaybackSettings => ({
    loop: videoLoop,
    muted: videoMuted,
    playbackRate: videoPlaybackRate,
    volume: videoVolume / 100,
    fadeInMs: videoFadeInMs,
    fadeOutMs: videoFadeOutMs,
    audioBus: videoAudioBus,
    countdownMode: videoCountdownMode,
    countdownPosition: videoCountdownPosition,
  })

  const countdownPositionStyle: React.CSSProperties = {
    ...(videoCountdownPosition.startsWith('top') ? { top: 10 } : { bottom: 10 }),
    ...(videoCountdownPosition.endsWith('left') ? { left: 10 } : { right: 10 }),
  }

  const loadMediaAssets = async () => {
    try {
      const typeFilter = activeFilter === 'all'
        ? undefined
        : activeFilter === 'image' || activeFilter === 'background'
          ? 'image'
          : 'video'
      const results = await dbService.media.getAssets(currentFolderId, typeFilter)
      const normalized = (results || []).map((asset: any) => ({
        ...asset,
        tags: Array.isArray(asset.tags) ? asset.tags : (() => { try { return JSON.parse(asset.tags || '[]') } catch { return [] } })(),
        name: asset.name || presentationAssetName(asset.path || '')
      }))
      setMediaAssets(normalized)
      setSelectedAsset((current) => current ? normalized.find((asset: MediaAsset) => asset.id === current.id) || current : current)
    } catch (error) {
      console.error('Failed to load media assets:', error)
      setMediaAssets([])
    }
  }

  const loadFolders = async () => {
    try {
      const results = await dbService.media.getFolders()
      setFolders(results || [])
    } catch {
      setFolders([])
    }
  }

  const handleImport = async () => {
    setIsImporting(true)
    try {
      const type = activeFilter === 'video' || activeFilter === 'loop' ? 'video' : activeFilter === 'image' || activeFilter === 'background' ? 'image' : undefined
      const extensions = type === 'image' ? ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] : type === 'video' ? ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] : ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']
      const title = type === 'image' ? 'Import Images' : type === 'video' ? 'Import Videos' : 'Import Images and Videos'
      if (!window.worship?.dialog?.openFiles) {
        const files = await pickBrowserMedia(type === 'image' ? 'image/*' : type === 'video' ? 'video/*' : 'image/*,video/*')
        if (!files.length) return
        await browserMedia.importFiles(files, currentFolderId)
        await loadMediaAssets(); await onMediaAssetsChanged?.()
        onNotify?.('Media imported', `${files.length} item(s) added to this browser`, 'success')
        return
      }
      const filePaths: string[] = await window.worship.dialog.openFiles({ title, filters: [{ name: title, extensions }], multiSelections: true })
      if (filePaths.length > 0) {
        const assets = filePaths.map((filePath) => ({ path: filePath, type: presentationMediaType(filePath) || type || 'image', name: presentationAssetName(filePath), duration: presentationMediaType(filePath) === 'video' ? 0 : null, folderId: currentFolderId }))
        await dbService.media.createAssets(assets)
        await loadMediaAssets(); await onMediaAssetsChanged?.()
        onNotify?.('Media imported', `${filePaths.length} item(s) added`, 'success')
      }
    } catch (error) {
      console.error('Failed to import media:', error)
      onNotify?.('Import failed', error instanceof Error ? error.message : 'Could not import selected files', 'warn')
    } finally {
      setIsImporting(false)
    }
  }

  const handleCreateFolder = async () => {
    const name = prompt('Folder name:')
    if (!name) return
    try {
      await dbService.media.createFolder(name, currentFolderId)
      await loadFolders()
      onNotify?.('Folder created', name, 'success')
    } catch (error) {
      console.error('Failed to create folder:', error)
    }
  }

  const handleDelete = async (asset: MediaAsset) => {
    try {
      await dbService.media.deleteAsset(asset.id)
      await loadMediaAssets()
      await onMediaAssetsChanged?.()
      if (selectedAsset?.id === asset.id) {
        setSelectedAsset(null)
      }
      onNotify?.('Asset deleted', asset.name || 'Media asset removed', 'warn')
    } catch (error) {
      console.error('Failed to delete media:', error)
    }
  }

  const hasSystemTag = (asset: MediaAsset, tag: string) =>
    Array.isArray(asset.tags) && asset.tags.includes(tag)

  const withSystemTag = (tags: MediaAsset['tags'], tag: string, enabled: boolean): string[] => {
    const list = Array.isArray(tags) ? tags : []
    const base = list.filter((item) => item !== tag)
    return enabled ? [...base, tag] : base
  }

  const handleSelect = (asset: MediaAsset, event?: React.MouseEvent) => {
    if (event && (event.metaKey || event.ctrlKey)) {
      setSelectedIds((current) => current.includes(asset.id)
        ? current.filter((id) => id !== asset.id)
        : [...current, asset.id])
      lastClickedIdRef.current = asset.id
      return
    }
    if (event?.shiftKey && lastClickedIdRef.current != null) {
      const anchorIndex = filteredAssets.findIndex((item) => item.id === lastClickedIdRef.current)
      const targetIndex = filteredAssets.findIndex((item) => item.id === asset.id)
      if (anchorIndex >= 0 && targetIndex >= 0) {
        const [start, end] = anchorIndex < targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex]
        const rangeIds = filteredAssets.slice(start, end + 1).map((item) => item.id)
        setSelectedIds((current) => Array.from(new Set([...current, ...rangeIds])))
        return
      }
    }
    setSelectedIds([asset.id])
    lastClickedIdRef.current = asset.id
    setSelectedAsset(asset)
    setNameDraft(asset.name || '')
    setTagDraft(Array.isArray(asset.tags) ? asset.tags.filter((tag) => !tag.startsWith('__')).join(', ') : '')
    onMediaSelect(asset)
  }

  const clearSelection = () => {
    setSelectedIds([])
    lastClickedIdRef.current = null
    setBatchMetadataOpen(false)
    setBatchTagsDraft('')
    setBatchFolderDraft('')
  }

  // Selection must not survive a change of context, or bulk actions would hit assets
  // the operator can no longer see.
  useEffect(() => {
    clearSelection()
  }, [activeFilter, currentFolderId, libraryView])

  const updateAssetTags = async (ids: number[], transform: (tags: MediaAsset['tags']) => string[]) => {
    for (const id of ids) {
      const asset = mediaAssets.find((item) => item.id === id)
      if (!asset) continue
      await dbService.media.updateAsset({ id, tags: transform(asset.tags) })
    }
    await loadMediaAssets()
    await onMediaAssetsChanged?.()
  }

  const handleArchiveSelected = async () => {
    if (!selectedIds.length) return
    try {
      await updateAssetTags(selectedIds, (tags) => withSystemTag(tags, '__archived', true))
      onNotify?.('Archived', `${selectedIds.length} asset(s) moved to Archive`, 'success')
      clearSelection()
    } catch (error) { onNotify?.('Archive failed', String(error), 'warn') }
  }

  const handleTrashSelected = async () => {
    if (!selectedIds.length) return
    try {
      await updateAssetTags(selectedIds, (tags) => withSystemTag(tags, '__trashed', true))
      onNotify?.('Moved to Trash', `${selectedIds.length} asset(s) moved to Trash`, 'warn')
      clearSelection()
    } catch (error) { onNotify?.('Trash failed', String(error), 'warn') }
  }

  const handleRestoreSelected = async () => {
    if (!selectedIds.length) return
    try {
      await updateAssetTags(selectedIds, (tags) => withSystemTag(withSystemTag(tags, '__trashed', false), '__archived', false))
      onNotify?.('Restored', `${selectedIds.length} asset(s) restored`, 'success')
      clearSelection()
    } catch (error) { onNotify?.('Restore failed', String(error), 'warn') }
  }

  const handleDeleteSelectedPermanently = async () => {
    if (!selectedIds.length) return
    if (!confirm(`Permanently delete ${selectedIds.length} asset(s)? This cannot be undone.`)) return
    try {
      for (const id of selectedIds) await dbService.media.deleteAsset(id)
      await loadMediaAssets()
      await onMediaAssetsChanged?.()
      onNotify?.('Deleted', `${selectedIds.length} asset(s) permanently removed`, 'warn')
      clearSelection()
    } catch (error) { onNotify?.('Delete failed', String(error), 'warn') }
  }

  const handleBulkAddToSchedule = async () => {
    if (!selectedIds.length) return
    try {
      for (const id of selectedIds) {
        const asset = mediaAssets.find((item) => item.id === id)
        if (!asset) continue
        if (onQueueAsset) await onQueueAsset(asset, getVideoPlaybackSettings())
        else await dbService.schedule.addItem(asset.type === 'image' ? 'image' : 'video', asset.path)
      }
      useStore.setState({ schedule: await dbService.schedule.getItems() })
      onNotify?.('Added to playlist', `${selectedIds.length} asset(s) queued`, 'success')
    } catch (error) { onNotify?.('Could not queue assets', String(error), 'warn') }
  }

  const parseUserTags = (raw: string): string[] =>
    raw.split(',').map((tag) => tag.trim()).filter(Boolean)

  // Adds tags to an asset without dropping its system tags (__trashed / __archived)
  // and without duplicating existing tags case-insensitively.
  const mergeTags = (existing: MediaAsset['tags'], additions: string[]): string[] => {
    const list = Array.isArray(existing) ? existing : []
    const system = list.filter((tag) => tag.startsWith('__'))
    const user = list.filter((tag) => !tag.startsWith('__'))
    const seen = new Set(user.map((tag) => tag.toLowerCase()))
    const merged = [...user]
    for (const tag of additions) {
      const key = tag.toLowerCase()
      if (seen.has(key)) continue
      if (merged.length >= 40) break
      seen.add(key)
      merged.push(tag)
    }
    return [...merged, ...system]
  }

  const handleApplyBatchMetadata = async () => {
    if (!selectedIds.length) return
    const additions = parseUserTags(batchTagsDraft).slice(0, 40)
    const targetFolder = batchFolderDraft === ''
      ? undefined
      : batchFolderDraft === 'root' ? null : Number(batchFolderDraft)
    if (!additions.length && targetFolder === undefined) {
      onNotify?.('Nothing to apply', 'Add one or more tags, or choose a folder', 'warn')
      return
    }
    try {
      for (const id of selectedIds) {
        const asset = mediaAssets.find((item) => item.id === id)
        if (!asset) continue
        const patch: { id: number; tags?: string[]; folderId?: number | null } = { id }
        if (additions.length) patch.tags = mergeTags(asset.tags, additions)
        if (targetFolder !== undefined) patch.folderId = targetFolder
        await dbService.media.updateAsset(patch)
      }
      await loadMediaAssets()
      await onMediaAssetsChanged?.()
      const applied = [
        additions.length ? `${additions.length} tag${additions.length === 1 ? '' : 's'}` : '',
        targetFolder !== undefined ? 'folder' : '',
      ].filter(Boolean).join(' + ')
      onNotify?.('Metadata applied', `${applied} → ${selectedIds.length} asset(s)`, 'success')
      clearSelection()
    } catch (error) { onNotify?.('Metadata update failed', String(error), 'warn') }
  }

  const saveMetadata = async () => {
    if (!selectedAsset) return
    const tags = mergeTags(selectedAsset.tags, parseUserTags(tagDraft))
    try {
      await dbService.media.updateAsset({ id: selectedAsset.id, name: nameDraft, tags })
      const updated = { ...selectedAsset, name: nameDraft.trim() || selectedAsset.name, tags }
      setSelectedAsset(updated)
      setMediaAssets((current) => current.map((asset) => asset.id === updated.id ? updated : asset))
      onNotify?.('Media details saved', updated.name, 'success')
    } catch (error) { onNotify?.('Could not save media details', String(error), 'warn') }
  }

  const relinkAsset = async () => {
    if (!selectedAsset) return
    const extensions = selectedAsset.type === 'image' ? ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] : ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']
    try {
      if (!window.worship?.dialog?.openFiles) {
        const files = await pickBrowserMedia(selectedAsset.type === 'image' ? 'image/*' : 'video/*', false)
        if (!files.length) return
        const updated = await browserMedia.relinkAsset(selectedAsset.id, files[0])
        setSelectedAsset({ ...selectedAsset, ...updated, type: selectedAsset.type })
      } else {
        const paths: string[] = await window.worship.dialog.openFiles({ title: 'Locate missing media file', filters: [{ name: 'Media files', extensions }], multiSelections: false })
        if (!paths?.[0]) return
        const expectedType = presentationMediaType(paths[0])
        if (expectedType && expectedType !== selectedAsset.type) throw new Error(`Choose ${selectedAsset.type === 'image' ? 'an' : 'a'} ${selectedAsset.type} file to replace this asset.`)
        await dbService.media.updateAsset({ id: selectedAsset.id, path: paths[0] })
        setSelectedAsset({ ...selectedAsset, path: paths[0], missing: false })
      }
      setPreviewError('')
      await loadMediaAssets()
      await onMediaAssetsChanged?.()
      onNotify?.('Media file relinked', selectedAsset.name || 'Media asset updated', 'success')
    } catch (error) { onNotify?.('Could not relink media', error instanceof Error ? error.message : String(error), 'warn') }
  }

  const handleUseAsBackground = () => {
    if (!selectedAsset) return
    setTheme({ ...theme, backgroundImage: selectedAsset.path, backgroundType: selectedAsset.type, gradient: '' })
    onNotify?.('Background updated', selectedAsset.name || 'Media background applied', 'success')
  }

  const handleSendToLive = () => {
    if (!selectedAsset) return
    if (onSendToLive?.(selectedAsset, getVideoPlaybackSettings()) === false) return
    setLiveSlide(selectedAsset.name || presentationAssetName(selectedAsset.path))
    onNotify?.('Sent live', selectedAsset.name || 'Media pushed to outputs', 'success')
  }

  const handleSendToPreview = () => {
    if (!selectedAsset) return
    onSendToPreview?.(selectedAsset, getVideoPlaybackSettings())
    setCurrentSlide(selectedAsset.name || presentationAssetName(selectedAsset.path))
    onNotify?.('Sent to preview', selectedAsset.name || 'Preview updated', 'info')
  }

  const handleAddToSchedule = async () => {
    if (!selectedAsset) return
    try {
      if (onQueueAsset) {
        await onQueueAsset(selectedAsset, getVideoPlaybackSettings())
        onNotify?.('Added to playlist', selectedAsset.name || 'Media queued', 'success')
        return
      }
      await dbService.schedule.addItem(
        selectedAsset.type === 'image' ? 'image' : 'video',
        selectedAsset.path
      )
      // Note: in a real application, we might also want to update the store's schedule state
      // Let's reload the store schedule items to keep UI in sync
      const nextItems = await dbService.schedule.getItems()
      useStore.setState({ schedule: nextItems })
      onNotify?.('Added to schedule', selectedAsset.name || 'Media queued', 'success')
    } catch (error) {
      console.error('Failed to add to schedule:', error)
    }
  }

  const filteredAssets = mediaAssets
    .filter(a => {
      const archived = hasSystemTag(a, '__archived')
      const trashed = hasSystemTag(a, '__trashed')
      if (libraryView === 'trash') return trashed
      if (libraryView === 'archive') return archived && !trashed
      return !archived && !trashed
    })
    .filter(a => !searchQuery || `${a.name || ''} ${Array.isArray(a.tags) ? a.tags.filter((tag) => !tag.startsWith('__')).join(' ') : ''}`.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => sortMode === 'name' ? (a.name || '').localeCompare(b.name || '') : b.id - a.id)
  const selectedOptimization = selectedAsset ? getMediaOptimizationProfile(selectedAsset, previewMetadata) : null

  // Drop any selection/inspector target that has left the current view (trashed, archived,
  // deleted, or filtered out) so the inspector never offers actions on a hidden asset.
  const visibleIdsKey = filteredAssets.map((asset) => asset.id).join(',')
  useEffect(() => {
    const visible = new Set(filteredAssets.map((asset) => asset.id))
    setSelectedIds((current) => {
      const next = current.filter((id) => visible.has(id))
      return next.length === current.length ? current : next
    })
    setSelectedAsset((current) => (current && !visible.has(current.id) ? null : current))
  }, [visibleIdsKey])

  const currentFolders = folders.filter(f => f.parent_id === currentFolderId)

  const FILTER_ITEMS: { key: MediaFilter; label: string; icon: IconName }[] = [
    { key: 'all', label: 'All Media', icon: 'media' },
    { key: 'image', label: 'Images', icon: 'media' },
    { key: 'video', label: 'Videos', icon: 'play' },
    { key: 'background', label: 'Backgrounds', icon: 'palette' },
    { key: 'loop', label: 'Loops', icon: 'sync' },
  ]

  return (
    <div className="workspace-grid workspace-media">
      {/* LEFT: Filters & Folders Panel */}
      <aside className="panel media-filters-panel">
        <div className="media-section-label">
          Media Assets
        </div>

        <div className="media-type-list">
          {FILTER_ITEMS.map(item => (
            <button
              key={item.key}
              className={`media-type-item ${activeFilter === item.key ? 'active' : ''}`}
              onClick={() => { setActiveFilter(item.key); setCurrentFolderId(null) }}
            >
              <span className="icon"><AppIcon name={item.icon} size={15} /></span>
              {item.label}
            </button>
          ))}
        </div>

        <div className="media-section-label">
          Folders
          <button onClick={handleCreateFolder} title="New Folder">+</button>
        </div>

        <div className="folder-tree">
          {currentFolderId !== null && (
            <button className="folder-item" onClick={() => setCurrentFolderId(null)}>
              <span className="folder-icon"><AppIcon name="chevron" size={14} className="back-chevron" /></span>
              Back to Root
            </button>
          )}
          {currentFolders.map(folder => (
            <button key={folder.id} className={`folder-item ${currentFolderId === folder.id ? 'active' : ''}`} onClick={() => setCurrentFolderId(folder.id)}>
              <span className="folder-icon"><AppIcon name="folder" size={14} /></span>
              {folder.name}
            </button>
          ))}
        </div>

        <div className="media-panel-actions">
          <button className="live-button full" onClick={handleImport} disabled={isImporting}>
            <AppIcon name="upload" size={14} /> {isImporting ? 'Importing...' : 'Import Media'}
          </button>
          <button className="ghost-button" onClick={handleCreateFolder}>
            <AppIcon name="folder" size={14} /> New Folder
          </button>
        </div>

        <div className="media-bottom-links">
          <button
            className={`media-bottom-link ${libraryView === 'trash' ? 'active' : ''}`}
            onClick={() => { setLibraryView(libraryView === 'trash' ? 'active' : 'trash'); clearSelection() }}
          >
            <AppIcon name="trash" size={14} /> Trash
          </button>
          <button
            className={`media-bottom-link ${libraryView === 'archive' ? 'active' : ''}`}
            onClick={() => { setLibraryView(libraryView === 'archive' ? 'active' : 'archive'); clearSelection() }}
          >
            <AppIcon name="folder" size={14} /> Archive
          </button>
        </div>
      </aside>

      {/* CENTER: Content Grid */}
      <section className="panel media-content-panel">
        <div className="media-main-toolbar">
          <input
            className="search-input"
            placeholder="Search assets..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <div className="view-toggle-group">
            <button className={`view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}`} onClick={() => setViewMode('grid')}>⊞</button>
            <button className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`} onClick={() => setViewMode('list')}>☰</button>
          </div>
          <select className="sort-select" value={sortMode} onChange={(e) => setSortMode(e.target.value as any)}>
            <option value="recent">Sort: Recent</option>
            <option value="name">Sort: Name</option>
          </select>
        </div>

        {selectedIds.length > 1 && (
          <div className="media-command-bar">
            <span className="media-command-count">{selectedIds.length} selected</span>
            <div className="media-command-actions">
              {libraryView === 'active' && (
                <>
                  <button className="soft-button" onClick={handleBulkAddToSchedule}>
                    <AppIcon name="queue" size={13} /> Add to Schedule
                  </button>
                  <button className="soft-button" onClick={handleArchiveSelected}>
                    <AppIcon name="folder" size={13} /> Archive
                  </button>
                  <button className="soft-button danger-ghost" onClick={handleTrashSelected}>
                    <AppIcon name="trash" size={13} /> Trash
                  </button>
                </>
              )}
              {libraryView !== 'active' && (
                <>
                  <button className="soft-button" onClick={handleRestoreSelected}>
                    <AppIcon name="undo" size={13} /> Restore
                  </button>
                  <button className="soft-button danger-ghost" onClick={handleDeleteSelectedPermanently}>
                    <AppIcon name="trash" size={13} /> Delete Permanently
                  </button>
                </>
              )}
              <button
                className={`soft-button ${batchMetadataOpen ? 'active' : ''}`}
                aria-expanded={batchMetadataOpen}
                onClick={() => setBatchMetadataOpen((open) => !open)}
              >
                <AppIcon name="editor" size={13} /> Edit Metadata
              </button>
              <button className="ghost-button" onClick={clearSelection}>Clear</button>
            </div>
          </div>
        )}

        {selectedIds.length > 1 && batchMetadataOpen && (
          <div className="media-batch-metadata" role="group" aria-label="Apply metadata to selected assets">
            <label className="media-batch-field">
              <span>Add tags</span>
              <input
                className="input"
                value={batchTagsDraft}
                onChange={(event) => setBatchTagsDraft(event.target.value)}
                placeholder="e.g. Easter, Baptism, Loop"
                aria-label="Tags to add to selected assets"
              />
            </label>
            <label className="media-batch-field">
              <span>Move to folder</span>
              <select
                className="input"
                value={batchFolderDraft}
                onChange={(event) => setBatchFolderDraft(event.target.value)}
                aria-label="Folder for selected assets"
              >
                <option value="">Keep current folder</option>
                <option value="root">Root (no folder)</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={String(folder.id)}>{folder.name}</option>
                ))}
              </select>
            </label>
            <div className="media-batch-actions">
              <button className="live-button" onClick={handleApplyBatchMetadata}>
                <AppIcon name="check" size={13} /> Apply to {selectedIds.length}
              </button>
              <button className="ghost-button" onClick={() => setBatchMetadataOpen(false)}>Cancel</button>
            </div>
            <small>Tags are added to each asset; existing tags and Trash/Archive state are preserved.</small>
          </div>
        )}

        {viewMode === 'grid' ? (
          <div className="media-content-grid">
            {/* Folder cards */}
            {libraryView === 'active' && currentFolders.map(folder => (
              <div key={`f-${folder.id}`} className="folder-card" onClick={() => setCurrentFolderId(folder.id)}>
              <span className="folder-icon-lg"><AppIcon name="folder" size={25} /></span>
                <span className="folder-name">{folder.name}</span>
              </div>
            ))}

            {/* Asset cards */}
            {filteredAssets.map(asset => (
              <div
                key={asset.id}
                className={`asset-card ${selectedAsset?.id === asset.id ? 'selected' : ''} ${selectedIds.includes(asset.id) ? 'multi-selected' : ''}`}
                onClick={(event) => handleSelect(asset, event)}
                onDoubleClick={() => handleSendToPreview()}
              >
                <div className="asset-card-thumb">
                  {asset.type === 'image' ? (
                    <img
                      src={mediaFileUrl(asset.path)}
                      alt={asset.name}
                      onLoad={(event) => {
                        const image = event.currentTarget
                        if (selectedAsset?.id === asset.id) setPreviewMetadata({ path: asset.path, width: image.naturalWidth, height: image.naturalHeight })
                      }}
                      onError={(e) => { e.currentTarget.style.display = 'none'; if (selectedAsset?.id === asset.id) setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.') }}
                    />
                  ) : (
                    <span className="video-icon"><AppIcon name="play" size={22} /></span>
                  )}
                </div>
                <div className="asset-card-name">
                  <span className="type-icon"><AppIcon name={asset.type === 'image' ? 'media' : 'play'} size={13} /></span>
                  {(asset.name || '').length > 20 ? (asset.name || '').slice(0, 18) + '...' : asset.name}
                </div>
                {Array.isArray(asset.tags) && asset.tags.length > 0 && <small className="asset-card-tags">{asset.tags.slice(0, 2).join(' · ')}</small>}
                {!asset.missing && getMediaOptimizationProfile(asset).flags.length > 0 && <small className="asset-card-optimization">Optimization advice</small>}
                {asset.missing && <small className="asset-card-missing">Missing file</small>}
              </div>
            ))}

            {filteredAssets.length === 0 && currentFolders.length === 0 && (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: 10, opacity: 0.5 }}><AppIcon name={activeFilter === 'video' ? 'play' : 'media'} size={30} /></div>
                <div style={{ fontSize: '0.85rem', marginBottom: 4 }}>No assets yet</div>
                <div style={{ fontSize: '0.72rem' }}>Click "Import Media" to add files</div>
              </div>
            )}
          </div>
        ) : (
          <div className="media-content-list">
            {libraryView === 'active' && currentFolders.map(folder => (
              <div key={`f-${folder.id}`} className="media-list-item folder-row" onClick={() => setCurrentFolderId(folder.id)}>
                <div className="media-list-thumb"><AppIcon name="folder" size={18} /></div>
                <div className="media-list-info">
                  <div className="media-list-name">{folder.name}</div>
                  <div className="media-list-meta">Folder</div>
                </div>
              </div>
            ))}
            {filteredAssets.map(asset => (
              <div
                key={asset.id}
                className={`media-list-item ${selectedAsset?.id === asset.id ? 'selected' : ''} ${selectedIds.includes(asset.id) ? 'multi-selected' : ''}`}
                onClick={(event) => handleSelect(asset, event)}
              >
                <div className="media-list-thumb">
                  {asset.type === 'image' ? (
                    <img src={mediaFileUrl(asset.path)} alt={asset.name} onError={(e) => { e.currentTarget.style.display = 'none'; if (selectedAsset?.id === asset.id) setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.') }} />
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', fontSize: '1rem' }}><AppIcon name="play" size={18} /></div>
                  )}
                </div>
                <div className="media-list-info">
                  <div className="media-list-name">{asset.name}</div>
                <div className="media-list-meta">{asset.type} • {asset.path.split('\\').pop()?.split('.').pop()?.toUpperCase()} {asset.missing ? '• Missing file' : getMediaOptimizationProfile(asset).flags.length ? '• Optimization advice' : ''}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Status bar */}
        <div className="status-bar">
          <span className="status-dot" />
          {libraryView === 'trash' ? 'Trash' : libraryView === 'archive' ? 'Archive' : 'System Live'}
          <span style={{ opacity: 0.6 }}>|</span>
          {filteredAssets.length} assets · {mediaAssets.filter((asset) => asset.missing).length} missing
        </div>
      </section>

      {/* RIGHT: Inspector Panel */}
      <aside className="panel media-inspector">
        <div className="inspector-header">
          <h3 className="inspector-title">Inspector</h3>
        </div>

        {selectedAsset ? (
          <>
            <div className="asset-preview">
              {selectedAsset.type === 'image' ? (
                <img
                  key={selectedAsset.path}
                  src={mediaFileUrl(selectedAsset.path)}
                  alt={selectedAsset.name}
                  onLoad={(event) => {
                    const image = event.currentTarget
                    setPreviewMetadata({ path: selectedAsset.path, width: image.naturalWidth, height: image.naturalHeight })
                  }}
                  onError={(e) => { e.currentTarget.style.display = 'none'; setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.') }}
                />
              ) : (
                <video
                  ref={videoPreviewRef}
                  key={selectedAsset.path}
                  src={mediaFileUrl(selectedAsset.path)}
                  autoPlay
                  loop={videoLoop}
                  muted={videoMuted}
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onLoadedMetadata={(event) => {
                    const video = event.currentTarget
                    updatePreviewCountdown(video)
                    setPreviewMetadata({ path: selectedAsset.path, width: video.videoWidth, height: video.videoHeight, duration: video.duration })
                  }}
                  onError={() => setPreviewError('This video could not be decoded. Try an H.264 MP4 or VP8 WebM copy; MOV/MKV/AVI containers may require conversion.')}
                  onTimeUpdate={(event) => updatePreviewCountdown(event.currentTarget)}
                  onSeeked={(event) => updatePreviewCountdown(event.currentTarget)}
                />
              )}
              {selectedAsset.type === 'video' && videoCountdownMode === 'remaining' && previewRemainingSeconds !== null && <span
                aria-label={`Video time remaining ${formatPlaybackTime(previewRemainingSeconds)}`}
                style={{ position: 'absolute', zIndex: 1, ...countdownPositionStyle, padding: '0.3em 0.55em', borderRadius: 5, color: '#fff', background: 'rgba(0,0,0,0.76)', fontVariantNumeric: 'tabular-nums', fontWeight: 700, pointerEvents: 'none' }}
              >{formatPlaybackTime(previewRemainingSeconds)}</span>}
            </div>

            {previewError && <div className="media-missing-warning" role="status"><strong>Playback issue</strong><span>{previewError}</span></div>}
            {selectedAsset.type === 'video' && (
              <>
                <div className="asset-meta-grid" style={{ marginBottom: 12 }}>
                  <div className="meta-card">
                    <div className="meta-card-label">Loop</div>
                    <label><input type="checkbox" checked={videoLoop} onChange={(e) => setVideoLoop(e.target.checked)} /> On</label>
                  </div>
                  <div className="meta-card">
                    <div className="meta-card-label">Muted</div>
                    <label><input type="checkbox" checked={videoMuted} onChange={(e) => setVideoMuted(e.target.checked)} /> On</label>
                  </div>
                  <div className="meta-card">
                    <div className="meta-card-label">Speed</div>
                    <select value={videoPlaybackRate} onChange={(e) => setVideoPlaybackRate(Number(e.target.value))}>
                      <option value={0.5}>0.5x</option>
                      <option value={0.75}>0.75x</option>
                      <option value={1}>1.0x</option>
                      <option value={1.25}>1.25x</option>
                      <option value={1.5}>1.5x</option>
                    </select>
                  </div>
                </div>
                <div className="media-playback-fades">
                  <label className="scene-field"><span>Volume · {videoVolume}%</span><input type="range" min={0} max={100} value={videoVolume} onChange={(event) => setVideoVolume(Number(event.target.value))} /></label>
                  <label className="scene-field"><span>Fade in · {videoFadeInMs} ms</span><input type="range" min={0} max={10000} step={250} value={videoFadeInMs} onChange={(event) => setVideoFadeInMs(Number(event.target.value))} /></label>
                  <label className="scene-field"><span>Fade out · {videoFadeOutMs} ms</span><input type="range" min={0} max={10000} step={250} value={videoFadeOutMs} onChange={(event) => setVideoFadeOutMs(Number(event.target.value))} /></label>
                </div>
                <div className="media-playback-fades">
                  <label className="scene-field"><span>Embedded audio bus</span><select value={videoAudioBus} onChange={(event) => setVideoAudioBus(event.target.value as AudioBus)}>{AUDIO_BUSES.map((bus) => <option key={bus} value={bus}>{bus.charAt(0).toUpperCase() + bus.slice(1)}</option>)}</select></label>
                  <label className="scene-field"><span>Countdown overlay</span><select value={videoCountdownMode} onChange={(event) => setVideoCountdownMode(event.target.value as 'off' | 'remaining')}><option value="off">Hidden</option><option value="remaining">Remaining time</option></select></label>
                  {videoCountdownMode === 'remaining' && <label className="scene-field"><span>Countdown position</span><select value={videoCountdownPosition} onChange={(event) => setVideoCountdownPosition(event.target.value as VideoCountdownPosition)}><option value="top-left">Top left</option><option value="top-right">Top right</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></label>}
                </div>
              </>
            )}

            <div className="asset-identity">
              <div className="asset-identity-label">Asset Identity</div>
              <input className="input" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} aria-label="Asset name" />
            </div>

            {selectedAsset.missing && <div className="media-missing-warning"><strong>File missing</strong><span>Relink this asset to its current location.</span><button className="soft-button" onClick={() => { void relinkAsset() }}>Relink File</button></div>}
            {!selectedAsset.missing && selectedOptimization && <div className={`media-optimization-guidance ${selectedOptimization.flags.length ? 'needs-attention' : ''}`}>
              <strong>{selectedOptimization.flags.length ? 'Playback optimization' : 'Playback profile'}</strong>
              {selectedOptimization.flags.map((flag) => <span className="media-optimization-flag" key={flag}>{flag}</span>)}
              {previewMetadata?.path === selectedAsset.path && previewMetadata.width > 0 && <span>Detected resolution: {previewMetadata.width.toLocaleString()} × {previewMetadata.height.toLocaleString()} px{previewMetadata.duration ? ` · ${formatPlaybackTime(Math.ceil(previewMetadata.duration))}` : ''}</span>}
              {selectedOptimization.estimatedBitrateMbps && <span>Estimated average bitrate: about {selectedOptimization.estimatedBitrateMbps.toFixed(1)} Mbps, including audio and container overhead.</span>}
              <div className="media-optimization-tips"><span>Suggestions</span><ul>{selectedOptimization.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></div>
            </div>}

            <label className="scene-field media-tags-editor"><span>Tags · comma separated</span><input value={tagDraft} onChange={(event) => setTagDraft(event.target.value)} placeholder="worship, background, announcement" /></label>

            <div className="media-attached-path"><span>Attached path</span><code title={selectedAsset.path}>{selectedAsset.path.startsWith('data:') ? `${selectedAsset.name || 'Browser file'} · stored in this browser` : selectedAsset.path}</code></div>
            <div className="asset-tags">
              <span className="chip">{selectedAsset.type === 'image' ? 'Image' : 'Video'}</span>
              <span className="chip">Local</span>
              {(Array.isArray(selectedAsset.tags) ? selectedAsset.tags : []).map((tag) => <span className="chip" key={tag}>{tag}</span>)}
            </div>

            <div className="asset-meta-grid">
              <div className="meta-card">
                <div className="meta-card-label">Type</div>
                <div className="meta-card-value">{selectedAsset.type === 'image' ? 'Image' : 'Video'} · {(selectedAsset.path.startsWith('data:') ? selectedAsset.name || '' : selectedAsset.path).split(/[\\/]/).pop()?.split('.').pop()?.toUpperCase() || 'FILE'}</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Resolution</div>
                <div className="meta-card-value">{previewMetadata?.path === selectedAsset.path && previewMetadata.width > 0 ? `${previewMetadata.width.toLocaleString()} × ${previewMetadata.height.toLocaleString()}` : selectedAsset.missing ? '—' : 'Loading…'}</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Modified</div>
                <div className="meta-card-value">{selectedAsset.modifiedAt ? new Date(selectedAsset.modifiedAt).toLocaleDateString() : '—'}</div>
              </div>
              <div className="meta-card">
                <div className="meta-card-label">Size</div>
                <div className="meta-card-value">{selectedAsset.fileSize ? `${(selectedAsset.fileSize / 1024 / 1024).toFixed(1)} MB` : '—'}</div>
              </div>
            </div>

            <div className="inspector-actions">
              <button className="soft-button full" onClick={() => { void saveMetadata() }}>Save Details</button>
              <button className="soft-button full" onClick={handleSendToPreview}>
                <AppIcon name="eye" size={14} /> Send to Preview
              </button>
              <button className="send-projector-btn" onClick={handleSendToLive}>
                <AppIcon name="send" size={14} /> Send to Live
              </button>
              <button className="ghost-button" onClick={handleUseAsBackground}>
                <AppIcon name="palette" size={14} /> Set as Background
              </button>
              <button className="ghost-button" onClick={handleAddToSchedule}>
                <AppIcon name="queue" size={14} /> Add to Schedule
              </button>
              <button className="ghost-button" onClick={() => handleDelete(selectedAsset)}>
                <AppIcon name="trash" size={14} /> Delete Asset
              </button>
            </div>
          </>
        ) : (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: 8 }}>📸</div>
            Select an asset to see details
          </div>
        )}
      </aside>
    </div>
  )
}
