/** @jest-environment jsdom */
import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { OutputView } from '../src/renderer/app/components/OutputView'
import { useStore } from '../src/renderer/app/store'

const mockOutputState = (state: Record<string, unknown>) => {
  ;(global as any).window = Object.assign(window, {
    worship: {
      outputs: {
        onOutputState: (cb: any) => cb({ outputId: 1, state }),
        setState: () => {}
      }
    }
  })
}

describe('OutputView layers', () => {
  test('renders lower thirds layer when enabled with published text', async () => {
    useStore.setState({ looks: { 1: { background: '#222222', template: 'default', layers: ['slide_content', 'lower_thirds'] } } } as any)
    mockOutputState({ slideTitle: 'Hello', mode: undefined, lowerThirdText: 'Jane Doe · Pastor' })
    render(<OutputView outId={1} />)
    expect(await screen.findByText('Jane Doe · Pastor')).toBeTruthy()
  })

  test('hides lower thirds when the layer is disabled in the output Look', async () => {
    useStore.setState({ looks: { 1: { background: '#222222', template: 'default', layers: ['slide_content'] } } } as any)
    mockOutputState({ slideTitle: 'Hello', mode: undefined, lowerThirdText: 'Jane Doe · Pastor' })
    render(<OutputView outId={1} />)
    expect(screen.queryByText('Jane Doe · Pastor')).toBeNull()
    expect(await screen.findByText('Hello')).toBeTruthy()
  })
})


test('requests a replay instead of overwriting cached native output state and cleans up listeners', () => {
  let listener: ((payload: any) => void) | undefined
  const cleanup = jest.fn(); const ready = jest.fn(); const setState = jest.fn()
  ;(window as any).worship = { outputs: { onOutputState: (cb: any) => { listener = cb; return cleanup }, setState, ready } }
  const { unmount } = render(<OutputView outId={2} />)
  expect(ready).toHaveBeenCalledWith(2); expect(setState).not.toHaveBeenCalled()
  act(() => { listener?.({ outputId: 1, state: { slideTitle: 'Wrong output' } }); listener?.({ outputId: 2, state: { slideTitle: 'John 3:16' } }) })
  expect(screen.getByText('John 3:16')).toBeTruthy(); expect(screen.queryByText('Wrong output')).toBeNull()
  unmount(); expect(cleanup).toHaveBeenCalled()
})

test('stage output is rendered with a black override and does not break hooks on role changes', () => {
  let listener: ((payload: any) => void) | undefined
  ;(window as any).worship = { outputs: { onOutputState: (cb: any) => { listener = cb; return () => {} }, ready: () => {} } }
  render(<OutputView outId={3} />)
  act(() => { listener?.({ outputId: 3, state: { role: 'stage', slideTitle: 'Stage text', stage: { currentText: 'Stage text' } } }) })
  expect(screen.getByText('Stage text')).toBeTruthy()
  act(() => { listener?.({ outputId: 3, state: { role: 'stage', mode: 'black' } }) })
  expect(screen.getByTestId('black-mode')).toBeTruthy()
})

test('scene compositor renders photo/video backgrounds and coexisting text, image, video, shape and overlay', () => {
  const { SceneRenderer } = require('../src/renderer/app/components/OutputView') as typeof import('../src/renderer/app/components/OutputView')
  const common = { x: 0, y: 0, width: 1920, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1 }
  const scene: any = { version: 1, projectId: 1, title: 'Composite', canvas: { width: 1920, height: 1080 }, theme: { bg: '#111111', backgroundImage: '/tmp/background #1.mp4', backgroundType: 'video' }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ ...common, type: 'text', content: { text: 'Text layer' } }, { ...common, type: 'image', content: { src: '/tmp/photo #1.png' } }, { ...common, type: 'video', content: { src: '/tmp/clip #1.webm' } }, { ...common, type: 'shape', content: { fillType: 'solid', fillColor: '#ff0000' } }, { ...common, type: 'overlay', content: { text: 'Overlay layer' } }] }] }
  const { container, rerender } = render(<SceneRenderer scene={scene} />)
  expect(screen.getByText('Text layer')).toBeTruthy(); expect(screen.getByText('Overlay layer')).toBeTruthy()
  expect(container.querySelector('img')?.getAttribute('src')).toBe('file:///tmp/photo%20%231.png')
  expect(container.querySelectorAll('video')).toHaveLength(2)
  expect(container.querySelector('video')?.getAttribute('src')).toBe('file:///tmp/background%20%231.mp4')
  rerender(<SceneRenderer scene={{ ...scene, theme: { bg: '#111111', backgroundImage: '/tmp/photo #2.png', backgroundType: 'image' } }} />)
  expect(screen.getByTestId('presentation-background-image').getAttribute('src')).toBe('file:///tmp/photo%20%232.png')
})

