export type SearchableSong = { title?: string; artist?: string; sections?: Array<{ type?: string; text?: string }> }

const normalize = (value: string): string => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\[[^\]]+\]/g, ' ').replace(/<[^>]*>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const filterSongs = <T extends SearchableSong>(songs: T[], query: string): T[] => {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return [...songs]
  return songs.filter((song) => {
    const haystack = normalize([song.title || '', song.artist || '', ...(song.sections || []).flatMap((section) => [section.type || '', section.text || ''])].join(' '))
    return terms.every((term) => haystack.includes(term))
  })
}
