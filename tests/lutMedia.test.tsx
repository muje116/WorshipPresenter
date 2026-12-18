/** @jest-environment jsdom */
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { LutImage } from '../src/renderer/app/components/LutMedia'

const lut = { size: 2, data: [0,0,0, 1,0,0, 0,1,0, 1,1,0, 0,0,1, 1,0,1, 0,1,1, 1,1,1], domainMin: [0,0,0], domainMax: [1,1,1] }

afterEach(() => { jest.restoreAllMocks() })

test('renders a 3D LUT on an image canvas and keeps original media accessible', () => {
  const context = { clearRect: jest.fn(), drawImage: jest.fn(), getImageData: jest.fn(() => ({ data: new Uint8ClampedArray([64,128,192,255]) })), putImageData: jest.fn() }
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as any)
  const { container } = render(<LutImage source="data:image/png;base64,YQ==" alt="Smoke" style={{ width: 100, height: 100, objectFit: 'cover', filter: 'grayscale(50%)' }} lut={lut} />)
  const image = container.querySelector('img')!; Object.defineProperties(image, { naturalWidth: { value: 100 }, naturalHeight: { value: 100 } })
  fireEvent.load(image)
  expect(screen.getByTestId('lut-canvas').style.filter).toBe('grayscale(50%)')
  expect(container.querySelector('[data-lut-status="ready"]')).toBeTruthy()
  expect(context.putImageData).toHaveBeenCalledWith(expect.objectContaining({ data: new Uint8ClampedArray([64,128,192,255]) }), 0, 0)
  expect(image.alt).toBe('Smoke')
})

test('falls back visibly when a remote asset blocks CORS and removes the CORS attribute', () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ clearRect: jest.fn(), drawImage: jest.fn(), getImageData: jest.fn(), putImageData: jest.fn() }) as any)
  const { container } = render(<LutImage source="https://example.test/image.png" alt="Remote" style={{ width: 100, height: 100 }} lut={lut} />)
  expect(container.querySelector('img')?.getAttribute('crossorigin')).toBe('anonymous')
  fireEvent.error(container.querySelector('img')!)
  expect(container.querySelector('[data-lut-status="error"]')).toBeTruthy()
  expect(container.querySelector('img')?.getAttribute('crossorigin')).toBeNull()
  expect(container.querySelector('canvas')).toBeNull()
})
