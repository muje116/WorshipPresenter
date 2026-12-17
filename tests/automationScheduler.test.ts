/** @jest-environment jsdom */
import { getAutomationRuntime, saveAutomationSchedule, setAutomationProject, setAutomationRunner, setAutomationTimecode, startAutomationTimeline, stopAutomationTimeline, toggleAutomationTimeline } from '../src/renderer/app/services/automationScheduler'

beforeEach(async () => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-12-16T10:00:00Z')); localStorage.clear(); delete (window as any).worship; await setAutomationProject(null) })
afterEach(async () => { await setAutomationProject(null); jest.useRealTimers() })
const flush = async () => { for (let index = 0; index < 12; index++) await Promise.resolve() }

test('calendar fires once, marks overdue as missed, persists and restores project state', async () => {
  const runner = jest.fn().mockResolvedValue(undefined); setAutomationRunner(runner)
  await setAutomationProject(1)
  const at = new Date(Date.now() - 10_000).toISOString(), old = new Date(Date.now() - 120_000).toISOString()
  await saveAutomationSchedule({ calendar: [{ id: 'due', name: 'Due', at, macroId: 1, enabled: true }, { id: 'old', name: 'Old', at: old, macroId: 2, enabled: true }], timelines: [] })
  jest.advanceTimersByTime(250); await flush()
  expect(runner).toHaveBeenCalledTimes(1); expect(runner).toHaveBeenCalledWith(1)
  expect(getAutomationRuntime().config.calendar.map((event) => event.status)).toEqual(['fired', 'missed'])
  jest.advanceTimersByTime(1000); await flush(); expect(runner).toHaveBeenCalledTimes(1)
  await setAutomationProject(2); expect(getAutomationRuntime().config.calendar).toEqual([])
  await setAutomationProject(1); expect(getAutomationRuntime().config.calendar.map((event) => event.status)).toEqual(['fired', 'missed'])
})

test('timelines run ordered events, pause, resume, stop and cancel queued actions', async () => {
  const calls: number[] = []; let release: (() => void) | undefined
  setAutomationRunner(async (macroId) => { calls.push(macroId); if (macroId === 1) await new Promise<void>((resolve) => { release = resolve }) })
  await setAutomationProject(1)
  const timeline = { id: 'show', name: 'Show', events: [{ id: 'first', atSeconds: 0, macroId: 1 }, { id: 'second', atSeconds: 0, macroId: 2 }, { id: 'third', atSeconds: 2, macroId: 3 }] }
  await saveAutomationSchedule({ calendar: [], timelines: [timeline] })
  startAutomationTimeline(timeline); await flush(); expect(calls).toEqual([1]); expect(getAutomationRuntime().running?.fired).toEqual(['first', 'second'])
  release?.(); await flush(); expect(calls).toEqual([1, 2])
  toggleAutomationTimeline(); expect(getAutomationRuntime().running?.paused).toBe(true)
  jest.advanceTimersByTime(5000); await flush(); expect(calls).toEqual([1, 2])
  toggleAutomationTimeline(); jest.advanceTimersByTime(2000); await flush(); expect(calls).toEqual([1, 2, 3]); expect(getAutomationRuntime().running).toBeNull()
  startAutomationTimeline(timeline); await flush(); expect(calls).toEqual([1, 2, 3, 1]); stopAutomationTimeline(); release?.(); await flush(); expect(calls).toEqual([1, 2, 3, 1])
})

test('reports macro failures, guards empty projects and ignores stale project loads', async () => {
  expect(() => startAutomationTimeline({ id: 'empty', name: 'Empty', events: [] })).toThrow('desktop project')
  await expect(saveAutomationSchedule({ calendar: [], timelines: [] })).rejects.toThrow('desktop project')
  let resolveOld: ((config: any) => void) | undefined
  ;(window as any).worship = { presentations: { getAutomation: (id: number) => id === 1 ? new Promise((resolve) => { resolveOld = resolve }) : Promise.resolve({ calendar: [], timelines: [] }) } }
  const old = setAutomationProject(1); await setAutomationProject(2); resolveOld?.({ calendar: [{ id: 'old', name: 'Old', at: new Date().toISOString(), macroId: 1 }], timelines: [] }); await old
  expect(getAutomationRuntime().config.calendar).toEqual([])
  delete (window as any).worship
  await setAutomationProject(3); setAutomationRunner(async () => { throw new Error('Disconnected') })
  await saveAutomationSchedule({ calendar: [{ id: 'fail', name: 'Failure', at: new Date(Date.now() - 1000).toISOString(), macroId: 1, enabled: true }], timelines: [] })
  jest.advanceTimersByTime(250); await flush(); expect(getAutomationRuntime().message).toMatch('Disconnected')
})


test('MIDI timecode auto-starts once and synchronizes a matching timeline', async () => {
  const runner = jest.fn().mockResolvedValue(undefined); setAutomationRunner(runner)
  await setAutomationProject(1)
  await saveAutomationSchedule({ calendar: [], timelines: [{ id: 'tc', name: 'Timecode', timecodeStart: '00:00:10:00', timecodeRate: 30, events: [{ id: 'first', atSeconds: 0, macroId: 1 }, { id: 'second', atSeconds: 2, macroId: 2 }] }] })
  setAutomationTimecode({ hours: 0, minutes: 0, seconds: 10, frames: 0, rate: 30 }); await flush(); expect(runner).toHaveBeenCalledWith(1)
  setAutomationTimecode({ hours: 0, minutes: 0, seconds: 12, frames: 0, rate: 30 }); await flush(); expect(runner).toHaveBeenCalledWith(2); expect(getAutomationRuntime().running).toBeNull()
  setAutomationTimecode({ hours: 0, minutes: 0, seconds: 10, frames: 0, rate: 30 }); await flush(); expect(runner).toHaveBeenCalledTimes(3); expect(getAutomationRuntime().running).not.toBeNull()
  setAutomationTimecode({ hours: 0, minutes: 0, seconds: 12, frames: 0, rate: 30 }); await flush(); expect(runner).toHaveBeenCalledTimes(4)
})
