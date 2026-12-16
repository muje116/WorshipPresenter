import type { Song, Section } from '../store'

const KEY = 'worship-browser-songs-v1'
const sample: Song[] = [
  { id: 1, title: 'Amazing Grace', artist: 'John Newton · Traditional', sections: [{ id: 11, type: 'Verse', text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.' }, { id: 12, type: 'Verse', text: "’Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed." }] },
  { id: 2, title: 'Holy, Holy, Holy', artist: 'Reginald Heber · Traditional', sections: [{ id: 21, type: 'Verse', text: 'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to thee;\nHoly, holy, holy! Merciful and mighty,\nGod in three persons, blessed Trinity!' }] },
]

export const hasBrowserStorage = () => typeof window !== 'undefined' && !(window as any).worship && /^https?:$/.test(window.location.protocol)
const read = (): Song[] => {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw) } catch { /* storage may be disabled */ }
  return sample.map((song) => ({ ...song, sections: [...song.sections] }))
}
const write = (songs: Song[]) => { try { localStorage.setItem(KEY, JSON.stringify(songs)) } catch { /* browser preview can still work without persistence */ } }
const nextId = (songs: Song[]) => Math.max(Date.now(), ...songs.map((song) => song.id + 1))

export const browserSongs = {
  async getAll(): Promise<Song[]> { const songs = read(); write(songs); return songs },
  async create(title: string, artist?: string): Promise<Song> { const songs = read(); const id = nextId(songs); const song = { id, title, artist, sections: [] }; write([...songs, song]); return song },
  async importMany(input: Array<{ title: string; artist?: string; sections: Array<{ type: string; text: string }> }>): Promise<Song[]> {
    const songs = read(); const start = nextId(songs); const items = input.map((song, index) => ({ ...song, id: start + index, sections: song.sections.map((section, sectionIndex) => ({ ...section, id: start + index * 1000 + sectionIndex + 1 })) })); write([...songs, ...items]); return items
  },
  async updateTitle(id: number, title: string) { write(read().map((song) => song.id === id ? { ...song, title } : song)) },
  async delete(id: number) { write(read().filter((song) => song.id !== id)) },
  async addSection(songId: number, type: string, text: string): Promise<Section> { const section = { id: Date.now(), type, text }; write(read().map((song) => song.id === songId ? { ...song, sections: [...song.sections, section] } : song)); return section },
  async updateSection(songId: number, sectionId: number, patch: Partial<Section>) { write(read().map((song) => song.id === songId ? { ...song, sections: song.sections.map((section) => section.id === sectionId ? { ...section, ...patch } : section) } : song)) },
  async deleteSection(songId: number, sectionId: number) { write(read().map((song) => song.id === songId ? { ...song, sections: song.sections.filter((section) => section.id !== sectionId) } : song)) },
  async moveSections(songId: number, sectionIds: number[]) { write(read().map((song) => song.id === songId ? { ...song, sections: sectionIds.map((id) => song.sections.find((section) => section.id === id)).filter((section): section is Section => Boolean(section)) } : song)) },
}
