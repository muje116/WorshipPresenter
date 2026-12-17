import { startSyncServer, broadcastState, broadcastSourceFrame, broadcastSourceAudioLevel, stopSyncServer } from '../src/main/sync'
const WebSocket = require('ws')

const waitMessage = (client: any, type: string): Promise<any> => new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 3000); const listener = (data: Buffer) => { const message = JSON.parse(data.toString()); if (message.type === type) { clearTimeout(timeout); client.off('message', listener); resolve(message) } }; client.on('message', listener) })
const connect = (port: number) => new Promise<any>((resolve, reject) => { const client = new WebSocket(`ws://localhost:${port}`); client.once('open', () => resolve(client)); client.once('error', reject) })
const pair = async (client: any, role: string, token: string, outputId?: number) => { const result = waitMessage(client, 'paired'); client.send(JSON.stringify({ type: 'pair', role, token, ...(outputId ? { outputId } : {}) })); return result }

afterEach(async () => { await stopSyncServer() })

test('broadcasts state only to paired clients and isolates stage/confidence from monitor roles', async () => {
  const port = 9099, server = startSyncServer(port); await server.ready
  const unpaired = await connect(port), monitor = await connect(port), stage = await connect(port), operator = await connect(port)
  const unpairedMessages: any[] = []; unpaired.on('message', (data: Buffer) => unpairedMessages.push(JSON.parse(data.toString())))
  await pair(monitor, 'monitor', server.status().roleTokens.monitor)
  await pair(stage, 'stage', server.status().roleTokens.stage)
  await pair(operator, 'operator', server.status().roleTokens.operator)
  const monitorStates: any[] = [], stageStates: any[] = []
  monitor.on('message', (data: Buffer) => { const message = JSON.parse(data.toString()); if (message.type === 'state') monitorStates.push(message.payload) })
  stage.on('message', (data: Buffer) => { const message = JSON.parse(data.toString()); if (message.type === 'state') stageStates.push(message.payload) })
  const operatorState = waitMessage(operator, 'state')
  broadcastState({ outId: 1, state: { slideTitle: 'Audience', role: 'primary' } })
  expect((await operatorState).payload.outId).toBe(1)
  const stageState = waitMessage(stage, 'state')
  broadcastState({ outId: 3, state: { slideTitle: 'Private notes', role: 'confidence', stage: { notes: 'Private' } } })
  expect((await stageState).payload.state.stage.notes).toBe('Private')
  await new Promise((resolve) => setTimeout(resolve, 30))
  expect(unpairedMessages).toEqual([])
  expect(monitorStates.map((item) => item.outId)).toEqual([1])
  expect(stageStates.map((item) => item.outId)).toEqual([3])
  unpaired.close(); monitor.close(); stage.close(); operator.close()
})

