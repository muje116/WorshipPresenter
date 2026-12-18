import { applyCubeLut, effectChainFilter, normalizeCubeLut, normalizeEffectChain, parseCubeLut } from '../src/shared/effects'
import { assertPresentationScene, presentationElementFilter } from '../src/shared/presentation'

const cube = (size = 2, transform = (r: number, g: number, b: number) => [r, g, b]) => {
  const data: number[] = []
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) data.push(...transform(r / (size - 1), g / (size - 1), b / (size - 1)))
  return { size, data, domainMin: [0, 0, 0] as [number, number, number], domainMax: [1, 1, 1] as [number, number, number] }
}
const cubeText = (value = cube()) => `# example\nTITLE "Smoke #1"\nLUT_3D_SIZE ${value.size}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n${Array.from({ length: value.data.length / 3 }, (_entry, index) => value.data.slice(index * 3, index * 3 + 3).join(' ')).join('\n')}`

test('normalizes bounded ordered effects and preserves legacy filters before the chain', () => {
  expect(normalizeEffectChain([{ type: 'brightness', value: 125 }, { type: 'hue', value: -400 }, { type: 'invalid', value: 2 }, { type: 'blur', value: 3.5 }, { type: 'grayscale', value: '80' }])).toEqual([{ type: 'brightness', value: 125 }, { type: 'hue', value: -360 }, { type: 'blur', value: 3.5 }, { type: 'grayscale', value: 80 }])
  expect(effectChainFilter([{ type: 'hue', value: 90 }, { type: 'saturate', value: 80 }, { type: 'blur', value: 2 }])).toBe('hue-rotate(90deg) saturate(80%) blur(2px)')
  expect(presentationElementFilter({ brightness: 120, effectChain: [{ type: 'grayscale', value: 50 }, { type: 'brightness', value: 90 }] })).toBe('brightness(120%) grayscale(50%) brightness(90%)')
  expect(normalizeEffectChain(Array.from({ length: 15 }, () => ({ type: 'opacity', value: 80 })))).toHaveLength(12)
})

test('parses 3D .cube RGB triples, comments, quoted titles and domains with explicit errors', () => {
  const lut = parseCubeLut(cubeText())
  expect(lut).toEqual({ ...cube(), title: 'Smoke #1' })
  expect(normalizeCubeLut(lut)).toEqual(lut)
  expect(() => parseCubeLut('LUT_1D_SIZE 2\n0 0 0')).toThrow('1D')
  expect(() => parseCubeLut('LUT_3D_SIZE 34')).toThrow('between 2 and 33')
  expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0')).toThrow('expects 8')
  expect(() => parseCubeLut('LUT_3D_SIZE 2\nDOMAIN_MIN 1 0 0\nDOMAIN_MAX 0 1 1')).toThrow('minimum')
  expect(normalizeCubeLut({ ...lut, data: [1] })).toBeUndefined()
})

test('applies true trilinear 3D LUTs and strength without modifying alpha', () => {
  const identity = cube(2)
  const pixels = new Uint8ClampedArray([64, 128, 192, 255, 10, 20, 30, 0])
  applyCubeLut(pixels, identity)
  expect(Array.from(pixels)).toEqual([64, 128, 192, 255, 10, 20, 30, 0])
  const inverse = cube(2, (r, g, b) => [1 - r, 1 - g, 1 - b])
  const mixed = new Uint8ClampedArray([64, 128, 192, 128])
  applyCubeLut(mixed, inverse, 50)
  expect(Array.from(mixed)).toEqual([128, 128, 128, 128])
  const cross = cube(2, (r, g, b) => [b, r, g])
  const crossPixels = new Uint8ClampedArray([64, 128, 192, 255]); applyCubeLut(crossPixels, cross)
  expect(Array.from(crossPixels)).toEqual([192, 64, 128, 255])
  const domain = { ...identity, domainMin: [0.5, 0, 0] as [number, number, number] }
  const bounded = new Uint8ClampedArray([64, 128, 192, 255]); applyCubeLut(bounded, domain)
  expect(Array.from(bounded)).toEqual([0, 128, 192, 255])
})

test('scene validation bounds effect chains and restricts LUTs to media', () => {
  const scene: any = { version: 1, projectId: 1, title: 'Effects', canvas: { width: 1920, height: 1080 }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ type: 'image', x: 0, y: 0, width: 10, height: 10, rotation: 0, visible: true, locked: false, opacity: 1, content: { effectChain: [{ type: 'blur', value: 2 }], lut: cube() } }] }] }
  expect(() => assertPresentationScene(scene)).not.toThrow()
  scene.layers[0].elements[0].type = 'text'; expect(() => assertPresentationScene(scene)).toThrow('image or video')
  scene.layers[0].elements[0].content.lut = null; scene.layers[0].elements[0].content.effectChain = Array.from({ length: 13 }, () => ({ type: 'blur', value: 2 })); expect(() => assertPresentationScene(scene)).toThrow('12 valid effects')
})
