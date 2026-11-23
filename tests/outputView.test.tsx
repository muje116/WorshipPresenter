/** @jest-environment jsdom */
import React from 'react'
import { render, screen } from '@testing-library/react'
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
