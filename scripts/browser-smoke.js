const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { fileURLToPath, pathToFileURL } = require('node:url')
const { chromium } = require('@playwright/test')

const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4173'
let server, audioDir
const reachable = async () => { try { return (await fetch(url)).ok } catch { return false } }
function fakeAudioFile() {
  audioDir = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-smoke-audio-'))
  const file = path.join(audioDir, 'input.wav'), rate = 48000, samples = rate, data = Buffer.alloc(44 + samples * 2)
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples * 2, 40)
  for (let index = 0; index < samples; index++) data.writeInt16LE(Math.round(Math.sin(index * 2 * Math.PI * 440 / rate) * 12000), 44 + index * 2)
  fs.writeFileSync(file, data); return file
}

async function nativePdfSmoke(browser) {
  const { readPdfAsset } = require('../dist/src/main/pdfAssets.js')
  const renderer = path.join(__dirname, '..', 'dist', 'renderer', 'app')
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const requests = [], errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.exposeFunction('__nativePdfAsset', (category, name) => {
    requests.push(`${category}:${name}`)
    return Buffer.from(readPdfAsset(renderer, category, name)).toString('base64')
  })
  await page.addInitScript(() => {
    const project = { id: 1, name: 'Native PDF smoke', createdAt: '2026-01-01', updatedAt: '2026-01-01' }
    const scenes = []
    window.__savedSceneBatches = []
    window.worship = {
      app: { getPdfAsset: async (category, name) => Uint8Array.from(atob(await window.__nativePdfAsset(category, name)), (char) => char.charCodeAt(0)).buffer },
      presentations: {
        listProjects: async () => [project], getWorkspace: async () => ({ project, playlists: [] }), getProjectTheme: async () => ({}),
        getHistoryStatus: async () => ({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }), listTemplates: async () => [],
        listScenes: async () => scenes.map(({ id, projectId, cueId, title, metadata }) => ({ id, projectId, cueId: cueId ?? null, title, order: metadata?.generatedSlideOrder || 0, updatedAt: project.updatedAt })),
        getScene: async (id) => scenes.find((scene) => scene.id === id),
        saveSceneSet: async (items) => { window.__savedSceneBatches.push(items); const saved = items.map((item, index) => ({ ...item, id: scenes.length + index + 1 })); scenes.push(...saved); return saved },
      },
    }
  })
  try {
    await page.goto(pathToFileURL(path.join(renderer, 'index.html')).href, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Slide Designer', exact: true }).click()
    const pdfChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import PDF / PowerPoint', exact: true }).click()
    await (await pdfChooser).setFiles(path.join(__dirname, 'fixtures', 'import.pdf'))
    await page.getByText(/Imported 1 slide/).waitFor({ timeout: 30000 })
    await page.waitForFunction(() => { const image = document.querySelector('.scene-canvas img'); return image && image.getAttribute('src')?.startsWith('data:image/jpeg;base64,') && image.naturalWidth > 0 })
    const dark = await page.locator('.scene-canvas img').evaluate((image) => { const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const data = context.getImageData(0, 0, canvas.width, canvas.height).data; let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 80 && data[i + 1] < 80 && data[i + 2] < 80) dark++; return dark })
    assert(dark > 100, `Native PDF fixture rendered without visible text: ${dark} dark pixels`)
    assert(requests.includes('worker:pdf.worker.min.mjs'), `Native worker was not loaded through IPC: ${requests.join(', ')}`)
    assert(requests.includes('standard_fonts:LiberationSans-Regular.ttf'), `Native font was not loaded through IPC: ${requests.join(', ')}`)
    const cmapChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import PDF / PowerPoint', exact: true }).click()
    await (await cmapChooser).setFiles(path.join(__dirname, 'fixtures', 'import-cmap.pdf'))
    await page.waitForFunction(() => window.__savedSceneBatches.length === 2, undefined, { timeout: 30000 })
    assert(requests.includes('cmaps:UniJIS-UTF16-H.bcmap'), `Native CMap was not loaded through IPC: ${requests.join(', ')}`)
    const pptxChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import PDF / PowerPoint', exact: true }).click()
    await (await pptxChooser).setFiles(path.join(__dirname, 'fixtures', 'import.pptx'))
    await page.locator('.scene-canvas').getByText('Browser PowerPoint smoke', { exact: true }).waitFor()
    const saved = await page.evaluate(() => window.__savedSceneBatches.map((batch) => batch.map((scene) => ({ projectId: scene.projectId, order: scene.metadata.generatedSlideOrder, type: scene.layers[0].elements[0].type }))))
    assert.deepEqual(saved, [[{ projectId: 1, order: 1, type: 'image' }], [{ projectId: 1, order: 1, type: 'image' }], [{ projectId: 1, order: 1, type: 'text' }]])
    assert.deepEqual(errors, [])
  } finally { await page.close() }
}

