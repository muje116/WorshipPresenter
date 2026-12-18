export const OUTPUT_ROLES = ['primary', 'extended', 'stage', 'key-fill', 'stream', 'lobby', 'confidence'] as const
export type OutputRole = typeof OUTPUT_ROLES[number]

export function normalizeOutputRole(value: unknown, fallback: OutputRole = 'primary'): OutputRole {
  if (typeof value !== 'string') return fallback
  if (OUTPUT_ROLES.includes(value as OutputRole)) return value as OutputRole
  if (value === 'audience') return 'primary'
  if (value === 'keyfill' || value === 'key_fill') return 'key-fill'
  return fallback
}

export const isStageOutputRole = (value: unknown): boolean => value === 'stage' || value === 'confidence'
export const outputRoleLabel = (value: unknown): string => ({ primary: 'Primary', extended: 'Extended', stage: 'Stage', 'key-fill': 'Alpha / Key Fill', stream: 'Stream', lobby: 'Lobby', confidence: 'Confidence' } as Record<string, string>)[String(value)] || 'Audience'