test('scene background wins over the default Look while explicit output overrides still apply', () => {
  const { SceneRenderer } = require('../src/renderer/app/components/OutputView') as typeof import('../src/renderer/app/components/OutputView')
  const scene: any = { version: 1, projectId: 1, title: 'Background', canvas: { width: 1920, height: 1080 }, theme: { bg: '#123456' }, layers: [] }
  const { rerender } = render(<SceneRenderer scene={scene} look={{ background: '#111111' }} />)
  expect(screen.getByTestId('scene-output').style.background).toBe('rgb(18, 52, 86)')
  rerender(<SceneRenderer scene={scene} look={{ background: '#abcdef' }} />)
  expect(screen.getByTestId('scene-output').style.background).toBe('rgb(171, 205, 239)')
  rerender(<SceneRenderer scene={scene} look={{ background: '#111111', backgroundOverride: true }} />)
  expect(screen.getByTestId('scene-output').style.background).toBe('rgb(17, 17, 17)')
  rerender(<SceneRenderer scene={scene} look={{ background: '#abcdef', backgroundOverride: false }} />)
  expect(screen.getByTestId('scene-output').style.background).toBe('rgb(18, 52, 86)')
})

test('routed-source full frame and PiP accept only matching frames and clear with source changes', () => {
  let stateListener: ((payload: any) => void) | undefined
  let frameListener: ((payload: any) => void) | undefined
  ;(window as any).worship = { outputs: { onOutputState: (cb: any) => { stateListener = cb; return () => {} }, onSourceFrame: (cb: any) => { frameListener = cb; return () => {} }, ready: () => {} } }
  const { container } = render(<OutputView outId={1} />)
  const source = { id: 'camera', kind: 'camera', label: 'Camera', layout: 'full' }
  act(() => { stateListener?.({ outputId: 1, state: { slideTitle: 'Slide', role: 'primary', routedSource: source } }) })
  expect(screen.getByText('Waiting for Camera…')).toBeTruthy()
  act(() => { frameListener?.({ outputId: 2, sourceId: 'camera', data: 'data:image/jpeg;base64,YQ==', sentAt: 1 }); frameListener?.({ outputId: 1, sourceId: 'other', data: 'data:image/jpeg;base64,YQ==', sentAt: 1 }) })
  expect(screen.getByText('Waiting for Camera…')).toBeTruthy()
  act(() => { frameListener?.({ outputId: 1, sourceId: 'camera', data: 'data:image/jpeg;base64,YQ==', sentAt: 2 }) })
  expect(container.querySelector('.routed-source.full img')?.getAttribute('src')).toBe('data:image/jpeg;base64,YQ==')
  act(() => { stateListener?.({ outputId: 1, state: { slideTitle: 'Slide', role: 'primary', routedSource: { ...source, layout: 'pip' } } }) })
  expect(container.querySelector('.routed-source.pip img')).toBeTruthy()
  act(() => { stateListener?.({ outputId: 1, state: { slideTitle: 'Slide', role: 'primary', routedSource: null } }) })
  expect(container.querySelector('.routed-source')).toBeNull()
})

test('behind-slide routing keeps scene graphics visible without the scene background and respects composition', () => {
  const { SceneRenderer, RoutedSourcePreview } = require('../src/renderer/app/components/OutputView') as typeof import('../src/renderer/app/components/OutputView')
  const scene: any = { version: 1, projectId: 1, title: 'Composite', canvas: { width: 1920, height: 1080 }, theme: { bg: '#123456', backgroundImage: '/tmp/background.png' }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'text', x: 0, y: 0, width: 1920, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1, content: { text: 'Graphics' } }] }] }
  const { container } = render(<><SceneRenderer scene={scene} sourceBehind /><RoutedSourcePreview outputId={8} source={{ id: 'network', kind: 'network', label: 'Network', url: 'https://example.com/live.mp4', layout: 'pip', composition: { x: 10, y: 15, width: 30, height: 20, opacity: 50, z: 'behind', fit: 'cover' } }} /></>)
  expect(screen.getByText('Graphics')).toBeTruthy(); expect(container.querySelector('[data-testid="presentation-background-image"]')).toBeNull()
  expect(screen.getByTestId('scene-output').style.background).toBe('transparent')
  const route = container.querySelector('.routed-source') as HTMLElement
  expect(route.style.left).toBe('10%'); expect(route.style.opacity).toBe('0.5'); expect(route.style.zIndex).toBe('1')
  expect(route.querySelector('video')?.style.objectFit).toBe('cover')
})

