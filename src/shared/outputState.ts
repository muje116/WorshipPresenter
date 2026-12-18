export function standbyOutputState(previous: Record<string, any> = {}, role?: string): Record<string, any> {
  return {
    slideTitle: 'Idle',
    mode: 'standby',
    ...(role || previous.role ? { role: previous.role || role } : {}),
    ...(previous.look ? { look: previous.look } : {}),
    ...(previous.geometry ? { geometry: previous.geometry } : {}),
    ...(previous.stageLayout ? { stageLayout: previous.stageLayout } : {}),
  }
}
