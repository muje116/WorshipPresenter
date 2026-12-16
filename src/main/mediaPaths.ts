import path from 'path'

export function localMediaPath(value: string): string {
  if (!/^file:/i.test(value)) {
    if (process.platform !== 'win32' && /^\\\\/.test(value)) return value.replace(/\\/g, '/')
    return value
  }
  const raw = value.replace(/^file:\/\//i, '').replace(/^file:/i, '').replace(/%5c/gi, '/').replace(/\\/g, '/')
  const decode = (part: string) => part.replace(/(?:%[0-9a-f]{2})+/gi, (match) => { try { return decodeURIComponent(match) } catch { return match } })
  if (raw.startsWith('//') && !raw.startsWith('///')) { const [host, ...segments] = raw.slice(2).split('/'); if (host && host.toLowerCase() !== 'localhost') return process.platform === 'win32' ? `\\\\${host}\\${decode(segments.join('/')).replace(/\//g, '\\')}` : `//${host}/${decode(segments.join('/'))}`; return decode(`/${segments.join('/')}`) }
  if (raw.startsWith('/') || /^[a-z]:\//i.test(raw)) {
    const local = raw.replace(/^\/+/, '/')
    if (process.platform === 'win32') return decode(local.replace(/^\/(?=[a-z]:\/)/i, '')).replace(/\//g, '\\')
    return decode(local)
  }
  const [host, ...segments] = raw.split('/')
  if (!host || host.toLowerCase() === 'localhost') return decode(`/${segments.join('/')}`)
  return process.platform === 'win32' ? `\\\\${host}\\${decode(segments.join('/')).replace(/\//g, '\\')}` : `//${host}/${decode(segments.join('/'))}`
}

export function mediaFileInfo(value: string): { exists: boolean; size: number; modifiedAt: number | null } {
  if (/^(https?:|data:|blob:)/i.test(value)) return { exists: true, size: 0, modifiedAt: null }
  try { const info = require('fs').statSync(localMediaPath(value)) as import('fs').Stats; return { exists: info.isFile(), size: info.size, modifiedAt: info.mtimeMs } } catch { return { exists: false, size: 0, modifiedAt: null } }
}

export function isLocalMediaPath(value: string): boolean {
  return Boolean(value) && !/^(https?:|data:|blob:)/i.test(value) && (/^file:/i.test(value) || path.isAbsolute(value) || /^[a-z]:[\\/]/i.test(value) || value.startsWith('\\\\'))
}
