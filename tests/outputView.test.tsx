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
