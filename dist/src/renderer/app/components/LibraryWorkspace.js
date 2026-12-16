"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LibraryWorkspace = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = require("react");
const ui_1 = require("./ui");
const songSearch_1 = require("../services/songSearch");
const presentation_1 = require("../../../shared/presentation");
const mediaFileUrl = (value) => (0, presentation_1.presentationAssetUrl)(value);
const CATEGORY_META = [
    { key: 'songs', label: 'Songs', icon: 'library' },
    { key: 'bibles', label: 'Bibles', icon: 'scripture' },
    { key: 'media', label: 'Media', icon: 'media' },
    { key: 'videos', label: 'Videos', icon: 'play' },
    { key: 'backgrounds', label: 'Backgrounds', icon: 'palette' },
];
const LibraryWorkspace = ({ songs, filteredSongs, selectedSongId, mediaAssets, bibleCount, songSearchQuery, librarySort, libraryViewMode, isOnAir, liveMediaPath, onSearchChange, onSortChange, onViewModeChange, onSelectSong, onAddSong, onImportSongs, onImportMedia, onOpenMediaWorkspace, onRenameSong, onDeleteSong, }) => {
    const [category, setCategory] = (0, react_1.useState)('songs');
    const [mediaSearch, setMediaSearch] = (0, react_1.useState)('');
    const [mediaSort, setMediaSort] = (0, react_1.useState)('name');
    const visibleSongs = (0, react_1.useMemo)(() => (0, songSearch_1.filterSongs)(filteredSongs, songSearchQuery), [filteredSongs, songSearchQuery]);
    const videoAssets = (0, react_1.useMemo)(() => mediaAssets.filter((item) => item.type === 'video'), [mediaAssets]);
    const imageAssets = (0, react_1.useMemo)(() => mediaAssets.filter((item) => item.type === 'image'), [mediaAssets]);
    const mediaCount = mediaAssets.length;
    const categoryCount = (key) => {
        switch (key) {
            case 'songs': return String(songs.length);
            case 'bibles': return String(bibleCount);
            case 'media': return mediaCount ? String(mediaCount) : '—';
            case 'videos': return String(videoAssets.length);
            case 'backgrounds': return String(imageAssets.length);
        }
    };
    const categoryAssets = (0, react_1.useMemo)(() => {
        switch (category) {
            case 'videos': return videoAssets;
            case 'backgrounds': return imageAssets;
            case 'media': return mediaAssets;
            default: return [];
        }
    }, [category, mediaAssets, videoAssets, imageAssets]);
    const assetLabel = (asset) => asset.name || (0, presentation_1.presentationAssetName)(asset.path);
    const visibleMediaAssets = (0, react_1.useMemo)(() => {
        const terms = mediaSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matched = terms.length
            ? categoryAssets.filter((asset) => {
                const haystack = `${assetLabel(asset)} ${asset.path} ${asset.type}`.toLowerCase();
                return terms.every((term) => haystack.includes(term));
            })
            : categoryAssets;
        return [...matched].sort((a, b) => mediaSort === 'name'
            ? assetLabel(a).localeCompare(assetLabel(b))
            : b.id - a.id);
    }, [categoryAssets, mediaSearch, mediaSort]);
    const isMediaCategory = category !== 'songs' && category !== 'bibles';
    const handleCategoryClick = (key) => {
        setCategory(key);
        setMediaSearch('');
    };
    const renderMediaGrid = () => {
        if (categoryAssets.length === 0) {
            return ((0, jsx_runtime_1.jsxs)("div", { className: "library-empty-state", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "media", size: 40 }), (0, jsx_runtime_1.jsxs)("h3", { children: ["No ", category === 'videos' ? 'videos' : category === 'backgrounds' ? 'backgrounds' : 'media', " yet"] }), (0, jsx_runtime_1.jsx)("p", { children: "Import images and videos to use as backgrounds and media cues." }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: onImportMedia, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " Import Media"] })] }));
        }
        if (visibleMediaAssets.length === 0) {
            return ((0, jsx_runtime_1.jsxs)("div", { className: "library-empty-state", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 40 }), (0, jsx_runtime_1.jsx)("h3", { children: "No matches" }), (0, jsx_runtime_1.jsxs)("p", { children: ["No assets match \u201C", mediaSearch, "\u201D. Try a different search term."] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setMediaSearch(''), children: "Clear search" })] }));
        }
        if (libraryViewMode === 'list') {
            return ((0, jsx_runtime_1.jsx)("div", { className: "library-list", children: visibleMediaAssets.map((asset) => {
                    const isLive = Boolean(isOnAir && liveMediaPath && asset.path === liveMediaPath);
                    return ((0, jsx_runtime_1.jsxs)("div", { className: `media-list-item ${isLive ? 'selected' : ''}`, onClick: onOpenMediaWorkspace, children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-thumb", children: asset.type === 'image'
                                    ? (0, jsx_runtime_1.jsx)("img", { src: mediaFileUrl(asset.path), alt: "", loading: "lazy", onError: (event) => { event.currentTarget.style.display = 'none'; } })
                                    : (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "play", size: 18 }) }), (0, jsx_runtime_1.jsxs)("div", { className: "media-list-info", children: [(0, jsx_runtime_1.jsx)("div", { className: "media-list-name", children: assetLabel(asset) }), (0, jsx_runtime_1.jsxs)("div", { className: "media-list-meta", children: [asset.type, isLive ? ' · On air' : ''] })] }), isLive && (0, jsx_runtime_1.jsx)("span", { className: "media-card-badge", children: "LIVE" })] }, asset.id));
                }) }));
        }
        return ((0, jsx_runtime_1.jsx)("div", { className: "bento-grid", children: visibleMediaAssets.map((asset) => {
                const isLive = Boolean(isOnAir && liveMediaPath && asset.path === liveMediaPath);
                const thumb = asset.type === 'image' ? mediaFileUrl(asset.path) : undefined;
                return ((0, jsx_runtime_1.jsx)("div", { className: "library-song-entry", children: (0, jsx_runtime_1.jsx)(ui_1.MediaCard, { title: assetLabel(asset), subtitle: `${asset.type}${isLive ? ' · On air' : ''}`, thumbnail: thumb, badge: isLive ? 'LIVE' : undefined, active: isLive, onClick: onOpenMediaWorkspace, overlay: (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: (event) => { event.stopPropagation(); onOpenMediaWorkspace(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "external", size: 13 }), " Open"] }) }) }, asset.id));
            }) }));
    };
    const renderBibleCount = () => ((0, jsx_runtime_1.jsxs)("div", { className: "library-empty-state", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "scripture", size: 40 }), (0, jsx_runtime_1.jsxs)("h3", { children: [bibleCount, " translation", bibleCount !== 1 ? 's' : '', " available"] }), (0, jsx_runtime_1.jsx)("p", { children: "Open the Scripture workspace to browse, search, and project Bible passages." })] }));
    return ((0, jsx_runtime_1.jsxs)("div", { className: "workspace-grid workspace-library", children: [(0, jsx_runtime_1.jsxs)(ui_1.Panel, { className: "library-filters", children: [(0, jsx_runtime_1.jsxs)("div", { className: "library-sidebar-heading", children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "BROWSE CONTENT" }), (0, jsx_runtime_1.jsx)("h2", { children: "Content Library" })] }), (0, jsx_runtime_1.jsx)("div", { className: "filter-list", children: CATEGORY_META.map(({ key, label, icon }) => ((0, jsx_runtime_1.jsxs)("button", { className: `filter-item ${category === key ? 'active' : ''}`, onClick: () => handleCategoryClick(key), children: [(0, jsx_runtime_1.jsxs)("span", { className: "filter-item-label", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: icon, size: 15 }), " ", label] }), (0, jsx_runtime_1.jsx)("span", { children: categoryCount(key) })] }, key))) }), (0, jsx_runtime_1.jsx)("div", { className: "library-filter-divider" }), (0, jsx_runtime_1.jsx)("div", { className: "library-sidebar-heading compact", children: (0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "TAGS" }) }), (0, jsx_runtime_1.jsx)("div", { className: "chip-group", children: ['Worship', 'Uplifting', 'Sermon', 'Announcements', 'Instrumental', 'Easter'].map((tag) => ((0, jsx_runtime_1.jsx)(ui_1.Chip, { children: tag }, tag))) }), (0, jsx_runtime_1.jsxs)("div", { className: "library-sidebar-note", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "info", size: 14 }), " Use tags and search together to find service-ready content."] })] }), (0, jsx_runtime_1.jsxs)(ui_1.Panel, { className: "library-grid-panel", children: [category === 'songs' && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "library-toolbar", children: [(0, jsx_runtime_1.jsxs)("div", { className: "library-title-block", children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "SONGS / ALL SONGS" }), (0, jsx_runtime_1.jsx)("h2", { children: "Song Library" }), (0, jsx_runtime_1.jsxs)("p", { role: "status", children: [visibleSongs.length, " of ", songs.length, " songs", songSearchQuery.trim() ? ` matching “${songSearchQuery.trim()}”` : ''] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline", children: [(0, jsx_runtime_1.jsxs)("label", { className: "input-with-icon", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 15 }), (0, jsx_runtime_1.jsx)("input", { value: songSearchQuery, onChange: (event) => onSearchChange(event.target.value), placeholder: "Search songs or lyrics...", className: "input", "aria-label": "Search songs or lyrics" }), songSearchQuery && (0, jsx_runtime_1.jsx)("button", { className: "text-button", "aria-label": "Clear song search", onClick: () => onSearchChange(''), children: "\u00D7" })] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: onImportSongs, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " Import Songs"] }), (0, jsx_runtime_1.jsxs)("select", { className: "input", style: { width: 130 }, value: librarySort, onChange: (event) => onSortChange(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "name", children: "Sort: Name" }), (0, jsx_runtime_1.jsx)("option", { value: "sections", children: "Sort: Sections" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "view-toggle-group", children: [(0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${libraryViewMode === 'grid' ? 'active' : ''}`, onClick: () => onViewModeChange('grid'), title: "Grid view", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "grid", size: 15 }) }), (0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${libraryViewMode === 'list' ? 'active' : ''}`, onClick: () => onViewModeChange('list'), title: "List view", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "list", size: 15 }) })] }), (0, jsx_runtime_1.jsxs)("button", { className: "live-button", onClick: onAddSong, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "plus", size: 14 }), " Add Song"] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: libraryViewMode === 'grid' ? 'bento-grid' : 'library-list', children: [!visibleSongs.length && (0, jsx_runtime_1.jsxs)("div", { className: "library-empty-state", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 36 }), (0, jsx_runtime_1.jsx)("h3", { children: songSearchQuery.trim() ? 'No songs match your search' : 'No songs yet' }), (0, jsx_runtime_1.jsx)("p", { children: songSearchQuery.trim() ? 'Try a title, artist, or lyric.' : 'Add or import a song to start your library.' }), songSearchQuery.trim() && (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => onSearchChange(''), children: "Clear search" })] }), visibleSongs.map((song) => ((0, jsx_runtime_1.jsxs)("div", { className: "library-song-entry", children: [(0, jsx_runtime_1.jsx)(ui_1.MediaCard, { title: song.title || 'Untitled Song', subtitle: `${song.artist ? `${song.artist} · ` : ''}${song.sections.length} sections`, active: song.id === selectedSongId, onClick: () => onSelectSong(song.id) }), (0, jsx_runtime_1.jsxs)("div", { className: "library-song-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => onRenameSong(song), title: "Rename song", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "editor", size: 13 }), "Rename"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button danger-ghost", onClick: () => onDeleteSong(song), title: "Delete song", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "trash", size: 13 }), "Delete"] })] })] }, song.id)))] })] })), category === 'bibles' && renderBibleCount(), isMediaCategory && ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "library-toolbar", children: [(0, jsx_runtime_1.jsxs)("div", { className: "library-title-block", children: [(0, jsx_runtime_1.jsxs)("span", { className: "panel-eyebrow", children: ["MEDIA / ", category.toUpperCase()] }), (0, jsx_runtime_1.jsx)("h2", { children: category === 'videos' ? 'Videos' : category === 'backgrounds' ? 'Backgrounds' : 'All Media' }), (0, jsx_runtime_1.jsxs)("p", { children: [visibleMediaAssets.length, " of ", categoryAssets.length, " asset", categoryAssets.length !== 1 ? 's' : ''] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline", children: [(0, jsx_runtime_1.jsxs)("label", { className: "input-with-icon", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 15 }), (0, jsx_runtime_1.jsx)("input", { value: mediaSearch, onChange: (event) => setMediaSearch(event.target.value), placeholder: "Search media...", className: "input", "aria-label": "Search media assets" })] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: onImportMedia, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " Import Media"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: onOpenMediaWorkspace, title: "Select assets in the Media gallery to edit tags and folders in bulk", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "editor", size: 14 }), " Batch Metadata"] }), (0, jsx_runtime_1.jsxs)("select", { className: "input", style: { width: 130 }, value: mediaSort, "aria-label": "Sort media", onChange: (event) => setMediaSort(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "name", children: "Sort: Name" }), (0, jsx_runtime_1.jsx)("option", { value: "recent", children: "Sort: Recent" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "view-toggle-group", children: [(0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${libraryViewMode === 'grid' ? 'active' : ''}`, onClick: () => onViewModeChange('grid'), title: "Grid view", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "grid", size: 15 }) }), (0, jsx_runtime_1.jsx)("button", { className: `view-toggle-btn ${libraryViewMode === 'list' ? 'active' : ''}`, onClick: () => onViewModeChange('list'), title: "List view", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "list", size: 15 }) })] })] })] }), renderMediaGrid()] }))] })] }));
};
exports.LibraryWorkspace = LibraryWorkspace;
