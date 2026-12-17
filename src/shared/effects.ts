export const EFFECT_TYPES = ['brightness', 'contrast', 'saturate', 'hue', 'blur', 'grayscale', 'sepia', 'invert', 'opacity'] as const
export type EffectType = typeof EFFECT_TYPES[number]
export type EffectStep = { type: EffectType; value: number }
export type CubeLut = { size: number; data: number[]; domainMin: [number, number, number]; domainMax: [number, number, number]; title?: string }

const ranges: Record<EffectType, [number, number, number]> = {
  brightness: [0, 200, 100], contrast: [0, 200, 100], saturate: [0, 200, 100], hue: [-360, 360, 0], blur: [0, 20, 0], grayscale: [0, 100, 0], sepia: [0, 100, 0], invert: [0, 100, 0], opacity: [0, 100, 100],
}
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const normalizedLuts = new WeakSet<object>()

export function effectRange(type: EffectType): [number, number, number] { return ranges[type] }

export function normalizeEffectChain(value: unknown): EffectStep[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 12).flatMap((item): EffectStep[] => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !EFFECT_TYPES.includes(item.type)) return []
    const [min, max, fallback] = ranges[item.type as EffectType]
    const numeric = typeof item.value === 'number' || typeof item.value === 'string' && item.value.trim() ? Number(item.value) : NaN
    return [{ type: item.type as EffectType, value: Number.isFinite(numeric) ? clamp(numeric, min, max) : fallback }]
  })
}

export function effectChainFilter(value: unknown): string | undefined {
  const filters = normalizeEffectChain(value).map(({ type, value }) => {
    if (type === 'hue') return `hue-rotate(${value}deg)`
    if (type === 'blur') return `blur(${value}px)`
    return `${type}(${value}%)`
  })
  return filters.length ? filters.join(' ') : undefined
}

export function normalizeCubeLut(value: unknown): CubeLut | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  if (normalizedLuts.has(value)) return value as CubeLut
  const source = value as Record<string, unknown>
  const size = Number(source.size)
  if (!Number.isInteger(size) || size < 2 || size > 33 || !Array.isArray(source.data) || source.data.length !== size ** 3 * 3) return undefined
  if (source.data.some((entry) => typeof entry !== 'number' || !Number.isFinite(entry))) return undefined
  const domain = (raw: unknown, fallback: [number, number, number]): [number, number, number] => Array.isArray(raw) && raw.length === 3 && raw.every((entry) => typeof entry === 'number' && Number.isFinite(entry)) ? raw as [number, number, number] : fallback
  const domainMin = domain(source.domainMin, [0, 0, 0]), domainMax = domain(source.domainMax, [1, 1, 1])
  if (domainMin.some((entry, index) => entry >= domainMax[index])) return undefined
  const normalized: CubeLut = { size, data: source.data as number[], domainMin, domainMax, ...(typeof source.title === 'string' ? { title: source.title.slice(0, 120) } : {}) }
  normalizedLuts.add(normalized); return normalized
}

