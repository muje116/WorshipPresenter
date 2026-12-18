import React from 'react'
import { buildDiagnostics } from '../../../shared/diagnostics'
import { AppIcon } from './ui'
import { OUTPUT_ROLES, outputRoleLabel, OutputRole } from '../../../shared/outputRoles'
import { browserOutputs } from '../services/browserOutput'
import { displayNativeSize, displayResolution } from '../../../shared/displays'
import { AUDIO_BUSES, AudioBus, OutputAudioMix, presentationAssetUrl, OutputLook, OutputSlice, OutputSliceRect, StageDisplayLayout } from '../../../shared/presentation'
import { ShortcutAction, ShortcutProfileState, SHORTCUT_ACTIONS, shortcutDisplayName, shortcutFromKeyboardEvent } from '../../../shared/shortcuts'

declare const window: any

const SECTION_TYPES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Pre-Chorus', 'Post-Chorus', 'Tag', 'Outro', 'Interlude', 'Instrumental']
const LAYERS = ['background', 'media', 'slide_content', 'props_overlays', 'announcements', 'lower_thirds', 'live_video', 'alerts']
const LAYER_META: Record<string, { icon: string; label: string }> = {
  background: { icon: '◼', label: 'background' },
  media: { icon: '▶', label: 'media' },
  slide_content: { icon: 'T', label: 'slide content' },
  props_overlays: { icon: '▤', label: 'props overlays' },
  announcements: { icon: '✦', label: 'announcements' },
  lower_thirds: { icon: '⌴', label: 'lower thirds' },
  live_video: { icon: '▣', label: 'live video' },
  alerts: { icon: '!', label: 'alerts' }
}

export type { OutputRole } from '../../../shared/outputRoles'
export type OutputConfig = { id: number; role: OutputRole; resolution: string; active: boolean; displayId?: number | null; aspectRatio?: '16:9' | '4:3' | '21:9' | 'FREE'; overscanPercent?: number }

type Look = OutputLook
type RemoteStatus = { enabled: boolean; lanEnabled: boolean; port: number; token: string; roleTokens: { operator: string; stage: string; monitor: string }; addresses: string[] }
type Theme = {
  bg: string; color: string; backgroundImage?: string; backgroundType?: 'image' | 'video'; fontSize: number
  opacity?: number; blur?: number; gradient?: string; fontFamily?: string
  fontWeight?: number; textAlign?: 'left' | 'center' | 'right'
  verticalAlign?: 'top' | 'center' | 'bottom'
  textBoxWidth?: number; textBoxHeight?: number; textBoxX?: number; textBoxY?: number
}
type ThemePreset = Theme & { name?: string }

const createSliceGrid = (columns: number, rows: number): OutputSlice[] => Array.from({ length: columns * rows }, (_, index) => {
  const column = index % columns
  const row = Math.floor(index / columns)
  const rect = { x: column * 100 / columns, y: row * 100 / rows, width: 100 / columns, height: 100 / rows }
  return { id: `slice-${Date.now()}-${index}`, sourceRect: { ...rect }, targetRect: { ...rect } }
})

const fullFrameSlice = (): OutputSlice => ({
  id: `slice-${Date.now()}`,
  sourceRect: { x: 0, y: 0, width: 100, height: 100 },
  targetRect: { x: 0, y: 0, width: 100, height: 100 },
})

const audioLevelPercent = (value: number | undefined) => Math.round((Number.isFinite(value) ? Math.max(0, Math.min(1, value as number)) : 1) * 100)

type DisplayInfo = {
  id: number; label: string; isPrimary: boolean; internal: boolean
  size: { width: number; height: number }
  nativeSize?: { width: number; height: number }
  bounds: { x: number; y: number; width: number; height: number }
  scaleFactor: number; displayFrequency: number
}

type Props = {
  theme: Theme
  outputConfigs: OutputConfig[]
  looks: Record<number, Look>
  sceneLayerNames?: string[]
  stageLayout: StageDisplayLayout
  remoteStatus: RemoteStatus
  ndiEnabled: boolean
  ndiAvailable: boolean
  ndiReason: string
  syncConnected: boolean
  syncUrl: string
  aspectRatio: '16:9' | '4:3' | '21:9' | 'FREE'
  overscanPercent: number
  outputResolution: string
  outputHardware: string
  activeOutputId: number
  themePresets: ThemePreset[]
  logoImage: string
  displays: DisplayInfo[]
  appVersion: string
  activeOutputWindows: any[]
  shortcutProfileState: ShortcutProfileState
  onSyncUrlChange: (url: string) => void
  onConnectSync: () => void
  onDisconnectSync: () => void
  onSetAspectRatio: (ratio: '16:9' | '4:3' | '21:9' | 'FREE') => void
  onSetOverscanPercent: (n: number) => void
  onSetOutputResolution: (r: string) => void
  onSetActiveOutputId: (id: number) => void
  onUpdateOutputConfig: (id: number, patch: Partial<OutputConfig>) => void
  onUpdateLook: (outId: number, patch: Partial<Look>) => void
  onUpdateStageLayout: (patch: Partial<StageDisplayLayout>) => void
  onEnableRemote: (args: { port: number; lanEnabled: boolean }) => void
  onDisableRemote: () => void
  onToggleNdi: () => void
  onApplyPreset: (preset: ThemePreset) => void
  onResetDisplay: () => void
  onApplyDisplayChanges: () => void | Promise<void>
  onLogoImageChange: (path: string) => void
  onPickLogoFile: () => void
  onNotify: (title: string, detail?: string, tone?: 'info' | 'success' | 'warn') => void
  onRefreshOutputWindows: () => void
  onSetActiveShortcutProfile: (id: string) => void
  onCreateShortcutProfile: () => void
  onRenameActiveShortcutProfile: (name: string) => void
  onDeleteActiveShortcutProfile: () => void
  onResetActiveShortcutProfile: () => void
  onUpdateShortcutBinding: (action: ShortcutAction, binding: string) => void
  onRefreshSharedData: () => Promise<void>
}

