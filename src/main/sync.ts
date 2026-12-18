import { createServer, IncomingMessage, ServerResponse } from 'http'
import { isStageOutputRole } from '../shared/outputRoles'
import { SourceAudioLevel, SourceFrame, validSourceFrame, validSourceAudioLevel } from '../shared/liveSources'
import { networkInterfaces } from 'os'
import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { EventEmitter } from 'events'
import { RawData, WebSocketServer, WebSocket } from 'ws'
import fs from 'fs'
import path from 'path'
import { localMediaPath, isLocalMediaPath } from './mediaPaths'
import { remotePage } from './remotePage'
import { EMPTY_REMOTE_WORKSPACE, RemoteWorkspace } from '../shared/remote'

export type RemoteRole = 'operator' | 'stage' | 'monitor'
export type RemoteStatus = { enabled: boolean; lanEnabled: boolean; port: number; token: string; roleTokens: Record<RemoteRole, string>; addresses: string[] }

const CONTROL_ACTION_PATTERN = /^(cue\.(?:next|previous|live)|cue\.select:\d{1,10}|playlist\.select:\d{1,10}|macro\.run:\d{1,10}|output\.(?:black|logo|clear)|timer\.stop|timer\.start:\d{1,6}|stage\.message:.{1,500})$/
const rendererAssetPath = (...segments: string[]): string => {
  const compiled = path.resolve(__dirname, '../../renderer/app', ...segments)
  if (fs.existsSync(compiled)) return compiled
  return path.resolve(__dirname, '../renderer/app', ...segments)
}

const BROWSER_MEDIA_KEYS = new Set(['src', 'mediaPath', 'backgroundImage', 'poster', 'fillImagePath', 'announcementImagePath', 'propsImagePath', 'lowerThirdImagePath', 'alertImagePath'])
const BROWSER_MEDIA_TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
}

function isAllowedControlAction(action: string): boolean {
  return action.length <= 512 && CONTROL_ACTION_PATTERN.test(action)
}

export class SyncServer extends EventEmitter {
  private static _instance: SyncServer | null = null
  private httpServer = createServer((request, response) => this.handleHttp(request, response))
  private wss = new WebSocketServer({ server: this.httpServer, maxPayload: 16 * 1024 })
  private roleTokens: Record<RemoteRole, string>
  private lanEnabled: boolean
  private port: number
  private currentStates = new Map<number, any>()
  private sourceAudioLevels = new Map<number, SourceAudioLevel>()
  ready: Promise<void> = Promise.resolve()
  private pairedRoles = new Map<WebSocket, 'operator' | 'stage' | 'monitor'>()
  private browserOutputSubscriptions = new Map<WebSocket, number>()
  private macroListProvider: () => Array<{ id: number; projectId: number; name: string; actionCount: number }> = () => []
  private outputHealthProvider: () => Array<Record<string, unknown>> = () => []
  private workspaceProvider: () => RemoteWorkspace = () => EMPTY_REMOTE_WORKSPACE