async function nativeCanvasSmoke(browser, imageData) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worship-native-canvas-'))
  const file = path.join(dir, 'native #1.png'), source = pathToFileURL(file).href
  fs.writeFileSync(file, Buffer.from(imageData.split(',')[1], 'base64'))
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = [], requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.exposeFunction('__nativeCanvasAsset', (value) => { requests.push(value); if (fileURLToPath(value) !== file) throw new Error('Native canvas bridge received the wrong file.'); return fs.readFileSync(file).toString('base64') })
  await page.addInitScript(({ source }) => {
    const project = { id: 1, name: 'Native canvas smoke', createdAt: '2026-01-01', updatedAt: '2026-01-01' }
    const data = []; for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) data.push(1 - r, 1 - g, 1 - b)
    const scene = { version: 1, id: 7, projectId: 1, title: 'Native canvas', canvas: { width: 1920, height: 1080 }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'image', x: 0, y: 0, width: 100, height: 100, rotation: 0, visible: true, locked: false, opacity: 1, content: { src: source, lut: { size: 2, data, domainMin: [0, 0, 0], domainMax: [1, 1, 1] } } }] }] }
    window.worship = {
      media: { readCanvasAsset: async (value) => { await new Promise((resolve) => setTimeout(resolve, 700)); return { data: Uint8Array.from(atob(await window.__nativeCanvasAsset(value)), (char) => char.charCodeAt(0)).buffer, mime: 'image/png' } } },
      presentations: { getWorkspace: async () => ({ project, playlists: [] }), listScenes: async () => [{ id: 7, projectId: 1, cueId: null, title: scene.title, order: 0 }], getScene: async () => scene },
    }
  }, { source })
  try {
    await page.goto(`${pathToFileURL(path.join(__dirname, '..', 'dist', 'renderer', 'app', 'print.html')).href}?project=1`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('[data-lut-status="idle"]') && document.body.dataset.exportStatus === 'loading')
    await page.locator('[data-lut-status="ready"]').waitFor({ timeout: 15000 })
    await page.waitForFunction(() => document.body.dataset.exportStatus === 'ready')
    assert.deepEqual(requests, [source])
    assert.match(await page.locator('[data-lut-status="ready"] img').getAttribute('src'), /^blob:/)
    assert.deepEqual(await page.locator('[data-lut-status="ready"] canvas').evaluate((canvas) => Array.from(canvas.getContext('2d').getImageData(0, 0, 1, 1).data)), [222, 176, 101, 255])
    assert.deepEqual(errors, [])
  } finally { await page.close(); fs.rmSync(dir, { recursive: true, force: true }) }
}

async function nativeActionsSmoke(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const project = { id: 1, name: 'Native actions smoke', createdAt: '2026-01-01', updatedAt: '2026-01-01' }
    const cues = [{ id: 11, playlistId: 2, type: 'other', title: 'First cue', content: { text: 'First cue' }, actions: [], order: 1 }, { id: 12, playlistId: 2, type: 'other', title: 'Second cue', content: { text: 'Second cue' }, actions: [{ type: 'stage.message', value: 'Second live', trigger: 'live' }], order: 2 }]
    const scenes = cues.map((cue, index) => ({ version: 1, id: 101 + index, projectId: 1, cueId: cue.id, title: index ? 'Second slide' : 'First slide', canvas: { width: 1920, height: 1080 }, layers: [{ name: 'Main', visible: true, locked: false, opacity: 1, blendMode: 'normal', elements: [{ id: 1, type: 'text', x: 50, y: 50, width: 1200, height: 400, rotation: 0, visible: true, locked: false, opacity: 1, content: { text: index ? 'Second slide' : 'First slide' } }] }] }))
    const macros = [{ id: 21, projectId: 1, name: 'Next cue macro', actions: [{ type: 'cue.next' }] }, { id: 22, projectId: 1, name: 'Previous cue macro', actions: [{ type: 'cue.previous' }] }, { id: 23, projectId: 1, name: 'Transport macro', actions: [{ type: 'media.mute' }, { type: 'media.unmute' }] }, { id: 24, projectId: 1, name: 'Hide main macro', actions: [{ type: 'layer.visibility', layer: 'Main', visible: false }] }]
    window.__states = []; window.__media = []
    let listener = null
    window.worship = {
      app: { getVersion: async () => 'smoke' }, songs: { getAll: async () => [] }, bibles: { listTranslations: async () => [{ id: 1, code: 'KJV', name: 'King James Version' }] },
      timers: { list: async () => [], stop: async () => undefined },
      presentations: { listProjects: async () => [project], getWorkspace: async () => ({ project, playlists: [{ id: 2, projectId: 1, name: 'Main', order: 1, cues }] }), getProjectTheme: async () => ({}), getAutomation: async () => ({ calendar: [], timelines: [] }), listMacros: async () => macros, getSceneForCue: async (id) => scenes.find((scene) => scene.cueId === id) || null, getScene: async (id) => scenes.find((scene) => scene.id === id), getHistoryStatus: async () => ({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null }), listTemplates: async () => [], listScenes: async () => [] },
      outputs: { list: async () => [], getConfigs: async () => [{ id: 1, role: 'primary', active: true, resolution: '1920x1080' }, { id: 3, role: 'stage', active: true, resolution: '1280x720' }], onOutputState: (callback) => { listener = callback; return () => { listener = null } }, setState: (outputId, state) => { window.__states.push({ outputId, state }); listener?.({ outputId, state }) }, actions: { media: async (action) => { window.__media.push(action); return { outputCount: 1 } } } },
    }
  })
  try {
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.locator('.schedule-item-copy strong').getByText('First cue', { exact: true }).click()
    await page.locator('.preview-monitor').getByTestId('scene-output').getByText('First slide', { exact: true }).waitFor()
    await page.locator('.live-control-bar').getByRole('button', { name: 'Go Live', exact: true }).click()
    await page.waitForFunction(() => window.__states.some((entry) => entry.outputId === 1 && entry.state.slideTitle === 'First slide'))
    await page.getByRole('button', { name: 'Automation', exact: true }).click()
    const run = async (name) => { await page.locator('.automation-macro-button').filter({ hasText: name }).click(); await page.getByRole('button', { name: 'Run', exact: true }).click() }
    await run('Next cue macro')
    await page.waitForFunction(() => window.__states.some((entry) => entry.outputId === 1 && entry.state.slideTitle === 'Second slide' && entry.state.cueId === 12) && window.__states.some((entry) => entry.outputId === 3 && entry.state.slideTitle === 'Second slide' && entry.state.stage?.message === 'Second live'))
    await run('Previous cue macro')
    await page.waitForFunction(() => window.__states.filter((entry) => entry.outputId === 1).at(-1)?.state.cueId === 11)
    await run('Transport macro')
    await page.waitForFunction(() => window.__media.length === 2)
    assert.deepEqual(await page.evaluate(() => window.__media), ['mute', 'unmute'])
    await run('Hide main macro')
    await page.waitForFunction(() => window.__states.filter((entry) => entry.outputId === 1).at(-1)?.state.scene?.layers?.[0]?.visible === false)
    assert.deepEqual(errors, [])
  } finally { await page.close() }
}