test('source frames are sent only to the paired output and matching route', async () => {
  const port = 9099, server = startSyncServer(port); await server.ready
  const monitor = await connect(port); await pair(monitor, 'monitor', server.status().roleTokens.monitor, 1)
  const received: any[] = []; monitor.on('message', (data: Buffer) => received.push(JSON.parse(data.toString())))
  broadcastState({ outId: 1, state: { role: 'primary', routedSource: { id: 'camera-1' } } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const frame = { outputId: 1, sourceId: 'camera-1', data: 'data:image/jpeg;base64,YQ==', sentAt: Date.now() }
  const next = waitMessage(monitor, 'source-frame'); broadcastSourceFrame(frame); expect((await next).payload).toEqual(frame)
  broadcastSourceFrame({ ...frame, outputId: 2 }); broadcastSourceFrame({ ...frame, sourceId: 'wrong' })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(received.filter((item) => item.type === 'source-frame')).toHaveLength(1)
  monitor.close()
})

test('reactive audio amplitude is role-scoped, route-matched and replayed to a paired output', async () => {
  const port = 9099, server = startSyncServer(port); await server.ready
  const monitor = await connect(port), other = await connect(port)
  await pair(monitor, 'monitor', server.status().roleTokens.monitor, 1); await pair(other, 'monitor', server.status().roleTokens.monitor, 2)
  const received: any[] = []; other.on('message', (data: Buffer) => received.push(JSON.parse(data.toString())))
  broadcastState({ outId: 1, state: { role: 'primary', routedSource: { id: 'reactive', kind: 'generated', generator: { reactive: true } } } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const level = { outputId: 1, sourceId: 'reactive', level: .65, sentAt: Date.now() }
  const next = waitMessage(monitor, 'source-audio-level'); broadcastSourceAudioLevel(level); expect((await next).payload).toEqual(level)
  broadcastSourceAudioLevel({ ...level, sourceId: 'wrong' }); await new Promise((resolve) => setTimeout(resolve, 20)); expect(received.filter((item) => item.type === 'source-audio-level')).toEqual([])
  const reconnect = await connect(port); const replay = waitMessage(reconnect, 'source-audio-level'); await pair(reconnect, 'monitor', server.status().roleTokens.monitor, 1); expect((await replay).payload).toEqual(level)
  monitor.close(); other.close(); reconnect.close()
})

test('operator workspace and controls are isolated; monitor health excludes stage outputs', async () => {
  const port = 9099, server = startSyncServer(port); await server.ready
  const workspace = { projectId: 1, projectName: 'Service', activePlaylistId: 2, previewCueId: 3, liveCueId: 4, playlists: [{ id: 2, name: 'Main', cues: [{ id: 3, title: 'Song', type: 'song' }] }] }
  server.setWorkspaceProvider(() => workspace)
  server.setOutputHealthProvider(() => [{ id: 1, role: 'primary', health: { status: 'ready' } }, { id: 3, role: 'confidence', health: { status: 'ready' } }])
  const operator = await connect(port), monitor = await connect(port), stage = await connect(port)
  const operatorWorkspace = waitMessage(operator, 'workspace'), monitorHealth = waitMessage(monitor, 'health'), stageHealth = waitMessage(stage, 'health')
  await pair(operator, 'operator', server.status().roleTokens.operator); await pair(monitor, 'monitor', server.status().roleTokens.monitor); await pair(stage, 'stage', server.status().roleTokens.stage)
  expect((await operatorWorkspace).payload).toEqual(workspace)
  expect((await monitorHealth).payload.map((item: any) => item.id)).toEqual([1])
  expect((await stageHealth).payload.map((item: any) => item.id)).toEqual([3])
  const monitorMessages: string[] = []; monitor.on('message', (data: Buffer) => monitorMessages.push(JSON.parse(data.toString()).type))
  monitor.send(JSON.stringify({ type: 'workspace' })); await new Promise((resolve) => setTimeout(resolve, 20)); expect(monitorMessages).not.toContain('workspace')
  const actions: string[] = []; server.on('remote-action', (payload) => actions.push(payload.action))
  operator.send(JSON.stringify({ type: 'control', action: 'cue.select:3' })); operator.send(JSON.stringify({ type: 'control', action: 'playlist.select:2' }))
  const denied = waitMessage(monitor, 'error'); monitor.send(JSON.stringify({ type: 'control', action: 'cue.live' })); expect((await denied).message).toMatch('read-only')
  await new Promise((resolve) => setTimeout(resolve, 20)); expect(actions).toEqual(['cue.select:3', 'playlist.select:2'])
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/playlists`, { headers: { authorization: `Bearer ${server.status().roleTokens.operator}` } })
  expect(response.status).toBe(200); expect((await response.json() as any).workspace).toEqual(workspace)
  const deniedHttp = await fetch(`http://127.0.0.1:${port}/api/v1/playlists`, { headers: { authorization: `Bearer ${server.status().roleTokens.monitor}` } }); expect(deniedHttp.status).toBe(401)
  operator.close(); monitor.close(); stage.close()
})
