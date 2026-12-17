import React, { useState } from 'react'
import { AppIcon } from './ui'
import { RichTextEditor } from './RichText'
import { PresentationBackground, SceneRenderer } from './OutputView'
import { createGeneratedTextScene } from '../../../shared/presentationScenes'
import type { PresentationScene } from '../../../shared/presentation'
import { presentationAssetUrl, presentationMediaType } from '../../../shared/presentation'

declare const window: any

const SECTION_TYPES = [
  'Intro', 'Verse', 'Chorus', 'Bridge', 'Pre-Chorus',
  'Post-Chorus', 'Tag', 'Outro', 'Interlude', 'Instrumental',
]

type Section = { id: number; type: string; text: string }
type Song = { id: number; title: string; artist?: string; sections: Section[] }
type MediaAsset = { id: number; path: string; type: string; name?: string }
type Theme = {
  bg: string; color: string; backgroundImage?: string; backgroundType?: 'image' | 'video'; fontSize: number
  opacity?: number; blur?: number; gradient?: string; fontFamily?: string
  fontWeight?: number; textAlign?: 'left' | 'center' | 'right'
  fitToCanvas?: boolean
  verticalAlign?: 'top' | 'center' | 'bottom'
  textBoxWidth?: number; textBoxHeight?: number; textBoxX?: number; textBoxY?: number
}

type Props = {
  songs: Song[]
  songSearchQuery: string
  onSongSearchChange: (query: string) => void
  onSelectSong: (id: number) => void
  onAddSong: () => void
  previewText: string
  liveScene: PresentationScene | null
  liveSlide: string
  selectedSong: Song | undefined
  selectedSectionId: number | null
  currentSlide: string
  theme: Theme
  editorText: string
  editorType: string
  showChords: boolean
  transposeSteps: number
  undoStack: string[]
  redoStack: string[]
  songTitleDraft: string
  gradientStart: string
  gradientEnd: string
  bgManagerTab: 'media' | 'gradient' | 'color'
  editorDragIndex: number | null
  paneSizes: { editorLeft: number; editorRight: number }
  mediaAssets: MediaAsset[]
  onEditorTextChange: (text: string) => void
  onEditorTypeChange: (type: string) => void
  onSongTitleDraftChange: (title: string) => void
  onCommitSongTitle: () => void
  onPickSection: (sectionId: number, live?: boolean) => void
  onAddSection: () => void
  onDeleteSection: (sectionId: number) => void
  onMoveSongSection: (from: number, to: number) => void
  onSetEditorDragIndex: (idx: number | null) => void
  onSetTransposeSteps: (fn: (prev: number) => number) => void
  onSetShowChords: (fn: (prev: boolean) => boolean) => void
  onSetTheme: (t: Theme) => void
  onSetBgManagerTab: (tab: 'media' | 'gradient' | 'color') => void
  onSetGradientStart: (c: string) => void
  onSetGradientEnd: (c: string) => void
  onPickBackground: (asset: MediaAsset) => void
  onAddBackground: () => void | Promise<void>
  onSaveSectionEdits: () => void
  onGoLive: () => void
  onSaveTemplate: () => void
  onUndo: () => void
  onRedo: () => void
  stripChordMarkup: (text: string) => string
  onNotify: (title: string, detail?: string, tone?: 'info' | 'success' | 'warn') => void
  isOnAir?: boolean
  onApplyToCurrentServiceItem?: () => void
}

