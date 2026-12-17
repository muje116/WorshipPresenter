import { standbyOutputState } from '../../../shared/outputState'
type StatePayload = { outputId: number; state: any; sentAt?: number }
type ActionPayload = { action: string; outputId?: number; seconds?: number }
const CHANNEL = 'worship-presenter-local-outputs'
const PREFIX = 'worship-preview-output-'
const REGISTRY = 'worship-preview-output-windows'
const stateListeners = new Set<(payload: StatePayload) => void>()
const actionListeners = new Set<(payload: ActionPayload) => void>()
const opened = new Map<number, Window>()
const states = new Map<number, StatePayload>()
let channel: BroadcastChannel | undefined

const storage = () => { try { return typeof window !== 'undefined' ? window.localStorage : undefined } catch { return undefined } }
const connection = () => {
  if (!channel && typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try { channel = new BroadcastChannel(CHANNEL); channel.onmessage = (event) => { const value = event.data; if (value?.type === 'state' && value.payload?.outputId) { states.set(value.payload.outputId, value.payload); stateListeners.forEach((listener) => listener(value.payload)) } if (value?.type === 'action') actionListeners.forEach((listener) => listener(value.payload)); if (value?.type === 'ready') { const cached = browserOutputs.getState(Number(value.outputId)); if (cached) channel?.postMessage({ type: 'state', payload: cached }) } } } catch { /* storage events still work */ }
  }
  return channel
}
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (event.key?.startsWith(PREFIX) && event.newValue) { try { const payload = JSON.parse(event.newValue); states.set(payload.outputId, payload); stateListeners.forEach((listener) => listener(payload)) } catch { /* ignore invalid preview state */ } }
})

export const browserOutputs = {
  getState(id: number): StatePayload | undefined { const local = states.get(id); try { const raw = storage()?.getItem(`${PREFIX}${id}`); if (raw) { const stored = JSON.parse(raw); if (!local || (stored.sentAt || 0) > (local.sentAt || 0)) return stored } } catch { /* use in-memory state */ } return local },
  setState(id: number, state: any) {
    const payload = { outputId: id, state, sentAt: Date.now() }
    states.set(id, payload)
    try { storage()?.setItem(`${PREFIX}${id}`, JSON.stringify(payload)) } catch { try { storage()?.removeItem(`${PREFIX}${id}`) } catch { /* state can still travel over BroadcastChannel */ } }
    stateListeners.forEach((listener) => listener(payload)); connection()?.postMessage({ type: 'state', payload })
  },
  ready(outputId: number) { connection()?.postMessage({ type: 'ready', outputId }) },
  action(action: string, outputId?: number, seconds?: number) {
    const payload = { action, outputId, ...(seconds != null ? { seconds } : {}) }
    if (['BLACK', 'FADE_TO_BLACK', 'LOGO', 'CLEAR', 'STANDBY'].includes(action)) {
      const ids = outputId ? [outputId] : [...new Set([...this.list().map((item) => item.id), ...states.keys(), 1, 2, 3])]
      ids.forEach((id) => { const current = this.getState(id)?.state || { slideTitle: 'Idle' }; if (action === 'STANDBY') { this.setState(id, standbyOutputState(current, id === 3 ? 'stage' : 'primary')); return } const mode = action === 'CLEAR' ? undefined : action === 'FADE_TO_BLACK' ? 'fade-to-black' : action === 'LOGO' ? 'logo' : 'black'; this.setState(id, { ...current, mode }) })
    }
    actionListeners.forEach((listener) => listener(payload)); connection()?.postMessage({ type: 'action', payload })
  },
  onState(listener: (payload: StatePayload) => void) { connection(); stateListeners.add(listener); return () => { stateListeners.delete(listener) } },
  onAction(listener: (payload: ActionPayload) => void) { connection(); actionListeners.add(listener); return () => { actionListeners.delete(listener) } },
  list(): Array<{ id: number; displayId: number; displayLabel: string; isFullScreen: boolean; browser: true }> {
    try { const stored: number[] = JSON.parse(storage()?.getItem(REGISTRY) || '[]'); const ids = [...new Set([...stored, ...opened.keys()])]; return ids.filter((id) => Number.isInteger(id) && id > 0).map((id) => ({ id, displayId: 1, displayLabel: 'Browser tab', isFullScreen: Boolean(opened.get(id)?.document?.fullscreenElement), browser: true })) } catch { return [...opened.keys()].map((id) => ({ id, displayId: 1, displayLabel: 'Browser tab', isFullScreen: false, browser: true })) }
  },
  open(id: number, identify = false): boolean {
    if (typeof window === 'undefined') return false
    const existing = opened.get(id)
    if (existing && !existing.closed) { existing.focus(); return true }
    const url = new URL(window.location.href); url.search = ''; url.hash = ''; url.searchParams.set('out', String(id)); if (identify) url.searchParams.set('identify', '1')
    const popup = window.open(url.href, `worship-output-${id}`, 'popup=yes,width=1280,height=720')
    if (!popup) return false
    opened.set(id, popup)
    if (!this.getState(id)) {
      const source = [1, 2, ...this.list().map((item) => item.id)].map((value) => this.getState(value)).filter(Boolean).sort((a, b) => (b?.sentAt || 0) - (a?.sentAt || 0))[0]
      if (source?.state && source.state.slideTitle !== 'Idle') { const state = { ...source.state, role: id === 3 ? 'stage' : 'audience' }; if (id === 3) state.stage = source.state.stage || { currentText: source.state.slideTitle }; else { delete state.stage; delete state.stageLayout } this.setState(id, state) }
    }
    const ids = this.list().map((item) => item.id); try { storage()?.setItem(REGISTRY, JSON.stringify([...new Set([...ids, id])])) } catch { /* in-memory still works */ }
    return true
  },
  close(id: number) {
    const popup = opened.get(id); if (popup && !popup.closed) popup.close(); opened.delete(id)
    try { storage()?.setItem(REGISTRY, JSON.stringify(this.list().filter((item) => item.id !== id).map((item) => item.id))) } catch { /* optional */ }
  },
  clearRegistry() { try { storage()?.removeItem(REGISTRY) } catch { /* optional */ } },
}
