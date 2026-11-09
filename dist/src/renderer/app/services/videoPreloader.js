"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.useUpcomingVideoPreloads = useUpcomingVideoPreloads;
const react_1 = __importDefault(require("react"));
const presentations_1 = require("./presentations");
const MAX_UPCOMING_CUES = 4;
const MAX_PRELOADED_VIDEOS = 4;
const VIDEO_EXTENSION = /\.(mp4|m4v|mov|webm|mkv|avi|mpg|mpeg)(?:$|[?#])/i;
const isVideoPath = (value) => VIDEO_EXTENSION.test(value);
const releaseVideo = (video) => {
    video.onloadedmetadata = null;
    video.onprogress = null;
    video.oncanplay = null;
    video.onerror = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
};
const toMediaUrl = (value) => {
    if (/^(https?:|file:)/i.test(value))
        return value;
    const normalized = value.replace(/\\/g, '/');
    return encodeURI(normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`);
};
const getSceneVideoPaths = (scene) => {
    if (!scene)
        return [];
    const paths = [];
    const background = typeof scene.theme?.backgroundImage === 'string' ? scene.theme.backgroundImage : '';
    if (background && isVideoPath(background))
        paths.push(background);
    for (const layer of scene.layers) {
        if (!layer.visible)
            continue;
        for (const element of layer.elements) {
            if (element.type !== 'video' || !element.visible)
                continue;
            const source = typeof element.content.src === 'string' ? element.content.src.trim() : '';
            if (source)
                paths.push(source);
        }
    }
    return Array.from(new Set(paths));
};
const getCueVideoPaths = async (cue) => {
    const mediaPath = typeof cue.content.mediaPath === 'string' ? cue.content.mediaPath.trim() : '';
    const mediaType = String(cue.content.mediaType || cue.type || '').toLowerCase();
    if (mediaPath && (mediaType === 'video' || isVideoPath(mediaPath)))
        return [mediaPath];
    try {
        return getSceneVideoPaths(await presentations_1.presentationService.getSceneForCue(cue.id));
    }
    catch {
        return [];
    }
};
const getBufferedPercent = (video) => {
    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA)
        return 100;
    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.buffered.length === 0)
        return 0;
    try {
        const bufferedEnd = video.buffered.end(video.buffered.length - 1);
        return Math.max(0, Math.min(100, Math.round(bufferedEnd / video.duration * 100)));
    }
    catch {
        return 0;
    }
};
function useUpcomingVideoPreloads(args) {
    const [cuePaths, setCuePaths] = react_1.default.useState({});
    const [resourceStatus, setResourceStatus] = react_1.default.useState({});
    const videosRef = react_1.default.useRef(new Map());
    react_1.default.useEffect(() => {
        let active = true;
        if (!args.enabled) {
            for (const video of videosRef.current.values())
                releaseVideo(video);
            videosRef.current.clear();
            setCuePaths({});
            setResourceStatus({});
            return () => { active = false; };
        }
        const anchorIndex = args.anchorCueId == null ? -1 : args.cues.findIndex((cue) => cue.id === args.anchorCueId);
        const startIndex = anchorIndex >= 0 ? anchorIndex + 1 : 0;
        const upcoming = args.cues.slice(startIndex, startIndex + MAX_UPCOMING_CUES);
        const inspectUpcoming = async () => {
            const targets = [];
            const pathsByCue = {};
            const discovered = await Promise.all(upcoming.map(async (cue) => ({ cue, paths: await getCueVideoPaths(cue) })));
            for (const { cue, paths } of discovered) {
                const acceptedPaths = [];
                for (const path of paths) {
                    const url = toMediaUrl(path);
                    if (!url)
                        continue;
                    acceptedPaths.push(url);
                    if (targets.some((target) => target.path === url))
                        continue;
                    if (targets.length >= MAX_PRELOADED_VIDEOS) {
                        acceptedPaths.pop();
                        break;
                    }
                    targets.push({ cueId: cue.id, path: url });
                }
                if (acceptedPaths.length)
                    pathsByCue[cue.id] = acceptedPaths;
            }
            if (!active)
                return;
            const requestedPaths = new Set(targets.map((target) => target.path));
            for (const [path, video] of videosRef.current) {
                if (requestedPaths.has(path))
                    continue;
                releaseVideo(video);
                videosRef.current.delete(path);
            }
            setCuePaths(pathsByCue);
            setResourceStatus((current) => Object.fromEntries(Object.entries(current).filter(([path]) => requestedPaths.has(path))));
            for (const path of requestedPaths) {
                let video = videosRef.current.get(path);
                if (!video) {
                    video = document.createElement('video');
                    video.preload = 'auto';
                    video.muted = true;
                    video.playsInline = true;
                    video.tabIndex = -1;
                    video.setAttribute('aria-hidden', 'true');
                    video.style.position = 'fixed';
                    video.style.left = '-2px';
                    video.style.top = '-2px';
                    video.style.width = '1px';
                    video.style.height = '1px';
                    video.style.opacity = '0';
                    video.style.pointerEvents = 'none';
                    const update = (state) => {
                        setResourceStatus((current) => ({ ...current, [path]: { state, progress: getBufferedPercent(video) } }));
                    };
                    video.onloadedmetadata = () => update('loading');
                    video.onprogress = () => setResourceStatus((current) => ({
                        ...current,
                        [path]: { state: current[path]?.state === 'error' ? 'error' : current[path]?.state === 'ready' ? 'ready' : 'loading', progress: getBufferedPercent(video) },
                    }));
                    video.oncanplay = () => update('ready');
                    video.onerror = () => update('error');
                    videosRef.current.set(path, video);
                    document.body.appendChild(video);
                    video.src = path;
                    video.load();
                }
                else if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
                    setResourceStatus((current) => ({ ...current, [path]: { state: 'ready', progress: getBufferedPercent(video) } }));
                }
                else if (video.error) {
                    setResourceStatus((current) => ({ ...current, [path]: { state: 'error', progress: getBufferedPercent(video) } }));
                }
                else {
                    setResourceStatus((current) => ({ ...current, [path]: { state: 'loading', progress: getBufferedPercent(video) } }));
                }
            }
        };
        void inspectUpcoming();
        return () => { active = false; };
    }, [args.enabled, args.cues, args.anchorCueId]);
    react_1.default.useEffect(() => () => {
        for (const video of videosRef.current.values())
            releaseVideo(video);
        videosRef.current.clear();
    }, []);
    return react_1.default.useMemo(() => {
        const statuses = {};
        for (const [cueIdText, paths] of Object.entries(cuePaths)) {
            const states = paths.map((path) => resourceStatus[path] || { state: 'loading', progress: 0 });
            statuses[Number(cueIdText)] = {
                state: states.some((item) => item.state === 'error') ? 'error' : states.every((item) => item.state === 'ready') ? 'ready' : 'loading',
                progress: Math.round(states.reduce((total, item) => total + item.progress, 0) / Math.max(1, states.length)),
            };
        }
        return statuses;
    }, [cuePaths, resourceStatus]);
}
