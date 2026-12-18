export type RemoteWorkspace = {
  projectId: number | null
  projectName: string
  activePlaylistId: number | null
  previewCueId: number | null
  liveCueId: number | null
  playlists: Array<{ id: number; name: string; cues: Array<{ id: number; title: string; type: string }> }>
}

export type RemoteSelection = { activePlaylistId?: number | null; previewCueId?: number | null; liveCueId?: number | null }

export const EMPTY_REMOTE_WORKSPACE: RemoteWorkspace = { projectId: null, projectName: '', activePlaylistId: null, previewCueId: null, liveCueId: null, playlists: [] }

export function remoteWorkspace(projectId: number | null, projectName: string, playlists: Array<{ id: number; name: string; cues: Array<{ id: number; title: string; type: string }> }>, selection: RemoteSelection = {}): RemoteWorkspace {
  return {
    projectId, projectName, activePlaylistId: selection.activePlaylistId ?? null, previewCueId: selection.previewCueId ?? null, liveCueId: selection.liveCueId ?? null,
    playlists: playlists.map((playlist) => ({ id: playlist.id, name: playlist.name, cues: playlist.cues.map((cue) => ({ id: cue.id, title: cue.title, type: cue.type })) })),
  }
}