  private constructor(port: number, lanEnabled: boolean) {
    super()
    this.port = port
    this.lanEnabled = lanEnabled
    this.roleTokens = {
      operator: randomBytes(24).toString('base64url'),
      stage: randomBytes(24).toString('base64url'),
      monitor: randomBytes(24).toString('base64url'),
    }
    this.wss.on('connection', (ws: WebSocket) => {
      let role: 'operator' | 'stage' | 'monitor' | null = null
      const authTimeout = setTimeout(() => { if (!role) ws.close(4001, 'pairing required') }, 10_000)
      ws.on('message', (data: RawData) => {
        let msg: any
        try { msg = JSON.parse(data.toString()) } catch { ws.send(JSON.stringify({ type: 'error', message: 'Malformed message.' })); return }
        if (!role) {
          const requestedRole = msg?.role as RemoteRole
          if (msg?.type !== 'pair' || !['operator', 'stage', 'monitor'].includes(requestedRole) || !this.tokenMatches(msg.token, this.roleTokens[requestedRole])) {
            ws.send(JSON.stringify({ type: 'error', message: 'Pairing rejected.' }))
            ws.close(4003, 'pairing rejected')
            return
          }
          role = msg.role
          this.pairedRoles.set(ws, role as 'operator' | 'stage' | 'monitor')
          const requestedOutputId = Number(msg.outputId)
          if (role !== 'operator' && Number.isSafeInteger(requestedOutputId) && requestedOutputId >= 1 && requestedOutputId <= 64) {
            this.browserOutputSubscriptions.set(ws, requestedOutputId)
          }
          clearTimeout(authTimeout)
          ws.send(JSON.stringify({ type: 'paired', role }))
          if (role === 'operator') ws.send(JSON.stringify({ type: 'workspace', payload: this.workspaceProvider() }))
          ws.send(JSON.stringify({ type: 'health', payload: this.healthForRole(role) }))
          for (const [outId, state] of this.currentStates) {
            const subscribedOutputId = this.browserOutputSubscriptions.get(ws)
            if (subscribedOutputId !== undefined && outId !== subscribedOutputId) continue
            if (this.canReceive(role, state)) { ws.send(JSON.stringify({ type: 'state', payload: { outId, state } })); const level = this.sourceAudioLevels.get(outId); if (level && level.sourceId === state?.routedSource?.id) ws.send(JSON.stringify({ type: 'source-audio-level', payload: level })) }
          }
          return
        }
        if (msg?.type === 'workspace' && role === 'operator') { ws.send(JSON.stringify({ type: 'workspace', payload: this.workspaceProvider() })); return }
        if (msg?.type === 'health') { ws.send(JSON.stringify({ type: 'health', payload: this.healthForRole(role) })); return }
        if (msg?.type === 'control') {
          if (role !== 'operator') { ws.send(JSON.stringify({ type: 'error', message: 'This paired role is read-only.' })); return }
          const action = String(msg.action || '')
          if (!isAllowedControlAction(action)) {
            ws.send(JSON.stringify({ type: 'error', message: 'Unsupported control action.' }))
            return
          }
          this.emit('remote-action', { action, role })
        }
      })
      ws.on('close', () => { clearTimeout(authTimeout); this.pairedRoles.delete(ws); this.browserOutputSubscriptions.delete(ws) })
    })
  }

