"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConsoleWorkspace = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const ui_1 = require("./ui");
const outputRoles_1 = require("../../../shared/outputRoles");
const sceneQuickEdit_1 = require("../../../shared/sceneQuickEdit");
const liveSources_1 = require("../services/liveSources");
const RichText_1 = require("./RichText");
const OutputView_1 = require("./OutputView");
const browserOutput_1 = require("../services/browserOutput");
const presentation_1 = require("../../../shared/presentation");
const OUTPUT_IDS = [1, 2, 3];
const CONSOLE_TABS = [
    { key: 'preview', label: 'Preview' },
    { key: 'live', label: 'Live' },
    { key: 'stage', label: 'Stage Display' },
];
const formatType = (type) => type.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const StageOutputTile = ({ state }) => {
    const [now, setNow] = react_1.default.useState(Date.now());
    react_1.default.useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const layout = state.stageLayout || presentation_1.DEFAULT_STAGE_LAYOUT;
    const timer = state.stage?.timer;
    const timerSeconds = timer?.mode === 'elapsed' && timer.startedAt
        ? Math.max(0, Math.floor((now - timer.startedAt) / 1000))
        : timer?.expiresAt
            ? Math.max(0, Math.ceil((timer.expiresAt - now) / 1000))
            : null;
    const clock = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const current = state.stage?.currentText || state.slideTitle || 'Waiting for stage data';
    return (0, jsx_runtime_1.jsxs)("div", { className: "stage-multiview", children: [(0, jsx_runtime_1.jsxs)("div", { className: "stage-multiview-header", children: [(0, jsx_runtime_1.jsx)("strong", { children: "STAGE DISPLAY" }), (0, jsx_runtime_1.jsxs)("span", { children: [layout.showClock ? clock : '', layout.showTimer && timerSeconds !== null ? ` · ${timer?.label || (timer?.mode === 'elapsed' ? 'ELAPSED' : 'TIMER')} ${Math.floor(timerSeconds / 60)}:${String(timerSeconds % 60).padStart(2, '0')}` : ''] })] }), layout.showCurrent && (0, jsx_runtime_1.jsxs)("div", { className: "stage-multiview-current", children: [(0, jsx_runtime_1.jsx)("small", { children: "CURRENT" }), (0, jsx_runtime_1.jsx)("strong", { children: current })] }), layout.showChords && state.stage?.chords && (0, jsx_runtime_1.jsxs)("div", { className: "stage-multiview-chords", children: [(0, jsx_runtime_1.jsx)("small", { children: "CHORDS" }), (0, jsx_runtime_1.jsx)("strong", { children: state.stage.chords })] }), (0, jsx_runtime_1.jsxs)("div", { className: "stage-multiview-columns", children: [layout.showNext && (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("small", { children: "NEXT" }), (0, jsx_runtime_1.jsx)("span", { children: state.stage?.nextText || 'No next cue' })] }), layout.showNotes && (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("small", { children: "NOTES" }), (0, jsx_runtime_1.jsx)("span", { children: state.stage?.notes || 'No stage notes' })] })] }), layout.showMessage && state.stage?.message && (0, jsx_runtime_1.jsx)("div", { className: "stage-multiview-message", children: state.stage.message })] });
};
const CameraPreviewFeed = ({ input, onStop }) => {
    const videoRef = react_1.default.useRef(null);
    react_1.default.useEffect(() => {
        if (videoRef.current)
            videoRef.current.srcObject = input.stream;
        return () => { if (videoRef.current)
            videoRef.current.srcObject = null; };
    }, [input.stream]);
    return (0, jsx_runtime_1.jsxs)("div", { className: "camera-input-feed", children: [(0, jsx_runtime_1.jsx)("video", { ref: videoRef, autoPlay: true, muted: true, playsInline: true, "aria-label": `${input.label} local camera preview` }), (0, jsx_runtime_1.jsx)("span", { className: "camera-input-feed-label", children: input.label }), (0, jsx_runtime_1.jsx)("button", { className: "camera-input-feed-stop", onClick: () => onStop(input.id), "aria-label": `Stop ${input.label}`, title: `Stop ${input.label}`, children: "\u00D7" })] });
};
const CameraInputTile = ({ outputIds }) => {
    const streamsRef = react_1.default.useRef(new Map());
    const [activeInputs, setActiveInputs] = react_1.default.useState(liveSources_1.getCameraInputs);
    const [devices, setDevices] = react_1.default.useState([]);
    const [selectedDeviceId, setSelectedDeviceId] = react_1.default.useState('');
    const [defaultDeviceId, setDefaultDeviceId] = react_1.default.useState('');
    const [starting, setStarting] = react_1.default.useState(false);
    const [error, setError] = react_1.default.useState('');
    const [sources, setSources] = react_1.default.useState(liveSources_1.getSourceSnapshot);
    const [sourceId, setSourceId] = react_1.default.useState('');
    const [routeOutput, setRouteOutput] = react_1.default.useState(String(outputIds[0] || 1));
    const [routeLayout, setRouteLayout] = react_1.default.useState('full');
    const [networkUrl, setNetworkUrl] = react_1.default.useState('');
    const [screenId, setScreenId] = react_1.default.useState('');
    const [screens, setScreens] = react_1.default.useState([]);
    react_1.default.useEffect(() => (0, liveSources_1.subscribeSources)((next) => { setSources(next); setActiveInputs((0, liveSources_1.getCameraInputs)()); }), []);
    const refreshDevices = async () => {
        if (!navigator.mediaDevices?.enumerateDevices) {
            setError('Camera access is not available in this environment.');
            return [];
        }
        try {
            const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput');
            const available = cameras.map((device, index) => ({ id: device.deviceId, label: device.label || `Camera ${index + 1}` }));
            setDevices(available);
            setError('');
            return available;
        }
        catch {
            setError('Could not list camera devices.');
            return [];
        }
    };
    const stopInput = (inputId, disconnected = false) => {
        const stream = streamsRef.current.get(inputId);
        if (stream)
            streamsRef.current.delete(inputId);
        (0, liveSources_1.stopLiveSource)(inputId);
        setActiveInputs((current) => current.filter((input) => input.id !== inputId));
        if (disconnected)
            setError('A camera input stopped or disconnected.');
    };
    const startPreview = async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Camera preview is not supported in this environment.');
            return;
        }
        if (activeInputs.length >= 4 || starting)
            return;
        const activeDeviceIds = new Set(activeInputs.map((input) => input.deviceId));
        const requestedDeviceId = selectedDeviceId || defaultDeviceId;
        if (requestedDeviceId && activeDeviceIds.has(requestedDeviceId)) {
            setError('That camera is already in the multiview.');
            return;
        }
        setStarting(true);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
            });
            const track = stream.getVideoTracks()[0];
            const resolvedDeviceId = track?.getSettings().deviceId || selectedDeviceId || '';
            const inputId = track?.id || stream.id;
            const cameraName = devices.find((device) => device.id === resolvedDeviceId)?.label
                || (selectedDeviceId ? 'Selected camera' : 'Default camera');
            if (resolvedDeviceId && activeDeviceIds.has(resolvedDeviceId)) {
                stream.getTracks().forEach((item) => item.stop());
                setError('That camera is already in the multiview.');
                return;
            }
            const input = { id: inputId, deviceId: resolvedDeviceId || inputId, label: cameraName, stream };
            streamsRef.current.set(input.id, stream);
            (0, liveSources_1.registerLiveSource)({ id: input.id, kind: 'camera', label: cameraName, deviceId: input.deviceId }, stream);
            setActiveInputs((current) => current.some((item) => item.id === input.id) ? current : [...current, input]);
            setSourceId(input.id);
            track?.addEventListener('ended', () => stopInput(input.id, true), { once: true });
            setError('');
            const refreshedDevices = await refreshDevices();
            const refreshedLabel = refreshedDevices.find((device) => device.id === input.deviceId)?.label;
            if (refreshedLabel)
                setActiveInputs((current) => current.map((item) => item.id === input.id ? { ...item, label: refreshedLabel } : item));
            if (!selectedDeviceId && resolvedDeviceId)
                setDefaultDeviceId(resolvedDeviceId);
            const nextDevice = refreshedDevices.find((device) => device.id && device.id !== input.deviceId && !activeDeviceIds.has(device.id));
            setSelectedDeviceId(nextDevice?.id || '');
        }
        catch (cameraError) {
            const errorName = cameraError && typeof cameraError === 'object' && 'name' in cameraError ? String(cameraError.name) : '';
            setError(errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError'
                ? 'Camera access was denied. Check system privacy settings and try again.'
                : errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError'
                    ? 'No camera was found.'
                    : 'Camera preview could not start.');
        }
        finally {
            setStarting(false);
        }
    };
    react_1.default.useEffect(() => { void refreshDevices(); void (0, liveSources_1.listScreenSources)().then(setScreens).catch(() => undefined); }, []);
    const activeDeviceIds = new Set(activeInputs.map((input) => input.deviceId));
    const defaultAlreadyActive = Boolean(defaultDeviceId && activeDeviceIds.has(defaultDeviceId));
    const selectionAlreadyActive = selectedDeviceId ? activeDeviceIds.has(selectedDeviceId) : defaultAlreadyActive;
    const activeLabel = activeInputs.length ? `${activeInputs.length} / 4 previewing` : error ? 'Unavailable' : 'Stopped';
    return (0, jsx_runtime_1.jsxs)("div", { className: "output-tile camera-input-tile", children: [(0, jsx_runtime_1.jsxs)("div", { className: "output-tile-heading", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Camera Multiview" }), (0, jsx_runtime_1.jsxs)("span", { className: `output-tile-status ${activeInputs.length ? 'online' : error ? 'warning' : 'offline'}`, children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${activeInputs.length ? 'online' : error ? 'warning' : 'offline'}` }), activeLabel] })] }), (0, jsx_runtime_1.jsxs)("div", { className: `output-tile-scene camera-input-scene ${activeInputs.length > 1 ? 'camera-input-multiview' : ''}`, children: [activeInputs.map((input) => (0, jsx_runtime_1.jsx)(CameraPreviewFeed, { input: input, onStop: stopInput }, input.id)), !activeInputs.length && (0, jsx_runtime_1.jsx)("span", { children: starting ? 'Starting camera…' : 'Camera previews are stopped' })] }), (0, jsx_runtime_1.jsx)("small", { className: "output-tile-meta", children: "Up to four camera previews \u00B7 explicitly route a source to each output" }), error && (0, jsx_runtime_1.jsx)("small", { className: "camera-input-error", role: "status", children: error }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline output-tile-actions camera-input-actions", children: [(0, jsx_runtime_1.jsxs)("select", { className: "input camera-input-select", value: selectedDeviceId, disabled: starting || devices.length === 0 || activeInputs.length >= 4, "aria-label": "Camera device to add", onChange: (event) => setSelectedDeviceId(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "System default camera" }), devices.filter((device) => !activeDeviceIds.has(device.id)).map((device) => (0, jsx_runtime_1.jsx)("option", { value: device.id, children: device.label }, device.id || device.label))] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void refreshDevices(); }, disabled: starting, children: "Refresh" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void startPreview(); }, disabled: starting || activeInputs.length >= 4 || selectionAlreadyActive, children: starting ? 'Starting…' : activeInputs.length ? 'Add input' : 'Start preview' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "source-routing-controls", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: starting || !navigator.mediaDevices?.getDisplayMedia && !(window.worship?.sources?.listScreens), onClick: async () => { try {
                                    const source = await (0, liveSources_1.openScreenSource)(screenId || undefined);
                                    setSourceId(source.id);
                                    setError('');
                                }
                                catch (error) {
                                    setError(String(error));
                                } }, children: "Share screen / window" }), screens.length > 0 && (0, jsx_runtime_1.jsxs)("select", { "aria-label": "Screen to share", value: screenId, onChange: (event) => setScreenId(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "First available" }), screens.map((screen) => (0, jsx_runtime_1.jsx)("option", { value: screen.id, children: screen.name }, screen.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("input", { "aria-label": "Network media URL", placeholder: "https://example.com/live.mp4", value: networkUrl, onChange: (event) => setNetworkUrl(event.target.value) }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !networkUrl.trim(), onClick: () => { try {
                                    const source = (0, liveSources_1.addNetworkSource)('Network media', networkUrl);
                                    setSourceId(source.id);
                                    setNetworkUrl('');
                                    setError('');
                                }
                                catch (error) {
                                    setError(String(error));
                                } }, children: "Add network source" })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsxs)("select", { "aria-label": "Source to route", value: sourceId, onChange: (event) => setSourceId(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Select source" }), sources.sources.map((source) => (0, jsx_runtime_1.jsxs)("option", { value: source.id, children: [source.label, " \u00B7 ", source.kind] }, source.id))] }), (0, jsx_runtime_1.jsx)("select", { "aria-label": "Route to output", value: routeOutput, onChange: (event) => setRouteOutput(event.target.value), children: outputIds.map((id) => (0, jsx_runtime_1.jsxs)("option", { value: id, children: ["Output ", id] }, id)) }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": "Source layout", value: routeLayout, onChange: (event) => setRouteLayout(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "full", children: "Full frame" }), (0, jsx_runtime_1.jsx)("option", { value: "pip", children: "Picture in picture" })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !sourceId, onClick: () => { try {
                                    (0, liveSources_1.routeLiveSource)(Number(routeOutput), sourceId, routeLayout);
                                    setError('');
                                }
                                catch (error) {
                                    setError(String(error));
                                } }, children: "Route source" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", disabled: !sources.routes[Number(routeOutput)], onClick: () => (0, liveSources_1.routeLiveSource)(Number(routeOutput), null), children: "Clear route" })] }), (0, jsx_runtime_1.jsx)("small", { children: Object.entries(sources.routes).map(([id, source]) => `Output ${id}: ${sources.sources.find((item) => item.id === source)?.label || source}`).join(' · ') || 'No sources routed.' })] })] });
};
const ConsoleWorkspace = ({ schedule, theme, currentSlide, liveSlide, previewScene, liveScene, arrangement, outputConfigs, paneSizes, outputStates, lockedOutputIds, looks, activeOutputWindows, videoPreloadByCue, dragIndex, onDragStart, onDrop, onScheduleItemClick, onSetCueAutoAdvance, onArrangementSectionSelect, onAddScheduleItem, onQueueSong, onGoToEditor, isOnAir, presentationPaused, onGoLive, onClear, onLogo, onBlack, onFadeToBlack, onTogglePause, onEndLive, onStageMessage, onStartStageTimer, onStopStageTimer, onToggleOutputLock, productionOverlays, mediaAssets, onPublishOverlay, onClearProductionOverlays, onQuickEdit, }) => {
    const [outputWindowList, setOutputWindowList] = react_1.default.useState(activeOutputWindows);
    const [healthNow, setHealthNow] = react_1.default.useState(Date.now());
    const [consoleTab, setConsoleTab] = react_1.default.useState('live');
    const liveStartedAtRef = react_1.default.useRef(null);
    const [liveElapsed, setLiveElapsed] = react_1.default.useState(0);
    const [overlayDrafts, setOverlayDrafts] = react_1.default.useState(productionOverlays);
    const [propsImageDraft, setPropsImageDraft] = react_1.default.useState(productionOverlays.propsImagePath);
    const [lowerThirdImageDraft, setLowerThirdImageDraft] = react_1.default.useState(productionOverlays.lowerThirdImagePath);
    const [announcementImageDraft, setAnnouncementImageDraft] = react_1.default.useState(productionOverlays.announcementImagePath);
    const [alertImageDraft, setAlertImageDraft] = react_1.default.useState(productionOverlays.alertImagePath);
    const activePreviewScene = previewScene?.title === currentSlide ? previewScene : null;
    const quickEditTargets = (0, sceneQuickEdit_1.sceneQuickEditTargets)(activePreviewScene);
    const defaultTarget = (0, sceneQuickEdit_1.defaultQuickEditTarget)(quickEditTargets);
    const [quickEditTargetKey, setQuickEditTargetKey] = react_1.default.useState(defaultTarget?.key || '');
    const selectedQuickEditTarget = quickEditTargets.find((target) => target.key === quickEditTargetKey) || defaultTarget;
    const quickEditSource = activePreviewScene ? (selectedQuickEditTarget?.kind === 'text' ? (0, RichText_1.richTextToPlainText)(selectedQuickEditTarget.text) : selectedQuickEditTarget?.text || '') : (0, RichText_1.richTextToPlainText)(currentSlide);
    const [quickEditDraft, setQuickEditDraft] = react_1.default.useState(quickEditSource);
    react_1.default.useEffect(() => setQuickEditTargetKey(defaultTarget?.key || ''), [activePreviewScene?.id, currentSlide]);
    react_1.default.useEffect(() => setQuickEditDraft(quickEditSource), [quickEditSource, activePreviewScene?.id, currentSlide]);
    react_1.default.useEffect(() => setPropsImageDraft(productionOverlays.propsImagePath), [productionOverlays.propsImagePath]);
    react_1.default.useEffect(() => setLowerThirdImageDraft(productionOverlays.lowerThirdImagePath), [productionOverlays.lowerThirdImagePath]);
    react_1.default.useEffect(() => setAnnouncementImageDraft(productionOverlays.announcementImagePath), [productionOverlays.announcementImagePath]);
    react_1.default.useEffect(() => setAlertImageDraft(productionOverlays.alertImagePath), [productionOverlays.alertImagePath]);
    const quickEditAvailable = !activePreviewScene || quickEditTargets.length > 0;
    react_1.default.useEffect(() => setOutputWindowList(activeOutputWindows), [activeOutputWindows]);
    react_1.default.useEffect(() => {
        let mounted = true;
        const refreshOutputWindows = async () => {
            try {
                const list = await window?.worship?.outputs?.list?.();
                if (mounted && Array.isArray(list)) {
                    setHealthNow(Date.now());
                    setOutputWindowList((current) => {
                        const unchanged = current.length === list.length && current.every((item, index) => {
                            const next = list[index];
                            return item.id === next?.id
                                && item.health?.status === next?.health?.status
                                && item.health?.lastStateUpdateAt === next?.health?.lastStateUpdateAt
                                && item.health?.lastError === next?.health?.lastError
                                && item.health?.performance?.framesPerSecond === next?.health?.performance?.framesPerSecond
                                && item.health?.performance?.renderLatencyMs === next?.health?.performance?.renderLatencyMs;
                        });
                        return unchanged ? current : list;
                    });
                }
            }
            catch {
                // The last known output list remains visible while the IPC connection recovers.
            }
        };
        void refreshOutputWindows();
        const refreshTimer = window.setInterval(() => { void refreshOutputWindows(); }, 2500);
        return () => {
            mounted = false;
            window.clearInterval(refreshTimer);
        };
    }, []);
    const previewStyle = {
        backgroundColor: theme.bg,
        color: theme.color,
    };
    // Running live timer for the on-air monitor.
    react_1.default.useEffect(() => {
        if (!isOnAir) {
            liveStartedAtRef.current = null;
            setLiveElapsed(0);
            return;
        }
        if (liveStartedAtRef.current == null)
            liveStartedAtRef.current = Date.now();
        const tick = () => setLiveElapsed(Math.max(0, Math.floor((Date.now() - (liveStartedAtRef.current || Date.now())) / 1000)));
        tick();
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [isOnAir]);
    const formatElapsed = (totalSeconds) => {
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        return hours > 0
            ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
            : `${minutes}:${String(seconds).padStart(2, '0')}`;
    };
    const liveHasVideo = Boolean(liveScene ? liveScene.layers.some((layer) => layer.elements.some((element) => element.type === 'video')) || (0, presentation_1.presentationMediaType)(liveScene.theme?.backgroundImage, liveScene.theme?.backgroundType) === 'video' : (0, presentation_1.presentationMediaType)(theme.backgroundImage, theme.backgroundType) === 'video');
    const sendMediaAction = (action, seconds) => {
        try {
            if (window.worship?.outputs?.actions?.media)
                void window.worship.outputs.actions.media(action, seconds);
            else if (!window.worship)
                browserOutput_1.browserOutputs.action(`MEDIA_${action.toUpperCase()}`, undefined, seconds);
        }
        catch {
            // Transport is best-effort; outputs may be closed.
        }
    };
    const focusConsoleTab = (tab) => {
        setConsoleTab(tab);
        const targetId = tab === 'stage' ? 'console-output-matrix' : `monitor-${tab}`;
        const element = document.getElementById(targetId);
        element?.scrollIntoView?.({ behavior: 'smooth', block: tab === 'stage' ? 'start' : 'center' });
    };
    // Left/Right walk the monitor switcher, matching the visual left-to-right order.
    const handleConsoleTabKeys = (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
            return;
        event.preventDefault();
        const currentIndex = CONSOLE_TABS.findIndex((tab) => tab.key === consoleTab);
        const offset = event.key === 'ArrowRight' ? 1 : -1;
        const next = CONSOLE_TABS[(currentIndex + offset + CONSOLE_TABS.length) % CONSOLE_TABS.length];
        focusConsoleTab(next.key);
        document.getElementById(`console-tab-${next.key}`)?.focus();
    };
    const queueItems = schedule.slice(0, 4);
    const queueFallback = !queueItems.length && currentSlide
        ? [{ id: -1, type: 'Current slide', content: currentSlide }]
        : queueItems;
    const output1 = outputConfigs.find((output) => output.id === 1);
    const output2 = outputConfigs.find((output) => output.id === 2);
    return ((0, jsx_runtime_1.jsxs)("div", { className: "workspace-grid workspace-console", style: { gridTemplateColumns: `${paneSizes.consoleLeft}px minmax(0, 1fr)` }, children: [(0, jsx_runtime_1.jsxs)(ui_1.Panel, { className: "schedule-panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "schedule-panel-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "SERVICE PLAN" }), (0, jsx_runtime_1.jsx)("h2", { children: "Order of Service" })] }), (0, jsx_runtime_1.jsxs)("span", { className: "schedule-count", children: [schedule.length, " items"] })] }), (0, jsx_runtime_1.jsx)("div", { className: "schedule-list", children: schedule.length ? schedule.map((item, index) => ((0, jsx_runtime_1.jsxs)("div", { draggable: true, onDragStart: () => onDragStart(index), onDragOver: (event) => event.preventDefault(), onDrop: () => {
                                if (dragIndex != null && dragIndex !== index)
                                    onDrop(index);
                            }, onClick: () => onScheduleItemClick(item.content, item.cueId), className: `schedule-item ${index === 0 ? 'active' : ''}`, children: [(0, jsx_runtime_1.jsx)("span", { className: "schedule-drag-handle", "aria-hidden": "true", children: "\u22EE\u22EE" }), (0, jsx_runtime_1.jsx)("div", { className: "schedule-index", children: String(index + 1).padStart(2, '0') }), (0, jsx_runtime_1.jsxs)("div", { className: "schedule-item-copy", children: [(0, jsx_runtime_1.jsx)("strong", { children: (0, RichText_1.richTextToPlainText)(item.content || 'Untitled item') }), (0, jsx_runtime_1.jsxs)("small", { children: [formatType(item.type), " ", (0, jsx_runtime_1.jsx)("span", { children: "\u2022" }), " ", index === 0 ? 'Current' : index === 1 ? 'Next' : 'Upcoming', index === 0 && isOnAir ? ` · ${formatElapsed(liveElapsed)} on air` : ''] }), item.cueId != null && videoPreloadByCue[item.cueId] && (0, jsx_runtime_1.jsxs)("span", { className: `cue-video-preload ${videoPreloadByCue[item.cueId].state}`, title: `Upcoming video: ${videoPreloadByCue[item.cueId].state}${videoPreloadByCue[item.cueId].state === 'loading' ? ` · ${videoPreloadByCue[item.cueId].progress}% buffered` : ''}`, children: [(0, jsx_runtime_1.jsx)("span", { className: "cue-video-preload-dot" }), videoPreloadByCue[item.cueId].state === 'ready' ? 'VIDEO READY' : videoPreloadByCue[item.cueId].state === 'error' ? 'VIDEO ERROR' : `PRELOAD ${videoPreloadByCue[item.cueId].progress}%`] })] }), item.cueId != null && (0, jsx_runtime_1.jsx)("button", { className: `cue-auto-advance ${item.autoAdvanceSeconds ? 'enabled' : ''}`, title: item.autoAdvanceSeconds ? `Take the next cue live ${item.autoAdvanceSeconds} seconds after this cue goes live` : 'Set a cue-specific autoplay delay', onClick: (event) => { event.stopPropagation(); onSetCueAutoAdvance(item.cueId, item.autoAdvanceSeconds || 0); }, children: item.autoAdvanceSeconds ? `AUTO · ${item.autoAdvanceSeconds}s` : 'AUTO · OFF' }), index === 0 ? (0, jsx_runtime_1.jsx)(ui_1.StatusBadge, { tone: "success", children: "CURRENT" }) : null] }, item.id))) : ((0, jsx_runtime_1.jsxs)("div", { className: "empty-schedule", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "queue", size: 24 }), (0, jsx_runtime_1.jsx)("strong", { children: "No service items yet" }), (0, jsx_runtime_1.jsx)("span", { children: "Add the first item to build today's running order." })] })) }), (0, jsx_runtime_1.jsxs)("div", { className: "schedule-add-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button full schedule-add-button", onClick: onQueueSong, children: "Queue selected song" }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button full schedule-add-button", onClick: onAddScheduleItem, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "plus", size: 15 }), " Add service item"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "schedule-footer-note", children: [(0, jsx_runtime_1.jsx)("span", { className: "connected-dot" }), " Drag to reorder \u00B7 Double-click a slide to send it live \u00B7 Cue autoplay runs only while live and pauses with presentation"] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "console-stage", children: [(0, jsx_runtime_1.jsxs)("div", { className: "console-stage-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "LIVE PRODUCTION" }), (0, jsx_runtime_1.jsx)("h1", { children: "Presentation console" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "console-heading-right", children: [(0, jsx_runtime_1.jsx)("div", { className: "console-tabs", role: "group", "aria-label": "Focus a console monitor", onKeyDown: handleConsoleTabKeys, children: CONSOLE_TABS.map(({ key, label }) => ((0, jsx_runtime_1.jsx)("button", { id: `console-tab-${key}`, "aria-pressed": consoleTab === key, "aria-controls": key === 'stage' ? 'console-output-matrix' : `monitor-${key}`, className: `console-tab ${consoleTab === key ? 'active' : ''}`, onClick: () => focusConsoleTab(key), children: label }, key))) }), (0, jsx_runtime_1.jsxs)("div", { className: "stage-heading-meta", children: [(0, jsx_runtime_1.jsxs)("span", { children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "monitor", size: 14 }), " Output 1 \u00B7 ", output1?.resolution || '1920x1080', " \u00B7 ", formatType(output1?.role || 'extended')] }), (0, jsx_runtime_1.jsxs)("span", { children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "clock", size: 14 }), " Ready"] })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "monitor-grid", children: [(0, jsx_runtime_1.jsxs)(ui_1.Panel, { id: "monitor-preview", className: `monitor preview-monitor ${consoleTab === 'preview' ? 'monitor-focused' : ''}`, children: [(0, jsx_runtime_1.jsxs)("div", { className: "monitor-header", children: [(0, jsx_runtime_1.jsxs)("div", { className: "monitor-label-group", children: [(0, jsx_runtime_1.jsx)("span", { className: "monitor-status-dot preview" }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Preview" }), (0, jsx_runtime_1.jsx)("small", { children: "Next on air" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "monitor-actions", children: [(0, jsx_runtime_1.jsxs)("span", { className: "monitor-output-label", children: ["OUTPUT 1 \u00B7 ", formatType(output1?.role || 'extended')] }), (0, jsx_runtime_1.jsxs)("button", { className: "text-button", onClick: onGoToEditor, children: ["Edit ", (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "external", size: 13 })] })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "slide-frame", style: previewStyle, children: [(!previewScene || previewScene.title !== currentSlide) && (0, jsx_runtime_1.jsx)("div", { className: "slide-overlay" }), (0, jsx_runtime_1.jsx)("span", { className: "frame-badge preview-badge", children: "PREVIEW" }), (!previewScene || previewScene.title !== currentSlide) && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(OutputView_1.PresentationBackground, { source: theme.backgroundImage, type: theme.backgroundType, gradient: theme.gradient, opacity: theme.opacity, blur: theme.blur }), (0, jsx_runtime_1.jsx)(RichText_1.FitText, { value: currentSlide || 'Select a slide to preview', className: "slide-fit", baseFontSize: theme.fontSize, fontFamily: theme.fontFamily || 'Manrope', fontWeight: theme.fontWeight || 700, textAlign: theme.textAlign || 'center', verticalAlign: theme.verticalAlign || 'center', textBoxWidth: theme.textBoxWidth ?? 90, textBoxHeight: theme.textBoxHeight ?? 70, textBoxX: theme.textBoxX, textBoxY: theme.textBoxY, style: { color: theme.color, position: 'absolute', inset: 0, zIndex: 2 }, "aria-label": "Preview slide content" })] }), previewScene && previewScene.title === currentSlide && (0, jsx_runtime_1.jsx)(OutputView_1.SceneRenderer, { scene: previewScene, look: looks[1], showSafeAreaGuide: true }, `${previewScene.id ?? 'draft'}-${previewScene.cueId ?? ''}`)] }), arrangement.length > 0 && (0, jsx_runtime_1.jsxs)("div", { className: "arrangement-strip", children: [(0, jsx_runtime_1.jsx)("span", { children: "CUE SLIDES" }), arrangement.flatMap((section, index) => {
                                                const slides = section.slides?.length ? section.slides : [null];
                                                return slides.map((slide, slideIndex) => {
                                                    const isActive = slide ? previewScene?.id === slide.id : currentSlide === section.text;
                                                    const label = slides.length > 1 ? `${section.type} · ${slideIndex + 1}/${slides.length}` : section.type;
                                                    return (0, jsx_runtime_1.jsx)("button", { className: `arrangement-chip ${isActive ? 'active' : ''}`, onClick: () => onArrangementSectionSelect(section, slide?.id), children: label }, `${section.id ?? index}-${slide?.id ?? 'text'}-${slideIndex}`);
                                                });
                                            })] }), (0, jsx_runtime_1.jsxs)("details", { className: "quick-edit-panel", children: [(0, jsx_runtime_1.jsxs)("summary", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Quick edit preview" }), (0, jsx_runtime_1.jsx)("span", { children: quickEditAvailable ? 'Edit text, media sources, timer labels or the slide title' : 'This slide has no editable elements' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "quick-edit-content", children: [activePreviewScene && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field quick-edit-target", children: [(0, jsx_runtime_1.jsx)("span", { children: "Editable field" }), (0, jsx_runtime_1.jsx)("select", { "aria-label": "Quick edit text element", value: selectedQuickEditTarget?.key || '', onChange: (event) => { const target = quickEditTargets.find((item) => item.key === event.target.value); setQuickEditTargetKey(event.target.value); setQuickEditDraft(target?.kind === 'text' ? (0, RichText_1.richTextToPlainText)(target.text) : target?.text || ''); }, children: quickEditTargets.map((target) => (0, jsx_runtime_1.jsx)("option", { value: target.key, children: target.label }, target.key)) })] }), (0, jsx_runtime_1.jsx)("textarea", { "aria-label": "Quick edit preview text", rows: 3, maxLength: 5000, value: quickEditDraft, disabled: !quickEditAvailable, onChange: (event) => setQuickEditDraft(event.target.value) }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("small", { children: "Plain text edit \u00B7 existing styling is retained; sources accept a file path or URL" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !quickEditAvailable || (!activePreviewScene && !quickEditDraft.trim()) || quickEditDraft === quickEditSource, onClick: () => onQuickEdit(quickEditDraft, activePreviewScene ? selectedQuickEditTarget?.key : undefined), children: "Apply to Preview" })] })] })] })] }), (0, jsx_runtime_1.jsxs)(ui_1.Panel, { id: "monitor-live", className: `monitor live ${isOnAir ? 'is-on-air' : ''} ${consoleTab === 'live' ? 'monitor-focused' : ''}`, children: [(0, jsx_runtime_1.jsxs)("div", { className: "monitor-header", children: [(0, jsx_runtime_1.jsxs)("div", { className: "monitor-label-group", children: [(0, jsx_runtime_1.jsx)("span", { className: "monitor-status-dot live" }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: "Live Output" }), (0, jsx_runtime_1.jsx)("small", { children: "What the room sees" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "monitor-actions", children: [isOnAir && (0, jsx_runtime_1.jsx)("span", { className: "live-running-timer", "aria-label": "Live elapsed time", children: formatElapsed(liveElapsed) }), (0, jsx_runtime_1.jsxs)("span", { className: "monitor-output-label", children: ["OUTPUT 2 \u00B7 ", formatType(output2?.role || 'extended')] }), (0, jsx_runtime_1.jsx)(ui_1.StatusBadge, { tone: "live", children: isOnAir ? 'ON AIR' : 'STANDBY' })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "slide-frame", style: previewStyle, children: [(!liveScene || liveScene.title !== liveSlide) && (0, jsx_runtime_1.jsx)("div", { className: "slide-overlay live" }), (0, jsx_runtime_1.jsx)("span", { className: "frame-badge live-badge", children: isOnAir ? 'LIVE' : 'STANDBY' }), (!liveScene || liveScene.title !== liveSlide) && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)(OutputView_1.PresentationBackground, { source: theme.backgroundImage, type: theme.backgroundType, gradient: theme.gradient, opacity: theme.opacity, blur: theme.blur }), (0, jsx_runtime_1.jsx)(RichText_1.FitText, { value: liveSlide || 'Nothing live yet', className: "slide-fit", baseFontSize: theme.fontSize, fontFamily: theme.fontFamily || 'Manrope', fontWeight: theme.fontWeight || 700, textAlign: theme.textAlign || 'center', verticalAlign: theme.verticalAlign || 'center', textBoxWidth: theme.textBoxWidth ?? 90, textBoxHeight: theme.textBoxHeight ?? 70, textBoxX: theme.textBoxX, textBoxY: theme.textBoxY, style: { color: theme.color, position: 'absolute', inset: 0, zIndex: 2 }, "aria-label": "Live slide content" })] }), liveScene && liveScene.title === liveSlide && (0, jsx_runtime_1.jsx)(OutputView_1.SceneRenderer, { scene: liveScene, look: looks[2] }, `${liveScene.id ?? 'draft'}-${liveScene.cueId ?? ''}`), isOnAir && liveHasVideo && ((0, jsx_runtime_1.jsxs)("div", { className: "media-transport-overlay", role: "group", "aria-label": "Live media transport", children: [(0, jsx_runtime_1.jsx)("button", { onClick: () => sendMediaAction('play'), title: "Play", children: "\u25B6" }), (0, jsx_runtime_1.jsx)("button", { onClick: () => sendMediaAction('pause'), title: "Pause", children: "\u275A\u275A" }), (0, jsx_runtime_1.jsx)("button", { onClick: () => sendMediaAction('stop'), title: "Stop", children: "\u25A0" }), (0, jsx_runtime_1.jsx)("button", { onClick: () => sendMediaAction('seek', 0), title: "Restart", children: "\u27F2" })] }))] })] })] }), (0, jsx_runtime_1.jsxs)(ui_1.Panel, { className: "queue-panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "queue-panel-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "UP NEXT" }), (0, jsx_runtime_1.jsx)("h2", { children: "Next in Queue" })] }), (0, jsx_runtime_1.jsx)("span", { className: "queue-hint", children: "Select a card to load it into Preview" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "queue-cards", children: [queueFallback.map((item, index) => ((0, jsx_runtime_1.jsxs)("button", { className: `queue-card ${index === 0 ? 'active' : ''}`, onClick: () => onScheduleItemClick(item.content, item.cueId), children: [(0, jsx_runtime_1.jsx)("span", { className: "queue-card-number", children: index + 1 }), (0, jsx_runtime_1.jsxs)("span", { className: "queue-card-copy", children: [(0, jsx_runtime_1.jsx)("strong", { children: formatType(item.type) }), (0, jsx_runtime_1.jsx)("small", { children: (0, RichText_1.richTextToPlainText)(item.content || 'Empty slide') })] }), index === 0 ? (0, jsx_runtime_1.jsxs)("span", { className: "queue-selected", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "check", size: 13 }), " SELECTED"] }) : (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "chevron", size: 15, className: "queue-card-chevron" })] }, item.id))), !queueFallback.length && (0, jsx_runtime_1.jsx)("div", { className: "queue-empty", children: "The queue will appear here as you add service items." })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "live-control-bar", children: [(0, jsx_runtime_1.jsxs)("div", { className: "live-control-heading", children: [(0, jsx_runtime_1.jsx)("span", { className: `control-state-dot ${isOnAir ? 'live' : ''}` }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { children: presentationPaused ? 'Presentation paused' : isOnAir ? 'Live session active' : 'Ready to present' }), (0, jsx_runtime_1.jsx)("small", { children: "Operator controls" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "live-control-actions", children: [(0, jsx_runtime_1.jsxs)("button", { className: "control-button go-live", onClick: onGoLive, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 15 }), " Go Live"] }), (0, jsx_runtime_1.jsxs)("button", { className: "control-button", onClick: onClear, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "clear", size: 15 }), " Clear"] }), (0, jsx_runtime_1.jsxs)("button", { className: "control-button", onClick: onLogo, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "logo", size: 15 }), " Logo"] }), (0, jsx_runtime_1.jsxs)("button", { className: "control-button", onClick: onBlack, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "black", size: 15 }), " Black Screen"] }), (0, jsx_runtime_1.jsx)("button", { className: "control-button", onClick: onFadeToBlack, children: "Fade to Black" }), (0, jsx_runtime_1.jsxs)("button", { className: `control-button ${presentationPaused ? 'selected' : ''}`, onClick: onTogglePause, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "pause", size: 15 }), " ", presentationPaused ? 'Resume' : 'Pause'] }), (0, jsx_runtime_1.jsx)("button", { className: "control-button", onClick: onStageMessage, children: "Stage Message" }), (0, jsx_runtime_1.jsxs)("button", { className: "control-button", onClick: onStartStageTimer, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "clock", size: 15 }), " Timer"] }), (0, jsx_runtime_1.jsx)("button", { className: "control-button", onClick: onStopStageTimer, children: "Stop Timer" }), (0, jsx_runtime_1.jsxs)("button", { className: "control-button end-live", onClick: onEndLive, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "stop", size: 15 }), " End Live"] })] })] }), (0, jsx_runtime_1.jsx)(ui_1.Panel, { className: "production-overlay-panel", children: (0, jsx_runtime_1.jsxs)("details", { children: [(0, jsx_runtime_1.jsxs)("summary", { children: ["Announcements & production overlays ", (0, jsx_runtime_1.jsx)("span", { children: "Text and image overlays \u00B7 output Looks control visibility" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-editor", children: [[
                                            ['announcementText', 'Announcement banner', 'Short message shown at the top of audience outputs.'],
                                            ['propsText', 'Props overlay', 'Compact operator cue or speaker/segment label.'],
                                            ['lowerThirdText', 'Lower third', 'Name, title, or short identification along the bottom.'],
                                            ['alertText', 'Alert', 'High visibility message for audience outputs.'],
                                        ].map(([kind, label, hint]) => (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-field", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: label }), (0, jsx_runtime_1.jsx)("textarea", { rows: 2, maxLength: 500, value: overlayDrafts[kind], onChange: (event) => setOverlayDrafts((current) => ({ ...current, [kind]: event.target.value })), placeholder: hint })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !overlayDrafts[kind].trim(), onClick: () => { onPublishOverlay(kind, overlayDrafts[kind]); setOverlayDrafts((current) => ({ ...current, [kind]: current[kind].trim() })); }, children: "Publish" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: !productionOverlays[kind], onClick: () => { onPublishOverlay(kind, ''); setOverlayDrafts((current) => ({ ...current, [kind]: '' })); }, children: "Clear" })] })] }, kind)), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-field production-overlay-media-field", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Announcement image" }), (0, jsx_runtime_1.jsxs)("select", { value: announcementImageDraft, onChange: (event) => setAnnouncementImageDraft(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "No image" }), announcementImageDraft && !mediaAssets.some((asset) => asset.path === announcementImageDraft) && (0, jsx_runtime_1.jsx)("option", { value: announcementImageDraft, children: "Current image \u00B7 not in Media Library" }), mediaAssets.filter((asset) => asset.type === 'image').map((asset) => (0, jsx_runtime_1.jsx)("option", { value: asset.path, children: asset.name || (0, presentation_1.presentationAssetName)(asset.path) }, asset.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !announcementImageDraft || announcementImageDraft === productionOverlays.announcementImagePath, onClick: () => onPublishOverlay('announcementImagePath', announcementImageDraft), children: "Publish" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: !productionOverlays.announcementImagePath, onClick: () => { setAnnouncementImageDraft(''); onPublishOverlay('announcementImagePath', ''); }, children: "Clear" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-field production-overlay-media-field", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Props image" }), (0, jsx_runtime_1.jsxs)("select", { value: propsImageDraft, onChange: (event) => setPropsImageDraft(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "No image" }), propsImageDraft && !mediaAssets.some((asset) => asset.path === propsImageDraft) && (0, jsx_runtime_1.jsx)("option", { value: propsImageDraft, children: "Current image \u00B7 not in Media Library" }), mediaAssets.filter((asset) => asset.type === 'image').map((asset) => (0, jsx_runtime_1.jsx)("option", { value: asset.path, children: asset.name || (0, presentation_1.presentationAssetName)(asset.path) }, asset.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !propsImageDraft || propsImageDraft === productionOverlays.propsImagePath, onClick: () => onPublishOverlay('propsImagePath', propsImageDraft), children: "Publish" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: !productionOverlays.propsImagePath, onClick: () => { setPropsImageDraft(''); onPublishOverlay('propsImagePath', ''); }, children: "Clear" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-field production-overlay-media-field", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Alert image" }), (0, jsx_runtime_1.jsxs)("select", { value: alertImageDraft, onChange: (event) => setAlertImageDraft(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "No image" }), alertImageDraft && !mediaAssets.some((asset) => asset.path === alertImageDraft) && (0, jsx_runtime_1.jsx)("option", { value: alertImageDraft, children: "Current image \u00B7 not in Media Library" }), mediaAssets.filter((asset) => asset.type === 'image').map((asset) => (0, jsx_runtime_1.jsx)("option", { value: asset.path, children: asset.name || (0, presentation_1.presentationAssetName)(asset.path) }, asset.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !alertImageDraft || alertImageDraft === productionOverlays.alertImagePath, onClick: () => onPublishOverlay('alertImagePath', alertImageDraft), children: "Publish" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: !productionOverlays.alertImagePath, onClick: () => { setAlertImageDraft(''); onPublishOverlay('alertImagePath', ''); }, children: "Clear" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-field production-overlay-media-field", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Lower-third image" }), (0, jsx_runtime_1.jsxs)("select", { value: lowerThirdImageDraft, onChange: (event) => setLowerThirdImageDraft(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "No image" }), lowerThirdImageDraft && !mediaAssets.some((asset) => asset.path === lowerThirdImageDraft) && (0, jsx_runtime_1.jsx)("option", { value: lowerThirdImageDraft, children: "Current image \u00B7 not in Media Library" }), mediaAssets.filter((asset) => asset.type === 'image').map((asset) => (0, jsx_runtime_1.jsx)("option", { value: asset.path, children: asset.name || (0, presentation_1.presentationAssetName)(asset.path) }, asset.id))] })] }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !lowerThirdImageDraft || lowerThirdImageDraft === productionOverlays.lowerThirdImagePath, onClick: () => onPublishOverlay('lowerThirdImagePath', lowerThirdImageDraft), children: "Publish" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: !productionOverlays.lowerThirdImagePath, onClick: () => { setLowerThirdImageDraft(''); onPublishOverlay('lowerThirdImagePath', ''); }, children: "Clear" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "production-overlay-footer", children: [(0, jsx_runtime_1.jsx)("small", { children: "Enable the matching Announcements, Props, Lower Thirds, or Alerts layer in each audience output Look." }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger-ghost", disabled: Object.values(productionOverlays).every((value) => !value), onClick: () => { setOverlayDrafts(presentation_1.DEFAULT_PRODUCTION_OVERLAYS); onClearProductionOverlays(); }, children: "Clear all overlays" })] })] })] }) }), (0, jsx_runtime_1.jsxs)(ui_1.Panel, { id: "console-output-matrix", className: "output-preview-panel", style: { minHeight: paneSizes.consoleBottom }, children: [(0, jsx_runtime_1.jsx)(ui_1.SectionHeader, { title: "Output Preview Matrix", meta: "Secondary windows" }), (0, jsx_runtime_1.jsxs)("div", { className: "output-preview-grid", children: [[...new Set([...OUTPUT_IDS, ...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => item.id)])].sort((a, b) => a - b).map((id) => {
                                        const state = outputStates[id] || {};
                                        const outputConfig = outputConfigs.find((output) => output.id === id);
                                        const outputWindow = outputWindowList.find((output) => output.id === id);
                                        const connected = Boolean(outputWindow);
                                        const healthStatus = outputWindow?.health?.status || (connected ? 'ready' : 'offline');
                                        const healthLabel = { loading: 'Starting', ready: 'Ready', unresponsive: 'Stalled', crashed: 'Crashed', 'load-error': 'Load error', offline: 'Unavailable' }[healthStatus] || healthStatus;
                                        const healthTone = healthStatus === 'ready' ? 'online' : healthStatus === 'loading' ? 'starting' : healthStatus === 'offline' ? 'offline' : 'warning';
                                        const lastStateUpdateAt = outputWindow?.health?.lastStateUpdateAt;
                                        const lastStateAge = lastStateUpdateAt ? Math.max(0, Math.floor((healthNow - lastStateUpdateAt) / 1000)) : null;
                                        const stateSyncLabel = lastStateAge === null ? 'No state update yet' : `State sent ${lastStateAge < 2 ? 'just now' : `${lastStateAge}s ago`}`;
                                        const performance = outputWindow?.health?.performance;
                                        const performanceLabel = performance
                                            ? `Render ${performance.framesPerSecond ?? '—'} FPS${performance.renderLatencyMs == null ? '' : ` · ${Math.round(performance.renderLatencyMs)} ms latency`}`
                                            : 'Measuring output performance…';
                                        const isStageOutput = (0, outputRoles_1.isStageOutputRole)(outputConfig?.role);
                                        const isLocked = lockedOutputIds.includes(id);
                                        const label = state.mode === 'black'
                                            ? 'BLACK'
                                            : state.mode === 'logo'
                                                ? 'Church Logo'
                                                : state.slideTitle || 'Idle';
                                        return ((0, jsx_runtime_1.jsxs)("div", { className: "output-tile", children: [(0, jsx_runtime_1.jsxs)("div", { className: "output-tile-heading", children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Output ", id] }), (0, jsx_runtime_1.jsxs)("span", { className: "output-tile-heading-status", children: [isLocked && (0, jsx_runtime_1.jsx)("span", { className: "output-lock-badge", children: "LOCKED" }), (0, jsx_runtime_1.jsxs)("span", { className: `output-tile-status ${healthTone}`, title: outputWindow?.health?.lastError || undefined, children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${healthTone}` }), " ", healthLabel] })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "output-tile-scene", children: isStageOutput
                                                        ? (0, jsx_runtime_1.jsx)(StageOutputTile, { state: state })
                                                        : state.scene ? (0, jsx_runtime_1.jsx)(OutputView_1.SceneRenderer, { scene: state.scene, mode: state.mode, look: state.look || looks[id] }) : (0, jsx_runtime_1.jsx)("span", { children: label }) }), (0, jsx_runtime_1.jsxs)("small", { className: "output-tile-meta", children: [outputConfig?.resolution || '1920x1080', " \u00B7 ", formatType(outputConfig?.role || 'extended')] }), (0, jsx_runtime_1.jsx)("small", { className: "output-tile-health-meta", title: outputWindow?.health?.lastError || undefined, children: connected ? `${stateSyncLabel} · ${performanceLabel}` : 'Output window is closed' }), (0, jsx_runtime_1.jsxs)("div", { className: "toolbar-inline output-tile-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: `soft-button output-lock-button ${isLocked ? 'locked' : ''}`, "aria-pressed": isLocked, onClick: () => onToggleOutputLock(id), children: isLocked ? 'Unlock' : 'Lock' }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => window?.worship?.outputs?.windowControl?.(id, 'show'), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "eye", size: 13 }), " Show"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => window?.worship?.outputs?.windowControl?.(id, 'toggle-fullscreen'), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "external", size: 13 }), " Full View"] })] })] }, id));
                                    }), (0, jsx_runtime_1.jsx)(CameraInputTile, { outputIds: [...new Set([...OUTPUT_IDS, ...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => item.id)])].sort((a, b) => a - b) })] })] })] })] }));
};
exports.ConsoleWorkspace = ConsoleWorkspace;
