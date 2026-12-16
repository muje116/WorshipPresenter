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