  private listen(): Promise<void> {
    if (this.httpServer.listening) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const onError = (error: Error) => { this.httpServer.off('listening', onListening); reject(error) }
      const onListening = () => { this.httpServer.off('error', onError); console.log(`WorshipPresenter paired remote listening on port ${this.port} (${this.lanEnabled ? 'LAN' : 'localhost'})`); resolve() }
      this.httpServer.once('error', onError)
      this.httpServer.once('listening', onListening)
      this.httpServer.listen(this.port, this.lanEnabled ? '0.0.0.0' : '127.0.0.1')
    })
  }

  private canReceive(role: RemoteRole | null | undefined, state: any): boolean {
    if (role === 'operator') return true
    if (role === 'stage') return isStageOutputRole(state?.role)
    if (role === 'monitor') return !isStageOutputRole(state?.role)
    return false
  }

  private healthForRole(role: RemoteRole | null): Array<Record<string, unknown>> {
    const rows = this.outputHealthProvider()
    if (role === 'operator') return rows
    if (role === 'stage') return rows.filter((row) => isStageOutputRole(row.role))
    if (role === 'monitor') return rows.filter((row) => !isStageOutputRole(row.role))
    return []
  }

  private tokenMatches(candidate: unknown, expected: string): boolean {
    const candidateHash = createHash('sha256').update(String(candidate ?? '')).digest()
    const expectedHash = createHash('sha256').update(expected).digest()
    return timingSafeEqual(candidateHash, expectedHash)
  }

  private sendJson(response: ServerResponse, status: number, value: unknown) {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    response.end(JSON.stringify(value))
  }

  private currentMediaPaths(role: 'monitor' | 'stage', outputId: number): Set<string> {
    const paths = new Set<string>()
    const visit = (value: unknown, key = '') => {
      if (typeof value === 'string') {
        if (!BROWSER_MEDIA_KEYS.has(key) || !value || /^(?:https?:|data:|blob:)/i.test(value)) return
        if (isLocalMediaPath(value)) paths.add(value)
        return
      }
      if (Array.isArray(value)) {
        value.forEach((item) => visit(item))
        return
      }
      if (value && typeof value === 'object') {
        Object.entries(value as Record<string, unknown>).forEach(([childKey, child]) => visit(child, childKey))
      }
    }
    for (const [outId, state] of this.currentStates) {
      if (outId !== outputId) continue
      if (!this.canReceive(role, state)) continue
      visit(state)
    }
    return paths
  }

  private async serveBrowserMedia(request: IncomingMessage, response: ServerResponse, requestUrl: URL) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { allow: 'GET, HEAD' })
      response.end()
      return
    }
    const token = requestUrl.searchParams.get('token') || ''
    const role = this.tokenMatches(token, this.roleTokens.monitor) ? 'monitor'
      : this.tokenMatches(token, this.roleTokens.stage) ? 'stage'
        : null
    const outputId = Number(requestUrl.searchParams.get('out'))
    const requestedPath = requestUrl.searchParams.get('path') || ''
    if (!role || !Number.isSafeInteger(outputId) || outputId < 1 || outputId > 64 || !requestedPath || requestedPath.length > 4096 || !this.currentMediaPaths(role, outputId).has(requestedPath)) {
      response.writeHead(404, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
      response.end()
      return
    }

    try {
      const localPath = localMediaPath(requestedPath)
      const resolvedPath = await fs.promises.realpath(localPath)
      const extension = path.extname(resolvedPath).toLowerCase()
      const contentType = BROWSER_MEDIA_TYPES[extension]
      if (!contentType) {
        response.writeHead(415, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        response.end()
        return
      }
      const info = await fs.promises.stat(resolvedPath)
      if (!info.isFile() || info.size === 0) {
        response.writeHead(404, { 'cache-control': 'no-store' })
        response.end()
        return
      }

      let start = 0
      let end = Math.max(0, info.size - 1)
      let statusCode = 200
      const rangeHeader = request.headers.range
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader)
        if (!match || info.size === 0) {
          response.writeHead(416, { 'content-range': `bytes */${info.size}`, 'cache-control': 'no-store' })
          response.end()
          return
        }
        if (match[1]) {
          start = Number(match[1])
          end = match[2] ? Number(match[2]) : end
        } else {
          const suffixLength = Number(match[2])
          start = Math.max(0, info.size - suffixLength)
        }
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= info.size) {
          response.writeHead(416, { 'content-range': `bytes */${info.size}`, 'cache-control': 'no-store' })
          response.end()
          return
        }
        end = Math.min(end, info.size - 1)
        statusCode = 206
      }

      response.writeHead(statusCode, {
        'accept-ranges': 'bytes',
        'cache-control': 'private, no-store',
        'content-length': end - start + 1,
        'content-type': contentType,
        'x-content-type-options': 'nosniff',
        ...(statusCode === 206 ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {}),
      })
      if (request.method === 'HEAD') {
        response.end()
        return
      }
      const stream = fs.createReadStream(resolvedPath, { start, end })
      stream.on('error', () => response.destroy())
      stream.pipe(response)
    } catch {
      if (!response.headersSent) response.writeHead(404, { 'cache-control': 'no-store' })
      response.end()
    }
  }

  private readJsonBody(request: IncomingMessage, response: ServerResponse): Promise<any> {
    return new Promise((resolve, reject) => {
      let body = ''
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8')
        if (Buffer.byteLength(body, 'utf8') > 8192) {
          this.sendJson(response, 413, { error: 'Request body exceeds 8 KB.' })
          request.destroy()
          reject(new Error('Request body exceeds 8 KB.'))
        }
      })
      request.on('end', () => {
        try { resolve(JSON.parse(body || '{}')) }
        catch { reject(new Error('Request body must be valid JSON.')) }
      })
      request.on('error', reject)
    })
  }

  private async handleHttp(request: IncomingMessage, response: ServerResponse) {
    const requestUrl = new URL(request.url || '/', 'http://localhost')
    if (request.method === 'GET' && requestUrl.pathname === '/browser-output') {
      try {
        const html = await fs.promises.readFile(rendererAssetPath('browser-output.html'))
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        response.end(html)
      } catch {
        this.sendJson(response, 503, { error: 'Browser output assets are unavailable in this build.' })
      }
      return
    }
    const browserAssets: Record<string, { filename: string; contentType: string }> = {
      '/browser-output.js': { filename: 'bundle-browser-output.js', contentType: 'text/javascript; charset=utf-8' },
      '/browser-output.css': { filename: 'bundle-browser-output.css', contentType: 'text/css; charset=utf-8' },
    }
    const browserAsset = browserAssets[requestUrl.pathname]
    if (request.method === 'GET' && browserAsset) {
      try {
        const asset = await fs.promises.readFile(rendererAssetPath(browserAsset.filename))
        response.writeHead(200, { 'content-type': browserAsset.contentType, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
        response.end(asset)
      } catch {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        response.end('Browser output asset not found')
      }
      return
    }
    if (requestUrl.pathname === '/browser-output-media') {
      await this.serveBrowserMedia(request, response, requestUrl)
      return
    }
    if ((requestUrl.pathname === '/' || requestUrl.pathname === '/remote') && request.method === 'GET') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      response.end(remotePage)
      return
    }
    if (!requestUrl.pathname.startsWith('/api/v1/')) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }
    const authorization = request.headers.authorization || ''
    const bearerToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]
    if (!this.tokenMatches(bearerToken, this.roleTokens.operator)) {
      this.sendJson(response, 401, { error: 'A valid operator token is required.' })
      return
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/api/v1/status' || requestUrl.pathname === '/api/v1/state')) {
      this.sendJson(response, 200, {
        apiVersion: 1,
        enabled: this.httpServer.listening,
        lanEnabled: this.lanEnabled,
        outputs: Array.from(this.currentStates, ([outId, state]) => ({ outId, state })),
      })
      return
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/api/v1/playlists' || requestUrl.pathname === '/api/v1/workspace')) {
      this.sendJson(response, 200, { apiVersion: 1, workspace: this.workspaceProvider() })
      return
    }
    if (request.method === 'GET' && requestUrl.pathname === '/api/v1/macros') {
      this.sendJson(response, 200, { apiVersion: 1, macros: this.macroListProvider() })
      return
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/api/v1/outputs' || requestUrl.pathname === '/api/v1/outputs/health')) {
      this.sendJson(response, 200, { apiVersion: 1, outputs: this.outputHealthProvider() })
      return
    }
    if (request.method === 'POST' && requestUrl.pathname === '/api/v1/control') {
      try {
        const body = await this.readJsonBody(request, response)
        const action = String(body?.action || '')
        if (!isAllowedControlAction(action)) {
          this.sendJson(response, 400, { error: 'Unsupported control action.' })
          return
        }
        this.emit('remote-action', { action, role: 'operator' })
        this.sendJson(response, 202, { accepted: true, apiVersion: 1 })
      } catch (error) {
        if (!response.headersSent) this.sendJson(response, 400, { error: String(error) })
      }
      return
    }
    this.sendJson(response, 404, { error: 'API endpoint not found.' })
  }

  static get instance(): SyncServer | null { return this._instance }

  setMacroListProvider(provider: () => Array<{ id: number; projectId: number; name: string; actionCount: number }>) {
    this.macroListProvider = provider
  }

  setOutputHealthProvider(provider: () => Array<Record<string, unknown>>) {
    this.outputHealthProvider = provider
  }

  setWorkspaceProvider(provider: () => RemoteWorkspace) { this.workspaceProvider = provider }

  broadcastWorkspace(): void {
    const payload = this.workspaceProvider()
    const message = JSON.stringify({ type: 'workspace', payload })
    this.wss.clients.forEach((client) => { if (client.readyState === WebSocket.OPEN && this.pairedRoles.get(client) === 'operator') client.send(message) })
  }

  static start(port = 9090, lanEnabled = false): SyncServer {
    const previous = this._instance
    const next = new SyncServer(port, lanEnabled)
    this._instance = next
    next.ready = (async () => {
      if (previous) await previous.close()
      await next.listen()
    })().catch(async (error) => {
      if (this._instance === next) this._instance = null
      throw error
    })
    return next
  }

  static async stop() {
    const old = this._instance
    this._instance = null
    if (old) await old.close()
  }

  status(): RemoteStatus {
    const addresses = Object.values(networkInterfaces()).flatMap((interfaces) => (interfaces || []).filter((entry) => entry.family === 'IPv4' && !entry.internal).map((entry) => entry.address))
    return { enabled: this.httpServer.listening, lanEnabled: this.lanEnabled, port: this.port, token: this.roleTokens.operator, roleTokens: { ...this.roleTokens }, addresses }
  }

  broadcast(type: string, payload: any) {
    const outputId = Number(payload?.outId)
    if (type === 'state' && Number.isSafeInteger(outputId)) { this.currentStates.set(outputId, payload.state); const level = this.sourceAudioLevels.get(outputId); if (level && level.sourceId !== payload.state?.routedSource?.id) this.sourceAudioLevels.delete(outputId) }
    const message = JSON.stringify({ type, payload })
    this.wss.clients.forEach((client: WebSocket) => {
      if (client.readyState !== WebSocket.OPEN) return
      const subscribedOutputId = this.browserOutputSubscriptions.get(client)
      if (type === 'state' && subscribedOutputId !== undefined && subscribedOutputId !== outputId) return
      if (type === 'state' && !this.canReceive(this.pairedRoles.get(client), payload?.state)) return
      client.send(message)
    })
  }

  broadcastSourceFrame(frame: SourceFrame): void {
    if (!validSourceFrame(frame)) return
    const state = this.currentStates.get(frame.outputId)
    if (state?.routedSource?.id !== frame.sourceId) return
    for (const [client, outputId] of this.browserOutputSubscriptions) {
      if (outputId !== frame.outputId || client.readyState !== WebSocket.OPEN) continue
      if (!this.canReceive(this.pairedRoles.get(client), state)) continue
      if (client.bufferedAmount > 2 * 1024 * 1024) continue
      client.send(JSON.stringify({ type: 'source-frame', payload: frame }))
    }
  }

  broadcastSourceAudioLevel(level: SourceAudioLevel): void {
    if (!validSourceAudioLevel(level)) return
    const state = this.currentStates.get(level.outputId)
    if (state?.routedSource?.id !== level.sourceId || state.routedSource?.kind !== 'generated' || !state.routedSource.generator?.reactive) return
    this.sourceAudioLevels.set(level.outputId, level)
    for (const [client, outputId] of this.browserOutputSubscriptions) {
      if (outputId !== level.outputId || client.readyState !== WebSocket.OPEN || !this.canReceive(this.pairedRoles.get(client), state) || client.bufferedAmount > 2 * 1024 * 1024) continue
      client.send(JSON.stringify({ type: 'source-audio-level', payload: level }))
    }
  }

  broadcastMediaAction(payload: { action: string; seconds?: number }): number {
    let outputCount = 0
    for (const [client, outputId] of this.browserOutputSubscriptions) {
      if (client.readyState !== WebSocket.OPEN) continue
      if (!this.canReceive(this.pairedRoles.get(client), this.currentStates.get(outputId))) continue
      client.send(JSON.stringify({ type: 'media-action', payload: { ...payload, outputId } }))
      outputCount += 1
    }
    return outputCount
  }

  async close(): Promise<void> {
    this.wss.clients.forEach((client) => client.close(1001, 'remote server stopped'))
    this.browserOutputSubscriptions.clear()
    await this.ready.catch(() => undefined)
    if (this.httpServer.listening) await new Promise<void>((resolve) => this.httpServer.close(() => resolve()))
    await new Promise<void>((resolve) => this.wss.close(() => resolve()))
  }
}

export function startSyncServer(port = 9090, lanEnabled = false) { return SyncServer.start(port, lanEnabled) }
export function stopSyncServer() { return SyncServer.stop() }
export function getSyncStatus(): RemoteStatus {
  return SyncServer.instance?.status() || { enabled: false, lanEnabled: false, port: 9090, token: '', roleTokens: { operator: '', stage: '', monitor: '' }, addresses: [] }
}
export function broadcastState(state: any) { SyncServer.instance?.broadcast('state', state) }
export function broadcastMediaAction(payload: { action: string; seconds?: number }) { return SyncServer.instance?.broadcastMediaAction(payload) || 0 }

export function broadcastSourceFrame(frame: SourceFrame) { SyncServer.instance?.broadcastSourceFrame(frame) }
export function broadcastSourceAudioLevel(level: SourceAudioLevel) { SyncServer.instance?.broadcastSourceAudioLevel(level) }
