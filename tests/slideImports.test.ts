/** @jest-environment jsdom */
import JSZip from 'jszip'
import { importPdf, importPowerPoint, importSlides } from '../src/renderer/app/services/slideImports'

const file = async (zip: JSZip, name = 'Service.pptx'): Promise<File> => {
  const data = await zip.generateAsync({ type: 'uint8array' })
  return { name, size: data.byteLength, arrayBuffer: async () => data.buffer } as File
}

test('imports ordered PowerPoint text and embedded image while reporting unsupported content', async () => {
  const zip = new JSZip()
  zip.file('ppt/presentation.xml', '<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldSz cx="12192000" cy="6858000"/><p:sldIdLst><p:sldId id="2" r:id="r2"/><p:sldId id="1" r:id="r1"/></p:sldIdLst></p:presentation>')
  zip.file('ppt/_rels/presentation.xml.rels', '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>')
  zip.file('ppt/slides/slide1.xml', '<p:sld xmlns:p="urn:p" xmlns:a="urn:a"><p:cSld><p:sp><p:txBody><a:p><a:r><a:t>First</a:t></a:r></a:p></p:txBody></p:sp></p:cSld></p:sld>')
  zip.file('ppt/slides/slide2.xml', '<p:sld xmlns:p="urn:p" xmlns:a="urn:a" xmlns:r="urn:r"><p:cSld><p:sp><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="5000000" cy="1000000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr sz="2400"><a:solidFill><a:srgbClr val="ff0000"/></a:solidFill></a:rPr><a:t>Second</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:blipFill><a:blip r:embed="rImage"/></p:blipFill></p:pic><p:graphicFrame/></p:cSld><p:transition/></p:sld>')
  zip.file('ppt/slides/_rels/slide2.xml.rels', '<Relationships><Relationship Id="rImage" Target="../media/photo.png"/></Relationships>')
  zip.file('ppt/media/photo.png', 'image', { binary: true })
  const result = await importPowerPoint(await file(zip), 1)
  expect(result.scenes).toHaveLength(2); expect(result.scenes[0].title).toBe('Second'); expect(result.scenes[1].title).toBe('First')
  expect(result.scenes[0].layers[0].elements[0]).toMatchObject({ type: 'text', content: { text: 'Second', color: '#ff0000' } })
  expect(result.scenes[0].layers[0].elements[1]).toMatchObject({ type: 'image', content: { src: 'data:image/png;base64,aW1hZ2U=' } })
  expect(result.warnings.join(' ')).toMatch('SmartArt'); expect(result.warnings.join(' ')).toMatch('transitions')
})

test('rejects unsupported archives and unsafe paths explicitly', async () => {
  const empty = new JSZip(); empty.file('hello.txt', 'hello')
  await expect(importPowerPoint(await file(empty))).rejects.toThrow('readable PowerPoint')
  const unsafe = new JSZip(); unsafe.file('../escape', 'bad')
  await expect(importPowerPoint(await file(unsafe))).rejects.toThrow('unsafe path')
})

test('rejects an oversized archive from central-directory metadata before decompression', async () => {
  const zip = new JSZip(); zip.file('ppt/presentation.xml', 'small')
  const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let central = -1
  for (let offset = 0; offset <= data.length - 46; offset++) if (view.getUint32(offset, true) === 0x02014b50) { const length = view.getUint16(offset + 28, true); const name = String.fromCharCode(...data.subarray(offset + 46, offset + 46 + length)); if (name === 'ppt/presentation.xml') { central = offset; break } }
  expect(central).toBeGreaterThanOrEqual(0)
  view.setUint32(central + 24, 100 * 1024 * 1024 + 1, true)
  await expect(importPowerPoint({ name: 'large.pptx', size: data.byteLength, arrayBuffer: async () => data.buffer } as File)).rejects.toThrow('100 MB')
})

test('still verifies CRCs after archive size validation', async () => {
  const zip = new JSZip(); zip.file('ppt/presentation.xml', 'small')
  const data = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  for (let offset = 0; offset <= data.length - 46; offset++) if (view.getUint32(offset, true) === 0x02014b50) { const length = view.getUint16(offset + 28, true); const name = String.fromCharCode(...data.subarray(offset + 46, offset + 46 + length)); if (name === 'ppt/presentation.xml') { view.setUint32(offset + 16, view.getUint32(offset + 16, true) ^ 1, true); break } }
  await expect(importPowerPoint({ name: 'broken.pptx', size: data.byteLength, arrayBuffer: async () => data.buffer } as File)).rejects.toThrow('CRC32 mismatch')
})


test('enforces file and slide limits and reports legacy formats without reading them', async () => {
  await expect(importPdf({ name: 'large.pdf', size: 50 * 1024 * 1024 + 1 } as File)).rejects.toThrow('50 MB')
  await expect(importSlides({ name: 'legacy.ppt', size: 10 } as File)).rejects.toThrow('Legacy .ppt')
  const zip = new JSZip()
  const ids = Array.from({ length: 201 }, (_, index) => `<p:sldId id="${index + 1}" r:id="r1"/>`).join('')
  zip.file('ppt/presentation.xml', `<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst>${ids}</p:sldIdLst></p:presentation>`)
  zip.file('ppt/_rels/presentation.xml.rels', '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/></Relationships>')
  zip.file('ppt/slides/slide1.xml', '<p:sld xmlns:p="urn:p"><p:cSld/></p:sld>')
  await expect(importPowerPoint(await file(zip))).rejects.toThrow('200 slides')
})
