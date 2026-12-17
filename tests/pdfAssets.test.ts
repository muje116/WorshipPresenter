import fs from 'fs'
import os from 'os'
import path from 'path'
import { readPdfAsset } from '../src/main/pdfAssets'

let root: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-pdf-assets-'))
  fs.mkdirSync(path.join(root, 'pdf-assets', 'standard_fonts'), { recursive: true })
  fs.mkdirSync(path.join(root, 'pdf-assets', 'cmaps'), { recursive: true })
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

test('returns exact ArrayBuffers for only packaged PDF worker, fonts and CMaps', () => {
  fs.writeFileSync(path.join(root, 'pdf.worker.min.mjs'), 'worker')
  fs.writeFileSync(path.join(root, 'pdf-assets', 'standard_fonts', 'Font.ttf'), 'font')
  fs.writeFileSync(path.join(root, 'pdf-assets', 'cmaps', '78-EUC-H.bcmap'), 'cmap')
  expect(Buffer.from(readPdfAsset(root, 'worker', 'pdf.worker.min.mjs')).toString()).toBe('worker')
  expect(Buffer.from(readPdfAsset(root, 'standard_fonts', 'Font.ttf')).toString()).toBe('font')
  expect(Buffer.from(readPdfAsset(root, 'cmaps', '78-EUC-H.bcmap')).toString()).toBe('cmap')
  expect(readPdfAsset(root, 'worker', 'pdf.worker.min.mjs')).toBeInstanceOf(ArrayBuffer)
})

test('rejects traversal, unapproved files, oversized data and symlinks outside the application', () => {
  for (const [category, name] of [['worker', 'index.html'], ['standard_fonts', '../secret.ttf'], ['standard_fonts', '..\\secret.ttf'], ['cmaps', '/secret.bcmap'], ['cmaps', 'bad.js'], ['unknown', 'Font.ttf'], ['standard_fonts', '.hidden.ttf']]) expect(() => readPdfAsset(root, category, name)).toThrow('PDF asset')
  expect(() => readPdfAsset(root, 'worker', 'pdf.worker.min.mjs')).toThrow('missing')
  fs.writeFileSync(path.join(root, 'pdf.worker.min.mjs'), Buffer.alloc(5_000_001))
  expect(() => readPdfAsset(root, 'worker', 'pdf.worker.min.mjs')).toThrow('too large')
  if (process.platform !== 'win32') {
    const outside = path.join(os.tmpdir(), `worship-pdf-outside-${process.pid}`)
    fs.writeFileSync(outside, 'secret')
    try {
      fs.symlinkSync(outside, path.join(root, 'pdf-assets', 'standard_fonts', 'Escape.ttf'))
      expect(() => readPdfAsset(root, 'standard_fonts', 'Escape.ttf')).toThrow('outside')
    } finally { fs.rmSync(outside, { force: true }) }
  }
})
