"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestMidiInputs = requestMidiInputs;
exports.startMidiInput = startMidiInput;
exports.stopMidiInput = stopMidiInput;
exports.getMidiInputStatus = getMidiInputStatus;
exports.subscribeMidiInputStatus = subscribeMidiInputStatus;
exports.subscribeMidiTimecode = subscribeMidiTimecode;
const timecode_1 = require("../../../shared/timecode");
const midiAccess_1 = require("./midiAccess");
let access = null;
let activeInput = null;
let activeConfig = null;
let attached = false;
let inputOpening = false;
let actionHandler = null;
let status = { supported: false, active: false, deviceId: '', deviceName: '', inputCount: 0 };
const statusSubscribers = new Set();
const controlChangePressed = new Set();
const lastTriggeredAt = new Map();
const timecodeDecoder = new timecode_1.MidiTimecodeDecoder();
const timecodeSubscribers = new Set();
let latestTimecode = null;
function publishStatus(next) {
    status = next;
    statusSubscribers.forEach((subscriber) => subscriber({ ...next }));
}
function availableInputs() {
    if (!access)
        return [];
    return Array.from(access.inputs.values())
        .filter((input) => input.state !== 'disconnected')
        .map((input) => ({ id: input.id, name: input.name || 'MIDI input', manufacturer: input.manufacturer || '' }));
}
function matches(mapping, messageType, channel, number) {
    return mapping.messageType === messageType && mapping.number === number && (mapping.channel === 0 || mapping.channel === channel);
}
function dispatchMessage(data) {
    if (!activeConfig || data.length < 2)
        return;
    if (data[0] === 0xf1 || data[0] === 0xf0) {
        const frame = timecodeDecoder.decode(data);
        if (frame) {
            latestTimecode = frame;
            timecodeSubscribers.forEach((listener) => listener(frame));
        }
        ;
        return;
    }
    if (!actionHandler)
        return;
    const statusByte = data[0] & 0xff;
    if (statusByte >= 0xf0)
        return;
    const command = statusByte & 0xf0;
    const channel = (statusByte & 0x0f) + 1;
    const number = data[1] & 0x7f;
    let messageType = null;
    let trigger = true;
    let value = data.length > 2 ? data[2] & 0x7f : 0;
    if (command === 0x90) {
        messageType = 'note';
        if (value === 0)
            trigger = false;
    }
    else if (command === 0x80) {
        messageType = 'note';
        trigger = false;
    }
    else if (command === 0xb0) {
        messageType = 'control-change';
        const pressedKey = `${channel}:${number}`;
        if (value === 0) {
            controlChangePressed.delete(pressedKey);
            trigger = false;
        }
        else if (controlChangePressed.has(pressedKey)) {
            trigger = false;
        }
        else {
            controlChangePressed.add(pressedKey);
        }
    }
    else if (command === 0xc0) {
        messageType = 'program-change';
    }
    else {
        return;
    }
    if (!trigger || !messageType)
        return;
    const now = Date.now();
    for (const mapping of activeConfig.mappings) {
        if (!matches(mapping, messageType, channel, number))
            continue;
        const last = lastTriggeredAt.get(mapping.id) || 0;
        if (now - last < 120)
            continue;
        lastTriggeredAt.set(mapping.id, now);
        actionHandler(mapping.action);
    }
}
async function attachConfiguredInput() {
    if (!access || !activeConfig?.enabled || inputOpening)
        return;
    const nextInput = access.inputs.get(activeConfig.deviceId);
    if (!nextInput || nextInput.state === 'disconnected') {
        if (activeInput)
            activeInput.onmidimessage = null;
        activeInput = null;
        publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount: availableInputs().length, error: 'The selected MIDI input is disconnected.' });
        return;
    }
    if (activeInput && activeInput.id !== nextInput.id)
        activeInput.onmidimessage = null;
    inputOpening = true;
    try {
        await nextInput.open?.();
        if (!activeConfig?.enabled || access.inputs.get(activeConfig.deviceId) !== nextInput)
            return;
        nextInput.onmidimessage = (event) => dispatchMessage(event.data);
        activeInput = nextInput;
        publishStatus({ supported: true, active: true, deviceId: nextInput.id, deviceName: nextInput.name || activeConfig.deviceName || 'MIDI input', inputCount: availableInputs().length });
    }
    catch (error) {
        activeInput = null;
        publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount: availableInputs().length, error: String(error) });
        throw error;
    }
    finally {
        inputOpening = false;
    }
}
function handleAccessStateChange() {
    const inputCount = availableInputs().length;
    if (!activeConfig?.enabled) {
        publishStatus({ supported: true, active: false, deviceId: status.deviceId, deviceName: status.deviceName, inputCount });
        return;
    }
    const found = access?.inputs.get(activeConfig.deviceId);
    if (!found || found.state === 'disconnected') {
        if (activeInput)
            activeInput.onmidimessage = null;
        activeInput = null;
        controlChangePressed.clear();
        publishStatus({ supported: true, active: false, deviceId: activeConfig.deviceId, deviceName: activeConfig.deviceName, inputCount, error: 'The selected MIDI input is disconnected.' });
        return;
    }
    void attachConfiguredInput().catch(() => undefined);
}
async function requestMidiInputs() {
    try {
        if (!access) {
            access = await (0, midiAccess_1.requestMidiAccess)();
            if (!attached) {
                (0, midiAccess_1.subscribeMidiAccessState)(handleAccessStateChange);
                attached = true;
            }
        }
    }
    catch (error) {
        publishStatus({ ...status, supported: false, active: false, error: String(error) });
        throw error;
    }
    const inputs = availableInputs();
    publishStatus({ supported: true, active: status.active, deviceId: status.deviceId, deviceName: status.deviceName, inputCount: inputs.length });
    return inputs;
}
async function startMidiInput(config, onAction) {
    if (!config.enabled)
        throw new Error('Save an enabled MIDI input configuration before starting.');
    if (!config.deviceId)
        throw new Error('Choose a MIDI input device before starting.');
    if (activeInput) {
        activeInput.onmidimessage = null;
        await activeInput.close?.().catch(() => undefined);
    }
    activeInput = null;
    controlChangePressed.clear();
    lastTriggeredAt.clear();
    activeConfig = config;
    timecodeDecoder.reset();
    latestTimecode = null;
    actionHandler = onAction;
    await requestMidiInputs();
    await attachConfiguredInput();
    if (!status.active)
        throw new Error(status.error || 'MIDI input could not start.');
    return { ...status };
}
async function stopMidiInput() {
    const input = activeInput;
    activeInput = null;
    if (input) {
        input.onmidimessage = null;
        await input.close?.().catch(() => undefined);
    }
    activeConfig = null;
    timecodeDecoder.reset();
    latestTimecode = null;
    actionHandler = null;
    controlChangePressed.clear();
    lastTriggeredAt.clear();
    publishStatus({ supported: Boolean(access), active: false, deviceId: status.deviceId, deviceName: status.deviceName, inputCount: availableInputs().length });
    return { ...status };
}
function getMidiInputStatus() { return { ...status }; }
function subscribeMidiInputStatus(subscriber) {
    statusSubscribers.add(subscriber);
    subscriber({ ...status });
    return () => statusSubscribers.delete(subscriber);
}
function subscribeMidiTimecode(listener) { timecodeSubscribers.add(listener); if (latestTimecode)
    listener(latestTimecode); return () => timecodeSubscribers.delete(listener); }
