export type TimecodeFrame = { hours: number; minutes: number; seconds: number; frames: number; rate: 24 | 25 | 29.97 | 30 }
const pad = (value: number) => String(value).padStart(2, '0')

export function formatTimecode(frame: TimecodeFrame): string { return `${pad(frame.hours)}:${pad(frame.minutes)}:${pad(frame.seconds)}${frame.rate === 29.97 ? ';' : ':'}${pad(frame.frames)}` }
export function parseTimecode(value: unknown, rate: TimecodeFrame['rate'] = 30): TimecodeFrame | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{2}):(\d{2}):(\d{2})([:;])(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1]), minutes = Number(match[2]), seconds = Number(match[3]), frames = Number(match[5])
  if (hours > 23 || minutes > 59 || seconds > 59 || frames >= Math.ceil(rate)) return null
  if (rate === 29.97 && minutes % 10 !== 0 && seconds === 0 && frames < 2) return null
  return { hours, minutes, seconds, frames, rate }
}

export function timecodeMilliseconds(frame: TimecodeFrame): number {
  const totalMinutes = frame.hours * 60 + frame.minutes
  const nominal = frame.rate === 29.97 ? 30 : frame.rate
  const raw = ((frame.hours * 3600 + frame.minutes * 60 + frame.seconds) * nominal) + frame.frames
  const count = frame.rate === 29.97 ? raw - 2 * (totalMinutes - Math.floor(totalMinutes / 10)) : raw
  return count * 1000 / frame.rate
}

export class MidiTimecodeDecoder {
  private pieces = new Array<number>(8).fill(-1)
  private lastPiece = -1
  private rate: TimecodeFrame['rate'] = 30
  decode(data: ArrayLike<number>): TimecodeFrame | null {
    if (data.length < 2) return null
    if (data[0] === 0xf1) {
      const piece = (data[1] >> 4) & 7, nibble = data[1] & 15
      if (piece === 0 && this.lastPiece !== 7) this.pieces.fill(-1)
      this.pieces[piece] = nibble; this.lastPiece = piece
      if (piece !== 7 || this.pieces.some((value) => value < 0)) return null
      const frames = this.pieces[0] | ((this.pieces[1] & 3) << 4)
      const seconds = this.pieces[2] | ((this.pieces[3] & 7) << 4)
      const minutes = this.pieces[4] | ((this.pieces[5] & 7) << 4)
      const hours = this.pieces[6] | ((this.pieces[7] & 1) << 4)
      this.rate = ([24, 25, 29.97, 30] as const)[(this.pieces[7] >> 1) & 3]
      if (hours > 23 || minutes > 59 || seconds > 59 || frames >= Math.ceil(this.rate)) return null
      return { hours, minutes, seconds, frames, rate: this.rate }
    }
    if (data[0] === 0xf0 && data.length >= 10 && data[1] === 0x7f && data[3] === 0x01 && data[4] === 0x01 && data[9] === 0xf7) {
      const hours = data[5] & 31, rate = ([24, 25, 29.97, 30] as const)[(data[5] >> 5) & 3], minutes = data[6] & 63, seconds = data[7] & 63, frames = data[8] & 63
      if (hours > 23 || minutes > 59 || seconds > 59 || frames >= Math.ceil(rate)) return null
      return { hours, minutes, seconds, frames, rate }
    }
    return null
  }
  reset(): void { this.pieces.fill(-1); this.lastPiece = -1 }
}
