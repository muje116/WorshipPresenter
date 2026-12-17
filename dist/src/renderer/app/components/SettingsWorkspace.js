"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettingsWorkspace = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const diagnostics_1 = require("../../../shared/diagnostics");
const ui_1 = require("./ui");
const outputRoles_1 = require("../../../shared/outputRoles");
const browserOutput_1 = require("../services/browserOutput");
const displays_1 = require("../../../shared/displays");
const presentation_1 = require("../../../shared/presentation");
const shortcuts_1 = require("../../../shared/shortcuts");
const SECTION_TYPES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Pre-Chorus', 'Post-Chorus', 'Tag', 'Outro', 'Interlude', 'Instrumental'];
const LAYERS = ['background', 'media', 'slide_content', 'props_overlays', 'announcements', 'lower_thirds', 'live_video', 'alerts'];
const LAYER_META = {
    background: { icon: '◼', label: 'background' },
    media: { icon: '▶', label: 'media' },
    slide_content: { icon: 'T', label: 'slide content' },
    props_overlays: { icon: '▤', label: 'props overlays' },
    announcements: { icon: '✦', label: 'announcements' },
    lower_thirds: { icon: '⌴', label: 'lower thirds' },
    live_video: { icon: '▣', label: 'live video' },
    alerts: { icon: '!', label: 'alerts' }
};
const createSliceGrid = (columns, rows) => Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const rect = { x: column * 100 / columns, y: row * 100 / rows, width: 100 / columns, height: 100 / rows };
    return { id: `slice-${Date.now()}-${index}`, sourceRect: { ...rect }, targetRect: { ...rect } };
});
const fullFrameSlice = () => ({
    id: `slice-${Date.now()}`,
    sourceRect: { x: 0, y: 0, width: 100, height: 100 },
    targetRect: { x: 0, y: 0, width: 100, height: 100 },
});
const audioLevelPercent = (value) => Math.round((Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1) * 100);
const SettingsWorkspace = ({ theme, outputConfigs, looks, sceneLayerNames = [], stageLayout, remoteStatus, ndiEnabled, ndiAvailable, ndiReason, syncConnected, syncUrl, aspectRatio, overscanPercent, outputResolution, outputHardware, activeOutputId, themePresets, logoImage, displays, appVersion, activeOutputWindows, shortcutProfileState, onSyncUrlChange, onConnectSync, onDisconnectSync, onSetAspectRatio, onSetOverscanPercent, onSetOutputResolution, onSetActiveOutputId, onUpdateOutputConfig, onUpdateLook, onUpdateStageLayout, onEnableRemote, onDisableRemote, onToggleNdi, onApplyPreset, onResetDisplay, onApplyDisplayChanges, onLogoImageChange, onPickLogoFile, onNotify, onRefreshOutputWindows, onSetActiveShortcutProfile, onCreateShortcutProfile, onRenameActiveShortcutProfile, onDeleteActiveShortcutProfile, onResetActiveShortcutProfile, onUpdateShortcutBinding, onRefreshSharedData, }) => {
    const [activeSettingsSection, setActiveSettingsSection] = react_1.default.useState('overview');
    const outputIds = [...new Set([...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => Number(item.id)).filter(Boolean)])].sort((a, b) => a - b);
    const isBrowser = !window.worship;
    const assignmentPatch = (displayId) => ({ displayId, ...(displayId != null && (0, displays_1.displayResolution)(displays.find((display) => display.id === displayId)) ? { resolution: (0, displays_1.displayResolution)(displays.find((display) => display.id === displayId)) } : {}) });
    const handleWindowControl = (id, action, bounds) => {
        if (window.worship?.outputs?.windowControl)
            window.worship.outputs.windowControl(id, action, bounds);
        else if (isBrowser) {
            if (action === 'close')
                browserOutput_1.browserOutputs.close(id);
            else if (action === 'show')
                browserOutput_1.browserOutputs.open(id);
            else if (action === 'toggle-fullscreen')
                browserOutput_1.browserOutputs.action('FULLSCREEN', id);
            else if (action === 'resize')
                onNotify('Browser window size', 'Resize the browser tab manually; native window sizing is available in Electron.', 'info');
        }
        onRefreshOutputWindows();
    };
    const [remotePort, setRemotePort] = react_1.default.useState(remoteStatus.port || 9090);
    const [remoteLanEnabled, setRemoteLanEnabled] = react_1.default.useState(remoteStatus.lanEnabled);
    const [recordingShortcut, setRecordingShortcut] = react_1.default.useState(null);
    const [shortcutError, setShortcutError] = react_1.default.useState('');
    const [sharedHistory, setSharedHistory] = react_1.default.useState({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
    const [sharedHistoryBusy, setSharedHistoryBusy] = react_1.default.useState(false);
    const refreshSharedHistory = react_1.default.useCallback(async () => {
        try {
            const status = await window.worship?.sharedHistory?.getStatus?.();
            if (status)
                setSharedHistory(status);
        }
        catch (error) {
            onNotify('Could not load edit history', String(error), 'warn');
        }
    }, [onNotify]);
    react_1.default.useEffect(() => { void refreshSharedHistory(); }, [refreshSharedHistory]);
    const applySharedHistory = async (direction) => {
        setSharedHistoryBusy(true);
        try {
            const next = await window.worship?.sharedHistory?.[direction]?.();
            if (!next)
                throw new Error('Shared history controls are unavailable in this session.');
            setSharedHistory(next);
            try {
                await onRefreshSharedData();
            }
            catch (error) {
                onNotify('Shared edit restored; view refresh failed', String(error), 'warn');
                return;
            }
            onNotify(direction === 'undo' ? 'Shared edit undone' : 'Shared edit restored', 'Songs, media, themes, and output settings have been refreshed.', 'success');
        }
        catch (error) {
            await refreshSharedHistory();
            onNotify(direction === 'undo' ? 'Could not undo shared edit' : 'Could not redo shared edit', String(error), 'warn');
        }
        finally {
            setSharedHistoryBusy(false);
        }
    };
    react_1.default.useEffect(() => {
        setRemotePort(remoteStatus.port || 9090);
        setRemoteLanEnabled(remoteStatus.lanEnabled);
    }, [remoteStatus.port, remoteStatus.lanEnabled, remoteStatus.enabled]);
    const activeShortcutProfile = shortcutProfileState.profiles.find((profile) => profile.id === shortcutProfileState.activeProfileId) || shortcutProfileState.profiles[0];
    const shortcutLabels = {
        livePreview: 'Send current preview live',
        previousCue: 'Previous playlist cue in preview',
        nextCue: 'Next playlist cue in preview',
        commandPalette: 'Open command palette',
        liveSongSlide: 'Send current song slide live',
    };
    const recordShortcut = (action, event) => {
        if (!recordingShortcut)
            return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') {
            setRecordingShortcut(null);
            setShortcutError('');
            return;
        }
        const binding = (0, shortcuts_1.shortcutFromKeyboardEvent)(event.nativeEvent);
        if (!binding)
            return;
        const conflict = shortcuts_1.SHORTCUT_ACTIONS.find((candidate) => candidate !== action && activeShortcutProfile?.bindings[candidate] === binding);
        if (conflict) {
            setShortcutError(`${(0, shortcuts_1.shortcutDisplayName)(binding)} is already assigned to ${shortcutLabels[conflict]}.`);
            return;
        }
        onUpdateShortcutBinding(action, binding);
        setRecordingShortcut(null);
        setShortcutError('');
    };
    const exportDiagnostics = async () => {
        try {
            const input = { appVersion, platform: navigator.platform, workspace: 'settings', outputWindows: activeOutputWindows, outputConfigs, remote: remoteStatus, memory: performance.memory };
            const data = (0, diagnostics_1.buildDiagnostics)(input);
            if (window.worship?.app?.exportDiagnostics) {
                const file = await window.worship.app.exportDiagnostics(input);
                if (file)
                    onNotify('Diagnostics exported', 'The file excludes audio, transcripts, tokens and media paths.', 'success');
                return;
            }
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'worship-presenter-diagnostics.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            onNotify('Diagnostics exported', 'The file excludes audio, transcripts, tokens and media paths.', 'success');
        }
        catch (error) {
            onNotify('Diagnostics could not be exported', String(error), 'warn');
        }
    };
    const handleCreateOutput = async (displayId, fullScreen = false, requestedId) => {
        const existing = requestedId ? activeOutputWindows.find((item) => Number(item.id) === requestedId) : activeOutputWindows.find((item) => displayId != null && Number(item.displayId) === displayId);
        if (existing) {
            if (displayId != null && existing.displayId !== displayId && window.worship?.outputs?.assignToDisplay)
                await window.worship.outputs.assignToDisplay(existing.id, displayId);
            if (displayId != null)
                onUpdateOutputConfig(existing.id, { ...assignmentPatch(displayId), active: true });
            if (window.worship?.outputs?.windowControl) {
                window.worship.outputs.windowControl(existing.id, 'show');
                if (fullScreen && !existing.isFullScreen)
                    window.worship.outputs.windowControl(existing.id, 'toggle-fullscreen');
            }
            else if (isBrowser) {
                if (!browserOutput_1.browserOutputs.open(existing.id)) {
                    onNotify('Popup blocked', 'Allow popups, then try again.', 'warn');
                    return;
                }
                if (fullScreen)
                    browserOutput_1.browserOutputs.action('FULLSCREEN', existing.id);
            }
            onRefreshOutputWindows();
            onNotify('Output ready', `Output ${existing.id}${fullScreen ? ' opened for fullscreen' : ' shown'}`, 'success');
            return;
        }
        if (window.worship?.outputs?.createWindow) {
            const result = await window.worship.outputs.createWindow(displayId, fullScreen, requestedId);
            if (result?.id) {
                onUpdateOutputConfig(result.id, { ...assignmentPatch(displayId), active: true });
                onSetActiveOutputId(result.id);
            }
            onRefreshOutputWindows();
            onNotify('Output created', `Output ${result?.id || requestedId || ''} ${fullScreen ? 'opened fullscreen' : 'created'}`, 'success');
        }
        else if (isBrowser) {
            const id = requestedId || Math.max(0, ...outputIds) + 1;
            if (!browserOutput_1.browserOutputs.open(id)) {
                onNotify('Popup blocked', 'Allow popups for this site to open an output tab.', 'warn');
                return;
            }
            if (fullScreen)
                browserOutput_1.browserOutputs.action('FULLSCREEN', id);
            onUpdateOutputConfig(id, { ...assignmentPatch(displayId ?? 1), active: true });
            onSetActiveOutputId(id);
            onRefreshOutputWindows();
            onNotify('Output opened', `Output ${id} opened in a browser tab. Use Fullscreen on that tab if needed.`, 'success');
        }
        else
            onNotify('Native displays unavailable', 'Open the desktop app to manage physical displays.', 'warn');
    };
    const handleCreateForDisplays = async (displayIds) => {
        if (!displayIds.length) {
            onNotify('No secondary display', 'Connect a projector or monitor first', 'warn');
            return;
        }
        if (window.worship?.outputs?.createForDisplays) {
            const result = await window.worship.outputs.createForDisplays(displayIds, true);
            if (Array.isArray(result?.ids))
                result.ids.forEach((id, index) => onUpdateOutputConfig(id, { ...assignmentPatch(displayIds[index]), active: true }));
            onRefreshOutputWindows();
            onNotify('Live outputs ready', `${displayIds.length} display(s) opened fullscreen`, 'success');
        }
        else if (isBrowser)
            await handleCreateOutput(displayIds[0], true);
    };
    const handleDestroyOutput = async (outId) => {
        if (window.worship?.outputs?.destroyWindow) {
            await window.worship.outputs.destroyWindow(outId);
            onRefreshOutputWindows();
            onNotify('Output removed', `Output window ${outId} closed`, 'info');
        }
        else if (isBrowser) {
            browserOutput_1.browserOutputs.close(outId);
            onRefreshOutputWindows();
            onNotify('Output removed', `Output window ${outId} closed`, 'info');
        }
    };
    const handleAssignOutput = async (outId, displayId) => {
        if (window.worship?.outputs?.assignToDisplay) {
            const result = await window.worship.outputs.assignToDisplay(outId, displayId);
            if (result?.success === false) {
                onNotify('Assignment failed', 'Open the output window and select a connected display.', 'warn');
                return;
            }
            onUpdateOutputConfig(outId, assignmentPatch(displayId));
            onRefreshOutputWindows();
            onNotify('Output assigned', `Output ${outId} moved to display`, 'success');
        }
        else if (isBrowser) {
            onUpdateOutputConfig(outId, assignmentPatch(displayId));
            onNotify('Browser assignment', 'Physical display assignment is available in the desktop app.', 'info');
        }
    };
    const settingsNav = [
        { id: 'overview', label: 'Overview', icon: 'grid', group: 'Start' },
        { id: 'display', label: 'Displays', icon: 'monitor', group: 'Output' },
        { id: 'outputs', label: 'Routing & Windows', icon: 'send', group: 'Output' },
        { id: 'canvas', label: 'Canvas & Geometry', icon: 'grid', group: 'Output' },
        { id: 'stage-layout', label: 'Stage Display', icon: 'monitor', group: 'Output' },
        { id: 'branding', label: 'Logo & Branding', icon: 'logo', group: 'Presentation' },
        { id: 'appearance', label: 'Appearance & Looks', icon: 'palette', group: 'Presentation' },
        { id: 'general', label: 'Remote & General', icon: 'settings', group: 'Workspace' },
        { id: 'hotkeys', label: 'Hotkeys', icon: 'console', group: 'Workspace' },
        { id: 'history', label: 'Library History', icon: 'undo', group: 'Workspace' },
        { id: 'about', label: 'About', icon: 'info', group: 'Workspace' },
    ];
    const scrollToSettings = (section) => {
        setActiveSettingsSection(section);
        const target = document.getElementById(`settings-${section}`);
        if (section === 'overview')
            document.querySelector('.settings-main-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
        else
            target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    };
    return ((0, jsx_runtime_1.jsxs)("div", { className: "workspace-grid workspace-settings", children: [(0, jsx_runtime_1.jsxs)("aside", { className: "panel settings-navigation", "aria-label": "Settings sections", children: [(0, jsx_runtime_1.jsxs)("div", { className: "settings-navigation-header", children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "CONFIGURATION" }), (0, jsx_runtime_1.jsx)("h2", { children: "Settings" }), (0, jsx_runtime_1.jsx)("p", { children: "Manage your presentation environment." })] }), (0, jsx_runtime_1.jsx)("nav", { className: "settings-nav-list", "aria-label": "Settings categories", children: ['Start', 'Output', 'Presentation', 'Workspace'].map((group) => (0, jsx_runtime_1.jsxs)("div", { className: "settings-nav-group", children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: group }), settingsNav.filter((item) => item.group === group).map((item) => ((0, jsx_runtime_1.jsxs)("button", { className: `settings-nav-item ${activeSettingsSection === item.id ? 'active' : ''}`, "aria-current": activeSettingsSection === item.id ? 'page' : undefined, onClick: () => scrollToSettings(item.id), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: item.icon, size: 15 }), (0, jsx_runtime_1.jsx)("span", { children: item.label }), (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "chevron", size: 13, className: "settings-nav-chevron" })] }, item.id)))] }, group)) }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-nav-footer", children: [(0, jsx_runtime_1.jsx)("span", { className: "connected-dot" }), " Settings are saved locally"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-main-content", "data-settings-tab": activeSettingsSection, children: [(0, jsx_runtime_1.jsxs)("div", { className: "settings-header", id: "settings-display", "data-settings-section": "display", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("h1", { className: "settings-title", children: "Display Settings" }), (0, jsx_runtime_1.jsx)("p", { className: "settings-subtitle", children: "Configure output canvas and screen geometry" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-header-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: onResetDisplay, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "undo", size: 14 }), " Reset to Default"] }), (0, jsx_runtime_1.jsxs)("button", { className: "live-button", onClick: onApplyDisplayChanges, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "check", size: 14 }), " Apply Changes"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => handleCreateForDisplays(displays.filter((display) => !display.isPrimary).map((display) => display.id)), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 14 }), " Go Live on All Secondary"] })] })] }), (0, jsx_runtime_1.jsx)("section", { className: "panel output-routing-cards settings-card-group", id: "settings-outputs", "data-settings-section": "outputs", children: outputConfigs.map((output) => ((0, jsx_runtime_1.jsxs)("div", { className: `output-route-card settings-output-card ${activeOutputId === output.id ? 'active' : ''}`, role: "group", "aria-label": `Configure Output ${output.id}`, tabIndex: 0, onKeyDown: (event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                                event.preventDefault();
                                onSetActiveOutputId(output.id);
                            } }, onClick: () => onSetActiveOutputId(output.id), children: [(0, jsx_runtime_1.jsxs)("div", { className: "output-route-heading", children: [(0, jsx_runtime_1.jsxs)("strong", { children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "monitor", size: 14 }), " Output ", output.id] }), (0, jsx_runtime_1.jsxs)("small", { children: [output.role, " \u00B7 ", output.resolution] })] }), (0, jsx_runtime_1.jsx)("select", { className: "input settings-select", value: output.role, "aria-label": `Output ${output.id} role`, onClick: (event) => event.stopPropagation(), onChange: (event) => {
                                        const role = event.target.value;
                                        onUpdateOutputConfig(output.id, { role });
                                        onNotify('Output role changed', `Output ${output.id} is now ${role}`, 'info');
                                    }, children: outputRoles_1.OUTPUT_ROLES.map((role) => (0, jsx_runtime_1.jsx)("option", { value: role, children: (0, outputRoles_1.outputRoleLabel)(role) }, role)) }), (0, jsx_runtime_1.jsx)("label", { className: "output-display-label", children: (0, jsx_runtime_1.jsxs)("span", { children: ["Routing enabled ", (0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: output.active, onClick: (event) => event.stopPropagation(), onChange: (event) => onUpdateOutputConfig(output.id, { active: event.target.checked }) })] }) }), (0, jsx_runtime_1.jsxs)("label", { className: "output-display-label", children: ["Display", (0, jsx_runtime_1.jsxs)("select", { className: "input settings-select", value: output.displayId ?? '', onClick: (event) => event.stopPropagation(), onChange: (event) => { event.stopPropagation(); const value = event.target.value ? Number(event.target.value) : null; if (value != null && activeOutputWindows.some((item) => item.id === output.id))
                                                void handleAssignOutput(output.id, value);
                                            else
                                                onUpdateOutputConfig(output.id, assignmentPatch(value)); }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Automatic / current" }), displays.map((display) => (0, jsx_runtime_1.jsx)("option", { value: display.id, children: display.label }, display.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline settings-window-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: (event) => { event.stopPropagation(); void handleCreateOutput(output.displayId ?? undefined, true, output.id); }, children: "Open / Go Live" }), ['minimize', 'maximize', 'restore'].map((action) => ((0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: (e) => {
                                                e.stopPropagation();
                                                handleWindowControl(output.id, action);
                                            }, children: action.charAt(0).toUpperCase() + action.slice(1) }, action))), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: (e) => {
                                                e.stopPropagation();
                                                handleWindowControl(output.id, 'toggle-fullscreen');
                                            }, children: "Full View" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: (e) => {
                                                e.stopPropagation();
                                                handleWindowControl(output.id, 'close');
                                            }, children: "Hide" })] })] }, output.id))) }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-card-group settings-displays-section", "data-settings-section": "display", children: [isBrowser && (0, jsx_runtime_1.jsx)("p", { className: "settings-browser-note", children: "Browser preview opens output tabs. To assign physical monitors and control native fullscreen, open the desktop app." }), (0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Detected Displays" }), (0, jsx_runtime_1.jsxs)("small", { children: [displays.length, " display(s) found", isBrowser ? ' · browser preview' : ' · native pixel resolution'] })] }), displays.length === 0 ? ((0, jsx_runtime_1.jsx)("div", { style: { padding: '12px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }, children: "No displays detected. Make sure your monitors are connected." })) : ((0, jsx_runtime_1.jsx)("div", { className: "displays-grid", children: displays.map((display) => ((0, jsx_runtime_1.jsxs)("div", { className: `display-card ${display.isPrimary ? 'primary' : ''}`, children: [(0, jsx_runtime_1.jsxs)("div", { className: "display-card-header", children: [(0, jsx_runtime_1.jsx)("strong", { children: display.label }), display.isPrimary && (0, jsx_runtime_1.jsx)("span", { className: "display-badge", children: "Primary" }), !display.isPrimary && (0, jsx_runtime_1.jsx)("span", { className: "display-badge secondary", children: "Secondary" }), display.internal && (0, jsx_runtime_1.jsx)("span", { className: "display-badge", children: "Built-in" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "display-card-info", children: [(0, jsx_runtime_1.jsxs)("span", { title: "Native pixel resolution", children: [(0, displays_1.displayNativeSize)(display)?.width || display.size.width, "\u00D7", (0, displays_1.displayNativeSize)(display)?.height || display.size.height, " native"] }), display.scaleFactor !== 1 && (0, jsx_runtime_1.jsxs)("span", { title: "Logical desktop dimensions", children: [display.size.width, "\u00D7", display.size.height, " logical"] }), (0, jsx_runtime_1.jsxs)("span", { children: [display.displayFrequency, "Hz"] }), (0, jsx_runtime_1.jsxs)("span", { children: ["Scale: ", display.scaleFactor, "x"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "display-card-assign", children: [(0, jsx_runtime_1.jsx)("small", { children: "Assigned outputs:" }), (0, jsx_runtime_1.jsx)("div", { className: "display-output-list", children: activeOutputWindows.filter((ow) => ow.displayId === display.id).length === 0 ? ((0, jsx_runtime_1.jsx)("span", { style: { color: 'var(--text-muted)', fontSize: '0.75rem' }, children: "None" })) : (activeOutputWindows
                                                        .filter((ow) => ow.displayId === display.id)
                                                        .map((ow) => ((0, jsx_runtime_1.jsxs)("span", { className: "output-assign-chip", children: ["Output ", ow.id] }, ow.id)))) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "display-card-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleCreateOutput(display.id, true), children: "Go Live Here" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleCreateOutput(display.id, false), children: "Window Here" })] })] }, display.id))) }))] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-card-group settings-output-windows-section", "data-settings-section": "outputs", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Output Windows" }), (0, jsx_runtime_1.jsxs)("small", { children: [activeOutputWindows.length, " active"] })] }), (0, jsx_runtime_1.jsx)("div", { className: "output-window-list", children: activeOutputWindows.map((ow) => ((0, jsx_runtime_1.jsxs)("div", { className: "output-window-row", children: [(0, jsx_runtime_1.jsxs)("div", { className: "output-window-info", children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Output ", ow.id] }), (0, jsx_runtime_1.jsx)("span", { className: "output-window-display", children: displays.find((d) => d.id === ow.displayId)?.label || `Display ${ow.displayId}` })] }), (0, jsx_runtime_1.jsx)("select", { className: "input", value: ow.displayId, onChange: (e) => handleAssignOutput(ow.id, Number(e.target.value)), style: { minWidth: 180 }, children: displays.map((d) => ((0, jsx_runtime_1.jsxs)("option", { value: d.id, children: [d.label, " (", d.size.width, "\u00D7", d.size.height, ")"] }, d.id))) }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => {
                                                        handleWindowControl(ow.id, 'show');
                                                        onRefreshOutputWindows();
                                                    }, children: "Show" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleWindowControl(ow.id, 'toggle-fullscreen'), children: "Fullscreen" }), (0, jsx_runtime_1.jsxs)("select", { className: "input output-resize-select", defaultValue: "", onChange: (e) => {
                                                        const [width, height] = e.target.value.split('x').map(Number);
                                                        if (width && height) {
                                                            handleWindowControl(ow.id, 'resize', { width, height });
                                                            onRefreshOutputWindows();
                                                        }
                                                        e.currentTarget.value = '';
                                                    }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Resize" }), (0, jsx_runtime_1.jsx)("option", { value: "1280x720", children: "1280x720" }), (0, jsx_runtime_1.jsx)("option", { value: "1600x900", children: "1600x900" }), (0, jsx_runtime_1.jsx)("option", { value: "1920x1080", children: "1920x1080" })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", onClick: () => handleDestroyOutput(ow.id), children: "Close" })] })] }, ow.id))) }), (0, jsx_runtime_1.jsxs)("div", { className: "output-window-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleCreateOutput(undefined), children: "+ Add Output Window" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleCreateForDisplays(displays.filter((display) => !display.isPrimary).map((display) => display.id)), children: "Open All Secondary Fullscreen" })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-logo-panel settings-card-group", id: "settings-branding", "data-settings-section": "branding", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Logo Mode Image" }), (0, jsx_runtime_1.jsx)("small", { children: "Shown when LOGO button is pressed" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "logo-picker-row settings-logo-row", children: [(0, jsx_runtime_1.jsx)("div", { className: "logo-preview", children: logoImage ? ((0, jsx_runtime_1.jsx)("img", { src: (0, presentation_1.presentationAssetUrl)(logoImage), alt: "Logo", onError: (e) => { e.currentTarget.style.display = 'none'; } })) : ((0, jsx_runtime_1.jsx)("div", { className: "logo-placeholder", children: "No logo set" })) }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-inline-stack", children: [(0, jsx_runtime_1.jsx)("input", { className: "input", value: logoImage, onChange: (e) => onLogoImageChange(e.target.value), placeholder: "file://\u2026 or https://\u2026" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: onPickLogoFile, children: "Browse\u2026" })] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-looks-panel settings-card-group", id: "settings-appearance", "data-settings-section": "appearance", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Per-Output Looks" }), (0, jsx_runtime_1.jsx)("small", { children: "8-layer compositor" })] }), (0, jsx_runtime_1.jsx)("div", { className: "settings-looks-grid", children: outputIds.map((id) => {
                                    const look = looks[id] || { background: '#111111', template: 'default', layers: ['background', 'media', 'slide_content'] };
                                    const crop = look.crop || {};
                                    const safeArea = look.safeArea || {};
                                    const edgeBlend = look.edgeBlend || {};
                                    const transform = look.transform || {};
                                    const slices = look.slices || [];
                                    const audioMix = look.audio || {};
                                    const busVolumes = audioMix.buses || {};
                                    const updateAudioMix = (patch) => onUpdateLook(id, { audio: { ...audioMix, ...patch } });
                                    const updateSliceRect = (sliceIndex, rectName, field, value) => {
                                        const next = slices.map((slice, index) => {
                                            if (index !== sliceIndex)
                                                return slice;
                                            const rect = slice[rectName];
                                            const minimum = field === 'width' || field === 'height' ? 1 : 0;
                                            const maximum = field === 'x' ? 100 - rect.width
                                                : field === 'y' ? 100 - rect.height
                                                    : field === 'width' ? 100 - rect.x
                                                        : 100 - rect.y;
                                            const boundedValue = Math.round(Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : minimum);
                                            return { ...slice, [rectName]: { ...rect, [field]: boundedValue } };
                                        });
                                        onUpdateLook(id, { slices: next });
                                    };
                                    return ((0, jsx_runtime_1.jsxs)("div", { className: "settings-look-card", children: [(0, jsx_runtime_1.jsxs)("div", { className: "output-route-heading settings-look-heading", children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Output ", id] }), (0, jsx_runtime_1.jsx)("small", { children: (look.template || 'default').replace('_', ' ') })] }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-look-row", children: [(0, jsx_runtime_1.jsx)("label", { className: "settings-look-label", children: "Background" }), (0, jsx_runtime_1.jsx)("label", { className: "settings-look-label", children: "Template" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-look-row", children: [(0, jsx_runtime_1.jsxs)("div", { className: "settings-look-background", children: [(0, jsx_runtime_1.jsx)("input", { type: "color", className: "settings-color-input", value: look.background || '#111111', onChange: (event) => onUpdateLook(id, { background: event.target.value, backgroundOverride: true }) }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", title: "Use the scene background instead of an output override", onClick: () => onUpdateLook(id, { background: undefined, backgroundOverride: false }), children: "Scene" })] }), (0, jsx_runtime_1.jsxs)("select", { className: "input", value: look.template || 'default', onChange: (event) => onUpdateLook(id, { template: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "default", children: "Default" }), (0, jsx_runtime_1.jsx)("option", { value: "lower_thirds", children: "Lower Thirds" }), (0, jsx_runtime_1.jsx)("option", { value: "full", children: "Full" })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "settings-look-layer-caption", children: "Output mapping" }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-output-map-grid", children: [['left', 'right', 'top', 'bottom'].map((edge) => {
                                                        const value = crop[edge] ?? 0;
                                                        return (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Crop ", edge, " ", (0, jsx_runtime_1.jsxs)("b", { children: [value, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 40, value: value, onChange: (event) => onUpdateLook(id, { crop: { ...crop, [edge]: Number(event.target.value) } }) })] }, edge);
                                                    }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Scale ", (0, jsx_runtime_1.jsxs)("b", { children: [transform.scale ?? 100, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 50, max: 200, value: transform.scale ?? 100, onChange: (event) => onUpdateLook(id, { transform: { ...transform, scale: Number(event.target.value) } }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Horizontal offset ", (0, jsx_runtime_1.jsxs)("b", { children: [transform.offsetX ?? 0, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: -50, max: 50, value: transform.offsetX ?? 0, onChange: (event) => onUpdateLook(id, { transform: { ...transform, offsetX: Number(event.target.value) } }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Vertical offset ", (0, jsx_runtime_1.jsxs)("b", { children: [transform.offsetY ?? 0, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: -50, max: 50, value: transform.offsetY ?? 0, onChange: (event) => onUpdateLook(id, { transform: { ...transform, offsetY: Number(event.target.value) } }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsx)("span", { children: "Rotation" }), (0, jsx_runtime_1.jsxs)("select", { className: "input", value: transform.rotation ?? 0, onChange: (event) => onUpdateLook(id, { transform: { ...transform, rotation: Number(event.target.value) } }), children: [(0, jsx_runtime_1.jsx)("option", { value: 0, children: "0\u00B0" }), (0, jsx_runtime_1.jsx)("option", { value: 90, children: "90\u00B0" }), (0, jsx_runtime_1.jsx)("option", { value: 180, children: "180\u00B0" }), (0, jsx_runtime_1.jsx)("option", { value: 270, children: "270\u00B0" })] })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "settings-look-layer-caption", children: "Title-safe guide \u00B7 preview only" }), (0, jsx_runtime_1.jsx)("div", { className: "settings-output-map-grid", children: ['left', 'right', 'top', 'bottom'].map((edge) => {
                                                    const value = safeArea[edge] ?? 5;
                                                    return (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Safe ", edge, " ", (0, jsx_runtime_1.jsxs)("b", { children: [value, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 20, value: value, onChange: (event) => onUpdateLook(id, { safeArea: { ...safeArea, [edge]: Number(event.target.value) } }) })] }, edge);
                                                }) }), (0, jsx_runtime_1.jsx)("div", { className: "settings-look-layer-caption", children: "Projector edge feather \u00B7 black blend" }), (0, jsx_runtime_1.jsx)("div", { className: "settings-output-map-grid", children: ['left', 'right', 'top', 'bottom'].map((edge) => {
                                                    const value = edgeBlend[edge] ?? 0;
                                                    return (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Blend ", edge, " ", (0, jsx_runtime_1.jsxs)("b", { children: [value, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 30, value: value, onChange: (event) => onUpdateLook(id, { edgeBlend: { ...edgeBlend, [edge]: Number(event.target.value) } }) })] }, edge);
                                                }) }), (0, jsx_runtime_1.jsx)("div", { className: "settings-look-layer-caption", children: "Output slices" }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-slice-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => onUpdateLook(id, { slices: createSliceGrid(2, 1) }), children: "2 \u00D7 1" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => onUpdateLook(id, { slices: createSliceGrid(2, 2) }), children: "2 \u00D7 2" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => onUpdateLook(id, { slices: [...slices, fullFrameSlice()] }), children: "+ Add slice" }), slices.length > 0 && (0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => onUpdateLook(id, { slices: [] }), children: "Clear" })] }), (0, jsx_runtime_1.jsx)("small", { className: "settings-slice-help", children: "Each source rectangle is mapped into its target rectangle. Values use percentages; later slices draw above earlier ones." }), slices.map((slice, sliceIndex) => (0, jsx_runtime_1.jsxs)("details", { className: "settings-slice-editor", open: sliceIndex === 0, children: [(0, jsx_runtime_1.jsxs)("summary", { children: ["Slice ", sliceIndex + 1] }), ['sourceRect', 'targetRect'].map((rectName) => (0, jsx_runtime_1.jsxs)("div", { className: "settings-slice-rect", children: [(0, jsx_runtime_1.jsx)("strong", { children: rectName === 'sourceRect' ? 'Source region' : 'Target region' }), (0, jsx_runtime_1.jsx)("div", { className: "settings-slice-fields", children: ['x', 'y', 'width', 'height'].map((field) => (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: field }), (0, jsx_runtime_1.jsx)("input", { className: "input", type: "number", min: field === 'width' || field === 'height' ? 1 : 0, max: field === 'x' || field === 'y' ? 99 : 100, value: slice[rectName][field], onChange: (event) => updateSliceRect(sliceIndex, rectName, field, Number(event.target.value)) })] }, field)) })] }, rectName)), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", onClick: () => onUpdateLook(id, { slices: slices.filter((_, index) => index !== sliceIndex) }), children: "Remove slice" })] }, slice.id || sliceIndex)), (0, jsx_runtime_1.jsx)("div", { className: "settings-look-layer-caption", children: "Audio routing and mix" }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-output-map-grid settings-audio-mix-grid", children: [(0, jsx_runtime_1.jsxs)("label", { className: "settings-audio-route-toggle", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Route audio to output ", id, (0, jsx_runtime_1.jsx)("b", { children: audioMix.enabled === false ? 'Muted' : 'On' })] }), (0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: audioMix.enabled !== false, onChange: (event) => updateAudioMix({ enabled: event.target.checked }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Master level ", (0, jsx_runtime_1.jsxs)("b", { children: [audioLevelPercent(audioMix.masterVolume), "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: audioLevelPercent(audioMix.masterVolume), onChange: (event) => updateAudioMix({ masterVolume: Number(event.target.value) / 100 }) })] }), presentation_1.AUDIO_BUSES.map((bus) => {
                                                        const level = audioLevelPercent(busVolumes[bus]);
                                                        return (0, jsx_runtime_1.jsxs)("label", { className: "settings-output-map-control", children: [(0, jsx_runtime_1.jsxs)("span", { children: [bus.charAt(0).toUpperCase() + bus.slice(1), " bus ", (0, jsx_runtime_1.jsxs)("b", { children: [level, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: level, onChange: (event) => updateAudioMix({ buses: { ...busVolumes, [bus]: Number(event.target.value) / 100 } }) })] }, bus);
                                                    })] }), (0, jsx_runtime_1.jsx)("small", { className: "settings-slice-help", children: "Scene audio follows its assigned bus; program is the default. This mix also controls audio embedded in video clips. Operator monitors stay silent." }), (0, jsx_runtime_1.jsx)("div", { className: "settings-layer-grid", children: LAYERS.map((layer) => {
                                                    const enabled = (look.layers || []).includes(layer);
                                                    const meta = LAYER_META[layer] || { icon: '&bull;', label: layer.replace('_', ' ') };
                                                    return ((0, jsx_runtime_1.jsxs)("label", { className: `settings-layer-chip ${enabled ? 'active' : ''}`, title: meta.label, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: enabled, onChange: () => {
                                                                    const next = enabled
                                                                        ? (look.layers || []).filter((item) => item !== layer)
                                                                        : [...(look.layers || []), layer];
                                                                    onUpdateLook(id, { layers: next });
                                                                } }), (0, jsx_runtime_1.jsx)("span", { className: "settings-layer-icon", children: meta.icon }), (0, jsx_runtime_1.jsx)("span", { children: meta.label })] }, layer));
                                                }) }), sceneLayerNames.length > 0 && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "settings-look-layer-caption", children: ["Scene layers \u00B7 output ", id] }), (0, jsx_runtime_1.jsx)("div", { className: "settings-layer-grid", children: sceneLayerNames.map((layerName) => {
                                                            const enabled = look.sceneLayers ? look.sceneLayers.includes(layerName) : true;
                                                            return (0, jsx_runtime_1.jsxs)("label", { className: `settings-layer-chip ${enabled ? 'active' : ''}`, title: layerName, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: enabled, onChange: () => {
                                                                            const current = look.sceneLayers || sceneLayerNames;
                                                                            const next = enabled ? current.filter((name) => name !== layerName) : [...current, layerName];
                                                                            onUpdateLook(id, { sceneLayers: next });
                                                                        } }), (0, jsx_runtime_1.jsx)("span", { className: "settings-layer-icon", children: "\u25A7" }), (0, jsx_runtime_1.jsx)("span", { children: layerName })] }, layerName);
                                                        }) })] })] }, id));
                                }) })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-stage-layout settings-card-group", id: "settings-stage-layout", "data-settings-section": "stage-layout", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Stage Display Layout" }), (0, jsx_runtime_1.jsx)("small", { children: "Output 3 \u00B7 stage-only content" })] }), (0, jsx_runtime_1.jsx)("p", { className: "settings-stage-description", children: "Choose the information shown to musicians and operators. These fields are sent only to Stage and Confidence outputs; audience, Stream and Lobby outputs never receive stage notes or messages." }), (0, jsx_runtime_1.jsx)("div", { className: "settings-stage-toggles", children: [
                                    ['showCurrent', 'Current lyrics / slide'], ['showChords', 'Song chords'], ['showNext', 'Next cue'], ['showNotes', 'Cue notes'],
                                    ['showMessage', 'Stage messages'], ['showClock', 'Clock'], ['showTimer', 'Countdown timer'],
                                ].map(([key, label]) => (0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-toggle", children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: Boolean(stageLayout[key]), onChange: (event) => onUpdateStageLayout({ [key]: event.target.checked }) }), (0, jsx_runtime_1.jsx)("span", { children: label })] }, key)) }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-scale", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Text scale \u00B7 ", Math.round((stageLayout.fontScale ?? 1) * 100), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 60, max: 150, value: Math.round((stageLayout.fontScale ?? 1) * 100), onChange: (event) => onUpdateStageLayout({ fontScale: Number(event.target.value) / 100 }) })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-sync-panel settings-remote-panel settings-card-group", id: "settings-general", "data-settings-section": "general", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Paired Remote Control" }), (0, jsx_runtime_1.jsx)("small", { className: remoteStatus.enabled ? 'text-success' : 'text-muted', children: remoteStatus.enabled ? 'Enabled' : 'Disabled' })] }), (0, jsx_runtime_1.jsx)("p", { className: "settings-stage-description", children: "Remote access starts disabled. It binds to this computer only unless you explicitly enable LAN access. Each role has a separate token; only the operator token can control cues or access the control API." }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-remote-controls", children: [(0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-toggle", children: [(0, jsx_runtime_1.jsx)("span", { children: "Port" }), (0, jsx_runtime_1.jsx)("input", { className: "input", type: "number", min: 1024, max: 65535, value: remotePort, onChange: (event) => setRemotePort(Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-toggle", children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: remoteLanEnabled, onChange: (event) => setRemoteLanEnabled(event.target.checked) }), (0, jsx_runtime_1.jsx)("span", { children: "Allow access from this local network" })] }), remoteLanEnabled && (0, jsx_runtime_1.jsx)("small", { className: "remote-network-note", children: "LAN access uses unencrypted HTTP/WebSocket. Enable it only on a trusted network." }), remoteStatus.enabled
                                        ? (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(remotePort !== remoteStatus.port || remoteLanEnabled !== remoteStatus.lanEnabled) && (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => onEnableRemote({ port: remotePort, lanEnabled: remoteLanEnabled }), children: "Apply Remote Settings" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", onClick: onDisableRemote, children: "Disable Remote Control" })] })
                                        : (0, jsx_runtime_1.jsxs)("button", { className: "action-button live", onClick: () => onEnableRemote({ port: remotePort, lanEnabled: remoteLanEnabled }), children: ["Enable ", remoteLanEnabled ? 'LAN' : 'Local', " Remote Control"] })] }), remoteStatus.enabled && (0, jsx_runtime_1.jsxs)("div", { className: "remote-pairing-card", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Operator token \u00B7 Remote API" }), (0, jsx_runtime_1.jsx)("code", { children: remoteStatus.roleTokens.operator || remoteStatus.token })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Stage view token \u00B7 Read only" }), (0, jsx_runtime_1.jsx)("code", { children: remoteStatus.roleTokens.stage })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Monitor token \u00B7 Read only" }), (0, jsx_runtime_1.jsx)("code", { children: remoteStatus.roleTokens.monitor })] }), (0, jsx_runtime_1.jsxs)("div", { className: "remote-address-list", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Open on your phone" }), (remoteStatus.lanEnabled ? remoteStatus.addresses.map((address) => `http://${address}:${remoteStatus.port}`) : [`http://127.0.0.1:${remoteStatus.port}`]).map((url) => (0, jsx_runtime_1.jsx)("a", { href: url, target: "_blank", rel: "noreferrer", children: url }, url))] }), (0, jsx_runtime_1.jsxs)("div", { className: "remote-api-help", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Local API v1" }), (0, jsx_runtime_1.jsx)("code", { children: "GET /api/v1/state" }), (0, jsx_runtime_1.jsx)("code", { children: "GET /api/v1/macros" }), (0, jsx_runtime_1.jsx)("code", { children: "POST /api/v1/control \u00B7 Authorization: Bearer <pairing token>" }), (0, jsx_runtime_1.jsx)("small", { children: "Control JSON actions: cue.next, cue.previous, cue.live, macro.run:ID, output.black, output.logo, output.clear, timer.start:300, timer.stop, stage.message:TEXT. Macro lookup lists the active project." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "remote-api-help", children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Browser output \u00B7 Output ", activeOutputId] }), (0, jsx_runtime_1.jsx)("small", { children: "Open a read-only audience or stage output in a browser. Pair with the monitor token for audience output or the stage token for stage-only output. Media files are served only while referenced by that output's live state." }), (0, jsx_runtime_1.jsx)("div", { className: "remote-address-list", children: (remoteStatus.lanEnabled && remoteStatus.addresses.length ? remoteStatus.addresses : ['127.0.0.1']).map((address) => {
                                                    const url = `http://${address}:${remoteStatus.port}/browser-output?out=${activeOutputId}`;
                                                    return (0, jsx_runtime_1.jsx)("a", { href: url, target: "_blank", rel: "noreferrer", children: url }, url);
                                                }) })] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-card-group", id: "settings-history", "data-settings-section": "history", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Shared Library & Output History" }), (0, jsx_runtime_1.jsx)("small", { children: "Separate from project slide history" })] }), (0, jsx_runtime_1.jsx)("p", { className: "settings-stage-description", children: "Undo and redo saved changes to songs and sections, media files and folders, themes, and global output configuration. Project playlists, slides, Looks, timers, and stage layouts keep their project history in Scene Designer." }), (0, jsx_runtime_1.jsxs)("div", { className: "settings-remote-controls", children: [(0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => void applySharedHistory('undo'), disabled: !sharedHistory.canUndo || sharedHistoryBusy, title: sharedHistory.undoLabel ? `Undo: ${sharedHistory.undoLabel}` : 'No shared edit to undo', children: ["Undo shared edit", sharedHistory.undoLabel ? ` · ${sharedHistory.undoLabel}` : ''] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => void applySharedHistory('redo'), disabled: !sharedHistory.canRedo || sharedHistoryBusy, title: sharedHistory.redoLabel ? `Redo: ${sharedHistory.redoLabel}` : 'No shared edit to redo', children: ["Redo shared edit", sharedHistory.redoLabel ? ` · ${sharedHistory.redoLabel}` : ''] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel settings-hotkeys-panel settings-card-group", id: "settings-hotkeys", "data-settings-section": "hotkeys", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "OPERATOR SPEED" }), (0, jsx_runtime_1.jsx)("h3", { children: "Hotkeys" })] }), (0, jsx_runtime_1.jsx)("small", { children: "Saved shortcut profiles" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "shortcut-profile-toolbar", children: [(0, jsx_runtime_1.jsx)("select", { className: "input", "aria-label": "Active shortcut profile", value: shortcutProfileState.activeProfileId, onChange: (event) => onSetActiveShortcutProfile(event.target.value), children: shortcutProfileState.profiles.map((profile) => (0, jsx_runtime_1.jsx)("option", { value: profile.id, children: profile.name }, profile.id)) }), (0, jsx_runtime_1.jsx)("input", { className: "input shortcut-profile-name", "aria-label": "Shortcut profile name", maxLength: 48, value: activeShortcutProfile?.name || '', onChange: (event) => onRenameActiveShortcutProfile(event.target.value) }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: onCreateShortcutProfile, children: "New profile" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: onResetActiveShortcutProfile, children: "Reset keys" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", disabled: shortcutProfileState.profiles.length < 2, onClick: onDeleteActiveShortcutProfile, children: "Delete profile" })] }), (0, jsx_runtime_1.jsx)("div", { className: "hotkey-grid shortcut-binding-grid", children: shortcuts_1.SHORTCUT_ACTIONS.map((action) => (0, jsx_runtime_1.jsxs)("div", { className: "shortcut-binding-row", children: [(0, jsx_runtime_1.jsx)("span", { children: shortcutLabels[action] }), (0, jsx_runtime_1.jsx)("kbd", { children: (0, shortcuts_1.shortcutDisplayName)(activeShortcutProfile?.bindings[action] || '') }), (0, jsx_runtime_1.jsx)("button", { className: `soft-button ${recordingShortcut === action ? 'recording' : ''}`, onClick: () => { setRecordingShortcut(action); setShortcutError(''); }, onKeyDown: (event) => recordShortcut(action, event), children: recordingShortcut === action ? 'Press a key · Esc cancels' : 'Change' })] }, action)) }), shortcutError && (0, jsx_runtime_1.jsx)("div", { className: "shortcut-profile-error", role: "status", children: shortcutError }), (0, jsx_runtime_1.jsx)("small", { className: "shortcut-profile-help", children: "Shortcuts are saved on this computer. Mod means Ctrl on Windows and Linux, or Command on macOS. Editable fields ignore navigation and live shortcuts." })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel canvas-layout-section settings-card-group", id: "settings-canvas", "data-settings-section": "canvas", children: [(0, jsx_runtime_1.jsxs)("div", { className: "canvas-layout-header", children: [(0, jsx_runtime_1.jsx)("div", { className: "canvas-layout-title", children: "Canvas Layout" }), (0, jsx_runtime_1.jsx)("div", { className: "ratio-chip-group", children: ['16:9', '4:3', '21:9', 'FREE'].map((ratio) => ((0, jsx_runtime_1.jsx)("button", { className: `ratio-chip ${aspectRatio === ratio ? 'active' : ''}`, "aria-pressed": aspectRatio === ratio, onClick: () => onSetAspectRatio(ratio), children: ratio }, ratio))) })] }), (0, jsx_runtime_1.jsx)("div", { className: "canvas-visualizer", children: (0, jsx_runtime_1.jsxs)("div", { className: "canvas-display-rect", style: aspectRatio === 'FREE'
                                        ? { height: 200 }
                                        : { aspectRatio: aspectRatio === '4:3' ? '4/3' : aspectRatio === '21:9' ? '21/9' : '16/9' }, children: [(0, jsx_runtime_1.jsxs)("span", { className: "canvas-active-pill", children: [(0, jsx_runtime_1.jsx)("span", { className: "dot", style: { width: 6, height: 6, borderRadius: '50%', background: 'var(--tertiary)' } }), " ACTIVE OUTPUT"] }), (0, jsx_runtime_1.jsxs)("span", { className: "canvas-display-label", children: ["Output ", activeOutputId] }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-display-res", children: outputResolution.replace('x', ' \u00d7 ') }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle tl" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle tc" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle tr" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle ml" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle mr" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle bl" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle bc" }), (0, jsx_runtime_1.jsx)("span", { className: "canvas-handle br" })] }) })] }), (0, jsx_runtime_1.jsxs)("aside", { className: "panel dimensions-panel", "data-settings-section": "canvas", children: [(0, jsx_runtime_1.jsx)("div", { className: "dimensions-title", children: "Dimensions" }), (0, jsx_runtime_1.jsxs)("div", { className: "dimension-field", children: [(0, jsx_runtime_1.jsx)("label", { children: "Resolution" }), (0, jsx_runtime_1.jsx)("div", { className: "dimension-input-row", children: (0, jsx_runtime_1.jsx)("input", { value: outputResolution, onChange: (e) => {
                                                onSetOutputResolution(e.target.value);
                                                onUpdateOutputConfig(activeOutputId, { resolution: e.target.value });
                                            } }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "dimension-field", children: [(0, jsx_runtime_1.jsx)("label", { children: "Aspect Ratio" }), (0, jsx_runtime_1.jsx)("div", { className: "dimension-input-row", children: (0, jsx_runtime_1.jsxs)("select", { value: aspectRatio, onChange: (e) => onSetAspectRatio(e.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "16:9", children: "16:9 Widescreen" }), (0, jsx_runtime_1.jsx)("option", { value: "4:3", children: "4:3 Standard" }), (0, jsx_runtime_1.jsx)("option", { value: "21:9", children: "21:9 Ultrawide" }), (0, jsx_runtime_1.jsx)("option", { value: "FREE", children: "Free" })] }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "overscan-slider", children: [(0, jsx_runtime_1.jsxs)("div", { className: "slider-row", children: [(0, jsx_runtime_1.jsxs)("div", { className: "slider-label", children: [(0, jsx_runtime_1.jsx)("span", { children: "Overscan" }), (0, jsx_runtime_1.jsxs)("span", { children: [overscanPercent, "%"] })] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 20, value: overscanPercent, onChange: (e) => onSetOverscanPercent(Number(e.target.value)) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "overscan-labels", children: [(0, jsx_runtime_1.jsx)("span", { children: "0%" }), (0, jsx_runtime_1.jsx)("span", { children: "20%" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "hardware-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "hardware-card-title", children: "Output Hardware" }), (0, jsx_runtime_1.jsxs)("div", { className: "hardware-card-content", children: [(0, jsx_runtime_1.jsx)("div", { className: "hardware-icon", children: "\uD83D\uDDA5" }), (0, jsx_runtime_1.jsxs)("div", { className: "hardware-info", children: [(0, jsx_runtime_1.jsx)("strong", { children: outputHardware || 'Display output' }), (0, jsx_runtime_1.jsx)("small", { children: "Electron display windows \u2022 Native capture hardware adapters are not available in this build" })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "preset-section", children: [(0, jsx_runtime_1.jsx)("label", { children: "Theme Presets" }), (0, jsx_runtime_1.jsx)("div", { className: "preset-grid", children: themePresets.map((preset) => ((0, jsx_runtime_1.jsx)("button", { className: "preset-chip", onClick: () => onApplyPreset(preset), children: preset.name }, preset.name))) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "ndi-section", children: [(0, jsx_runtime_1.jsx)("label", { children: "NDI Output" }), (0, jsx_runtime_1.jsx)("button", { className: `soft-button full ${ndiEnabled ? 'active' : ''}`, onClick: onToggleNdi, disabled: !ndiAvailable, title: ndiReason, children: ndiEnabled ? 'Disable NDI' : ndiAvailable ? 'Enable NDI' : 'NDI unavailable' }), !ndiAvailable && (0, jsx_runtime_1.jsx)("small", { className: "ndi-unavailable-reason", children: ndiReason })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel about-panel settings-card-group", id: "settings-about", "data-settings-section": "about", style: { gridColumn: '1 / -1' }, children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "About WorshipPresenter" }), (0, jsx_runtime_1.jsx)("small", { children: "Application Information" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void exportDiagnostics(); }, children: "Export diagnostics" })] }), (0, jsx_runtime_1.jsx)("div", { className: "about-content", children: (0, jsx_runtime_1.jsxs)("div", { className: "about-info-grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Application" }), (0, jsx_runtime_1.jsx)("span", { className: "about-value", children: "WorshipPresenter" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Version" }), (0, jsx_runtime_1.jsx)("span", { className: "about-value", children: appVersion || '1.0.0' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Platform" }), (0, jsx_runtime_1.jsx)("span", { className: "about-value", children: navigator.platform || 'Unknown' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Display Configuration" }), (0, jsx_runtime_1.jsxs)("span", { className: "about-value", children: [displays.length, " display(s) \u00B7 ", activeOutputWindows.length, " output(s)"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Brand" }), (0, jsx_runtime_1.jsx)("span", { className: "about-value", children: "Worship Presenter" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "about-info-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "about-label", children: "Build" }), (0, jsx_runtime_1.jsx)("span", { className: "about-value", children: "Electron installer via npm run dist:win" })] })] }) })] })] })] }));
};
exports.SettingsWorkspace = SettingsWorkspace;
