type Access = { addEventListener?: (type: string, listener: (event: any) => void) => void; onstatechange?: ((event: any) => void) | null }
let access: Access | null = null
let pending: Promise<Access> | null = null
const stateListeners = new Set<(event: any) => void>()

export async function requestMidiAccess(): Promise<any> {
  const navigatorObject = (globalThis as any).navigator
  if (typeof navigatorObject?.requestMIDIAccess !== 'function') throw new Error('Web MIDI is unavailable in this app or system.')
  if (access) return access
  if (!pending) {
    pending = Promise.resolve(navigatorObject.requestMIDIAccess({ sysex: false })).then((value: Access) => {
      access = value
      const dispatch = (event: any) => stateListeners.forEach((listener) => listener(event))
      if (typeof value.addEventListener === 'function') value.addEventListener('statechange', dispatch)
      else value.onstatechange = dispatch
      return value
    }).finally(() => { pending = null })
  }
  return pending
}

export function subscribeMidiAccessState(listener: (event: any) => void): () => void {
  stateListeners.add(listener)
  return () => stateListeners.delete(listener)
}
