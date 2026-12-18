/** @jest-environment jsdom */
import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SettingsWorkspace } from '../src/renderer/app/components/SettingsWorkspace'

const props = () => ({
  theme: { bg: '#111111', color: '#ffffff', fontSize: 42 }, outputConfigs: [{ id: 1, role: 'primary', resolution: '1920x1080', active: true }, { id: 2, role: 'extended', resolution: '1920x1080', active: true }], looks: {}, stageLayout: { showCurrent: true, showChords: false, showNext: true, showNotes: true, showMessage: true, showClock: true, showTimer: true, fontScale: 1 }, remoteStatus: { enabled: false, lanEnabled: false, port: 9090, token: '', roleTokens: { operator: '', stage: '', monitor: '' }, addresses: [] }, ndiEnabled: false, ndiAvailable: false, ndiReason: '', syncConnected: false, syncUrl: '', aspectRatio: '16:9', overscanPercent: 0, outputResolution: '1920x1080', outputHardware: '', activeOutputId: 1, themePresets: [], logoImage: '', displays: [{ id: 10, label: 'Primary', isPrimary: true, internal: true, size: { width: 1920, height: 1080 }, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1, displayFrequency: 60 }, { id: 20, label: 'Projector', isPrimary: false, internal: false, size: { width: 1920, height: 1080 }, bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1, displayFrequency: 60 }], appVersion: '1.3.0', activeOutputWindows: [{ id: 1, displayId: 10 }, { id: 7, displayId: 20 }], shortcutProfileState: { activeProfileId: 'default', profiles: [{ id: 'default', name: 'Default', bindings: {} }] },
  onSyncUrlChange: jest.fn(), onConnectSync: jest.fn(), onDisconnectSync: jest.fn(), onSetAspectRatio: jest.fn(), onSetOverscanPercent: jest.fn(), onSetOutputResolution: jest.fn(), onSetActiveOutputId: jest.fn(), onUpdateOutputConfig: jest.fn(), onUpdateLook: jest.fn(), onUpdateStageLayout: jest.fn(), onEnableRemote: jest.fn(), onDisableRemote: jest.fn(), onToggleNdi: jest.fn(), onApplyPreset: jest.fn(), onResetDisplay: jest.fn(), onApplyDisplayChanges: jest.fn(), onLogoImageChange: jest.fn(), onPickLogoFile: jest.fn(), onNotify: jest.fn(), onRefreshOutputWindows: jest.fn(), onSetActiveShortcutProfile: jest.fn(), onCreateShortcutProfile: jest.fn(), onRenameActiveShortcutProfile: jest.fn(), onDeleteActiveShortcutProfile: jest.fn(), onResetActiveShortcutProfile: jest.fn(), onUpdateShortcutBinding: jest.fn(), onRefreshSharedData: jest.fn(),
})

test('selecting an output does not disable other routes; assignment persists and dynamic output Looks are exposed', async () => {
  const assign = jest.fn(async () => ({ success: true }))
  ;(window as any).worship = { outputs: { assignToDisplay: assign } }
  const p = props(); const { container } = render(<SettingsWorkspace {...p as any} />)
  const card = screen.getByRole('group', { name: 'Configure Output 1' })
  fireEvent.click(card)
  expect(p.onSetActiveOutputId).toHaveBeenCalledWith(1); expect(p.onUpdateOutputConfig).not.toHaveBeenCalled()
  fireEvent.change(within(card).getByRole('combobox', { name: 'Display' }), { target: { value: '20' } })
  await waitFor(() => expect(assign).toHaveBeenCalledWith(1, 20))
  expect(p.onUpdateOutputConfig).toHaveBeenCalledWith(1, { displayId: 20, resolution: '1920x1080' })
  expect(container.querySelectorAll('.settings-look-card')).toHaveLength(3)
  expect(screen.getByText('Output 7', { selector: '.settings-look-card strong' })).toBeTruthy()
})

test('Go Live Here reuses an existing output on that display rather than creating a duplicate', async () => {
  const create = jest.fn(); const control = jest.fn(); const p = props()
  ;(window as any).worship = { outputs: { createWindow: create, windowControl: control } }
  render(<SettingsWorkspace {...p as any} />)
  const display = screen.getByText('Projector', { selector: '.display-card strong' }).closest('.display-card') as HTMLElement
  fireEvent.click(within(display).getByRole('button', { name: 'Go Live Here' }))
  await waitFor(() => expect(control).toHaveBeenCalledWith(7, 'show'))
  expect(create).not.toHaveBeenCalled()
})

test('settings categories group outputs and make canvas and stage controls discoverable', () => {
  const p = props(); const { container } = render(<SettingsWorkspace {...p as any} />)
  fireEvent.click(screen.getByRole('button', { name: 'Canvas & Geometry' }))
  expect(container.querySelector('.settings-main-content')?.getAttribute('data-settings-tab')).toBe('canvas')
  expect(container.querySelector('[data-settings-section="canvas"].dimensions-panel')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Stage Display' }))
  expect(container.querySelector('.settings-main-content')?.getAttribute('data-settings-tab')).toBe('stage-layout')
  expect(container.querySelector('#settings-stage-layout')).toBeTruthy()
})

test('output Look can explicitly override or reset to the scene background', () => {
  const p = props(); render(<SettingsWorkspace {...p as any} />)
  const look = screen.getByText('Output 1', { selector: '.settings-look-card strong' }).closest('.settings-look-card') as HTMLElement
  fireEvent.change(look.querySelector('input[type="color"]')!, { target: { value: '#123456' } })
  expect(p.onUpdateLook).toHaveBeenCalledWith(1, { background: '#123456', backgroundOverride: true })
  fireEvent.click(within(look).getByRole('button', { name: 'Scene' }))
  expect(p.onUpdateLook).toHaveBeenCalledWith(1, { background: undefined, backgroundOverride: false })
})


test('without a secondary display the all-displays action opens a windowed primary output and exposes window controls', async () => {
  const control = jest.fn(); const p = props()
  p.displays = [p.displays[0]]
  p.activeOutputWindows = [{ id: 1, displayId: 10 }]
  ;(window as any).worship = { outputs: { windowControl: control } }
  const { container } = render(<SettingsWorkspace {...p as any} />)
  expect(screen.getByText(/No secondary display detected/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Go Live on All Secondary/ }))
  await waitFor(() => expect(control).toHaveBeenCalledWith(1, 'show'))
  expect(control).not.toHaveBeenCalledWith(1, 'toggle-fullscreen')
  const row = container.querySelector('.output-window-row') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Minimize' }))
  expect(control).toHaveBeenCalledWith(1, 'minimize', undefined)
  expect(within(row).getByRole('button', { name: 'Close' })).toBeTruthy()
  fireEvent.change(row.querySelector('.output-resize-select')!, { target: { value: '1280x720' } })
  expect(control).toHaveBeenCalledWith(1, 'resize', { width: 1280, height: 720 })
})
