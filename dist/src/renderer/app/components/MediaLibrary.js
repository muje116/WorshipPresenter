"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaLibrary = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importStar(require("react"));
const store_1 = require("../store");
const db_1 = require("../services/db");
const presentation_1 = require("../../../shared/presentation");
const ui_1 = require("./ui");
const browserMedia_1 = require("../services/browserMedia");
const mediaFileUrl = (value) => (0, presentation_1.presentationAssetUrl)(value);
const getMediaOptimizationProfile = (asset, metadata) => {
    const flags = [];
    const tips = [];
    const extension = (asset.path.startsWith('data:') ? asset.name || '' : asset.path).split(/[\\/]/).pop()?.split('.').pop()?.toLowerCase() || '';
    const width = metadata?.path === asset.path ? metadata.width : 0;
    const height = metadata?.path === asset.path ? metadata.height : 0;
    const fileSize = Number(asset.fileSize || 0);
    if (asset.missing)
        return { flags, tips: ['Relink the source file before using it in a show.'] };
    if (asset.type === 'image') {
        if (width > 3840 || height > 2160)
            flags.push(`Image is ${width.toLocaleString()} × ${height.toLocaleString()} px, above UHD dimensions.`);
        if (fileSize > 25 * 1024 * 1024)
            flags.push(`Image file is ${(fileSize / 1024 / 1024).toFixed(0)} MB.`);
        tips.push('For HD outputs, use a show copy near the largest output resolution to reduce texture memory and loading time.');
        tips.push(extension === 'png' ? 'Keep PNG for transparency; for photographic backgrounds without transparency, a JPEG or WebP copy is usually smaller.' : 'Keep the original master and use a compressed show copy for large photographic backgrounds.');
        return { flags, tips };
    }
    const duration = metadata?.path === asset.path ? Number(metadata.duration || 0) : Number(asset.duration || 0);
    const estimatedBitrateMbps = duration > 0 && fileSize > 0 ? fileSize * 8 / duration / 1000000 : undefined;
    if (width > 3840 || height > 2160)
        flags.push(`Video is ${width.toLocaleString()} × ${height.toLocaleString()} px, above UHD dimensions.`);
    if (fileSize > 1000 * 1024 * 1024)
        flags.push(`Video file is ${(fileSize / 1024 / 1024 / 1024).toFixed(1)} GB and may take longer to preload or seek.`);
    if (estimatedBitrateMbps && estimatedBitrateMbps > 50)
        flags.push(`Estimated average bitrate is about ${estimatedBitrateMbps.toFixed(0)} Mbps.`);
    tips.push('For reliable show playback, use a local H.264 MP4 copy at the largest active output resolution and frame rate you need.');
    tips.push('Keep the source master; switch to an optimized show copy if preload time, seeking, or dropped frames become an issue.');
    return { flags, tips, estimatedBitrateMbps };
};
const MediaLibrary = ({ mediaType: _initialType, onMediaSelect, onSendToPreview, onSendToLive, onQueueAsset, onMediaAssetsChanged, onNotify }) => {
    const setCurrentSlide = (0, store_1.useStore)((state) => state.setCurrentSlide);
    const setLiveSlide = (0, store_1.useStore)((state) => state.setLiveSlide);
    const setTheme = (0, store_1.useStore)((state) => state.setTheme);
    const theme = (0, store_1.useStore)((state) => state.theme);
    const [mediaAssets, setMediaAssets] = (0, react_1.useState)([]);
    const [folders, setFolders] = (0, react_1.useState)([]);
    const [selectedAsset, setSelectedAsset] = (0, react_1.useState)(null);
    const [previewError, setPreviewError] = (0, react_1.useState)('');
    const [isImporting, setIsImporting] = (0, react_1.useState)(false);
    const [activeFilter, setActiveFilter] = (0, react_1.useState)('all');
    const [currentFolderId, setCurrentFolderId] = (0, react_1.useState)(null);
    const [viewMode, setViewMode] = (0, react_1.useState)('grid');
    const [sortMode, setSortMode] = (0, react_1.useState)('recent');
    const [searchQuery, setSearchQuery] = (0, react_1.useState)('');
    const [videoLoop, setVideoLoop] = (0, react_1.useState)(true);
    const [videoMuted, setVideoMuted] = (0, react_1.useState)(true);
    const [videoPlaybackRate, setVideoPlaybackRate] = (0, react_1.useState)(1);
    const [videoVolume, setVideoVolume] = (0, react_1.useState)(100);
    const [videoFadeInMs, setVideoFadeInMs] = (0, react_1.useState)(0);
    const [videoFadeOutMs, setVideoFadeOutMs] = (0, react_1.useState)(0);
    const [videoAudioBus, setVideoAudioBus] = (0, react_1.useState)('program');
    const [videoCountdownMode, setVideoCountdownMode] = (0, react_1.useState)('off');
    const [videoCountdownPosition, setVideoCountdownPosition] = (0, react_1.useState)('bottom-right');
    const [previewRemainingSeconds, setPreviewRemainingSeconds] = (0, react_1.useState)(null);
    const [previewMetadata, setPreviewMetadata] = (0, react_1.useState)(null);
    const videoPreviewRef = react_1.default.useRef(null);
    const [nameDraft, setNameDraft] = (0, react_1.useState)('');
    const [tagDraft, setTagDraft] = (0, react_1.useState)('');
    const [libraryView, setLibraryView] = (0, react_1.useState)('active');
    const [selectedIds, setSelectedIds] = (0, react_1.useState)([]);
    const lastClickedIdRef = react_1.default.useRef(null);
    const [batchMetadataOpen, setBatchMetadataOpen] = (0, react_1.useState)(false);
    const [batchTagsDraft, setBatchTagsDraft] = (0, react_1.useState)('');
    const [batchFolderDraft, setBatchFolderDraft] = (0, react_1.useState)('');
    (0, react_1.useEffect)(() => {
        loadMediaAssets();
        loadFolders();
    }, [activeFilter, currentFolderId]);
    (0, react_1.useEffect)(() => {
        if (videoPreviewRef.current) {
            videoPreviewRef.current.volume = videoVolume / 100;
            videoPreviewRef.current.playbackRate = videoPlaybackRate;
        }
    }, [videoVolume, videoPlaybackRate, selectedAsset?.path, selectedAsset?.type]);
    const updatePreviewCountdown = (video) => {
        if (videoCountdownMode !== 'remaining' || !video || !Number.isFinite(video.duration)) {
            setPreviewRemainingSeconds(null);
            return;
        }
        setPreviewRemainingSeconds(Math.ceil(Math.max(0, video.duration - video.currentTime) / videoPlaybackRate));
    };
    (0, react_1.useEffect)(() => {
        updatePreviewCountdown(videoPreviewRef.current);
    }, [videoCountdownMode, videoPlaybackRate, selectedAsset?.path]);
    (0, react_1.useEffect)(() => { setPreviewError(''); }, [selectedAsset?.path]);
    const getVideoPlaybackSettings = () => ({
        loop: videoLoop,
        muted: videoMuted,
        playbackRate: videoPlaybackRate,
        volume: videoVolume / 100,
        fadeInMs: videoFadeInMs,
        fadeOutMs: videoFadeOutMs,
        audioBus: videoAudioBus,
        countdownMode: videoCountdownMode,
        countdownPosition: videoCountdownPosition,
    });
    const countdownPositionStyle = {
        ...(videoCountdownPosition.startsWith('top') ? { top: 10 } : { bottom: 10 }),
        ...(videoCountdownPosition.endsWith('left') ? { left: 10 } : { right: 10 }),
    };
    const loadMediaAssets = async () => {
        try {
            const typeFilter = activeFilter === 'all'
                ? undefined
                : activeFilter === 'image' || activeFilter === 'background'
                    ? 'image'
                    : 'video';
            const results = await db_1.dbService.media.getAssets(currentFolderId, typeFilter);
            const normalized = (results || []).map((asset) => ({
                ...asset,
                tags: Array.isArray(asset.tags) ? asset.tags : (() => { try {
                    return JSON.parse(asset.tags || '[]');
                }
                catch {
                    return [];
                } })(),
                name: asset.name || (0, presentation_1.presentationAssetName)(asset.path || '')
            }));
            setMediaAssets(normalized);
            setSelectedAsset((current) => current ? normalized.find((asset) => asset.id === current.id) || current : current);
        }
        catch (error) {
            console.error('Failed to load media assets:', error);
            setMediaAssets([]);
        }
    };
    const loadFolders = async () => {
        try {
            const results = await db_1.dbService.media.getFolders();
            setFolders(results || []);
        }
        catch {
            setFolders([]);
        }
    };
    const handleImport = async () => {
        setIsImporting(true);
        try {
            const type = activeFilter === 'video' || activeFilter === 'loop' ? 'video' : activeFilter === 'image' || activeFilter === 'background' ? 'image' : undefined;
            const extensions = type === 'image' ? ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] : type === 'video' ? ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] : ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'];
            const title = type === 'image' ? 'Import Images' : type === 'video' ? 'Import Videos' : 'Import Images and Videos';
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)(type === 'image' ? 'image/*' : type === 'video' ? 'video/*' : 'image/*,video/*');
                if (!files.length)
                    return;
                await browserMedia_1.browserMedia.importFiles(files, currentFolderId);
                await loadMediaAssets();
                await onMediaAssetsChanged?.();
                onNotify?.('Media imported', `${files.length} item(s) added to this browser`, 'success');
                return;
            }
            const filePaths = await window.worship.dialog.openFiles({ title, filters: [{ name: title, extensions }], multiSelections: true });
            if (filePaths.length > 0) {
                const assets = filePaths.map((filePath) => ({ path: filePath, type: (0, presentation_1.presentationMediaType)(filePath) || type || 'image', name: (0, presentation_1.presentationAssetName)(filePath), duration: (0, presentation_1.presentationMediaType)(filePath) === 'video' ? 0 : null, folderId: currentFolderId }));
                await db_1.dbService.media.createAssets(assets);
                await loadMediaAssets();
                await onMediaAssetsChanged?.();
                onNotify?.('Media imported', `${filePaths.length} item(s) added`, 'success');
            }
        }
        catch (error) {
            console.error('Failed to import media:', error);
            onNotify?.('Import failed', error instanceof Error ? error.message : 'Could not import selected files', 'warn');
        }
        finally {
            setIsImporting(false);
        }
    };
    const handleCreateFolder = async () => {
        const name = prompt('Folder name:');
        if (!name)
            return;
        try {
            await db_1.dbService.media.createFolder(name, currentFolderId);
            await loadFolders();
            onNotify?.('Folder created', name, 'success');
        }
        catch (error) {
            console.error('Failed to create folder:', error);
        }
    };
    const handleDelete = async (asset) => {
        try {
            await db_1.dbService.media.deleteAsset(asset.id);
            await loadMediaAssets();
            await onMediaAssetsChanged?.();
            if (selectedAsset?.id === asset.id) {
                setSelectedAsset(null);
            }
            onNotify?.('Asset deleted', asset.name || 'Media asset removed', 'warn');
        }
        catch (error) {
            console.error('Failed to delete media:', error);
        }
    };
    const hasSystemTag = (asset, tag) => Array.isArray(asset.tags) && asset.tags.includes(tag);
    const withSystemTag = (tags, tag, enabled) => {
        const list = Array.isArray(tags) ? tags : [];
        const base = list.filter((item) => item !== tag);
        return enabled ? [...base, tag] : base;
    };
    const handleSelect = (asset, event) => {
        if (event && (event.metaKey || event.ctrlKey)) {
            setSelectedIds((current) => current.includes(asset.id)
                ? current.filter((id) => id !== asset.id)
                : [...current, asset.id]);
            lastClickedIdRef.current = asset.id;
            return;
        }
        if (event?.shiftKey && lastClickedIdRef.current != null) {
            const anchorIndex = filteredAssets.findIndex((item) => item.id === lastClickedIdRef.current);
            const targetIndex = filteredAssets.findIndex((item) => item.id === asset.id);
            if (anchorIndex >= 0 && targetIndex >= 0) {
                const [start, end] = anchorIndex < targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];
                const rangeIds = filteredAssets.slice(start, end + 1).map((item) => item.id);
                setSelectedIds((current) => Array.from(new Set([...current, ...rangeIds])));
                return;
            }
        }
        setSelectedIds([asset.id]);
        lastClickedIdRef.current = asset.id;
        setSelectedAsset(asset);
        setNameDraft(asset.name || '');
        setTagDraft(Array.isArray(asset.tags) ? asset.tags.filter((tag) => !tag.startsWith('__')).join(', ') : '');
        onMediaSelect(asset);
    };
    const clearSelection = () => {
        setSelectedIds([]);
        lastClickedIdRef.current = null;
        setBatchMetadataOpen(false);
        setBatchTagsDraft('');
        setBatchFolderDraft('');
    };
    // Selection must not survive a change of context, or bulk actions would hit assets
    // the operator can no longer see.
    (0, react_1.useEffect)(() => {
        clearSelection();
    }, [activeFilter, currentFolderId, libraryView]);
    const updateAssetTags = async (ids, transform) => {
        for (const id of ids) {
            const asset = mediaAssets.find((item) => item.id === id);
            if (!asset)
                continue;
            await db_1.dbService.media.updateAsset({ id, tags: transform(asset.tags) });
        }
        await loadMediaAssets();
        await onMediaAssetsChanged?.();
    };
    const handleArchiveSelected = async () => {
        if (!selectedIds.length)
            return;
        try {
            await updateAssetTags(selectedIds, (tags) => withSystemTag(tags, '__archived', true));
            onNotify?.('Archived', `${selectedIds.length} asset(s) moved to Archive`, 'success');
            clearSelection();
        }
        catch (error) {
            onNotify?.('Archive failed', String(error), 'warn');
        }
    };
    const handleTrashSelected = async () => {
        if (!selectedIds.length)
            return;
        try {
            await updateAssetTags(selectedIds, (tags) => withSystemTag(tags, '__trashed', true));
            onNotify?.('Moved to Trash', `${selectedIds.length} asset(s) moved to Trash`, 'warn');
            clearSelection();
        }
        catch (error) {
            onNotify?.('Trash failed', String(error), 'warn');
        }
    };
    const handleRestoreSelected = async () => {
        if (!selectedIds.length)
            return;
        try {
            await updateAssetTags(selectedIds, (tags) => withSystemTag(withSystemTag(tags, '__trashed', false), '__archived', false));
            onNotify?.('Restored', `${selectedIds.length} asset(s) restored`, 'success');
            clearSelection();
        }
        catch (error) {
            onNotify?.('Restore failed', String(error), 'warn');
        }
    };
    const handleDeleteSelectedPermanently = async () => {
        if (!selectedIds.length)
            return;
        if (!confirm(`Permanently delete ${selectedIds.length} asset(s)? This cannot be undone.`))
            return;
        try {
            for (const id of selectedIds)
                await db_1.dbService.media.deleteAsset(id);
            await loadMediaAssets();
            await onMediaAssetsChanged?.();
            onNotify?.('Deleted', `${selectedIds.length} asset(s) permanently removed`, 'warn');
            clearSelection();
        }
        catch (error) {
            onNotify?.('Delete failed', String(error), 'warn');
        }
    };
    const handleBulkAddToSchedule = async () => {
        if (!selectedIds.length)
            return;
        try {
            for (const id of selectedIds) {
                const asset = mediaAssets.find((item) => item.id === id);
                if (!asset)
                    continue;
                if (onQueueAsset)
                    await onQueueAsset(asset, getVideoPlaybackSettings());
                else
                    await db_1.dbService.schedule.addItem(asset.type === 'image' ? 'image' : 'video', asset.path);
            }
            store_1.useStore.setState({ schedule: await db_1.dbService.schedule.getItems() });
            onNotify?.('Added to playlist', `${selectedIds.length} asset(s) queued`, 'success');
        }
        catch (error) {
            onNotify?.('Could not queue assets', String(error), 'warn');
        }
    };
    const parseUserTags = (raw) => raw.split(',').map((tag) => tag.trim()).filter(Boolean);
    // Adds tags to an asset without dropping its system tags (__trashed / __archived)
    // and without duplicating existing tags case-insensitively.
    const mergeTags = (existing, additions) => {
        const list = Array.isArray(existing) ? existing : [];
        const system = list.filter((tag) => tag.startsWith('__'));
        const user = list.filter((tag) => !tag.startsWith('__'));
        const seen = new Set(user.map((tag) => tag.toLowerCase()));
        const merged = [...user];
        for (const tag of additions) {
            const key = tag.toLowerCase();
            if (seen.has(key))
                continue;
            if (merged.length >= 40)
                break;
            seen.add(key);
            merged.push(tag);
        }
        return [...merged, ...system];
    };
    const handleApplyBatchMetadata = async () => {
        if (!selectedIds.length)
            return;
        const additions = parseUserTags(batchTagsDraft).slice(0, 40);
        const targetFolder = batchFolderDraft === ''
            ? undefined
            : batchFolderDraft === 'root' ? null : Number(batchFolderDraft);
        if (!additions.length && targetFolder === undefined) {
            onNotify?.('Nothing to apply', 'Add one or more tags, or choose a folder', 'warn');
            return;
        }
        try {
            for (const id of selectedIds) {
                const asset = mediaAssets.find((item) => item.id === id);
                if (!asset)
                    continue;
                const patch = { id };
                if (additions.length)
                    patch.tags = mergeTags(asset.tags, additions);
                if (targetFolder !== undefined)
                    patch.folderId = targetFolder;
                await db_1.dbService.media.updateAsset(patch);
            }
            await loadMediaAssets();
            await onMediaAssetsChanged?.();
            const applied = [
                additions.length ? `${additions.length} tag${additions.length === 1 ? '' : 's'}` : '',
                targetFolder !== undefined ? 'folder' : '',
            ].filter(Boolean).join(' + ');
            onNotify?.('Metadata applied', `${applied} → ${selectedIds.length} asset(s)`, 'success');
            clearSelection();
        }
        catch (error) {
            onNotify?.('Metadata update failed', String(error), 'warn');
        }
    };
    const saveMetadata = async () => {
        if (!selectedAsset)
            return;
        const tags = mergeTags(selectedAsset.tags, parseUserTags(tagDraft));
        try {
            await db_1.dbService.media.updateAsset({ id: selectedAsset.id, name: nameDraft, tags });
            const updated = { ...selectedAsset, name: nameDraft.trim() || selectedAsset.name, tags };
            setSelectedAsset(updated);
            setMediaAssets((current) => current.map((asset) => asset.id === updated.id ? updated : asset));
            onNotify?.('Media details saved', updated.name, 'success');
        }
        catch (error) {
            onNotify?.('Could not save media details', String(error), 'warn');
        }
    };
    const relinkAsset = async () => {
        if (!selectedAsset)
            return;
        const extensions = selectedAsset.type === 'image' ? ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'] : ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'];
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)(selectedAsset.type === 'image' ? 'image/*' : 'video/*', false);
                if (!files.length)
                    return;
                const updated = await browserMedia_1.browserMedia.relinkAsset(selectedAsset.id, files[0]);
                setSelectedAsset({ ...selectedAsset, ...updated, type: selectedAsset.type });
            }
            else {
                const paths = await window.worship.dialog.openFiles({ title: 'Locate missing media file', filters: [{ name: 'Media files', extensions }], multiSelections: false });
                if (!paths?.[0])
                    return;
                const expectedType = (0, presentation_1.presentationMediaType)(paths[0]);
                if (expectedType && expectedType !== selectedAsset.type)
                    throw new Error(`Choose ${selectedAsset.type === 'image' ? 'an' : 'a'} ${selectedAsset.type} file to replace this asset.`);
                await db_1.dbService.media.updateAsset({ id: selectedAsset.id, path: paths[0] });
                setSelectedAsset({ ...selectedAsset, path: paths[0], missing: false });
            }
            setPreviewError('');
            await loadMediaAssets();
            await onMediaAssetsChanged?.();
            onNotify?.('Media file relinked', selectedAsset.name || 'Media asset updated', 'success');
        }
        catch (error) {
            onNotify?.('Could not relink media', error instanceof Error ? error.message : String(error), 'warn');
        }
    };
    const handleUseAsBackground = () => {
        if (!selectedAsset)
            return;
        setTheme({ ...theme, backgroundImage: selectedAsset.path, backgroundType: selectedAsset.type, gradient: '' });
        onNotify?.('Background updated', selectedAsset.name || 'Media background applied', 'success');
    };
    const handleSendToLive = () => {
        if (!selectedAsset)
            return;
        if (onSendToLive?.(selectedAsset, getVideoPlaybackSettings()) === false)
            return;
        setLiveSlide(selectedAsset.name || (0, presentation_1.presentationAssetName)(selectedAsset.path));
        onNotify?.('Sent live', selectedAsset.name || 'Media pushed to outputs', 'success');
    };
    const handleSendToPreview = () => {
        if (!selectedAsset)
            return;
        onSendToPreview?.(selectedAsset, getVideoPlaybackSettings());
        setCurrentSlide(selectedAsset.name || (0, presentation_1.presentationAssetName)(selectedAsset.path));
        onNotify?.('Sent to preview', selectedAsset.name || 'Preview updated', 'info');
    };
    const handleAddToSchedule = async () => {
        if (!selectedAsset)
            return;
        try {
            if (onQueueAsset) {
                await onQueueAsset(selectedAsset, getVideoPlaybackSettings());
                onNotify?.('Added to playlist', selectedAsset.name || 'Media queued', 'success');
                return;
            }
            await db_1.dbService.schedule.addItem(selectedAsset.type === 'image' ? 'image' : 'video', selectedAsset.path);
            // Note: in a real application, we might also want to update the store's schedule state
            // Let's reload the store schedule items to keep UI in sync
            const nextItems = await db_1.dbService.schedule.getItems();
            store_1.useStore.setState({ schedule: nextItems });
            onNotify?.('Added to schedule', selectedAsset.name || 'Media queued', 'success');
        }
        catch (error) {
            console.error('Failed to add to schedule:', error);
        }
    };
    const filteredAssets = mediaAssets
        .filter(a => {
        const archived = hasSystemTag(a, '__archived');
        const trashed = hasSystemTag(a, '__trashed');
        if (libraryView === 'trash')
            return trashed;
        if (libraryView === 'archive')
            return archived && !trashed;
        return !archived && !trashed;
    })
        .filter(a => !searchQuery || `${a.name || ''} ${Array.isArray(a.tags) ? a.tags.filter((tag) => !tag.startsWith('__')).join(' ') : ''}`.toLowerCase().includes(searchQuery.toLowerCase()))
        .sort((a, b) => sortMode === 'name' ? (a.name || '').localeCompare(b.name || '') : b.id - a.id);
    const selectedOptimization = selectedAsset ? getMediaOptimizationProfile(selectedAsset, previewMetadata) : null;
    // Drop any selection/inspector target that has left the current view (trashed, archived,
    // deleted, or filtered out) so the inspector never offers actions on a hidden asset.
    const visibleIdsKey = filteredAssets.map((asset) => asset.id).join(',');
    (0, react_1.useEffect)(() => {
        const visible = new Set(filteredAssets.map((asset) => asset.id));
        setSelectedIds((current) => {
            const next = current.filter((id) => visible.has(id));
            return next.length === current.length ? current : next;
        });
        setSelectedAsset((current) => (current && !visible.has(current.id) ? null : current));
    }, [visibleIdsKey]);
    const currentFolders = folders.filter(f => f.parent_id === currentFolderId);
    const FILTER_ITEMS = [
        { key: 'all', label: 'All Media', icon: 'media' },
        { key: 'image', label: 'Images', icon: 'media' },
        { key: 'video', label: 'Videos', icon: 'play' },
        { key: 'background', label: 'Backgrounds', icon: 'palette' },
        { key: 'loop', label: 'Loops', icon: 'sync' },
    ];
    return ((0, jsx_runtime_1.jsxs)("div", { className: "workspace-grid workspace-media", children: [(0, jsx_runtime_1.jsxs)("aside", { className: "panel media-filters-panel", children: [(0, jsx_runtime_1.jsx)("div", { className: "media-section-label", children: "Media Assets" }), (0, jsx_runtime_1.jsx)("div", { className: "media-type-list", children: FILTER_ITEMS.map(item => ((0, jsx_runtime_1.jsxs)("button", { className: `media-type-item ${activeFilter === item.key ? 'active' : ''}`, onClick: () => { setActiveFilter(item.key); setCurrentFolderId(null); }, children: [(0, jsx_runtime_1.jsx)("span", { className: "icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: item.icon, size: 15 }) }), item.label] }, item.key))) }), (0, jsx_runtime_1.jsxs)("div", { className: "media-section-label", children: ["Folders", (0, jsx_runtime_1.jsx)("button", { onClick: handleCreateFolder, title: "New Folder", children: "+" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "folder-tree", children: [currentFolderId !== null && ((0, jsx_runtime_1.jsxs)("button", { className: "folder-item", onClick: () => setCurrentFolderId(null), children: [(0, jsx_runtime_1.jsx)("span", { className: "folder-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "chevron", size: 14, className: "back-chevron" }) }), "Back to Root"] })), currentFolders.map(folder => ((0, jsx_runtime_1.jsxs)("button", { className: `folder-item ${currentFolderId === folder.id ? 'active' : ''}`, onClick: () => setCurrentFolderId(folder.id), children: [(0, jsx_runtime_1.jsx)("span", { className: "folder-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 14 }) }), folder.name] }, folder.id)))] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-panel-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "live-button full", onClick: handleImport, disabled: isImporting, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " ", isImporting ? 'Importing...' : 'Import Media'] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: handleCreateFolder, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 14 }), " New Folder"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-bottom-links", children: [(0, jsx_runtime_1.jsxs)("button", { className: `media-bottom-link ${libraryView === 'trash' ? 'active' : ''}`, onClick: () => { setLibraryView(libraryView === 'trash' ? 'active' : 'trash'); clearSelection(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "trash", size: 14 }), " Trash"] }), (0, jsx_runtime_1.jsxs)("button", { className: `media-bottom-link ${libraryView === 'archive' ? 'active' : ''}`, onClick: () => { setLibraryView(libraryView === 'archive' ? 'active' : 'archive'); clearSelection(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 14 }), " Archive"] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel media-content-panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "media-main-toolbar", children: [(0, jsx_runtime_1.jsx)("input", { className: "search-input", placeholder: "Search assets...", value: searchQuery, onChange: (e) => setSearchQuery(e.target.value) }), (0, jsx_runtime_1.jsxs)("div", { className: "view-toggle-group", children: [(0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}`, onClick: () => setViewMode('grid'), children: "\u229E" }), (0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`, onClick: () => setViewMode('list'), children: "\u2630" })] }), (0, jsx_runtime_1.jsxs)("select", { className: "sort-select", value: sortMode, onChange: (e) => setSortMode(e.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "recent", children: "Sort: Recent" }), (0, jsx_runtime_1.jsx)("option", { value: "name", children: "Sort: Name" })] })] }), selectedIds.length > 1 && ((0, jsx_runtime_1.jsxs)("div", { className: "media-command-bar", children: [(0, jsx_runtime_1.jsxs)("span", { className: "media-command-count", children: [selectedIds.length, " selected"] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-command-actions", children: [libraryView === 'active' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: handleBulkAddToSchedule, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "queue", size: 13 }), " Add to Schedule"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: handleArchiveSelected, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 13 }), " Archive"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button danger-ghost", onClick: handleTrashSelected, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "trash", size: 13 }), " Trash"] })] })), libraryView !== 'active' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: handleRestoreSelected, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "undo", size: 13 }), " Restore"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button danger-ghost", onClick: handleDeleteSelectedPermanently, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "trash", size: 13 }), " Delete Permanently"] })] })), (0, jsx_runtime_1.jsxs)("button", { className: `soft-button ${batchMetadataOpen ? 'active' : ''}`, "aria-expanded": batchMetadataOpen, onClick: () => setBatchMetadataOpen((open) => !open), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "editor", size: 13 }), " Edit Metadata"] }), (0, jsx_runtime_1.jsx)("button", { className: "ghost-button", onClick: clearSelection, children: "Clear" })] })] })), selectedIds.length > 1 && batchMetadataOpen && ((0, jsx_runtime_1.jsxs)("div", { className: "media-batch-metadata", role: "group", "aria-label": "Apply metadata to selected assets", children: [(0, jsx_runtime_1.jsxs)("label", { className: "media-batch-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Add tags" }), (0, jsx_runtime_1.jsx)("input", { className: "input", value: batchTagsDraft, onChange: (event) => setBatchTagsDraft(event.target.value), placeholder: "e.g. Easter, Baptism, Loop", "aria-label": "Tags to add to selected assets" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "media-batch-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Move to folder" }), (0, jsx_runtime_1.jsxs)("select", { className: "input", value: batchFolderDraft, onChange: (event) => setBatchFolderDraft(event.target.value), "aria-label": "Folder for selected assets", children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Keep current folder" }), (0, jsx_runtime_1.jsx)("option", { value: "root", children: "Root (no folder)" }), folders.map((folder) => ((0, jsx_runtime_1.jsx)("option", { value: String(folder.id), children: folder.name }, folder.id)))] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-batch-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "live-button", onClick: handleApplyBatchMetadata, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "check", size: 13 }), " Apply to ", selectedIds.length] }), (0, jsx_runtime_1.jsx)("button", { className: "ghost-button", onClick: () => setBatchMetadataOpen(false), children: "Cancel" })] }), (0, jsx_runtime_1.jsx)("small", { children: "Tags are added to each asset; existing tags and Trash/Archive state are preserved." })] })), viewMode === 'grid' ? ((0, jsx_runtime_1.jsxs)("div", { className: "media-content-grid", children: [libraryView === 'active' && currentFolders.map(folder => ((0, jsx_runtime_1.jsxs)("div", { className: "folder-card", onClick: () => setCurrentFolderId(folder.id), children: [(0, jsx_runtime_1.jsx)("span", { className: "folder-icon-lg", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 25 }) }), (0, jsx_runtime_1.jsx)("span", { className: "folder-name", children: folder.name })] }, `f-${folder.id}`))), filteredAssets.map(asset => ((0, jsx_runtime_1.jsxs)("div", { className: `asset-card ${selectedAsset?.id === asset.id ? 'selected' : ''} ${selectedIds.includes(asset.id) ? 'multi-selected' : ''}`, onClick: (event) => handleSelect(asset, event), onDoubleClick: () => handleSendToPreview(), children: [(0, jsx_runtime_1.jsx)("div", { className: "asset-card-thumb", children: asset.type === 'image' ? ((0, jsx_runtime_1.jsx)("img", { src: mediaFileUrl(asset.path), alt: asset.name, onLoad: (event) => {
                                                const image = event.currentTarget;
                                                if (selectedAsset?.id === asset.id)
                                                    setPreviewMetadata({ path: asset.path, width: image.naturalWidth, height: image.naturalHeight });
                                            }, onError: (e) => { e.currentTarget.style.display = 'none'; if (selectedAsset?.id === asset.id)
                                                setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.'); } })) : ((0, jsx_runtime_1.jsx)("span", { className: "video-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "play", size: 22 }) })) }), (0, jsx_runtime_1.jsxs)("div", { className: "asset-card-name", children: [(0, jsx_runtime_1.jsx)("span", { className: "type-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: asset.type === 'image' ? 'media' : 'play', size: 13 }) }), (asset.name || '').length > 20 ? (asset.name || '').slice(0, 18) + '...' : asset.name] }), Array.isArray(asset.tags) && asset.tags.length > 0 && (0, jsx_runtime_1.jsx)("small", { className: "asset-card-tags", children: asset.tags.slice(0, 2).join(' · ') }), !asset.missing && getMediaOptimizationProfile(asset).flags.length > 0 && (0, jsx_runtime_1.jsx)("small", { className: "asset-card-optimization", children: "Optimization advice" }), asset.missing && (0, jsx_runtime_1.jsx)("small", { className: "asset-card-missing", children: "Missing file" })] }, asset.id))), filteredAssets.length === 0 && currentFolders.length === 0 && ((0, jsx_runtime_1.jsxs)("div", { style: { gridColumn: '1 / -1', textAlign: 'center', padding: 40, color: 'var(--text-muted)' }, children: [(0, jsx_runtime_1.jsx)("div", { style: { fontSize: '2.5rem', marginBottom: 10, opacity: 0.5 }, children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: activeFilter === 'video' ? 'play' : 'media', size: 30 }) }), (0, jsx_runtime_1.jsx)("div", { style: { fontSize: '0.85rem', marginBottom: 4 }, children: "No assets yet" }), (0, jsx_runtime_1.jsx)("div", { style: { fontSize: '0.72rem' }, children: "Click \"Import Media\" to add files" })] }))] })) : ((0, jsx_runtime_1.jsxs)("div", { className: "media-content-list", children: [libraryView === 'active' && currentFolders.map(folder => ((0, jsx_runtime_1.jsxs)("div", { className: "media-list-item folder-row", onClick: () => setCurrentFolderId(folder.id), children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-thumb", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "folder", size: 18 }) }), (0, jsx_runtime_1.jsxs)("div", { className: "media-list-info", children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-name", children: folder.name }), (0, jsx_runtime_1.jsx)("div", { className: "media-list-meta", children: "Folder" })] })] }, `f-${folder.id}`))), filteredAssets.map(asset => ((0, jsx_runtime_1.jsxs)("div", { className: `media-list-item ${selectedAsset?.id === asset.id ? 'selected' : ''} ${selectedIds.includes(asset.id) ? 'multi-selected' : ''}`, onClick: (event) => handleSelect(asset, event), children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-thumb", children: asset.type === 'image' ? ((0, jsx_runtime_1.jsx)("img", { src: mediaFileUrl(asset.path), alt: asset.name, onError: (e) => { e.currentTarget.style.display = 'none'; if (selectedAsset?.id === asset.id)
                                                setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.'); } })) : ((0, jsx_runtime_1.jsx)("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', fontSize: '1rem' }, children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "play", size: 18 }) })) }), (0, jsx_runtime_1.jsxs)("div", { className: "media-list-info", children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-name", children: asset.name }), (0, jsx_runtime_1.jsxs)("div", { className: "media-list-meta", children: [asset.type, " \u2022 ", asset.path.split('\\').pop()?.split('.').pop()?.toUpperCase(), " ", asset.missing ? '• Missing file' : getMediaOptimizationProfile(asset).flags.length ? '• Optimization advice' : ''] })] })] }, asset.id)))] })), (0, jsx_runtime_1.jsxs)("div", { className: "status-bar", children: [(0, jsx_runtime_1.jsx)("span", { className: "status-dot" }), libraryView === 'trash' ? 'Trash' : libraryView === 'archive' ? 'Archive' : 'System Live', (0, jsx_runtime_1.jsx)("span", { style: { opacity: 0.6 }, children: "|" }), filteredAssets.length, " assets \u00B7 ", mediaAssets.filter((asset) => asset.missing).length, " missing"] })] }), (0, jsx_runtime_1.jsxs)("aside", { className: "panel media-inspector", children: [(0, jsx_runtime_1.jsx)("div", { className: "inspector-header", children: (0, jsx_runtime_1.jsx)("h3", { className: "inspector-title", children: "Inspector" }) }), selectedAsset ? ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "asset-preview", children: [selectedAsset.type === 'image' ? ((0, jsx_runtime_1.jsx)("img", { src: mediaFileUrl(selectedAsset.path), alt: selectedAsset.name, onLoad: (event) => {
                                            const image = event.currentTarget;
                                            setPreviewMetadata({ path: selectedAsset.path, width: image.naturalWidth, height: image.naturalHeight });
                                        }, onError: (e) => { e.currentTarget.style.display = 'none'; setPreviewError('This file could not be decoded. Use a supported image or H.264 MP4 / VP8 WebM video.'); } }, selectedAsset.path)) : ((0, jsx_runtime_1.jsx)("video", { ref: videoPreviewRef, src: mediaFileUrl(selectedAsset.path), autoPlay: true, loop: videoLoop, muted: videoMuted, playsInline: true, style: { width: '100%', height: '100%', objectFit: 'cover' }, onLoadedMetadata: (event) => {
                                            const video = event.currentTarget;
                                            updatePreviewCountdown(video);
                                            setPreviewMetadata({ path: selectedAsset.path, width: video.videoWidth, height: video.videoHeight, duration: video.duration });
                                        }, onError: () => setPreviewError('This video could not be decoded. Try an H.264 MP4 or VP8 WebM copy; MOV/MKV/AVI containers may require conversion.'), onTimeUpdate: (event) => updatePreviewCountdown(event.currentTarget), onSeeked: (event) => updatePreviewCountdown(event.currentTarget) }, selectedAsset.path)), selectedAsset.type === 'video' && videoCountdownMode === 'remaining' && previewRemainingSeconds !== null && (0, jsx_runtime_1.jsx)("span", { "aria-label": `Video time remaining ${(0, presentation_1.formatPlaybackTime)(previewRemainingSeconds)}`, style: { position: 'absolute', zIndex: 1, ...countdownPositionStyle, padding: '0.3em 0.55em', borderRadius: 5, color: '#fff', background: 'rgba(0,0,0,0.76)', fontVariantNumeric: 'tabular-nums', fontWeight: 700, pointerEvents: 'none' }, children: (0, presentation_1.formatPlaybackTime)(previewRemainingSeconds) })] }), previewError && (0, jsx_runtime_1.jsxs)("div", { className: "media-missing-warning", role: "status", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Playback issue" }), (0, jsx_runtime_1.jsx)("span", { children: previewError })] }), selectedAsset.type === 'video' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "asset-meta-grid", style: { marginBottom: 12 }, children: [(0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Loop" }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: videoLoop, onChange: (e) => setVideoLoop(e.target.checked) }), " On"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Muted" }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: videoMuted, onChange: (e) => setVideoMuted(e.target.checked) }), " On"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Speed" }), (0, jsx_runtime_1.jsxs)("select", { value: videoPlaybackRate, onChange: (e) => setVideoPlaybackRate(Number(e.target.value)), children: [(0, jsx_runtime_1.jsx)("option", { value: 0.5, children: "0.5x" }), (0, jsx_runtime_1.jsx)("option", { value: 0.75, children: "0.75x" }), (0, jsx_runtime_1.jsx)("option", { value: 1, children: "1.0x" }), (0, jsx_runtime_1.jsx)("option", { value: 1.25, children: "1.25x" }), (0, jsx_runtime_1.jsx)("option", { value: 1.5, children: "1.5x" })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-playback-fades", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Volume \u00B7 ", videoVolume, "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: videoVolume, onChange: (event) => setVideoVolume(Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade in \u00B7 ", videoFadeInMs, " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: videoFadeInMs, onChange: (event) => setVideoFadeInMs(Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade out \u00B7 ", videoFadeOutMs, " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: videoFadeOutMs, onChange: (event) => setVideoFadeOutMs(Number(event.target.value)) })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-playback-fades", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Embedded audio bus" }), (0, jsx_runtime_1.jsx)("select", { value: videoAudioBus, onChange: (event) => setVideoAudioBus(event.target.value), children: presentation_1.AUDIO_BUSES.map((bus) => (0, jsx_runtime_1.jsx)("option", { value: bus, children: bus.charAt(0).toUpperCase() + bus.slice(1) }, bus)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Countdown overlay" }), (0, jsx_runtime_1.jsxs)("select", { value: videoCountdownMode, onChange: (event) => setVideoCountdownMode(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "off", children: "Hidden" }), (0, jsx_runtime_1.jsx)("option", { value: "remaining", children: "Remaining time" })] })] }), videoCountdownMode === 'remaining' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Countdown position" }), (0, jsx_runtime_1.jsxs)("select", { value: videoCountdownPosition, onChange: (event) => setVideoCountdownPosition(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "top-left", children: "Top left" }), (0, jsx_runtime_1.jsx)("option", { value: "top-right", children: "Top right" }), (0, jsx_runtime_1.jsx)("option", { value: "bottom-left", children: "Bottom left" }), (0, jsx_runtime_1.jsx)("option", { value: "bottom-right", children: "Bottom right" })] })] })] })] })), (0, jsx_runtime_1.jsxs)("div", { className: "asset-identity", children: [(0, jsx_runtime_1.jsx)("div", { className: "asset-identity-label", children: "Asset Identity" }), (0, jsx_runtime_1.jsx)("input", { className: "input", value: nameDraft, onChange: (event) => setNameDraft(event.target.value), "aria-label": "Asset name" })] }), selectedAsset.missing && (0, jsx_runtime_1.jsxs)("div", { className: "media-missing-warning", children: [(0, jsx_runtime_1.jsx)("strong", { children: "File missing" }), (0, jsx_runtime_1.jsx)("span", { children: "Relink this asset to its current location." }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void relinkAsset(); }, children: "Relink File" })] }), !selectedAsset.missing && selectedOptimization && (0, jsx_runtime_1.jsxs)("div", { className: `media-optimization-guidance ${selectedOptimization.flags.length ? 'needs-attention' : ''}`, children: [(0, jsx_runtime_1.jsx)("strong", { children: selectedOptimization.flags.length ? 'Playback optimization' : 'Playback profile' }), selectedOptimization.flags.map((flag) => (0, jsx_runtime_1.jsx)("span", { className: "media-optimization-flag", children: flag }, flag)), previewMetadata?.path === selectedAsset.path && previewMetadata.width > 0 && (0, jsx_runtime_1.jsxs)("span", { children: ["Detected resolution: ", previewMetadata.width.toLocaleString(), " \u00D7 ", previewMetadata.height.toLocaleString(), " px", previewMetadata.duration ? ` · ${(0, presentation_1.formatPlaybackTime)(Math.ceil(previewMetadata.duration))}` : ''] }), selectedOptimization.estimatedBitrateMbps && (0, jsx_runtime_1.jsxs)("span", { children: ["Estimated average bitrate: about ", selectedOptimization.estimatedBitrateMbps.toFixed(1), " Mbps, including audio and container overhead."] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-optimization-tips", children: [(0, jsx_runtime_1.jsx)("span", { children: "Suggestions" }), (0, jsx_runtime_1.jsx)("ul", { children: selectedOptimization.tips.map((tip) => (0, jsx_runtime_1.jsx)("li", { children: tip }, tip)) })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field media-tags-editor", children: [(0, jsx_runtime_1.jsx)("span", { children: "Tags \u00B7 comma separated" }), (0, jsx_runtime_1.jsx)("input", { value: tagDraft, onChange: (event) => setTagDraft(event.target.value), placeholder: "worship, background, announcement" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "media-attached-path", children: [(0, jsx_runtime_1.jsx)("span", { children: "Attached path" }), (0, jsx_runtime_1.jsx)("code", { title: selectedAsset.path, children: selectedAsset.path.startsWith('data:') ? `${selectedAsset.name || 'Browser file'} · stored in this browser` : selectedAsset.path })] }), (0, jsx_runtime_1.jsxs)("div", { className: "asset-tags", children: [(0, jsx_runtime_1.jsx)("span", { className: "chip", children: selectedAsset.type === 'image' ? 'Image' : 'Video' }), (0, jsx_runtime_1.jsx)("span", { className: "chip", children: "Local" }), (Array.isArray(selectedAsset.tags) ? selectedAsset.tags : []).map((tag) => (0, jsx_runtime_1.jsx)("span", { className: "chip", children: tag }, tag))] }), (0, jsx_runtime_1.jsxs)("div", { className: "asset-meta-grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Type" }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card-value", children: [selectedAsset.type === 'image' ? 'Image' : 'Video', " \u00B7 ", (selectedAsset.path.startsWith('data:') ? selectedAsset.name || '' : selectedAsset.path).split(/[\\/]/).pop()?.split('.').pop()?.toUpperCase() || 'FILE'] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Resolution" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: previewMetadata?.path === selectedAsset.path && previewMetadata.width > 0 ? `${previewMetadata.width.toLocaleString()} × ${previewMetadata.height.toLocaleString()}` : selectedAsset.missing ? '—' : 'Loading…' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Modified" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: selectedAsset.modifiedAt ? new Date(selectedAsset.modifiedAt).toLocaleDateString() : '—' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Size" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: selectedAsset.fileSize ? `${(selectedAsset.fileSize / 1024 / 1024).toFixed(1)} MB` : '—' })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "inspector-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button full", onClick: () => { void saveMetadata(); }, children: "Save Details" }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button full", onClick: handleSendToPreview, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "eye", size: 14 }), " Send to Preview"] }), (0, jsx_runtime_1.jsxs)("button", { className: "send-projector-btn", onClick: handleSendToLive, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 14 }), " Send to Live"] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: handleUseAsBackground, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "palette", size: 14 }), " Set as Background"] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: handleAddToSchedule, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "queue", size: 14 }), " Add to Schedule"] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: () => handleDelete(selectedAsset), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "trash", size: 14 }), " Delete Asset"] })] })] })) : ((0, jsx_runtime_1.jsxs)("div", { style: { padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }, children: [(0, jsx_runtime_1.jsx)("div", { style: { fontSize: '2rem', marginBottom: 8 }, children: "\uD83D\uDCF8" }), "Select an asset to see details"] }))] })] }));
};
exports.MediaLibrary = MediaLibrary;
