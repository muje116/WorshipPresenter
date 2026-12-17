"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SyncServer = void 0;
exports.startSyncServer = startSyncServer;
exports.stopSyncServer = stopSyncServer;
exports.getSyncStatus = getSyncStatus;
exports.broadcastState = broadcastState;
exports.broadcastMediaAction = broadcastMediaAction;
exports.broadcastSourceFrame = broadcastSourceFrame;
const http_1 = require("http");
const outputRoles_1 = require("../shared/outputRoles");
const liveSources_1 = require("../shared/liveSources");
const os_1 = require("os");
const crypto_1 = require("crypto");
const events_1 = require("events");
const ws_1 = require("ws");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const mediaPaths_1 = require("./mediaPaths");
const CONTROL_ACTION_PATTERN = /^(cue\.(?:next|previous|live)|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:.{1,500})$/;
const BROWSER_MEDIA_KEYS = new Set(['src', 'mediaPath', 'backgroundImage', 'poster', 'fillImagePath', 'announcementImagePath', 'propsImagePath', 'lowerThirdImagePath', 'alertImagePath']);
const BROWSER_MEDIA_TYPES = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp',
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
};
function isAllowedControlAction(action) {
    return action.length <= 512 && CONTROL_ACTION_PATTERN.test(action);
}
const remotePage = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><title>WorshipPresenter Remote</title>
<style>
:root{color-scheme:dark;font-family:system-ui,Segoe UI,sans-serif;background:#0a1220;color:#eef3ff}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:18px}.app{width:min(720px,100%);border:1px solid #263754;border-radius:18px;background:#111d30;padding:22px;box-shadow:0 22px 70px #0008}h1{font-size:1.35rem;margin:0 0 4px}.sub{color:#9aaccc;font-size:.82rem;margin-bottom:20px}.row{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}input,select,button{border:1px solid #334666;border-radius:9px;padding:12px;background:#0b1627;color:#eef3ff;font:inherit}input{flex:1;min-width:150px}button{cursor:pointer;background:#1c2c46}button.primary{background:#475bce;border-color:#7384ee}.controls{display:grid;grid-template-columns:repeat(2,1fr);gap:9px;margin-top:20px}.controls button{min-height:64px;font-weight:700}.controls .danger{background:#702d38}.status{border-radius:9px;background:#0b1627;color:#a9bad6;padding:11px;font-size:.78rem}.view{margin-top:16px;padding:18px;border-radius:12px;background:#0b1627;white-space:pre-wrap;min-height:100px}.hide{display:none}.chip{color:#a9bad6;font-size:.75rem}.nextrow{display:flex;gap:8px}.nextrow>*{flex:1}
</style></head><body><main class="app"><h1>WorshipPresenter Remote</h1><div class="sub">Pair this device with the operator console.</div>
<section id="pair"><div class="row"><input id="token" type="password" placeholder="Pairing token" autocomplete="off"><select id="role"><option value="operator">Operator</option><option value="stage">Stage view</option><option value="monitor">Read-only monitor</option></select><button class="primary" id="connect">Connect</button></div></section>
<div class="status" id="status">Disconnected</div><div id="remote" class="hide"><div class="chip" id="roleBadge"></div><div id="operator" class="controls"><button id="prev">Previous cue</button><button id="next">Next cue</button><button id="live" class="primary">Take preview live</button><button id="clear">Clear override</button><button id="black" class="danger">Black screen</button><button id="logo">Show logo</button><button id="msg">Stage message</button><button id="timer">Start 5 min timer</button><button id="stopTimer">Stop timer</button></div><div id="view" class="view">Waiting for live state…</div><div class="nextrow"><div class="view"><small>CURRENT</small><div id="current"></div></div><div class="view"><small>NEXT</small><div id="nextCue"></div></div></div></div>
</main><script>
let socket=null,role='operator';const $=id=>document.getElementById(id),status=$('status'),remote=$('remote'),send=action=>{if(socket&&socket.readyState===1)socket.send(JSON.stringify({type:'control',action}))};
$('connect').onclick=()=>{const token=$('token').value.trim();role=$('role').value;if(!token){status.textContent='Enter a pairing token first.';return}socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host);socket.onopen=()=>socket.send(JSON.stringify({type:'pair',token,role}));socket.onmessage=e=>{let msg;try{msg=JSON.parse(e.data)}catch{return}if(msg.type==='paired'){status.textContent='Connected as '+msg.role;remote.classList.remove('hide');$('operator').classList.toggle('hide',msg.role!=='operator');$('roleBadge').textContent='ROLE · '+msg.role.toUpperCase()}else if(msg.type==='error'){status.textContent=msg.message||'Pairing failed'}else if(msg.type==='state'){const s=msg.payload?.state||msg.payload||{};$('current').textContent=s.slideTitle||'—';$('nextCue').textContent=s.stage?.nextText||'—';$('view').textContent=[s.stage?.currentText||s.slideTitle||'Waiting for live state…',s.stage?.notes?'NOTES · '+s.stage.notes:'',s.stage?.message?'STAGE MESSAGE · '+s.stage.message:''].filter(Boolean).join('\\n\\n')}};socket.onclose=()=>{status.textContent='Disconnected';remote.classList.add('hide')};socket.onerror=()=>{status.textContent='Connection failed'}};
$('prev').onclick=()=>send('cue.previous');$('next').onclick=()=>send('cue.next');$('live').onclick=()=>send('cue.live');$('clear').onclick=()=>send('output.clear');$('black').onclick=()=>send('output.black');$('logo').onclick=()=>send('output.logo');$('msg').onclick=()=>{const text=prompt('Stage-only message');if(text)send('stage.message:'+text)};$('timer').onclick=()=>send('timer.start:300');$('stopTimer').onclick=()=>send('timer.stop');
</script></body></html>`;
class SyncServer extends events_1.EventEmitter {
    constructor(port, lanEnabled) {
        super();
        this.httpServer = (0, http_1.createServer)((request, response) => this.handleHttp(request, response));
        this.wss = new ws_1.WebSocketServer({ server: this.httpServer, maxPayload: 16 * 1024 });
        this.currentStates = new Map();
        this.ready = Promise.resolve();
        this.pairedRoles = new Map();
        this.browserOutputSubscriptions = new Map();
        this.macroListProvider = () => [];
        this.outputHealthProvider = () => [];
        this.port = port;
        this.lanEnabled = lanEnabled;
        this.roleTokens = {
            operator: (0, crypto_1.randomBytes)(24).toString('base64url'),
            stage: (0, crypto_1.randomBytes)(24).toString('base64url'),
            monitor: (0, crypto_1.randomBytes)(24).toString('base64url'),
        };
        this.wss.on('connection', (ws) => {
            let role = null;
            const authTimeout = setTimeout(() => { if (!role)
                ws.close(4001, 'pairing required'); }, 10000);
            ws.on('message', (data) => {
                let msg;
                try {
                    msg = JSON.parse(data.toString());
                }
                catch {
                    ws.send(JSON.stringify({ type: 'error', message: 'Malformed message.' }));
                    return;
                }
                if (!role) {
                    const requestedRole = msg?.role;
                    if (msg?.type !== 'pair' || !['operator', 'stage', 'monitor'].includes(requestedRole) || !this.tokenMatches(msg.token, this.roleTokens[requestedRole])) {
                        ws.send(JSON.stringify({ type: 'error', message: 'Pairing rejected.' }));
                        ws.close(4003, 'pairing rejected');
                        return;
                    }
                    role = msg.role;
                    this.pairedRoles.set(ws, role);
                    const requestedOutputId = Number(msg.outputId);
                    if (role !== 'operator' && Number.isSafeInteger(requestedOutputId) && requestedOutputId >= 1 && requestedOutputId <= 64) {
                        this.browserOutputSubscriptions.set(ws, requestedOutputId);
                    }
                    clearTimeout(authTimeout);
                    ws.send(JSON.stringify({ type: 'paired', role }));
                    for (const [outId, state] of this.currentStates) {
                        const subscribedOutputId = this.browserOutputSubscriptions.get(ws);
                        if (subscribedOutputId !== undefined && outId !== subscribedOutputId)
                            continue;
                        if (this.canReceive(role, state))
                            ws.send(JSON.stringify({ type: 'state', payload: { outId, state } }));
                    }
                    return;
                }
                if (msg?.type === 'control') {
                    if (role !== 'operator') {
                        ws.send(JSON.stringify({ type: 'error', message: 'This paired role is read-only.' }));
                        return;
                    }
                    const action = String(msg.action || '');
                    if (!isAllowedControlAction(action)) {
                        ws.send(JSON.stringify({ type: 'error', message: 'Unsupported control action.' }));
                        return;
                    }
                    this.emit('remote-action', { action, role });
                }
            });
            ws.on('close', () => { clearTimeout(authTimeout); this.pairedRoles.delete(ws); this.browserOutputSubscriptions.delete(ws); });
        });
    }
    listen() {
        if (this.httpServer.listening)
            return Promise.resolve();
        return new Promise((resolve, reject) => {
            const onError = (error) => { this.httpServer.off('listening', onListening); reject(error); };
            const onListening = () => { this.httpServer.off('error', onError); console.log(`WorshipPresenter paired remote listening on port ${this.port} (${this.lanEnabled ? 'LAN' : 'localhost'})`); resolve(); };
            this.httpServer.once('error', onError);
            this.httpServer.once('listening', onListening);
            this.httpServer.listen(this.port, this.lanEnabled ? '0.0.0.0' : '127.0.0.1');
        });
    }
    canReceive(role, state) {
        if (role === 'operator')
            return true;
        if (role === 'stage')
            return (0, outputRoles_1.isStageOutputRole)(state?.role);
        if (role === 'monitor')
            return !(0, outputRoles_1.isStageOutputRole)(state?.role);
        return false;
    }
    tokenMatches(candidate, expected) {
        const candidateHash = (0, crypto_1.createHash)('sha256').update(String(candidate ?? '')).digest();
        const expectedHash = (0, crypto_1.createHash)('sha256').update(expected).digest();
        return (0, crypto_1.timingSafeEqual)(candidateHash, expectedHash);
    }
    sendJson(response, status, value) {
        response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        response.end(JSON.stringify(value));
    }
    currentMediaPaths(role, outputId) {
        const paths = new Set();
        const visit = (value, key = '') => {
            if (typeof value === 'string') {
                if (!BROWSER_MEDIA_KEYS.has(key) || !value || /^(?:https?:|data:|blob:)/i.test(value))
                    return;
                if ((0, mediaPaths_1.isLocalMediaPath)(value))
                    paths.add(value);
                return;
            }
            if (Array.isArray(value)) {
                value.forEach((item) => visit(item));
                return;
            }
            if (value && typeof value === 'object') {
                Object.entries(value).forEach(([childKey, child]) => visit(child, childKey));
            }
        };
        for (const [outId, state] of this.currentStates) {
            if (outId !== outputId)
                continue;
            if (!this.canReceive(role, state))
                continue;
            visit(state);
        }
        return paths;
    }
    async serveBrowserMedia(request, response, requestUrl) {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405, { allow: 'GET, HEAD' });
            response.end();
            return;
        }
        const token = requestUrl.searchParams.get('token') || '';
        const role = this.tokenMatches(token, this.roleTokens.monitor) ? 'monitor'
            : this.tokenMatches(token, this.roleTokens.stage) ? 'stage'
                : null;
        const outputId = Number(requestUrl.searchParams.get('out'));
        const requestedPath = requestUrl.searchParams.get('path') || '';
        if (!role || !Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64 || !requestedPath || requestedPath.length > 4096 || !this.currentMediaPaths(role, outputId).has(requestedPath)) {
            response.writeHead(404, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
            response.end();
            return;
        }
        try {
            const localPath = (0, mediaPaths_1.localMediaPath)(requestedPath);
            const resolvedPath = await fs_1.default.promises.realpath(localPath);
            const extension = path_1.default.extname(resolvedPath).toLowerCase();
            const contentType = BROWSER_MEDIA_TYPES[extension];
            if (!contentType) {
                response.writeHead(415, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
                response.end();
                return;
            }
            const info = await fs_1.default.promises.stat(resolvedPath);
            if (!info.isFile() || info.size === 0) {
                response.writeHead(404, { 'cache-control': 'no-store' });
                response.end();
                return;
            }
            let start = 0;
            let end = Math.max(0, info.size - 1);
            let statusCode = 200;
            const rangeHeader = request.headers.range;
            if (rangeHeader) {
                const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
                if (!match || info.size === 0) {
                    response.writeHead(416, { 'content-range': `bytes */${info.size}`, 'cache-control': 'no-store' });
                    response.end();
                    return;
                }
                if (match[1]) {
                    start = Number(match[1]);
                    end = match[2] ? Number(match[2]) : end;
                }
                else {
                    const suffixLength = Number(match[2]);
                    start = Math.max(0, info.size - suffixLength);
                }
                if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= info.size) {
                    response.writeHead(416, { 'content-range': `bytes */${info.size}`, 'cache-control': 'no-store' });
                    response.end();
                    return;
                }
                end = Math.min(end, info.size - 1);
                statusCode = 206;
            }
            response.writeHead(statusCode, {
                'accept-ranges': 'bytes',
                'cache-control': 'private, no-store',
                'content-length': end - start + 1,
                'content-type': contentType,
                'x-content-type-options': 'nosniff',
                ...(statusCode === 206 ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {}),
            });
            if (request.method === 'HEAD') {
                response.end();
                return;
            }
            const stream = fs_1.default.createReadStream(resolvedPath, { start, end });
            stream.on('error', () => response.destroy());
            stream.pipe(response);
        }
        catch {
            if (!response.headersSent)
                response.writeHead(404, { 'cache-control': 'no-store' });
            response.end();
        }
    }
    readJsonBody(request, response) {
        return new Promise((resolve, reject) => {
            let body = '';
            request.on('data', (chunk) => {
                body += chunk.toString('utf8');
                if (Buffer.byteLength(body, 'utf8') > 8192) {
                    this.sendJson(response, 413, { error: 'Request body exceeds 8 KB.' });
                    request.destroy();
                    reject(new Error('Request body exceeds 8 KB.'));
                }
            });
            request.on('end', () => {
                try {
                    resolve(JSON.parse(body || '{}'));
                }
                catch {
                    reject(new Error('Request body must be valid JSON.'));
                }
            });
            request.on('error', reject);
        });
    }
    async handleHttp(request, response) {
        const requestUrl = new URL(request.url || '/', 'http://localhost');
        if (request.method === 'GET' && requestUrl.pathname === '/browser-output') {
            try {
                const htmlPath = path_1.default.join(__dirname, '../renderer/app/browser-output.html');
                response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
                response.end(await fs_1.default.promises.readFile(htmlPath));
            }
            catch {
                this.sendJson(response, 503, { error: 'Browser output assets are unavailable in this build.' });
            }
            return;
        }
        const browserAssets = {
            '/browser-output.js': { filename: 'bundle-browser-output.js', contentType: 'text/javascript; charset=utf-8' },
            '/browser-output.css': { filename: 'bundle-browser-output.css', contentType: 'text/css; charset=utf-8' },
        };
        const browserAsset = browserAssets[requestUrl.pathname];
        if (request.method === 'GET' && browserAsset) {
            try {
                const assetPath = path_1.default.join(__dirname, '../renderer/app', browserAsset.filename);
                response.writeHead(200, { 'content-type': browserAsset.contentType, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
                response.end(await fs_1.default.promises.readFile(assetPath));
            }
            catch {
                response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
                response.end('Browser output asset not found');
            }
            return;
        }
        if (requestUrl.pathname === '/browser-output-media') {
            await this.serveBrowserMedia(request, response, requestUrl);
            return;
        }
        if ((requestUrl.pathname === '/' || requestUrl.pathname === '/remote') && request.method === 'GET') {
            response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            response.end(remotePage);
            return;
        }
        if (!requestUrl.pathname.startsWith('/api/v1/')) {
            response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            response.end('Not found');
            return;
        }
        const authorization = request.headers.authorization || '';
        const bearerToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1];
        if (!this.tokenMatches(bearerToken, this.roleTokens.operator)) {
            this.sendJson(response, 401, { error: 'A valid operator token is required.' });
            return;
        }
        if (request.method === 'GET' && (requestUrl.pathname === '/api/v1/status' || requestUrl.pathname === '/api/v1/state')) {
            this.sendJson(response, 200, {
                apiVersion: 1,
                enabled: this.httpServer.listening,
                lanEnabled: this.lanEnabled,
                outputs: Array.from(this.currentStates, ([outId, state]) => ({ outId, state })),
            });
            return;
        }
        if (request.method === 'GET' && requestUrl.pathname === '/api/v1/macros') {
            this.sendJson(response, 200, { apiVersion: 1, macros: this.macroListProvider() });
            return;
        }
        if (request.method === 'GET' && (requestUrl.pathname === '/api/v1/outputs' || requestUrl.pathname === '/api/v1/outputs/health')) {
            this.sendJson(response, 200, { apiVersion: 1, outputs: this.outputHealthProvider() });
            return;
        }
        if (request.method === 'POST' && requestUrl.pathname === '/api/v1/control') {
            try {
                const body = await this.readJsonBody(request, response);
                const action = String(body?.action || '');
                if (!isAllowedControlAction(action)) {
                    this.sendJson(response, 400, { error: 'Unsupported control action.' });
                    return;
                }
                this.emit('remote-action', { action, role: 'operator' });
                this.sendJson(response, 202, { accepted: true, apiVersion: 1 });
            }
            catch (error) {
                if (!response.headersSent)
                    this.sendJson(response, 400, { error: String(error) });
            }
            return;
        }
        this.sendJson(response, 404, { error: 'API endpoint not found.' });
    }
    static get instance() { return this._instance; }
    setMacroListProvider(provider) {
        this.macroListProvider = provider;
    }
    setOutputHealthProvider(provider) {
        this.outputHealthProvider = provider;
    }
    static start(port = 9090, lanEnabled = false) {
        const previous = this._instance;
        const next = new SyncServer(port, lanEnabled);
        this._instance = next;
        next.ready = (async () => {
            if (previous)
                await previous.close();
            await next.listen();
        })().catch(async (error) => {
            if (this._instance === next)
                this._instance = null;
            throw error;
        });
        return next;
    }
    static async stop() {
        const old = this._instance;
        this._instance = null;
        if (old)
            await old.close();
    }
    status() {
        const addresses = Object.values((0, os_1.networkInterfaces)()).flatMap((interfaces) => (interfaces || []).filter((entry) => entry.family === 'IPv4' && !entry.internal).map((entry) => entry.address));
        return { enabled: this.httpServer.listening, lanEnabled: this.lanEnabled, port: this.port, token: this.roleTokens.operator, roleTokens: { ...this.roleTokens }, addresses };
    }
    broadcast(type, payload) {
        const outputId = Number(payload?.outId);
        if (type === 'state' && Number.isSafeInteger(outputId))
            this.currentStates.set(outputId, payload.state);
        const message = JSON.stringify({ type, payload });
        this.wss.clients.forEach((client) => {
            if (client.readyState !== ws_1.WebSocket.OPEN)
                return;
            const subscribedOutputId = this.browserOutputSubscriptions.get(client);
            if (type === 'state' && subscribedOutputId !== undefined && subscribedOutputId !== outputId)
                return;
            if (type === 'state' && !this.canReceive(this.pairedRoles.get(client), payload?.state))
                return;
            client.send(message);
        });
    }
    broadcastSourceFrame(frame) {
        if (!(0, liveSources_1.validSourceFrame)(frame))
            return;
        const state = this.currentStates.get(frame.outputId);
        if (state?.routedSource?.id !== frame.sourceId)
            return;
        for (const [client, outputId] of this.browserOutputSubscriptions) {
            if (outputId !== frame.outputId || client.readyState !== ws_1.WebSocket.OPEN)
                continue;
            if (!this.canReceive(this.pairedRoles.get(client), state))
                continue;
            if (client.bufferedAmount > 2 * 1024 * 1024)
                continue;
            client.send(JSON.stringify({ type: 'source-frame', payload: frame }));
        }
    }
    broadcastMediaAction(payload) {
        let outputCount = 0;
        for (const [client, outputId] of this.browserOutputSubscriptions) {
            if (client.readyState !== ws_1.WebSocket.OPEN)
                continue;
            if (!this.canReceive(this.pairedRoles.get(client), this.currentStates.get(outputId)))
                continue;
            client.send(JSON.stringify({ type: 'media-action', payload: { ...payload, outputId } }));
            outputCount += 1;
        }
        return outputCount;
    }
    async close() {
        this.wss.clients.forEach((client) => client.close(1001, 'remote server stopped'));
        this.browserOutputSubscriptions.clear();
        await this.ready.catch(() => undefined);
        if (this.httpServer.listening)
            await new Promise((resolve) => this.httpServer.close(() => resolve()));
        await new Promise((resolve) => this.wss.close(() => resolve()));
    }
}
exports.SyncServer = SyncServer;
SyncServer._instance = null;
function startSyncServer(port = 9090, lanEnabled = false) { return SyncServer.start(port, lanEnabled); }
function stopSyncServer() { return SyncServer.stop(); }
function getSyncStatus() {
    return SyncServer.instance?.status() || { enabled: false, lanEnabled: false, port: 9090, token: '', roleTokens: { operator: '', stage: '', monitor: '' }, addresses: [] };
}
function broadcastState(state) { SyncServer.instance?.broadcast('state', state); }
function broadcastMediaAction(payload) { return SyncServer.instance?.broadcastMediaAction(payload) || 0; }
function broadcastSourceFrame(frame) { SyncServer.instance?.broadcastSourceFrame(frame); }