test('standby clears audience and stage content and media without restoring stale slides', () => {
  let stateListener: ((payload: any) => void) | undefined
  ;(window as any).worship = { outputs: { onOutputState: (cb: any) => { stateListener = cb; return () => {} }, ready: () => {} } }
  const { container } = render(<OutputView outId={3} />)
  act(() => { stateListener?.({ outputId: 3, state: { role: 'stage', slideTitle: 'Private cue', stage: { notes: 'Private notes' } } }) })
  expect(screen.getByText('Private notes')).toBeTruthy()
  act(() => { stateListener?.({ outputId: 3, state: { role: 'stage', mode: 'standby', slideTitle: 'Idle' } }) })
  expect(screen.getByTestId('standby-mode')).toBeTruthy(); expect(screen.queryByText('Private notes')).toBeNull(); expect(container.querySelector('video')).toBeNull()
})

test('generated sources render color bars and animated gradients without media permissions', () => {
  const { RoutedSourcePreview } = require('../src/renderer/app/components/OutputView') as typeof import('../src/renderer/app/components/OutputView')
  const { rerender } = render(<RoutedSourcePreview outputId={2} source={{ id: 'generated-bars', kind: 'generated', label: 'Bars', generator: { preset: 'bars', color: '#000000', secondaryColor: '#ffffff' } }} />)
  expect(screen.getByTestId('generated-source').querySelectorAll('span')).toHaveLength(7)
  rerender(<RoutedSourcePreview outputId={2} source={{ id: 'generated-gradient', kind: 'generated', label: 'Gradient', generator: { preset: 'gradient', color: '#112233', secondaryColor: '#445566', animate: true, speed: 4 } }} />)
  expect(screen.getByTestId('generated-source').style.backgroundImage).toContain('linear-gradient')
  expect(screen.getByTestId('generated-source').style.animation).toContain('4s')
})

test('reactive generated visuals respond only to matching output/source amplitude', () => {
  const { RoutedSourcePreview } = require('../src/renderer/app/components/OutputView') as typeof import('../src/renderer/app/components/OutputView')
  const source = { id: 'reactive', kind: 'generated' as const, label: 'Reactive', generator: { preset: 'grid' as const, color: '#123456', secondaryColor: '#abcdef', reactive: true, sensitivity: 2, smoothing: 0 } }
  const { rerender } = render(<RoutedSourcePreview outputId={8} source={source} audioLevel={{ outputId: 8, sourceId: 'wrong', level: 1, sentAt: 1 }} />)
  expect(screen.getByTestId('generated-source').getAttribute('data-audio-level')).toBe('0')
  rerender(<RoutedSourcePreview outputId={8} source={source} audioLevel={{ outputId: 8, sourceId: 'reactive', level: .5, sentAt: 2 }} />)
  expect(screen.getByTestId('generated-source').getAttribute('data-audio-level')).toBe('100')
  expect(screen.getByTestId('generated-source').style.filter).toBe('brightness(165%)')
})

test('live output composes video and a lower third in the same output', async () => {
  useStore.setState({ looks: { 1: { template: 'default', layers: ['background', 'media', 'slide_content', 'lower_thirds'] } } } as any)
  const scene: any = { version: 1, projectId: 1, title: 'Video scene', canvas: { width: 1920, height: 1080 }, theme: { bg: '#111111' }, layers: [{ name: 'Media', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 'video', type: 'video', x: 0, y: 0, width: 1920, height: 1080, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: '/tmp/clip.webm' } }] }] }
  mockOutputState({ slideTitle: 'Video scene', role: 'primary', scene, lowerThirdText: 'Jane Doe · Pastor' })
  const { container } = render(<OutputView outId={1} />)
  expect(await screen.findByText('Jane Doe · Pastor')).toBeTruthy()
  expect(container.querySelector('video')?.getAttribute('src')).toBe('file:///tmp/clip.webm')
  expect(container.querySelector('video')?.autoplay).toBe(true)
})
