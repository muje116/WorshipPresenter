import {
  PresentationScene,
  PresentationSceneSummary,
  PresentationTemplate,
  ProjectWorkspace,
  SceneTransition,
  ShowCue,
  ShowMacro,
  ShowPlaylist,
  ShowProject,
  ShowTimer,
} from '../../../shared/presentation'

import { AutomationSchedule } from '../../../shared/automationSchedule'

declare const window: any

const api = () => typeof window === 'undefined' ? undefined : window.worship?.presentations

export const presentationService = {
  async getHistoryStatus(projectId: number): Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }> {
    if (!api()?.getHistoryStatus) throw new Error('Project history is only available in the desktop app.')
    return api().getHistoryStatus(projectId)
  },

  async undoProject(projectId: number): Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }> {
    if (!api()?.undoProject) throw new Error('Project history is only available in the desktop app.')
    return api().undoProject(projectId)
  },

  async redoProject(projectId: number): Promise<{ canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }> {
    if (!api()?.redoProject) throw new Error('Project history is only available in the desktop app.')
    return api().redoProject(projectId)
  },

  async listProjects(): Promise<ShowProject[]> {
    return api()?.listProjects ? api().listProjects() : []
  },

  async createProject(name: string): Promise<ShowProject> {
    if (!api()?.createProject) throw new Error('Project storage is only available in the desktop app.')
    return api().createProject(name)
  },

  async getWorkspace(projectId: number): Promise<ProjectWorkspace> {
    if (!api()?.getWorkspace) throw new Error('Project storage is only available in the desktop app.')
    return api().getWorkspace(projectId)
  },

  async getAutomation(projectId: number): Promise<AutomationSchedule> {
    if (!api()?.getAutomation) throw new Error('Automation storage is only available in the desktop app.')
    return api().getAutomation(projectId)
  },

  async saveAutomation(projectId: number, config: AutomationSchedule): Promise<AutomationSchedule> {
    if (!api()?.saveAutomation) throw new Error('Automation storage is only available in the desktop app.')
    return api().saveAutomation(projectId, config)
  },

  async getProjectTheme(projectId: number): Promise<Record<string, unknown>> {
    if (!api()?.getProjectTheme) throw new Error('Project theme storage is only available in the desktop app.')
    return api().getProjectTheme(projectId)
  },

  async saveProjectTheme(projectId: number, theme: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!api()?.saveProjectTheme) throw new Error('Project theme storage is only available in the desktop app.')
    return api().saveProjectTheme(projectId, theme)
  },

  async exportBundle(projectId: number): Promise<string | null> {
    if (!api()?.exportBundle) throw new Error('Project bundles are only available in the desktop app.')
    return api().exportBundle(projectId)
  },

  async exportText(projectId: number): Promise<string | null> {
    if (!api()?.exportText) throw new Error('Text project exports are only available in the desktop app.')
    return api().exportText(projectId)
  },

  async exportPdf(projectId: number): Promise<string | null> {
    if (!api()?.exportPdf) throw new Error('PDF project exports are only available in the desktop app.')
    return api().exportPdf(projectId)
  },

  async exportSlidesPdf(projectId: number): Promise<string | null> {
    if (!api()?.exportSlidesPdf) throw new Error('Slide PDF exports are only available in the desktop app.')
    return api().exportSlidesPdf(projectId)
  },

  async importBundle(): Promise<{ id: number; name: string } | null> {
    if (!api()?.importBundle) throw new Error('Project bundles are only available in the desktop app.')
    return api().importBundle()
  },

  async createPlaylist(projectId: number, name: string): Promise<ShowPlaylist> {
    if (!api()?.createPlaylist) throw new Error('Project storage is only available in the desktop app.')
    return api().createPlaylist(projectId, name)
  },

  async createCue(args: { playlistId: number; type: string; title: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string }): Promise<ShowCue> {
    if (!api()?.createCue) throw new Error('Project storage is only available in the desktop app.')
    return api().createCue(args)
  },

  async updateCue(args: { id: number; type?: string; title?: string; sourceId?: number | null; content?: Record<string, unknown>; notes?: string; transition?: SceneTransition | null; actions?: Array<Record<string, unknown>> }): Promise<void> {
    if (!api()?.updateCue) throw new Error('Project storage is only available in the desktop app.')
    return api().updateCue(args)
  },

  async deleteCue(cueId: number): Promise<void> {
    if (!api()?.deleteCue) throw new Error('Project storage is only available in the desktop app.')
    return api().deleteCue(cueId)
  },

  async moveCues(playlistId: number, cueIds: number[]): Promise<void> {
    if (!api()?.moveCues) throw new Error('Project storage is only available in the desktop app.')
    return api().moveCues(playlistId, cueIds)
  },

  async getScene(slideId: number): Promise<PresentationScene> {
    if (!api()?.getScene) throw new Error('Scene storage is only available in the desktop app.')
    return api().getScene(slideId)
  },

  async getSceneForCue(cueId: number): Promise<PresentationScene | null> {
    if (!api()?.getSceneForCue) throw new Error('Scene storage is only available in the desktop app.')
    return api().getSceneForCue(cueId)
  },

  async listScenes(projectId: number): Promise<PresentationSceneSummary[]> {
    if (!api()?.listScenes) throw new Error('Scene storage is only available in the desktop app.')
    return api().listScenes(projectId)
  },

  async saveScene(scene: PresentationScene): Promise<PresentationScene> {
    if (!api()?.saveScene) throw new Error('Scene storage is only available in the desktop app.')
    return api().saveScene(scene)
  },

  async saveSceneSet(scenes: PresentationScene[]): Promise<PresentationScene[]> {
    if (!api()?.saveSceneSet) throw new Error('Batch scene storage is only available in the desktop app.')
    return api().saveSceneSet(scenes)
  },

  async listTemplates(projectId: number): Promise<PresentationTemplate[]> {
    if (!api()?.listTemplates) throw new Error('Template storage is only available in the desktop app.')
    return api().listTemplates(projectId)
  },

  async saveTemplate(projectId: number, name: string, scene: PresentationScene): Promise<PresentationTemplate> {
    if (!api()?.saveTemplate) throw new Error('Template storage is only available in the desktop app.')
    return api().saveTemplate(projectId, name, scene)
  },

  async listTemplateDependents(projectId: number, templateId: number): Promise<PresentationSceneSummary[]> {
    if (!api()?.listTemplateDependents) throw new Error('Template dependency tracking is only available in the desktop app.')
    return api().listTemplateDependents(projectId, templateId)
  },

  async updateTemplate(projectId: number, templateId: number, scene: PresentationScene, selectedSceneIds: number[]): Promise<{ template: PresentationTemplate; updatedScenes: PresentationSceneSummary[] }> {
    if (!api()?.updateTemplate) throw new Error('Template updates are only available in the desktop app.')
    return api().updateTemplate(projectId, templateId, scene, selectedSceneIds)
  },

  async listMacros(projectId: number): Promise<ShowMacro[]> {
    if (!api()?.listMacros) throw new Error('Macro storage is only available in the desktop app.')
    return api().listMacros(projectId)
  },

  async saveMacro(macro: { projectId: number; id?: number; name: string; actions: Array<Record<string, unknown>> }): Promise<ShowMacro> {
    if (!api()?.saveMacro) throw new Error('Macro storage is only available in the desktop app.')
    return api().saveMacro(macro)
  },

  async deleteMacro(projectId: number, macroId: number): Promise<void> {
    if (!api()?.deleteMacro) throw new Error('Macro storage is only available in the desktop app.')
    return api().deleteMacro(projectId, macroId)
  },

  async listTimers(projectId: number): Promise<ShowTimer[]> {
    if (typeof window === 'undefined' || !window.worship?.timers?.list) throw new Error('Timer storage is only available in the desktop app.')
    return window.worship.timers.list(projectId)
  },

  async saveTimer(args: { projectId: number; id?: number; name: string; mode: 'countdown' | 'elapsed'; durationSeconds: number }): Promise<ShowTimer> {
    if (typeof window === 'undefined' || !window.worship?.timers?.save) throw new Error('Timer storage is only available in the desktop app.')
    return window.worship.timers.save(args)
  },

  async deleteTimer(projectId: number, timerId: number): Promise<void> {
    if (typeof window === 'undefined' || !window.worship?.timers?.delete) throw new Error('Timer storage is only available in the desktop app.')
    return window.worship.timers.delete(projectId, timerId)
  },

  async startTimer(projectId: number, timerId: number): Promise<ShowTimer> {
    if (typeof window === 'undefined' || !window.worship?.timers?.start) throw new Error('Timer storage is only available in the desktop app.')
    return window.worship.timers.start(projectId, timerId)
  },

  async stopTimers(projectId: number): Promise<void> {
    if (typeof window === 'undefined' || !window.worship?.timers?.stop) throw new Error('Timer storage is only available in the desktop app.')
    return window.worship.timers.stop(projectId)
  },

}