async function remoteSmoke(browser) {
  const { startSyncServer, stopSyncServer, broadcastState } = require('../dist/src/main/sync.js')
  const remote = startSyncServer(9098, false)
  await remote.ready
  let workspace = { projectId: 1, projectName: 'Remote smoke', activePlaylistId: 2, previewCueId: 3, liveCueId: 4, playlists: [{ id: 2, name: 'Main', cues: [{ id: 3, title: 'Song', type: 'song' }, { id: 4, title: 'Scripture', type: 'scripture' }] }, { id: 5, name: 'Second', cues: [{ id: 6, title: 'Announcements', type: 'other' }] }] }
  remote.setWorkspaceProvider(() => workspace)
  remote.setOutputHealthProvider(() => [{ id: 1, role: 'primary', health: { status: 'ready', performance: { framesPerSecond: 60 } } }, { id: 3, role: 'stage', health: { status: 'ready' } }])
  const actions = []
  remote.on('remote-action', ({ action }) => { actions.push(action); if (action.startsWith('playlist.select:')) workspace = { ...workspace, activePlaylistId: Number(action.split(':')[1]) }; if (action.startsWith('cue.select:')) workspace = { ...workspace, previewCueId: Number(action.split(':')[1]) }; remote.broadcastWorkspace() })
  broadcastState({ outId: 1, state: { slideTitle: 'Audience smoke', role: 'primary', theme: { bg: '#101a2b', color: '#ffffff' } } })
  broadcastState({ outId: 3, state: { slideTitle: 'Stage smoke', role: 'stage', stage: { currentText: 'Stage smoke', nextText: 'Next stage cue', notes: 'Private stage notes', timer: { mode: 'countdown', label: 'COUNTDOWN', startedAt: Date.now(), expiresAt: Date.now() + 300000 } } } })
  const pages = []
  try {
    const operator = await browser.newPage({ viewport: { width: 800, height: 900 } }); pages.push(operator)
    await operator.goto('http://127.0.0.1:9098/remote')
    await operator.getByLabel('Pairing token').fill(remote.status().roleTokens.operator)
    await operator.getByRole('button', { name: 'Connect', exact: true }).click()
    await operator.getByText('Connected as operator', { exact: true }).waitFor()
    await operator.getByRole('button', { name: /Song/ }).waitFor()
    await operator.getByRole('combobox', { name: 'Playlist' }).selectOption('5')
    await operator.getByRole('button', { name: /Announcements/ }).click()
    await operator.waitForFunction(() => document.querySelector('#cues button')?.getAttribute('aria-current') === 'true')
    assert(actions.includes('playlist.select:5')); assert(actions.includes('cue.select:6'))
    await operator.evaluate(() => socket.close())
    await operator.getByText('Connected as operator', { exact: true }).waitFor({ timeout: 10000 })

    const stage = await browser.newPage({ viewport: { width: 390, height: 844 } }); pages.push(stage)
    await stage.goto('http://127.0.0.1:9098/remote')
    await stage.getByLabel('Pairing token').fill(remote.status().roleTokens.stage)
    await stage.getByLabel('Pairing role').selectOption('stage')
    await stage.getByRole('button', { name: 'Connect', exact: true }).click()
    await stage.getByText('Connected as stage', { exact: true }).waitFor()
    await stage.getByText('Private stage notes', { exact: false }).waitFor()
    await stage.getByText(/COUNTDOWN ·/).waitFor()
    assert.equal(await stage.getByRole('button', { name: 'Take preview live' }).isVisible(), false)

    const monitor = await browser.newPage({ viewport: { width: 800, height: 900 } }); pages.push(monitor)
    await monitor.goto('http://127.0.0.1:9098/remote')
    await monitor.getByLabel('Pairing token').fill(remote.status().roleTokens.monitor)
    await monitor.getByLabel('Pairing role').selectOption('monitor')
    await monitor.getByRole('button', { name: 'Connect', exact: true }).click()
    await monitor.getByText('Connected as monitor', { exact: true }).waitFor()
    await monitor.getByRole('heading', { name: 'Output 1 · primary' }).waitFor()
    assert.equal(await monitor.getByRole('heading', { name: 'Output 3 · stage' }).count(), 0)
    await monitor.frameLocator('iframe').getByText('Audience smoke', { exact: true }).waitFor({ timeout: 15000 })
    assert.equal(await monitor.getByText('Private stage notes', { exact: false }).count(), 0)
  } finally { await Promise.all(pages.map((page) => page.close())); await stopSyncServer() }
}

