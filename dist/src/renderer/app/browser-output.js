"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const client_1 = require("react-dom/client");
const OutputView_1 = require("./components/OutputView");
const liveSources_1 = require("../../shared/liveSources");
require("./styles.css");
const outputListeners = new Set();
const outputStateCache = new Map();
const sourceFrameListeners = new Set();
const mediaActionListeners = new Set();
const mediaPathKeys = new Set([
    'src', 'mediaPath', 'backgroundImage', 'poster', 'fillImagePath',
    'announcementImagePath', 'propsImagePath', 'lowerThirdImagePath', 'alertImagePath',
]);
function publishOutputState(payload) {
    const outputId = Number(payload?.outputId);
    if (!Number.isSafeInteger(outputId) || outputId < 1 || !payload?.state)
        return;
    const value = { ...payload, outputId, sentAt: payload.sentAt || Date.now() };
    outputStateCache.set(outputId, value);
    outputListeners.forEach((listener) => listener(value));
}
;
window.worship = {
    outputs: {
        onOutputState: (listener) => {
            outputListeners.add(listener);
            outputStateCache.forEach((payload) => listener(payload));
            return () => outputListeners.delete(listener);
        },
        onOutputAction: () => () => undefined,
        onSourceFrame: (listener) => { sourceFrameListeners.add(listener); return () => sourceFrameListeners.delete(listener); },
        onOutputMediaAction: (listener) => {
            mediaActionListeners.add(listener);
            return () => mediaActionListeners.delete(listener);
        },
        setState: () => undefined,
    },
};
function rewriteMediaPaths(value, token, outputId, key = '') {
    if (typeof value === 'string') {
        if (!value || !mediaPathKeys.has(key) || /^(?:https?:|data:|blob:)/i.test(value))
            return value;
        const url = new URL('/browser-output-media', window.location.origin);
        url.searchParams.set('token', token);
        url.searchParams.set('out', String(outputId));
        url.searchParams.set('path', value);
        return url.toString();
    }
    if (Array.isArray(value))
        return value.map((item) => rewriteMediaPaths(item, token, outputId));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, rewriteMediaPaths(child, token, outputId, childKey)]));
    }
    return value;
}
const BrowserOutputApp = () => {
    const query = react_1.default.useMemo(() => new URLSearchParams(window.location.search), []);
    const [outputId, setOutputId] = react_1.default.useState(() => {
        const parsed = Number(query.get('out') || 1);
        return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 64 ? parsed : 1;
    });
    const [role, setRole] = react_1.default.useState('monitor');
    const [token, setToken] = react_1.default.useState('');
    const [connectedRole, setConnectedRole] = react_1.default.useState(null);
    const [connectionState, setConnectionState] = react_1.default.useState('Enter a monitor or stage token to connect.');
    const [connectionError, setConnectionError] = react_1.default.useState('');
    const socketRef = react_1.default.useRef(null);
    react_1.default.useEffect(() => () => socketRef.current?.close(), []);
    const connect = (event) => {
        event.preventDefault();
        const pairingToken = token.trim();
        if (!pairingToken) {
            setConnectionError('Enter a pairing token.');
            return;
        }
        if (!Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64) {
            setConnectionError('Output ID must be between 1 and 64.');
            return;
        }
        socketRef.current?.close();
        setConnectionError('');
        setConnectionState('Connecting to the operator…');
        const socket = new WebSocket(`${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`);
        socketRef.current = socket;
        socket.onopen = () => {
            socket.send(JSON.stringify({ type: 'pair', role, token: pairingToken, outputId }));
            setConnectionState('Checking pairing token…');
        };
        socket.onmessage = (event) => {
            let message;
            try {
                message = JSON.parse(String(event.data || '{}'));
            }
            catch {
                return;
            }
            if (message.type === 'paired') {
                setConnectedRole(message.role === 'stage' ? 'stage' : 'monitor');
                setConnectionState(`Connected · ${message.role}`);
                setConnectionError('');
            }
            else if (message.type === 'error') {
                setConnectionError(String(message.message || 'Pairing failed.'));
                setConnectedRole(null);
            }
            else if (message.type === 'state') {
                const outId = Number(message.payload?.outId);
                if (Number.isSafeInteger(outId) && message.payload?.state) {
                    const state = rewriteMediaPaths(message.payload.state, pairingToken, outId);
                    publishOutputState({ outputId: outId, state, sentAt: Date.now() });
                }
            }
            else if (message.type === 'source-frame' && (0, liveSources_1.validSourceFrame)(message.payload)) {
                if (message.payload.outputId === outputId)
                    sourceFrameListeners.forEach((listener) => listener(message.payload));
            }
            else if (message.type === 'media-action') {
                const actionOutputId = Number(message.payload?.outputId);
                if (actionOutputId === outputId)
                    mediaActionListeners.forEach((listener) => listener(message.payload));
            }
        };
        socket.onerror = () => setConnectionError('Could not connect. Check that remote control is enabled and this browser can reach the operator.');
        socket.onclose = () => {
            setConnectedRole(null);
            setConnectionState('Disconnected from the operator.');
        };
    };
    if (connectedRole) {
        return (0, jsx_runtime_1.jsx)("div", { className: "browser-output-root", children: (0, jsx_runtime_1.jsx)(OutputView_1.OutputView, { outId: outputId }) });
    }
    return (0, jsx_runtime_1.jsx)("main", { className: "browser-output-pair", children: (0, jsx_runtime_1.jsxs)("form", { className: "browser-output-pair-card", onSubmit: connect, children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "LIVE OUTPUT" }), (0, jsx_runtime_1.jsx)("h1", { children: "Browser Output" }), (0, jsx_runtime_1.jsx)("p", { children: "Connect this browser to the operator's live output. Pair with a monitor token for audience outputs or a stage token for stage-only content." }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: "Output ID" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 1, max: 64, value: outputId, onChange: (event) => setOutputId(Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: "Pairing role" }), (0, jsx_runtime_1.jsxs)("select", { value: role, onChange: (event) => setRole(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "monitor", children: "Monitor \u00B7 audience outputs" }), (0, jsx_runtime_1.jsx)("option", { value: "stage", children: "Stage \u00B7 stage outputs only" })] })] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: role === 'stage' ? 'Stage view token' : 'Monitor token' }), (0, jsx_runtime_1.jsx)("input", { type: "password", autoComplete: "off", value: token, onChange: (event) => setToken(event.target.value) })] }), (0, jsx_runtime_1.jsx)("button", { type: "submit", children: "Connect output" }), (0, jsx_runtime_1.jsx)("div", { className: "browser-output-status", role: "status", children: connectionError || connectionState }), (0, jsx_runtime_1.jsx)("small", { children: "This connection is read-only. On a local network, traffic uses unencrypted HTTP/WebSocket." })] }) });
};
const root = document.getElementById('root');
if (root)
    (0, client_1.createRoot)(root).render((0, jsx_runtime_1.jsx)(BrowserOutputApp, {}));