export const SettingsWorkspace: React.FC<Props> = ({
  theme,
  outputConfigs,
  looks,
  sceneLayerNames = [],
  stageLayout,
  remoteStatus,
  ndiEnabled,
  ndiAvailable,
  ndiReason,
  syncConnected,
  syncUrl,
  aspectRatio,
  overscanPercent,
  outputResolution,
  outputHardware,
  activeOutputId,
  themePresets,
  logoImage,
  displays,
  appVersion,
  activeOutputWindows,
  shortcutProfileState,
  onSyncUrlChange,
  onConnectSync,
  onDisconnectSync,
  onSetAspectRatio,
  onSetOverscanPercent,
  onSetOutputResolution,
  onSetActiveOutputId,
  onUpdateOutputConfig,
  onUpdateLook,
  onUpdateStageLayout,
  onEnableRemote,
  onDisableRemote,
  onToggleNdi,
  onApplyPreset,
  onResetDisplay,
  onApplyDisplayChanges,
  onLogoImageChange,
  onPickLogoFile,
  onNotify,
  onRefreshOutputWindows,
  onSetActiveShortcutProfile,
  onCreateShortcutProfile,
  onRenameActiveShortcutProfile,
  onDeleteActiveShortcutProfile,
  onResetActiveShortcutProfile,
  onUpdateShortcutBinding,
  onRefreshSharedData,
}) => {
  const [activeSettingsSection, setActiveSettingsSection] = React.useState('overview')
  const outputIds = [...new Set([...outputConfigs.map((item) => item.id), ...activeOutputWindows.map((item) => Number(item.id)).filter(Boolean)])].sort((a, b) => a - b)
  const isBrowser = !window.worship
  const assignmentPatch = (displayId?: number | null) => ({ displayId, ...(displayId != null && displayResolution(displays.find((display) => display.id === displayId)) ? { resolution: displayResolution(displays.find((display) => display.id === displayId)) } : {}) })
  const handleWindowControl = (id: number, action: string, bounds?: { width?: number; height?: number }) => {
    if (window.worship?.outputs?.windowControl) window.worship.outputs.windowControl(id, action, bounds)
    else if (isBrowser) { if (action === 'close') browserOutputs.close(id); else if (action === 'show') browserOutputs.open(id); else if (action === 'toggle-fullscreen') browserOutputs.action('FULLSCREEN', id); else if (action === 'resize') onNotify('Browser window size', 'Resize the browser tab manually; native window sizing is available in Electron.', 'info') }
    onRefreshOutputWindows()
  }
  const [remotePort, setRemotePort] = React.useState(remoteStatus.port || 9090)
  const [remoteLanEnabled, setRemoteLanEnabled] = React.useState(remoteStatus.lanEnabled)
  const [recordingShortcut, setRecordingShortcut] = React.useState<ShortcutAction | null>(null)
  const [shortcutError, setShortcutError] = React.useState('')
  const [sharedHistory, setSharedHistory] = React.useState<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null })
  const [sharedHistoryBusy, setSharedHistoryBusy] = React.useState(false)
  const refreshSharedHistory = React.useCallback(async () => {
    try {
      const status = await window.worship?.sharedHistory?.getStatus?.()
      if (status) setSharedHistory(status)
    } catch (error) {
      onNotify('Could not load edit history', String(error), 'warn')
    }
  }, [onNotify])
  React.useEffect(() => { void refreshSharedHistory() }, [refreshSharedHistory])

  const applySharedHistory = async (direction: 'undo' | 'redo') => {
    setSharedHistoryBusy(true)
    try {
      const next = await window.worship?.sharedHistory?.[direction]?.()
      if (!next) throw new Error('Shared history controls are unavailable in this session.')
      setSharedHistory(next)
      try {
        await onRefreshSharedData()
      } catch (error) {
        onNotify('Shared edit restored; view refresh failed', String(error), 'warn')
        return
      }
      onNotify(direction === 'undo' ? 'Shared edit undone' : 'Shared edit restored', 'Songs, media, themes, and output settings have been refreshed.', 'success')
    } catch (error) {
      await refreshSharedHistory()
      onNotify(direction === 'undo' ? 'Could not undo shared edit' : 'Could not redo shared edit', String(error), 'warn')
    } finally {
      setSharedHistoryBusy(false)
    }
  }
  React.useEffect(() => {
    setRemotePort(remoteStatus.port || 9090)
    setRemoteLanEnabled(remoteStatus.lanEnabled)
  }, [remoteStatus.port, remoteStatus.lanEnabled, remoteStatus.enabled])

  const activeShortcutProfile = shortcutProfileState.profiles.find((profile) => profile.id === shortcutProfileState.activeProfileId) || shortcutProfileState.profiles[0]
  const shortcutLabels: Record<ShortcutAction, string> = {
    livePreview: 'Send current preview live',
    previousCue: 'Previous playlist cue in preview',
    nextCue: 'Next playlist cue in preview',
    commandPalette: 'Open command palette',
    liveSongSlide: 'Send current song slide live',
  }

  const recordShortcut = (action: ShortcutAction, event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!recordingShortcut) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      setRecordingShortcut(null)
      setShortcutError('')
      return
    }
    const binding = shortcutFromKeyboardEvent(event.nativeEvent)
    if (!binding) return
    const conflict = SHORTCUT_ACTIONS.find((candidate) => candidate !== action && activeShortcutProfile?.bindings[candidate] === binding)
    if (conflict) {
      setShortcutError(`${shortcutDisplayName(binding)} is already assigned to ${shortcutLabels[conflict]}.`)
      return
    }
    onUpdateShortcutBinding(action, binding)
    setRecordingShortcut(null)
    setShortcutError('')
  }

  const exportDiagnostics = async () => {
    try {
      const input = { appVersion, platform: navigator.platform, workspace: 'settings', outputWindows: activeOutputWindows, outputConfigs, remote: remoteStatus, memory: (performance as any).memory }
      const data = buildDiagnostics(input)
      if (window.worship?.app?.exportDiagnostics) { const file = await window.worship.app.exportDiagnostics(input); if (file) onNotify('Diagnostics exported', 'The file excludes audio, transcripts, tokens and media paths.', 'success'); return }
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = 'worship-presenter-diagnostics.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      onNotify('Diagnostics exported', 'The file excludes audio, transcripts, tokens and media paths.', 'success')
    } catch (error) { onNotify('Diagnostics could not be exported', String(error), 'warn') }
  }

  const handleCreateOutput = async (displayId?: number, fullScreen = false, requestedId?: number) => {
    const currentWindows: typeof activeOutputWindows = window.worship?.outputs?.list ? await window.worship.outputs.list() : activeOutputWindows
    const existing = requestedId ? currentWindows.find((item) => Number(item.id) === requestedId) : currentWindows.find((item) => displayId != null && Number(item.displayId) === displayId)
    if (existing) {
      if (displayId != null && existing.displayId !== displayId && window.worship?.outputs?.assignToDisplay) await window.worship.outputs.assignToDisplay(existing.id, displayId)
      if (displayId != null) onUpdateOutputConfig(existing.id, { ...assignmentPatch(displayId), active: true })
      if (window.worship?.outputs?.windowControl) { window.worship.outputs.windowControl(existing.id, 'show'); if (fullScreen && !existing.isFullScreen) window.worship.outputs.windowControl(existing.id, 'toggle-fullscreen'); else if (!fullScreen && existing.isFullScreen) window.worship.outputs.windowControl(existing.id, 'windowed') }
      else if (isBrowser) { if (!browserOutputs.open(existing.id)) { onNotify('Popup blocked', 'Allow popups, then try again.', 'warn'); return } if (fullScreen) browserOutputs.action('FULLSCREEN', existing.id) }
      onRefreshOutputWindows(); onNotify('Output ready', `Output ${existing.id}${fullScreen ? ' opened for fullscreen' : ' shown'}`, 'success'); return
    }
    if (window.worship?.outputs?.createWindow) {
      const result = await window.worship.outputs.createWindow(displayId, fullScreen, requestedId)
      if (result?.id) { onUpdateOutputConfig(result.id, { ...assignmentPatch(displayId), active: true }); onSetActiveOutputId(result.id) }
      onRefreshOutputWindows(); onNotify('Output created', `Output ${result?.id || requestedId || ''} ${fullScreen ? 'opened fullscreen' : 'created'}`, 'success')
    } else if (isBrowser) {
      const id = requestedId || Math.max(0, ...outputIds) + 1
      if (!browserOutputs.open(id)) { onNotify('Popup blocked', 'Allow popups for this site to open an output tab.', 'warn'); return }
      if (fullScreen) browserOutputs.action('FULLSCREEN', id)
      onUpdateOutputConfig(id, { ...assignmentPatch(displayId ?? 1), active: true }); onSetActiveOutputId(id); onRefreshOutputWindows(); onNotify('Output opened', `Output ${id} opened in a browser tab. Use Fullscreen on that tab if needed.`, 'success')
    } else onNotify('Native displays unavailable', 'Open the desktop app to manage physical displays.', 'warn')
  }

  const handleCreateForDisplays = async (displayIds: number[]) => {
    if (!displayIds.length) { await handleCreateOutput(displays.find((display) => display.isPrimary)?.id, false, activeOutputId); onNotify('No secondary display', 'Live output is open in a resizable window on the primary screen. Connect or extend a monitor for fullscreen output.', 'info'); return }
    if (window.worship?.outputs?.createForDisplays) {
      const result = await window.worship.outputs.createForDisplays(displayIds, true)
      if (Array.isArray(result?.ids)) result.ids.forEach((id: number, index: number) => onUpdateOutputConfig(id, { ...assignmentPatch(displayIds[index]), active: true }))
      onRefreshOutputWindows(); onNotify('Live outputs ready', `${displayIds.length} display(s) opened fullscreen`, 'success')
    } else if (isBrowser) await handleCreateOutput(displayIds[0], true)
  }

  const handleDestroyOutput = async (outId: number) => {
    if (window.worship?.outputs?.destroyWindow) { await window.worship.outputs.destroyWindow(outId); onRefreshOutputWindows(); onNotify('Output removed', `Output window ${outId} closed`, 'info') }
    else if (isBrowser) { browserOutputs.close(outId); onRefreshOutputWindows(); onNotify('Output removed', `Output window ${outId} closed`, 'info') }
  }

  const handleAssignOutput = async (outId: number, displayId: number) => {
    if (window.worship?.outputs?.assignToDisplay) {
      const result = await window.worship.outputs.assignToDisplay(outId, displayId)
      if (result?.success === false) { onNotify('Assignment failed', 'Open the output window and select a connected display.', 'warn'); return }
      onUpdateOutputConfig(outId, assignmentPatch(displayId)); onRefreshOutputWindows(); onNotify('Output assigned', `Output ${outId} moved to display`, 'success')
    } else if (isBrowser) { onUpdateOutputConfig(outId, assignmentPatch(displayId)); onNotify('Browser assignment', 'Physical display assignment is available in the desktop app.', 'info') }
  }

  const settingsNav = [
    { id: 'overview', label: 'Overview', icon: 'grid' as const, group: 'Start' },
    { id: 'display', label: 'Displays', icon: 'monitor' as const, group: 'Output' },
    { id: 'outputs', label: 'Routing & Windows', icon: 'send' as const, group: 'Output' },
    { id: 'canvas', label: 'Canvas & Geometry', icon: 'grid' as const, group: 'Output' },
    { id: 'stage-layout', label: 'Stage Display', icon: 'monitor' as const, group: 'Output' },
    { id: 'branding', label: 'Logo & Branding', icon: 'logo' as const, group: 'Presentation' },
    { id: 'appearance', label: 'Appearance & Looks', icon: 'palette' as const, group: 'Presentation' },
    { id: 'general', label: 'Remote & General', icon: 'settings' as const, group: 'Workspace' },
    { id: 'hotkeys', label: 'Hotkeys', icon: 'console' as const, group: 'Workspace' },
    { id: 'history', label: 'Library History', icon: 'undo' as const, group: 'Workspace' },
    { id: 'about', label: 'About', icon: 'info' as const, group: 'Workspace' },
  ]

  const scrollToSettings = (section: string) => {
    setActiveSettingsSection(section)
    const target = document.getElementById(`settings-${section}`)
    if (section === 'overview') document.querySelector('.settings-main-content')?.scrollTo?.({ top: 0, behavior: 'smooth' })
    else target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="workspace-grid workspace-settings">
      <aside className="panel settings-navigation" aria-label="Settings sections">
        <div className="settings-navigation-header">
          <span className="panel-eyebrow">CONFIGURATION</span>
          <h2>Settings</h2>
          <p>Manage your presentation environment.</p>
        </div>
        <nav className="settings-nav-list" aria-label="Settings categories">
          {['Start', 'Output', 'Presentation', 'Workspace'].map((group) => <div className="settings-nav-group" key={group}><span className="panel-eyebrow">{group}</span>{settingsNav.filter((item) => item.group === group).map((item) => (
            <button key={item.id} className={`settings-nav-item ${activeSettingsSection === item.id ? 'active' : ''}`} aria-current={activeSettingsSection === item.id ? 'page' : undefined} onClick={() => scrollToSettings(item.id)}>
              <AppIcon name={item.icon} size={15} />
              <span>{item.label}</span>
              <AppIcon name="chevron" size={13} className="settings-nav-chevron" />
            </button>
          ))}</div>)}
        </nav>
        <div className="settings-nav-footer"><span className="connected-dot" /> Settings are saved locally</div>
      </aside>

      <div className="settings-main-content" data-settings-tab={activeSettingsSection}>
      <div className="settings-header" id="settings-display" data-settings-section="display">
        <div>
          <h1 className="settings-title">Display Settings</h1>
          <p className="settings-subtitle">Configure output canvas and screen geometry</p>
        </div>
        <div className="settings-header-actions">
          <button className="soft-button" onClick={onResetDisplay}>
            <AppIcon name="undo" size={14} /> Reset to Default
          </button>
          <button className="live-button" onClick={onApplyDisplayChanges}>
            <AppIcon name="check" size={14} /> Apply Changes
          </button>
          <button
            className="soft-button"
            onClick={() => handleCreateForDisplays(displays.filter((display) => !display.isPrimary).map((display) => display.id))}
          >
            <AppIcon name="send" size={14} /> Go Live on All Secondary
          </button>
        </div>
      </div>

      <section className="panel output-routing-cards settings-card-group" id="settings-outputs" data-settings-section="outputs">
        {outputConfigs.map((output) => (
          <div
            key={output.id}
            className={`output-route-card settings-output-card ${activeOutputId === output.id ? 'active' : ''}`}
            role="group" aria-label={`Configure Output ${output.id}`} tabIndex={0}
            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSetActiveOutputId(output.id) } }}
            onClick={() => onSetActiveOutputId(output.id)}
          >
            <div className="output-route-heading">
              <strong><AppIcon name="monitor" size={14} /> Output {output.id}</strong>
              <small>{output.role} &middot; {output.resolution}</small>
            </div>
            <select
              className="input settings-select"
              value={output.role}
              aria-label={`Output ${output.id} role`}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => {
                const role = event.target.value as OutputRole
                onUpdateOutputConfig(output.id, { role })
                onNotify('Output role changed', `Output ${output.id} is now ${role}`, 'info')
              }}
            >
              {OUTPUT_ROLES.map((role) => <option key={role} value={role}>{outputRoleLabel(role)}</option>)}
            </select>
            <label className="output-display-label"><span>Routing enabled <input type="checkbox" checked={output.active} onClick={(event) => event.stopPropagation()} onChange={(event) => onUpdateOutputConfig(output.id, { active: event.target.checked })} /></span></label><label className="output-display-label">Display<select className="input settings-select" value={output.displayId ?? ''} onClick={(event) => event.stopPropagation()} onChange={(event) => { event.stopPropagation(); const value = event.target.value ? Number(event.target.value) : null; if (value != null && activeOutputWindows.some((item) => item.id === output.id)) void handleAssignOutput(output.id, value); else onUpdateOutputConfig(output.id, assignmentPatch(value)) }}><option value="">Automatic / current</option>{displays.map((display) => <option key={display.id} value={display.id}>{display.label}</option>)}</select></label>
            <div className="toolbar-inline settings-window-actions">
              <button className="soft-button" onClick={(event) => { event.stopPropagation(); void handleCreateOutput(output.displayId ?? undefined, true, output.id) }}>Open / Go Live</button>
              {['minimize', 'maximize', 'restore'].map((action) => (
                <button
                  key={action}
                  className="soft-button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleWindowControl(output.id, action)
                  }}
                >
                  {action.charAt(0).toUpperCase() + action.slice(1)}
                </button>
              ))}
              <button
                className="soft-button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleWindowControl(output.id, 'toggle-fullscreen')
                }}
              >
                Full View
              </button>
              <button
                className="soft-button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleWindowControl(output.id, 'close')
                }}
              >
                Hide
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Detected Displays Section */}
      <section className="panel settings-card-group settings-displays-section" data-settings-section="display">
        {isBrowser && <p className="settings-browser-note">Browser preview opens output tabs. To assign physical monitors and control native fullscreen, open the desktop app.</p>}
        <div className="panel-header">
          <h3>Detected Displays</h3>
          <small>{displays.length} display(s) found{isBrowser ? ' · browser preview' : ' · native pixel resolution'}</small>
        </div>
        {!isBrowser && !displays.some((display) => !display.isPrimary) && <p className="settings-browser-note">No secondary display detected. The live output uses a resizable window on the primary screen. Connect a monitor and set your operating system to extend displays.</p>}
        {displays.length === 0 ? (
          <div style={{ padding: '12px 0', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
            No displays detected. Make sure your monitors are connected.
          </div>
        ) : (
          <div className="displays-grid">
            {displays.map((display) => (
              <div key={display.id} className={`display-card ${display.isPrimary ? 'primary' : ''}`}>
                <div className="display-card-header">
                  <strong>{display.label}</strong>
                  {display.isPrimary && <span className="display-badge">Primary</span>}
                  {!display.isPrimary && <span className="display-badge secondary">Secondary</span>}
                  {display.internal && <span className="display-badge">Built-in</span>}
                </div>
                <div className="display-card-info">
                  <span title="Native pixel resolution">{displayNativeSize(display)?.width || display.size.width}&times;{displayNativeSize(display)?.height || display.size.height} native</span>
                  {display.scaleFactor !== 1 && <span title="Logical desktop dimensions">{display.size.width}&times;{display.size.height} logical</span>}
                  <span>{display.displayFrequency}Hz</span>
                  <span>Scale: {display.scaleFactor}x</span>
                </div>
                <div className="display-card-assign">
                  <small>Assigned outputs:</small>
                  <div className="display-output-list">
                    {activeOutputWindows.filter((ow: any) => ow.displayId === display.id).length === 0 ? (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>None</span>
                    ) : (
                      activeOutputWindows
                        .filter((ow: any) => ow.displayId === display.id)
                        .map((ow: any) => (
                          <span key={ow.id} className="output-assign-chip">
                            Output {ow.id}
                          </span>
                        ))
                    )}
                  </div>
                </div>
                <div className="display-card-actions">
                  <button
                    className="soft-button"
                    onClick={() => handleCreateOutput(display.id, true)}
                  >
                    Go Live Here
                  </button>
                  <button
                    className="soft-button"
                    onClick={() => handleCreateOutput(display.id, false)}
                  >
                    Window Here
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Output Window Management */}
      <section className="panel settings-card-group settings-output-windows-section" data-settings-section="outputs">
        <div className="panel-header">
          <h3>Output Windows</h3>
          <small>{activeOutputWindows.length} active</small>
        </div>
        <div className="output-window-list">
          {activeOutputWindows.map((ow: any) => (
            <div key={ow.id} className="output-window-row">
              <div className="output-window-info">
                <strong>Output {ow.id}</strong>
                <span className="output-window-display">
                  {displays.find((d: DisplayInfo) => d.id === ow.displayId)?.label || `Display ${ow.displayId}`}
                </span>
              </div>
              <select
                className="input"
                value={ow.displayId}
                onChange={(e) => handleAssignOutput(ow.id, Number(e.target.value))}
                style={{ minWidth: 180 }}
              >
                {displays.map((d: DisplayInfo) => (
                  <option key={d.id} value={d.id}>
                    {d.label} ({d.size.width}&times;{d.size.height})
                  </option>
                ))}
              </select>
              <div className="toolbar-inline">
                <button
                  className="soft-button"
                  onClick={() => {
                    handleWindowControl(ow.id, 'show')
                    onRefreshOutputWindows()
                  }}
                >
                  Show
                </button>
                <button className="soft-button" onClick={() => handleWindowControl(ow.id, 'minimize')}>Minimize</button>
                <button
                  className="soft-button"
                  onClick={() => handleWindowControl(ow.id, 'toggle-fullscreen')}
                >
                  Fullscreen
                </button>
                <select
                  className="input output-resize-select"
                  defaultValue=""
                  onChange={(e) => {
                    const [width, height] = e.target.value.split('x').map(Number)
                    if (width && height) {
                      handleWindowControl(ow.id, 'resize', { width, height })
                      onRefreshOutputWindows()
                    }
                    e.currentTarget.value = ''
                  }}
                >
                  <option value="">Resize</option>
                  <option value="1280x720">1280x720</option>
                  <option value="1600x900">1600x900</option>
                  <option value="1920x1080">1920x1080</option>
                </select>
                <button className="soft-button danger" onClick={() => handleDestroyOutput(ow.id)}>
                  Close
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="output-window-actions">
          <button className="soft-button" onClick={() => handleCreateOutput(undefined)}>
            + Add Output Window
          </button>
          <button
            className="soft-button"
            onClick={() => handleCreateForDisplays(displays.filter((display) => !display.isPrimary).map((display) => display.id))}
          >
            Open All Secondary Fullscreen
          </button>
        </div>
      </section>

      {/* Logo Image Configuration */}
      <section className="panel settings-logo-panel settings-card-group" id="settings-branding" data-settings-section="branding">
        <div className="panel-header">
          <h3>Logo Mode Image</h3>
          <small>Shown when LOGO button is pressed</small>
        </div>
        <div className="logo-picker-row settings-logo-row">
          <div className="logo-preview">
            {logoImage ? (
              <img
                src={presentationAssetUrl(logoImage)}
                alt="Logo"
                onError={(e) => { e.currentTarget.style.display = 'none' }}
              />
            ) : (
              <div className="logo-placeholder">No logo set</div>
            )}
          </div>
          <div className="settings-inline-stack">
            <input
              className="input"
              value={logoImage}
              onChange={(e) => onLogoImageChange(e.target.value)}
              placeholder="file://&hellip; or https://&hellip;"
            />
            <button className="soft-button" onClick={onPickLogoFile}>
              Browse&hellip;
            </button>
          </div>
        </div>
      </section>

      <section className="panel settings-looks-panel settings-card-group" id="settings-appearance" data-settings-section="appearance">
        <div className="panel-header"><h3>Per-Output Looks</h3><small>8-layer compositor</small></div>
        <div className="settings-looks-grid">
          {outputIds.map((id) => {
            const look = looks[id] || { background: '#111111', template: 'default', layers: ['background', 'media', 'slide_content'] }
            const crop = look.crop || {}
            const safeArea = look.safeArea || {}
            const edgeBlend = look.edgeBlend || {}
            const transform = look.transform || {}
            const slices = look.slices || []
            const audioMix = look.audio || {}
            const busVolumes = audioMix.buses || {}
            const updateAudioMix = (patch: Partial<OutputAudioMix>) => onUpdateLook(id, { audio: { ...audioMix, ...patch } })
            const updateSliceRect = (sliceIndex: number, rectName: 'sourceRect' | 'targetRect', field: keyof OutputSliceRect, value: number) => {
              const next = slices.map((slice, index) => {
                if (index !== sliceIndex) return slice
                const rect = slice[rectName]
                const minimum = field === 'width' || field === 'height' ? 1 : 0
                const maximum = field === 'x' ? 100 - rect.width
                  : field === 'y' ? 100 - rect.height
                    : field === 'width' ? 100 - rect.x
                      : 100 - rect.y
                const boundedValue = Math.round(Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : minimum)
                return { ...slice, [rectName]: { ...rect, [field]: boundedValue } }
              })
              onUpdateLook(id, { slices: next })
            }
            return (
              <div key={id} className="settings-look-card">
                <div className="output-route-heading settings-look-heading">
                  <strong>Output {id}</strong>
                  <small>{(look.template || 'default').replace('_', ' ')}</small>
                </div>
                <div className="settings-look-row">
                  <label className="settings-look-label">Background</label>
                  <label className="settings-look-label">Template</label>
                </div>
                <div className="settings-look-row">
                  <div className="settings-look-background">
                    <input
                      type="color"
                      className="settings-color-input"
                      value={look.background || '#111111'}
                      onChange={(event) => onUpdateLook(id, { background: event.target.value, backgroundOverride: true })}
                    />
                    <button className="text-button" title="Use the scene background instead of an output override" onClick={() => onUpdateLook(id, { background: undefined, backgroundOverride: false })}>Scene</button>
                  </div>
                  <select
                    className="input"
                    value={look.template || 'default'}
                    onChange={(event) => onUpdateLook(id, { template: event.target.value })}
                  >
                    <option value="default">Default</option>
                    <option value="lower_thirds">Lower Thirds</option>
                    <option value="full">Full</option>
                  </select>
                </div>
                <div className="settings-look-layer-caption">Output mapping</div>
                <div className="settings-output-map-grid">
                  {(['left', 'right', 'top', 'bottom'] as const).map((edge) => {
                    const value = crop[edge] ?? 0
                    return <label key={edge} className="settings-output-map-control">
                      <span>Crop {edge} <b>{value}%</b></span>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        value={value}
                        onChange={(event) => onUpdateLook(id, { crop: { ...crop, [edge]: Number(event.target.value) } })}
                      />
                    </label>
                  })}
                  <label className="settings-output-map-control">
                    <span>Scale <b>{transform.scale ?? 100}%</b></span>
                    <input type="range" min={50} max={200} value={transform.scale ?? 100} onChange={(event) => onUpdateLook(id, { transform: { ...transform, scale: Number(event.target.value) } })} />
                  </label>
                  <label className="settings-output-map-control">
                    <span>Horizontal offset <b>{transform.offsetX ?? 0}%</b></span>
                    <input type="range" min={-50} max={50} value={transform.offsetX ?? 0} onChange={(event) => onUpdateLook(id, { transform: { ...transform, offsetX: Number(event.target.value) } })} />
                  </label>
                  <label className="settings-output-map-control">
                    <span>Vertical offset <b>{transform.offsetY ?? 0}%</b></span>
                    <input type="range" min={-50} max={50} value={transform.offsetY ?? 0} onChange={(event) => onUpdateLook(id, { transform: { ...transform, offsetY: Number(event.target.value) } })} />
                  </label>
                  <label className="settings-output-map-control">
                    <span>Rotation</span>
                    <select
                      className="input"
                      value={transform.rotation ?? 0}
                      onChange={(event) => onUpdateLook(id, { transform: { ...transform, rotation: Number(event.target.value) as 0 | 90 | 180 | 270 } })}
                    >
                      <option value={0}>0°</option>
                      <option value={90}>90°</option>
                      <option value={180}>180°</option>
                      <option value={270}>270°</option>
                    </select>
                  </label>
                </div>
                <div className="settings-look-layer-caption">Title-safe guide · preview only</div>
                <div className="settings-output-map-grid">
                  {(['left', 'right', 'top', 'bottom'] as const).map((edge) => {
                    const value = safeArea[edge] ?? 5
                    return <label key={edge} className="settings-output-map-control">
                      <span>Safe {edge} <b>{value}%</b></span>
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={value}
                        onChange={(event) => onUpdateLook(id, { safeArea: { ...safeArea, [edge]: Number(event.target.value) } })}
                      />
                    </label>
                  })}
                </div>
                <div className="settings-look-layer-caption">Projector edge feather · black blend</div>
                <div className="settings-output-map-grid">
                  {(['left', 'right', 'top', 'bottom'] as const).map((edge) => {
                    const value = edgeBlend[edge] ?? 0
                    return <label key={edge} className="settings-output-map-control">
                      <span>Blend {edge} <b>{value}%</b></span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        value={value}
                        onChange={(event) => onUpdateLook(id, { edgeBlend: { ...edgeBlend, [edge]: Number(event.target.value) } })}
                      />
                    </label>
                  })}
                </div>
                <div className="settings-look-layer-caption">Output slices</div>
                <div className="settings-slice-actions">
                  <button className="soft-button" onClick={() => onUpdateLook(id, { slices: createSliceGrid(2, 1) })}>2 × 1</button>
                  <button className="soft-button" onClick={() => onUpdateLook(id, { slices: createSliceGrid(2, 2) })}>2 × 2</button>
                  <button className="soft-button" onClick={() => onUpdateLook(id, { slices: [...slices, fullFrameSlice()] })}>+ Add slice</button>
                  {slices.length > 0 && <button className="text-button" onClick={() => onUpdateLook(id, { slices: [] })}>Clear</button>}
                </div>
                <small className="settings-slice-help">Each source rectangle is mapped into its target rectangle. Values use percentages; later slices draw above earlier ones.</small>
                {slices.map((slice, sliceIndex) => <details key={slice.id || sliceIndex} className="settings-slice-editor" open={sliceIndex === 0}>
                  <summary>Slice {sliceIndex + 1}</summary>
                  {(['sourceRect', 'targetRect'] as const).map((rectName) => <div key={rectName} className="settings-slice-rect">
                    <strong>{rectName === 'sourceRect' ? 'Source region' : 'Target region'}</strong>
                    <div className="settings-slice-fields">
                      {(['x', 'y', 'width', 'height'] as const).map((field) => <label key={field}>
                        <span>{field}</span>
                        <input
                          className="input"
                          type="number"
                          min={field === 'width' || field === 'height' ? 1 : 0}
                          max={field === 'x' || field === 'y' ? 99 : 100}
                          value={slice[rectName][field]}
                          onChange={(event) => updateSliceRect(sliceIndex, rectName, field, Number(event.target.value))}
                        />
                      </label>)}
                    </div>
                  </div>)}
                  <button className="text-button danger" onClick={() => onUpdateLook(id, { slices: slices.filter((_, index) => index !== sliceIndex) })}>Remove slice</button>
                </details>)}
                <div className="settings-look-layer-caption">Audio routing and mix</div>
                <div className="settings-output-map-grid settings-audio-mix-grid">
                  <label className="settings-audio-route-toggle">
                    <span>Route audio to output {id}<b>{audioMix.enabled === false ? 'Muted' : 'On'}</b></span>
                    <input type="checkbox" checked={audioMix.enabled !== false} onChange={(event) => updateAudioMix({ enabled: event.target.checked })} />
                  </label>
                  <label className="settings-output-map-control">
                    <span>Master level <b>{audioLevelPercent(audioMix.masterVolume)}%</b></span>
                    <input type="range" min={0} max={100} value={audioLevelPercent(audioMix.masterVolume)} onChange={(event) => updateAudioMix({ masterVolume: Number(event.target.value) / 100 })} />
                  </label>
                  {AUDIO_BUSES.map((bus: AudioBus) => {
                    const level = audioLevelPercent(busVolumes[bus])
                    return <label key={bus} className="settings-output-map-control">
                      <span>{bus.charAt(0).toUpperCase() + bus.slice(1)} bus <b>{level}%</b></span>
                      <input type="range" min={0} max={100} value={level} onChange={(event) => updateAudioMix({ buses: { ...busVolumes, [bus]: Number(event.target.value) / 100 } })} />
                    </label>
                  })}
                </div>
                <small className="settings-slice-help">Scene audio follows its assigned bus; program is the default. This mix also controls audio embedded in video clips. Operator monitors stay silent.</small>
                <div className="settings-layer-grid">
                  {LAYERS.map((layer) => {
                    const enabled = (look.layers || []).includes(layer)
                    const meta = LAYER_META[layer] || { icon: '&bull;', label: layer.replace('_', ' ') }
                    return (
                      <label key={layer} className={`settings-layer-chip ${enabled ? 'active' : ''}`} title={meta.label}>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => {
                            const next = enabled
                              ? (look.layers || []).filter((item) => item !== layer)
                              : [...(look.layers || []), layer]
                            onUpdateLook(id, { layers: next })
                          }}
                        />
                        <span className="settings-layer-icon">{meta.icon}</span>
                        <span>{meta.label}</span>
                      </label>
                    )
                  })}
                </div>
                {sceneLayerNames.length > 0 && <>
                  <div className="settings-look-layer-caption">Scene layers · output {id}</div>
                  <div className="settings-layer-grid">
                    {sceneLayerNames.map((layerName) => {
                      const enabled = look.sceneLayers ? look.sceneLayers.includes(layerName) : true
                      return <label key={layerName} className={`settings-layer-chip ${enabled ? 'active' : ''}`} title={layerName}>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => {
                            const current = look.sceneLayers || sceneLayerNames
                            const next = enabled ? current.filter((name) => name !== layerName) : [...current, layerName]
                            onUpdateLook(id, { sceneLayers: next })
                          }}
                        />
                        <span className="settings-layer-icon">▧</span>
                        <span>{layerName}</span>
                      </label>
                    })}
                  </div>
                </>}
              </div>
            )
          })}
        </div>
      </section>

      <section className="panel settings-stage-layout settings-card-group" id="settings-stage-layout" data-settings-section="stage-layout">
        <div className="panel-header"><h3>Stage Display Layout</h3><small>Output 3 · stage-only content</small></div>
        <p className="settings-stage-description">Choose the information shown to musicians and operators. These fields are sent only to Stage and Confidence outputs; audience, Stream and Lobby outputs never receive stage notes or messages.</p>
        <div className="settings-stage-toggles">
          {([
            ['showCurrent', 'Current lyrics / slide'], ['showChords', 'Song chords'], ['showNext', 'Next cue'], ['showNotes', 'Cue notes'],
            ['showMessage', 'Stage messages'], ['showClock', 'Clock'], ['showTimer', 'Countdown timer'],
          ] as Array<[keyof StageDisplayLayout, string]>).map(([key, label]) => <label key={key} className="settings-stage-toggle">
            <input type="checkbox" checked={Boolean(stageLayout[key])} onChange={(event) => onUpdateStageLayout({ [key]: event.target.checked })} />
            <span>{label}</span>
          </label>)}
        </div>
        <label className="settings-stage-scale"><span>Text scale · {Math.round((stageLayout.fontScale ?? 1) * 100)}%</span><input type="range" min={60} max={150} value={Math.round((stageLayout.fontScale ?? 1) * 100)} onChange={(event) => onUpdateStageLayout({ fontScale: Number(event.target.value) / 100 })} /></label>
      </section>

      <section className="panel settings-sync-panel settings-remote-panel settings-card-group" id="settings-general" data-settings-section="general">
        <div className="panel-header"><h3>Paired Remote Control</h3><small className={remoteStatus.enabled ? 'text-success' : 'text-muted'}>{remoteStatus.enabled ? 'Enabled' : 'Disabled'}</small></div>
        <p className="settings-stage-description">Remote access starts disabled. It binds to this computer only unless you explicitly enable LAN access. Each role has a separate token; only the operator token can control cues or access the control API.</p>
        <div className="settings-remote-controls">
          <label className="settings-stage-toggle"><span>Port</span><input className="input" type="number" min={1024} max={65535} value={remotePort} onChange={(event) => setRemotePort(Number(event.target.value))} /></label>
          <label className="settings-stage-toggle"><input type="checkbox" checked={remoteLanEnabled} onChange={(event) => setRemoteLanEnabled(event.target.checked)} /><span>Allow access from this local network</span></label>
          {remoteLanEnabled && <small className="remote-network-note">LAN access uses unencrypted HTTP/WebSocket. Enable it only on a trusted network.</small>}
          {remoteStatus.enabled
            ? <>
              {(remotePort !== remoteStatus.port || remoteLanEnabled !== remoteStatus.lanEnabled) && <button className="soft-button" onClick={() => onEnableRemote({ port: remotePort, lanEnabled: remoteLanEnabled })}>Apply Remote Settings</button>}
              <button className="soft-button danger" onClick={onDisableRemote}>Disable Remote Control</button>
            </>
            : <button className="action-button live" onClick={() => onEnableRemote({ port: remotePort, lanEnabled: remoteLanEnabled })}>Enable {remoteLanEnabled ? 'LAN' : 'Local'} Remote Control</button>}
        </div>
        {remoteStatus.enabled && <div className="remote-pairing-card">
          <div><strong>Operator token · Remote API</strong><code>{remoteStatus.roleTokens.operator || remoteStatus.token}</code></div>
          <div><strong>Stage view token · Read only</strong><code>{remoteStatus.roleTokens.stage}</code></div>
          <div><strong>Monitor token · Read only</strong><code>{remoteStatus.roleTokens.monitor}</code></div>
          <div className="remote-address-list"><strong>Open on your phone</strong>
            {(remoteStatus.lanEnabled ? remoteStatus.addresses.map((address) => `http://${address}:${remoteStatus.port}`) : [`http://127.0.0.1:${remoteStatus.port}`]).map((url) => <a key={url} href={url} target="_blank" rel="noreferrer">{url}</a>)}
          </div>
          <div className="remote-api-help">
            <strong>Local API v1</strong>
            <code>GET /api/v1/state</code>
            <code>GET /api/v1/macros</code>
            <code>POST /api/v1/control · Authorization: Bearer &lt;pairing token&gt;</code>
            <small>Control JSON actions: cue.next, cue.previous, cue.live, macro.run:ID, output.black, output.logo, output.clear, timer.start:300, timer.stop, stage.message:TEXT. Macro lookup lists the active project.</small>
          </div>
          <div className="remote-api-help">
            <strong>Browser output · Output {activeOutputId}</strong>
            <small>Open a read-only audience or stage output in a browser. Pair with the monitor token for audience output or the stage token for stage-only output. Media files are served only while referenced by that output's live state.</small>
            <div className="remote-address-list">
              {(remoteStatus.lanEnabled && remoteStatus.addresses.length ? remoteStatus.addresses : ['127.0.0.1']).map((address) => {
                const url = `http://${address}:${remoteStatus.port}/browser-output?out=${activeOutputId}`
                return <a key={url} href={url} target="_blank" rel="noreferrer">{url}</a>
              })}
            </div>
          </div>
        </div>}
      </section>

      <section className="panel settings-card-group" id="settings-history" data-settings-section="history">
        <div className="panel-header"><h3>Shared Library & Output History</h3><small>Separate from project slide history</small></div>
        <p className="settings-stage-description">Undo and redo saved changes to songs and sections, media files and folders, themes, and global output configuration. Project playlists, slides, Looks, timers, and stage layouts keep their project history in Scene Designer.</p>
        <div className="settings-remote-controls">
          <button className="soft-button" onClick={() => void applySharedHistory('undo')} disabled={!sharedHistory.canUndo || sharedHistoryBusy} title={sharedHistory.undoLabel ? `Undo: ${sharedHistory.undoLabel}` : 'No shared edit to undo'}>
            Undo shared edit{sharedHistory.undoLabel ? ` · ${sharedHistory.undoLabel}` : ''}
          </button>
          <button className="soft-button" onClick={() => void applySharedHistory('redo')} disabled={!sharedHistory.canRedo || sharedHistoryBusy} title={sharedHistory.redoLabel ? `Redo: ${sharedHistory.redoLabel}` : 'No shared edit to redo'}>
            Redo shared edit{sharedHistory.redoLabel ? ` · ${sharedHistory.redoLabel}` : ''}
          </button>
        </div>
      </section>

      <section className="panel settings-hotkeys-panel settings-card-group" id="settings-hotkeys" data-settings-section="hotkeys">
        <div className="panel-header">
          <div><span className="panel-eyebrow">OPERATOR SPEED</span><h3>Hotkeys</h3></div>
          <small>Saved shortcut profiles</small>
        </div>
        <div className="shortcut-profile-toolbar">
          <select className="input" aria-label="Active shortcut profile" value={shortcutProfileState.activeProfileId} onChange={(event) => onSetActiveShortcutProfile(event.target.value)}>
            {shortcutProfileState.profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
          </select>
          <input className="input shortcut-profile-name" aria-label="Shortcut profile name" maxLength={48} value={activeShortcutProfile?.name || ''} onChange={(event) => onRenameActiveShortcutProfile(event.target.value)} />
          <button className="soft-button" onClick={onCreateShortcutProfile}>New profile</button>
          <button className="soft-button" onClick={onResetActiveShortcutProfile}>Reset keys</button>
          <button className="soft-button danger" disabled={shortcutProfileState.profiles.length < 2} onClick={onDeleteActiveShortcutProfile}>Delete profile</button>
        </div>
        <div className="hotkey-grid shortcut-binding-grid">
          {SHORTCUT_ACTIONS.map((action) => <div className="shortcut-binding-row" key={action}>
            <span>{shortcutLabels[action]}</span>
            <kbd>{shortcutDisplayName(activeShortcutProfile?.bindings[action] || '')}</kbd>
            <button
              className={`soft-button ${recordingShortcut === action ? 'recording' : ''}`}
              onClick={() => { setRecordingShortcut(action); setShortcutError('') }}
              onKeyDown={(event) => recordShortcut(action, event)}
            >{recordingShortcut === action ? 'Press a key · Esc cancels' : 'Change'}</button>
          </div>)}
        </div>
        {shortcutError && <div className="shortcut-profile-error" role="status">{shortcutError}</div>}
        <small className="shortcut-profile-help">Shortcuts are saved on this computer. Mod means Ctrl on Windows and Linux, or Command on macOS. Editable fields ignore navigation and live shortcuts.</small>
      </section>

      <section className="panel canvas-layout-section settings-card-group" id="settings-canvas" data-settings-section="canvas">
        <div className="canvas-layout-header">
          <div className="canvas-layout-title">Canvas Layout</div>
          <div className="ratio-chip-group">
            {(['16:9', '4:3', '21:9', 'FREE'] as const).map((ratio) => (
              <button
                key={ratio}
                className={`ratio-chip ${aspectRatio === ratio ? 'active' : ''}`}
                aria-pressed={aspectRatio === ratio}
                onClick={() => onSetAspectRatio(ratio)}
              >
                {ratio}
              </button>
            ))}
          </div>
        </div>
        <div className="canvas-visualizer">
          <div
            className="canvas-display-rect"
            style={aspectRatio === 'FREE'
              ? { height: 200 }
              : { aspectRatio: aspectRatio === '4:3' ? '4/3' : aspectRatio === '21:9' ? '21/9' : '16/9' }}
          >
            <span className="canvas-active-pill">
              <span className="dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--tertiary)' }} /> ACTIVE OUTPUT
            </span>
            <span className="canvas-display-label">Output {activeOutputId}</span>
            <span className="canvas-display-res">{outputResolution.replace('x', ' \u00d7 ')}</span>
            <span className="canvas-handle tl" /><span className="canvas-handle tc" /><span className="canvas-handle tr" />
            <span className="canvas-handle ml" /><span className="canvas-handle mr" />
            <span className="canvas-handle bl" /><span className="canvas-handle bc" /><span className="canvas-handle br" />
          </div>
        </div>
      </section>

      <aside className="panel dimensions-panel" data-settings-section="canvas">
        <div className="dimensions-title">Dimensions</div>
        <div className="dimension-field">
          <label>Resolution</label>
          <div className="dimension-input-row">
            <input
              value={outputResolution}
              onChange={(e) => {
                onSetOutputResolution(e.target.value)
                onUpdateOutputConfig(activeOutputId, { resolution: e.target.value })
              }}
            />
          </div>
        </div>
        <div className="dimension-field">
          <label>Aspect Ratio</label>
          <div className="dimension-input-row">
            <select value={aspectRatio} onChange={(e) => onSetAspectRatio(e.target.value as any)}>
              <option value="16:9">16:9 Widescreen</option>
              <option value="4:3">4:3 Standard</option>
              <option value="21:9">21:9 Ultrawide</option>
              <option value="FREE">Free</option>
            </select>
          </div>
        </div>
        <div className="overscan-slider">
          <div className="slider-row">
            <div className="slider-label"><span>Overscan</span><span>{overscanPercent}%</span></div>
            <input type="range" min={0} max={20} value={overscanPercent} onChange={(e) => onSetOverscanPercent(Number(e.target.value))} />
          </div>
          <div className="overscan-labels"><span>0%</span><span>20%</span></div>
        </div>
        <div className="hardware-card">
          <div className="hardware-card-title">Output Hardware</div>
          <div className="hardware-card-content">
            <div className="hardware-icon">&#x1F5A5;</div>
            <div className="hardware-info">
              <strong>{outputHardware || 'Display output'}</strong>
              <small>Electron display windows &bull; Native capture hardware adapters are not available in this build</small>
            </div>
          </div>
        </div>
        <div className="preset-section">
          <label>Theme Presets</label>
          <div className="preset-grid">
            {themePresets.map((preset) => (
              <button key={preset.name} className="preset-chip" onClick={() => onApplyPreset(preset)}>
                {preset.name}
              </button>
            ))}
          </div>
        </div>
        <div className="ndi-section">
          <label>NDI Output</label>
          <button
            className={`soft-button full ${ndiEnabled ? 'active' : ''}`}
            onClick={onToggleNdi}
            disabled={!ndiAvailable}
            title={ndiReason}
          >
            {ndiEnabled ? 'Disable NDI' : ndiAvailable ? 'Enable NDI' : 'NDI unavailable'}
          </button>
          {!ndiAvailable && <small className="ndi-unavailable-reason">{ndiReason}</small>}
        </div>
      </aside>

      {/* About Section */}
      <section className="panel about-panel settings-card-group" id="settings-about" data-settings-section="about" style={{ gridColumn: '1 / -1' }}>
        <div className="panel-header">
          <h3>About WorshipPresenter</h3>
          <small>Application Information</small>
          <button className="soft-button" onClick={() => { void exportDiagnostics() }}>Export diagnostics</button>
        </div>
        <div className="about-content">
          <div className="about-info-grid">
            <div className="about-info-item">
              <span className="about-label">Application</span>
              <span className="about-value">WorshipPresenter</span>
            </div>
            <div className="about-info-item">
              <span className="about-label">Version</span>
              <span className="about-value">{appVersion || '1.0.0'}</span>
            </div>
            <div className="about-info-item">
              <span className="about-label">Platform</span>
              <span className="about-value">{navigator.platform || 'Unknown'}</span>
            </div>
            <div className="about-info-item">
              <span className="about-label">Display Configuration</span>
              <span className="about-value">{displays.length} display(s) &middot; {activeOutputWindows.length} output(s)</span>
            </div>
            <div className="about-info-item">
              <span className="about-label">Brand</span>
              <span className="about-value">Worship Presenter</span>
            </div>
            <div className="about-info-item">
              <span className="about-label">Build</span>
              <span className="about-value">Electron installer via npm run dist:win</span>
            </div>
          </div>
        </div>
      </section>
      </div>
    </div>
  )
}
