"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SceneDesigner = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const presentations_1 = require("../services/presentations");
const presentation_1 = require("../../../shared/presentation");
const OutputView_1 = require("./OutputView");
const browserMedia_1 = require("../services/browserMedia");
const browserScenes_1 = require("../services/browserScenes");
const browserOutput_1 = require("../services/browserOutput");
const RichText_1 = require("./RichText");
const ui_1 = require("./ui");
const slideImports_1 = require("../services/slideImports");
const templateRepair_1 = require("../../../shared/templateRepair");
const DEFAULT_CANVAS = { width: 1920, height: 1080 };
const ELEMENT_TYPES = [
    { type: 'text', label: 'Text' },
    { type: 'scripture', label: 'Scripture' },
    { type: 'image', label: 'Image' },
    { type: 'video', label: 'Video' },
    { type: 'shape', label: 'Shape' },
    { type: 'timer', label: 'Timer' },
    { type: 'audio', label: 'Audio' },
    { type: 'overlay', label: 'Overlay' },
];
const blankScene = (projectId, cueId) => ({
    version: 1,
    projectId,
    cueId,
    title: 'New Slide',
    canvas: { ...DEFAULT_CANVAS },
    theme: { bg: '#101a2b', color: '#ffffff' },
    layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [] }],
});
const readText = (element) => String(element.content.text || '');
const readString = (element, key, fallback = '') => String(element.content[key] ?? fallback);
const readNumber = (element, key, fallback) => Number(element.content[key] ?? fallback);
const isGenericSceneTitle = (title) => !title.trim() || /^(?:untitled|new\s+slide|slide)(?:\s+\d+)?$/i.test(title.trim());
const sceneAutoLabel = (scene) => {
    const visibleElements = scene.layers.flatMap((layer) => layer.visible ? layer.elements.filter((element) => element.visible) : []);
    const textElement = visibleElements.find((element) => (element.type === 'text' || element.type === 'scripture') && !/reference/i.test(element.name || '') && readText(element).trim())
        || visibleElements.find((element) => (element.type === 'text' || element.type === 'scripture') && readText(element).trim());
    let candidate = textElement
        ? (0, RichText_1.richTextToPlainText)(readText(textElement)).split(/\r?\n/).map((line) => line.trim()).find(Boolean) || ''
        : '';
    if (!candidate) {
        const mediaElement = visibleElements.find((element) => element.type === 'image' || element.type === 'video');
        if (mediaElement) {
            const source = readString(mediaElement, 'src');
            const elementName = mediaElement.name?.trim() || '';
            candidate = (0, presentation_1.presentationAssetName)(source).replace(/\.[^.]+$/, '') || (/^(image|video)$/i.test(elementName) ? '' : elementName);
        }
    }
    const normalized = candidate.replace(/\s+/g, ' ').trim();
    const characters = Array.from(normalized);
    return characters.length > 56 ? `${characters.slice(0, 55).join('').trimEnd()}…` : normalized;
};
const readEffectValue = (element, key, fallback, minimum, maximum) => {
    const value = readNumber(element, key, fallback);
    return Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback;
};
const shapeFillMode = (element) => {
    const configured = readString(element, 'fillType');
    if (['solid', 'linear', 'radial', 'image', 'custom'].includes(configured))
        return configured;
    return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(readString(element, 'fill', '#536dfe')) ? 'solid' : 'custom';
};
const shapeFillHex = (element, key, fallback) => {
    const legacyFill = key === 'fillColor' ? readString(element, 'fill', fallback) : fallback;
    const value = readString(element, key, legacyFill);
    return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : fallback;
};
const SceneDesigner = ({ projectId, cues, onPreview, onSendLive }) => {
    const browserDrafts = !projectId && !window.worship;
    const [scenes, setScenes] = react_1.default.useState([]);
    const [templates, setTemplates] = react_1.default.useState([]);
    const [scene, setScene] = react_1.default.useState(null);
    const [selectedSceneId, setSelectedSceneId] = react_1.default.useState(null);
    const [selectedElementId, setSelectedElementId] = react_1.default.useState(null);
    const [selectedElementIds, setSelectedElementIds] = react_1.default.useState([]);
    const [selectedLayerIndex, setSelectedLayerIndex] = react_1.default.useState(0);
    const [selectedCueId, setSelectedCueId] = react_1.default.useState(cues[0]?.id ?? null);
    const [dragSession, setDragSession] = react_1.default.useState(null);
    const [undoStack, setUndoStack] = react_1.default.useState([]);
    const [redoStack, setRedoStack] = react_1.default.useState([]);
    const [projectHistory, setProjectHistory] = react_1.default.useState({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
    const [busy, setBusy] = react_1.default.useState(false);
    const [status, setStatus] = react_1.default.useState('');
    const [templateUpdateReview, setTemplateUpdateReview] = react_1.default.useState(null);
    const canvasRef = react_1.default.useRef(null);
    const importRef = react_1.default.useRef(null);
    const sceneRef = react_1.default.useRef(null);
    const persistedSceneJson = react_1.default.useRef(null);
    const selectedElement = scene?.layers[selectedLayerIndex]?.elements.find((element) => element.id === selectedElementId) || null;
    const hasUnsavedSceneChanges = Boolean(scene && selectedSceneId != null && persistedSceneJson.current !== JSON.stringify(scene));
    const replaceScene = (next) => {
        sceneRef.current = next;
        setScene(next);
    };
    const refreshScenes = react_1.default.useCallback(async () => {
        if (!projectId && !browserDrafts) {
            setScenes([]);
            setProjectHistory({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
            persistedSceneJson.current = null;
            replaceScene(null);
            setSelectedSceneId(null);
            setUndoStack([]);
            setRedoStack([]);
            return;
        }
        if (browserDrafts) {
            try {
                setScenes(await browserScenes_1.browserScenes.list());
            }
            catch (error) {
                setStatus(String(error));
            }
            return;
        }
        try {
            const [rows, templateRows, history] = await Promise.all([presentations_1.presentationService.listScenes(projectId), presentations_1.presentationService.listTemplates(projectId), presentations_1.presentationService.getHistoryStatus(projectId)]);
            setScenes(rows);
            setTemplates(templateRows);
            setProjectHistory(history);
        }
        catch (error) {
            setStatus(String(error));
        }
    }, [projectId, browserDrafts]);
    react_1.default.useEffect(() => {
        replaceScene(null);
        persistedSceneJson.current = null;
        setUndoStack([]);
        setRedoStack([]);
        setSelectedSceneId(null);
        setSelectedElementId(null);
        setSelectedCueId(cues[0]?.id ?? null);
        void refreshScenes();
    }, [projectId, refreshScenes]);
    react_1.default.useEffect(() => {
        if (selectedSceneId == null)
            return;
        if (sceneRef.current?.id === selectedSceneId && persistedSceneJson.current === JSON.stringify(sceneRef.current))
            return;
        let cancelled = false;
        const request = browserDrafts ? browserScenes_1.browserScenes.get(selectedSceneId) : presentations_1.presentationService.getScene(selectedSceneId);
        request.then((loaded) => {
            if (cancelled)
                return;
            replaceScene(loaded);
            persistedSceneJson.current = JSON.stringify(loaded);
            setUndoStack([]);
            setRedoStack([]);
            setSelectedCueId(loaded.cueId ?? null);
            setSelectedLayerIndex(0);
            setSelectedElementId(null);
            setSelectedElementIds([]);
            setStatus('Scene loaded');
        }).catch((error) => setStatus(String(error)));
        return () => { cancelled = true; };
    }, [selectedSceneId, browserDrafts]);
    const updateScene = (update, recordHistory = true) => {
        const currentScene = sceneRef.current;
        if (!currentScene)
            return;
        const next = update(currentScene);
        if (next === currentScene)
            return;
        if (recordHistory) {
            setUndoStack((current) => [...current, currentScene].slice(-50));
            setRedoStack([]);
        }
        replaceScene(next);
    };
    const undoScene = () => {
        const currentScene = sceneRef.current;
        if (!currentScene || !undoStack.length)
            return;
        setRedoStack((current) => [...current, currentScene].slice(-50));
        replaceScene(undoStack[undoStack.length - 1]);
        setUndoStack((current) => current.slice(0, -1));
    };
    const redoScene = () => {
        const currentScene = sceneRef.current;
        if (!currentScene || !redoStack.length)
            return;
        setUndoStack((current) => [...current, currentScene].slice(-50));
        replaceScene(redoStack[redoStack.length - 1]);
        setRedoStack((current) => current.slice(0, -1));
    };
    const applyProjectHistory = async (direction) => {
        if (!projectId || busy)
            return;
        const label = direction === 'undo' ? projectHistory.undoLabel : projectHistory.redoLabel;
        setBusy(true);
        try {
            const history = direction === 'undo'
                ? await presentations_1.presentationService.undoProject(projectId)
                : await presentations_1.presentationService.redoProject(projectId);
            setProjectHistory(history);
            await refreshScenes();
            if (selectedSceneId != null) {
                try {
                    const restored = await presentations_1.presentationService.getScene(selectedSceneId);
                    replaceScene(restored);
                    persistedSceneJson.current = JSON.stringify(restored);
                    setSelectedCueId(restored.cueId ?? null);
                }
                catch {
                    replaceScene(null);
                    persistedSceneJson.current = null;
                }
            }
            setUndoStack([]);
            setRedoStack([]);
            setStatus(`${direction === 'undo' ? 'Undid' : 'Redid'} saved change${label ? `: ${label}` : ''}`);
        }
        catch (error) {
            setStatus(`Project ${direction} failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const importSlideFile = async (file) => {
        if (!file || (!projectId && !browserDrafts))
            return;
        setBusy(true);
        try {
            const result = await (0, slideImports_1.importSlides)(file, projectId || 0);
            if (!result.scenes.length)
                throw new Error(result.warnings.join(" ") || "No slides could be imported.");
            let saved = [];
            const existingOrder = selectedCueId == null ? 0 : scenes.filter((item) => item.cueId === selectedCueId).reduce((maximum, item) => Math.max(maximum, item.order || 0), 0);
            if (browserDrafts) {
                for (const imported of result.scenes)
                    saved.push(await browserScenes_1.browserScenes.save(imported));
            }
            else
                saved = await presentations_1.presentationService.saveSceneSet(result.scenes.map((imported, index) => ({ ...imported, cueId: selectedCueId, metadata: { ...imported.metadata, generatedSlideOrder: existingOrder + index + 1 } })));
            await refreshScenes();
            if (saved[0]) {
                replaceScene(saved[0]);
                persistedSceneJson.current = JSON.stringify(saved[0]);
                setSelectedSceneId(saved[0].id || null);
                setSelectedLayerIndex(0);
                setSelectedElementId(null);
                setSelectedElementIds([]);
            }
            setStatus(`Imported ${saved.length} slide${saved.length === 1 ? '' : 's'}.${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`);
        }
        catch (error) {
            setStatus(`Slide import failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
            if (importRef.current)
                importRef.current.value = '';
        }
    };
    const finishElementGesture = () => {
        const currentScene = sceneRef.current;
        if (dragSession && currentScene && currentScene !== dragSession.before) {
            setUndoStack((current) => [...current, dragSession.before].slice(-50));
            setRedoStack([]);
        }
        setDragSession(null);
    };
    const cancelElementGesture = () => {
        if (dragSession && sceneRef.current !== dragSession.before)
            replaceScene(dragSession.before);
        setDragSession(null);
    };
    react_1.default.useEffect(() => {
        const handleUndoKeys = (event) => {
            const target = event.target;
            if (target?.matches('input, textarea, select, [contenteditable="true"]'))
                return;
            if (!(event.ctrlKey || event.metaKey))
                return;
            if (event.key.toLowerCase() === 'z') {
                event.preventDefault();
                if (event.shiftKey)
                    redoScene();
                else
                    undoScene();
            }
            else if (event.key.toLowerCase() === 'y') {
                event.preventDefault();
                redoScene();
            }
        };
        window.addEventListener('keydown', handleUndoKeys);
        return () => window.removeEventListener('keydown', handleUndoKeys);
    }, [scene, undoStack, redoStack]);
    const updateElement = (elementId, patch) => {
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
                ...layer,
                elements: layer.elements.map((element) => element.id === elementId ? { ...element, ...patch } : element),
            }),
        }));
    };
    const updateElementContent = (elementId, key, value) => {
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
                ...layer,
                elements: layer.elements.map((element) => element.id === elementId
                    ? { ...element, content: { ...element.content, [key]: value } }
                    : element),
            }),
        }));
    };
    const updateElementContents = (elementId, patch) => {
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
                ...layer,
                elements: layer.elements.map((element) => element.id === elementId
                    ? { ...element, content: { ...element.content, ...patch } }
                    : element),
            }),
        }));
    };
    const updateLayer = (index, patch) => {
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, i) => i === index ? { ...layer, ...patch } : layer) }));
    };
    const moveLayer = (from, to) => {
        if (!scene || to < 0 || to >= scene.layers.length)
            return;
        updateScene((current) => {
            const layers = current.layers.slice();
            const [moved] = layers.splice(from, 1);
            layers.splice(to, 0, moved);
            return { ...current, layers };
        });
        setSelectedLayerIndex(to);
    };
    const selectElement = (element, multi) => {
        if (element.id == null)
            return;
        if (!multi) {
            setSelectedElementIds([element.id]);
            setSelectedElementId(element.id);
            return;
        }
        setSelectedElementIds((current) => {
            const next = current.includes(element.id) ? current.filter((id) => id !== element.id) : [...current, element.id];
            setSelectedElementId(next[next.length - 1] ?? null);
            return next;
        });
    };
    const autoLabelSlide = () => {
        if (!scene)
            return;
        const label = sceneAutoLabel(scene);
        if (!label) {
            setStatus('Add visible text or media before auto-labeling this slide');
            return;
        }
        updateScene((current) => ({ ...current, title: label }));
        setStatus('Slide label generated from its visible content');
    };
    const autoLabelCueSlides = async () => {
        if (!projectId || selectedCueId == null) {
            setStatus('Choose a playlist cue before labeling its slides');
            return;
        }
        const cueId = selectedCueId;
        const activeScene = sceneRef.current;
        const cueScenes = scenes.filter((item) => item.cueId === cueId);
        if (!cueScenes.length && !(activeScene && activeScene.id == null && activeScene.cueId === cueId)) {
            setStatus('No saved slides are linked to this cue');
            return;
        }
        setBusy(true);
        setStatus('Finding untitled slides…');
        try {
            const loadedScenes = await Promise.all(cueScenes.map((item) => activeScene && item.id === activeScene.id ? Promise.resolve(activeScene) : presentations_1.presentationService.getScene(item.id)));
            if (activeScene && activeScene.id == null && activeScene.cueId === cueId)
                loadedScenes.push(activeScene);
            const updates = loadedScenes.flatMap((candidate) => {
                if (!isGenericSceneTitle(candidate.title))
                    return [];
                const title = sceneAutoLabel(candidate);
                return title ? [{ ...candidate, projectId, cueId, title }] : [];
            });
            if (!updates.length) {
                setStatus('No untitled slides with visible text or media found for this cue');
                return;
            }
            if (updates.length > 500) {
                setStatus('This cue has more than 500 untitled slides; narrow the selection before labeling');
                return;
            }
            const savedScenes = await presentations_1.presentationService.saveSceneSet(updates);
            const updatedAt = new Date().toISOString();
            setScenes((current) => {
                const byId = new Map(current.map((item) => [item.id, item]));
                savedScenes.forEach((saved) => {
                    if (saved.id == null)
                        return;
                    byId.set(saved.id, { id: saved.id, projectId, cueId: saved.cueId ?? null, title: saved.title, updatedAt });
                });
                return [...byId.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
            });
            const activeIndex = activeScene?.id == null && activeScene
                ? updates.findIndex((item) => item.id == null && item.cueId === cueId && item.title === sceneAutoLabel(activeScene))
                : -1;
            const savedActive = activeScene?.id != null
                ? savedScenes.find((item) => item.id === activeScene.id)
                : activeIndex >= 0 ? savedScenes[activeIndex] : undefined;
            if (savedActive) {
                replaceScene(savedActive);
                persistedSceneJson.current = JSON.stringify(savedActive);
                setSelectedSceneId(savedActive.id ?? null);
                setUndoStack([]);
                setRedoStack([]);
            }
            setStatus(`Auto-labeled and saved ${savedScenes.length} slide${savedScenes.length === 1 ? '' : 's'} for this cue`);
        }
        catch (error) {
            setStatus(`Could not auto-label cue slides: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const addElement = (type) => {
        if (!scene)
            return;
        const id = Date.now() + Math.floor(Math.random() * 1000);
        const content = type === 'shape'
            ? { text: '', fill: '#536dfe', borderRadius: 24 }
            : type === 'image' || type === 'video'
                ? { src: '', fit: 'cover' }
                : type === 'audio'
                    ? { src: '', controls: true, loop: false }
                    : type === 'timer'
                        ? { text: '05:00', fontSize: 112 }
                        : { text: type === 'scripture' ? 'Add scripture passage' : type === 'overlay' ? 'Overlay text' : 'Edit text', fontSize: 72, color: '#ffffff', fontFamily: 'Manrope', fontWeight: 700, align: 'center' };
        const element = {
            id,
            type,
            name: `${type[0].toUpperCase()}${type.slice(1)}`,
            x: 260 + (scene.layers[selectedLayerIndex]?.elements.length || 0) * 28,
            y: 210 + (scene.layers[selectedLayerIndex]?.elements.length || 0) * 26,
            width: type === 'shape' ? 580 : type === 'audio' ? 180 : type === 'image' || type === 'video' ? 720 : 1280,
            height: type === 'shape' ? 300 : type === 'audio' ? 100 : type === 'image' || type === 'video' ? 405 : 250,
            rotation: 0,
            visible: true,
            locked: false,
            opacity: 1,
            content,
        };
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : { ...layer, elements: [...layer.elements, element] }),
        }));
        setSelectedElementId(id);
        setSelectedElementIds([id]);
    };
    const addLayer = () => {
        if (!scene)
            return;
        updateScene((current) => ({ ...current, layers: [...current.layers, { name: `Layer ${current.layers.length + 1}`, visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [] }] }));
        setSelectedLayerIndex(scene.layers.length);
        setSelectedElementId(null);
        setSelectedElementIds([]);
    };
    const startNewScene = () => {
        if (!projectId && !browserDrafts)
            return;
        replaceScene(blankScene(projectId || 0, selectedCueId));
        persistedSceneJson.current = null;
        setUndoStack([]);
        setRedoStack([]);
        setSelectedSceneId(null);
        setSelectedElementId(null);
        setSelectedElementIds([]);
        setSelectedLayerIndex(0);
        setStatus('Unsaved slide');
    };
    const save = async () => {
        if (!scene || (!projectId && !browserDrafts))
            return;
        setBusy(true);
        try {
            const saved = browserDrafts ? await browserScenes_1.browserScenes.save({ ...scene, projectId: 0, cueId: selectedCueId }) : await presentations_1.presentationService.saveScene({ ...scene, projectId: projectId, cueId: selectedCueId });
            replaceScene(saved);
            persistedSceneJson.current = JSON.stringify(saved);
            setSelectedSceneId(saved.id ?? null);
            await refreshScenes();
            setStatus(browserDrafts ? 'Saved in this browser' : 'Saved');
        }
        catch (error) {
            setStatus(`Save failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const sendLive = async () => {
        if (!scene || (!projectId && !browserDrafts))
            return;
        if (onSendLive) {
            if (onSendLive({ ...scene, projectId: projectId || 0, cueId: selectedCueId }) === false) {
                setStatus('Presentation paused');
                return;
            }
            setStatus('Sent live to outputs');
            return;
        }
        if (browserDrafts) {
            const ids = browserOutput_1.browserOutputs.list().map((item) => item.id);
            (ids.length ? ids : [1, 2]).forEach((id) => browserOutput_1.browserOutputs.setState(id, { scene, slideTitle: scene.title, theme: scene.theme, role: id === 3 ? 'stage' : 'audience' }));
            setStatus('Sent live to browser outputs');
            return;
        }
        setBusy(true);
        try {
            const [windows, outputLooks, outputConfigs, stageLayouts] = await Promise.all([
                window.worship.outputs.list(),
                window.worship.looks?.getAll?.(projectId) || Promise.resolve({}),
                window.worship.outputs.getConfigs?.() || Promise.resolve([]),
                window.worship.stageLayouts?.getAll?.(projectId) || Promise.resolve({}),
            ]);
            const outputIds = (windows || []).map((item) => Number(item.id)).filter(Boolean);
            for (const id of outputIds.length ? outputIds : [1, 2]) {
                const config = outputConfigs.find((item) => item.id === id);
                window.worship.outputs.setState(id, { scene: { ...scene, projectId: projectId, cueId: selectedCueId }, slideTitle: scene.title, theme: scene.theme, role: config?.role || 'audience', look: outputLooks[id], stageLayout: stageLayouts[id] });
            }
            setStatus('Sent live to outputs');
        }
        catch (error) {
            setStatus(`Could not send live: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const moveElement = (event) => {
        if (!scene || !dragSession || !canvasRef.current)
            return;
        const bounds = canvasRef.current.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width * scene.canvas.width;
        const y = (event.clientY - bounds.top) / bounds.height * scene.canvas.height;
        const dx = x - dragSession.startX;
        const dy = y - dragSession.startY;
        if (dx === 0 && dy === 0)
            return;
        const origins = new Map(dragSession.initial.map((element) => [element.id, element]));
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== dragSession.layerIndex ? layer : {
                ...layer,
                elements: layer.elements.map((element) => {
                    const origin = origins.get(element.id);
                    if (!origin)
                        return element;
                    if (dragSession.mode === 'resize' && element.id === selectedElementId) {
                        return { ...element, width: Math.max(20, Math.round(origin.width + dx)), height: Math.max(20, Math.round(origin.height + dy)) };
                    }
                    return dragSession.mode === 'move' ? { ...element, x: Math.max(0, Math.round(origin.x + dx)), y: Math.max(0, Math.round(origin.y + dy)) } : element;
                }),
            }),
        }), false);
    };
    const beginElementGesture = (event, element, mode, layerIndex = selectedLayerIndex) => {
        event.stopPropagation();
        if (!scene || element.id == null)
            return;
        if (selectedElementId !== element.id) {
            setSelectedElementId(element.id);
            setSelectedElementIds([element.id]);
        }
        const layer = scene?.layers[layerIndex];
        if (element.locked || layer?.locked)
            return;
        const targets = mode === 'move' && element.groupId
            ? (layer?.elements || []).filter((item) => item.groupId === element.groupId && !item.locked)
            : [element];
        if (!canvasRef.current)
            return;
        const bounds = canvasRef.current.getBoundingClientRect();
        const startX = (event.clientX - bounds.left) / bounds.width * (scene?.canvas.width || DEFAULT_CANVAS.width);
        const startY = (event.clientY - bounds.top) / bounds.height * (scene?.canvas.height || DEFAULT_CANVAS.height);
        setDragSession({ mode, startX, startY, initial: targets, before: scene, layerIndex });
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };
    const deleteSelectedElement = () => {
        if (!scene || selectedElementId == null)
            return;
        updateScene((current) => ({
            ...current,
            layers: current.layers.map((layer, layerIndex) => layerIndex !== selectedLayerIndex ? layer : {
                ...layer,
                elements: layer.elements.filter((element) => !selectedElementIds.includes(element.id ?? -1)),
            }),
        }));
        setSelectedElementId(null);
        setSelectedElementIds([]);
    };
    const duplicateSelected = () => {
        if (!scene || !selectedElementIds.length)
            return;
        const copies = scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1)).map((element, index) => {
            const content = { ...element.content };
            delete content.templateKey;
            return {
                ...element, id: Date.now() + index + Math.floor(Math.random() * 1000), groupId: null,
                x: element.x + 32, y: element.y + 32, name: `${element.name || element.type} copy`, content,
            };
        });
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: [...layer.elements, ...copies] } : layer) }));
        setSelectedElementIds(copies.map((element) => element.id));
        setSelectedElementId(copies[copies.length - 1]?.id ?? null);
    };
    const groupSelected = () => {
        if (!scene || selectedElementIds.length < 2)
            return;
        const groupId = `group-${Date.now()}`;
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => selectedElementIds.includes(element.id ?? -1) ? { ...element, groupId } : element) } : layer) }));
    };
    const ungroupSelected = () => {
        if (!scene || !selectedElementIds.length)
            return;
        const groupIds = new Set(scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1)).map((element) => element.groupId).filter((id) => Boolean(id)));
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => element.groupId && groupIds.has(element.groupId) ? { ...element, groupId: null } : element) } : layer) }));
    };
    const alignSelected = (alignment) => {
        if (!scene || selectedElementIds.length < 2)
            return;
        const selected = scene.layers[selectedLayerIndex].elements.filter((element) => selectedElementIds.includes(element.id ?? -1));
        const minX = Math.min(...selected.map((element) => element.x));
        const maxX = Math.max(...selected.map((element) => element.x + element.width));
        const minY = Math.min(...selected.map((element) => element.y));
        const maxY = Math.max(...selected.map((element) => element.y + element.height));
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => index === selectedLayerIndex ? { ...layer, elements: layer.elements.map((element) => {
                    if (!selectedElementIds.includes(element.id ?? -1))
                        return element;
                    const x = alignment === 'left' ? minX : alignment === 'center' ? (minX + maxX - element.width) / 2 : alignment === 'right' ? maxX - element.width : element.x;
                    const y = alignment === 'top' ? minY : alignment === 'middle' ? (minY + maxY - element.height) / 2 : alignment === 'bottom' ? maxY - element.height : element.y;
                    return { ...element, x: Math.round(x), y: Math.round(y) };
                }) } : layer) }));
    };
    const alignToCanvas = (alignment) => {
        if (!scene || selectedElementId == null)
            return;
        const element = scene.layers[selectedLayerIndex]?.elements.find((item) => item.id === selectedElementId);
        if (!element)
            return;
        const x = alignment === 'left' ? 0 : alignment === 'center' ? (scene.canvas.width - element.width) / 2 : alignment === 'right' ? scene.canvas.width - element.width : element.x;
        const y = alignment === 'top' ? 0 : alignment === 'middle' ? (scene.canvas.height - element.height) / 2 : alignment === 'bottom' ? scene.canvas.height - element.height : element.y;
        updateElement(selectedElementId, { x: Math.round(x), y: Math.round(y) });
    };
    const reorderSelected = (direction) => {
        if (!scene || selectedElementId == null)
            return;
        updateScene((current) => ({ ...current, layers: current.layers.map((layer, index) => {
                if (index !== selectedLayerIndex)
                    return layer;
                const elements = layer.elements.slice();
                const from = elements.findIndex((element) => element.id === selectedElementId);
                const to = Math.max(0, Math.min(elements.length - 1, from + direction));
                if (from < 0 || from === to)
                    return layer;
                const [element] = elements.splice(from, 1);
                elements.splice(to, 0, element);
                return { ...layer, elements };
            }) }));
    };
    const saveAsTemplate = async () => {
        if (!scene || !projectId)
            return;
        const name = window.prompt('Template name', scene.title || 'New Template');
        if (!name?.trim())
            return;
        setBusy(true);
        try {
            const template = await presentations_1.presentationService.saveTemplate(projectId, name.trim(), scene);
            const keyedTemplate = (0, presentation_1.withTemplateElementKeys)(template.scene);
            const linkedScene = {
                ...scene,
                projectId,
                cueId: selectedCueId,
                metadata: { ...scene.metadata, templateId: template.id },
                layers: scene.layers.map((layer, layerIndex) => ({
                    ...layer,
                    elements: layer.elements.map((element, elementIndex) => {
                        const templateKey = keyedTemplate.layers[layerIndex]?.elements[elementIndex]?.content.templateKey;
                        return typeof templateKey === 'string' ? { ...element, content: { ...element.content, templateKey } } : element;
                    }),
                })),
            };
            const saved = await presentations_1.presentationService.saveScene(linkedScene);
            replaceScene(saved);
            setSelectedSceneId(saved.id ?? null);
            setSelectedElementId(null);
            setSelectedElementIds([]);
            await refreshScenes();
            setStatus(`Template “${name.trim()}” saved and linked to this slide`);
        }
        catch (error) {
            setStatus(`Template save failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const beginTemplateUpdate = async () => {
        if (!scene || !projectId)
            return;
        const templateId = Number(scene.metadata?.templateId);
        const template = templates.find((item) => item.id === templateId);
        if (!Number.isSafeInteger(templateId) || templateId < 1 || !template)
            return;
        setBusy(true);
        try {
            const savedSource = await presentations_1.presentationService.saveScene({ ...scene, projectId, cueId: selectedCueId });
            replaceScene(savedSource);
            setSelectedSceneId(savedSource.id ?? null);
            setSelectedElementId(null);
            setSelectedElementIds([]);
            setSelectedLayerIndex(0);
            const dependents = await presentations_1.presentationService.listTemplateDependents(projectId, templateId);
            setTemplateUpdateReview({
                templateId,
                templateName: template.name,
                scene: savedSource,
                dependents,
                selectedIds: dependents.map((item) => item.id),
            });
            setStatus(`Choose which ${dependents.length} linked slide(s) receive the template update`);
        }
        catch (error) {
            setStatus(`Could not load template dependents: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const confirmTemplateUpdate = async (selectedIds) => {
        if (!templateUpdateReview || !projectId)
            return;
        const review = templateUpdateReview;
        setBusy(true);
        try {
            const result = await presentations_1.presentationService.updateTemplate(projectId, review.templateId, review.scene, selectedIds);
            setTemplates((current) => current.map((item) => item.id === result.template.id ? result.template : item));
            await refreshScenes();
            if (selectedSceneId != null && selectedIds.includes(selectedSceneId)) {
                const refreshedScene = await presentations_1.presentationService.getScene(selectedSceneId);
                replaceScene(refreshedScene);
                setSelectedElementId(null);
                setSelectedElementIds([]);
                setSelectedLayerIndex(0);
            }
            setTemplateUpdateReview(null);
            setStatus(`Updated “${result.template.name}” and applied its design to ${result.updatedScenes.length} selected slide(s)`);
        }
        catch (error) {
            setStatus(`Template update failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const applyTemplate = (templateId) => {
        const template = templates.find((item) => item.id === templateId);
        if (!template || !scene)
            return;
        const result = (0, templateRepair_1.repairTemplateLink)(scene, template);
        updateScene(() => ({ ...result.scene, cueId: selectedCueId }));
        setSelectedElementId(null);
        setSelectedElementIds([]);
        setSelectedLayerIndex(0);
        setStatus(`Linked “${template.name}”: ${result.matched} matched, ${result.added} added, ${result.preserved} existing elements preserved. Save to keep the repair.`);
    };
    const chooseMedia = async () => {
        if (!selectedElement)
            return;
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)(selectedElement.type === 'image' ? 'image/*' : selectedElement.type === 'audio' ? 'audio/*' : 'video/*', false);
                if (!files.length)
                    return;
                const [asset] = await browserMedia_1.browserMedia.importFiles(files);
                if (asset) {
                    updateElementContents(selectedElement.id, { src: asset.path });
                    updateElement(selectedElement.id, { name: asset.name });
                }
                return;
            }
            const ext = selectedElement.type === 'image' ? ['png', 'jpg', 'jpeg', 'webp', 'gif'] : selectedElement.type === 'audio' ? ['mp3', 'wav', 'ogg', 'm4a'] : ['mp4', 'mov', 'webm', 'mkv', 'avi'];
            const paths = await window.worship.dialog.openFiles({ title: `Choose ${selectedElement.type}`, filters: [{ name: `${selectedElement.type} files`, extensions: ext }], multiSelections: false });
            if (paths?.[0])
                updateElementContent(selectedElement.id, 'src', paths[0]);
        }
        catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };
    const chooseFillImage = async () => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)('image/*', false);
                if (!files.length)
                    return;
                const [asset] = await browserMedia_1.browserMedia.importFiles(files);
                if (asset)
                    updateElementContents(selectedElement.id, { fillType: 'image', fillImagePath: asset.path });
                return;
            }
            const paths = await window.worship.dialog.openFiles({ title: 'Choose shape fill image', filters: [{ name: 'Image files', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] }], multiSelections: false });
            if (paths?.[0])
                updateElementContents(selectedElement.id, { fillType: 'image', fillImagePath: paths[0] });
        }
        catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };
    const chooseBackground = async () => {
        if (!scene)
            return;
        try {
            if (!window.worship?.dialog?.openFiles) {
                const files = await (0, browserMedia_1.pickBrowserMedia)('image/*,video/*', false);
                if (!files.length)
                    return;
                const [asset] = await browserMedia_1.browserMedia.importFiles(files);
                if (asset)
                    updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: asset.path, backgroundType: asset.type } }));
                return;
            }
            const paths = await window.worship.dialog.openFiles({ title: 'Choose slide background', filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp4', 'webm', 'mov', 'm4v'] }] });
            if (paths?.[0])
                updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: paths[0], backgroundType: (0, presentation_1.presentationMediaType)(paths[0]) } }));
        }
        catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };
    const changeShapeFillMode = (fillType) => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const patch = { fillType };
        if (fillType === 'linear' || fillType === 'radial')
            patch.fillStops = (0, presentation_1.presentationGradientStops)(selectedElement.content);
        updateElementContents(selectedElement.id, patch);
    };
    const updateGradientStop = (index, patch) => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const stops = (0, presentation_1.presentationGradientStops)(selectedElement.content).map((stop, stopIndex) => stopIndex === index ? { ...stop, ...patch } : stop);
        updateElementContents(selectedElement.id, { fillType: shapeFillMode(selectedElement), fillStops: stops });
    };
    const addGradientStop = () => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const stops = (0, presentation_1.presentationGradientStops)(selectedElement.content);
        if (stops.length >= 8)
            return;
        let leftIndex = 0;
        let largestGap = -1;
        for (let index = 0; index < stops.length - 1; index += 1) {
            const gap = stops[index + 1].position - stops[index].position;
            if (gap > largestGap) {
                largestGap = gap;
                leftIndex = index;
            }
        }
        const left = stops[leftIndex];
        const right = stops[leftIndex + 1];
        const nextStop = { color: left.color, position: Math.round((left.position + right.position) / 2) };
        const nextStops = [...stops, nextStop].sort((first, second) => first.position - second.position);
        updateElementContents(selectedElement.id, { fillType: shapeFillMode(selectedElement), fillStops: nextStops });
    };
    const removeGradientStop = (index) => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const stops = (0, presentation_1.presentationGradientStops)(selectedElement.content);
        if (stops.length <= 2)
            return;
        updateElementContents(selectedElement.id, { fillType: shapeFillMode(selectedElement), fillStops: stops.filter((_stop, stopIndex) => stopIndex !== index) });
    };
    const updateFillLayer = (index, patch) => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const layers = (0, presentation_1.presentationFillLayers)(selectedElement.content).map((layer, layerIndex) => layerIndex === index ? { ...layer, ...patch } : layer);
        updateElementContents(selectedElement.id, { fillLayers: layers });
    };
    const addFillLayer = () => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const layers = (0, presentation_1.presentationFillLayers)(selectedElement.content);
        if (layers.length >= 4)
            return;
        const nextLayer = { kind: 'linear', color: '#ffffff', secondColor: '#536dfe', angle: 135, opacity: 0.25, blendMode: 'screen' };
        updateElementContents(selectedElement.id, { fillLayers: [...layers, nextLayer] });
    };
    const removeFillLayer = (index) => {
        if (!selectedElement || selectedElement.type !== 'shape')
            return;
        const layers = (0, presentation_1.presentationFillLayers)(selectedElement.content);
        updateElementContents(selectedElement.id, { fillLayers: layers.filter((_layer, layerIndex) => layerIndex !== index) });
    };
    const getElementStyle = (element) => {
        const style = {
            position: 'absolute',
            left: `${element.x / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}%`,
            top: `${element.y / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}%`,
            width: `${element.width / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}%`,
            height: `${element.height / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}%`,
            transform: `rotate(${element.rotation}deg)`,
            opacity: element.opacity,
            overflow: 'hidden',
            clipPath: (0, presentation_1.presentationMaskClipPath)(element.content.mask, element.content),
            filter: (0, presentation_1.presentationElementFilter)(element.content),
            cursor: element.locked ? 'default' : 'move',
            border: element.id === selectedElementId ? '2px solid #9aaaff' : '1px solid transparent',
            boxSizing: 'border-box',
            touchAction: 'none',
        };
        if (['text', 'scripture', 'timer', 'overlay'].includes(element.type)) {
            style.color = readString(element, 'color', '#ffffff');
            style.fontFamily = readString(element, 'fontFamily', 'Manrope');
            style.fontSize = `${readNumber(element, 'fontSize', element.type === 'timer' ? 112 : 72) / (scene?.canvas.height || DEFAULT_CANVAS.height) * 100}cqh`;
            style.fontWeight = readNumber(element, 'fontWeight', 700);
            style.textAlign = readString(element, 'align', 'center');
            style.display = 'flex';
            style.alignItems = 'center';
            style.justifyContent = style.textAlign === 'left' ? 'flex-start' : style.textAlign === 'right' ? 'flex-end' : 'center';
            style.textShadow = '0 2px 8px rgba(0,0,0,.55)';
            style.whiteSpace = 'pre-wrap';
            style.lineHeight = 1.18;
        }
        if (element.type === 'shape')
            style.borderRadius = `${readNumber(element, 'borderRadius', 16) / (scene?.canvas.width || DEFAULT_CANVAS.width) * 100}cqw`;
        return style;
    };
    return ((0, jsx_runtime_1.jsxs)("div", { className: "scene-designer", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-designer-toolbar", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-designer-heading", children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "SLIDE DESIGNER" }), (0, jsx_runtime_1.jsx)("h2", { children: "Canvas & layers" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-designer-controls", children: [(0, jsx_runtime_1.jsxs)("select", { "aria-label": "Saved slides", value: selectedSceneId ?? '', onChange: (event) => setSelectedSceneId(event.target.value ? Number(event.target.value) : null), disabled: !projectId && !browserDrafts, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Choose a saved slide" }), scenes.map((item) => (0, jsx_runtime_1.jsx)("option", { value: item.id, children: item.title || `Slide ${item.id}` }, item.id))] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void autoLabelCueSlides(); }, disabled: selectedCueId == null || busy, title: "Generate titles from visible text or media for untitled slides linked to the selected cue", children: "Auto-label cue slides" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => importRef.current?.click(), disabled: busy || (!projectId && !browserDrafts), children: "Import PDF / PowerPoint" }), (0, jsx_runtime_1.jsx)("input", { ref: importRef, type: "file", accept: ".pdf,.pptx", hidden: true, onChange: (event) => { void importSlideFile(event.target.files?.[0]); } }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: startNewScene, disabled: !projectId && !browserDrafts, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "plus", size: 14 }), " New Slide"] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: undoScene, disabled: !scene || !undoStack.length || busy, title: "Undo unsaved slide edit \u00B7 Ctrl+Z", children: "Undo scene" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: redoScene, disabled: !scene || !redoStack.length || busy, title: "Redo unsaved slide edit \u00B7 Ctrl+Y", children: "Redo scene" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => void applyProjectHistory('undo'), disabled: !projectHistory.canUndo || busy || hasUnsavedSceneChanges, title: hasUnsavedSceneChanges ? 'Save or discard the current slide edit first' : projectHistory.undoLabel ? `Undo saved project change: ${projectHistory.undoLabel}` : 'Undo last saved project change', children: "Undo saved" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => void applyProjectHistory('redo'), disabled: !projectHistory.canRedo || busy || hasUnsavedSceneChanges, title: hasUnsavedSceneChanges ? 'Save or discard the current slide edit first' : projectHistory.redoLabel ? `Redo saved project change: ${projectHistory.redoLabel}` : 'Redo last saved project change', children: "Redo saved" }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => { void save(); }, disabled: !scene || busy, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "check", size: 14 }), " ", busy ? 'Working…' : 'Save'] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void saveAsTemplate(); }, disabled: !scene || busy || !projectId, title: !projectId ? 'Open a desktop project to save a reusable scene template' : undefined, children: "Save Template" }), scene && templates.some((item) => item.id === Number(scene.metadata?.templateId)) && (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void beginTemplateUpdate(); }, disabled: busy, children: "Update linked template" }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => { if (scene) {
                                    onPreview?.({ ...scene, projectId: projectId || 0, cueId: selectedCueId });
                                    setStatus('Sent to preview');
                                } }, disabled: !scene || busy, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "eye", size: 14 }), " Preview"] }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button live", onClick: () => { void sendLive(); }, disabled: !scene || busy, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 14 }), " Send Live"] })] })] }), !projectId && !browserDrafts ? (0, jsx_runtime_1.jsx)("div", { className: "scene-empty", children: "Create or select a project before designing slides." }) : !scene ? ((0, jsx_runtime_1.jsxs)("div", { className: "scene-empty", children: [(0, jsx_runtime_1.jsx)("strong", { children: "Select a saved slide or create a new one." }), (0, jsx_runtime_1.jsx)("span", { children: browserDrafts ? 'Browser drafts are stored on this device. Desktop projects also support playlist linking and project history.' : 'Slides are stored with the active project and can be linked to a playlist cue.' })] })) : ((0, jsx_runtime_1.jsxs)("div", { className: "scene-designer-grid", children: [(0, jsx_runtime_1.jsxs)("aside", { className: "scene-tool-panel", children: [(0, jsx_runtime_1.jsx)("div", { className: "scene-panel-label", children: "SLIDE" }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-title-controls", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Title" }), (0, jsx_runtime_1.jsx)("input", { value: scene.title, onChange: (event) => updateScene((current) => ({ ...current, title: event.target.value })) })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: autoLabelSlide, disabled: busy || !sceneAutoLabel(scene), title: "Name this slide from its visible text or media", children: "Auto label" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Playlist cue" }), (0, jsx_runtime_1.jsxs)("select", { value: selectedCueId ?? '', onChange: (event) => setSelectedCueId(event.target.value ? Number(event.target.value) : null), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "No cue" }), cues.map((cue) => (0, jsx_runtime_1.jsx)("option", { value: cue.id, children: cue.title }, cue.id))] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Background color or CSS gradient" }), (0, jsx_runtime_1.jsx)("input", { value: String(scene.theme?.bg || '#101a2b'), onChange: (event) => updateScene((current) => ({ ...current, theme: { ...current.theme, bg: event.target.value } })), placeholder: "#101a2b or linear-gradient(...)" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Background image or video" }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "Slide background path", value: String(scene.theme?.backgroundImage || '').startsWith('data:') ? 'Imported browser media' : String(scene.theme?.backgroundImage || ''), readOnly: String(scene.theme?.backgroundImage || '').startsWith('data:'), onChange: (event) => updateScene((current) => ({ ...current, theme: { ...current.theme, backgroundImage: event.target.value, backgroundType: (0, presentation_1.presentationMediaType)(event.target.value) } })), placeholder: "File path or URL" })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void chooseBackground(); }, children: "Choose background\u2026" }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Reusable template" }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": "Reusable template", value: "", disabled: !templates.length, title: !projectId ? 'Reusable scene templates require a desktop project' : undefined, onChange: (event) => event.target.value && applyTemplate(Number(event.target.value)), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: scene.metadata?.templateId ? 'Repair / change template link…' : 'Link or repair template…' }), templates.map((item) => (0, jsx_runtime_1.jsx)("option", { value: item.id, children: item.name }, item.id))] })] }), projectId && (!scene.metadata?.templateId || !templates.some((item) => item.id === Number(scene.metadata?.templateId))) && (0, jsx_runtime_1.jsx)("small", { className: "scene-status", children: scene.metadata?.templateId ? 'The linked template is missing. Choose a replacement to preserve slide content.' : 'This slide has no template link. Choose a template to repair it without losing slide text or media.' }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Transition" }), (0, jsx_runtime_1.jsxs)("select", { value: scene.transition?.type || 'cut', onChange: (event) => updateScene((current) => ({ ...current, transition: { ...current.transition, type: event.target.value, durationMs: current.transition?.durationMs ?? 350 } })), children: [(0, jsx_runtime_1.jsx)("option", { value: "cut", children: "Cut" }), (0, jsx_runtime_1.jsx)("option", { value: "fade", children: "Fade" }), (0, jsx_runtime_1.jsx)("option", { value: "dissolve", children: "Dissolve" }), (0, jsx_runtime_1.jsx)("option", { value: "slide", children: "Slide" })] })] }), scene.transition?.type !== 'cut' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Transition \u00B7 ", scene.transition?.durationMs ?? 350, " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 100, max: 3000, step: 50, value: scene.transition?.durationMs ?? 350, onChange: (event) => updateScene((current) => ({ ...current, transition: { ...current.transition, type: current.transition?.type || 'fade', durationMs: Number(event.target.value) } })) })] }), (0, jsx_runtime_1.jsx)("div", { className: "scene-panel-label scene-panel-spaced", children: "ADD ELEMENT" }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-add-grid", children: [ELEMENT_TYPES.map(({ type, label }) => (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => addElement(type), children: label }, type)), (0, jsx_runtime_1.jsx)("button", { className: "soft-button scene-add-layer", onClick: addLayer, children: "+ Layer" })] }), (0, jsx_runtime_1.jsx)("div", { className: "scene-panel-label scene-panel-spaced", children: "LAYERS" }), (0, jsx_runtime_1.jsx)("div", { className: "scene-layer-list", children: scene.layers.map((layer, index) => (0, jsx_runtime_1.jsxs)("div", { className: `scene-layer-item ${selectedLayerIndex === index ? 'active' : ''}`, children: [(0, jsx_runtime_1.jsxs)("button", { className: "scene-layer-select", onClick: () => { setSelectedLayerIndex(index); setSelectedElementId(null); setSelectedElementIds([]); }, children: [(0, jsx_runtime_1.jsx)("span", { children: layer.name }), (0, jsx_runtime_1.jsx)("small", { children: layer.elements.length })] }), (0, jsx_runtime_1.jsx)("button", { className: "scene-layer-toggle", title: layer.visible ? 'Hide layer' : 'Show layer', onClick: () => updateLayer(index, { visible: !layer.visible }), children: layer.visible ? '◉' : '○' }), (0, jsx_runtime_1.jsx)("button", { className: "scene-layer-toggle", title: layer.locked ? 'Unlock layer' : 'Lock layer', onClick: () => updateLayer(index, { locked: !layer.locked }), children: layer.locked ? '🔒' : '↔' }), (0, jsx_runtime_1.jsx)("button", { className: "scene-layer-toggle", title: "Move layer up", disabled: index === 0, onClick: () => moveLayer(index, index - 1), children: "\u2191" }), (0, jsx_runtime_1.jsx)("button", { className: "scene-layer-toggle", title: "Move layer down", disabled: index === scene.layers.length - 1, onClick: () => moveLayer(index, index + 1), children: "\u2193" })] }, layer.id ?? index)) })] }), (0, jsx_runtime_1.jsxs)("section", { className: "scene-canvas-stage", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-canvas-toolbar", children: [(0, jsx_runtime_1.jsxs)("span", { children: [scene.canvas.width, " \u00D7 ", scene.canvas.height] }), (0, jsx_runtime_1.jsxs)("span", { children: ["All visible layers \u00B7 Editing ", scene.layers[selectedLayerIndex]?.name || 'Layer'] })] }), (0, jsx_runtime_1.jsxs)("div", { ref: canvasRef, className: "scene-canvas", style: { background: String(scene.theme?.bg || '#101a2b') }, onPointerMove: moveElement, onPointerUp: finishElementGesture, onPointerCancel: cancelElementGesture, children: [(0, jsx_runtime_1.jsx)(OutputView_1.PresentationBackground, { source: String(scene.theme?.backgroundImage || ''), type: scene.theme?.backgroundType, gradient: typeof scene.theme?.gradient === 'string' ? scene.theme.gradient : undefined, opacity: typeof scene.theme?.opacity === 'number' ? scene.theme.opacity : 100, blur: typeof scene.theme?.blur === 'number' ? scene.theme.blur : 0, poster: typeof scene.theme?.poster === 'string' ? scene.theme.poster : undefined }), scene.layers.map((layer, layerIndex) => layer.visible ? (0, jsx_runtime_1.jsx)("div", { "data-testid": `scene-layer-${layerIndex}`, style: { position: 'absolute', inset: 0, opacity: layer.opacity, mixBlendMode: layer.blendMode, pointerEvents: 'none' }, children: layer.elements.filter((element) => element.visible).map((element, index) => (0, jsx_runtime_1.jsxs)("div", { "data-element-type": element.type, style: { ...getElementStyle(element), pointerEvents: 'auto', border: element.id === selectedElementId && layerIndex === selectedLayerIndex ? '2px solid #9aaaff' : '1px solid transparent' }, onPointerDown: (event) => {
                                                if (layerIndex !== selectedLayerIndex) {
                                                    setSelectedLayerIndex(layerIndex);
                                                    setSelectedElementId(element.id ?? null);
                                                    setSelectedElementIds(element.id == null ? [] : [element.id]);
                                                }
                                                if (event.shiftKey && layerIndex === selectedLayerIndex) {
                                                    selectElement(element, true);
                                                    return;
                                                }
                                                if (!selectedElementIds.includes(element.id ?? -1))
                                                    selectElement(element, false);
                                                beginElementGesture(event, element, 'move', layerIndex);
                                            }, children: [element.type === 'image' && readString(element, 'src')
                                                    ? (0, jsx_runtime_1.jsx)("img", { src: (0, presentation_1.presentationAssetUrl)(readString(element, 'src')), alt: "", style: { width: '100%', height: '100%', objectFit: readString(element, 'fit', 'cover'), pointerEvents: 'none' } })
                                                    : element.type === 'video' && readString(element, 'src')
                                                        ? (0, jsx_runtime_1.jsx)(OutputView_1.SceneVideoElement, { element: element, style: { width: '100%', height: '100%', pointerEvents: 'none' } })
                                                        : element.type === 'audio'
                                                            ? (0, jsx_runtime_1.jsxs)("span", { children: ["Audio: ", readString(element, 'src') ? (0, presentation_1.presentationAssetName)(readString(element, 'src')) : 'Choose a track'] })
                                                            : element.type === 'shape'
                                                                ? (0, jsx_runtime_1.jsx)(OutputView_1.SceneShapeFill, { content: element.content })
                                                                : (0, jsx_runtime_1.jsx)("span", { children: (0, jsx_runtime_1.jsx)(OutputView_1.DynamicText, { value: readText(element) }) }), element.id === selectedElementId && layerIndex === selectedLayerIndex && !element.locked && !layer.locked && (0, jsx_runtime_1.jsx)("button", { type: "button", className: "scene-resize-handle", "aria-label": "Resize element", onPointerDown: (event) => beginElementGesture(event, element, 'resize', layerIndex) })] }, element.id ?? index)) }, layer.id ?? layerIndex) : null), !scene.layers.some((layer) => layer.visible && layer.elements.length) && (0, jsx_runtime_1.jsx)("div", { className: "scene-canvas-hint", children: "Add an element, then drag it into place." })] })] }), (0, jsx_runtime_1.jsxs)("aside", { className: "scene-inspector-panel", children: [(0, jsx_runtime_1.jsx)("div", { className: "scene-panel-label", children: "INSPECTOR" }), !selectedElement ? (0, jsx_runtime_1.jsx)("div", { className: "scene-inspector-empty", children: "Select an element on the canvas to edit its content and position." }) : (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("strong", { className: "scene-inspector-title", children: selectedElement.name || selectedElement.type }), ['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Text" }), (0, jsx_runtime_1.jsx)("textarea", { value: readText(selectedElement), onChange: (event) => updateElementContent(selectedElement.id, 'text', event.target.value), rows: 6, placeholder: "Use {{clock}}, {{date}} or {{datetime}} for live values" })] }), (selectedElement.type === 'image' || selectedElement.type === 'video' || selectedElement.type === 'audio') && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Media path or URL" }), (0, jsx_runtime_1.jsx)("input", { value: readString(selectedElement, 'src').startsWith('data:') ? 'Imported browser media' : readString(selectedElement, 'src'), readOnly: readString(selectedElement, 'src').startsWith('data:'), onChange: (event) => updateElementContent(selectedElement.id, 'src', event.target.value), placeholder: "Choose or paste media path" })] }), ['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Text color" }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: readString(selectedElement, 'color', '#ffffff'), onChange: (event) => updateElementContent(selectedElement.id, 'color', event.target.value) })] }), ['text', 'scripture', 'timer', 'overlay'].includes(selectedElement.type) && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Font" }), (0, jsx_runtime_1.jsx)("input", { value: readString(selectedElement, 'fontFamily', 'Manrope'), onChange: (event) => updateElementContent(selectedElement.id, 'fontFamily', event.target.value) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Font size \u00B7 ", readNumber(selectedElement, 'fontSize', 72), " px"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 12, max: 300, value: readNumber(selectedElement, 'fontSize', 72), onChange: (event) => updateElementContent(selectedElement.id, 'fontSize', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Text alignment" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'align', 'center'), onChange: (event) => updateElementContent(selectedElement.id, 'align', event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "left", children: "Left" }), (0, jsx_runtime_1.jsx)("option", { value: "center", children: "Center" }), (0, jsx_runtime_1.jsx)("option", { value: "right", children: "Right" })] })] })] }), selectedElement.type === 'shape' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Fill type" }), (0, jsx_runtime_1.jsxs)("select", { value: shapeFillMode(selectedElement), onChange: (event) => changeShapeFillMode(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "solid", children: "Solid color" }), (0, jsx_runtime_1.jsx)("option", { value: "linear", children: "Linear gradient" }), (0, jsx_runtime_1.jsx)("option", { value: "radial", children: "Radial gradient" }), (0, jsx_runtime_1.jsx)("option", { value: "image", children: "Image / pattern" }), (0, jsx_runtime_1.jsx)("option", { value: "custom", children: "Custom CSS fill" })] })] }), shapeFillMode(selectedElement) === 'solid' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Fill color" }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: shapeFillHex(selectedElement, 'fillColor', '#536dfe'), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'solid', fillColor: event.target.value }) })] }), (shapeFillMode(selectedElement) === 'linear' || shapeFillMode(selectedElement) === 'radial') && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-fill-stops", children: [(0, presentation_1.presentationGradientStops)(selectedElement.content).map((stop, stopIndex, stops) => (0, jsx_runtime_1.jsxs)("div", { className: "scene-fill-stop", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Stop ", stopIndex + 1, " color"] }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: stop.color, onChange: (event) => updateGradientStop(stopIndex, { color: event.target.value }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Position \u00B7 ", Math.round(stop.position), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: Math.round(stop.position), onChange: (event) => updateGradientStop(stopIndex, { position: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", disabled: stops.length <= 2, "aria-label": `Remove gradient stop ${stopIndex + 1}`, onClick: () => removeGradientStop(stopIndex), children: "Remove stop" })] }, `fill-stop-${stopIndex}`)), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: (0, presentation_1.presentationGradientStops)(selectedElement.content).length >= 8, onClick: addGradientStop, children: "Add gradient stop" })] }), shapeFillMode(selectedElement) === 'linear' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Gradient angle \u00B7 ", readEffectValue(selectedElement, 'fillAngle', 135, 0, 360), "\u00B0"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 360, step: 5, value: readEffectValue(selectedElement, 'fillAngle', 135, 0, 360), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'linear', fillAngle: Number(event.target.value) }) })] })] }), shapeFillMode(selectedElement) === 'image' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Fill image path or URL" }), (0, jsx_runtime_1.jsx)("input", { value: readString(selectedElement, 'fillImagePath'), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'image', fillImagePath: event.target.value }), placeholder: "Choose or paste an image path" })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void chooseFillImage(); }, children: "Browse fill image\u2026" }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Image fit" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'fillImageFit', 'cover'), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'image', fillImageFit: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "cover", children: "Cover shape" }), (0, jsx_runtime_1.jsx)("option", { value: "contain", children: "Fit inside shape" }), (0, jsx_runtime_1.jsx)("option", { value: "tile", children: "Tile as pattern" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Missing-image fallback" }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: shapeFillHex(selectedElement, 'fillColor', '#101a2b'), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'image', fillColor: event.target.value }) })] })] }), shapeFillMode(selectedElement) === 'custom' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "CSS fill" }), (0, jsx_runtime_1.jsx)("input", { value: readString(selectedElement, 'fill', '#536dfe'), onChange: (event) => updateElementContents(selectedElement.id, { fillType: 'custom', fill: event.target.value }), placeholder: "CSS color or gradient" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Fill animation" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'fillAnimation', 'none'), onChange: (event) => updateElementContents(selectedElement.id, { fillAnimation: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "none", children: "None" }), (0, jsx_runtime_1.jsx)("option", { value: "drift", children: "Slow light sweep" }), (0, jsx_runtime_1.jsx)("option", { value: "pulse", children: "Breathing brightness" }), (0, jsx_runtime_1.jsx)("option", { value: "hue", children: "Hue cycle" })] })] }), readString(selectedElement, 'fillAnimation', 'none') !== 'none' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Cycle duration \u00B7 ", readEffectValue(selectedElement, 'fillAnimationDuration', 12, 2, 60), " s"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 2, max: 60, step: 1, value: readEffectValue(selectedElement, 'fillAnimationDuration', 12, 2, 60), onChange: (event) => updateElementContents(selectedElement.id, { fillAnimationDuration: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-panel-label scene-panel-spaced", children: ["FILL LAYERS \u00B7 ", (0, presentation_1.presentationFillLayers)(selectedElement.content).length, "/4"] }), (0, jsx_runtime_1.jsx)("small", { className: "scene-fill-layer-help", children: "Overlay solid or gradient fills above this shape\u2019s base fill." }), (0, presentation_1.presentationFillLayers)(selectedElement.content).map((layer, layerIndex) => (0, jsx_runtime_1.jsxs)("div", { className: "scene-fill-layer-card", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-fill-layer-heading", children: [(0, jsx_runtime_1.jsxs)("strong", { children: ["Overlay ", layerIndex + 1] }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", "aria-label": `Remove fill layer ${layerIndex + 1}`, onClick: () => removeFillLayer(layerIndex), children: "Remove" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Layer type" }), (0, jsx_runtime_1.jsxs)("select", { value: layer.kind, onChange: (event) => updateFillLayer(layerIndex, { kind: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "solid", children: "Solid" }), (0, jsx_runtime_1.jsx)("option", { value: "linear", children: "Linear gradient" }), (0, jsx_runtime_1.jsx)("option", { value: "radial", children: "Radial gradient" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Color" }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: layer.color, onChange: (event) => updateFillLayer(layerIndex, { color: event.target.value }) })] }), layer.kind !== 'solid' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Second color" }), (0, jsx_runtime_1.jsx)("input", { type: "color", value: layer.secondColor, onChange: (event) => updateFillLayer(layerIndex, { secondColor: event.target.value }) })] }), layer.kind === 'linear' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Angle \u00B7 ", Math.round(layer.angle), "\u00B0"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 360, step: 5, value: Math.round(layer.angle), onChange: (event) => updateFillLayer(layerIndex, { angle: Number(event.target.value) }) })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Opacity \u00B7 ", Math.round(layer.opacity * 100), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: Math.round(layer.opacity * 100), onChange: (event) => updateFillLayer(layerIndex, { opacity: Number(event.target.value) / 100 }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Blend mode" }), (0, jsx_runtime_1.jsx)("select", { value: layer.blendMode, onChange: (event) => updateFillLayer(layerIndex, { blendMode: event.target.value }), children: ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light'].map((mode) => (0, jsx_runtime_1.jsx)("option", { value: mode, children: mode.replace('-', ' ') }, mode)) })] })] }, `shape-fill-layer-${layerIndex}`)), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: (0, presentation_1.presentationFillLayers)(selectedElement.content).length >= 4, onClick: addFillLayer, children: "Add fill layer" })] }), selectedElement.type !== 'audio' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Mask" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'mask', 'none'), onChange: (event) => updateElementContent(selectedElement.id, 'mask', event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "none", children: "None" }), (0, jsx_runtime_1.jsx)("option", { value: "circle", children: "Circle" }), (0, jsx_runtime_1.jsx)("option", { value: "ellipse", children: "Ellipse" }), (0, jsx_runtime_1.jsx)("option", { value: "diamond", children: "Diamond" }), (0, jsx_runtime_1.jsx)("option", { value: "hexagon", children: "Hexagon" }), (0, jsx_runtime_1.jsx)("option", { value: "rounded", children: "Rounded" }), (0, jsx_runtime_1.jsx)("option", { value: "custom-polygon", children: "Regular polygon" })] })] }), readString(selectedElement, 'mask', 'none') === 'custom-polygon' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Sides \u00B7 ", readEffectValue(selectedElement, 'maskSides', 6, 3, 12)] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 3, max: 12, step: 1, value: readEffectValue(selectedElement, 'maskSides', 6, 3, 12), onChange: (event) => updateElementContent(selectedElement.id, 'maskSides', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Rotation \u00B7 ", readEffectValue(selectedElement, 'maskRotation', 0, -180, 180), "\u00B0"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: -180, max: 180, step: 5, value: readEffectValue(selectedElement, 'maskRotation', 0, -180, 180), onChange: (event) => updateElementContent(selectedElement.id, 'maskRotation', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Inset \u00B7 ", readEffectValue(selectedElement, 'maskInset', 0, 0, 45), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 45, step: 1, value: readEffectValue(selectedElement, 'maskInset', 0, 0, 45), onChange: (event) => updateElementContent(selectedElement.id, 'maskInset', Number(event.target.value)) })] })] })] }), selectedElement.type !== 'audio' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("div", { className: "scene-panel-label scene-panel-spaced", children: "RENDER EFFECTS" }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Brightness \u00B7 ", readEffectValue(selectedElement, 'brightness', 100, 0, 200), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 200, step: 5, value: readEffectValue(selectedElement, 'brightness', 100, 0, 200), onChange: (event) => updateElementContent(selectedElement.id, 'brightness', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Contrast \u00B7 ", readEffectValue(selectedElement, 'contrast', 100, 0, 200), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 200, step: 5, value: readEffectValue(selectedElement, 'contrast', 100, 0, 200), onChange: (event) => updateElementContent(selectedElement.id, 'contrast', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Saturation \u00B7 ", readEffectValue(selectedElement, 'saturation', 100, 0, 200), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 200, step: 5, value: readEffectValue(selectedElement, 'saturation', 100, 0, 200), onChange: (event) => updateElementContent(selectedElement.id, 'saturation', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Hue \u00B7 ", readEffectValue(selectedElement, 'hue', 0, 0, 360), "\u00B0"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 360, step: 5, value: readEffectValue(selectedElement, 'hue', 0, 0, 360), onChange: (event) => updateElementContent(selectedElement.id, 'hue', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Blur \u00B7 ", readEffectValue(selectedElement, 'blur', 0, 0, 20), " px"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 20, step: 0.5, value: readEffectValue(selectedElement, 'blur', 0, 0, 20), onChange: (event) => updateElementContent(selectedElement.id, 'blur', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => updateElementContents(selectedElement.id, { brightness: 100, contrast: 100, saturation: 100, hue: 0, blur: 0 }), children: "Reset render effects" })] }), (selectedElement.type === 'image' || selectedElement.type === 'video' || selectedElement.type === 'audio') && (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void chooseMedia(); }, children: "Browse media\u2026" }), (selectedElement.type === 'image' || selectedElement.type === 'video') && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Fit / crop" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'fit', 'cover'), onChange: (event) => updateElementContent(selectedElement.id, 'fit', event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "cover", children: "Fill frame" }), (0, jsx_runtime_1.jsx)("option", { value: "contain", children: "Fit inside" }), (0, jsx_runtime_1.jsx)("option", { value: "fill", children: "Stretch" }), (0, jsx_runtime_1.jsx)("option", { value: "none", children: "Original size" })] })] }), selectedElement.type === 'video' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Start marker \u00B7 ", readNumber(selectedElement, 'startAtSeconds', 0).toFixed(1), " s"] }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 0, max: 36000, step: 0.1, value: readNumber(selectedElement, 'startAtSeconds', 0), onChange: (event) => updateElementContent(selectedElement.id, 'startAtSeconds', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "End marker \u00B7 seconds (0 = clip end)" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 0, max: 36000, step: 0.1, value: readNumber(selectedElement, 'endAtSeconds', 0), onChange: (event) => updateElementContent(selectedElement.id, 'endAtSeconds', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Playback speed \u00B7 ", readNumber(selectedElement, 'playbackRate', 1).toFixed(2), "\u00D7"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0.25, max: 4, step: 0.25, value: readNumber(selectedElement, 'playbackRate', 1), onChange: (event) => updateElementContent(selectedElement.id, 'playbackRate', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Video countdown" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'countdownMode', 'off'), onChange: (event) => updateElementContent(selectedElement.id, 'countdownMode', event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "off", children: "Hidden" }), (0, jsx_runtime_1.jsx)("option", { value: "remaining", children: "Show remaining time" })] })] }), readString(selectedElement, 'countdownMode', 'off') === 'remaining' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Countdown position" }), (0, jsx_runtime_1.jsxs)("select", { value: readString(selectedElement, 'countdownPosition', 'bottom-right'), onChange: (event) => updateElementContent(selectedElement.id, 'countdownPosition', event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "top-left", children: "Top left" }), (0, jsx_runtime_1.jsx)("option", { value: "top-right", children: "Top right" }), (0, jsx_runtime_1.jsx)("option", { value: "bottom-left", children: "Bottom left" }), (0, jsx_runtime_1.jsx)("option", { value: "bottom-right", children: "Bottom right" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Loop" }), (0, jsx_runtime_1.jsxs)("select", { value: selectedElement.content.loop === false ? 'false' : 'true', onChange: (event) => updateElementContent(selectedElement.id, 'loop', event.target.value === 'true'), children: [(0, jsx_runtime_1.jsx)("option", { value: "true", children: "Loop clip" }), (0, jsx_runtime_1.jsx)("option", { value: "false", children: "Play once" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Audio" }), (0, jsx_runtime_1.jsxs)("select", { value: selectedElement.content.muted === false ? 'false' : 'true', onChange: (event) => updateElementContent(selectedElement.id, 'muted', event.target.value !== 'false'), children: [(0, jsx_runtime_1.jsx)("option", { value: "true", children: "Muted" }), (0, jsx_runtime_1.jsx)("option", { value: "false", children: "Play audio" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Embedded audio bus" }), (0, jsx_runtime_1.jsx)("select", { value: readString(selectedElement, 'audioBus', 'program'), onChange: (event) => updateElementContent(selectedElement.id, 'audioBus', event.target.value), children: presentation_1.AUDIO_BUSES.map((bus) => (0, jsx_runtime_1.jsx)("option", { value: bus, children: bus.charAt(0).toUpperCase() + bus.slice(1) }, bus)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Volume \u00B7 ", Math.round(readNumber(selectedElement, 'volume', 1) * 100), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: Math.round(readNumber(selectedElement, 'volume', 1) * 100), onChange: (event) => updateElementContent(selectedElement.id, 'volume', Number(event.target.value) / 100) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade in \u00B7 ", readNumber(selectedElement, 'fadeInMs', 0), " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: readNumber(selectedElement, 'fadeInMs', 0), onChange: (event) => updateElementContent(selectedElement.id, 'fadeInMs', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade out \u00B7 ", readNumber(selectedElement, 'fadeOutMs', 0), " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: readNumber(selectedElement, 'fadeOutMs', 0), onChange: (event) => updateElementContent(selectedElement.id, 'fadeOutMs', Number(event.target.value)) })] })] }), selectedElement.type === 'audio' && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Loop" }), (0, jsx_runtime_1.jsxs)("select", { value: selectedElement.content.loop === true ? 'true' : 'false', onChange: (event) => updateElementContent(selectedElement.id, 'loop', event.target.value === 'true'), children: [(0, jsx_runtime_1.jsx)("option", { value: "false", children: "Play once" }), (0, jsx_runtime_1.jsx)("option", { value: "true", children: "Loop track" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Audio" }), (0, jsx_runtime_1.jsxs)("select", { value: selectedElement.content.muted === true ? 'true' : 'false', onChange: (event) => updateElementContent(selectedElement.id, 'muted', event.target.value === 'true'), children: [(0, jsx_runtime_1.jsx)("option", { value: "false", children: "Play audio" }), (0, jsx_runtime_1.jsx)("option", { value: "true", children: "Muted" })] })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Audio bus" }), (0, jsx_runtime_1.jsx)("select", { value: readString(selectedElement, 'audioBus', 'program'), onChange: (event) => updateElementContent(selectedElement.id, 'audioBus', event.target.value), children: presentation_1.AUDIO_BUSES.map((bus) => (0, jsx_runtime_1.jsx)("option", { value: bus, children: bus.charAt(0).toUpperCase() + bus.slice(1) }, bus)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Volume \u00B7 ", Math.round(readNumber(selectedElement, 'volume', 1) * 100), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: Math.round(readNumber(selectedElement, 'volume', 1) * 100), onChange: (event) => updateElementContent(selectedElement.id, 'volume', Number(event.target.value) / 100) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade in \u00B7 ", readNumber(selectedElement, 'fadeInMs', 0), " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: readNumber(selectedElement, 'fadeInMs', 0), onChange: (event) => updateElementContent(selectedElement.id, 'fadeInMs', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Fade out \u00B7 ", readNumber(selectedElement, 'fadeOutMs', 0), " ms"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 10000, step: 250, value: readNumber(selectedElement, 'fadeOutMs', 0), onChange: (event) => updateElementContent(selectedElement.id, 'fadeOutMs', Number(event.target.value)) })] })] }), selectedElement.type === 'shape' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Corner radius" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 0, max: 500, value: readNumber(selectedElement, 'borderRadius', 0), onChange: (event) => updateElementContent(selectedElement.id, 'borderRadius', Number(event.target.value)) })] }), (0, jsx_runtime_1.jsx)("div", { className: "scene-inspector-grid", children: ['x', 'y', 'width', 'height'].map((key) => (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: key }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 0, value: selectedElement[key], onChange: (event) => updateElement(selectedElement.id, { [key]: Number(event.target.value) }) })] }, key)) }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Opacity \u00B7 ", Math.round(selectedElement.opacity * 100), "%"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: 0, max: 100, value: Math.round(selectedElement.opacity * 100), onChange: (event) => updateElement(selectedElement.id, { opacity: Number(event.target.value) / 100 }) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["Rotation \u00B7 ", selectedElement.rotation, "\u00B0"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", min: -180, max: 180, value: selectedElement.rotation, onChange: (event) => updateElement(selectedElement.id, { rotation: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-inspector-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => reorderSelected(-1), children: "Send backward" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => reorderSelected(1), children: "Bring forward" })] }), (0, jsx_runtime_1.jsx)("div", { className: "scene-align-tools", children: ['left', 'center', 'right', 'top', 'middle', 'bottom'].map((alignment) => (0, jsx_runtime_1.jsx)("button", { className: "soft-button", title: `Align ${alignment}`, onClick: () => selectedElementIds.length > 1 ? alignSelected(alignment) : alignToCanvas(alignment), children: alignment }, alignment)) }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-inspector-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => updateElement(selectedElement.id, { visible: !selectedElement.visible }), children: selectedElement.visible ? 'Hide element' : 'Show element' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => updateElement(selectedElement.id, { locked: !selectedElement.locked }), children: selectedElement.locked ? 'Unlock' : 'Lock' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: duplicateSelected, children: "Duplicate" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: selectedElementIds.length < 2, onClick: groupSelected, children: "Group" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: ungroupSelected, children: "Ungroup" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", onClick: deleteSelectedElement, children: "Delete element" })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "scene-status", children: status || 'Changes save to the current project.' })] })] })), templateUpdateReview && (0, jsx_runtime_1.jsx)("div", { className: "scene-modal-backdrop", children: (0, jsx_runtime_1.jsxs)("section", { className: "scene-template-review", role: "dialog", "aria-modal": "true", "aria-labelledby": "template-update-title", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scene-template-review-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "TEMPLATE UPDATE" }), (0, jsx_runtime_1.jsx)("h3", { id: "template-update-title", children: templateUpdateReview.templateName })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setTemplateUpdateReview(null), disabled: busy, children: "Close" })] }), (0, jsx_runtime_1.jsx)("p", { children: "Choose linked slides to receive the new layout and style. Slide text, media paths, and notes stay with each slide. New template elements are added; removed template elements remain on linked slides." }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-template-review-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setTemplateUpdateReview((current) => current ? { ...current, selectedIds: current.dependents.map((item) => item.id) } : current), children: "Select all" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setTemplateUpdateReview((current) => current ? { ...current, selectedIds: [] } : current), children: "Clear selection" }), (0, jsx_runtime_1.jsxs)("span", { children: [templateUpdateReview.selectedIds.length, " of ", templateUpdateReview.dependents.length, " selected"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-template-dependent-list", children: [templateUpdateReview.dependents.map((dependent) => (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: templateUpdateReview.selectedIds.includes(dependent.id), onChange: (event) => setTemplateUpdateReview((current) => {
                                                if (!current)
                                                    return current;
                                                const selectedIds = event.target.checked
                                                    ? [...current.selectedIds, dependent.id]
                                                    : current.selectedIds.filter((id) => id !== dependent.id);
                                                return { ...current, selectedIds };
                                            }) }), (0, jsx_runtime_1.jsxs)("span", { children: [(0, jsx_runtime_1.jsx)("strong", { children: dependent.title || `Slide ${dependent.id}` }), (0, jsx_runtime_1.jsx)("small", { children: dependent.cueId == null ? 'Unlinked slide' : `Playlist cue ${dependent.cueId}` })] })] }, dependent.id)), !templateUpdateReview.dependents.length && (0, jsx_runtime_1.jsx)("div", { className: "scene-template-review-empty", children: "No saved slides currently use this template." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scene-template-review-footer", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setTemplateUpdateReview(null), disabled: busy, children: "Cancel" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void confirmTemplateUpdate([]); }, disabled: busy, children: busy ? 'Updating…' : 'Update template only' }), (0, jsx_runtime_1.jsxs)("button", { className: "action-button live", onClick: () => { void confirmTemplateUpdate(templateUpdateReview.selectedIds); }, disabled: busy || templateUpdateReview.selectedIds.length === 0, children: ["Apply to ", templateUpdateReview.selectedIds.length, " selected"] })] })] }) })] }));
};
exports.SceneDesigner = SceneDesigner;