export function parseCubeLut(text: string): CubeLut {
  if (typeof text !== 'string' || text.length > 4 * 1024 * 1024) throw new Error('3D LUT files must be text up to 4 MB.')
  let size = 0, title = ''
  let domainMin: [number, number, number] = [0, 0, 0], domainMax: [number, number, number] = [1, 1, 1]
  const data: number[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#(?=(?:[^"]*"[^"]*")*[^"]*$).*$/, '').trim(); if (!line) continue
    const [command, ...tokens] = line.split(/\s+/)
    if (command.toUpperCase() === 'TITLE') { title = tokens.join(' ').replace(/^"|"$/g, '').slice(0, 120); continue }
    if (command.toUpperCase() === 'LUT_1D_SIZE') throw new Error('1D LUTs are not supported; choose a 3D .cube LUT.')
    if (command.toUpperCase() === 'LUT_3D_SIZE') { size = Number(tokens[0]); if (tokens.length !== 1 || !Number.isInteger(size) || size < 2 || size > 33) throw new Error('3D LUT size must be between 2 and 33.'); continue }
    if (command.toUpperCase() === 'DOMAIN_MIN' || command.toUpperCase() === 'DOMAIN_MAX') {
      if (tokens.length !== 3 || tokens.some((token) => !Number.isFinite(Number(token)))) throw new Error('3D LUT domain must contain three finite numbers.')
      const domain = tokens.map(Number) as [number, number, number]
      if (command.toUpperCase() === 'DOMAIN_MIN') domainMin = domain; else domainMax = domain
      continue
    }
    if (tokens.length !== 2 || [command, ...tokens].some((token) => !Number.isFinite(Number(token)))) throw new Error('3D LUT data must contain RGB triples.')
    if (data.length >= 33 ** 3 * 3) throw new Error('3D LUT contains too many entries.')
    data.push(Number(command), Number(tokens[0]), Number(tokens[1]))
  }
  if (!size) throw new Error('The file does not declare LUT_3D_SIZE.')
  if (domainMin.some((entry, index) => entry >= domainMax[index])) throw new Error('3D LUT domain minimum must be below maximum.')
  if (data.length !== size ** 3 * 3) throw new Error(`3D LUT expects ${size ** 3} RGB entries; found ${data.length / 3}.`)
  return { size, data, domainMin, domainMax, ...(title ? { title } : {}) }
}

export function applyCubeLut(pixels: Uint8ClampedArray, value: unknown, strength = 100): void {
  const lut = normalizeCubeLut(value); if (!lut) return
  const amount = clamp(Number.isFinite(strength) ? strength : 100, 0, 100) / 100
  if (!amount) return
  const { size, data, domainMin, domainMax } = lut
  const coordinate = (channel: number, index: number) => clamp((channel / 255 - domainMin[index]) / (domainMax[index] - domainMin[index]), 0, 1) * (size - 1)
  const position = [0, 0, 0], low = [0, 0, 0], high = [0, 0, 0], fraction = [0, 0, 0]
  const weights = new Array<number>(8), offsets = new Array<number>(8)
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if (!pixels[index + 3]) continue
    for (let channel = 0; channel < 3; channel++) {
      position[channel] = coordinate(pixels[index + channel], channel)
      low[channel] = Math.floor(position[channel]); high[channel] = Math.min(size - 1, Math.ceil(position[channel])); fraction[channel] = position[channel] - low[channel]
    }
    const r = fraction[0], g = fraction[1], b = fraction[2]
    weights[0] = (1 - r) * (1 - g) * (1 - b); weights[1] = r * (1 - g) * (1 - b); weights[2] = (1 - r) * g * (1 - b); weights[3] = r * g * (1 - b); weights[4] = (1 - r) * (1 - g) * b; weights[5] = r * (1 - g) * b; weights[6] = (1 - r) * g * b; weights[7] = r * g * b
    offsets[0] = ((low[2] * size + low[1]) * size + low[0]) * 3; offsets[1] = ((low[2] * size + low[1]) * size + high[0]) * 3; offsets[2] = ((low[2] * size + high[1]) * size + low[0]) * 3; offsets[3] = ((low[2] * size + high[1]) * size + high[0]) * 3; offsets[4] = ((high[2] * size + low[1]) * size + low[0]) * 3; offsets[5] = ((high[2] * size + low[1]) * size + high[0]) * 3; offsets[6] = ((high[2] * size + high[1]) * size + low[0]) * 3; offsets[7] = ((high[2] * size + high[1]) * size + high[0]) * 3
    for (let channel = 0; channel < 3; channel++) {
      let value = 0
      for (let corner = 0; corner < 8; corner++) if (weights[corner]) value += data[offsets[corner] + channel] * weights[corner]
      pixels[index + channel] = Math.round(pixels[index + channel] * (1 - amount) + clamp(value, 0, 1) * 255 * amount)
    }
  }
}
