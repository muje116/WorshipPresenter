import fs from 'fs'
import path from 'path'

export type PdfAssetCategory = 'worker' | 'standard_fonts' | 'cmaps'

export function readPdfAsset(root: string, category: unknown, name: unknown): ArrayBuffer {
  if (typeof name !== 'string' || name.length > 160 || name.startsWith('.') || !/^[A-Za-z0-9_.-]+$/.test(name)) throw new Error('Invalid PDF asset name.')
  let file: string
  if (category === 'worker' && name === 'pdf.worker.min.mjs') file = path.join(root, name)
  else if (category === 'standard_fonts' && /\.(?:pfb|ttf)$/.test(name)) file = path.join(root, 'pdf-assets', 'standard_fonts', name)
  else if (category === 'cmaps' && /\.bcmap$/.test(name)) file = path.join(root, 'pdf-assets', 'cmaps', name)
  else throw new Error('Unsupported PDF asset.')
  const resolved = path.resolve(file), base = path.resolve(root) + path.sep
  if (!resolved.startsWith(base)) throw new Error('PDF asset path is outside the application.')
  if (!fs.existsSync(resolved)) throw new Error('PDF asset is missing or too large.')
  let readable = resolved
  // Packaged ASAR paths are virtual and immutable; realpath is only meaningful for unpacked development assets.
  if (!root.split(path.sep).some((part) => part.endsWith('.asar'))) {
    const real = fs.realpathSync(resolved), realBase = fs.realpathSync(root) + path.sep
    if (!real.startsWith(realBase)) throw new Error('PDF asset path is outside the application.')
    readable = real
  }
  const stat = fs.statSync(readable)
  if (!stat.isFile() || stat.size > 5_000_000) throw new Error('PDF asset is missing or too large.')
  const buffer = fs.readFileSync(readable)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
}