export const EditorWorkspace: React.FC<Props> = ({
  songs,
  songSearchQuery,
  onSongSearchChange,
  onSelectSong,
  onAddSong,
  previewText,
  liveScene,
  liveSlide,
  selectedSong,
  selectedSectionId,
  currentSlide,
  theme,
  editorText,
  editorType,
  showChords,
  transposeSteps,
  undoStack,
  redoStack,
  songTitleDraft,
  gradientStart,
  gradientEnd,
  bgManagerTab,
  editorDragIndex,
  paneSizes,
  mediaAssets,
  onEditorTextChange,
  onEditorTypeChange,
  onSongTitleDraftChange,
  onCommitSongTitle,
  onPickSection,
  onAddSection,
  onDeleteSection,
  onMoveSongSection,
  onSetEditorDragIndex,
  onSetTransposeSteps,
  onSetShowChords,
  onSetTheme,
  onSetBgManagerTab,
  onSetGradientStart,
  onSetGradientEnd,
  onPickBackground,
  onAddBackground,
  onSaveSectionEdits,
  onGoLive,
  onSaveTemplate,
  onUndo,
  onRedo,
  stripChordMarkup,
  onNotify,
  isOnAir = false,
  onApplyToCurrentServiceItem,
}) => {
  const [inspectorTab, setInspectorTab] = useState<'content' | 'background' | 'text' | null>('content')
  const [sequenceOpen, setSequenceOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const backgroundAssets = mediaAssets.filter((asset) => (asset.type === 'image' || asset.type === 'video') && asset.path)
  const toFileUrl = (value: string) => presentationAssetUrl(value)

  return (
    <div
      className={`workspace-grid workspace-editor ${!sequenceOpen ? 'sequence-collapsed' : ''} ${!inspectorOpen ? 'inspector-collapsed' : ''}`}
      style={{ '--editor-left': `${paneSizes.editorLeft}px`, '--editor-right': `${paneSizes.editorRight}px` } as React.CSSProperties}
    >
      {/* Slide Sequence panel */}
      <aside className="panel sequence-panel">
        <button className="panel-collapse" aria-expanded={sequenceOpen} onClick={() => setSequenceOpen(!sequenceOpen)}>{sequenceOpen ? 'Collapse song navigation' : 'Show songs'}</button>
        {sequenceOpen && <>
        <details className="editor-song-browser" open>
          <summary>Song library ({songs.length})</summary>
          <input className="input" aria-label="Search songs in editor" placeholder="Search songs or lyrics" value={songSearchQuery} onChange={(event) => onSongSearchChange(event.target.value)} />
          <button className="soft-button" onClick={onAddSong}>Add song</button>
          <div className="editor-song-list" aria-label="Songs">
            {songs.map((song) => <button key={song.id} className={selectedSong?.id === song.id ? 'active' : ''} aria-pressed={selectedSong?.id === song.id} onClick={() => onSelectSong(song.id)}><strong>{song.title}</strong>{song.artist && <small>{song.artist}</small>}</button>)}
            {!songs.length && <p>No matching songs.</p>}
          </div>
        </details>
        <div className="panel-header editor-sequence-header">
          <div><span className="panel-eyebrow">ARRANGEMENT</span><h2>Slide Sequence</h2></div>
          <button className="text-button" onClick={onAddSection}><AppIcon name="plus" size={13} /> Add</button>
        </div>
        <div className="sequence-list">
          {(selectedSong?.sections || []).map((section, index) => (
            <div
              key={section.id}
              role="button"
              tabIndex={0}
              draggable
              onDragStart={() => onSetEditorDragIndex(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (editorDragIndex == null || editorDragIndex === index) return
                onMoveSongSection(editorDragIndex, index)
                onSetEditorDragIndex(null)
                onNotify('Section order updated', 'Slide sequence reordered', 'info')
              }}
              className={`sequence-item ${selectedSectionId === section.id ? 'active' : ''}`}
              onClick={() => onPickSection(section.id)}
              onDoubleClick={() => onPickSection(section.id, true)}
              onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onPickSection(section.id) } }}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <div>
                <strong>{section.type}</strong>
                <small>{stripChordMarkup(section.text).slice(0, 84) || 'Empty section'}</small>
              </div>
               <button
                 className="seq-delete-btn"
                title="Delete section"
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onDeleteSection(section.id)
                }}
              >
                 <AppIcon name="trash" size={13} />
               </button>
            </div>
          ))}
        </div>
        </>}
      </aside>

      {/* Stage preview */}
      <section className="panel stage-panel">
        <div className="panel-header">
          <input
            className="input"
            style={{ maxWidth: 360 }}
            value={songTitleDraft}
            onChange={(event) => onSongTitleDraftChange(event.target.value)}
            onBlur={onCommitSongTitle}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onCommitSongTitle() } }}
            placeholder="Song title"
          />
          <div className="toolbar-inline">
            <button className="soft-button" onClick={() => onSetTransposeSteps((v) => v - 1)}>♭ Flat</button>
            <button className="soft-button" onClick={() => onSetTransposeSteps(() => 0)}>Reset</button>
            <button className="soft-button" onClick={() => onSetTransposeSteps((v) => v + 1)}>♯ Sharp</button>
            <button className="soft-button" onClick={() => onSetShowChords((v) => !v)}>
              <AppIcon name="type" size={13} /> {showChords ? 'Hide Chords' : 'Show Chords'}
            </button>
          </div>
        </div>
        <div className="stage-canvas" style={{ position: 'relative', color: theme.color, background: theme.bg }}>
          <div className="song-preview-scene" aria-label="Song slide preview"><SceneRenderer scene={createGeneratedTextScene({ projectId: 0, cueId: 0, title: selectedSong?.title || 'Song preview', text: previewText || 'Select a section', theme: theme as unknown as Record<string, unknown>, order: 1, kind: 'song', slideIndex: 1 })} /></div>
          <span className="live-pill stage">Preview</span>
        </div>
        <div className="editor-live-monitor">
          <strong>Live output {isOnAir ? '· On air' : '· Standby'}</strong>
          <div className="editor-live-canvas" aria-label="Live output monitor">
            {isOnAir && (liveScene || liveSlide) ? <SceneRenderer scene={liveScene || createGeneratedTextScene({ projectId: 0, cueId: 0, title: 'Live output', text: liveSlide, theme: theme as unknown as Record<string, unknown>, order: 1, kind: 'song', slideIndex: 1 })} /> : <span>Standby</span>}
          </div>
        </div>
        <div className="stage-toolbar">
          <span className="stage-label">
            Tt {selectedSong?.sections.find((s) => s.id === selectedSectionId)?.type || 'VERSE'}{' '}
            {selectedSectionId
              ? (selectedSong?.sections.findIndex((s) => s.id === selectedSectionId) ?? 0) + 1
              : 1}
          </span>
          <span className="toolbar-divider" />
          <button className="undo-redo-btn" onClick={onUndo} disabled={undoStack.length === 0} title="Undo">↩</button>
          <button className="undo-redo-btn" onClick={onRedo} disabled={redoStack.length === 0} title="Redo">↪</button>
        </div>
      </section>

      {/* Inspector panel */}
      <aside className="panel inspector-panel">
        <button className="panel-collapse" aria-expanded={inspectorOpen} onClick={() => setInspectorOpen(!inspectorOpen)}>{inspectorOpen ? 'Collapse inspector' : 'Show inspector'}</button>
        {inspectorOpen && <>
        <div className="panel-header"><div><span className="panel-eyebrow">INSPECTOR</span><h2>Editor</h2></div><AppIcon name="settings" size={16} /></div>
        <div className="inspector-content">
          <div className="editor-inspector-tabs" role="tablist" aria-label="Song editor inspector">
            {([['content', 'Content'], ['background', 'Background & Style'], ['text', 'Text & Position']] as const).map(([key, label]) => <button key={key} role="tab" aria-selected={inspectorTab === key} className={inspectorTab === key ? 'active' : ''} onClick={() => setInspectorTab(inspectorTab === key ? null : key)}>{label}</button>)}
          </div>
          {inspectorTab === 'content' && <div className="editor-inspector-section" role="tabpanel">
          <label>Section Type</label>
          <select className="input" value={editorType} onChange={(event) => onEditorTypeChange(event.target.value)}>
            {SECTION_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>

          <label>Section Text</label>
          <RichTextEditor
            value={editorText}
            onChange={onEditorTextChange}
            placeholder="Type lyrics, then format them for the screen..."
            aria-label="Section rich text"
          />

          </div>}
          {inspectorTab === 'background' && <div className="editor-inspector-section" role="tabpanel">
              <div className="bg-tab-group">
                <button className={`bg-tab ${bgManagerTab === 'media' ? 'active' : ''}`} onClick={() => onSetBgManagerTab('media')}><AppIcon name="media" size={13} /> Media</button>
                <button className={`bg-tab ${bgManagerTab === 'gradient' ? 'active' : ''}`} onClick={() => onSetBgManagerTab('gradient')}><AppIcon name="spark" size={13} /> Gradient</button>
                <button className={`bg-tab ${bgManagerTab === 'color' ? 'active' : ''}`} onClick={() => onSetBgManagerTab('color')}><AppIcon name="palette" size={13} /> Color</button>
              </div>

              {bgManagerTab === 'media' && (
                <>
                  <label>Active Media</label>
                  <div className="active-media-preview">
                    {theme.backgroundImage ? (
                      <PresentationBackground source={theme.backgroundImage} type={theme.backgroundType} />
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                        No media selected
                      </div>
                    )}
                  </div>
                  <label>Background image or video path</label>
                  <input
                    className="input"
                    value={theme.backgroundImage?.startsWith('data:') ? 'Imported browser media' : theme.backgroundImage || ''}
                    readOnly={theme.backgroundImage?.startsWith('data:')}
                    onChange={(event) => onSetTheme({ ...theme, backgroundImage: event.target.value, backgroundType: presentationMediaType(event.target.value), gradient: '' })}
                    placeholder="Choose a file, paste a path, or enter an HTTPS URL"
                  />
                  <label className="background-picker-label">
                    <span>Quick Picker</span>
                    <small>{backgroundAssets.length} asset{backgroundAssets.length === 1 ? '' : 's'}</small>
                  </label>
                  <div className="quick-picker-grid">
                    {backgroundAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        className={`quick-picker-item ${!theme.gradient && theme.backgroundImage === asset.path ? 'active' : ''}`}
                        onClick={() => onPickBackground(asset)}
                        title={`Use ${asset.name || 'background'}`}
                      >
                        {asset.type === 'video' ? <video src={toFileUrl(asset.path)} muted playsInline preload="metadata" /> : <img src={toFileUrl(asset.path)} alt={asset.name || 'Background'} />}
                        <span>{asset.name || 'Background'}</span>
                      </button>
                    ))}
                    <button className="quick-picker-add" type="button" onClick={onAddBackground} aria-label="Add background" title="Add image or video background">+</button>
                  </div>
                  {!backgroundAssets.length && (
                    <div className="background-picker-empty">No backgrounds yet. Add an image or video here, or import it from Media.</div>
                  )}
                </>
              )}

              {bgManagerTab === 'gradient' && (
                <>
                  <label>Gradient Colors</label>
                  <div className="gradient-picker-row">
                    <input
                      type="color"
                      value={gradientStart}
                      onChange={(e) => {
                        onSetGradientStart(e.target.value)
                        onSetTheme({ ...theme, gradient: `linear-gradient(135deg, ${e.target.value}, ${gradientEnd})`, backgroundImage: '' })
                      }}
                    />
                    <div className="gradient-preview" style={{ background: `linear-gradient(135deg, ${gradientStart}, ${gradientEnd})` }} />
                    <input
                      type="color"
                      value={gradientEnd}
                      onChange={(e) => {
                        onSetGradientEnd(e.target.value)
                        onSetTheme({ ...theme, gradient: `linear-gradient(135deg, ${gradientStart}, ${e.target.value})`, backgroundImage: '' })
                      }}
                    />
                  </div>
                </>
              )}

              {bgManagerTab === 'color' && (
                <>
                  <label>Background Color</label>
                  <input
                    type="color"
                    value={theme.bg}
                    onChange={(event) => onSetTheme({ ...theme, bg: event.target.value, gradient: '', backgroundImage: '' })}
                  />
                </>
              )}

              <div className="slider-row">
                <div className="slider-label"><span>Opacity</span><span>{theme.opacity ?? 100}%</span></div>
                <input type="range" min={0} max={100} value={theme.opacity ?? 100}
                  onChange={(e) => onSetTheme({ ...theme, opacity: Number(e.target.value) })} />
              </div>
              <div className="slider-row">
                <div className="slider-label"><span>Blur</span><span>{theme.blur ?? 0}px</span></div>
                <input type="range" min={0} max={20} value={theme.blur ?? 0}
                  onChange={(e) => onSetTheme({ ...theme, blur: Number(e.target.value) })} />
              </div>

          </div>}
          {inspectorTab === 'text' && <div className="editor-inspector-section" role="tabpanel">
              <label>Font Size ({theme.fontSize}px)</label>
              <label><input type="checkbox" checked={theme.fitToCanvas !== false} onChange={(event) => onSetTheme({ ...theme, fitToCanvas: event.target.checked })} /> Fit text to canvas</label>
              <input type="range" min={24} max={96} value={theme.fontSize}
                onChange={(event) => onSetTheme({ ...theme, fontSize: Number(event.target.value) })} />

              <label>Content Width ({theme.textBoxWidth ?? 90}%)</label>
              <input type="range" aria-label="Content Width" min={40} max={100} value={theme.textBoxWidth ?? 90}
                onChange={(event) => onSetTheme({ ...theme, textBoxWidth: Number(event.target.value) })} />

              <label>Content Height ({theme.textBoxHeight ?? 70}%)</label>
              <input type="range" aria-label="Content Height" min={25} max={100} value={theme.textBoxHeight ?? 70}
                onChange={(event) => onSetTheme({ ...theme, textBoxHeight: Number(event.target.value) })} />

              <label>Font Family</label>
              <select className="input" aria-label="Font Family" value={theme.fontFamily || 'Manrope'}
                onChange={(event) => onSetTheme({ ...theme, fontFamily: event.target.value })}>
                {['Manrope', 'Inter', 'Segoe UI', 'Arial', 'Georgia', 'Times New Roman', 'Verdana'].map((font) => <option key={font}>{font}</option>)}
              </select>

              <label>Font Weight ({theme.fontWeight || 700})</label>
              <input type="range" min={300} max={900} step={100} value={theme.fontWeight || 700}
                onChange={(event) => onSetTheme({ ...theme, fontWeight: Number(event.target.value) })} />

              <label>Text Alignment</label>
              <select className="input" aria-label="Text Alignment" value={theme.textAlign || 'center'}
                onChange={(event) => onSetTheme({ ...theme, textAlign: event.target.value as 'left' | 'center' | 'right' })}>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>

              <label>Vertical Position</label>
              <select className="input" aria-label="Vertical Position" value={theme.verticalAlign || 'center'}
                onChange={(event) => onSetTheme({ ...theme, verticalAlign: event.target.value as 'top' | 'center' | 'bottom', textBoxY: undefined })}>
                <option value="top">Top Half</option>
                <option value="center">Center</option>
                <option value="bottom">Bottom Half</option>
              </select>

              <div className="editor-position-grid">
                <label>Horizontal offset ({theme.textBoxX ?? 'auto'}%)<input aria-label="Horizontal offset" type="range" min={0} max={100 - (theme.textBoxWidth ?? 90)} value={theme.textBoxX ?? (100 - (theme.textBoxWidth ?? 90)) / 2} onChange={(event) => onSetTheme({ ...theme, textBoxX: Number(event.target.value) })} /></label>
                <label>Vertical offset ({theme.textBoxY ?? 'auto'}%)<input aria-label="Vertical offset" type="range" min={0} max={100 - (theme.textBoxHeight ?? 70)} value={theme.textBoxY ?? (theme.verticalAlign === 'top' ? 6 : theme.verticalAlign === 'bottom' ? 94 - (theme.textBoxHeight ?? 70) : (100 - (theme.textBoxHeight ?? 70)) / 2)} onChange={(event) => onSetTheme({ ...theme, textBoxY: Number(event.target.value) })} /></label>
              </div>
              <button className="text-button" onClick={() => onSetTheme({ ...theme, textBoxX: undefined, textBoxY: undefined })}>Reset offsets</button>
              <label>Text Color</label>
              <input type="color" value={theme.color}
                onChange={(event) => onSetTheme({ ...theme, color: event.target.value })} />
          </div>}

          <div className="button-row">
            <button className="soft-button full" onClick={onSaveSectionEdits}><AppIcon name="save" size={14} /> Save Section</button>
            <button className="live-button full" onClick={onGoLive}><AppIcon name="send" size={14} /> Send Live</button>
            {onApplyToCurrentServiceItem && (
              <button className="soft-button full" onClick={onApplyToCurrentServiceItem}>
                <AppIcon name="sync" size={14} /> Apply to Service Item
              </button>
            )}
            <button className="template-button" onClick={onSaveTemplate}><AppIcon name="palette" size={14} /> Save as Template</button>
          </div>
        </div>
        </>}
      </aside>
    </div>
  )
}
