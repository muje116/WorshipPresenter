"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OutputView = exports.SceneRenderer = exports.SceneShapeFill = exports.SceneVideoElement = exports.DynamicText = exports.PresentationBackground = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const store_1 = require("../store");
const outputRoles_1 = require("../../../shared/outputRoles");
const liveSources_1 = require("../services/liveSources");
const browserOutput_1 = require("../services/browserOutput");
const RichText_1 = require("./RichText");
const presentation_1 = require("../../../shared/presentation");
const toFileUrl = (input) => (0, presentation_1.presentationAssetUrl)(input) || null;
const PresentationBackground = ({ source, type, gradient, opacity = 100, blur = 0, style, video = true, poster }) => {
    const url = toFileUrl(source);
    const mediaType = (0, presentation_1.presentationMediaType)(source, type) || 'image';
    const common = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: Math.max(0, Math.min(100, opacity)) / 100, filter: blur > 0 ? `blur(${blur}px)` : undefined, pointerEvents: 'none', ...style };
    if (!url)
        return gradient ? (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", style: { ...common, background: gradient } }) : null;
    if (mediaType === 'video' && video)
        return (0, jsx_runtime_1.jsx)("video", { "data-testid": "presentation-background-video", src: url, poster: toFileUrl(poster) || undefined, autoPlay: true, loop: true, muted: true, playsInline: true, style: common });
    if (mediaType === 'video')
        return (0, jsx_runtime_1.jsx)("video", { "data-testid": "presentation-background-video", src: url, poster: toFileUrl(poster) || undefined, muted: true, playsInline: true, preload: "metadata", style: common });
    return (0, jsx_runtime_1.jsx)("img", { "data-testid": "presentation-background-image", src: url, alt: "", style: common });
};
exports.PresentationBackground = PresentationBackground;
const elementText = (element) => String(element.content.text ?? '');
const elementString = (element, name, fallback = '') => String(element.content[name] ?? fallback);
const elementNumber = (element, name, fallback) => Number(element.content[name] ?? fallback);
const normalizeAudioGain = (value, fallback = 1) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
const outputAudioGain = (mix, bus) => {
    const busName = typeof bus === 'string' && presentation_1.AUDIO_BUSES.includes(bus) ? bus : 'program';
    return (mix?.enabled === false ? 0 : normalizeAudioGain(mix?.masterVolume)) * normalizeAudioGain(mix?.buses?.[busName]);
};
const DynamicText = ({ value }) => {
    const needsRefresh = /\{\{\s*(clock|date|datetime)\s*\}\}/i.test(value);
    const [now, setNow] = react_1.default.useState(() => Date.now());
    react_1.default.useEffect(() => {
        if (!needsRefresh)
            return;
        const interval = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(interval);
    }, [needsRefresh]);
    const date = new Date(now);
    const rendered = value.replace(/\{\{\s*(clock|date|datetime)\s*\}\}/gi, (_match, token) => {
        if (token.toLowerCase() === 'clock')
            return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (token.toLowerCase() === 'date')
            return date.toLocaleDateString();
        return date.toLocaleString();
    });
    return (0, RichText_1.hasRichTextMarkup)(rendered) ? (0, jsx_runtime_1.jsx)(RichText_1.RichText, { value: rendered }) : (0, jsx_runtime_1.jsx)(jsx_runtime_1.Fragment, { children: rendered });
};
exports.DynamicText = DynamicText;
const SceneVideoElement = ({ element, style, audioGain = 1 }) => {
    const videoRef = react_1.default.useRef(null);
    const source = elementString(element, 'src');
    const configuredStart = elementNumber(element, 'startAtSeconds', 0);
    const configuredEnd = elementNumber(element, 'endAtSeconds', 0);
    const configuredRate = elementNumber(element, 'playbackRate', 1);
    const configuredVolume = elementNumber(element, 'volume', 1);
    const configuredFadeIn = elementNumber(element, 'fadeInMs', 0);
    const configuredFadeOut = elementNumber(element, 'fadeOutMs', 0);
    const countdownMode = elementString(element, 'countdownMode', 'off');
    const countdownPosition = elementString(element, 'countdownPosition', 'bottom-right');
    const startAt = Number.isFinite(configuredStart) ? Math.max(0, configuredStart) : 0;
    const endAt = Number.isFinite(configuredEnd) ? Math.max(0, configuredEnd) : 0;
    const playbackRate = Number.isFinite(configuredRate) ? Math.max(0.25, Math.min(4, configuredRate)) : 1;
    const volume = Number.isFinite(configuredVolume) ? Math.max(0, Math.min(1, configuredVolume)) : 1;
    const mixedVolume = volume * normalizeAudioGain(audioGain);
    const fadeInMs = Number.isFinite(configuredFadeIn) ? Math.max(0, Math.min(30000, configuredFadeIn)) : 0;
    const fadeOutMs = Number.isFinite(configuredFadeOut) ? Math.max(0, Math.min(30000, configuredFadeOut)) : 0;
    const loop = element.content.loop !== false;
    const muted = element.content.muted !== false;
    const hasMarkers = startAt > 0 || endAt > 0;
    const fadeFrameRef = react_1.default.useRef(null);
    const fadeTargetRef = react_1.default.useRef(null);
    const fadeOutTriggeredRef = react_1.default.useRef(false);
    const fadeStartedRef = react_1.default.useRef(false);
    const [remainingSeconds, setRemainingSeconds] = react_1.default.useState(null);
    const updateRemainingTime = (video) => {
        if (countdownMode !== 'remaining' || !Number.isFinite(video.duration)) {
            setRemainingSeconds(null);
            return;
        }
        const markedEnd = endAt > startAt ? Math.min(endAt, video.duration) : video.duration;
        if (markedEnd <= startAt) {
            setRemainingSeconds(0);
            return;
        }
        const mediaSeconds = Math.max(0, markedEnd - Math.max(startAt, video.currentTime));
        setRemainingSeconds(Math.ceil(mediaSeconds / playbackRate));
    };
    const fadeVolumeTo = (video, target, durationMs) => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
        if (durationMs <= 0) {
            video.volume = target;
            fadeFrameRef.current = null;
            fadeTargetRef.current = null;
            return;
        }
        fadeTargetRef.current = target;
        const startVolume = video.volume;
        const startedAt = performance.now();
        const animate = (now) => {
            const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
            video.volume = startVolume + (target - startVolume) * progress;
            if (progress < 1)
                fadeFrameRef.current = window.requestAnimationFrame(animate);
            else {
                fadeFrameRef.current = null;
                fadeTargetRef.current = null;
            }
        };
        fadeFrameRef.current = window.requestAnimationFrame(animate);
    };
    const seekToStart = (video, fade = false) => {
        const duration = Number.isFinite(video.duration) ? video.duration : startAt;
        video.currentTime = Math.min(startAt, Math.max(0, duration - 0.05));
        video.playbackRate = playbackRate;
        fadeStartedRef.current = true;
        fadeOutTriggeredRef.current = false;
        video.volume = fadeInMs > 0 && fade ? 0 : mixedVolume;
        if (fadeInMs > 0 && fade)
            fadeVolumeTo(video, mixedVolume, fadeInMs);
    };
    react_1.default.useEffect(() => {
        const video = videoRef.current;
        if (!video)
            return;
        video.playbackRate = playbackRate;
    }, [playbackRate]);
    react_1.default.useLayoutEffect(() => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
        fadeFrameRef.current = null;
        fadeTargetRef.current = null;
        fadeStartedRef.current = false;
        if (videoRef.current)
            videoRef.current.volume = fadeInMs > 0 ? 0 : mixedVolume;
    }, [source]);
    react_1.default.useLayoutEffect(() => {
        const video = videoRef.current;
        if (!video)
            return;
        if (fadeFrameRef.current !== null && fadeTargetRef.current !== null) {
            fadeVolumeTo(video, fadeTargetRef.current === 0 ? 0 : mixedVolume, 180);
            return;
        }
        video.volume = fadeInMs > 0 && !fadeStartedRef.current ? 0 : mixedVolume;
    }, [mixedVolume, fadeInMs]);
    react_1.default.useEffect(() => {
        const video = videoRef.current;
        if (video && video.readyState >= 1) {
            seekToStart(video, true);
            updateRemainingTime(video);
        }
    }, [source, startAt]);
    react_1.default.useEffect(() => {
        if (videoRef.current)
            updateRemainingTime(videoRef.current);
    }, [countdownMode, startAt, endAt, playbackRate]);
    react_1.default.useEffect(() => () => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
    }, []);
    const handleTimeUpdate = () => {
        const video = videoRef.current;
        if (!video)
            return;
        updateRemainingTime(video);
        if (!Number.isFinite(video.duration))
            return;
        const markedEnd = endAt > startAt ? Math.min(endAt, video.duration) : video.duration;
        const fadeOutEligible = fadeOutMs > 0 && (!loop || hasMarkers);
        if (fadeOutEligible && !fadeOutTriggeredRef.current && video.currentTime >= markedEnd - fadeOutMs / 1000) {
            fadeOutTriggeredRef.current = true;
            fadeVolumeTo(video, 0, fadeOutMs);
        }
        if (!hasMarkers || markedEnd <= startAt || video.currentTime + 0.05 < markedEnd)
            return;
        if (!loop) {
            video.pause();
            return;
        }
        seekToStart(video, true);
        void video.play().catch(() => undefined);
    };
    const countdownAnchor = {
        ...(countdownPosition.startsWith('top') ? { top: '4%' } : { bottom: '4%' }),
        ...(countdownPosition.endsWith('left') ? { left: '4%' } : { right: '4%' }),
    };
    const { filter: mediaFilter, ...wrapperStyle } = style;
    return (0, jsx_runtime_1.jsxs)("div", { style: { ...wrapperStyle, position: style.position === 'absolute' ? 'absolute' : 'relative' }, children: [(0, jsx_runtime_1.jsx)("video", { ref: videoRef, src: toFileUrl(source) || source, poster: toFileUrl(elementString(element, 'poster')) || undefined, autoPlay: true, loop: loop && !hasMarkers && fadeOutMs === 0, muted: muted, playsInline: true, onLoadedMetadata: (event) => {
                    seekToStart(event.currentTarget, true);
                    updateRemainingTime(event.currentTarget);
                }, onTimeUpdate: handleTimeUpdate, onSeeked: (event) => updateRemainingTime(event.currentTarget), onEnded: (event) => {
                    updateRemainingTime(event.currentTarget);
                    if (loop && !hasMarkers && fadeOutMs > 0) {
                        seekToStart(event.currentTarget, true);
                        void event.currentTarget.play().catch(() => undefined);
                    }
                }, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', filter: mediaFilter, objectFit: elementString(element, 'fit', 'cover') } }, source), countdownMode === 'remaining' && remainingSeconds !== null && (0, jsx_runtime_1.jsx)("div", { "aria-label": `Video time remaining ${(0, presentation_1.formatPlaybackTime)(remainingSeconds)}`, style: { position: 'absolute', zIndex: 2, ...countdownAnchor, padding: '0.3em 0.55em', borderRadius: '0.25em', color: '#fff', background: 'rgba(0,0,0,0.72)', fontFamily: 'Manrope, sans-serif', fontSize: 'clamp(12px, 3vmin, 36px)', lineHeight: 1.15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', textShadow: '0 1px 3px rgba(0,0,0,.8)', pointerEvents: 'none' }, children: (0, presentation_1.formatPlaybackTime)(remainingSeconds) })] });
};
exports.SceneVideoElement = SceneVideoElement;
const SceneFillLayerOverlays = ({ content }) => (0, jsx_runtime_1.jsx)(jsx_runtime_1.Fragment, { children: (0, presentation_1.presentationFillLayers)(content).map((layer, index) => (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", style: { position: 'absolute', inset: 0, background: (0, presentation_1.presentationFillLayerBackground)(layer), opacity: layer.opacity, mixBlendMode: layer.blendMode, pointerEvents: 'none' } }, `fill-layer-${index}`)) });
const SceneShapeFill = ({ content }) => {
    const animation = (0, presentation_1.presentationFillAnimation)(content);
    const duration = (0, presentation_1.presentationFillAnimationDuration)(content);
    const animationName = animation === 'pulse' ? 'presentationFillPulse' : animation === 'hue' ? 'presentationFillHue' : undefined;
    return (0, jsx_runtime_1.jsxs)("div", { className: `scene-fill-stack scene-fill-stack-${animation}`, "aria-hidden": "true", style: { position: 'absolute', inset: 0, isolation: 'isolate', pointerEvents: 'none', ...(0, presentation_1.presentationElementFillStyle)(content), animation: animationName ? `${animationName} ${duration}s ease-in-out infinite` : undefined }, children: [(0, jsx_runtime_1.jsx)(SceneFillLayerOverlays, { content: content }), animation === 'drift' && (0, jsx_runtime_1.jsx)("div", { className: "scene-fill-drift", style: { animationDuration: `${duration}s` } })] });
};
exports.SceneShapeFill = SceneShapeFill;
const ProductionOverlayLayers = ({ state, look }) => {
    const visibleLayers = new Set(look?.layers || ['background', 'media', 'slide_content']);
    const announcement = visibleLayers.has('announcements') ? state.announcementText?.trim() : '';
    const announcementImage = visibleLayers.has('announcements') ? state.announcementImagePath?.trim() : '';
    const props = visibleLayers.has('props_overlays') ? state.propsText?.trim() : '';
    const propsImage = visibleLayers.has('props_overlays') ? state.propsImagePath?.trim() : '';
    const lowerThird = visibleLayers.has('lower_thirds') ? state.lowerThirdText?.trim() : '';
    const lowerThirdImage = visibleLayers.has('lower_thirds') ? state.lowerThirdImagePath?.trim() : '';
    const alert = visibleLayers.has('alerts') ? state.alertText?.trim() : '';
    const alertImage = visibleLayers.has('alerts') ? state.alertImagePath?.trim() : '';
    if (state.mode === 'black' || state.mode === 'logo' || !(announcement || announcementImage || props || propsImage || lowerThird || lowerThirdImage || alert || alertImage))
        return null;
    return (0, jsx_runtime_1.jsxs)("div", { "aria-label": "Production overlays", style: { position: 'absolute', inset: 0, zIndex: 12, pointerEvents: 'none', fontFamily: 'Manrope, sans-serif', color: '#fff' }, children: [(announcement || announcementImage) && (0, jsx_runtime_1.jsxs)("div", { role: "status", style: { position: 'absolute', top: '3%', left: '50%', transform: 'translateX(-50%)', maxWidth: '88%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.65em', padding: '0.55em 1.2em', borderRadius: 999, background: 'rgba(12,18,32,.9)', border: '1px solid rgba(187,195,255,.34)', boxShadow: '0 6px 24px rgba(0,0,0,.3)', textAlign: 'center', fontSize: 'clamp(14px, 2.5vw, 34px)', fontWeight: 700, lineHeight: 1.25, whiteSpace: 'pre-wrap' }, children: [announcementImage && (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(announcementImage) || announcementImage, alt: "", style: { width: 'clamp(24px, 4vw, 58px)', height: 'clamp(24px, 4vw, 58px)', flexShrink: 0, objectFit: 'contain' } }), announcement && (0, jsx_runtime_1.jsx)("span", { children: announcement })] }), props && (0, jsx_runtime_1.jsx)("div", { role: "note", style: { position: 'absolute', top: announcement ? '12%' : '4%', left: '2%', maxWidth: '38%', padding: '0.65em 0.9em', borderRadius: 9, background: 'rgba(19,27,46,.9)', border: '1px solid rgba(187,195,255,.24)', boxShadow: '0 8px 24px rgba(0,0,0,.3)', fontSize: 'clamp(13px, 1.8vw, 25px)', lineHeight: 1.35, whiteSpace: 'pre-wrap' }, children: props }), propsImage && (0, jsx_runtime_1.jsx)("div", { "aria-label": "Props image", style: { position: 'absolute', right: '4%', bottom: lowerThird ? '22%' : '5%', width: 'min(30vw, 520px)', height: 'min(28vh, 300px)', padding: 8, borderRadius: 10, background: 'rgba(8,14,24,.82)', border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 10px 30px rgba(0,0,0,.38)' }, children: (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(propsImage) || propsImage, alt: "", style: { width: '100%', height: '100%', objectFit: 'contain' } }) }), (lowerThird || lowerThirdImage) && (0, jsx_runtime_1.jsxs)("div", { style: { position: 'absolute', left: '4%', right: '4%', bottom: '5%', display: 'flex', alignItems: 'center', gap: 'clamp(10px, 1.5vw, 24px)', padding: '0.6em 1em', borderRadius: 8, background: 'linear-gradient(90deg, rgba(7,12,22,.94), rgba(7,12,22,.68))', borderLeft: '5px solid #9aaaff', boxShadow: '0 8px 24px rgba(0,0,0,.34)', fontSize: 'clamp(17px, 3vw, 42px)', fontWeight: 700, lineHeight: 1.25, whiteSpace: 'pre-wrap' }, children: [lowerThirdImage && (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(lowerThirdImage) || lowerThirdImage, alt: "", style: { width: 'clamp(42px, 6vw, 96px)', aspectRatio: '1', flexShrink: 0, borderRadius: 8, objectFit: 'cover', background: 'rgba(255,255,255,.08)' } }), lowerThird && (0, jsx_runtime_1.jsx)("span", { children: lowerThird })] }), (alert || alertImage) && (0, jsx_runtime_1.jsxs)("div", { role: "alert", style: { position: 'absolute', top: '3%', right: '3%', maxWidth: '38%', display: 'flex', alignItems: 'center', gap: '0.65em', padding: '0.75em 1em', borderRadius: 9, background: 'linear-gradient(180deg, rgba(229,72,77,.97), rgba(170,26,32,.97))', boxShadow: '0 10px 28px rgba(0,0,0,.38)', border: '1px solid rgba(255,255,255,.2)', fontSize: 'clamp(15px, 2.4vw, 34px)', fontWeight: 800, lineHeight: 1.3, whiteSpace: 'pre-wrap' }, children: [alertImage && (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(alertImage) || alertImage, alt: "", style: { width: 'clamp(30px, 4.5vw, 64px)', height: 'clamp(30px, 4.5vw, 64px)', flexShrink: 0, objectFit: 'contain' } }), alert && (0, jsx_runtime_1.jsx)("span", { children: alert })] })] });
};
const SceneAudioElement = ({ element, style, audioGain = 1 }) => {
    const audioRef = react_1.default.useRef(null);
    const fadeFrameRef = react_1.default.useRef(null);
    const fadeTargetRef = react_1.default.useRef(null);
    const fadeOutTriggeredRef = react_1.default.useRef(false);
    const fadeStartedRef = react_1.default.useRef(false);
    const source = elementString(element, 'src');
    const configuredVolume = elementNumber(element, 'volume', 1);
    const configuredFadeIn = elementNumber(element, 'fadeInMs', 0);
    const configuredFadeOut = elementNumber(element, 'fadeOutMs', 0);
    const volume = Number.isFinite(configuredVolume) ? Math.max(0, Math.min(1, configuredVolume)) : 1;
    const mixedVolume = volume * normalizeAudioGain(audioGain);
    const fadeInMs = Number.isFinite(configuredFadeIn) ? Math.max(0, Math.min(30000, configuredFadeIn)) : 0;
    const fadeOutMs = Number.isFinite(configuredFadeOut) ? Math.max(0, Math.min(30000, configuredFadeOut)) : 0;
    const loop = element.content.loop === true;
    const muted = element.content.muted === true;
    const fadeVolumeTo = (audio, target, durationMs) => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
        if (durationMs <= 0) {
            audio.volume = target;
            fadeFrameRef.current = null;
            fadeTargetRef.current = null;
            return;
        }
        fadeTargetRef.current = target;
        const startVolume = audio.volume;
        const startedAt = performance.now();
        const animate = (now) => {
            const progress = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
            audio.volume = startVolume + (target - startVolume) * progress;
            if (progress < 1)
                fadeFrameRef.current = window.requestAnimationFrame(animate);
            else {
                fadeFrameRef.current = null;
                fadeTargetRef.current = null;
            }
        };
        fadeFrameRef.current = window.requestAnimationFrame(animate);
    };
    const startTrack = (audio) => {
        fadeStartedRef.current = true;
        fadeOutTriggeredRef.current = false;
        audio.currentTime = 0;
        audio.volume = fadeInMs > 0 ? 0 : mixedVolume;
        if (fadeInMs > 0)
            fadeVolumeTo(audio, mixedVolume, fadeInMs);
    };
    react_1.default.useLayoutEffect(() => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
        fadeFrameRef.current = null;
        fadeTargetRef.current = null;
        fadeStartedRef.current = false;
        if (audioRef.current)
            audioRef.current.volume = fadeInMs > 0 ? 0 : mixedVolume;
    }, [source]);
    react_1.default.useLayoutEffect(() => {
        const audio = audioRef.current;
        if (!audio)
            return;
        if (fadeFrameRef.current !== null && fadeTargetRef.current !== null) {
            fadeVolumeTo(audio, fadeTargetRef.current === 0 ? 0 : mixedVolume, 180);
            return;
        }
        audio.volume = fadeInMs > 0 && !fadeStartedRef.current ? 0 : mixedVolume;
    }, [mixedVolume, fadeInMs]);
    react_1.default.useEffect(() => () => {
        if (fadeFrameRef.current !== null)
            window.cancelAnimationFrame(fadeFrameRef.current);
    }, []);
    return (0, jsx_runtime_1.jsx)("audio", { ref: audioRef, src: toFileUrl(source) || source, autoPlay: true, loop: loop && fadeOutMs === 0, muted: muted, controls: element.content.controls === true, onLoadedMetadata: (event) => startTrack(event.currentTarget), onTimeUpdate: (event) => {
            const audio = event.currentTarget;
            if (loop || fadeOutMs <= 0 || !Number.isFinite(audio.duration) || fadeOutTriggeredRef.current)
                return;
            if (audio.currentTime >= audio.duration - fadeOutMs / 1000) {
                fadeOutTriggeredRef.current = true;
                fadeVolumeTo(audio, 0, fadeOutMs);
            }
        }, onEnded: (event) => {
            if (loop && fadeOutMs > 0) {
                startTrack(event.currentTarget);
                void event.currentTarget.play().catch(() => undefined);
            }
        }, style: style }, source);
};
const LiveTimerElement = ({ element }) => {
    const startedAt = react_1.default.useRef(Date.now());
    const [now, setNow] = react_1.default.useState(Date.now());
    react_1.default.useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 500);
        return () => window.clearInterval(timer);
    }, []);
    const mode = elementString(element, 'mode', 'countdown');
    const seconds = mode === 'clock'
        ? null
        : mode === 'elapsed'
            ? Math.max(0, Math.floor((now - startedAt.current) / 1000))
            : Math.max(0, Math.ceil(elementNumber(element, 'durationSeconds', 300) - (now - startedAt.current) / 1000));
    return (0, jsx_runtime_1.jsx)(jsx_runtime_1.Fragment, { children: seconds == null ? new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` });
};
const SceneCanvas = ({ scene, look, background, backgroundImage, style, scaleX = 1, scaleY = 1, playAudio = false, audioMix }) => {
    const canvas = scene.canvas || { width: 1920, height: 1080 };
    const layerNames = new Set(['background', 'media', 'slide_content', 'props_overlays', 'announcements', 'lower_thirds', 'live_video', 'alerts']);
    const elementCategory = (layerName, type) => {
        const normalizedName = layerName.trim().toLowerCase().replace(/[\s-]+/g, '_');
        if (layerNames.has(normalizedName))
            return normalizedName;
        if (type === 'image' || type === 'video' || type === 'audio')
            return 'media';
        if (type === 'overlay')
            return 'props_overlays';
        return 'slide_content';
    };
    const showBackgroundImage = !look?.layers || look.layers.includes('background');
    const theme = scene.theme || {};
    return (0, jsx_runtime_1.jsxs)("div", { style: { ...style, background }, children: [showBackgroundImage && (0, jsx_runtime_1.jsx)(exports.PresentationBackground, { source: backgroundImage || undefined, type: theme.backgroundType, gradient: typeof theme.gradient === 'string' ? theme.gradient : undefined, opacity: typeof theme.opacity === 'number' ? theme.opacity : 100, blur: typeof theme.blur === 'number' ? theme.blur : 0, poster: typeof theme.poster === 'string' ? theme.poster : undefined }), scene.layers.map((layer, layerIndex) => layer.visible && (!look?.sceneLayers || look.sceneLayers.includes(layer.name)) ? (0, jsx_runtime_1.jsx)("div", { style: { position: 'absolute', inset: 0, opacity: layer.opacity, mixBlendMode: layer.blendMode }, children: layer.elements.map((element, elementIndex) => {
                    if (!element.visible || (element.type === 'audio' && !playAudio) || (look?.layers && !look.layers.includes(elementCategory(layer.name, element.type))))
                        return null;
                    const elementAudioGain = playAudio ? outputAudioGain(audioMix, element.content.audioBus) : 0;
                    const base = {
                        position: 'absolute',
                        left: `${element.x / canvas.width * 100}%`,
                        top: `${element.y / canvas.height * 100}%`,
                        width: `${element.width / canvas.width * 100}%`,
                        height: `${element.height / canvas.height * 100}%`,
                        transform: `rotate(${element.rotation}deg)`,
                        opacity: element.opacity,
                        overflow: 'hidden',
                        clipPath: (0, presentation_1.presentationMaskClipPath)(element.content.mask, element.content),
                        filter: (0, presentation_1.presentationElementFilter)(element.content),
                        boxSizing: 'border-box',
                    };
                    const source = toFileUrl(elementString(element, 'src'));
                    const fit = elementString(element, 'fit', 'cover');
                    const fontSize = elementNumber(element, 'fontSize', element.type === 'timer' ? 112 : 64);
                    const mappedFontSize = `min(${fontSize / canvas.height * 100 * scaleY}vh, ${fontSize / canvas.width * 100 * scaleX}vw)`;
                    if (element.type === 'timer')
                        return (0, jsx_runtime_1.jsx)("div", { style: { ...base, display: 'grid', placeItems: 'center', color: elementString(element, 'color', '#fff'), fontFamily: elementString(element, 'fontFamily', 'Manrope'), fontSize: mappedFontSize, fontWeight: elementNumber(element, 'fontWeight', 700), fontVariantNumeric: 'tabular-nums', textShadow: '0 2px 8px rgba(0,0,0,.55)' }, children: (0, jsx_runtime_1.jsx)(LiveTimerElement, { element: element }) }, element.id ?? elementIndex);
                    if (element.type === 'image' && source)
                        return (0, jsx_runtime_1.jsx)("img", { src: source, alt: elementString(element, 'alt'), style: { ...base, objectFit: fit } }, element.id ?? elementIndex);
                    if (element.type === 'video' && source)
                        return (0, jsx_runtime_1.jsx)(exports.SceneVideoElement, { element: element, style: base, audioGain: elementAudioGain }, element.id ?? elementIndex);
                    if (element.type === 'audio' && source)
                        return (0, jsx_runtime_1.jsx)(SceneAudioElement, { element: element, style: base, audioGain: elementAudioGain }, element.id ?? elementIndex);
                    if (element.type === 'shape')
                        return (0, jsx_runtime_1.jsx)("div", { style: { ...base, borderRadius: elementNumber(element, 'borderRadius', 0) }, children: (0, jsx_runtime_1.jsx)(exports.SceneShapeFill, { content: element.content }) }, element.id ?? elementIndex);
                    const textStyle = { ...base, display: 'flex', alignItems: 'center', justifyContent: elementString(element, 'align', 'center') === 'left' ? 'flex-start' : elementString(element, 'align', 'center') === 'right' ? 'flex-end' : 'center', color: elementString(element, 'color', '#fff'), fontFamily: elementString(element, 'fontFamily', 'Manrope'), fontSize: mappedFontSize, fontWeight: elementNumber(element, 'fontWeight', 700), textAlign: elementString(element, 'align', 'center'), lineHeight: 1.18, textShadow: '0 2px 8px rgba(0,0,0,.55)', whiteSpace: 'pre-wrap' };
                    if (element.content.fitText === true) {
                        const { fontSize: _size, ...fitStyle } = textStyle;
                        return (0, jsx_runtime_1.jsx)(RichText_1.FitText, { value: elementText(element), baseFontSize: fontSize, minFontSize: 12, fontFamily: elementString(element, 'fontFamily', 'Manrope'), fontWeight: elementNumber(element, 'fontWeight', 700), textAlign: elementString(element, 'align', 'center'), verticalAlign: elementString(element, 'verticalAlign', 'center'), textBoxWidth: 100, textBoxHeight: 100, style: fitStyle, sceneElement: element }, element.id ?? elementIndex);
                    }
                    return (0, jsx_runtime_1.jsx)("div", { style: textStyle, children: (0, jsx_runtime_1.jsx)(exports.DynamicText, { value: elementText(element) }) }, element.id ?? elementIndex);
                }) }, layer.id ?? layerIndex) : null)] });
};
const normalizeSliceRect = (rect) => {
    const x = Number.isFinite(rect?.x) ? Math.max(0, Math.min(99, rect.x)) : 0;
    const y = Number.isFinite(rect?.y) ? Math.max(0, Math.min(99, rect.y)) : 0;
    const maxWidth = 100 - x;
    const maxHeight = 100 - y;
    const width = Number.isFinite(rect?.width) ? Math.max(1, Math.min(maxWidth, rect.width)) : maxWidth;
    const height = Number.isFinite(rect?.height) ? Math.max(1, Math.min(maxHeight, rect.height)) : maxHeight;
    return { x, y, width, height };
};
const normalizeOutputSlice = (slice, index) => ({
    id: slice && typeof slice.id === 'string' && slice.id ? slice.id : `slice-${index + 1}`,
    sourceRect: normalizeSliceRect(slice.sourceRect),
    targetRect: normalizeSliceRect(slice.targetRect),
});
const SceneRenderer = ({ scene, mode, logoImage, look, showSafeAreaGuide = false, playAudio = false, keyFill = false }) => {
    if (mode === 'black')
        return (0, jsx_runtime_1.jsx)("div", { "data-testid": "black-mode", style: { position: 'absolute', inset: 0, zIndex: 20, background: '#000', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 72, fontWeight: 700 }, children: "BLACK" });
    if (mode === 'logo')
        return (0, jsx_runtime_1.jsx)("div", { style: { position: 'absolute', inset: 0, zIndex: 20, background: '#000', display: 'grid', placeItems: 'center' }, children: logoImage ? (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(logoImage) || logoImage, alt: "Church logo", style: { maxWidth: '60%', maxHeight: '60%', objectFit: 'contain' } }) : (0, jsx_runtime_1.jsx)("span", { style: { color: '#fff', fontSize: 72, fontWeight: 700 }, children: "Church Logo" }) });
    const lookBackground = typeof look?.background === 'string' && (look.backgroundOverride === true || (look.backgroundOverride !== false && look.background.toLowerCase() !== '#111111')) ? look.background : undefined;
    const bg = keyFill ? 'transparent' : lookBackground || (typeof scene.theme?.bg === 'string' ? scene.theme.bg : look?.background || '#000');
    const backgroundImage = !keyFill && typeof scene.theme?.backgroundImage === 'string' ? scene.theme.backgroundImage : null;
    const sceneLook = keyFill && look?.layers ? { ...look, layers: look.layers.filter((layer) => layer !== 'background') } : look;
    const transition = scene.transition?.type;
    const transitionMs = Math.max(50, Math.min(5000, scene.transition?.durationMs || 350));
    const entranceAnimation = transition === 'cut' || !transition ? undefined : transition === 'slide' ? `sceneSlideIn ${transitionMs}ms ease-out both` : `sceneFadeIn ${transitionMs}ms ease-out both`;
    const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    const crop = look?.crop || {};
    const safeArea = look?.safeArea || {};
    const edgeBlend = look?.edgeBlend || {};
    const transform = look?.transform || {};
    const cropTop = clamp(crop.top, 0, 40, 0);
    const cropRight = clamp(crop.right, 0, 40, 0);
    const cropBottom = clamp(crop.bottom, 0, 40, 0);
    const cropLeft = clamp(crop.left, 0, 40, 0);
    const safeTop = clamp(safeArea.top, 0, 20, 5);
    const safeRight = clamp(safeArea.right, 0, 20, 5);
    const safeBottom = clamp(safeArea.bottom, 0, 20, 5);
    const safeLeft = clamp(safeArea.left, 0, 20, 5);
    const blendTop = clamp(edgeBlend.top, 0, 30, 0);
    const blendRight = clamp(edgeBlend.right, 0, 30, 0);
    const blendBottom = clamp(edgeBlend.bottom, 0, 30, 0);
    const blendLeft = clamp(edgeBlend.left, 0, 30, 0);
    const scale = clamp(transform.scale, 50, 200, 100) / 100;
    const offsetX = clamp(transform.offsetX, -50, 50, 0);
    const offsetY = clamp(transform.offsetY, -50, 50, 0);
    const rotation = [0, 90, 180, 270].includes(transform.rotation ?? 0) ? transform.rotation ?? 0 : 0;
    const mappedViewport = {
        position: 'absolute',
        left: `${-cropLeft}%`,
        top: `${-cropTop}%`,
        width: `${100 + cropLeft + cropRight}%`,
        height: `${100 + cropTop + cropBottom}%`,
        transform: `translate(${offsetX}%, ${offsetY}%) scale(${scale}) rotate(${rotation}deg)`,
        transformOrigin: 'center center',
    };
    const blendGradients = [
        blendLeft > 0 ? `linear-gradient(to right, #000 0%, transparent ${blendLeft}%)` : '',
        blendRight > 0 ? `linear-gradient(to left, #000 0%, transparent ${blendRight}%)` : '',
        blendTop > 0 ? `linear-gradient(to bottom, #000 0%, transparent ${blendTop}%)` : '',
        blendBottom > 0 ? `linear-gradient(to top, #000 0%, transparent ${blendBottom}%)` : '',
    ].filter(Boolean).join(', ');
    const slices = Array.isArray(look?.slices)
        ? look.slices.filter((slice) => Boolean(slice && typeof slice === 'object')).slice(0, 16).map(normalizeOutputSlice)
        : [];
    return (0, jsx_runtime_1.jsxs)("div", { "data-testid": "scene-output", style: { position: 'absolute', inset: 0, overflow: 'hidden', background: bg, animation: entranceAnimation, containerType: 'size' }, children: [(0, jsx_runtime_1.jsx)("div", { style: mappedViewport, children: slices.length ? slices.map((slice, index) => {
                    const source = slice.sourceRect;
                    const target = slice.targetRect;
                    return (0, jsx_runtime_1.jsx)("div", { style: { position: 'absolute', left: `${target.x}%`, top: `${target.y}%`, width: `${target.width}%`, height: `${target.height}%`, overflow: 'hidden' }, children: (0, jsx_runtime_1.jsx)(SceneCanvas, { scene: scene, look: sceneLook, background: bg, backgroundImage: backgroundImage, scaleX: 100 / source.width, scaleY: 100 / source.height, playAudio: playAudio && index === 0, audioMix: look?.audio, style: { position: 'absolute', left: `${-source.x / source.width * 100}%`, top: `${-source.y / source.height * 100}%`, width: `${100 / source.width * 100}%`, height: `${100 / source.height * 100}%` } }) }, `${slice.id}-${index}`);
                }) : (0, jsx_runtime_1.jsx)(SceneCanvas, { scene: scene, look: sceneLook, background: bg, backgroundImage: backgroundImage, playAudio: playAudio, audioMix: look?.audio, style: { position: 'absolute', inset: 0 } }) }), blendGradients && (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", style: { position: 'absolute', zIndex: 5, inset: 0, backgroundImage: blendGradients, pointerEvents: 'none' } }), showSafeAreaGuide && (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", style: { position: 'absolute', zIndex: 10, left: `${safeLeft}%`, right: `${safeRight}%`, top: `${safeTop}%`, bottom: `${safeBottom}%`, border: '1px dashed rgba(255, 224, 130, 0.88)', boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.3) inset', pointerEvents: 'none' } })] });
};
exports.SceneRenderer = SceneRenderer;
const StageOutput = ({ state, outId, logoImage }) => {
    const [now, setNow] = react_1.default.useState(Date.now());
    react_1.default.useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    if (state.mode === 'black')
        return (0, jsx_runtime_1.jsx)("div", { "data-testid": "black-mode", style: { position: 'fixed', inset: 0, background: '#000' } });
    if (state.mode === 'logo')
        return (0, jsx_runtime_1.jsx)("div", { style: { position: 'fixed', inset: 0, background: '#05080e', display: 'grid', placeItems: 'center' }, children: logoImage ? (0, jsx_runtime_1.jsx)("img", { src: toFileUrl(logoImage) || logoImage, alt: "Church logo", style: { maxWidth: '45%', maxHeight: '45%', objectFit: 'contain' } }) : (0, jsx_runtime_1.jsx)("strong", { style: { color: '#fff', fontSize: '6vh' }, children: "Church Logo" }) });
    const layout = state.stageLayout || presentation_1.DEFAULT_STAGE_LAYOUT;
    const scale = layout.fontScale || 1;
    const currentText = state.stage?.currentText || state.slideTitle || 'Waiting for current cue';
    const stageChords = layout.showChords ? state.stage?.chords : undefined;
    const showCurrentPanel = layout.showCurrent || Boolean(stageChords);
    const stageTimer = state.stage?.timer;
    const timerSeconds = stageTimer?.mode === 'elapsed' && stageTimer.startedAt
        ? Math.max(0, Math.floor((now - stageTimer.startedAt) / 1000))
        : stageTimer?.expiresAt
            ? Math.max(0, Math.ceil((stageTimer.expiresAt - now) / 1000))
            : null;
    const timerPrefix = stageTimer?.mode === 'elapsed' ? 'ELAPSED' : stageTimer?.label || 'TIMER';
    const clock = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return (0, jsx_runtime_1.jsxs)("div", { "data-testid": "stage-output", style: { position: 'fixed', inset: 0, display: 'grid', gridTemplateRows: 'auto minmax(0,1fr) auto', gap: '1.5vh', padding: '2vh 2vw', background: '#101827', color: '#f1f5fb', fontFamily: 'Manrope, sans-serif', overflow: 'hidden' }, children: [!window.worship && typeof document !== 'undefined' && !document.fullscreenElement && (0, jsx_runtime_1.jsx)("button", { className: "browser-output-fullscreen", onClick: () => void document.documentElement.requestFullscreen?.().catch(() => undefined), children: "Fullscreen" }), (0, jsx_runtime_1.jsxs)("header", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,.16)', paddingBottom: '1vh' }, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("strong", { style: { fontSize: `${2.2 * scale}vh`, letterSpacing: '.12em' }, children: "STAGE DISPLAY" }), (0, jsx_runtime_1.jsxs)("span", { style: { marginLeft: 18, color: '#aebbd0', fontSize: `${1.7 * scale}vh` }, children: ["Output ", outId, " ", state.stage?.progress ? `· Cue ${state.stage.progress.current} of ${state.stage.progress.total}` : ''] })] }), (0, jsx_runtime_1.jsxs)("div", { style: { display: 'flex', gap: '2vw', alignItems: 'center', color: '#b9c7da', fontSize: `${2 * scale}vh` }, children: [layout.showClock && (0, jsx_runtime_1.jsx)("span", { children: clock }), layout.showTimer && timerSeconds !== null && (0, jsx_runtime_1.jsxs)("strong", { style: { color: timerPrefix === 'ELAPSED' ? '#9aaaff' : timerSeconds <= 60 ? '#ffcf70' : '#9aaaff', fontVariantNumeric: 'tabular-nums' }, children: [timerPrefix, " \u00B7 ", Math.floor(timerSeconds / 60), ":", String(timerSeconds % 60).padStart(2, '0')] })] })] }), (0, jsx_runtime_1.jsxs)("main", { style: { display: 'grid', minHeight: 0, gridTemplateColumns: showCurrentPanel && (layout.showNext || layout.showNotes) ? 'minmax(0, 2fr) minmax(280px, 1fr)' : 'minmax(0, 1fr)', gap: '1.5vw' }, children: [showCurrentPanel && (0, jsx_runtime_1.jsxs)("section", { style: { display: 'grid', gridTemplateRows: stageChords ? layout.showCurrent ? 'auto auto minmax(0,1fr)' : 'auto' : 'auto minmax(0,1fr)', minHeight: 0, padding: '2vh 2vw', borderRadius: 12, background: '#172338', overflow: 'hidden' }, children: [layout.showCurrent && (0, jsx_runtime_1.jsxs)("span", { style: { color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }, children: ["CURRENT \u00B7 ", state.slideTitle || 'LIVE'] }), stageChords && (0, jsx_runtime_1.jsxs)("div", { "aria-label": "Song chords", style: { display: 'flex', alignItems: 'baseline', gap: '1vw', padding: '1vh 0', color: '#c9d3ff', fontSize: `${2.6 * scale}vh`, fontWeight: 700, letterSpacing: '.035em', whiteSpace: 'pre-wrap' }, children: [(0, jsx_runtime_1.jsx)("span", { style: { color: '#879ad1', fontSize: `${1.3 * scale}vh`, letterSpacing: '.12em' }, children: "CHORDS" }), (0, jsx_runtime_1.jsx)("strong", { children: stageChords })] }), layout.showCurrent && (0, jsx_runtime_1.jsx)("div", { style: { position: 'relative', minHeight: 0, display: 'grid', placeItems: 'center', overflow: 'hidden', fontSize: `${5 * scale}vh`, fontWeight: 700, lineHeight: 1.28, textAlign: 'center', whiteSpace: 'pre-wrap' }, children: state.scene ? (0, jsx_runtime_1.jsx)(exports.SceneRenderer, { scene: state.scene }) : (0, jsx_runtime_1.jsx)("span", { children: currentText }) })] }), (layout.showNext || layout.showNotes) && (0, jsx_runtime_1.jsxs)("section", { style: { display: 'grid', gridTemplateRows: `${layout.showNext && layout.showNotes ? '1fr 1fr' : '1fr'}`, gap: '1.5vh', minHeight: 0 }, children: [layout.showNext && (0, jsx_runtime_1.jsxs)("div", { style: { padding: '2vh 1.5vw', borderRadius: 12, background: '#1d2b41', overflow: 'hidden' }, children: [(0, jsx_runtime_1.jsx)("span", { style: { color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }, children: "NEXT" }), (0, jsx_runtime_1.jsx)("div", { style: { marginTop: '2vh', fontSize: `${3.2 * scale}vh`, fontWeight: 650, lineHeight: 1.25 }, children: state.stage?.nextText || 'No next cue' })] }), layout.showNotes && (0, jsx_runtime_1.jsxs)("div", { style: { padding: '2vh 1.5vw', borderRadius: 12, background: '#1d2b41', overflow: 'hidden' }, children: [(0, jsx_runtime_1.jsx)("span", { style: { color: '#91a9ce', fontSize: `${1.5 * scale}vh`, letterSpacing: '.14em' }, children: "NOTES" }), (0, jsx_runtime_1.jsx)("div", { style: { marginTop: '1.4vh', fontSize: `${2.4 * scale}vh`, lineHeight: 1.3, whiteSpace: 'pre-wrap' }, children: state.stage?.notes || 'No stage notes' }), layout.showMessage && state.stage?.message && (0, jsx_runtime_1.jsxs)("div", { style: { marginTop: '1.5vh', padding: '1vh 1vw', borderRadius: 8, background: 'rgba(255,190,65,.18)', color: '#ffcf70', fontSize: `${2.2 * scale}vh`, fontWeight: 700 }, children: ["STAGE MESSAGE \u00B7 ", state.stage.message] })] })] })] }), (0, jsx_runtime_1.jsxs)("footer", { style: { display: 'flex', justifyContent: 'space-between', color: '#91a9ce', fontSize: '1.6vh' }, children: [(0, jsx_runtime_1.jsx)("span", { children: state.stage?.progress ? `${Math.round(state.stage.progress.current / Math.max(1, state.stage.progress.total) * 100)}% through service` : 'Service progress' }), (0, jsx_runtime_1.jsx)("span", { children: "Stage only \u00B7 Not sent to audience" })] }), state.mode === 'fade-to-black' && (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", className: "output-fade-to-black" })] });
};
const OutputView = ({ outId, logoImage }) => {
    const storedLook = (0, store_1.useStore)((state) => state.looks?.[outId]) || {};
    const [state, setState] = react_1.default.useState({ slideTitle: 'Idle' });
    const [mediaActionVersion, setMediaActionVersion] = react_1.default.useState(0);
    const [sourceFrame, setSourceFrame] = react_1.default.useState(null);
    const pendingMediaActions = react_1.default.useRef([]);
    const videoRef = react_1.default.useRef(null);
    const stateSentAtRef = react_1.default.useRef(null);
    const stateReceivedAtRef = react_1.default.useRef(null);
    const renderedLatencyRef = react_1.default.useRef(null);
    react_1.default.useEffect(() => {
        const api = window.worship?.outputs;
        const local = !api && typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);
        const unsubscribe = [];
        const applyState = (payload) => {
            if (payload?.outputId === outId && payload?.state) {
                stateSentAtRef.current = Number.isFinite(Number(payload.sentAt)) ? Number(payload.sentAt) : Date.now();
                stateReceivedAtRef.current = performance.now();
                setState(payload.state);
            }
        };
        const onAction = (payload) => {
            const action = payload?.action;
            if (!action || (payload.outputId != null && payload.outputId !== outId))
                return;
            if (action.startsWith('MEDIA_')) {
                onMedia({ action: action.slice(6).toLowerCase(), seconds: payload.seconds });
                return;
            }
            if (action === 'BLACK') {
                setState((prev) => ({ ...prev, mode: 'black' }));
            }
            else if (action === 'FADE_TO_BLACK') {
                setState((prev) => ({ ...prev, mode: 'fade-to-black' }));
            }
            else if (action === 'LOGO') {
                setState((prev) => ({ ...prev, mode: 'logo' }));
            }
            else if (action === 'CLEAR') {
                setState((prev) => ({ ...prev, mode: undefined }));
            }
            else if (action === 'FULLSCREEN') {
                if (document.fullscreenElement)
                    void document.exitFullscreen?.().catch(() => undefined);
                else
                    void document.documentElement.requestFullscreen?.().catch(() => undefined);
            }
        };
        const onMedia = (payload) => { pendingMediaActions.current.push(payload); setMediaActionVersion((version) => version + 1); };
        if (typeof api?.onOutputState === 'function') {
            const cleanup = api.onOutputState(applyState);
            if (typeof cleanup === 'function')
                unsubscribe.push(cleanup);
        }
        if (typeof api?.onOutputAction === 'function') {
            const cleanup = api.onOutputAction(onAction);
            if (typeof cleanup === 'function')
                unsubscribe.push(cleanup);
        }
        if (typeof api?.onOutputMediaAction === 'function') {
            const cleanup = api.onOutputMediaAction(onMedia);
            if (typeof cleanup === 'function')
                unsubscribe.push(cleanup);
        }
        if (typeof api?.onSourceFrame === 'function')
            unsubscribe.push(api.onSourceFrame((frame) => { if (frame.outputId === outId)
                setSourceFrame(frame); }));
        else if (local)
            unsubscribe.push((0, liveSources_1.subscribeSourceFrames)(outId, setSourceFrame));
        if (local) {
            unsubscribe.push(browserOutput_1.browserOutputs.onState(applyState), browserOutput_1.browserOutputs.onAction(onAction));
            const cached = browserOutput_1.browserOutputs.getState(outId);
            if (cached)
                applyState(cached);
            browserOutput_1.browserOutputs.ready(outId);
        }
        if (typeof api?.ready === 'function')
            api.ready(outId);
        return () => unsubscribe.forEach((cleanup) => cleanup());
    }, [outId]);
    react_1.default.useLayoutEffect(() => {
        const sentAt = stateSentAtRef.current;
        const receivedAt = stateReceivedAtRef.current;
        if (sentAt === null || receivedAt === null)
            return;
        renderedLatencyRef.current = Math.max(0, Date.now() - sentAt + performance.now() - receivedAt);
        stateSentAtRef.current = null;
        stateReceivedAtRef.current = null;
    }, [state]);
    react_1.default.useEffect(() => {
        const reportPerformance = window.worship?.outputs?.reportPerformance;
        if (typeof reportPerformance !== 'function')
            return;
        let frameCount = 0;
        let sampleStartedAt = performance.now();
        let animationFrameId = 0;
        const sampleFrame = (now) => {
            frameCount += 1;
            const elapsed = now - sampleStartedAt;
            if (elapsed >= 1000) {
                reportPerformance({
                    framesPerSecond: frameCount * 1000 / elapsed,
                    renderLatencyMs: renderedLatencyRef.current,
                    measuredAt: Date.now(),
                });
                frameCount = 0;
                sampleStartedAt = now;
            }
            animationFrameId = window.requestAnimationFrame(sampleFrame);
        };
        animationFrameId = window.requestAnimationFrame(sampleFrame);
        return () => window.cancelAnimationFrame(animationFrameId);
    }, [outId]);
    react_1.default.useEffect(() => {
        if (!mediaActionVersion)
            return;
        const actions = pendingMediaActions.current.splice(0);
        if (!actions.length)
            return;
        window.requestAnimationFrame(() => {
            const mediaElements = Array.from(document.querySelectorAll('video, audio'));
            const seekWhenReady = (media, seconds) => {
                const seek = () => {
                    try {
                        media.currentTime = Number.isFinite(media.duration) ? Math.min(seconds, media.duration) : seconds;
                    }
                    catch { /* wait for the next transport command */ }
                };
                if (media.readyState === 0)
                    media.addEventListener('loadedmetadata', seek, { once: true });
                else
                    seek();
            };
            for (const { action, seconds } of actions) {
                for (const media of mediaElements) {
                    if (action === 'play')
                        void media.play().catch(() => undefined);
                    else if (action === 'pause')
                        media.pause();
                    else if (action === 'stop') {
                        if (media.readyState === 0)
                            media.addEventListener('loadedmetadata', () => { media.pause(); seekWhenReady(media, 0); }, { once: true });
                        else {
                            media.pause();
                            seekWhenReady(media, 0);
                        }
                    }
                    else if (action === 'seek' && Number.isFinite(seconds) && Number(seconds) >= 0)
                        seekWhenReady(media, Number(seconds));
                    else if (action === 'mute')
                        media.muted = true;
                    else if (action === 'unmute')
                        media.muted = false;
                }
            }
        });
    }, [mediaActionVersion, state.scene, state.mediaPath, state.mode]);
    const mode = state?.mode;
    const keyFill = state.role === 'key-fill';
    const perOutLook = state.look || storedLook;
    const slide = state?.slideTitle ?? 'Idle';
    const slideContent = state?.slideHtml ?? slide;
    const theme = state?.theme;
    const lookBg = perOutLook.background;
    // Determine background
    const bgImage = state?.mediaPath || (!keyFill ? theme?.backgroundImage : undefined);
    const bgColor = keyFill ? 'transparent' : lookBg ?? theme?.bg ?? (mode === 'black' ? '#000' : '#111');
    const textColor = theme?.color ?? '#fff';
    const fontSize = theme?.fontSize ?? 48;
    const fontFamily = theme?.fontFamily ?? 'Manrope';
    const fontWeight = theme?.fontWeight ?? 700;
    const textAlign = theme?.textAlign ?? 'center';
    const verticalAlign = theme?.verticalAlign ?? 'center';
    const textBoxWidth = theme?.textBoxWidth ?? 90;
    const textBoxHeight = theme?.textBoxHeight ?? 70;
    const mediaPlayback = state?.mediaPlayback || {};
    const fallbackAudioGain = outputAudioGain(perOutLook.audio, mediaPlayback.audioBus) * normalizeAudioGain(mediaPlayback.volume);
    const liveVideoLabel = state?.liveVideoLabel || 'Live Camera';
    const routedSource = state.routedSource;
    const sourceFrameMatches = sourceFrame?.outputId === outId && sourceFrame.sourceId === routedSource?.id;
    react_1.default.useEffect(() => {
        if (videoRef.current) {
            videoRef.current.playbackRate = mediaPlayback.playbackRate || 1;
            videoRef.current.volume = fallbackAudioGain;
        }
    }, [mediaPlayback.playbackRate, state?.mediaPath, fallbackAudioGain]);
    if ((0, outputRoles_1.isStageOutputRole)(state.role))
        return (0, jsx_runtime_1.jsx)(StageOutput, { state: state, outId: outId, logoImage: logoImage });
    // Check if background is a video
    const inferredType = (0, presentation_1.presentationMediaType)(bgImage, state?.mediaPath ? state?.mediaType : theme?.backgroundType) || 'image';
    const isVideo = inferredType === 'video';
    // Convert file path to file:// URL if needed
    const bgImageUrl = toFileUrl(bgImage);
    const layers = perOutLook.layers || ['background', 'media', 'slide_content'];
    const has = (layer) => layers.includes(layer);
    const hasVisibleProductionOverlay = (has('announcements') && Boolean(state.announcementText?.trim()))
        || (has('announcements') && Boolean(state.announcementImagePath?.trim()))
        || (has('props_overlays') && Boolean(state.propsText?.trim()))
        || (has('props_overlays') && Boolean(state.propsImagePath?.trim()))
        || (has('lower_thirds') && Boolean(state.lowerThirdText?.trim()))
        || (has('lower_thirds') && Boolean(state.lowerThirdImagePath?.trim()))
        || (has('alerts') && Boolean(state.alertText?.trim()))
        || (has('alerts') && Boolean(state.alertImagePath?.trim()));
    const geometry = state.geometry;
    const overscan = Math.max(0, Math.min(20, Number(geometry?.overscanPercent) || 0));
    const geometryRatio = geometry?.aspectRatio && geometry.aspectRatio !== 'FREE' ? geometry.aspectRatio : null;
    const geometryRatioValue = geometryRatio === '4:3' ? 4 / 3 : geometryRatio === '21:9' ? 21 / 9 : geometryRatio === '16:9' ? 16 / 9 : null;
    const overscanScale = overscan > 0 ? ` scale(${1 + overscan / 100})` : '';
    return ((0, jsx_runtime_1.jsxs)("div", { "data-testid": "output-root", "data-aspect-ratio": geometryRatio || 'FREE', style: geometryRatioValue ? {
            position: 'absolute',
            top: '50%',
            left: '50%',
            width: `min(100vw, calc(100vh * ${geometryRatioValue}))`,
            height: `min(100vh, calc(100vw / ${geometryRatioValue}))`,
            transform: `translate(-50%, -50%)${overscanScale}`,
            backgroundColor: bgColor,
            color: textColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden'
        } : {
            height: '100vh',
            width: '100%',
            transform: overscan > 0 ? `scale(${1 + overscan / 100})` : undefined,
            transformOrigin: 'center',
            backgroundColor: bgColor,
            color: textColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            overflow: 'hidden'
        }, children: [!window.worship && typeof document !== 'undefined' && !document.fullscreenElement && (0, jsx_runtime_1.jsx)("button", { className: "browser-output-fullscreen", onClick: () => void document.documentElement.requestFullscreen?.().catch(() => undefined), children: "Fullscreen" }), state.scene ? (0, jsx_runtime_1.jsx)(exports.SceneRenderer, { scene: state.scene, mode: mode, logoImage: logoImage, look: perOutLook, playAudio: true, keyFill: keyFill }, `${state.scene.id ?? 'scene'}-${state.scene.cueId ?? state.scene.title}`) : (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [has('background') && bgImageUrl && !isVideo && (0, jsx_runtime_1.jsx)(exports.PresentationBackground, { source: bgImageUrl, type: "image", gradient: theme?.gradient, opacity: theme?.opacity, blur: theme?.blur, style: { zIndex: 0 } }), has('background') && !bgImageUrl && theme?.gradient && (0, jsx_runtime_1.jsx)(exports.PresentationBackground, { gradient: theme.gradient, opacity: theme.opacity, blur: theme.blur, style: { zIndex: 0 } }), (state?.mediaPath ? has('media') : has('background')) && bgImageUrl && isVideo && ((0, jsx_runtime_1.jsx)("video", { ref: videoRef, src: bgImageUrl, autoPlay: true, loop: mediaPlayback.loop !== false, muted: mediaPlayback.muted !== false, playsInline: true, style: {
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            zIndex: 0
                        }, onError: (e) => {
                            e.currentTarget.style.display = 'none';
                        } })), (has('slide_content') || hasVisibleProductionOverlay) && (bgImageUrl || mode === 'black') && ((0, jsx_runtime_1.jsx)("div", { style: {
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            background: mode === 'black'
                                ? 'linear-gradient(180deg, rgba(0,0,0,0.92), rgba(0,0,0,0.7))'
                                : 'linear-gradient(180deg, rgba(12,18,32,0.35), rgba(0,0,0,0.55))',
                            zIndex: 1
                        } })), has('slide_content') && (0, jsx_runtime_1.jsx)("div", { style: {
                            position: 'absolute',
                            inset: 0,
                            zIndex: 2,
                            textAlign: 'center',
                            display: 'flex',
                            alignItems: verticalAlign === 'top' ? 'flex-start' : verticalAlign === 'bottom' ? 'flex-end' : 'center',
                            justifyContent: 'center',
                            padding: 0,
                            maxWidth: '100%',
                            textShadow: '2px 2px 8px rgba(0,0,0,0.8)'
                        }, children: mode === 'black' ? ((0, jsx_runtime_1.jsx)("div", { "data-testid": "black-mode", style: { fontSize: 72, fontWeight: 700 }, children: "BLACK" })) : mode === 'logo' ? (logoImage ? ((0, jsx_runtime_1.jsx)("img", { src: toFileUrl(logoImage) || logoImage, alt: "Church logo", style: { maxWidth: '60%', maxHeight: '60%', objectFit: 'contain', filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.35))' } })) : ((0, jsx_runtime_1.jsx)("div", { style: { fontSize: 72, fontWeight: 700 }, children: "Church Logo" }))) : ((0, jsx_runtime_1.jsx)(RichText_1.FitText, { value: slideContent, className: "output-fit", baseFontSize: fontSize, minFontSize: 12, lineHeight: 1.22, fontFamily: fontFamily, fontWeight: fontWeight, textAlign: textAlign, verticalAlign: verticalAlign, textBoxWidth: textBoxWidth, textBoxHeight: textBoxHeight, style: { color: textColor }, textBoxX: theme?.textBoxX, textBoxY: theme?.textBoxY, "aria-label": `Output ${outId} slide content` })) }), has('live_video') && ((0, jsx_runtime_1.jsxs)("div", { style: { position: 'absolute', right: 18, bottom: 18, zIndex: 5, width: 250, height: 140, borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(5,8,15,0.72)', overflow: 'hidden', boxShadow: '0 10px 24px rgba(0,0,0,0.28)' }, children: [(0, jsx_runtime_1.jsx)("div", { style: { position: 'absolute', inset: 0, background: bgImageUrl && isVideo ? 'rgba(0,0,0,0.18)' : 'linear-gradient(135deg, rgba(63,81,181,0.22), rgba(0,0,0,0.45))' } }), (0, jsx_runtime_1.jsxs)("div", { style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 12, color: '#fff' }, children: [(0, jsx_runtime_1.jsxs)("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#c8d0f0' }, children: [(0, jsx_runtime_1.jsx)("span", { children: "Live Feed" }), (0, jsx_runtime_1.jsx)("span", { style: { padding: '3px 7px', borderRadius: 999, background: 'rgba(255,255,255,0.12)' }, children: "On Air" })] }), (0, jsx_runtime_1.jsx)("div", { style: { fontSize: 18, fontWeight: 800, lineHeight: 1.1 }, children: liveVideoLabel }), (0, jsx_runtime_1.jsx)("div", { style: { fontSize: 11, color: '#c6cde8' }, children: bgImageUrl ? 'Media feed ready' : 'Camera input placeholder' })] }), bgImageUrl && isVideo && ((0, jsx_runtime_1.jsx)("video", { src: bgImageUrl, autoPlay: true, loop: mediaPlayback.loop !== false, muted: mediaPlayback.muted !== false, playsInline: true, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 } }))] }))] }), routedSource && mode !== 'black' && mode !== 'logo' && (0, jsx_runtime_1.jsx)("div", { className: `routed-source ${routedSource.layout === 'pip' ? 'pip' : 'full'}`, "aria-label": `${routedSource.label} routed source`, style: { position: 'absolute', inset: routedSource.layout === 'pip' ? 'auto 2% 3% auto' : 0, width: routedSource.layout === 'pip' ? '28%' : '100%', height: routedSource.layout === 'pip' ? '28%' : '100%', zIndex: 4, overflow: 'hidden', borderRadius: routedSource.layout === 'pip' ? 12 : 0, background: '#0b1220' }, children: routedSource.kind === 'network' && routedSource.url ? (0, jsx_runtime_1.jsx)("video", { src: routedSource.url, autoPlay: true, muted: true, playsInline: true, style: { width: '100%', height: '100%', objectFit: 'contain' }, onError: (event) => { event.currentTarget.dataset.failed = 'true'; } }) : sourceFrameMatches ? (0, jsx_runtime_1.jsx)("img", { src: sourceFrame.data, alt: routedSource.label, style: { width: '100%', height: '100%', objectFit: 'contain' } }) : (0, jsx_runtime_1.jsxs)("span", { style: { color: '#c6d4ef', position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }, children: ["Waiting for ", routedSource.label, "\u2026"] }) }), (0, jsx_runtime_1.jsx)(ProductionOverlayLayers, { state: state, look: perOutLook }), (0, jsx_runtime_1.jsxs)("div", { style: {
                    position: 'absolute',
                    top: 8,
                    left: 12,
                    fontSize: 10,
                    opacity: 0.3,
                    color: '#888',
                    zIndex: 10
                }, children: ["Output ", outId, " ", mode ? `| ${mode.toUpperCase()}` : ''] }), mode === 'fade-to-black' && (0, jsx_runtime_1.jsx)("div", { "aria-hidden": "true", className: "output-fade-to-black" })] }));
};
exports.OutputView = OutputView;
