import { buildDiagnostics } from '../src/shared/diagnostics'

test('diagnostics retain output health but omit raw errors, tokens, paths and private data', () => {
  const data = buildDiagnostics({ appVersion: '1.3.0', platform: 'linux', workspace: 'settings', outputWindows: [{ id: 1, health: { status: 'load-error', lastError: 'file:///private/project/secret.txt token=secret', performance: { framesPerSecond: 60, renderLatencyMs: 3 } } }], outputConfigs: [{ id: 1, role: 'stream', active: true }, { id: 2, role: 'private-path', active: false }], remote: { enabled: true, lanEnabled: false, port: 9090, token: 'secret' } as any, transcript: 'private transcript', projectName: 'private project' } as any)
  expect(data.outputs).toEqual([{ id: 1, status: 'load-error', hasError: true, fps: 60, renderLatencyMs: 3 }])
  expect(data.roles).toEqual([{ id: 1, role: 'stream', active: true }, { id: 2, role: 'unknown', active: false }])
  const json = JSON.stringify(data)
  for (const value of ['secret', 'private project', 'private transcript', 'file://', 'lastError', '"token":']) expect(json).not.toContain(value)
  expect(data.remote).toEqual({ enabled: true, lanEnabled: false, port: 9090 })
})