async function main() {
  if (!await reachable()) {
    server = spawn(process.execPath, [path.join(__dirname, 'preview-server.js')], { stdio: 'ignore', env: { ...process.env, PORT: String(new URL(url).port || 4173) } })
    for (let attempt = 0; attempt < 40 && !await reachable(); attempt++) await new Promise((resolve) => setTimeout(resolve, 250))
    assert(await reachable(), `Preview did not start at ${url}. Run npm run preview and retry.`)
  }
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${fakeAudioFile()}`] })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Hear it. Find it. Display it.' }).waitFor()
    const input = page.getByPlaceholder('Try: John chapter three verse sixteen')
    await input.fill('John 3:16')
    await page.getByRole('button', { name: 'Analyze' }).click()
    await page.locator('.live-verse h3').waitFor({ timeout: 15000 })
    assert.equal(await page.locator('.live-verse h3').innerText(), 'John 3:16')
    assert.match(await page.locator('.live-verse p').innerText(), /everlasting life/)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await page.getByRole('button', { name: 'Send live', exact: true }).click()
    await page.getByPlaceholder('Add context, action items, or a summary…').fill('Browser smoke notes.')
    await page.getByText('Saved locally', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'New session' }).click()
    await page.getByRole('button', { name: 'Session history' }).click()
    await page.locator('.live-history-row button').first().click()
    assert.equal(await page.getByPlaceholder('Add context, action items, or a summary…').inputValue(), 'Browser smoke notes.')
    await input.fill('The Lord is my shepherd')
    await page.getByRole('button', { name: 'Analyze' }).click()
    await page.locator('.live-verse h3').filter({ hasText: 'Psalms 23:1' }).waitFor({ timeout: 15000 })
    await page.setViewportSize({ width: 390, height: 844 })
    const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, grid: document.querySelector('.live-grid')?.getBoundingClientRect().right || 0 }))
    assert.equal(dimensions.scroll, dimensions.width)
    assert(dimensions.grid <= dimensions.width, `Live Scripture grid extends beyond mobile viewport: ${JSON.stringify(dimensions)}`)
    for (const workspace of ['Console', 'Library', 'Song Editor', 'Slide Designer', 'Automation', 'Scripture', 'Media', 'Settings']) {
      const navigation = page.getByRole('button', { name: workspace, exact: true })
      await navigation.click(); await page.waitForFunction((name) => document.querySelector('.nav-button[aria-current=page]')?.getAttribute('aria-label') === name, workspace)
      const width = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }))
      assert(width.scroll <= width.viewport + 1, `${workspace} extends beyond mobile viewport: ${JSON.stringify(width)}`)
    }
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.getByRole('button', { name: 'Scripture', exact: true }).click()
    const verseSearch = page.getByRole('textbox', { name: 'Search verses or references' })
    await verseSearch.fill('John 3:16-18')
    await page.locator('.verse-row').filter({ hasText: 'For God so loved' }).waitFor({ timeout: 15000 })
    assert.equal(await page.locator('.verse-row').count(), 3)
    const popupPromise = page.waitForEvent('popup')
    await page.evaluate(() => window.open(`${location.origin}/?out=1`, 'worship-output-1', 'popup=yes,width=1280,height=720'))
    const popup = await popupPromise
    await popup.waitForLoadState('domcontentloaded')
    await popup.getByTestId('output-root').waitFor()
    await page.locator('.verse-row').filter({ hasText: 'For God so loved' }).click()
    await popup.getByText('For God so loved', { exact: false }).first().waitFor({ timeout: 15000 })
    await page.getByRole('checkbox', { name: 'Select verse John 3:18' }).click()
    await popup.getByText('He that believeth', { exact: false }).first().waitFor({ timeout: 15000 })
    assert.match(await page.locator('.verse-card-ref').innerText(), /John 3:16, 18/)
    await verseSearch.fill('no such verse xyz')
    await page.getByText('No matching verses', { exact: true }).waitFor({ timeout: 15000 })
    assert.equal(await page.locator('.verse-row').count(), 0)
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    const songSearch = page.getByRole('textbox', { name: 'Search songs or lyrics' })
    await songSearch.fill('sweet sound')
    await page.getByText('Amazing Grace', { exact: true }).waitFor()
    assert.equal(await page.getByText('Holy, Holy, Holy', { exact: true }).count(), 0)
    await songSearch.fill('no such song xyz')
    await page.getByText('No songs match your search', { exact: true }).waitFor()
    await popup.close()

    const fixtures = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90
      const context = canvas.getContext('2d'); context.fillStyle = '#214f9a'; context.fillRect(0, 0, 160, 90); context.fillStyle = '#ffcc66'; context.fillRect(20, 15, 120, 60)
      const image = canvas.toDataURL('image/png')
      return { image }
    })
    // Headless Chromium may produce an empty MediaRecorder stream on some hosts.
    fixtures.video = 'data:video/webm;base64,' + fs.readFileSync(path.join(__dirname, 'fixtures', 'smoke.webm')).toString('base64')
    const fixture = (data, name, mimeType) => ({ name, mimeType, buffer: Buffer.from(data.split(',')[1], 'base64') })
    const imageFile = fixture(fixtures.image, 'smoke image.png', 'image/png')
    const videoFile = fixture(fixtures.video, 'smoke clip.webm', 'video/webm')
    await page.getByRole('button', { name: 'Media', exact: true }).click()
    const chooserPromise = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import Media', exact: true }).click()
    await (await chooserPromise).setFiles([imageFile, videoFile])
    await page.locator('.asset-card-name').getByText('smoke image.png', { exact: true }).waitFor()
    await page.locator('.asset-card-name').getByText('smoke image.png', { exact: true }).click()
    await page.locator('.asset-preview img').waitFor()
    await page.waitForFunction(() => { const image = document.querySelector('.asset-preview img'); return image && image.naturalWidth === 160 && image.naturalHeight === 90 })
    assert.match(await page.locator('.media-attached-path').innerText(), /smoke image.png/)
    await page.getByRole('button', { name: 'Set as Background', exact: true }).click()
    await page.getByRole('button', { name: 'Song Editor', exact: true }).click()
    await page.locator('.stage-canvas [data-testid="presentation-background-image"]').waitFor()
    await page.getByRole('tab', { name: 'Text & Position' }).click()
    await page.getByRole('combobox', { name: 'Vertical Position' }).selectOption('bottom')
    await page.getByRole('slider', { name: 'Content Width' }).fill('75')
    await page.getByRole('slider', { name: 'Content Height' }).fill('40')
    assert.equal(await page.locator('.stage-canvas .fit-text-viewport').evaluate((element) => element.style.top), '54%')
    assert.equal(await page.locator('.stage-canvas .fit-text-viewport').evaluate((element) => element.style.width), '75%')
    await page.getByRole('button', { name: 'Media', exact: true }).click()
    await page.locator('.asset-card-name').getByText('smoke clip.webm', { exact: true }).click()
    await page.waitForFunction(() => { const video = document.querySelector('.asset-preview video'); return video && video.readyState >= 2 && video.videoWidth === 160 && video.currentTime > 0 })
    await page.getByRole('button', { name: 'Set as Background', exact: true }).click()
    await page.getByRole('button', { name: 'Song Editor', exact: true }).click()
    await page.waitForFunction(() => { const video = document.querySelector('.stage-canvas video'); return video && video.readyState >= 2 && video.currentTime > 0 })
    await page.getByRole('button', { name: 'Media', exact: true }).click()
    await page.locator('.asset-card-name').getByText('smoke clip.webm', { exact: true }).click()
    await page.getByRole('button', { name: 'Send to Live', exact: true }).click()
    const mediaPopupPromise = page.waitForEvent('popup')
    await page.evaluate(() => window.open(`${location.origin}/?out=1`, 'worship-output-1', 'popup=yes,width=1280,height=720'))
    const mediaPopup = await mediaPopupPromise
    await mediaPopup.waitForLoadState('domcontentloaded')
    await mediaPopup.waitForFunction(() => { const video = document.querySelector('video'); return video && video.readyState >= 2 && video.videoWidth === 160 && video.currentTime > 0 })

    await page.getByRole('button', { name: 'Slide Designer', exact: true }).click()
    const designer = page.locator('.scene-designer')
    await designer.getByRole('button', { name: 'New Slide' }).click()
    await designer.getByRole('button', { name: 'Text', exact: true }).click()
    await designer.getByRole('button', { name: '+ Layer' }).click()
    await designer.getByRole('button', { name: 'Image', exact: true }).click()
    await designer.getByPlaceholder('Choose or paste media path').fill(fixtures.image)
    const lutRows = []; for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) lutRows.push(`${1 - r} ${1 - g} ${1 - b}`)
    const lutChooser = page.waitForEvent('filechooser')
    await designer.getByRole('button', { name: 'Import 3D LUT', exact: true }).click()
    await (await lutChooser).setFiles({ name: 'invert.cube', mimeType: 'text/plain', buffer: Buffer.from(`TITLE "Smoke inversion"\nLUT_3D_SIZE 2\n${lutRows.join('\n')}`) })
    await designer.getByText('Imported 3D LUT Smoke inversion (2³).', { exact: true }).waitFor()
    await designer.locator('[data-element-type="image"] [data-lut-status="ready"]').waitFor()
    const lutPixel = await designer.locator('[data-element-type="image"] canvas').evaluate((canvas) => Array.from(canvas.getContext('2d').getImageData(0, 0, 1, 1).data))
    assert.deepEqual(lutPixel, [222, 176, 101, 255])
    await designer.getByRole('button', { name: 'Add effect', exact: true }).click()
    await designer.getByRole('combobox', { name: 'Effect 1 type' }).selectOption('grayscale')
    await designer.getByRole('slider', { name: 'Effect 1 value' }).fill('50')
    assert.match(await designer.locator('[data-element-type="image"]').evaluate((element) => element.style.filter), /grayscale\(50%\)/)
    await designer.getByRole('button', { name: 'Reset render effects', exact: true }).click()
    await designer.getByRole('button', { name: 'Video', exact: true }).click()
    await designer.getByPlaceholder('Choose or paste media path').fill(fixtures.video)
    await designer.getByRole('button', { name: 'Shape', exact: true }).click()
    await designer.getByRole('button', { name: 'Overlay', exact: true }).click()
    assert.equal(await designer.locator('[data-element-type="text"]').count(), 1)
    assert.equal(await designer.locator('[data-element-type="image"]').count(), 1)
    assert.equal(await designer.locator('[data-element-type="video"]').count(), 1)
    assert.equal(await designer.locator('[data-element-type="shape"]').count(), 1)
    assert.equal(await designer.locator('[data-element-type="overlay"]').count(), 1)
    await designer.getByText('Slide actions', { exact: true }).click()
    await designer.getByRole('button', { name: '+ Add on live', exact: true }).click()
    await designer.getByRole('combobox', { name: 'On live action 1' }).selectOption('layer.visibility')
    await designer.getByLabel('On live layer 1', { exact: true }).fill('Main')
    await designer.getByRole('combobox', { name: 'On live visibility 1' }).selectOption('hide')
    await designer.getByRole('button', { name: 'Preview', exact: true }).click()
    await designer.getByRole('button', { name: 'Send Live', exact: true }).click()
    await mediaPopup.getByText('Overlay text', { exact: true }).waitFor()
    assert.equal(await mediaPopup.getByText('Edit text', { exact: true }).count(), 0)
    assert.equal(await mediaPopup.locator('video').count(), 1)
    assert.equal(await mediaPopup.locator('img').count(), 1)
    await designer.getByRole('button', { name: 'Save', exact: true }).click()
    await designer.getByText('Saved in this browser', { exact: true }).waitFor()
    await designer.getByRole('spinbutton', { name: 'Video duration seconds' }).fill('1')
    const sceneVideoDownload = page.waitForEvent('download')
    await designer.getByRole('button', { name: 'Export video', exact: true }).click()
    const sceneVideo = await sceneVideoDownload
    assert.match(sceneVideo.suggestedFilename(), /\.webm$/); assert(fs.statSync(await sceneVideo.path()).size > 0)
    await page.getByRole('button', { name: 'Console', exact: true }).click()
    await page.getByRole('button', { name: 'End Live', exact: true }).click()
    await mediaPopup.getByTestId('standby-mode').waitFor()
    assert.equal(await mediaPopup.locator('video').count(), 0)
    assert.equal(await mediaPopup.getByText('Overlay text', { exact: true }).count(), 0)
    await page.locator('.live-control-bar').getByRole('button', { name: 'Go Live', exact: true }).click()
    await mediaPopup.getByText('Overlay text', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'End Live', exact: true }).click()
    await mediaPopup.getByTestId('standby-mode').waitFor()
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await mediaPopup.getByTestId('standby-mode').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Canvas & Geometry', exact: true }).click()
    assert.equal(await page.locator('.settings-main-content').getAttribute('data-settings-tab'), 'canvas')
    assert.equal(await page.locator('.dimensions-panel').isVisible(), true)
    assert.equal(await page.locator('#settings-stage-layout').isVisible(), false)
    await page.getByRole('button', { name: 'Stage Display', exact: true }).click()
    assert.equal(await page.locator('#settings-stage-layout').isVisible(), true)
    await mediaPopup.close()

    await page.getByRole('button', { name: 'Song Editor', exact: true }).click()
    await page.getByRole('tab', { name: 'Text & Position' }).click()
    await page.getByRole('combobox', { name: 'Font Family' }).selectOption('Inter')
    await page.getByRole('combobox', { name: 'Text Alignment' }).selectOption('right')
    await page.getByRole('combobox', { name: 'Vertical Position' }).selectOption('bottom')
    await page.getByRole('slider', { name: 'Content Width' }).fill('75')
    await page.getByRole('slider', { name: 'Content Height' }).fill('40')
    await page.getByRole('slider', { name: 'Horizontal offset' }).fill('8')
    await page.getByRole('slider', { name: 'Vertical offset' }).fill('14')
    await page.getByRole('button', { name: 'Save as Template', exact: true }).click()
    const templateDialog = page.getByRole('dialog')
    await templateDialog.locator('input').fill('Smoke Custom Theme')
    await templateDialog.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByText('Template saved', { exact: true }).waitFor()
    await page.reload({ waitUntil: 'networkidle' })
    const savedTheme = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('worship-presenter-themes', 1)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => { const request = open.result.transaction('themes').objectStore('themes').get('Smoke Custom Theme'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }
    }))
    assert.equal(savedTheme.fontFamily, 'Inter')
    assert.equal(savedTheme.textAlign, 'right')
    assert.equal(savedTheme.verticalAlign, 'bottom')
    assert.equal(savedTheme.textBoxWidth, 75)
    assert.equal(savedTheme.textBoxHeight, 40)
    assert.equal(savedTheme.textBoxX, 8)
    assert.equal(savedTheme.textBoxY, 14)
    assert.equal(savedTheme.backgroundType, 'video')
    assert.equal(savedTheme.backgroundImage, fixtures.video)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Canvas & Geometry', exact: true }).click()
    await page.getByRole('button', { name: 'Smoke Custom Theme', exact: true }).click()
    await page.getByRole('button', { name: 'Song Editor', exact: true }).click()
    await page.getByRole('tab', { name: 'Text & Position' }).click()
    assert.equal(await page.getByRole('combobox', { name: 'Font Family' }).inputValue(), 'Inter')
    assert.equal(await page.getByRole('combobox', { name: 'Text Alignment' }).inputValue(), 'right')
    assert.equal(await page.getByRole('combobox', { name: 'Vertical Position' }).inputValue(), 'bottom')
    assert.equal(await page.getByRole('slider', { name: 'Content Width' }).inputValue(), '75')
    assert.equal(await page.getByRole('slider', { name: 'Content Height' }).inputValue(), '40')
    assert.equal(await page.getByRole('slider', { name: 'Horizontal offset' }).inputValue(), '8')
    assert.equal(await page.getByRole('slider', { name: 'Vertical offset' }).inputValue(), '14')

    const originalId = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('worship-presenter-media', 1)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const transaction = open.result.transaction('assets', 'readwrite'); const store = transaction.objectStore('assets'); const request = store.getAll()
        transaction.onerror = () => reject(transaction.error)
        request.onsuccess = () => { const asset = request.result.find((item) => item.name === 'smoke image.png'); if (!asset) { reject(new Error('Imported image is missing from browser storage')); return } store.put({ ...asset, path: 'file:///missing/smoke-image.png', missing: true, tags: ['keep', 'worship'], thumbnail: 'stale' }); transaction.oncomplete = () => resolve(asset.id) }
      }
    }))
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Media', exact: true }).click()
    await page.locator('.asset-card-name').getByText('smoke image.png', { exact: true }).click()
    const relinkChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Relink File', exact: true }).click()
    await (await relinkChooser).setFiles(fixture(fixtures.image, 'replacement image.png', 'image/png'))
    await page.getByText('Media file relinked', { exact: true }).waitFor()
    assert.equal(await page.locator('.asset-card').count(), 2)
    assert.equal(await page.locator('.asset-card-name').getByText('replacement image.png', { exact: true }).count(), 0)
    assert.equal(await page.locator('.asset-card-name').getByText('smoke image.png', { exact: true }).count(), 1)
    assert.equal(await page.locator('.asset-tags').getByText('keep', { exact: true }).count(), 1)
    const relinked = await page.evaluate((id) => new Promise((resolve, reject) => {
      const open = indexedDB.open('worship-presenter-media', 1)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => { const request = open.result.transaction('assets').objectStore('assets').get(id); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) }
    }), originalId)
    assert.equal(relinked.id, originalId)
    assert.equal(relinked.name, 'smoke image.png')
    assert.equal(relinked.missing, false)
    assert.equal(relinked.path, fixtures.image)
    assert.equal(relinked.thumbnail, undefined)
    assert.deepEqual(relinked.tags, ['keep', 'worship'])
    assert.equal(relinked.fileSize, imageFile.buffer.length)
    await page.getByRole('button', { name: 'Slide Designer', exact: true }).click()
    const pdfChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import PDF / PowerPoint', exact: true }).click()
    await (await pdfChooser).setFiles(path.join(__dirname, 'fixtures', 'import.pdf'))
    await page.getByText(/Imported 1 slide/).waitFor({ timeout: 30000 })
    await page.waitForFunction(() => { const image = document.querySelector('.scene-canvas img'); return image && image.getAttribute('src')?.startsWith('data:image/jpeg;base64,') && image.naturalWidth > 0 })
    const darkPdfPixels = await page.locator('.scene-canvas img').evaluate((image) => { const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const data = context.getImageData(0, 0, canvas.width, canvas.height).data; let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 80 && data[i + 1] < 80 && data[i + 2] < 80) dark++; return dark })
    assert(darkPdfPixels > 100, `PDF fixture rendered without visible text: ${darkPdfPixels} dark pixels`)
    const pptxChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import PDF / PowerPoint', exact: true }).click()
    await (await pptxChooser).setFiles(path.join(__dirname, 'fixtures', 'import.pptx'))
    await page.locator('.scene-canvas').getByText('Browser PowerPoint smoke', { exact: true }).waitFor()
    const importedProjects = await page.evaluate(() => new Promise((resolve, reject) => { const open = indexedDB.open('worship-presenter-scenes', 1); open.onerror = () => reject(open.error); open.onsuccess = () => { const request = open.result.transaction('scenes').objectStore('scenes').getAll(); request.onsuccess = () => resolve(request.result.map((item) => item.projectId)); request.onerror = () => reject(request.error) } }))
    assert(importedProjects.every((id) => id === 0))

    await page.getByRole('button', { name: 'Automation', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: '+ New Timer', exact: true }).isDisabled(), true)
    assert.equal(await page.getByRole('button', { name: 'Add timeline', exact: true }).isDisabled(), true)

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'About', exact: true }).click()
    const diagnosticDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export diagnostics', exact: true }).click()
    const download = await diagnosticDownload
    assert.equal(download.suggestedFilename(), 'worship-presenter-diagnostics.json')
    const diagnostics = JSON.parse(fs.readFileSync(await download.path(), 'utf8'))
    assert.equal(diagnostics.format, 'worship-presenter-diagnostics'); assert.equal(diagnostics.remote.token, undefined); assert.equal(diagnostics.transcript, undefined)

    await page.getByRole('button', { name: 'Console', exact: true }).click()
    await page.getByRole('button', { name: 'Start preview', exact: true }).click()
    await page.getByText('1 / 4 previewing', { exact: true }).waitFor({ timeout: 15000 })
    const sourceOptions = await page.getByRole('combobox', { name: 'Source to route' }).locator('option').allTextContents()
    assert(sourceOptions.some((option) => option.includes('camera')))
    const cameraValue = await page.getByRole('combobox', { name: 'Source to route' }).locator('option').nth(1).getAttribute('value')
    await page.getByRole('combobox', { name: 'Source to route' }).selectOption(cameraValue)
    await page.getByRole('combobox', { name: 'Route to output' }).selectOption('1')
    await page.getByRole('combobox', { name: 'Source layout' }).selectOption('pip')
    await page.getByRole('spinbutton', { name: 'Source opacity' }).fill('75')
    await page.getByRole('button', { name: 'Route source', exact: true }).click()
    await page.locator('.output-tile').filter({ hasText: 'Output 1' }).locator('.routed-source.pip img').waitFor({ timeout: 15000 })
    await page.getByRole('combobox', { name: 'Route to output' }).selectOption('2')
    await page.getByRole('combobox', { name: 'Source layout' }).selectOption('full')
    await page.getByRole('button', { name: 'Route source', exact: true }).click()
    await page.locator('.output-tile').filter({ hasText: 'Output 2' }).locator('.routed-source.full img').waitFor({ timeout: 15000 })
    const cameraPopupPromise = page.waitForEvent('popup')
    await page.evaluate(() => window.open(`${location.origin}/?out=1`, 'worship-output-1', 'popup=yes,width=1280,height=720'))
    const cameraPopup = await cameraPopupPromise
    await cameraPopup.waitForLoadState('domcontentloaded')
    await cameraPopup.locator('.routed-source.pip img').waitFor({ timeout: 15000 })
    await cameraPopup.waitForFunction(() => { const image = document.querySelector('.routed-source.pip img'); return image && image.naturalWidth > 0 })
    assert.equal(await cameraPopup.locator('.routed-source.pip').evaluate((element) => element.style.opacity), '0.75')
    await cameraPopup.close()
    await page.getByRole('combobox', { name: 'Generated visual' }).selectOption('bars')
    await page.getByRole('button', { name: 'Add generated visual', exact: true }).click()
    await page.getByRole('combobox', { name: 'Route to output' }).selectOption('2')
    await page.getByRole('button', { name: 'Route source', exact: true }).click()
    await page.locator('.output-tile').filter({ hasText: 'Output 2' }).getByTestId('generated-source').waitFor()
    assert.equal(await page.locator('.output-tile').filter({ hasText: 'Output 2' }).getByTestId('generated-source').locator('span').count(), 7)
    await page.getByRole('combobox', { name: 'Generated visual' }).selectOption('gradient')
    await page.getByRole('checkbox', { name: 'Audio-reactive generated source' }).check()
    await page.getByRole('button', { name: 'Add generated visual', exact: true }).click()
    await page.getByRole('button', { name: 'Route source', exact: true }).click()
    await page.getByRole('button', { name: 'Start audio input', exact: true }).click()
    await page.getByRole('button', { name: 'Stop audio input', exact: true }).waitFor()
    await page.waitForFunction(() => { const meter = document.querySelector('meter[aria-label="Audio reactive input level"]'); return meter && meter.value > 0 }, undefined, { timeout: 15000 })
    await page.waitForFunction(() => { const visual = [...document.querySelectorAll('.output-tile')].find((tile) => tile.textContent.includes('Output 2'))?.querySelector('[data-testid="generated-source"]'); return visual && Number(visual.getAttribute('data-audio-level')) > 0 }, undefined, { timeout: 15000 })
    await page.getByRole('button', { name: 'Stop audio input', exact: true }).click()
    await page.getByRole('button', { name: 'Start audio input', exact: true }).waitFor()
    assert.equal(await page.getByRole('combobox', { name: 'Output to record' }).isVisible(), true)
    await page.evaluate(() => { Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { configurable: true, value: () => navigator.mediaDevices.getUserMedia({ video: true, audio: false }) }) })
    await page.getByRole('button', { name: 'Record output', exact: true }).click()
    await page.getByText(/Recording output 1/).waitFor()
    await page.waitForTimeout(1300)
    const recordingDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Stop & download', exact: true }).click()
    const recording = await recordingDownload
    assert.match(recording.suggestedFilename(), /^worship-output-1-.*\.webm$/)
    assert(fs.statSync(await recording.path()).size > 0)
    assert.deepEqual(errors, [])
    await nativePdfSmoke(browser)
    await nativeCanvasSmoke(browser, fixtures.image)
    await nativeActionsSmoke(browser)
    await remoteSmoke(browser)
    console.log('Browser smoke passed: KJV reference/quotation, preview/live, notes/history, mobile layout, instant verse/song filtering, multi-selection, browser routing, real image/video decoding and playback, scene compositing, grouped settings, custom-theme reload, duplicate-free media relinking, HTTP and file-origin PDF/PPTX import, diagnostics privacy, and fake-camera PiP/full routed multiview and composition, generated and audio-reactive visuals, 3D LUTs and ordered effects (including file-origin print with a mocked native canvas bridge), browser recording and rendered scene video, slide actions, cue navigation/media/layer macros, and paired operator/stage/monitor remote workflows.')
  } finally { await browser.close() }
}

main().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => { if (server) server.kill(); if (audioDir) fs.rmSync(audioDir, { recursive: true, force: true }) })
