"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.presentationService = void 0;
const api = () => typeof window === 'undefined' ? undefined : window.worship?.presentations;
exports.presentationService = {
    async getHistoryStatus(projectId) {
        if (!api()?.getHistoryStatus)
            throw new Error('Project history is only available in the desktop app.');
        return api().getHistoryStatus(projectId);
    },
    async undoProject(projectId) {
        if (!api()?.undoProject)
            throw new Error('Project history is only available in the desktop app.');
        return api().undoProject(projectId);
    },
    async redoProject(projectId) {
        if (!api()?.redoProject)
            throw new Error('Project history is only available in the desktop app.');
        return api().redoProject(projectId);
    },
    async listProjects() {
        return api()?.listProjects ? api().listProjects() : [];
    },
    async createProject(name) {
        if (!api()?.createProject)
            throw new Error('Project storage is only available in the desktop app.');
        return api().createProject(name);
    },
    async getWorkspace(projectId) {
        if (!api()?.getWorkspace)
            throw new Error('Project storage is only available in the desktop app.');
        return api().getWorkspace(projectId);
    },
    async getAutomation(projectId) {
        if (!api()?.getAutomation)
            throw new Error('Automation storage is only available in the desktop app.');
        return api().getAutomation(projectId);
    },
    async saveAutomation(projectId, config) {
        if (!api()?.saveAutomation)
            throw new Error('Automation storage is only available in the desktop app.');
        return api().saveAutomation(projectId, config);
    },
    async getProjectTheme(projectId) {
        if (!api()?.getProjectTheme)
            throw new Error('Project theme storage is only available in the desktop app.');
        return api().getProjectTheme(projectId);
    },
    async saveProjectTheme(projectId, theme) {
        if (!api()?.saveProjectTheme)
            throw new Error('Project theme storage is only available in the desktop app.');
        return api().saveProjectTheme(projectId, theme);
    },
    async exportBundle(projectId) {
        if (!api()?.exportBundle)
            throw new Error('Project bundles are only available in the desktop app.');
        return api().exportBundle(projectId);
    },
    async exportText(projectId) {
        if (!api()?.exportText)
            throw new Error('Text project exports are only available in the desktop app.');
        return api().exportText(projectId);
    },
    async exportPdf(projectId) {
        if (!api()?.exportPdf)
            throw new Error('PDF project exports are only available in the desktop app.');
        return api().exportPdf(projectId);
    },
    async exportSlidesPdf(projectId) {
        if (!api()?.exportSlidesPdf)
            throw new Error('Slide PDF exports are only available in the desktop app.');
        return api().exportSlidesPdf(projectId);
    },
    async importBundle() {
        if (!api()?.importBundle)
            throw new Error('Project bundles are only available in the desktop app.');
        return api().importBundle();
    },
    async createPlaylist(projectId, name) {
        if (!api()?.createPlaylist)
            throw new Error('Project storage is only available in the desktop app.');
        return api().createPlaylist(projectId, name);
    },
    async createCue(args) {
        if (!api()?.createCue)
            throw new Error('Project storage is only available in the desktop app.');
        return api().createCue(args);
    },
    async updateCue(args) {
        if (!api()?.updateCue)
            throw new Error('Project storage is only available in the desktop app.');
        return api().updateCue(args);
    },
    async deleteCue(cueId) {
        if (!api()?.deleteCue)
            throw new Error('Project storage is only available in the desktop app.');
        return api().deleteCue(cueId);
    },
    async moveCues(playlistId, cueIds) {
        if (!api()?.moveCues)
            throw new Error('Project storage is only available in the desktop app.');
        return api().moveCues(playlistId, cueIds);
    },
    async getScene(slideId) {
        if (!api()?.getScene)
            throw new Error('Scene storage is only available in the desktop app.');
        return api().getScene(slideId);
    },
    async getSceneForCue(cueId) {
        if (!api()?.getSceneForCue)
            throw new Error('Scene storage is only available in the desktop app.');
        return api().getSceneForCue(cueId);
    },
    async listScenes(projectId) {
        if (!api()?.listScenes)
            throw new Error('Scene storage is only available in the desktop app.');
        return api().listScenes(projectId);
    },
    async saveScene(scene) {
        if (!api()?.saveScene)
            throw new Error('Scene storage is only available in the desktop app.');
        return api().saveScene(scene);
    },
    async saveSceneSet(scenes) {
        if (!api()?.saveSceneSet)
            throw new Error('Batch scene storage is only available in the desktop app.');
        return api().saveSceneSet(scenes);
    },
    async listTemplates(projectId) {
        if (!api()?.listTemplates)
            throw new Error('Template storage is only available in the desktop app.');
        return api().listTemplates(projectId);
    },
    async saveTemplate(projectId, name, scene) {
        if (!api()?.saveTemplate)
            throw new Error('Template storage is only available in the desktop app.');
        return api().saveTemplate(projectId, name, scene);
    },
    async listTemplateDependents(projectId, templateId) {
        if (!api()?.listTemplateDependents)
            throw new Error('Template dependency tracking is only available in the desktop app.');
        return api().listTemplateDependents(projectId, templateId);
    },
    async updateTemplate(projectId, templateId, scene, selectedSceneIds) {
        if (!api()?.updateTemplate)
            throw new Error('Template updates are only available in the desktop app.');
        return api().updateTemplate(projectId, templateId, scene, selectedSceneIds);
    },
    async listMacros(projectId) {
        if (!api()?.listMacros)
            throw new Error('Macro storage is only available in the desktop app.');
        return api().listMacros(projectId);
    },
    async saveMacro(macro) {
        if (!api()?.saveMacro)
            throw new Error('Macro storage is only available in the desktop app.');
        return api().saveMacro(macro);
    },
    async deleteMacro(projectId, macroId) {
        if (!api()?.deleteMacro)
            throw new Error('Macro storage is only available in the desktop app.');
        return api().deleteMacro(projectId, macroId);
    },
    async listTimers(projectId) {
        if (typeof window === 'undefined' || !window.worship?.timers?.list)
            throw new Error('Timer storage is only available in the desktop app.');
        return window.worship.timers.list(projectId);
    },
    async saveTimer(args) {
        if (typeof window === 'undefined' || !window.worship?.timers?.save)
            throw new Error('Timer storage is only available in the desktop app.');
        return window.worship.timers.save(args);
    },
    async deleteTimer(projectId, timerId) {
        if (typeof window === 'undefined' || !window.worship?.timers?.delete)
            throw new Error('Timer storage is only available in the desktop app.');
        return window.worship.timers.delete(projectId, timerId);
    },
    async startTimer(projectId, timerId) {
        if (typeof window === 'undefined' || !window.worship?.timers?.start)
            throw new Error('Timer storage is only available in the desktop app.');
        return window.worship.timers.start(projectId, timerId);
    },
    async stopTimers(projectId) {
        if (typeof window === 'undefined' || !window.worship?.timers?.stop)
            throw new Error('Timer storage is only available in the desktop app.');
        return window.worship.timers.stop(projectId);
    },
};
