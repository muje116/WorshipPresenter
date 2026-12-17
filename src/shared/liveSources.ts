export type RoutedSource = { id: string; kind: 'camera' | 'screen' | 'network'; label: string; deviceId?: string; url?: string; layout?: 'full' | 'pip' }
export type SourceFrame = { outputId: number; sourceId: string; data: string; sentAt: number }

export function normalizeNetworkSource(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Enter an HTTP or HTTPS network media URL.')
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter a valid HTTP or HTTPS network media URL.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Network sources must use HTTP or HTTPS without embedded credentials.')
  return url.toString()
}

export function validSourceFrame(value: unknown): value is SourceFrame {
  const frame = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return Number.isSafeInteger(frame.outputId) && Number(frame.outputId) >= 1 && Number(frame.outputId) <= 64 && typeof frame.sourceId === 'string' && frame.sourceId.length > 0 && frame.sourceId.length <= 200 && typeof frame.data === 'string' && frame.data.length <= 750_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(frame.data) && typeof frame.sentAt === 'number' && Number.isFinite(frame.sentAt)
}
