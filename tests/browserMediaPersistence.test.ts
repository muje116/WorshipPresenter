/** @jest-environment jsdom */
import { browserMedia } from '../src/renderer/app/services/browserMedia'
import { dbService } from '../src/renderer/app/services/db'
import { useStore } from '../src/renderer/app/store'

const ids: number[] = []
afterEach(async () => { for (const id of ids.splice(0)) await browserMedia.deleteAsset(id) })

test('browser relink replaces the same asset without adding a duplicate or dropping metadata', async () => {
  const original = await browserMedia.createAsset('/old.png', 'image', 'Original', null, 42, 'stale-thumb', ['keep'])
  ids.push(original.id)
  const before = await browserMedia.getAssets()
  const replacement = new File(['replacement'], 'replacement.png', { type: 'image/png' })
  const updated = await browserMedia.relinkAsset(original.id, replacement)
  expect(updated).toMatchObject({ id: original.id, name: 'Original', folder_id: 42, tags: ['keep'], type: 'image', missing: false, fileSize: 11 })
  expect(updated.path).toMatch(/^data:image\/png;base64,/)
  expect(updated.thumbnail).toBeUndefined()
  expect((await browserMedia.getAssets()).filter((asset) => asset.id === original.id)).toHaveLength(1)
  expect((await browserMedia.getAssets()).length).toBe(before.length)
  await expect(browserMedia.relinkAsset(original.id, new File(['wrong'], 'video.webm', { type: 'video/webm' }))).rejects.toThrow('Choose an image file')
  expect((await browserMedia.getAssets()).find((asset) => asset.id === original.id)?.path).toBe(updated.path)
})

test('template save propagates persistence errors instead of claiming success', async () => {
  const create = jest.spyOn(dbService.themes, 'create').mockRejectedValueOnce(new Error('Storage failed'))
  await expect(useStore.getState().saveTemplate('Failure')).rejects.toThrow('Storage failed')
  create.mockRestore()
  await expect(useStore.getState().saveTemplate(' ')).rejects.toThrow('Enter a template name')
})

test('native template reads merge legacy columns with full settings and discard older duplicate names', async () => {
  const getAll = jest.fn().mockResolvedValue([
    { name: 'Custom', background: '#111111', text_color: '#ffffff', font_size: 42, settings_json: '{}' },
    { name: 'Custom', background: '#222222', text_color: '#ffffff', font_size: 42, settings_json: JSON.stringify({ bg: '#222222', color: '#ffffff', fontSize: 42, backgroundImage: '/saved.png', textBoxX: 8, gradient: 'linear-gradient(#000,#fff)' }) },
    { name: 'Legacy', background: '#123456', text_color: '#abcdef', font_size: 60, settings_json: '{invalid' },
  ])
  ;(window as any).worship = { themes: { getAll } }
  try {
    const themes = await dbService.themes.getAll()
    expect(themes).toHaveLength(2)
    expect(themes[0]).toMatchObject({ name: 'Custom', backgroundImage: '/saved.png', textBoxX: 8, gradient: 'linear-gradient(#000,#fff)' })
    expect(themes[1]).toMatchObject({ name: 'Legacy', bg: '#123456', color: '#abcdef', fontSize: 60 })
  } finally { delete (window as any).worship }
})
