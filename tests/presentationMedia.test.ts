import { presentationAssetName, presentationAssetUrl, presentationMediaType, presentationTextGeometry } from '../src/shared/presentation'
import { createGeneratedTextScene, createMediaScene } from '../src/shared/presentationScenes'
import { displayNativeSize, displayResolution } from '../src/shared/displays'
import { isLocalMediaPath, localMediaPath, mediaFileInfo } from '../src/main/mediaPaths'
import fs from 'fs'
import os from 'os'
import path from 'path'

const theme = { bg: '#123456', color: '#ffffff', fontSize: 48, textAlign: 'left', verticalAlign: 'bottom', textBoxWidth: 75, textBoxHeight: 35, textBoxX: 7, textBoxY: 60, backgroundImage: '/tmp/worship photo #1.png' }

test('normalizes native, UNC and file URLs without losing reserved characters or Unicode', () => {
  expect(presentationAssetUrl('/tmp/worship photo #1%.png')).toBe('file:///tmp/worship%20photo%20%231%25.png')
  expect(presentationAssetUrl('C:\\Media\\Sunday #1.png')).toBe('file:///C:/Media/Sunday%20%231.png')
  expect(presentationAssetUrl('\\\\server\\share\\photo #1.png')).toBe('file://server/share/photo%20%231.png')
  expect(presentationAssetUrl('file:////server/share/photo%20%231.png')).toBe('file://server/share/photo%20%231.png')
  expect(presentationAssetUrl('file:///tmp/worship%20photo%20%231.png')).toBe('file:///tmp/worship%20photo%20%231.png')
  expect(presentationAssetUrl('assets/hello%20world.png')).toBe('assets/hello%20world.png')
  expect(presentationAssetUrl('assets\\media\\hello world.png')).toBe('assets/media/hello%20world.png')
  expect(presentationAssetUrl('data:video/webm;base64,AA==')).toBe('data:video/webm;base64,AA==')
  expect(presentationAssetUrl('javascript:alert(1)')).toBeUndefined()
  expect(presentationAssetName('file:///tmp/Sunday%20%23%201.png')).toBe('Sunday # 1.png')
  expect(presentationMediaType('/tmp/clip.webm')).toBe('video')
  expect(presentationMediaType('https://example.test/clip.mp4?token=1')).toBe('video')
  expect(presentationMediaType('data:video/webm;base64,AA==')).toBe('video')
  expect(presentationMediaType('blob:preview', 'image')).toBe('image')
})

test('local media stat and remote paths decode UTF-8 file URLs while distinguishing remote data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-media-'))
  const file = path.join(dir, 'photo café #1.png')
  fs.writeFileSync(file, 'fixture')
  const url = `file://${encodeURI(file).replace(/#/g, '%23')}`
  expect(localMediaPath(url)).toBe(file)
  expect(mediaFileInfo(url)).toMatchObject({ exists: true, size: 7 })
  expect(isLocalMediaPath(url)).toBe(true)
  expect(isLocalMediaPath('https://example.test/clip.mp4')).toBe(false)
  expect(isLocalMediaPath('data:image/png;base64,AA==')).toBe(false)
  expect(mediaFileInfo('https://example.test/clip.mp4')).toEqual({ exists: true, size: 0, modifiedAt: null })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('generated song and Scripture scenes share geometry and retain video/photo backgrounds', () => {
  const geometry = presentationTextGeometry(theme)
  expect(geometry).toEqual({ x: 134.4, y: 648, width: 1440, height: 378 })
  const scene = createGeneratedTextScene({ projectId: 1, cueId: 2, title: 'John 3:16', text: 'For God so loved', reference: 'John 3:16 · KJV', kind: 'scripture', order: 1, slideIndex: 1, theme })
  expect(scene.theme?.backgroundImage).toBe(theme.backgroundImage)
  expect(scene.layers[0].elements[0]).toMatchObject({ name: 'Reference', x: 134.4, y: 648, width: 1440 })
  expect(scene.layers[0].elements[1]).toMatchObject({ name: 'Passage', x: 134.4, width: 1440, content: { text: 'For God so loved', align: 'left', fitText: true } })
  const song = createGeneratedTextScene({ projectId: 1, cueId: 3, title: 'Song', text: 'Lyrics', kind: 'song', order: 1, slideIndex: 1, theme: { ...theme, backgroundImage: '/tmp/clip.webm', backgroundType: 'video' } })
  expect(song.layers[0].elements[0]).toMatchObject({ name: 'Lyrics', x: 134.4, y: 648, width: 1440, height: 378 })
  expect(song.theme).toMatchObject({ backgroundImage: '/tmp/clip.webm', backgroundType: 'video' })
  const media = createMediaScene({ projectId: 1, title: 'Video', path: '/tmp/clip.webm', mediaType: 'video', theme })
  expect(media.theme?.backgroundImage).toBeUndefined()
  expect(media.layers[0].elements[0]).toMatchObject({ type: 'video', content: { src: '/tmp/clip.webm', loop: true } })
})

test('estimates native pixel geometry separately from logical size and honors native size when available', () => {
  expect(displayNativeSize({ size: { width: 1920, height: 1080 }, scaleFactor: 1.5 })).toEqual({ width: 2880, height: 1620 })
  expect(displayResolution({ bounds: { width: 1280, height: 720 }, scaleFactor: 2 })).toBe('2560x1440')
  expect(displayResolution({ size: { width: 1920, height: 1080 }, nativeSize: { width: 3840, height: 2160 }, scaleFactor: 1 })).toBe('3840x2160')
  expect(displayNativeSize({ size: { width: 0, height: 0 } })).toBeUndefined()
})
