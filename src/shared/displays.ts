export type DisplayGeometry = { size?: { width: number; height: number }; bounds?: { width: number; height: number }; scaleFactor?: number; nativeSize?: { width: number; height: number } }

/** Electron reports DIP sizes; multiplying by scaleFactor estimates the physical pixel grid (including orientation). */
export function displayNativeSize(display?: DisplayGeometry): { width: number; height: number } | undefined {
  if (!display) return undefined
  if (display.nativeSize && display.nativeSize.width > 0 && display.nativeSize.height > 0) return display.nativeSize
  const size = display.size || display.bounds
  if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) return undefined
  const scale = Number.isFinite(display.scaleFactor) && (display.scaleFactor as number) > 0 ? display.scaleFactor as number : 1
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }
}

export function displayResolution(display?: DisplayGeometry): string | undefined {
  const size = displayNativeSize(display)
  return size ? `${size.width}x${size.height}` : undefined
}
