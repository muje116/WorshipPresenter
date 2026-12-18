import React from 'react'
import { createRoot } from 'react-dom/client'
import { PresentationElement, PresentationScene, ProjectWorkspace } from '../../shared/presentation'
import { presentationService } from './services/presentations'
import { SceneRenderer } from './components/OutputView'
import './styles.css'
import './print.css'

declare const window: any

const MAX_PRINT_SLIDES = 200
const MAX_PRINT_SCENE_BYTES = 100 * 1024 * 1024

function mediaFilename(element: PresentationElement): string {
  const source = String(element.content.src || element.content.mediaPath || '')
  return source.replace(/\\/g, '/').split('/').pop() || element.type.toUpperCase()
}

function printScene(scene: PresentationScene): PresentationScene {
  return {
    ...scene,
    transition: undefined,
    layers: scene.layers.map((layer) => ({
      ...layer,
      elements: layer.elements.map((element): PresentationElement => {
        if (element.type !== 'video' && element.type !== 'audio') return element
        const poster = String(element.content.poster || element.content.thumbnail || '')
        if (element.type === 'video' && poster) {
          return { ...element, type: 'image', content: { ...element.content, src: poster } }
        }
        return {
          ...element,
          type: 'text',
          content: {
            text: `[${element.type.toUpperCase()}: ${mediaFilename(element)}]`,
            fontSize: 28,
            color: '#ffffff',
            fontFamily: 'Arial, sans-serif',
            fontWeight: 700,
            align: 'center',
          },
        }
      }),
    })),
  }
}

const PrintProject: React.FC = () => {
  const [slides, setSlides] = React.useState<PresentationScene[]>([])
  const [error, setError] = React.useState('')
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const projectId = Number(new URLSearchParams(window.location.search).get('project'))
        if (!Number.isSafeInteger(projectId) || projectId < 1) throw new Error('Project id is invalid.')
        const [workspace, summaries] = await Promise.all([
          presentationService.getWorkspace(projectId),
          presentationService.listScenes(projectId),
        ])
        if (!summaries.length) throw new Error('This project has no saved slides to export.')
        if (summaries.length > MAX_PRINT_SLIDES) throw new Error(`Slide PDF export is limited to ${MAX_PRINT_SLIDES} saved slides per project.`)

        const cueOrder = new Map<number, number>()
        let cueIndex = 0
        for (const playlist of workspace.playlists) for (const cue of playlist.cues) cueOrder.set(cue.id, cueIndex++)
        const ordered = [...summaries].sort((left, right) => {
          const leftCue = left.cueId == null ? Number.MAX_SAFE_INTEGER : cueOrder.get(left.cueId) ?? Number.MAX_SAFE_INTEGER - 1
          const rightCue = right.cueId == null ? Number.MAX_SAFE_INTEGER : cueOrder.get(right.cueId) ?? Number.MAX_SAFE_INTEGER - 1
          return leftCue - rightCue || (left.order ?? left.id) - (right.order ?? right.id) || left.id - right.id
        })
        const loaded: PresentationScene[] = []
        let sceneBytes = 0
        for (let offset = 0; offset < ordered.length; offset += 20) {
          const chunk = await Promise.all(ordered.slice(offset, offset + 20).map((summary) => presentationService.getScene(summary.id)))
          if (cancelled) return
          for (const scene of chunk) {
            sceneBytes += new TextEncoder().encode(JSON.stringify(scene)).byteLength
            if (sceneBytes > MAX_PRINT_SCENE_BYTES) throw new Error('Slide PDF data exceeds the 100 MB limit.')
            loaded.push(printScene(scene))
          }
        }
        if (cancelled) return
        document.title = `${workspace.project.name} · Slides`
        setSlides(loaded)
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : String(loadError))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [])

  React.useEffect(() => {
    if (loading) return
    if (error) { document.body.dataset.exportError = error; document.body.dataset.exportStatus = 'error'; return }
    document.body.dataset.exportStatus = 'loading'
    const started = Date.now()
    const check = () => {
      const lutPending = Array.from(document.querySelectorAll('[data-lut-status]')).some((element) => element.getAttribute('data-lut-status') === 'idle')
      const imagesPending = Array.from(document.images).some((image) => image.getAttribute('src') && !image.complete)
      if ((!lutPending && !imagesPending) || Date.now() - started >= 15000) { clearInterval(timer); document.body.dataset.exportStatus = 'ready' }
    }
    const timer = window.setInterval(check, 100)
    check()
    return () => window.clearInterval(timer)
  }, [loading, error, slides.length])

  if (loading) return <div className="print-export-status">Preparing slides for PDF…</div>
  if (error) return <div className="print-export-status print-export-error">{error}</div>
  return <main className="print-document" aria-label="Slide PDF pages">
    {slides.map((scene, index) => <article key={scene.id ?? `slide-${index}`} className="print-slide" aria-label={`Slide ${index + 1}: ${scene.title}`}>
      <SceneRenderer scene={scene} />
    </article>)}
  </main>
}

document.body.dataset.exportStatus = 'loading'
const mountPoint = document.getElementById('root')
if (mountPoint) createRoot(mountPoint).render(<PrintProject />)
