"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_STAGE_LAYOUT = exports.DEFAULT_PRODUCTION_OVERLAYS = exports.AUDIO_BUSES = exports.PRESENTATION_MASKS = exports.PRESENTATION_SCHEMA_VERSION = void 0;
exports.presentationMaskClipPath = presentationMaskClipPath;
exports.presentationElementFilter = presentationElementFilter;
exports.presentationGradientStops = presentationGradientStops;
exports.presentationAssetUrl = presentationAssetUrl;
exports.presentationElementFill = presentationElementFill;
exports.presentationFillAnimation = presentationFillAnimation;
exports.presentationFillAnimationDuration = presentationFillAnimationDuration;
exports.presentationFillLayers = presentationFillLayers;
exports.presentationFillLayerBackground = presentationFillLayerBackground;
exports.presentationElementFillStyle = presentationElementFillStyle;
exports.formatPlaybackTime = formatPlaybackTime;
exports.withTemplateElementKeys = withTemplateElementKeys;
exports.assertPresentationScene = assertPresentationScene;
exports.PRESENTATION_SCHEMA_VERSION = 1;
exports.PRESENTATION_MASKS = {
    none: undefined,
    circle: 'circle(50% at 50% 50%)',
    ellipse: 'ellipse(50% 42% at 50% 50%)',
    diamond: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
    hexagon: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)',
    rounded: 'inset(0 round 12%)',
};
const boundedEffect = (value, minimum, maximum, fallback) => {
    if (value === undefined || value === null || value === '')
        return fallback;
    const numericValue = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numericValue) ? Math.max(minimum, Math.min(maximum, numericValue)) : fallback;
};
function presentationMaskClipPath(value, settings = {}) {
    if (value === 'custom-polygon') {
        const sides = Math.round(boundedEffect(settings.maskSides, 3, 12, 6));
        const rotation = boundedEffect(settings.maskRotation, -180, 180, 0) * Math.PI / 180 - Math.PI / 2;
        const radius = 50 - boundedEffect(settings.maskInset, 0, 45, 0);
        const points = Array.from({ length: sides }, (_, index) => {
            const angle = rotation + index * Math.PI * 2 / sides;
            const x = (50 + Math.cos(angle) * radius).toFixed(2);
            const y = (50 + Math.sin(angle) * radius).toFixed(2);
            return `${x}% ${y}%`;
        });
        return `polygon(${points.join(', ')})`;
    }
    if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(exports.PRESENTATION_MASKS, value))
        return undefined;
    return exports.PRESENTATION_MASKS[value];
}
function presentationElementFilter(content) {
    const brightness = boundedEffect(content.brightness, 0, 200, 100);
    const contrast = boundedEffect(content.contrast, 0, 200, 100);
    const saturation = boundedEffect(content.saturation, 0, 200, 100);
    const hue = boundedEffect(content.hue, 0, 360, 0);
    const blur = boundedEffect(content.blur, 0, 20, 0);
    const filters = [
        brightness !== 100 ? `brightness(${brightness}%)` : '',
        contrast !== 100 ? `contrast(${contrast}%)` : '',
        saturation !== 100 ? `saturate(${saturation}%)` : '',
        hue !== 0 ? `hue-rotate(${hue}deg)` : '',
        blur !== 0 ? `blur(${blur}px)` : '',
    ].filter(Boolean);
    return filters.length ? filters.join(' ') : undefined;
}
const fillHex = (value, fallback) => typeof value === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : fallback;
function presentationGradientStops(content) {
    const rawStops = Array.isArray(content.fillStops) ? content.fillStops : [];
    const stops = rawStops.slice(0, 8).flatMap((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
            return [];
        const stop = entry;
        if (typeof stop.color !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(stop.color))
            return [];
        return [{ color: stop.color, position: boundedEffect(stop.position, 0, 100, 0) }];
    }).sort((left, right) => left.position - right.position);
    if (stops.length >= 2)
        return stops;
    return [
        { color: fillHex(content.fillColor, fillHex(content.fill, '#536dfe')), position: 0 },
        { color: fillHex(content.fillEndColor, '#101a2b'), position: 100 },
    ];
}
function presentationAssetUrl(input) {
    if (typeof input !== 'string' || !input.trim())
        return undefined;
    if (/^(https?:|file:)/i.test(input))
        return input;
    const normalized = input.replace(/\\/g, '/');
    const absolutePath = normalized.startsWith('/') ? normalized : `/${normalized}`;
    return encodeURI(`file://${absolutePath}`);
}
function presentationElementFill(content) {
    const mode = content.fillType;
    const first = fillHex(content.fillColor, fillHex(content.fill, '#536dfe'));
    if (mode === 'solid')
        return first;
    if (mode === 'linear') {
        const angle = boundedEffect(content.fillAngle, 0, 360, 135);
        return `linear-gradient(${angle}deg, ${presentationGradientStops(content).map((stop) => `${stop.color} ${stop.position}%`).join(', ')})`;
    }
    if (mode === 'radial')
        return `radial-gradient(circle, ${presentationGradientStops(content).map((stop) => `${stop.color} ${stop.position}%`).join(', ')})`;
    return typeof content.fill === 'string' && content.fill ? content.fill : '#536dfe';
}
function presentationFillAnimation(content) {
    return content.fillAnimation === 'drift' || content.fillAnimation === 'pulse' || content.fillAnimation === 'hue' ? content.fillAnimation : 'none';
}
function presentationFillAnimationDuration(content) {
    return boundedEffect(content.fillAnimationDuration, 2, 60, 12);
}
const FILL_BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light'];
function presentationFillLayers(content) {
    if (!Array.isArray(content.fillLayers))
        return [];
    return content.fillLayers.slice(0, 4).flatMap((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry))
            return [];
        const layer = entry;
        const kind = layer.kind === 'linear' || layer.kind === 'radial' ? layer.kind : 'solid';
        const blendMode = typeof layer.blendMode === 'string' && FILL_BLEND_MODES.includes(layer.blendMode) ? layer.blendMode : 'normal';
        return [{
                kind,
                color: fillHex(layer.color, '#ffffff'),
                secondColor: fillHex(layer.secondColor, '#536dfe'),
                angle: boundedEffect(layer.angle, 0, 360, 135),
                opacity: boundedEffect(layer.opacity, 0, 1, 0.35),
                blendMode,
            }];
    });
}
function presentationFillLayerBackground(layer) {
    if (layer.kind === 'linear')
        return `linear-gradient(${layer.angle}deg, ${layer.color}, ${layer.secondColor})`;
    if (layer.kind === 'radial')
        return `radial-gradient(circle, ${layer.color}, ${layer.secondColor})`;
    return layer.color;
}
function presentationElementFillStyle(content) {
    if (content.fillType !== 'image')
        return { background: presentationElementFill(content) };
    const imageUrl = presentationAssetUrl(content.fillImagePath);
    if (!imageUrl)
        return { background: fillHex(content.fillColor, '#536dfe') };
    const fit = content.fillImageFit === 'contain' || content.fillImageFit === 'tile' ? content.fillImageFit : 'cover';
    return {
        backgroundColor: fillHex(content.fillColor, '#101a2b'),
        backgroundImage: `url(${JSON.stringify(imageUrl)})`,
        backgroundPosition: 'center',
        backgroundSize: fit === 'tile' ? 'auto' : fit,
        backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat',
    };
}
exports.AUDIO_BUSES = ['program', 'music', 'voice', 'effects'];
function formatPlaybackTime(totalSeconds) {
    const seconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.ceil(totalSeconds)) : 0;
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;
    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
        : `${minutes}:${String(remainder).padStart(2, '0')}`;
}
function withTemplateElementKeys(scene) {
    const usedKeys = new Set();
    return {
        ...scene,
        layers: scene.layers.map((layer, layerIndex) => ({
            ...layer,
            elements: layer.elements.map((element, elementIndex) => {
                const currentKey = element.content?.templateKey;
                const baseKey = typeof currentKey === 'string' && currentKey.trim()
                    ? currentKey
                    : `template-element-${layerIndex + 1}-${elementIndex + 1}`;
                let templateKey = baseKey;
                let suffix = 2;
                while (usedKeys.has(templateKey))
                    templateKey = `${baseKey}-${suffix++}`;
                usedKeys.add(templateKey);
                return { ...element, content: { ...element.content, templateKey } };
            }),
        })),
    };
}
exports.DEFAULT_PRODUCTION_OVERLAYS = {
    announcementText: '',
    announcementImagePath: '',
    propsText: '',
    propsImagePath: '',
    lowerThirdText: '',
    lowerThirdImagePath: '',
    alertText: '',
    alertImagePath: '',
};
exports.DEFAULT_STAGE_LAYOUT = {
    showCurrent: true,
    showChords: false,
    showNext: true,
    showNotes: true,
    showMessage: true,
    showClock: true,
    showTimer: true,
    fontScale: 1,
};
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
function assertPresentationScene(value) {
    if (!isRecord(value))
        throw new Error('Scene must be an object.');
    if (value.version !== exports.PRESENTATION_SCHEMA_VERSION)
        throw new Error('Unsupported scene version.');
    if (!Number.isSafeInteger(value.projectId) || Number(value.projectId) < 1)
        throw new Error('Scene projectId is invalid.');
    if (value.id !== undefined && (!Number.isSafeInteger(value.id) || Number(value.id) < 1))
        throw new Error('Scene id is invalid.');
    if (value.cueId !== undefined && value.cueId !== null && (!Number.isSafeInteger(value.cueId) || Number(value.cueId) < 1))
        throw new Error('Scene cueId is invalid.');
    if (typeof value.title !== 'string' || value.title.length > 500)
        throw new Error('Scene title must be 500 characters or fewer.');
    if (!isRecord(value.canvas) || !isFiniteNumber(value.canvas.width) || !isFiniteNumber(value.canvas.height) || value.canvas.width <= 0 || value.canvas.height <= 0 || value.canvas.width > 32768 || value.canvas.height > 32768) {
        throw new Error('Scene canvas dimensions are invalid.');
    }
    if (!Array.isArray(value.layers) || value.layers.length > 128)
        throw new Error('Scene layers are invalid.');
    const validTypes = ['text', 'scripture', 'image', 'video', 'shape', 'timer', 'audio', 'overlay'];
    let totalElements = 0;
    for (const layer of value.layers) {
        if (!isRecord(layer) || typeof layer.name !== 'string' || layer.name.length > 200 || typeof layer.visible !== 'boolean' || typeof layer.locked !== 'boolean' || !isFiniteNumber(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 || typeof layer.blendMode !== 'string' || !Array.isArray(layer.elements)) {
            throw new Error('Scene layer is invalid.');
        }
        totalElements += layer.elements.length;
        if (totalElements > 2000)
            throw new Error('Scene contains too many elements.');
        for (const element of layer.elements) {
            if (!isRecord(element) || !validTypes.includes(element.type) || !isFiniteNumber(element.x) || !isFiniteNumber(element.y) || !isFiniteNumber(element.width) || !isFiniteNumber(element.height) || !isFiniteNumber(element.rotation) || typeof element.visible !== 'boolean' || typeof element.locked !== 'boolean' || !isFiniteNumber(element.opacity) || element.opacity < 0 || element.opacity > 1 || !isRecord(element.content)) {
                throw new Error('Scene element is invalid.');
            }
        }
    }
    const encoded = JSON.stringify(value);
    if (encoded.length > 10000000)
        throw new Error('Scene data exceeds the 10 MB limit.');
}
