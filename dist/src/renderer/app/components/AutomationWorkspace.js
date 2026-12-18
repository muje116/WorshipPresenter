"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AutomationWorkspace = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importDefault(require("react"));
const AutomationScheduling_1 = require("./AutomationScheduling");
const presentations_1 = require("../services/presentations");
const midiInput_1 = require("../services/midiInput");
const dmx_1 = require("../../../shared/dmx");
const midiOutput_1 = require("../../../shared/midiOutput");
const midiOutput_2 = require("../services/midiOutput");
const INITIAL_OSC_INPUT_CONFIG = {
    enabled: false,
    port: 8001,
    allowLan: false,
    mappings: [{ id: 'cue-next', address: '/worship/cue/next', action: 'cue.next' }],
    feedback: { enabled: false, host: '127.0.0.1', port: 8000, addressPrefix: '/worship' },
};
const INITIAL_MIDI_INPUT_CONFIG = { enabled: false, deviceId: '', deviceName: '', mappings: [] };
const ACTIONS = [
    { type: 'cue.select', label: 'Select cue' },
    { type: 'cue.live', label: 'Take current preview live' },
    { type: 'cue.next', label: 'Go live to next cue' },
    { type: 'cue.previous', label: 'Go live to previous cue' },
    { type: 'macro.run', label: 'Run another macro' },
    { type: 'osc.send', label: 'Send OSC message' },
    { type: 'midi.send', label: 'Send MIDI message' },
    { type: 'dmx.send', label: 'Send DMX (Art-Net)' },
    { type: 'output.black', label: 'Black outputs' },
    { type: 'output.logo', label: 'Show logo' },
    { type: 'output.clear', label: 'Clear output override' },
    { type: 'media.play', label: 'Play output media' },
    { type: 'media.pause', label: 'Pause output media' },
    { type: 'media.stop', label: 'Stop output media' },
    { type: 'media.seek', label: 'Seek output media (seconds)' },
    { type: 'media.mute', label: 'Mute output media' },
    { type: 'media.unmute', label: 'Unmute output media' },
    { type: 'stage.message', label: 'Stage message' },
    { type: 'timer.start', label: 'Start countdown (seconds)' },
    { type: 'timer.stop', label: 'Stop countdown' },
    { type: 'delay', label: 'Wait (milliseconds)' },
];
const describeAction = (action, cues, macros) => {
    if (action.type === 'cue.select')
        return `Select ${cues.find((cue) => cue.id === Number(action.value))?.title || 'cue'}`;
    if (action.type === 'macro.run')
        return `Run ${macros.find((macro) => macro.id === Number(action.value))?.name || 'macro'}`;
    if (action.type === 'dmx.send')
        return `Send Art-Net universe ${String(action.universe ?? 0)} from channel ${String(action.startChannel ?? 1)}`;
    if (action.type === 'osc.send')
        return `Send OSC ${String(action.address || '/address')} to ${String(action.host || 'host')}:${String(action.port || 8000)}`;
    const label = ACTIONS.find((item) => item.type === action.type)?.label || action.type;
    return action.value == null || action.value === '' ? label : `${label}: ${String(action.value)}`;
};
const AutomationWorkspace = ({ projectId, cues, onRun, onTimerChange }) => {
    const [macros, setMacros] = react_1.default.useState([]);
    const [timers, setTimers] = react_1.default.useState([]);
    const [selectedTimerId, setSelectedTimerId] = react_1.default.useState(null);
    const [timerName, setTimerName] = react_1.default.useState('New Timer');
    const [timerMode, setTimerMode] = react_1.default.useState('countdown');
    const [timerSeconds, setTimerSeconds] = react_1.default.useState(300);
    const [timerBusy, setTimerBusy] = react_1.default.useState(false);
    const [timerMessage, setTimerMessage] = react_1.default.useState('');
    const [selectedId, setSelectedId] = react_1.default.useState(null);
    const [name, setName] = react_1.default.useState('New Macro');
    const [actions, setActions] = react_1.default.useState([]);
    const [busy, setBusy] = react_1.default.useState(false);
    const [message, setMessage] = react_1.default.useState('');
    const [oscInputConfig, setOscInputConfig] = react_1.default.useState(INITIAL_OSC_INPUT_CONFIG);
    const [oscInputStatus, setOscInputStatus] = react_1.default.useState({ enabled: false, active: false, port: 8001, host: '127.0.0.1', mappingCount: 0 });
    const [oscInputBusy, setOscInputBusy] = react_1.default.useState(false);
    const [oscInputMessage, setOscInputMessage] = react_1.default.useState('');
    const [oscFeedbackBusy, setOscFeedbackBusy] = react_1.default.useState(false);
    const [oscFeedbackMessage, setOscFeedbackMessage] = react_1.default.useState('');
    const [midiInputConfig, setMidiInputConfig] = react_1.default.useState(INITIAL_MIDI_INPUT_CONFIG);
    const [midiInputDevices, setMidiInputDevices] = react_1.default.useState([]);
    const [midiInputStatus, setMidiInputStatus] = react_1.default.useState(() => (0, midiInput_1.getMidiInputStatus)());
    const [midiInputBusy, setMidiInputBusy] = react_1.default.useState(false);
    const [midiInputMessage, setMidiInputMessage] = react_1.default.useState('');
    const [midiOutputConfig, setMidiOutputConfig] = react_1.default.useState(midiOutput_1.DEFAULT_MIDI_OUTPUT_CONFIG);
    const [midiOutputDevices, setMidiOutputDevices] = react_1.default.useState([]);
    const [midiOutputStatus, setMidiOutputStatus] = react_1.default.useState(midiOutput_2.getMidiOutputStatus);
    const [midiOutputBusy, setMidiOutputBusy] = react_1.default.useState(false);
    const [midiOutputMessage, setMidiOutputMessage] = react_1.default.useState('');
    const selectedMacro = macros.find((item) => item.id === selectedId);
    const selectedTimer = timers.find((item) => item.id === selectedTimerId);
    const activeTimer = timers.find((item) => item.active);
    const updateAction = (index, patch) => {
        setActions((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
    };
    const projectGeneration = react_1.default.useRef(0);
    const refresh = react_1.default.useCallback(async () => {
        const generation = ++projectGeneration.current;
        if (!projectId) {
            setMacros([]);
            setTimers([]);
            return;
        }
        try {
            const [macroRows, timerRows] = await Promise.all([presentations_1.presentationService.listMacros(projectId), presentations_1.presentationService.listTimers(projectId)]);
            if (generation !== projectGeneration.current)
                return;
            setMacros(macroRows);
            setTimers(timerRows);
        }
        catch (error) {
            if (generation === projectGeneration.current)
                setMessage(String(error));
        }
    }, [projectId]);
    react_1.default.useEffect(() => {
        setSelectedId(null);
        setName('New Macro');
        setActions([]);
        setSelectedTimerId(null);
        setTimerName('New Timer');
        setTimerMode('countdown');
        setTimerSeconds(300);
        setMacros([]);
        setTimers([]);
        void refresh();
    }, [projectId, refresh]);
    react_1.default.useEffect(() => {
        let cancelled = false;
        if (!window.worship?.devices?.getOscInputConfig)
            return;
        Promise.all([window.worship.devices.getOscInputConfig(), window.worship.devices.getOscInputStatus()])
            .then(([config, status]) => {
            if (cancelled)
                return;
            setOscInputConfig(config);
            setOscInputStatus(status);
        })
            .catch((error) => { if (!cancelled)
            setOscInputMessage(`OSC input settings could not load: ${String(error)}`); });
        return () => { cancelled = true; };
    }, []);
    react_1.default.useEffect(() => {
        let cancelled = false;
        const unsubscribe = (0, midiInput_1.subscribeMidiInputStatus)((status) => { if (!cancelled)
            setMidiInputStatus(status); });
        window.worship?.devices?.getMidiInputConfig?.()
            ?.then((config) => { if (!cancelled)
            setMidiInputConfig(config); })
            ?.catch((error) => { if (!cancelled)
            setMidiInputMessage(`MIDI settings could not load: ${String(error)}`); });
        return () => { cancelled = true; unsubscribe(); };
    }, []);
    react_1.default.useEffect(() => {
        let cancelled = false;
        const unsubscribe = (0, midiOutput_2.subscribeMidiOutputStatus)((next) => { if (!cancelled)
            setMidiOutputStatus(next); });
        (0, midiOutput_2.readMidiOutputConfig)().then((config) => { if (!cancelled)
            setMidiOutputConfig(config); }).catch((error) => { if (!cancelled)
            setMidiOutputMessage(String(error)); });
        return () => { cancelled = true; unsubscribe(); };
    }, []);
    const discoverMidiOutputs = async () => {
        setMidiOutputBusy(true);
        try {
            const devices = await (0, midiOutput_2.requestMidiOutputs)();
            setMidiOutputDevices(devices);
            setMidiOutputConfig((current) => !devices.length || devices.some((device) => device.id === current.deviceId) ? current : { ...current, deviceId: devices[0].id, deviceName: devices[0].name });
            setMidiOutputMessage(devices.length ? `Found ${devices.length} MIDI output${devices.length === 1 ? '' : 's'}` : 'No MIDI output devices are connected.');
        }
        catch (error) {
            setMidiOutputMessage(String(error));
        }
        finally {
            setMidiOutputBusy(false);
        }
    };
    const applyMidiOutput = async (enabled) => {
        setMidiOutputBusy(true);
        try {
            const saved = await (0, midiOutput_2.saveMidiOutputConfig)({ ...midiOutputConfig, enabled });
            setMidiOutputConfig(saved);
            const status = await (0, midiOutput_2.configureMidiOutput)(saved);
            setMidiOutputStatus(status);
            setMidiOutputMessage(enabled ? `Connected to ${status.deviceName}` : 'MIDI output stopped.');
        }
        catch (error) {
            setMidiOutputMessage(String(error));
        }
        finally {
            setMidiOutputBusy(false);
        }
    };
    const sendMidiTest = async () => {
        setMidiOutputBusy(true);
        try {
            const result = await (0, midiOutput_2.testMidiOutput)(midiOutputConfig.message);
            setMidiOutputMessage(`MIDI test sent: ${result.bytes.join(', ')}`);
        }
        catch (error) {
            setMidiOutputMessage(String(error));
        }
        finally {
            setMidiOutputBusy(false);
        }
    };
    const midiFields = (message, change, prefix) => (0, jsx_runtime_1.jsxs)("div", { className: "automation-midi-fields", children: [(0, jsx_runtime_1.jsxs)("select", { "aria-label": `${prefix} message type`, value: message.messageType, onChange: (event) => change({ messageType: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "note", children: "Note-on" }), (0, jsx_runtime_1.jsx)("option", { value: "control-change", children: "Control change" }), (0, jsx_runtime_1.jsx)("option", { value: "program-change", children: "Program change" })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Channel", (0, jsx_runtime_1.jsx)("input", { "aria-label": `${prefix} channel`, type: "number", min: 1, max: 16, value: message.channel, onChange: (event) => change({ channel: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Number", (0, jsx_runtime_1.jsx)("input", { "aria-label": `${prefix} number`, type: "number", min: 0, max: 127, value: message.number, onChange: (event) => change({ number: Number(event.target.value) }) })] }), message.messageType !== 'program-change' && (0, jsx_runtime_1.jsxs)("label", { children: ["Value", (0, jsx_runtime_1.jsx)("input", { "aria-label": `${prefix} value`, type: "number", min: 0, max: 127, value: message.value, onChange: (event) => change({ value: Number(event.target.value) }) })] })] });
    const selectMacro = (macro) => {
        setSelectedId(macro.id);
        setName(macro.name);
        setActions(macro.actions);
        setMessage('');
    };
    const createNew = () => {
        setSelectedId(null);
        setName('New Macro');
        setActions([]);
        setMessage('Unsaved macro');
    };
    const save = async () => {
        if (!projectId)
            return;
        setBusy(true);
        try {
            const saved = await presentations_1.presentationService.saveMacro({ projectId, id: selectedId ?? undefined, name, actions });
            await refresh();
            selectMacro(saved);
            setMessage('Macro saved');
        }
        catch (error) {
            setMessage(`Save failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        if (!projectId || selectedId == null)
            return;
        setBusy(true);
        try {
            await presentations_1.presentationService.deleteMacro(projectId, selectedId);
            setSelectedId(null);
            setName('New Macro');
            setActions([]);
            await refresh();
            setMessage('Macro deleted');
        }
        catch (error) {
            setMessage(`Delete failed: ${String(error)}`);
        }
        finally {
            setBusy(false);
        }
    };
    const newTimer = () => {
        if (!projectId)
            return;
        setSelectedTimerId(null);
        setTimerName('New Timer');
        setTimerMode('countdown');
        setTimerSeconds(300);
        setTimerMessage('Unsaved timer');
    };
    const editTimer = (timer) => {
        setSelectedTimerId(timer.id);
        setTimerName(timer.name);
        setTimerMode(timer.mode);
        setTimerSeconds(timer.durationSeconds);
        setTimerMessage('');
    };
    const saveTimer = async () => {
        if (!projectId)
            return;
        setTimerBusy(true);
        try {
            const saved = await presentations_1.presentationService.saveTimer({ projectId, id: selectedTimerId ?? undefined, name: timerName, mode: timerMode, durationSeconds: timerSeconds });
            if (selectedTimer?.active)
                onTimerChange(null);
            setSelectedTimerId(saved.id);
            await refresh();
            setTimerMessage('Timer saved');
        }
        catch (error) {
            setTimerMessage(`Save failed: ${String(error)}`);
        }
        finally {
            setTimerBusy(false);
        }
    };
    const removeTimer = async () => {
        if (!projectId || selectedTimerId == null)
            return;
        setTimerBusy(true);
        try {
            await presentations_1.presentationService.deleteTimer(projectId, selectedTimerId);
            if (selectedTimer?.active)
                onTimerChange(null);
            setSelectedTimerId(null);
            setTimerName('New Timer');
            await refresh();
            setTimerMessage('Timer deleted');
        }
        catch (error) {
            setTimerMessage(`Delete failed: ${String(error)}`);
        }
        finally {
            setTimerBusy(false);
        }
    };
    const startTimer = async (timer) => {
        if (!projectId)
            return;
        setTimerBusy(true);
        try {
            const active = await presentations_1.presentationService.startTimer(projectId, timer.id);
            onTimerChange(active);
            await refresh();
            setTimerMessage(`${active.name} started`);
        }
        catch (error) {
            setTimerMessage(`Timer could not start: ${String(error)}`);
        }
        finally {
            setTimerBusy(false);
        }
    };
    const stopTimer = async () => {
        if (!projectId)
            return;
        setTimerBusy(true);
        try {
            await presentations_1.presentationService.stopTimers(projectId);
            onTimerChange(null);
            await refresh();
            setTimerMessage('Timer stopped');
        }
        catch (error) {
            setTimerMessage(`Timer could not stop: ${String(error)}`);
        }
        finally {
            setTimerBusy(false);
        }
    };
    const updateOscRule = (index, patch) => {
        setOscInputConfig((current) => ({ ...current, mappings: current.mappings.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule) }));
    };
    const applyOscInputConfig = async (enabled) => {
        setOscInputBusy(true);
        setOscInputMessage('');
        try {
            const result = enabled
                ? await window.worship.devices.configureOscInput({ ...oscInputConfig, enabled: true })
                : await window.worship.devices.stopOscInput();
            setOscInputConfig(result.config);
            setOscInputStatus(result.status);
            setOscInputMessage(enabled ? `Listening on ${result.status.host}:${result.status.port}` : 'OSC input stopped. Unsaved edits were discarded.');
        }
        catch (error) {
            setOscInputMessage(`OSC input could not ${enabled ? 'start' : 'stop'}: ${String(error)}`);
            const [config, status] = await Promise.all([
                window.worship.devices.getOscInputConfig().catch(() => oscInputConfig),
                window.worship.devices.getOscInputStatus().catch(() => oscInputStatus),
            ]);
            setOscInputConfig(config);
            setOscInputStatus(status);
        }
        finally {
            setOscInputBusy(false);
        }
    };
    const saveOscFeedbackConfig = async () => {
        setOscFeedbackBusy(true);
        setOscFeedbackMessage('');
        try {
            const feedback = await window.worship.devices.configureOscFeedback(oscInputConfig.feedback);
            setOscInputConfig((current) => ({ ...current, feedback }));
            setOscFeedbackMessage(feedback.enabled ? 'Feedback settings saved' : 'Feedback disabled and settings saved');
        }
        catch (error) {
            setOscFeedbackMessage(`Feedback settings could not save: ${String(error)}`);
        }
        finally {
            setOscFeedbackBusy(false);
        }
    };
    const sendOscFeedbackTest = async () => {
        setOscFeedbackBusy(true);
        setOscFeedbackMessage('');
        try {
            const feedback = await window.worship.devices.configureOscFeedback(oscInputConfig.feedback);
            setOscInputConfig((current) => ({ ...current, feedback }));
            const result = await window.worship.devices.testOscFeedback();
            setOscFeedbackMessage(`Test sent to ${result.host}:${result.port}${result.address}`);
        }
        catch (error) {
            setOscFeedbackMessage(`Test message failed: ${String(error)}`);
        }
        finally {
            setOscFeedbackBusy(false);
        }
    };
    const updateMidiRule = (index, patch) => {
        setMidiInputConfig((current) => ({ ...current, mappings: current.mappings.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule) }));
    };
    const discoverMidiInputs = async () => {
        setMidiInputBusy(true);
        setMidiInputMessage('');
        try {
            const devices = await (0, midiInput_1.requestMidiInputs)();
            setMidiInputDevices(devices);
            setMidiInputConfig((current) => {
                if (devices.some((device) => device.id === current.deviceId) || !devices.length)
                    return current;
                return { ...current, deviceId: devices[0].id, deviceName: devices[0].name };
            });
            setMidiInputMessage(devices.length ? `Found ${devices.length} MIDI input${devices.length === 1 ? '' : 's'}` : 'No MIDI input devices are connected.');
        }
        catch (error) {
            setMidiInputDevices([]);
            setMidiInputMessage(`MIDI access could not open: ${String(error)}`);
        }
        finally {
            setMidiInputBusy(false);
        }
    };
    const applyMidiInputConfig = async (enabled) => {
        setMidiInputBusy(true);
        setMidiInputMessage('');
        try {
            if (!enabled) {
                const status = await (0, midiInput_1.stopMidiInput)();
                const config = await window.worship.devices.configureMidiInput({ ...midiInputConfig, enabled: false });
                setMidiInputConfig(config);
                setMidiInputStatus(status);
                setMidiInputMessage('MIDI input stopped.');
                return;
            }
            const selectedDevice = midiInputDevices.find((device) => device.id === midiInputConfig.deviceId);
            const requestedConfig = { ...midiInputConfig, enabled: true, deviceName: selectedDevice?.name || midiInputConfig.deviceName };
            const savedConfig = await window.worship.devices.configureMidiInput(requestedConfig);
            setMidiInputConfig(savedConfig);
            const status = await (0, midiInput_1.startMidiInput)(savedConfig, (action) => {
                void window.worship.devices.triggerMidiAction(action).catch((error) => console.warn('MIDI mapped action was rejected:', error));
            });
            setMidiInputStatus(status);
            setMidiInputMessage(`Listening to ${status.deviceName}`);
        }
        catch (error) {
            await (0, midiInput_1.stopMidiInput)().catch(() => undefined);
            const config = await window.worship.devices.configureMidiInput({ ...midiInputConfig, enabled: false }).catch(() => ({ ...midiInputConfig, enabled: false }));
            setMidiInputConfig(config);
            setMidiInputStatus((0, midiInput_1.getMidiInputStatus)());
            setMidiInputMessage(`MIDI input could not start: ${String(error)}`);
        }
        finally {
            setMidiInputBusy(false);
        }
    };
    const oscInputActions = [
        { value: 'cue.next', label: 'Go live to next cue' },
        { value: 'cue.previous', label: 'Go live to previous cue' },
        { value: 'cue.live', label: 'Take current preview live' },
        { value: 'output.black', label: 'Black outputs' },
        { value: 'output.logo', label: 'Show logo' },
        { value: 'output.clear', label: 'Clear output override' },
        { value: 'timer.start:300', label: 'Start 5 minute timer' },
        { value: 'timer.stop', label: 'Stop timer' },
        ...macros.map((macro) => ({ value: `macro.run:${macro.id}`, label: `Run macro · ${macro.name}` })),
    ];
    const midiInputActions = oscInputActions;
    return (0, jsx_runtime_1.jsxs)("div", { className: "automation-workspace", children: [(0, jsx_runtime_1.jsxs)("header", { className: "automation-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "AUTOMATION" }), (0, jsx_runtime_1.jsx)("h2", { children: "Macros and cue actions" }), (0, jsx_runtime_1.jsx)("p", { children: "Build repeatable sequences for cue navigation, stage messages, timers, output controls, and OSC/MIDI device messages. OSC uses UDP and does not receive confirmation from the device." })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !projectId, onClick: createNew, children: "+ New Macro" })] }), !projectId && (0, jsx_runtime_1.jsx)("div", { className: "scene-status", children: "Create or select a desktop project to save macros and timers. MIDI output and device controls remain available." }), (0, jsx_runtime_1.jsxs)("div", { className: "automation-grid", children: [(0, jsx_runtime_1.jsxs)("aside", { className: "automation-list panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Saved macros" }), (0, jsx_runtime_1.jsx)("small", { children: macros.length })] }), macros.map((macro) => (0, jsx_runtime_1.jsxs)("button", { className: `automation-macro-button ${selectedId === macro.id ? 'active' : ''}`, onClick: () => selectMacro(macro), children: [(0, jsx_runtime_1.jsx)("strong", { children: macro.name }), (0, jsx_runtime_1.jsxs)("small", { children: [macro.actions.length, " action", macro.actions.length === 1 ? '' : 's'] })] }, macro.id)), !macros.length && (0, jsx_runtime_1.jsx)("div", { className: "scene-inspector-empty", children: "No macros saved for this project." })] }), (0, jsx_runtime_1.jsxs)("section", { className: "automation-editor panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: selectedMacro ? 'Edit macro' : 'Create macro' }), (0, jsx_runtime_1.jsx)("span", { className: "scene-status", children: message })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Name" }), (0, jsx_runtime_1.jsx)("input", { value: name, onChange: (event) => setName(event.target.value), maxLength: 200 })] }), (0, jsx_runtime_1.jsxs)("div", { className: "panel-header automation-actions-heading", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Ordered actions" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => setActions((current) => [...current, { type: 'output.clear' }]), children: "+ Add action" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "automation-action-list", children: [actions.map((action, index) => (0, jsx_runtime_1.jsxs)("div", { className: "automation-action-row", children: [(0, jsx_runtime_1.jsx)("span", { className: "automation-action-index", children: String(index + 1).padStart(2, '0') }), (0, jsx_runtime_1.jsx)("select", { value: action.type, onChange: (event) => {
                                                    const type = event.target.value;
                                                    updateAction(index, type === 'osc.send'
                                                        ? { type, host: '127.0.0.1', port: 8000, address: '/worship', valueType: 'none', value: '' }
                                                        : type === 'midi.send' ? { type, messageType: 'note', channel: 1, number: 60, value: 127 } : type === 'dmx.send' ? { type, ...dmx_1.DEFAULT_DMX_CONFIG } : { type, value: undefined });
                                                }, children: ACTIONS.map((entry) => (0, jsx_runtime_1.jsx)("option", { value: entry.type, children: entry.label }, entry.type)) }), action.type === 'cue.select'
                                                ? (0, jsx_runtime_1.jsxs)("select", { value: String(action.value ?? ''), onChange: (event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: Number(event.target.value) } : item)), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Choose cue" }), cues.map((cue) => (0, jsx_runtime_1.jsx)("option", { value: cue.id, children: cue.title }, cue.id))] })
                                                : action.type === 'macro.run'
                                                    ? (0, jsx_runtime_1.jsxs)("select", { value: String(action.value ?? ''), onChange: (event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: Number(event.target.value) } : item)), children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Choose macro" }), macros.map((macro) => (0, jsx_runtime_1.jsx)("option", { value: macro.id, children: macro.name }, macro.id))] })
                                                    : action.type === 'osc.send'
                                                        ? (0, jsx_runtime_1.jsxs)("div", { className: "automation-osc-fields", children: [(0, jsx_runtime_1.jsx)("input", { "aria-label": "OSC destination host", placeholder: "Host or IP", value: String(action.host ?? '127.0.0.1'), onChange: (event) => updateAction(index, { host: event.target.value }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "OSC destination port", type: "number", min: 1, max: 65535, placeholder: "Port", value: String(action.port ?? 8000), onChange: (event) => updateAction(index, { port: event.target.value }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "OSC address", placeholder: "/address", value: String(action.address ?? '/worship'), onChange: (event) => updateAction(index, { address: event.target.value }) }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": "OSC argument type", value: String(action.valueType ?? 'none'), onChange: (event) => updateAction(index, { valueType: event.target.value, value: event.target.value === 'boolean' ? 'true' : '' }), children: [(0, jsx_runtime_1.jsx)("option", { value: "none", children: "No value" }), (0, jsx_runtime_1.jsx)("option", { value: "string", children: "Text" }), (0, jsx_runtime_1.jsx)("option", { value: "integer", children: "Integer" }), (0, jsx_runtime_1.jsx)("option", { value: "float", children: "Float" }), (0, jsx_runtime_1.jsx)("option", { value: "boolean", children: "Boolean" })] }), action.valueType === 'boolean'
                                                                    ? (0, jsx_runtime_1.jsxs)("select", { "aria-label": "OSC boolean value", value: String(action.value ?? 'true'), onChange: (event) => updateAction(index, { value: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "true", children: "True" }), (0, jsx_runtime_1.jsx)("option", { value: "false", children: "False" })] })
                                                                    : action.valueType && action.valueType !== 'none'
                                                                        ? (0, jsx_runtime_1.jsx)("input", { "aria-label": "OSC argument value", type: action.valueType === 'integer' || action.valueType === 'float' ? 'number' : 'text', step: action.valueType === 'integer' ? 1 : 'any', placeholder: "Value", value: String(action.value ?? ''), onChange: (event) => updateAction(index, { value: event.target.value }) })
                                                                        : null] })
                                                        : action.type === 'dmx.send' ? (0, jsx_runtime_1.jsxs)("div", { className: "automation-osc-fields", children: [(0, jsx_runtime_1.jsx)("input", { "aria-label": "DMX destination host", value: String(action.host ?? '127.0.0.1'), onChange: (event) => updateAction(index, { host: event.target.value }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "DMX destination port", type: "number", min: 1, max: 65535, value: String(action.port ?? 6454), onChange: (event) => updateAction(index, { port: Number(event.target.value) }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "DMX universe", type: "number", min: 0, max: 32767, value: String(action.universe ?? 0), onChange: (event) => updateAction(index, { universe: Number(event.target.value) }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "DMX start channel", type: "number", min: 1, max: 512, value: String(action.startChannel ?? 1), onChange: (event) => updateAction(index, { startChannel: Number(event.target.value) }) }), (0, jsx_runtime_1.jsx)("input", { "aria-label": "DMX channel values", placeholder: "255, 128, 0", value: Array.isArray(action.values) ? action.values.join(', ') : '', onChange: (event) => updateAction(index, { values: event.target.value.split(',').filter((item) => item.trim()).map(Number) }) })] })
                                                            : action.type === 'midi.send' ? midiFields({ messageType: action.messageType || 'note', channel: Number(action.channel ?? 1), number: Number(action.number ?? 60), value: Number(action.value ?? 127) }, (patch) => updateAction(index, patch), `Macro MIDI ${index + 1}`)
                                                                : ['stage.message', 'timer.start', 'delay', 'media.seek'].includes(action.type)
                                                                    ? (0, jsx_runtime_1.jsx)("input", { value: String(action.value ?? (action.type === 'timer.start' ? 300 : action.type === 'delay' ? 250 : action.type === 'media.seek' ? 0 : '')), placeholder: action.type === 'media.seek' ? 'Seconds' : 'Value', onChange: (event) => setActions((current) => current.map((item, i) => i === index ? { ...item, value: event.target.value } : item)) })
                                                                    : (0, jsx_runtime_1.jsx)("span", { className: "automation-action-summary", children: describeAction(action, cues, macros) }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: index === 0, onClick: () => setActions((current) => { const next = current.slice(); const [item] = next.splice(index, 1); next.splice(index - 1, 0, item); return next; }), children: "\u2191" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", disabled: index === actions.length - 1, onClick: () => setActions((current) => { const next = current.slice(); const [item] = next.splice(index, 1); next.splice(index + 1, 0, item); return next; }), children: "\u2193" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", onClick: () => setActions((current) => current.filter((_, i) => i !== index)), children: "Remove" })] }, `${index}-${action.type}`)), !actions.length && (0, jsx_runtime_1.jsx)("div", { className: "automation-empty", children: "Add an action to begin. Actions run from top to bottom." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "automation-footer", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: busy || !selectedMacro, onClick: () => { void remove(); }, children: "Delete" }), (0, jsx_runtime_1.jsx)("div", {}), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: busy || !selectedMacro || !actions.length, onClick: () => { if (selectedMacro)
                                            void onRun(selectedMacro); }, children: "Run" }), (0, jsx_runtime_1.jsx)("button", { className: "action-button live", disabled: busy || !projectId || !name.trim() || !actions.length, onClick: () => { void save(); }, children: busy ? 'Saving…' : 'Save Macro' })] })] })] }), (0, jsx_runtime_1.jsx)(AutomationScheduling_1.AutomationScheduling, { macros: macros, projectId: projectId }), (0, jsx_runtime_1.jsxs)("section", { className: "timer-manager panel", children: [(0, jsx_runtime_1.jsxs)("header", { className: "timer-manager-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "PROJECT TIMERS" }), (0, jsx_runtime_1.jsx)("h3", { children: "Saved timers" }), (0, jsx_runtime_1.jsx)("p", { children: "Countdown and elapsed timers persist with this project. Only one project timer can run at a time." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "timer-manager-actions", children: [activeTimer && (0, jsx_runtime_1.jsxs)("button", { className: "soft-button danger", disabled: timerBusy, onClick: () => { void stopTimer(); }, children: ["Stop ", activeTimer.name] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !projectId, onClick: newTimer, children: "+ New Timer" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "timer-manager-grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "timer-preset-list", children: [timers.map((timer) => (0, jsx_runtime_1.jsxs)("div", { className: `timer-preset-row ${timer.active ? 'active' : ''}`, children: [(0, jsx_runtime_1.jsxs)("button", { className: "timer-preset-select", onClick: () => editTimer(timer), children: [(0, jsx_runtime_1.jsx)("strong", { children: timer.name }), (0, jsx_runtime_1.jsxs)("small", { children: [timer.mode === 'elapsed' ? 'Elapsed' : `Countdown · ${timer.durationSeconds}s`, timer.active ? ' · Running' : ''] })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: timerBusy || timer.active, onClick: () => { void startTimer(timer); }, children: timer.active ? 'Running' : 'Start' })] }, timer.id)), !timers.length && (0, jsx_runtime_1.jsx)("div", { className: "scene-inspector-empty", children: "No saved timers in this project." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "timer-preset-editor", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: selectedTimer ? 'Edit timer' : 'Create timer' }), (0, jsx_runtime_1.jsx)("span", { className: "scene-status", children: timerMessage })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Name" }), (0, jsx_runtime_1.jsx)("input", { value: timerName, onChange: (event) => setTimerName(event.target.value), maxLength: 120 })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Mode" }), (0, jsx_runtime_1.jsxs)("select", { value: timerMode, onChange: (event) => setTimerMode(event.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "countdown", children: "Countdown" }), (0, jsx_runtime_1.jsx)("option", { value: "elapsed", children: "Elapsed" })] })] }), timerMode === 'countdown' && (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Duration \u00B7 seconds" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 1, max: 86400, value: timerSeconds, onChange: (event) => setTimerSeconds(Number(event.target.value)) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "timer-preset-footer", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", disabled: timerBusy || !selectedTimer, onClick: () => { void removeTimer(); }, children: "Delete" }), (0, jsx_runtime_1.jsx)("button", { className: "action-button live", disabled: timerBusy || !projectId || !timerName.trim(), onClick: () => { void saveTimer(); }, children: timerBusy ? 'Working…' : 'Save Timer' })] })] })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "osc-input-panel panel", children: [(0, jsx_runtime_1.jsxs)("header", { className: "osc-input-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "DEVICE CONTROL" }), (0, jsx_runtime_1.jsx)("h3", { children: "OSC Input" }), (0, jsx_runtime_1.jsx)("p", { children: "Map incoming OSC button messages to cue actions or saved macros." })] }), (0, jsx_runtime_1.jsxs)("span", { className: `output-tile-status ${oscInputStatus.active ? 'online' : oscInputStatus.error ? 'warning' : 'offline'}`, children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${oscInputStatus.active ? 'online' : oscInputStatus.error ? 'warning' : 'offline'}` }), oscInputStatus.active ? `Listening · ${oscInputStatus.host}:${oscInputStatus.port}` : oscInputStatus.error ? 'Listener error' : 'Stopped'] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-options", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "UDP port" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 1024, max: 65535, value: oscInputConfig.port, onChange: (event) => setOscInputConfig((current) => ({ ...current, port: Number(event.target.value) })) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-toggle", children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: oscInputConfig.allowLan, onChange: (event) => setOscInputConfig((current) => ({ ...current, allowLan: event.target.checked })) }), (0, jsx_runtime_1.jsx)("span", { children: "Allow OSC from this local network" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-mappings", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Address mappings" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: oscInputConfig.mappings.length >= 64, onClick: () => setOscInputConfig((current) => ({ ...current, mappings: [...current.mappings, { id: `osc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, address: `/worship/custom${current.mappings.length + 1}`, action: 'cue.next' }] })), children: "+ Add mapping" })] }), oscInputConfig.mappings.map((rule, index) => (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-mapping", children: [(0, jsx_runtime_1.jsx)("input", { "aria-label": `OSC address ${index + 1}`, value: rule.address, placeholder: "/worship/cue/next", onChange: (event) => updateOscRule(index, { address: event.target.value }) }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": `OSC action ${index + 1}`, value: rule.action, onChange: (event) => updateOscRule(index, { action: event.target.value }), children: [!oscInputActions.some((action) => action.value === rule.action) && (0, jsx_runtime_1.jsxs)("option", { value: rule.action, children: ["Unavailable action \u00B7 ", rule.action] }), oscInputActions.map((action) => (0, jsx_runtime_1.jsx)("option", { value: action.value, children: action.label }, action.value))] }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", "aria-label": `Remove OSC mapping ${index + 1}`, onClick: () => setOscInputConfig((current) => ({ ...current, mappings: current.mappings.filter((_, ruleIndex) => ruleIndex !== index) })), children: "Remove" })] }, rule.id)), !oscInputConfig.mappings.length && (0, jsx_runtime_1.jsx)("div", { className: "automation-empty", children: "Add an OSC address before starting the listener." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-footer", children: [(0, jsx_runtime_1.jsx)("span", { className: "scene-status", children: oscInputMessage || (oscInputStatus.active ? `${oscInputStatus.mappingCount} active mapping${oscInputStatus.mappingCount === 1 ? '' : 's'}` : 'OSC input is disabled until started.') }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: oscInputBusy || !oscInputConfig.mappings.length, onClick: () => { void applyOscInputConfig(true); }, children: oscInputBusy ? 'Applying…' : oscInputStatus.active ? 'Apply & Restart' : 'Save & Start' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", disabled: oscInputBusy || (!oscInputConfig.enabled && !oscInputStatus.active), onClick: () => { void applyOscInputConfig(false); }, children: "Stop Listener" })] })] }), (0, jsx_runtime_1.jsx)("small", { className: "osc-input-security-note", children: "OSC uses unauthenticated UDP. It binds to this computer only by default; enabling local-network access exposes mapped actions to devices on your LAN. No-argument messages or first-argument values 1, true, on, or press trigger. Release/zero and other numeric values are ignored, with a 120 ms per-address repeat limit." })] }), (0, jsx_runtime_1.jsxs)("section", { className: "osc-feedback-panel panel", children: [(0, jsx_runtime_1.jsxs)("header", { className: "osc-input-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "DEVICE STATUS" }), (0, jsx_runtime_1.jsx)("h3", { children: "OSC Feedback" }), (0, jsx_runtime_1.jsx)("p", { children: "Send output title, mode, role, and cue changes to an OSC receiver." })] }), (0, jsx_runtime_1.jsxs)("label", { className: "settings-stage-toggle", children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: oscInputConfig.feedback.enabled, onChange: (event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, enabled: event.target.checked } })) }), (0, jsx_runtime_1.jsx)("span", { children: "Enable feedback" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-feedback-fields", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Receiver host" }), (0, jsx_runtime_1.jsx)("input", { value: oscInputConfig.feedback.host, onChange: (event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, host: event.target.value } })), placeholder: "127.0.0.1" })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "UDP port" }), (0, jsx_runtime_1.jsx)("input", { type: "number", min: 1, max: 65535, value: oscInputConfig.feedback.port, onChange: (event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, port: Number(event.target.value) } })) })] }), (0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Address prefix" }), (0, jsx_runtime_1.jsx)("input", { value: oscInputConfig.feedback.addressPrefix, onChange: (event) => setOscInputConfig((current) => ({ ...current, feedback: { ...current.feedback, addressPrefix: event.target.value } })), placeholder: "/worship" })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-footer", children: [(0, jsx_runtime_1.jsx)("span", { className: "scene-status", children: oscFeedbackMessage || (oscInputConfig.feedback.enabled ? 'Feedback sends only when output status changes.' : 'OSC feedback is disabled.') }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: oscFeedbackBusy, onClick: () => { void saveOscFeedbackConfig(); }, children: oscFeedbackBusy ? 'Saving…' : 'Save Feedback' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: oscFeedbackBusy || !oscInputConfig.feedback.enabled, onClick: () => { void sendOscFeedbackTest(); }, children: oscFeedbackBusy ? 'Sending…' : 'Save & Send Test' })] })] }), (0, jsx_runtime_1.jsxs)("small", { className: "osc-input-security-note", children: ["Addresses: ", oscInputConfig.feedback.addressPrefix || '/worship', "/output/<id>/{title,mode,role,cue}. The test message uses ", oscInputConfig.feedback.addressPrefix || '/worship', "/test."] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "midi-input-panel panel", children: [(0, jsx_runtime_1.jsxs)("header", { className: "osc-input-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "DEVICE CONTROL" }), (0, jsx_runtime_1.jsx)("h3", { children: "MIDI Input" }), (0, jsx_runtime_1.jsx)("p", { children: "Map a connected controller\u2019s notes, control changes, or program changes to cue actions and saved macros." })] }), (0, jsx_runtime_1.jsxs)("span", { className: `output-tile-status ${midiInputStatus.active ? 'online' : midiInputStatus.error ? 'warning' : 'offline'}`, children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${midiInputStatus.active ? 'online' : midiInputStatus.error ? 'warning' : 'offline'}` }), midiInputStatus.active ? `Listening · ${midiInputStatus.deviceName}` : midiInputStatus.error ? 'Input unavailable' : midiInputConfig.enabled ? 'Saved · stopped' : 'Stopped'] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "midi-input-device-row", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Input device" }), (0, jsx_runtime_1.jsxs)("select", { value: midiInputConfig.deviceId, onChange: (event) => {
                                            const device = midiInputDevices.find((item) => item.id === event.target.value);
                                            setMidiInputConfig((current) => ({ ...current, deviceId: event.target.value, deviceName: device?.name || '' }));
                                        }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Select a MIDI input" }), midiInputConfig.deviceId && !midiInputDevices.some((device) => device.id === midiInputConfig.deviceId) && (0, jsx_runtime_1.jsxs)("option", { value: midiInputConfig.deviceId, children: [midiInputConfig.deviceName || 'Saved MIDI input', " \u00B7 not connected"] }), midiInputDevices.map((device) => (0, jsx_runtime_1.jsxs)("option", { value: device.id, children: [device.name, device.manufacturer ? ` · ${device.manufacturer}` : ''] }, device.id))] })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiInputBusy, onClick: () => { void discoverMidiInputs(); }, children: midiInputBusy ? 'Connecting…' : midiInputDevices.length ? 'Refresh Inputs' : 'Connect MIDI' })] }), (0, jsx_runtime_1.jsxs)("div", { className: "midi-input-mappings", children: [(0, jsx_runtime_1.jsxs)("div", { className: "panel-header", children: [(0, jsx_runtime_1.jsx)("h3", { children: "Button mappings" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiInputConfig.mappings.length >= 64, onClick: () => setMidiInputConfig((current) => ({ ...current, mappings: [...current.mappings, { id: `midi-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, messageType: 'note', channel: 1, number: 60, action: 'cue.next' }] })), children: "+ Add mapping" })] }), midiInputConfig.mappings.map((rule, index) => (0, jsx_runtime_1.jsxs)("div", { className: "midi-input-mapping", children: [(0, jsx_runtime_1.jsxs)("select", { "aria-label": `MIDI message type ${index + 1}`, value: rule.messageType, onChange: (event) => updateMidiRule(index, { messageType: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "note", children: "Note-on" }), (0, jsx_runtime_1.jsx)("option", { value: "control-change", children: "Control change" }), (0, jsx_runtime_1.jsx)("option", { value: "program-change", children: "Program change" })] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: "Channel" }), (0, jsx_runtime_1.jsx)("input", { "aria-label": `MIDI channel ${index + 1}`, type: "number", min: 0, max: 16, value: rule.channel, onChange: (event) => updateMidiRule(index, { channel: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("span", { children: "Number" }), (0, jsx_runtime_1.jsx)("input", { "aria-label": `MIDI number ${index + 1}`, type: "number", min: 0, max: 127, value: rule.number, onChange: (event) => updateMidiRule(index, { number: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": `MIDI action ${index + 1}`, value: rule.action, onChange: (event) => updateMidiRule(index, { action: event.target.value }), children: [!midiInputActions.some((action) => action.value === rule.action) && (0, jsx_runtime_1.jsxs)("option", { value: rule.action, children: ["Unavailable action \u00B7 ", rule.action] }), midiInputActions.map((action) => (0, jsx_runtime_1.jsx)("option", { value: action.value, children: action.label }, action.value))] }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", "aria-label": `Remove MIDI mapping ${index + 1}`, onClick: () => setMidiInputConfig((current) => ({ ...current, mappings: current.mappings.filter((_, ruleIndex) => ruleIndex !== index) })), children: "Remove" })] }, rule.id)), !midiInputConfig.mappings.length && (0, jsx_runtime_1.jsx)("div", { className: "automation-empty", children: "Connect a MIDI device to monitor quarter-frame timecode, or add a note, CC, or program-change mapping." })] }), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-footer", children: [(0, jsx_runtime_1.jsx)("span", { className: "scene-status", children: midiInputMessage || (midiInputStatus.active ? `${midiInputConfig.mappings.length} active mapping${midiInputConfig.mappings.length === 1 ? '' : 's'}` : 'MIDI input remains stopped until you start it.') }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiInputBusy || !midiInputConfig.deviceId, onClick: () => { void applyMidiInputConfig(true); }, children: midiInputBusy ? 'Starting…' : midiInputStatus.active ? 'Apply & Restart' : 'Save & Start' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", disabled: midiInputBusy || (!midiInputConfig.enabled && !midiInputStatus.active), onClick: () => { void applyMidiInputConfig(false); }, children: "Stop Input" })] })] }), (0, jsx_runtime_1.jsx)("small", { className: "osc-input-security-note", children: "Web MIDI access is requested only after Connect MIDI is clicked. System Exclusive messages are not enabled; quarter-frame MIDI timecode is supported. Note-off and zero-velocity note-on events are ignored; control changes trigger only when a value rises from zero, with a 120 ms repeat limit. Channel 0 matches all channels." })] }), (0, jsx_runtime_1.jsxs)("section", { className: "midi-input-panel panel", children: [(0, jsx_runtime_1.jsxs)("header", { className: "osc-input-header", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "DEVICE CONTROL" }), (0, jsx_runtime_1.jsx)("h3", { children: "MIDI Output" }), (0, jsx_runtime_1.jsx)("p", { children: "Send notes, control changes and program changes from macros, or test a message directly." })] }), (0, jsx_runtime_1.jsxs)("span", { className: `output-tile-status ${midiOutputStatus.active ? 'online' : 'offline'}`, children: [(0, jsx_runtime_1.jsx)("span", { className: `connected-dot ${midiOutputStatus.active ? 'online' : 'offline'}` }), midiOutputStatus.active ? `Connected · ${midiOutputStatus.deviceName}` : 'Stopped'] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "midi-input-device-row", children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: "Output device" }), (0, jsx_runtime_1.jsxs)("select", { "aria-label": "MIDI output device", value: midiOutputConfig.deviceId, onChange: (event) => { const device = midiOutputDevices.find((item) => item.id === event.target.value); setMidiOutputConfig((current) => ({ ...current, deviceId: event.target.value, deviceName: device?.name || '' })); }, children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Select a MIDI output" }), midiOutputConfig.deviceId && !midiOutputDevices.some((device) => device.id === midiOutputConfig.deviceId) && (0, jsx_runtime_1.jsxs)("option", { value: midiOutputConfig.deviceId, children: [midiOutputConfig.deviceName || 'Saved MIDI output', " \u00B7 not connected"] }), midiOutputDevices.map((device) => (0, jsx_runtime_1.jsxs)("option", { value: device.id, children: [device.name, device.manufacturer ? ` · ${device.manufacturer}` : ''] }, device.id))] })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiOutputBusy, onClick: () => { void discoverMidiOutputs(); }, children: "Connect MIDI Output" })] }), midiFields(midiOutputConfig.message, (patch) => setMidiOutputConfig((current) => ({ ...current, message: { ...current.message, ...patch } })), 'MIDI output'), (0, jsx_runtime_1.jsxs)("div", { className: "osc-input-footer", children: [(0, jsx_runtime_1.jsx)("span", { className: "scene-status", role: "status", children: midiOutputMessage || midiOutputStatus.error || 'Web MIDI access is requested only when Connect MIDI Output is clicked.' }), (0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiOutputBusy || !midiOutputConfig.deviceId, onClick: () => { void applyMidiOutput(true); }, children: "Save & Connect" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: midiOutputBusy || !midiOutputStatus.active, onClick: () => { void sendMidiTest(); }, children: "Send MIDI Test" }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button danger", disabled: midiOutputBusy || !midiOutputStatus.active, onClick: () => { void applyMidiOutput(false); }, children: "Stop Output" })] })] }), (0, jsx_runtime_1.jsx)("small", { className: "osc-input-security-note", children: "Channels 1\u201316; note and control-change values 0\u2013127. Notes automatically send note-off 150 ms after note-on. System Exclusive is disabled." })] })] });
};
exports.AutomationWorkspace = AutomationWorkspace;
