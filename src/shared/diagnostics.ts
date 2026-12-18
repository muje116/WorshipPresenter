import { OUTPUT_ROLES } from './outputRoles'

export type DiagnosticInput = { appVersion?: string; platform?: string; workspace?: string; outputWindows?: any[]; outputConfigs?: any[]; remote?: { enabled?: boolean; lanEnabled?: boolean; port?: number }; memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number; jsHeapSizeLimit?: number } }

export function buildDiagnostics(input: DiagnosticInput): Record<string, unknown> {
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null
  const status = (value: unknown) => ['idle', 'loading', 'ready', 'unresponsive', 'crashed', 'load-error', 'unknown'].includes(String(value)) ? String(value) : 'unknown'
  const role = (value: unknown) => value === 'audience' ? 'primary' : (OUTPUT_ROLES as readonly string[]).includes(String(value)) ? String(value) : 'unknown'
  return {
    format: 'worship-presenter-diagnostics', version: 1, capturedAt: new Date().toISOString(), appVersion: String(input.appVersion || 'unknown').slice(0, 64), platform: String(input.platform || 'browser').slice(0, 32), workspace: String(input.workspace || 'unknown').slice(0, 64),
    outputs: (input.outputWindows || []).slice(0, 64).map((output) => ({ id: number(output.id), status: status(output.health?.status), hasError: Boolean(output.health?.lastError), fps: number(output.health?.performance?.framesPerSecond), renderLatencyMs: number(output.health?.performance?.renderLatencyMs) })),
    roles: (input.outputConfigs || []).slice(0, 64).map((output) => ({ id: number(output.id), role: role(output.role), active: Boolean(output.active) })),
    remote: { enabled: Boolean(input.remote?.enabled), lanEnabled: Boolean(input.remote?.lanEnabled), port: number(input.remote?.port) },
    memory: input.memory ? { usedJSHeapSize: number(input.memory.usedJSHeapSize), totalJSHeapSize: number(input.memory.totalJSHeapSize), jsHeapSizeLimit: number(input.memory.jsHeapSizeLimit) } : null,
    privacy: 'No audio, transcripts, notes, tokens, project names, media paths, or user credentials are included.',
  }
}
