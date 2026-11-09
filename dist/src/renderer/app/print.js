"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const client_1 = require("react-dom/client");
const presentations_1 = require("./services/presentations");
const OutputView_1 = require("./components/OutputView");
require("./styles.css");
require("./print.css");
const MAX_PRINT_SLIDES = 200;
const MAX_PRINT_SCENE_BYTES = 100 * 1024 * 1024;
function mediaFilename(element) {
    const source = String(element.content.src || element.content.mediaPath || '');
    return source.replace(/\\/g, '/').split('/').pop() || element.type.toUpperCase();
}
function printScene(scene) {
    return {
        ...scene,
        transition: undefined,
        layers: scene.layers.map((layer) => ({
            ...layer,
            elements: layer.elements.map((element) => {
                if (element.type !== 'video' && element.type !== 'audio')
                    return element;
                const poster = String(element.content.poster || element.content.thumbnail || '');
                if (element.type === 'video' && poster) {
                    return { ...element, type: 'image', content: { ...element.content, src: poster } };
                }
                return {
                    ...element,
                    type: 'text',
                    content: {
                        text: `[${element.type.toUpperCase()}: ${mediaFilename(element)}]`,
                        fontSize: 28,
                        color: '#ffffff',
                        fontFamily: 'Arial, sans-serif',
                        fontWeight: 700,
                        align: 'center',
                    },
                };
            }),
        })),
    };
}
const PrintProject = () => {
    const [slides, setSlides] = react_1.default.useState([]);
    const [error, setError] = react_1.default.useState('');
    const [loading, setLoading] = react_1.default.useState(true);
    react_1.default.useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const projectId = Number(new URLSearchParams(window.location.search).get('project'));
                if (!Number.isSafeInteger(projectId) || projectId < 1)
                    throw new Error('Project id is invalid.');
                const [workspace, summaries] = await Promise.all([
                    presentations_1.presentationService.getWorkspace(projectId),
                    presentations_1.presentationService.listScenes(projectId),
                ]);
                if (!summaries.length)
                    throw new Error('This project has no saved slides to export.');
                if (summaries.length > MAX_PRINT_SLIDES)
                    throw new Error(`Slide PDF export is limited to ${MAX_PRINT_SLIDES} saved slides per project.`);
                const cueOrder = new Map();
                let cueIndex = 0;
                for (const playlist of workspace.playlists)
                    for (const cue of playlist.cues)
                        cueOrder.set(cue.id, cueIndex++);
                const ordered = [...summaries].sort((left, right) => {
                    const leftCue = left.cueId == null ? Number.MAX_SAFE_INTEGER : cueOrder.get(left.cueId) ?? Number.MAX_SAFE_INTEGER - 1;
                    const rightCue = right.cueId == null ? Number.MAX_SAFE_INTEGER : cueOrder.get(right.cueId) ?? Number.MAX_SAFE_INTEGER - 1;
                    return leftCue - rightCue || (left.order ?? left.id) - (right.order ?? right.id) || left.id - right.id;
                });
                const loaded = [];
                let sceneBytes = 0;
                for (let offset = 0; offset < ordered.length; offset += 20) {
                    const chunk = await Promise.all(ordered.slice(offset, offset + 20).map((summary) => presentations_1.presentationService.getScene(summary.id)));
                    if (cancelled)
                        return;
                    for (const scene of chunk) {
                        sceneBytes += new TextEncoder().encode(JSON.stringify(scene)).byteLength;
                        if (sceneBytes > MAX_PRINT_SCENE_BYTES)
                            throw new Error('Slide PDF data exceeds the 100 MB limit.');
                        loaded.push(printScene(scene));
                    }
                }
                if (cancelled)
                    return;
                document.title = `${workspace.project.name} · Slides`;
                setSlides(loaded);
            }
            catch (loadError) {
                if (!cancelled)
                    setError(loadError instanceof Error ? loadError.message : String(loadError));
            }
            finally {
                if (!cancelled)
                    setLoading(false);
            }
        };
        void load();
        return () => { cancelled = true; };
    }, []);
    react_1.default.useEffect(() => {
        if (loading)
            return;
        if (error)
            document.body.dataset.exportError = error;
        document.body.dataset.exportStatus = error ? 'error' : 'ready';
    }, [loading, error, slides.length]);
    if (loading)
        return (0, jsx_runtime_1.jsx)("div", { className: "print-export-status", children: "Preparing slides for PDF\u2026" });
    if (error)
        return (0, jsx_runtime_1.jsx)("div", { className: "print-export-status print-export-error", children: error });
    return (0, jsx_runtime_1.jsx)("main", { className: "print-document", "aria-label": "Slide PDF pages", children: slides.map((scene, index) => (0, jsx_runtime_1.jsx)("article", { className: "print-slide", "aria-label": `Slide ${index + 1}: ${scene.title}`, children: (0, jsx_runtime_1.jsx)(OutputView_1.SceneRenderer, { scene: scene }) }, scene.id ?? `slide-${index}`)) });
};
document.body.dataset.exportStatus = 'loading';
const mountPoint = document.getElementById('root');
if (mountPoint)
    (0, client_1.createRoot)(mountPoint).render((0, jsx_runtime_1.jsx)(PrintProject, {}));
