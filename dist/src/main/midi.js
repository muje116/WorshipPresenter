"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isApprovedMidiAction = isApprovedMidiAction;
exports.normalizeMidiInputConfig = normalizeMidiInputConfig;
exports.readMidiInputConfig = readMidiInputConfig;
exports.writeMidiInputConfig = writeMidiInputConfig;
exports.readMidiOutputConfig = readMidiOutputConfig;
exports.writeMidiOutputConfig = writeMidiOutputConfig;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const electron_1 = require("electron");
const midiOutput_1 = require("../shared/midiOutput");
const DEFAULT_MIDI_INPUT_CONFIG = {
    enabled: false,
    deviceId: '',
    deviceName: '',
    mappings: [],
};
const MIDI_ACTION_PATTERN = /^(?:cue\.(?:next|previous|live)|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:.{1,500})$/;
function isApprovedMidiAction(action) {
    return typeof action === 'string' && MIDI_ACTION_PATTERN.test(action);
}
function midiInputConfigPath() {
    return path_1.default.join(electron_1.app.getPath('userData'), 'midi-input.json');
}
function normalizeMidiInputConfig(value) {
    const source = value && typeof value === 'object' ? value : {};
    if (source.enabled !== undefined && typeof source.enabled !== 'boolean')
        throw new Error('MIDI input enabled must be a boolean.');
    const deviceId = String(source.deviceId ?? '').trim().slice(0, 512);
    const deviceName = String(source.deviceName ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
    const rawMappings = source.mappings === undefined ? [] : source.mappings;
    if (!Array.isArray(rawMappings) || rawMappings.length > 64)
        throw new Error('MIDI input supports up to 64 mappings.');
    const seen = new Map();
    const mappings = rawMappings.map((raw, index) => {
        const row = raw && typeof raw === 'object' ? raw : {};
        const messageType = String(row.messageType ?? '');
        const channel = Number(row.channel);
        const number = Number(row.number);
        const action = String(row.action ?? '').trim();
        if (!['note', 'control-change', 'program-change'].includes(messageType))
            throw new Error(`MIDI mapping ${index + 1} has an unsupported message type.`);
        if (!Number.isInteger(channel) || channel < 0 || channel > 16)
            throw new Error(`MIDI mapping ${index + 1} channel must be 0 (all) or 1–16.`);
        if (!Number.isInteger(number) || number < 0 || number > 127)
            throw new Error(`MIDI mapping ${index + 1} number must be between 0 and 127.`);
        if (!isApprovedMidiAction(action))
            throw new Error(`MIDI mapping ${index + 1} uses an unsupported action.`);
        const key = `${messageType}:${number}`;
        const channels = seen.get(key) || new Set();
        if (channels.has(channel) || channels.has(0) || (channel === 0 && channels.size > 0))
            throw new Error(`MIDI ${messageType} ${channel || 'all'}:${number} is mapped more than once.`);
        channels.add(channel);
        seen.set(key, channels);
        return { id: String(row.id ?? `midi-${index + 1}`).slice(0, 120), messageType, channel, number, action };
    });
    return { enabled: source.enabled === true, deviceId, deviceName, mappings };
}
function readMidiInputConfig() {
    try {
        return normalizeMidiInputConfig(JSON.parse(fs_1.default.readFileSync(midiInputConfigPath(), 'utf8')));
    }
    catch {
        return { ...DEFAULT_MIDI_INPUT_CONFIG, mappings: [] };
    }
}
function writeMidiInputConfig(value) {
    const config = normalizeMidiInputConfig(value);
    const target = midiInputConfigPath();
    const temporary = `${target}.tmp`;
    fs_1.default.mkdirSync(path_1.default.dirname(target), { recursive: true });
    fs_1.default.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8');
    fs_1.default.renameSync(temporary, target);
    return config;
}
const midiOutputConfigPath = () => path_1.default.join(electron_1.app.getPath('userData'), 'midi-output.json');
function readMidiOutputConfig() {
    try {
        return (0, midiOutput_1.normalizeMidiOutputConfig)(JSON.parse(fs_1.default.readFileSync(midiOutputConfigPath(), 'utf8')));
    }
    catch {
        return { ...midiOutput_1.DEFAULT_MIDI_OUTPUT_CONFIG, message: { ...midiOutput_1.DEFAULT_MIDI_OUTPUT_CONFIG.message } };
    }
}
function writeMidiOutputConfig(value) {
    const config = (0, midiOutput_1.normalizeMidiOutputConfig)(value);
    const target = midiOutputConfigPath(), temporary = `${target}.tmp`;
    fs_1.default.mkdirSync(path_1.default.dirname(target), { recursive: true });
    fs_1.default.writeFileSync(temporary, JSON.stringify(config, null, 2), 'utf8');
    fs_1.default.renameSync(temporary, target);
    return config;
}
